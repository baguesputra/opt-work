<?php

use App\Models\Employee;
use App\Models\Tenant;
use App\Models\User;
use App\Services\Gate\GateEmployeeSyncService;
use Database\Seeders\RoleAndPermissionSeeder;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Laravel\Socialite\Facades\Socialite;
use Tests\Support\FakeIdentityProvider;

beforeEach(function () {
    (new RoleAndPermissionSeeder)->run();

    $this->hq = createTestTenant([
        'optigate_company_id' => '9001',
        'code' => 'hq',
        'name' => FakeIdentityProvider::COMPANY,
    ]);

    $this->dmb = createTestTenant([
        'optigate_company_id' => '9002',
        'code' => 'dmb',
        'name' => 'Duta Mall Banjarmasin',
    ]);

    config([
        'auth.mode' => 'local',
        'auth.allow_local_login' => true,
        'auth.dev_local_password' => 'dev-master-2026',
    ]);
});

afterEach(function () {
    Tenant::forgetCurrent();
});

function createSyncedSsoEmployee(
    Tenant $tenant,
    string $nik = 'TOP-2571209',
    string $email = 'abdillah@dutamall.com',
    array $userOverrides = [],
    array $employeeOverrides = [],
): array {
    $employee = Employee::withoutGlobalScopes()->make(array_merge([
        'optigate_user_id' => (string) Str::uuid(),
        'nik_employee' => $nik,
        'nama_employee' => 'Abdillah',
        'email' => $email,
        'is_active' => true,
    ], $employeeOverrides));
    $employee->tenant_id = $tenant->id;
    $employee->save();

    app(GateEmployeeSyncService::class)->provisionUserForEmployee($employee);

    $user = $employee->fresh()->user;

    if ($userOverrides !== []) {
        $user->forceFill($userOverrides)->save();
        $user->refresh();
    }

    return [$employee->fresh(), $user];
}

it('allows Gate-synced SSO employee login via uppercase or lowercase NIK with DEV_LOCAL_PASSWORD', function () {
    [, $user] = createSyncedSsoEmployee($this->dmb, 'TOP-2571209', 'abdillah@dutamall.com');

    // Uppercase NIK
    $this->post(route('login.store'), [
        'email' => 'TOP-2571209',
        'password' => 'dev-master-2026',
    ])->assertRedirect(route('dashboard', ['tenant' => 'dmb']));

    $this->assertAuthenticatedAs($user);

    auth()->logout();
    session()->invalidate();
    session()->regenerateToken();

    // Lowercase NIK
    $this->post(route('login.store'), [
        'email' => 'top-2571209',
        'password' => 'dev-master-2026',
    ])->assertRedirect(route('dashboard', ['tenant' => 'dmb']));

    $this->assertAuthenticatedAs($user);
});

it('allows Gate-synced SSO employee login via email with DEV_LOCAL_PASSWORD', function () {
    [, $user] = createSyncedSsoEmployee($this->dmb, 'TOP-2571209', 'abdillah@dutamall.com');

    $this->post(route('login.store'), [
        'email' => 'ABDILLAH@DUTAMALL.COM',
        'password' => 'dev-master-2026',
    ])->assertRedirect(route('dashboard', ['tenant' => 'dmb']));

    $this->assertAuthenticatedAs($user);
});

it('rejects wrong, empty, or under-8-char DEV_LOCAL_PASSWORD', function () {
    createSyncedSsoEmployee($this->dmb, 'TOP-2571209', 'abdillah@dutamall.com');

    $this->post(route('login.store'), [
        'email' => 'TOP-2571209',
        'password' => 'salah-password',
    ]);
    $this->assertGuest();

    config(['auth.dev_local_password' => null]);
    $this->post(route('login.store'), [
        'email' => 'TOP-2571209',
        'password' => 'dev-master-2026',
    ]);
    $this->assertGuest();

    config(['auth.dev_local_password' => 'short77']);
    $this->post(route('login.store'), [
        'email' => 'TOP-2571209',
        'password' => 'short77',
    ]);
    $this->assertGuest();
});

