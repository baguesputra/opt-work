<?php

namespace App\Http\Controllers;

use App\Jobs\SyncEmployeeFromGateJob;
use App\Models\Employee;
use App\Models\GateSyncSetting;
use App\Models\User;
use App\Services\Gate\GateClient;
use App\Services\Gate\GateEmployeeSyncService;
use App\Services\LoginLanding;
use App\Services\LoginProvisioningService;
use App\Services\SamlTenantResolver;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\Str;
use Inertia\Inertia;
use Laravel\Socialite\Facades\Socialite;
use LightSaml\Binding\BindingFactory;
use LightSaml\Context\Profile\MessageContext;
use LightSaml\Credential\KeyHelper;
use LightSaml\Error\LightSamlException;
use LightSaml\Error\LightSamlSecurityException;
use LightSaml\Error\LightSamlValidationException;
use LightSaml\Model\Assertion\Attribute;
use LightSaml\Model\Metadata\KeyDescriptor;
use LightSaml\Model\Protocol\LogoutResponse;
use SocialiteProviders\Saml2\InvalidSignatureException;
use SocialiteProviders\Saml2\Provider;
use SocialiteProviders\Saml2\User as Saml2User;
use Symfony\Component\HttpFoundation\RedirectResponse as SymfonyRedirect;
use Symfony\Component\HttpFoundation\Response;
use Throwable;

class SamlController extends Controller
{
    public function __construct(
        protected SamlTenantResolver $tenantResolver,
        protected LoginLanding $landing,
        protected LoginProvisioningService $provisioning,
    ) {}

    /**
     * Send the user to the identity provider (SP-initiated SSO).
     */
    public function redirect(Request $request): SymfonyRedirect|Response
    {
        $redirect = $this->driver()->redirect();

        if ($request->header('X-Inertia')) {
            return Inertia::location($redirect->getTargetUrl());
        }

        return $redirect;
    }

    /**
     * Consume the SAML response and log the user in.
     */
    public function acs(GateClient $gate, GateEmployeeSyncService $employeeSync): RedirectResponse
    {
        $stateless = ! $this->hasSpInitiatedState();

        try {
            $samlUser = $stateless
                ? $this->statelessSamlUser()
                : $this->samlUser();
        } catch (Throwable $exception) {
            Log::warning('SAML login failed.', [
                'exception' => $exception->getMessage(),
            ]);

            return $this->loginFailure();
        }

        $result = $this->resolveAndLoginUser($samlUser, $gate, $employeeSync);

        if ($result instanceof RedirectResponse) {
            return $result;
        }

        /** @var array{user: User, employee: Employee|null} $result */
        $user = $result['user'];
        $employee = $result['employee'];

        request()->session()->forget('state');
        request()->session()->regenerate();

        if (! $user->isSuperAdmin() && ! $user->roles()->exists()) {
            return $this->landing->deny('no_role');
        }

        $resolution = $this->tenantResolver->resolve($samlUser, $employee);

        if ($this->tenantResolver->canAccessAnyTenant($user)) {
            if ($resolution->isFound()) {
                $resolution->tenant->makeCurrent();

                return redirect()->intended(route('dashboard', ['tenant' => $resolution->tenant->code]));
            }

            return redirect()->route('admin.dashboard');
        }

        if ($resolution->isDenied()) {
            return $this->landing->deny($resolution->denialReason);
        }

        $tenant = $resolution->tenant;
        $tenant->makeCurrent();

        $user->forceFill(['tenant_id' => $tenant->id])->save();

        if (request()->hasSession()) {
            request()->session()->put('current_tenant_id', $tenant->id);
        }

        $this->warnHomeTenantDrift($user);

        $intended = request()->session()->pull('url.intended');
        $dashboardUrl = route('dashboard', ['tenant' => $tenant->code]);

        if (is_string($intended)) {
            $intendedPath = (string) parse_url($intended, PHP_URL_PATH);
            if ($intendedPath === '/'.$tenant->code || str_starts_with($intendedPath, '/'.$tenant->code.'/')) {
                return redirect()->to($intended);
            }
        }

        return redirect()->to($dashboardUrl);
    }

