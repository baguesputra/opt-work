<?php

use App\Models\AuditEvent;
use App\Models\Department;
use App\Models\Employee;
use App\Models\Role;
use App\Models\Tenant;
use App\Models\User;
use App\Models\WorkOrder;
use App\Models\WorkType;
use Database\Seeders\RoleAndPermissionSeeder;
use Inertia\Testing\AssertableInertia as Assert;

beforeEach(function () {
    (new RoleAndPermissionSeeder)->run();
    $this->t1 = createTestTenant(['optigate_company_id' => 401, 'code' => 'dmb', 'name' => 'Duta Mall BJM']);
});

afterEach(function () {
    Tenant::forgetCurrent();
});

it('enforces append-only immutability on AuditEvent model', function () {
    initTenant('dmb');
    $emp = Employee::create(['nama_employee' => 'Immutable Emp']);
    $event = AuditEvent::record($emp, null, 'employee.ban');

    expect(fn () => $event->update(['action' => 'tampered']))
        ->toThrow(LogicException::class);

    expect(fn () => $event->delete())
        ->toThrow(LogicException::class);
});

it('recursively redacts sensitive keys before storing audit payloads', function () {
    $sanitized = AuditEvent::sanitizePayload([
        'email' => 'admin@example.com',
        'password' => 'super-secret',
        'nested' => [
            'api_key' => 'k-1234',
            'gate_token' => 'jwt-abc',
            'qr_image' => 'data:image/png;base64,...',
            'safe' => 'ok',
        ],
    ]);

    expect($sanitized['email'])->toBe('admin@example.com')
        ->and($sanitized['password'])->toBe('[REDACTED]')
        ->and($sanitized['nested']['api_key'])->toBe('[REDACTED]')
        ->and($sanitized['nested']['gate_token'])->toBe('[REDACTED]')
        ->and($sanitized['nested']['qr_image'])->toBe('[REDACTED]')
        ->and($sanitized['nested']['safe'])->toBe('ok');
});

it('records failed and successful logins and never stores passwords', function () {
    initTenant('dmb');
    $user = createUser(['tenant_id' => $this->t1->id]);
    $user->assignRole('karyawan');

    $this->post(route('login.store'), [
        'email' => $user->email,
        'password' => 'wrong-password-123',
    ]);

    $failed = AuditEvent::query()->where('action', 'auth.login.failed')->latest()->first();
    expect($failed)->not->toBeNull()
        ->and($failed->actor_email)->toBe($user->email)
        ->and(json_encode($failed->context))->not->toContain('wrong-password-123');

    $this->post(route('login.store'), [
        'email' => $user->email,
        'password' => 'password',
    ]);

    $login = AuditEvent::query()->where('action', 'auth.login')->latest()->first();
    expect($login)->not->toBeNull()
        ->and($login->actor_user_id)->toBe($user->id);
});

it('records SSO denial and password updates', function () {
    initTenant('dmb');
    $guest = createUser(['tenant_id' => $this->t1->id]);
    $guest->assignRole('guest');

    $this->post(route('login.store'), [
        'email' => $guest->email,
        'password' => 'password',
    ])->assertRedirect(route('sso.gagal'));

    expect(AuditEvent::query()->where('action', 'auth.sso.denied')->exists())->toBeTrue();

    $user = createUser(['tenant_id' => $this->t1->id]);
    $user->assignRole('karyawan');
    $this->actingAs($user)
        ->put('/settings/password', [
            'current_password' => 'password',
            'password' => 'NewPassword123!',
            'password_confirmation' => 'NewPassword123!',
        ]);

    $pwAudit = AuditEvent::query()->where('action', 'auth.password.updated')->latest()->first();
    expect($pwAudit)->not->toBeNull()
        ->and($pwAudit->actor_user_id)->toBe($user->id)
        ->and($pwAudit->after)->toBeNull();
});