it('hard-blocks DEV_LOCAL_PASSWORD when app environment is production', function () {
    createSyncedSsoEmployee($this->dmb, 'TOP-2571209', 'abdillah@dutamall.com');

    $previousEnv = $this->app['env'];
    $this->app['env'] = 'production';

    try {
        $this->post(route('login.store'), [
            'email' => 'TOP-2571209',
            'password' => 'dev-master-2026',
        ]);

        $this->assertGuest();
    } finally {
        $this->app['env'] = $previousEnv;
    }
});

it('hard-blocks DEV_LOCAL_PASSWORD when AUTH_MODE is sso even with ?local=1 break-glass', function () {
    createSyncedSsoEmployee($this->dmb, 'TOP-2571209', 'abdillah@dutamall.com');

    config([
        'auth.mode' => 'sso',
        'auth.allow_local_login' => true,
        'auth.dev_local_password' => 'dev-master-2026',
    ]);

    $this->post('/login?local=1', [
        'email' => 'TOP-2571209',
        'password' => 'dev-master-2026',
    ]);

    $this->assertGuest();
});

it('never allows super_admin or local accounts to authenticate with DEV_LOCAL_PASSWORD', function () {
    $superAdmin = User::query()->where('email', 'superadmin@appdutamall.com')->first()
        ?? createUser([
            'email' => 'superadmin@appdutamall.com',
            'auth_provider' => 'sso',
            'tenant_id' => $this->hq->id,
        ]);
    $superAdmin->forceFill([
        'auth_provider' => 'sso',
        'password' => Hash::make('real-super-password'),
    ])->save();
    $superAdmin = makeSuperAdmin($superAdmin->fresh());

    $localUser = createUser([
        'email' => 'local.admin@appdutamall.com',
        'auth_provider' => 'local',
        'password' => Hash::make('real-local-password'),
        'tenant_id' => $this->hq->id,
    ]);
    $localUser->assignRole('admin_tenant');

    $this->post(route('login.store'), [
        'email' => $superAdmin->email,
        'password' => 'dev-master-2026',
    ]);
    $this->assertGuest();

    $this->post(route('login.store'), [
        'email' => $localUser->email,
        'password' => 'dev-master-2026',
    ]);
    $this->assertGuest();

    // Real password for local user still works cleanly.
    $this->post(route('login.store'), [
        'email' => $localUser->email,
        'password' => 'real-local-password',
    ])->assertRedirect(route('dashboard', ['tenant' => 'hq']));
    $this->assertAuthenticatedAs($localUser);
});

it('rejects inactive SSO employees and bounces banned SSO employees to denied screen', function () {
    createSyncedSsoEmployee(
        $this->dmb,
        'TOP-INACTIVE',
        'inactive@dutamall.com',
        ['is_active' => false],
        ['is_active' => false],
    );

    $this->post(route('login.store'), [
        'email' => 'TOP-INACTIVE',
        'password' => 'dev-master-2026',
    ]);
    $this->assertGuest();

    createSyncedSsoEmployee(
        $this->dmb,
        'TOP-BANNED',
        'banned@dutamall.com',
        [],
        ['banned_at' => now()],
    );

    $loginResponse = $this->post(route('login.store'), [
        'email' => 'TOP-BANNED',
        'password' => 'dev-master-2026',
    ]);
    $loginResponse->assertRedirect(route('dashboard', ['tenant' => 'dmb']));

    $this->get(route('dashboard', ['tenant' => 'dmb']))
        ->assertRedirect(route('sso.gagal'))
        ->assertSessionHas('saml.denial_reason', 'banned');

    $this->assertGuest();
});

it('logs out a locally signed-in SSO user back to /login without hitting OptiGate SLO', function () {
    [, $user] = createSyncedSsoEmployee(
        $this->dmb,
        'TOP-2571209',
        'abdillah@dutamall.com',
        ['sso_id' => 'optigate-name-id-123'],
    );

    $this->post(route('login.store'), [
        'email' => 'TOP-2571209',
        'password' => 'dev-master-2026',
    ])->assertRedirect(route('dashboard', ['tenant' => 'dmb']));

    $this->assertAuthenticatedAs($user);

    $this->get(route('sso.logout'))
        ->assertRedirect(route('login'));

    $this->assertGuest();
});