    /**
     * @return array{user: User, employee: Employee|null}|RedirectResponse
     */
    protected function resolveAndLoginUser(
        Saml2User $samlUser,
        GateClient $gate,
        GateEmployeeSyncService $employeeSync,
    ): array|RedirectResponse {
        $ssoId = trim((string) ($samlUser->getId() ?? ''));
        $email = $this->resolveEmail($samlUser);

        if (! $email) {
            Log::warning('SAML: no email found in assertion.', [
                'id' => $ssoId,
            ]);

            return $this->landing->deny('no_company_data');
        }

        $optigateUserId = $this->resolveAttribute($samlUser, ['id', 'user_id']);
        $nik = $this->resolveAttribute($samlUser, ['employee_id', 'nik']);
        $phone = $this->resolveAttribute($samlUser, ['phone_number', 'whatsapp_number', 'phone']);
        $displayName = trim((string) ($samlUser->getName() ?: $this->resolveAttribute($samlUser, ['name', 'displayName']) ?: $email));

        $employee = $this->findEmployeeAcrossTenants($optigateUserId, $email, $nik);

        $user = ($ssoId !== '' ? User::query()->where('sso_id', $ssoId)->first() : null)
            ?? ($optigateUserId ? User::query()->where('optigate_user_id', $optigateUserId)->first() : null)
            ?? User::query()->whereRaw('LOWER(email) = LOWER(?)', [$email])->first()
            ?? ($employee?->user);

        if ($user && ! $this->canLinkAccount($user, $ssoId !== '' ? $ssoId : $email)) {
            Log::warning('SAML login refused: account linking guard.', [
                'user_id' => $user->getKey(),
                'auth_provider' => $user->auth_provider,
            ]);

            return $this->landing->deny('local_account_conflict');
        }

        $isPlatform = $this->isPlatformAccount($email);

        // Jika karyawan belum ada secara lokal dan bukan akun platform, tarik JIT on-the-fly dari OptiGate API.
        if (! $employee && ! $isPlatform && $gate->isConfigured()) {
            $gateRow = $gate->findUserByEmail($email, 3.0);
            if ($gateRow) {
                $employee = $employeeSync->syncOneFromGateRow($gateRow);
                $optigateUserId ??= isset($gateRow['id']) ? (string) $gateRow['id'] : null;
                $user ??= $employee?->user()->first();
            }
        }

        if (! $employee && ! $isPlatform) {
            Log::warning('SAML login denied: email not found in local employees or Gate.', [
                'email' => $email,
            ]);

            return $this->landing->deny('not_registered');
        }

        if ($employee !== null) {
            if ($employee->isBanned()) {
                return $this->landing->deny('banned');
            }

            if (! $employee->is_active && ! $isPlatform) {
                return $this->landing->deny('inactive_account');
            }
        }

        if (! $user) {
            $user = User::create([
                'name' => $employee?->nama_employee ?: $displayName,
                'email' => $email,
                'phone' => $employee?->number ?? $phone,
                'sso_id' => $ssoId !== '' ? $ssoId : $email,
                'optigate_user_id' => $optigateUserId ?? $employee?->optigate_user_id,
                'auth_provider' => 'sso',
                'password' => Hash::make(Str::random(64)),
                'email_verified_at' => now(),
                'employee_id' => $this->claimableEmployeeId($employee),
                'tenant_id' => $employee?->tenant_id,
                'is_active' => true,
            ]);
        } else {
            if (! $user->is_active && ! $user->isSuperAdmin()) {
                return $this->landing->deny('inactive_account');
            }

            $updates = [
                'sso_id' => $user->sso_id ?: ($ssoId !== '' ? $ssoId : $email),
                'optigate_user_id' => $user->optigate_user_id ?: ($optigateUserId ?? $employee?->optigate_user_id),
                'auth_provider' => 'sso',
                'name' => $employee?->nama_employee ?: ($displayName ?: $user->name),
                'email_verified_at' => $user->email_verified_at ?? now(),
            ];

            if (blank($user->phone) && filled($employee?->number ?? $phone)) {
                $updates['phone'] = $employee?->number ?? $phone;
            }

            if ($user->employee_id === null) {
                $claimId = $this->claimableEmployeeId($employee, $user->getKey());
                if ($claimId !== null) {
                    $updates['employee_id'] = $claimId;
                }
            }

            $user->forceFill($updates)->save();
        }

        // Role bootstrap (Opsi 1A): self-heal super_admin; karyawan Gate ter-link dapat role `karyawan`.
        $this->provisioning->provision($user, assignEmployeeDefaultRole: true);

        try {
            if ($gate->isConfigured() && (GateSyncSetting::current()->jit_enabled ?? true)) {
                SyncEmployeeFromGateJob::dispatch($user->getKey(), $user->email)->afterCommit();
            }
        } catch (Throwable $e) {
            report($e);
        }

        Auth::login($user);

        if ($nameId = $samlUser->getId()) {
            request()->session()->put('saml.name_id', $nameId);
        }

        return [
            'user' => $user->fresh(),
            'employee' => $employee,
        ];
    }

    protected function canLinkAccount(User $candidate, string $ssoId): bool
    {
        if ($this->isPlatformAccount($candidate->email)) {
            return true;
        }

        if ($candidate->auth_provider === 'local' && ! $candidate->sso_id) {
            return false;
        }

        return ! $candidate->sso_id || $candidate->sso_id === $ssoId;
    }

