<?php

use App\Http\Middleware\EnsureEmployeeNotBanned;
use App\Http\Middleware\EnsureLocalLoginAllowed;
use App\Http\Middleware\EnsurePlatformTenantAccess;
use App\Http\Middleware\EnsureTenantAccess;
use App\Http\Middleware\HandleAppearance;
use App\Http\Middleware\HandleInertiaRequests;
use App\Http\Middleware\IdentifyTenant;
use App\Http\Middleware\PacuSinkronGate;
use App\Models\GateSyncLog;
use App\Models\GateSyncSetting;
use App\Services\AccessDeniedAuditor;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Middleware\AddLinkHeadersForPreloadedAssets;
use Illuminate\Http\Request;
use Spatie\Permission\Middleware\PermissionMiddleware;
use Spatie\Permission\Middleware\RoleMiddleware;
use Spatie\Permission\Middleware\RoleOrPermissionMiddleware;
use Symfony\Component\HttpKernel\Exception\HttpException;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        commands: __DIR__.'/../routes/console.php',
        channels: __DIR__.'/../routes/channels.php',
        health: '/up',
    )
    ->withSchedule(function (Schedule $schedule): void {
        // Master organisasi & cabang dari OptiGate (default harian 02:00 WITA).
        $schedule->command('gate:sync-master --source=jadwal')
            ->dailyAt(GateSyncSetting::current()->master_daily_at ?: '02:00')
            ->when(fn () => (bool) GateSyncSetting::current()->schedule_enabled)
            ->withoutOverlapping()
            ->onOneServer();

        // Karyawan dari OptiGate tiap N menit (default 15 menit).
        $schedule->command('gate:sync-employees --source=jadwal')
            ->everyMinute()
            ->when(function () {
                $setting = GateSyncSetting::current();
                if (! $setting->schedule_enabled) {
                    return false;
                }

                $interval = max(5, (int) ($setting->karyawan_interval_minutes ?? 15));

                try {
                    $last = GateSyncLog::query()
                        ->whereIn('kind', ['karyawan', 'semua'])
                        ->where('source', 'jadwal')
                        ->where('is_dry_run', false)
                        ->latest()
                        ->value('created_at');

                    return ! $last || $last->lt(now()->subMinutes($interval));
                } catch (\Throwable) {
                    return false;
                }
            })
            ->withoutOverlapping()
            ->onOneServer();

        // Materialisasi rutin harian Daily Work tiap awal hari (00:05 WITA)
        // agar metrik KPI harian mencakup seluruh jadwal meski staf belum membuka aplikasi.
        $schedule->command('app:materialize-daily-work')
            ->dailyAt('00:05')
            ->withoutOverlapping()
            ->onOneServer();

        // Check overdue work orders and send staged escalations (H+3/5/6).
        $schedule->command('app:check-deadline-escalation')->dailyAt('09:00');

        // Sinkron status sesi WA per tenant dari WAHA (polling keluar —
        // pengganti webhook masuk; ADR-0009). Tiap menit: ringan (satu GET
        // /api/sessions) dan QR pairing cepat terlihat di UI.
        $schedule->command('app:waha-sync-sessions')->everyMinute();
    })
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->alias([
            'role' => RoleMiddleware::class,
            'permission' => PermissionMiddleware::class,
            'role_or_permission' => RoleOrPermissionMiddleware::class,
            'tenant.access' => EnsureTenantAccess::class,
            'ensure.platform.tenant.access' => EnsurePlatformTenantAccess::class,
            'sso.local-guard' => EnsureLocalLoginAllowed::class,
        ]);

        $middleware->encryptCookies(except: ['appearance', 'sidebar_state']);

        // Guests land on /login when local mode or fallback is active, or go
        // straight to OptiGate SAML SSO when AUTH_MODE=sso is active.
        $middleware->redirectGuestsTo(function () {
            $ssoConfigured = (bool) config('auth.sso.enabled', true)
                && (filled(config('services.saml2.metadata')) || filled(config('services.saml2.acs')));

            $forceSso = $ssoConfigured
                && (config('auth.mode', 'local') === 'sso' || ! config('auth.allow_local_login', true));

            return route($forceSso ? 'saml.redirect' : 'login');
        });

        // Authenticated users bouncing off guest-only routes (e.g. GET /login)
        // go to the role-aware root instead of the framework default — which
        // would crash generating route('dashboard') without its {tenant} param.
        $middleware->redirectUsersTo(fn () => route('home'));

        $middleware->web(append: [
            EnsureLocalLoginAllowed::class,
            IdentifyTenant::class,
            // Q7: blokir per-request — menutup login baru DAN sesi aktif di
            // satu choke point (lihat docblock middleware).
            EnsureEmployeeNotBanned::class,
            HandleAppearance::class,
            HandleInertiaRequests::class,
            AddLinkHeadersForPreloadedAssets::class,
            PacuSinkronGate::class,
        ]);

        $middleware->validateCsrfTokens(except: [
            'saml/acs',
            'saml/sls',
            'saml/logout',
            'auth/sso/callback',
            'auth/sso/slo',
        ]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*') || $request->expectsJson(),
        );

        // FR-6.3: setiap akses yang ditolak (403) tercatat di audit_events —
        // render hook, bukan event gate, supaya probe can() tidak membanjiri
        // audit. Return null = lanjut ke render default (halaman/JSON 403).
        //
        // NB: dinotisasi sebagai HttpException 403, bukan AuthorizationException
        // — Handler::prepareException mengonversi AuthorizationException →
        // AccessDeniedHttpException SEBELUM render callbacks dijalankan
        // (Handler.php:777), dan spatie UnauthorizedException memang
        // HttpException(403). AuthorizationException asli tersedia via
        // getPrevious() untuk ekstraksi izin di AccessDeniedAuditor.
        $exceptions->render(
            function (HttpException $exception, Request $request) {
                if ($exception->getStatusCode() === 403) {
                    AccessDeniedAuditor::record($exception, $request);
                }

                return null;
            },
        );
    })->create();
