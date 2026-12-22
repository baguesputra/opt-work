<?php

use App\Models\Department;
use App\Models\Employee;
use App\Models\Tenant;
use App\Models\WoEscalationLog;
use App\Models\WoEscalationRule;
use App\Models\WorkOrder;
use App\Notifications\WorkOrderDeadlineEscalated;
use App\WorkOrderCategory;
use App\WorkOrderStatus;
use Database\Seeders\RoleAndPermissionSeeder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Notification;

beforeEach(function () {
    (new RoleAndPermissionSeeder)->run();

    createTestTenant([
        'optigate_company_id' => 1,
        'code' => 'hq',
        'name' => 'Head Office',
    ]);
    createTestTenant([
        'optigate_company_id' => 2,
        'code' => 'dmb',
        'name' => 'Duta Mall Banjarmasin',
    ]);
});

afterEach(function () {
    Tenant::forgetCurrent();
});

it('denies escalation settings page without escalation.read permission', function () {
    $dmb = Tenant::where('code', 'dmb')->first();
    $user = createUser(['tenant_id' => $dmb->id]);
    $user->assignRole('karyawan');

    $this->actingAs($user)
        ->get('/settings/escalation')
        ->assertForbidden();
});

it('auto-creates default H+7, H+10, H+12 tiers and supports cross-branch HQ employee selection', function () {
    $hq = Tenant::where('code', 'hq')->first();
    $dmb = Tenant::where('code', 'dmb')->first();
    $superAdmin = makeSuperAdmin(createUser(['tenant_id' => null]));

    $hq->makeCurrent();
    $hqEmp = Employee::factory()->create([
        'nama_employee' => 'Direktur Operasional HQ',
        'is_active' => true,
        'number' => '081234567890',
    ]);
    createUser(['tenant_id' => $hq->id, 'employee_id' => $hqEmp->id, 'name' => $hqEmp->nama_employee]);
    Tenant::forgetCurrent();

    $this->actingAs($superAdmin)
        ->get('/settings/escalation?tenant_id='.$dmb->id)
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->component('settings/escalation/index')
            ->has('rules', 3)
            ->where('rules.0.days_overdue', 7)
            ->where('rules.0.label', 'Manager Cabang')
            ->where('rules.0.include_target_hod', false)
            ->where('rules.1.days_overdue', 10)
            ->where('rules.1.label', 'Direktur')
            ->where('rules.2.days_overdue', 12)
            ->where('rules.2.label', 'Direktur')
        );

    $rule7 = WoEscalationRule::withoutGlobalScope('tenant')
        ->where('tenant_id', $dmb->id)
        ->where('days_overdue', 7)
        ->firstOrFail();

    $this->actingAs($superAdmin)
        ->patch('/settings/escalation/rules/'.$rule7->id, [
            'days_overdue' => 7,
            'label' => 'Direktur Operasional',
            'include_target_hod' => false,
            'is_active' => true,
            'employee_ids' => [$hqEmp->id],
        ])
        ->assertRedirect();

    expect($rule7->fresh()->employees()->pluck('employees.id')->all())->toBe([$hqEmp->id]);
});

it('prevents non-superadmin from accessing another branch escalation settings', function () {
    $hq = Tenant::where('code', 'hq')->first();
    $dmb = Tenant::where('code', 'dmb')->first();
    $adminDmb = createUser(['tenant_id' => $dmb->id]);
    $adminDmb->assignRole('admin_tenant');

    $this->actingAs($adminDmb)
        ->get('/settings/escalation?tenant_id='.$hq->id)
        ->assertForbidden();
});

it('copies escalation rules from one branch to another', function () {
    $hq = Tenant::where('code', 'hq')->first();
    $dmb = Tenant::where('code', 'dmb')->first();
    $superAdmin = makeSuperAdmin(createUser(['tenant_id' => null]));

    $hq->makeCurrent();
    $hqEmp = Employee::factory()->create(['nama_employee' => 'VP Ops', 'is_active' => true]);
    Tenant::forgetCurrent();

    $rule = WoEscalationRule::withoutGlobalScope('tenant')->create([
        'tenant_id' => $hq->id,
        'days_overdue' => 14,
        'label' => 'Tahap Direksi',
        'include_target_hod' => true,
        'is_active' => true,
        'sort_order' => 10,
    ]);
    $rule->employees()->sync([$hqEmp->id]);

    $this->actingAs($superAdmin)
        ->post('/settings/escalation/copy', [
            'source_tenant_id' => $hq->id,
            'target_tenant_ids' => [$dmb->id],
        ])
        ->assertSessionHasNoErrors()
        ->assertRedirect();

    $copied = WoEscalationRule::withoutGlobalScope('tenant')
        ->where('tenant_id', $dmb->id)
        ->get();

    expect($copied)->toHaveCount(1)
        ->and($copied->first()->days_overdue)->toBe(14)
        ->and($copied->first()->employees()->pluck('employees.id')->all())->toBe([$hqEmp->id]);
});

