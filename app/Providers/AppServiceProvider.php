<?php

namespace App\Providers;

use App\Console\Commands\SyncTenantData;
use App\Http\Responses\LoginResponse;
use App\Listeners\AuthAuditSubscriber;
use App\Services\LoginLanding;
use App\Services\Sso\OptiGateSamlProvider;
use App\Services\TenantAccess;
use App\Services\WorkOrderRequestService;
use Carbon\CarbonImmutable;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Date;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\ServiceProvider;
use Illuminate\Validation\Rules\Password;
use Laravel\Fortify\Contracts\LoginResponse as LoginResponseContract;
use SocialiteProviders\Manager\SocialiteWasCalled;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        // Password login lands through the same role-aware rule as SAML
        // (LoginLanding) instead of the dead config('fortify.home') route.
        $this->app->singleton(LoginResponseContract::class, LoginResponse::class);

        $this->commands([
            SyncTenantData::class,
        ]);
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        $this->configureDefaults();
        $this->configureGate();
        $this->configureSaml2();

        Event::subscribe(AuthAuditSubscriber::class);
    }

    /**
     * Configure default behaviors for production-ready applications.
     */
    protected function configureDefaults(): void
    {
        Date::use(CarbonImmutable::class);

        // Anchor HTTP requests (and unit tests) to APP_URL so SAML AuthnRequest
        // Issuer and ACS stay identical to what the identity provider registered,
        // regardless of which hostname a visitor typed. Skip forceRootUrl in
        // console commands (such as `wayfinder:generate`) so generated JS routes
        // stay relative paths instead of hardcoding the build-time domain.
        URL::forceScheme(str_starts_with((string) config('app.url'), 'https') ? 'https' : 'http');

        if (! $this->app->runningInConsole() || $this->app->runningUnitTests()) {
            URL::forceRootUrl(config('app.url'));
        }

        DB::prohibitDestructiveCommands(
            app()->isProduction(),
        );

        Password::defaults(
            fn (): ?Password => app()->isProduction()
                ? Password::min(12)
                    ->mixedCase()
                    ->letters()
                    ->numbers()
                    ->symbols()
                    ->uncompromised()
                : null,
        );
    }

    protected function configureSaml2(): void
    {
        Event::listen(function (SocialiteWasCalled $event) {
            $event->extendSocialite('saml2', OptiGateSamlProvider::class);
        });

        RateLimiter::for('sso-callback', function (Request $request) {
            return Limit::perMinute(10)->by($request->ip())->response(function () {
                return redirect()
                    ->route('sso.gagal')
                    ->with('saml.denial_reason', 'rate_limited');
            });
        });
    }

    /**
     * Super admin bypasses every gate (ADR-0004). The single source of truth
     * is User::isSuperAdmin() — the is_super_admin flag or the seeded
     * super_admin role. Returning null lets Spatie's permission check decide
     * for everyone else.
     */
    protected function configureGate(): void
    {
        Gate::before(function ($user, string $ability): ?bool {
            return $user !== null && $user->isSuperAdmin() ? true : null;
        });

        /**
         * D3 — detail WO hanya untuk pihak terlibat ATAU pemegang
         * work-order.read. Pihak terlibat:
         *   - Requester (requester_user_id)
         *   - HOD / Deputy HOD (manager_user_id) dept target
         *   - Pelaksana (user.employee_id ∈ work_orders.assigned_employees)
         * Guest (role guest, nol permission ADR-0006) terblokir otomatis.
         */
        Gate::define('work-order.view', function ($user, $workOrder): bool {
            // 1. Pembuat WO selalu dapat melihat pengajuannya sendiri, termasuk
            //    Co-Requester yang permintaannya dikonsolidasikan ke WO induk ini (3A).
            if ($workOrder->requester_user_id === $user->getKey()) {
                return true;
            }

            if ($workOrder->mergedRequests()->where('requester_user_id', $user->getKey())->exists()) {
                return true;
            }

            $requestService = app(WorkOrderRequestService::class);
            $tenantAccess = app(TenantAccess::class);

            // 2. Sebelum rilis (`released_at === null`): hanya pembuat, atasan/HOD
            //    unit pengaju, atau pimpinan/pengawas cabang ASAL yang boleh lihat.
            if ($workOrder->released_at === null) {
                if ($requestService->isApprover($user, $workOrder)) {
                    return true;
                }

                return $tenantAccess->canOperate($user, $workOrder->tenant_id)
                    && $user->hasAnyRole(['admin_tenant', 'general_manager', 'deputy_general_manager', 'viewer'])
                    && $user->can('work-order.read');
            }

            // 3. Setelah rilis: pelaksana yang ditugaskan, Leader Pengawas, atau
            //    anggota unit tujuan untuk WO mode Papan Tim / Shift (Open Pool).
            $employeeId = $user->employee_id;
            if ($employeeId !== null) {
                if ((string) $workOrder->pic_leader_employee_id === (string) $employeeId) {
                    return true;
                }

                if (is_array($workOrder->assigned_employees)
                    && in_array((string) $employeeId, $workOrder->assigned_employees, true)) {
                    return true;
                }

                if ($workOrder->dispatch_mode === 'team_pool') {
                    $actorEmployee = \App\Models\Employee::withoutGlobalScope('tenant')->find($employeeId);
                    if ($actorEmployee !== null && $workOrder->employeeMatchesTargetUnit($actorEmployee)) {
                        return true;
                    }
                }
            }

            // 4. Penerima / penanggung jawab unit tujuan (HOD / Team Leader / Admin Dept).
            if ($requestService->isTargetHandler($user, $workOrder)) {
                return true;
            }

            // 4B. Unit yang diberitahu dalam kendala On-Hold (mis. Purchasing) berhak memantau.
            $handledDepts = $requestService->handledUnitIds($user)['departments'];
            if ($handledDepts->isNotEmpty()
                && $workOrder->holds()->whereIn('notified_department_id', $handledDepts)->exists()) {
                return true;
            }

            // 5. Approver asal tetap boleh memantau progres tiket yang disetujuinya.
            if ($requestService->isApprover($user, $workOrder)) {
                return true;
            }

            // 6. Pengguna dengan work-order.read pada cabang asal atau cabang tujuan
            //    (lintas cabang yang sudah rilis).
            $involvedBranch = $tenantAccess->canOperate($user, $workOrder->tenant_id)
                || ($workOrder->target_tenant_id !== null && $tenantAccess->canOperate($user, $workOrder->target_tenant_id));

            return $involvedBranch && $user->can('work-order.read');
        });
    }
}
