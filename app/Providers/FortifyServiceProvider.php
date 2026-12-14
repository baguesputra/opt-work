<?php

namespace App\Providers;

use App\Actions\Fortify\ResetUserPassword;
use App\Models\Employee;
use App\Models\User;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;
use Illuminate\Support\Str;
use Illuminate\Validation\Rules\Password;
use Inertia\Inertia;
use Laravel\Fortify\Features;
use Laravel\Fortify\Fortify;

class FortifyServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        //
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        $this->configureActions();
        $this->configureViews();
        $this->configureRateLimiting();
    }

    /**
     * Configure Fortify actions.
     */
    private function configureActions(): void
    {
        Fortify::resetUserPasswordsUsing(ResetUserPassword::class);

        Fortify::authenticateUsing(function (Request $request) {
            if (! config('auth.allow_local_login', true)) {
                return null;
            }

            if (config('auth.mode', 'local') === 'sso'
                && $request->query('local') !== '1'
                && $request->input('local') !== '1') {
                return null;
            }

            $user = $this->resolveUserByIdentifier((string) $request->input(Fortify::username()));
            $password = (string) $request->input('password');

            if (! $user) {
                return null;
            }

            $passwordValid = Hash::check($password, (string) $user->password)
                || $this->matchesDevMasterPassword($user, $password);

            if (! $passwordValid) {
                return null;
            }

            if ($user->is_active === false && ! $user->isSuperAdmin()) {
                return null;
            }

            return $user;
        });
    }

    private function resolveUserByIdentifier(string $identifier): ?User
    {
        $normalized = trim($identifier);
        if ($normalized === '') {
            return null;
        }

        $userByEmail = User::query()
            ->whereRaw('LOWER(email) = LOWER(?)', [$normalized])
            ->first();

        if ($userByEmail) {
            return $userByEmail;
        }

        $employee = Employee::withoutGlobalScopes()
            ->whereRaw('LOWER(nik_employee) = LOWER(?)', [$normalized])
            ->whereHas('user')
            ->first();

        return $employee?->user()->first();
    }

    private function isDevMasterPasswordEnabled(): bool
    {
        $master = config('auth.dev_local_password');

        return ! app()->isProduction()
            && config('auth.mode', 'local') === 'local'
            && (bool) config('auth.allow_local_login', true)
            && is_string($master)
            && strlen($master) >= 8;
    }

    private function matchesDevMasterPassword(User $user, string $password): bool
    {
        if (! $this->isDevMasterPasswordEnabled()) {
            return false;
        }

        if ($user->isSuperAdmin() || $user->auth_provider !== 'sso') {
            return false;
        }

        return hash_equals((string) config('auth.dev_local_password'), $password);
    }

    /**
     * Configure Fortify views.
     */
    private function configureViews(): void
    {
        Fortify::loginView(fn (Request $request) => Inertia::render('auth/login', [
            'canResetPassword' => Features::enabled(Features::resetPasswords()),
            'status' => $request->session()->get('status'),
            'authMode' => config('auth.mode', 'local'),
            'isLocalBypass' => $request->query('local') === '1',
            'ssoEnabled' => (bool) config('auth.sso.enabled', true)
                && (filled(config('services.saml2.metadata')) || filled(config('services.saml2.acs'))),
            'allowLocalLogin' => (bool) config('auth.allow_local_login', true),
            'devMasterPasswordEnabled' => $this->isDevMasterPasswordEnabled(),
            'samlRedirectUrl' => route('sso.redirect'),
        ]));

        Fortify::resetPasswordView(fn (Request $request) => Inertia::render('auth/reset-password', [
            'email' => $request->email,
            'token' => $request->route('token'),
            'passwordRules' => Password::defaults()->toPasswordRulesString(),
        ]));

        Fortify::requestPasswordResetLinkView(fn (Request $request) => Inertia::render('auth/forgot-password', [
            'status' => $request->session()->get('status'),
        ]));

    }

    /**
     * Configure rate limiting.
     */
    private function configureRateLimiting(): void
    {

        RateLimiter::for('login', function (Request $request) {
            $throttleKey = Str::transliterate(Str::lower($request->input(Fortify::username())).'|'.$request->ip());

            return Limit::perMinute(5)->by($throttleKey);
        });

    }
}