it('runs structural H+3/H+5 plus custom H+7/H+10/H+12 rules and skips resigned employees safely', function () {
    Notification::fake();

    $hq = Tenant::where('code', 'hq')->first();
    $dmb = Tenant::where('code', 'dmb')->first();

    $dmb->makeCurrent();
    $hodUser = createUser(['tenant_id' => $dmb->id, 'name' => 'HOD Engineering']);
    $hodUser->assignRole('hod');
    $dept = Department::create([
        'kode_department' => 'ENG',
        'nama_department' => 'Engineering',
        'hod_user_id' => $hodUser->id,
    ]);
    $requester = createUser(['tenant_id' => $dmb->id]);

    $resignedEmp = Employee::factory()->create([
        'nama_employee' => 'Ex Manager',
        'is_active' => false,
    ]);
    $resignedUser = createUser(['tenant_id' => $dmb->id, 'employee_id' => $resignedEmp->id]);

    $gmUser = createUser(['tenant_id' => $dmb->id, 'name' => 'GM DMB']);
    $gmUser->assignRole('general_manager');

    $wo = WorkOrder::create([
        'nomor_wo' => 'WO-DYN-001',
        'requester_user_id' => $requester->id,
        'target_department_id' => $dept->id,
        'category' => WorkOrderCategory::Normal,
        'title' => 'Genset Overdue',
        'description' => 'Test dynamic escalation',
        'status' => WorkOrderStatus::InProgress,
        'assigned_at' => Carbon::today()->subDays(18),
        'deadline_date' => Carbon::today()->subDays(10),
        'is_escalated' => false,
        'extend_count' => 0,
    ]);
    Tenant::forgetCurrent();

    // HQ active director for H+7
    $hq->makeCurrent();
    $hqEmp = Employee::factory()->create(['nama_employee' => 'Direktur HQ', 'is_active' => true]);
    $hqUser = createUser(['tenant_id' => $hq->id, 'employee_id' => $hqEmp->id, 'name' => 'Direktur HQ']);
    Tenant::forgetCurrent();

    $rule7 = WoEscalationRule::withoutGlobalScope('tenant')->create([
        'tenant_id' => $dmb->id,
        'days_overdue' => 7,
        'label' => 'Manajemen HQ',
        'include_target_hod' => false,
        'is_active' => true,
        'sort_order' => 10,
    ]);
    $rule7->employees()->sync([$hqEmp->id]);

    // H+10 has ONLY resigned employee → must skip resignedUser and fallback to gmUser
    $rule10 = WoEscalationRule::withoutGlobalScope('tenant')->create([
        'tenant_id' => $dmb->id,
        'days_overdue' => 10,
        'label' => 'Eks Pejabat',
        'include_target_hod' => false,
        'is_active' => true,
        'sort_order' => 20,
    ]);
    $rule10->employees()->sync([$resignedEmp->id]);

    // H+12 not due yet (WO is 10 days late)
    $rule12 = WoEscalationRule::withoutGlobalScope('tenant')->create([
        'tenant_id' => $dmb->id,
        'days_overdue' => 12,
        'label' => 'Direksi Puncak',
        'include_target_hod' => false,
        'is_active' => true,
        'sort_order' => 30,
    ]);
    $rule12->employees()->sync([$hqEmp->id]);

    // Dry-run simulation must not send notifications or write logs
    $superAdmin = makeSuperAdmin(createUser(['tenant_id' => null]));
    $this->actingAs($superAdmin)
        ->getJson('/settings/escalation/simulate?tenant_id='.$dmb->id)
        ->assertOk()
        ->assertJsonCount(1, 'items')
        ->assertJsonPath('items.0.nomor_wo', 'WO-DYN-001');

    Notification::assertNothingSent();
    expect(WoEscalationLog::withoutGlobalScope('tenant')->count())->toBe(0);

    // Run real escalation
    Artisan::call('app:check-deadline-escalation');

    Notification::assertSentTo($hqUser, WorkOrderDeadlineEscalated::class, fn ($n) => $n->level === 'h7');
    Notification::assertSentTo($gmUser, WorkOrderDeadlineEscalated::class, fn ($n) => $n->level === 'h10');
    Notification::assertNotSentTo($resignedUser, WorkOrderDeadlineEscalated::class);
    Notification::assertSentTo($hodUser, WorkOrderDeadlineEscalated::class, fn ($n) => $n->level === 'h3');
    Notification::assertSentTo($hodUser, WorkOrderDeadlineEscalated::class, fn ($n) => $n->level === 'h5');

    $log10 = WoEscalationLog::withoutGlobalScope('tenant')
        ->where('wo_escalation_rule_id', $rule10->id)
        ->first();
    expect($log10)->not->toBeNull()
        ->and($log10->used_fallback)->toBeTrue();

    // Repeat run must NOT resend H+7 or H+10 (extend_cycle guard)
    Notification::fake();
    Artisan::call('app:check-deadline-escalation');
    Notification::assertNothingSent();

    // Increment extend_count (simulating approved deadline extend) → fires again
    $wo->forceFill(['extend_count' => 1])->save();
    Artisan::call('app:check-deadline-escalation');
    Notification::assertSentTo($hqUser, WorkOrderDeadlineEscalated::class, fn ($n) => $n->level === 'h7');
});
