<?php

use App\Models\Employee;
use App\Models\Tenant;
use Database\Seeders\RoleAndPermissionSeeder;

beforeEach(function () {
    $this->hq = createTestTenant([
        'optigate_company_id' => '9001',
        'code' => 'hq',
        'name' => 'Head Office',
    ]);
    (new RoleAndPermissionSeeder)->run();
});

afterEach(function () {
    Tenant::forgetCurrent();
});

it('rejects password login for a user holding no role', function () {
    $user = createUser(['tenant_id' => $this->hq->id]);

    $this->post(route('login.store'), [
        'email' => $user->email,
        'password' => 'password',
    ])->assertRedirect(route('sso.gagal'))
        ->assertSessionHas('saml.denial_reason', 'no_role');

    $this->assertGuest();
});

it('lands a role-holding user with a home tenant on their dashboard', function () {
    $user = createUser(['tenant_id' => $this->hq->id]);
    $user->assignRole('karyawan');

    $this->post(route('login.store'), [
        'email' => $user->email,
        'password' => 'password',
    ])->assertRedirect(route('dashboard', ['tenant' => 'hq']));

    $this->assertAuthenticatedAs($user);
});

it('lands a platform super admin on the central admin panel', function () {
    $user = makeSuperAdmin(createUser());
    $user->assignRole('super_admin');

    $this->post(route('login.store'), [
        'email' => $user->email,
        'password' => 'password',
    ])->assertRedirect(route('admin.dashboard'));

    $this->assertAuthenticatedAs($user);
});

it('lands a flag-only platform super admin without any Spatie role', function () {
    // The is_super_admin flag and the super_admin role are independent
    // mechanisms (Task 3): the flag alone must still reach the admin panel.
    $user = makeSuperAdmin(createUser());

    $this->post(route('login.store'), [
        'email' => $user->email,
        'password' => 'password',
    ])->assertRedirect(route('admin.dashboard'));

    $this->assertAuthenticatedAs($user);
});

it('denies a role-holding user whose account has no tenant membership', function () {
    // Role but no home tenant and no platform flag: nowhere to land.
    $user = createUser();
    $user->assignRole('karyawan');

    $this->post(route('login.store'), [
        'email' => $user->email,
        'password' => 'password',
    ])->assertRedirect(route('sso.gagal'))
        ->assertSessionHas('saml.denial_reason', 'no_tenant');

    $this->assertGuest();
});

it('sees roles granted after login on the next request', function () {
    $user = createUser(['tenant_id' => $this->hq->id]);
    $user->assignRole('karyawan');

    $this->post(route('login.store'), [
        'email' => $user->email,
        'password' => 'password',
    ]);

    // Roles assigned mid-session are picked up per request — the session
    // never snapshots the permission set at login time.
    $user->givePermissionTo('employee.read');

    $this->actingAs($user)
        ->get(route('employees.show', ['tenant' => 'hq', 'employee' => Employee::factory()->create()->id]))
        ->assertOk();
});

it('lands a non-superadmin directly on their linked employee profile branch even when users.tenant_id is null', function () {
    initTenant('hq');
    $employee = Employee::create(['nama_employee' => 'Staf Cabang HQ']);
    Tenant::forgetCurrent();

    $user = createUser([
        'tenant_id' => null,
        'employee_id' => $employee->id,
    ]);
    $user->assignRole('karyawan');

    $this->post(route('login.store'), [
        'email' => $user->email,
        'password' => 'password',
    ])->assertRedirect(route('dashboard', ['tenant' => 'hq']));

    expect($user->fresh()->tenant_id)->toBe($this->hq->id);
});

it('redirects authenticated users from root straight to their profile mall or admin panel', function () {
    $branchUser = createUser(['tenant_id' => $this->hq->id]);
    $branchUser->assignRole('karyawan');

    $this->actingAs($branchUser)
        ->get(route('home'))
        ->assertRedirect(route('dashboard', ['tenant' => 'hq']));

    $roleSuperAdmin = createUser(['is_super_admin' => false]);
    $roleSuperAdmin->assignRole('super_admin');

    $this->actingAs($roleSuperAdmin)
        ->get(route('home'))
        ->assertRedirect(route('admin.dashboard'));
});

it('redirects a guest-only account to the activation waiting page instead of 403', function () {
    $guestUser = createUser(['tenant_id' => $this->hq->id]);
    $guestUser->assignRole('guest');

    $this->post(route('login.store'), [
        'email' => $guestUser->email,
        'password' => 'password',
    ])->assertRedirect(route('sso.gagal'))
        ->assertSessionHas('saml.denial_reason', 'guest_provisioning');

    $this->assertGuest();

    $this->actingAs($guestUser)
        ->get(route('dashboard', ['tenant' => 'hq']))
        ->assertRedirect(route('sso.gagal'))
        ->assertSessionHas('saml.denial_reason', 'guest_provisioning');
});