    protected function findEmployeeAcrossTenants(?string $optigateUserId, string $email, ?string $nik): ?Employee
    {
        if (filled($optigateUserId)) {
            $match = Employee::withoutGlobalScopes()
                ->where('optigate_user_id', $optigateUserId)
                ->first();
            if ($match) {
                return $match;
            }
        }

        $matchByEmail = Employee::withEmailAnyTenant($email);
        if ($matchByEmail) {
            return $matchByEmail;
        }

        if (filled($nik)) {
            return Employee::withoutGlobalScopes()
                ->where('nik_employee', $nik)
                ->first();
        }

        return null;
    }

    protected function claimableEmployeeId(?Employee $employee, ?int $ignoreUserId = null): ?string
    {
        if (! $employee) {
            return null;
        }

        $alreadyTaken = User::query()
            ->where('employee_id', $employee->getKey())
            ->when($ignoreUserId, fn ($q) => $q->whereKeyNot($ignoreUserId))
            ->exists();

        return $alreadyTaken ? null : (string) $employee->getKey();
    }

    protected function isPlatformAccount(string $email): bool
    {
        $configured = config('auth.super_admin_email');

        return is_string($configured)
            && $configured !== ''
            && strcasecmp($configured, $email) === 0;
    }

    /**
     * Q14 drift guard (ADR-0010).
     */
    private function warnHomeTenantDrift(User $user): void
    {
        if ($user->employee_id === null) {
            return;
        }

        $employee = Employee::withoutGlobalScope('tenant')
            ->whereKey($user->employee_id)
            ->first();

        if ($employee === null || $employee->tenant_id === $user->tenant_id) {
            return;
        }

        Log::warning('Home tenant drift: linked karyawan belongs to another cabang.', [
            'user_id' => $user->getKey(),
            'user_email' => $user->email,
            'employee_id' => $employee->getKey(),
            'employee_tenant_id' => $employee->tenant_id,
            'home_tenant_id' => $user->tenant_id,
        ]);
    }

    /**
     * Terminate local session and start SP-initiated SLO only for SSO sessions.
     */
    public function initiateLogout(Request $request): Response
    {
        $user = $request->user();
        $isLocalSession = (bool) $request->session()->get('auth.local_session', false);
        $nameId = $request->session()->get('saml.name_id') ?: $user?->sso_id;
        $isSsoSession = ! $isLocalSession && (($user?->auth_provider === 'sso') || filled($nameId));

        $this->logoutLocally();

        if (! $isSsoSession || ! $nameId || ! config('auth.sso.enabled', true)) {
            return $this->postLogoutRedirect($request);
        }

        try {
            $sloResponse = $this->driver()->logoutRequest($nameId);

            if ($request->header('X-Inertia') && method_exists($sloResponse, 'getTargetUrl')) {
                return Inertia::location($sloResponse->getTargetUrl());
            }

            return $sloResponse;
        } catch (Throwable $exception) {
            Log::warning('SAML single logout request failed.', [
                'exception' => $exception->getMessage(),
            ]);

            return $this->postLogoutRedirect($request);
        }
    }

    protected function postLogoutRedirect(Request $request): Response
    {
        if (config('auth.mode', 'local') === 'sso') {
            $gateDashboard = rtrim((string) config('services.gate.base_url', 'https://gate.appdutamall.com'), '/').'/dashboard';

            return $request->header('X-Inertia')
                ? Inertia::location($gateDashboard)
                : redirect()->away($gateDashboard);
        }

        return redirect()->route('login')->with('status', 'Anda telah keluar.');
    }

    /**
     * Single logout service: IdP-initiated SLO or finishing SP-initiated SLO.
     */
    public function sls(): Response
    {
        if (request()->has('SAMLResponse')) {
            return $this->finishInitiatedLogout();
        }

        $this->logoutLocally();

        try {
            return $this->driver()->logoutResponse();
        } catch (Throwable $exception) {
            Log::warning('SAML logout response failed.', [
                'exception' => $exception->getMessage(),
            ]);

            return redirect()->route('login')->with('status', 'Anda telah keluar.');
        }
    }

    public function metadata(): Response
    {
        return $this->driver()->getServiceProviderMetadata();
    }

    protected function driver(): Provider
    {
        /** @var Provider $driver */
        $driver = Socialite::driver('saml2');

        return $driver;
    }

    protected function samlUser(): Saml2User
    {
        $user = $this->driver()->user();

        assert($user instanceof Saml2User);

        return $user;
    }

    protected function statelessSamlUser(): Saml2User
    {
        $user = $this->driver()->stateless()->user();

        assert($user instanceof Saml2User);

        return $user;
    }

    protected function hasSpInitiatedState(): bool
    {
        return (bool) request()->session()->get('state');
    }