it('records RBAC role creation and permission sync diffs', function () {
    initTenant('dmb');
    $super = makeSuperAdmin(createUser(['tenant_id' => $this->t1->id]));
    $super->assignRole('super_admin');

    $this->actingAs($super)
        ->post('/hak-akses', [
            'name' => 'auditor_cabang',
            'permissions' => ['dashboard.read'],
        ]);

    $role = Role::where('name', 'auditor_cabang')->firstOrFail();
    $created = AuditEvent::query()
        ->where('action', 'role.create')
        ->where('subject_id', (string) $role->id)
        ->first();
    expect($created)->not->toBeNull()
        ->and($created->after['permissions'])->toBe(['dashboard.read']);

    $this->actingAs($super)
        ->put("/hak-akses/{$role->id}/permissions", [
            'permissions' => ['dashboard.read', 'audit.read'],
        ]);

    $synced = AuditEvent::query()
        ->where('action', 'role.permissions.sync')
        ->where('subject_id', (string) $role->id)
        ->first();
    expect($synced)->not->toBeNull()
        ->and($synced->before['permissions'])->toBe(['dashboard.read'])
        ->and($synced->after['permissions'])->toBe(['audit.read', 'dashboard.read']);
});

it('records work type changes, work order deletion, and CSV exports', function () {
    initTenant('dmb');
    $admin = createUser(['tenant_id' => $this->t1->id]);
    $admin->assignRole('admin_tenant');

    $this->actingAs($admin)->post('/settings/work-types', [
        'name' => 'Sipil Audit Test',
    ]);
    $wt = WorkType::where('name', 'Sipil Audit Test')->firstOrFail();
    expect(AuditEvent::query()->where('action', 'work_type.create')->where('subject_id', $wt->id)->exists())->toBeTrue();

    $dept = Department::create(['kode_department' => 'ENG-AUD', 'nama_department' => 'Engineering']);
    $wo = WorkOrder::create([
        'nomor_wo' => 'WO-DEL-AUD',
        'requester_user_id' => $admin->id,
        'target_tenant_id' => $this->t1->id,
        'target_department_id' => $dept->id,
        'category' => 'normal',
        'title' => 'WO Dihapus',
        'description' => 'Audit test',
        'status' => 'waiting_hod',
        'released_at' => now(),
    ]);

    $this->actingAs($admin)->get('/dmb/work-orders/export')->assertOk()->streamedContent();
    expect(AuditEvent::query()->where('action', 'report.export.work_orders')->exists())->toBeTrue();

    $this->actingAs($admin)->delete("/dmb/work-orders/{$wo->id}");
    $delAudit = AuditEvent::query()->where('action', 'work_order.delete')->where('subject_id', $wo->id)->first();
    expect($delAudit)->not->toBeNull()
        ->and($delAudit->before['nomor_wo'])->toBe('WO-DEL-AUD');

    $exportRes = $this->actingAs($admin)->get('/settings/audit-logs/export');
    $exportRes->assertOk();
    $csv = $exportRes->streamedContent();
    expect(str_starts_with($csv, "\xEF\xBB\xBF"))->toBeTrue();
    expect($csv)->toContain('work_order.delete');
    expect(AuditEvent::query()->where('action', 'report.export.audit_logs')->exists())->toBeTrue();
});

it('filters by category/severity and detects repeated failed-login anomalies', function () {
    initTenant('dmb');
    $admin = createUser(['tenant_id' => $this->t1->id]);
    $admin->assignRole('admin_tenant');

    for ($i = 0; $i < 5; $i++) {
        AuditEvent::create([
            'tenant_id' => $this->t1->id,
            'actor_email' => 'attacker@example.com',
            'subject_type' => 'auth',
            'subject_id' => 'attacker@example.com',
            'action' => 'auth.login.failed',
            'ip_address' => '203.0.113.99',
        ]);
    }

    AuditEvent::recordSystem('report', 'work-orders', $admin, 'report.export.work_orders', tenantId: $this->t1->id);

    $this->actingAs($admin)
        ->get('/settings/audit-logs?category=data&severity=warning')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('settings/audit-logs/index')
            ->has('events.data', 1)
            ->where('events.data.0.action', 'report.export.work_orders')
            ->where('stats.securityAlerts24h', 5)
            ->where('stats.exportsAndDeletes', 1)
            ->has('anomalies', 2)
            ->where('anomalies.0.type', 'ip')
            ->where('anomalies.0.identifier', '203.0.113.99')
            ->where('anomalies.0.count', 5));
});
