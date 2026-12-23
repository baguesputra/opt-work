<?php

use App\Models\AuditEvent;
use App\Models\Employee;
use App\Models\Tenant;
use App\Models\User;
use Database\Seeders\RoleAndPermissionSeeder;
use Illuminate\Support\Facades\DB;
use Inertia\Testing\AssertableInertia as Assert;

beforeEach(function () {
    (new RoleAndPermissionSeeder)->run();
    $this->t1 = createTestTenant(['optigate_company_id' => 301, 'code' => 'dmb', 'name' => 'Duta Mall BJM']);
    $this->t2 = createTestTenant(['optigate_company_id' => 302, 'code' => 'dmp', 'name' => 'Duta Mall PLK']);
});

afterEach(function () {
    Tenant::forgetCurrent();
});

it('forbids audit log viewer without audit.read permission', function () {
    initTenant('dmb');
    $user = User::factory()->create(['tenant_id' => $this->t1->id]);
    $user->assignRole('karyawan');

    $this->actingAs($user)
        ->get('/settings/audit-logs')
        ->assertForbidden();
});

it('isolates audit log entries per tenant for admin_tenant', function () {
    initTenant('dmb');
    $admin = User::factory()->create(['tenant_id' => $this->t1->id]);
    $admin->assignRole('admin_tenant');
    $emp1 = Employee::create(['nama_employee' => 'Emp DMB']);

    AuditEvent::record($emp1, $admin, 'employee.ban', ['banned_at' => null], ['banned_at' => '2026-12-20']);
    Tenant::forgetCurrent();

    initTenant('dmp');
    $emp2 = Employee::create(['nama_employee' => 'Emp DMP']);
    $admin2 = User::factory()->create(['tenant_id' => $this->t2->id]);
    AuditEvent::record($emp2, $admin2, 'employee.unban', ['banned_at' => '2026-12-20'], ['banned_at' => null]);
    Tenant::forgetCurrent();

    initTenant('dmb');
    $this->actingAs($admin)
        ->get('/settings/audit-logs')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('settings/audit-logs/index')
            ->has('events.data', 1)
            ->where('events.data.0.action', 'employee.ban')
            ->where('events.data.0.tenant_code', 'dmb'));
});

it('allows super admin to filter audit logs across tenants and by action', function () {
    initTenant('dmb');
    $super = makeSuperAdmin(User::factory()->create());
    $super->assignRole('super_admin');
    $emp1 = Employee::create(['nama_employee' => 'Emp DMB']);
    AuditEvent::record($emp1, $super, 'employee.ban');
    Tenant::forgetCurrent();

    initTenant('dmp');
    $emp2 = Employee::create(['nama_employee' => 'Emp DMP']);
    AuditEvent::record($emp2, $super, 'akun.roles.sync');
    Tenant::forgetCurrent();

    $this->actingAs($super)
        ->get('/settings/audit-logs?tenant_id=all&action=akun.roles.sync')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('settings/audit-logs/index')
            ->has('events.data', 1)
            ->where('events.data.0.action', 'akun.roles.sync')
            ->where('events.data.0.tenant_code', 'dmp'));
});

it('builds MySQL-safe DISTINCT action query without ordering by created_at', function () {
    initTenant('dmb');
    $admin = User::factory()->create(['tenant_id' => $this->t1->id]);
    $admin->assignRole('admin_tenant');
    $emp = Employee::create(['nama_employee' => 'Emp DMB']);
    AuditEvent::record($emp, $admin, 'employee.ban');
    AuditEvent::record($emp, $admin, 'akun.roles.sync');

    $distinctSql = [];
    DB::listen(function ($query) use (&$distinctSql) {
        if (str_contains(strtolower($query->sql), 'distinct') && str_contains(strtolower($query->sql), 'audit_events')) {
            $distinctSql[] = strtolower($query->sql);
        }
    });

    $this->actingAs($admin)
        ->get('/settings/audit-logs')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('settings/audit-logs/index')
            ->where('actions', ['akun.roles.sync', 'employee.ban']));

    expect($distinctSql)->not->toBeEmpty();
    foreach ($distinctSql as $sql) {
        expect($sql)->not->toContain('created_at');
    }
});