    protected function resolveEmail(Saml2User $samlUser): ?string
    {
        if ($email = $samlUser->getEmail()) {
            return trim($email);
        }

        if ($id = $samlUser->getId()) {
            if (filter_var($id, FILTER_VALIDATE_EMAIL)) {
                return trim($id);
            }
        }

        foreach ($samlUser->getRaw() as $attribute) {
            if (! $attribute instanceof Attribute) {
                continue;
            }

            foreach ($attribute->getAllAttributeValues() as $value) {
                if (filter_var($value, FILTER_VALIDATE_EMAIL)) {
                    return trim((string) $value);
                }
            }
        }

        return null;
    }

    /**
     * @param  list<string>  $names
     */
    protected function resolveAttribute(Saml2User $samlUser, array $names): ?string
    {
        foreach ($samlUser->getRaw() as $attribute) {
            if (! $attribute instanceof Attribute) {
                continue;
            }

            foreach ($names as $candidate) {
                if (strcasecmp($attribute->getName(), $candidate) === 0) {
                    foreach ($attribute->getAllAttributeValues() as $value) {
                        $trimmed = trim((string) $value);
                        if ($trimmed !== '') {
                            return $trimmed;
                        }
                    }
                }
            }
        }

        return null;
    }

    protected function logoutLocally(): void
    {
        Auth::logout();

        request()->session()->invalidate();

        request()->session()->regenerateToken();
    }

    protected function finishInitiatedLogout(): RedirectResponse
    {
        try {
            $this->validateLogoutResponse($this->receiveLogoutResponse());
            $this->logoutLocally();
        } catch (Throwable $exception) {
            Log::warning('SAML logout response rejected.', [
                'exception' => $exception->getMessage(),
            ]);
        }

        return redirect()->route('login')->with('status', 'Anda telah keluar.');
    }

    /**
     * @throws LightSamlException
     */
    protected function receiveLogoutResponse(): LogoutResponse
    {
        $request = request();

        $bindingFactory = new BindingFactory;
        $bindingType = $bindingFactory->detectBindingType($request);

        if (! $bindingType) {
            throw new LightSamlException('No SAML binding detected on the logout response.');
        }

        $messageContext = new MessageContext;
        $bindingFactory->create($bindingType)->receive($request, $messageContext);

        $message = $messageContext->getMessage();

        if (! $message instanceof LogoutResponse) {
            throw new LightSamlException('The single logout service did not receive a logout response.');
        }

        return $message;
    }

    /**
     * @throws Throwable
     */
    protected function validateLogoutResponse(LogoutResponse $logoutResponse): void
    {
        if (! $logoutResponse->getStatus()->isSuccess()) {
            throw new LightSamlValidationException('The identity provider rejected the logout.');
        }

        $issuer = $this->driver()
            ->getIdentityProviderEntityDescriptor()
            ->getEntityID();

        if ($logoutResponse->getIssuer()?->getValue() !== $issuer) {
            throw new LightSamlValidationException('The logout response issuer did not match the identity provider.');
        }

        if ($destination = $logoutResponse->getDestination()) {
            $validDestinations = [
                URL::to('saml/sls'),
                URL::to('saml/logout'),
                URL::to('auth/sso/slo'),
            ];

            if (! in_array($destination, $validDestinations, true)) {
                throw new LightSamlValidationException('The logout response destination did not match this service provider.');
            }
        }

        $this->validateLogoutResponseSignature($logoutResponse);
    }

    /**
     * @throws InvalidSignatureException
     */
    protected function validateLogoutResponseSignature(LogoutResponse $logoutResponse): void
    {
        $signatureReader = $logoutResponse->getSignature();

        if (! $signatureReader) {
            throw new InvalidSignatureException('The logout response had no available signature');
        }

        $idpSsoDescriptor = $this->driver()
            ->getIdentityProviderEntityDescriptor()
            ->getFirstIdpSsoDescriptor();

        $keyDescriptors = array_merge(
            $idpSsoDescriptor->getAllKeyDescriptorsByUse(KeyDescriptor::USE_SIGNING),
            $idpSsoDescriptor->getAllKeyDescriptorsByUse(null),
        );

        foreach ($keyDescriptors as $keyDescriptor) {
            $key = KeyHelper::createPublicKey($keyDescriptor->getCertificate());

            try {
                if ($signatureReader->validate($key)) {
                    return;
                }
            } catch (LightSamlSecurityException) {
                continue;
            }
        }

        throw new InvalidSignatureException('The signature of the logout response could not be verified');
    }

    protected function loginFailure(): RedirectResponse
    {
        if (config('auth.mode', 'local') !== 'sso' && config('auth.allow_local_login', true)) {
            return redirect()->route('login')
                ->withErrors(['saml' => 'Login melalui SSO OptiGate gagal. Silakan coba lagi atau gunakan login lokal.']);
        }

        return redirect()->route('sso.gagal')
            ->with('saml.denial_reason', 'sso_failed');
    }
}
