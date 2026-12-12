<?php

namespace App\Providers;

use App\Console\Commands\SyncTenantData;
use App\Http\Responses\LoginResponse;
use App\Services\LoginLanding;
use App\Services\Sso\OptiGateSamlProvider;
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
            // requester
            if ($workOrder->requester_user_id === $user->getKey()) {
                return true;
            }

            // R8: WO yang belum dirilis (masih di gerbang approval
            // department pengaju) hanya terlihat oleh requester dan rantai
            // approver department pengaju — department tujuan maupun
            // pemegang work-order.read biasa diblokir sampai approve.
            if ($workOrder->released_at === null) {
                return app(WorkOrderRequestService::class)->isApprover($user, $workOrder);
            }

            // HOD / deputy dept target
            $dept = $workOrder->targetDepartment;
            if ($dept !== null) {
                if ($dept->hod_user_id === $user->getKey()
                    || $dept->manager_user_id === $user->getKey()) {
                    return true;
                }
            }

            // pelaksana lintas department
            $employeeId = $user->employee_id;
            if ($employeeId !== null && is_array($workOrder->assigned_employees)) {
                if (in_array((string) $employeeId, $workOrder->assigned_employees, true)) {
                    return true;
                }
            }

            // fall back to broad read permission
            return $user->can('work-order.read');
        });
    }
}