it('preserves pre-assigned roles when a Gate-provisioned user signs in via SAML SSO for the first time', function () {
    config()->set('services.saml2', [
        'metadata' => FakeIdentityProvider::metadataXml(),
        'sp_entityid' => FakeIdentityProvider::spEntityId(),
        'sp_acs' => 'saml/acs',
        'sp_sls' => 'saml/sls',
    ]);
    Socialite::forgetDrivers();

    [, $user] = createSyncedSsoEmployee(
        $this->hq,
        'NIK-SAML-HOD',
        FakeIdentityProvider::EMAIL,
    );
    $user->syncRoles(['hod']);

    expect($user->fresh()->sso_id)->toBeNull();

    Http::fake();

    $this->withSession(['state' => FakeIdentityProvider::STATE])
        ->get(FakeIdentityProvider::assertionResponseUrl())
        ->assertRedirect(route('dashboard', ['tenant' => 'hq'], absolute: false));

    $fresh = $user->fresh();
    expect(User::query()->where('email', FakeIdentityProvider::EMAIL)->count())->toBe(1)
        ->and($fresh->sso_id)->toBe(FakeIdentityProvider::EMAIL)
        ->and($fresh->getRoleNames()->all())->toBe(['hod'])
        ->and($this->app['auth']->guard()->check())->toBeTrue();
});

it('provisions missing employee accounts idempotently via app:provision-employee-accounts', function () {
    $empDmb = Employee::withoutGlobalScopes()->make([
        'optigate_user_id' => 'gate-dmb-1',
        'nik_employee' => 'DMB-001',
        'nama_employee' => 'Karyawan DMB',
        'email' => 'dmb001@dutamall.com',
        'is_active' => true,
    ]);
    $empDmb->tenant_id = $this->dmb->id;
    $empDmb->save();

    $empHq = Employee::withoutGlobalScopes()->make([
        'optigate_user_id' => 'gate-hq-1',
        'nik_employee' => 'HQ-001',
        'nama_employee' => 'Karyawan HQ',
        'email' => 'hq001@dutamall.com',
        'is_active' => true,
    ]);
    $empHq->tenant_id = $this->hq->id;
    $empHq->save();

    $empNoEmail = Employee::withoutGlobalScopes()->make([
        'optigate_user_id' => 'gate-no-email',
        'nik_employee' => 'HQ-002',
        'nama_employee' => 'Tanpa Email',
        'email' => null,
        'is_active' => true,
    ]);
    $empNoEmail->tenant_id = $this->hq->id;
    $empNoEmail->save();

    $this->artisan('app:provision-employee-accounts', ['--dry-run' => true])->assertSuccessful();
    expect(User::query()->whereIn('email', ['dmb001@dutamall.com', 'hq001@dutamall.com'])->count())->toBe(0);

    $this->artisan('app:provision-employee-accounts', ['--tenant' => 'dmb'])->assertSuccessful();
    expect($empDmb->fresh()->user)->not->toBeNull()
        ->and($empHq->fresh()->user)->toBeNull();

    $this->artisan('app:provision-employee-accounts')->assertSuccessful();
    expect($empHq->fresh()->user)->not->toBeNull()
        ->and($empHq->fresh()->user->getRoleNames()->all())->toBe(['karyawan'])
        ->and(User::query()->where('email', 'hq001@dutamall.com')->count())->toBe(1);

    // Idempotent rerun creates 0 duplicates.
    $this->artisan('app:provision-employee-accounts')->assertSuccessful();
    expect(User::query()->where('email', 'dmb001@dutamall.com')->count())->toBe(1)
        ->and(User::query()->where('email', 'hq001@dutamall.com')->count())->toBe(1);
});
