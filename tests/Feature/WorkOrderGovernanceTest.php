<?php

use App\Models\AuditEvent;
use App\Models\Department;
use App\Models\Division;
use App\Models\Employee;
use App\Models\Position;
use App\Models\Tenant;
use App\Models\User;
use App\Models\WorkOrder;
use App\Notifications\WorkOrderConsolidated;
use App\Notifications\WorkOrderCreated;
use App\Notifications\WorkOrderRerouted;
use App\Notifications\WorkOrderVerified;
use App\Services\HodNotificationResolver;
use App\Services\StructuralAuthorityResolver;
use App\Services\WorkOrderRequestService;
use App\WorkOrderCategory;
use App\WorkOrderStatus;
use Database\Seeders\RoleAndPermissionSeeder;
use Illuminate\Support\Facades\Notification;

beforeEach(function () {
    (new RoleAndPermissionSeeder)->run();

    $this->dmb = createTestTenant([
        'optigate_company_id' => 'dmb-gate-1',
        'code' => 'dmb',
        'name' => 'Duta Mall Banjarmasin',
    ]);

    $this->bm = createTestTenant([
        'optigate_company_id' => 'bm-gate-2',
        'code' => 'bm',
        'name' => 'Big Mall Samarinda',
    ]);

    initTenant('dmb');
});

afterEach(function () {
    Tenant::forgetCurrent();
});

function createEmpWithUser(
    Tenant $tenant,
    ?Department $dept,
    ?Division $div,
    ?Position $pos,
    string $name,
    string $email,
    string $role = 'karyawan',
): array {
    $emp = Employee::withoutGlobalScopes()->make([
        'nik_employee' => fake()->unique()->numerify('TOP-#######'),
        'nama_employee' => $name,
        'email' => $email,
        'department_id' => $dept?->getKey(),
        'division_id' => $div?->getKey(),
        'position_id' => $pos?->getKey(),
        'is_active' => true,
    ]);
    $emp->tenant_id = $tenant->id;
    $emp->save();

    $user = createUser([
        'name' => $name,
        'email' => $email,
        'tenant_id' => $tenant->id,
        'employee_id' => $emp->getKey(),
        'auth_provider' => 'sso',
    ]);
    $user->assignRole($role);

    return [$emp, $user];
}

function makeDept(Tenant $tenant, string $code, string $name): Department
{
    $dept = Department::withoutGlobalScopes()->make([
        'kode_department' => $code,
        'nama_department' => $name,
        'is_active' => true,
    ]);
    $dept->tenant_id = $tenant->id;
    $dept->save();

    return $dept;
}

function makePos(Tenant $tenant, string $name, int $level, ?string $parentId = null): Position
{
    $pos = Position::withoutGlobalScopes()->make([
        'nama_position' => $name,
        'level' => $level,
        'parent_position_id' => $parentId,
        'is_active' => true,
    ]);
    $pos->tenant_id = $tenant->id;
    $pos->save();

    return $pos;
}

// ---------------------------------------------------------------------------
// 1A: Hybrid Structural Authority Recognition & Role Sync
// ---------------------------------------------------------------------------

it('recognizes structural HOD, SPV/Leader, and Administration as target handlers even with karyawan role', function () {
    initTenant('dmb');

    $eng = makeDept($this->dmb, 'DMB-ENG', 'Engineering');
    $spvPos = makePos($this->dmb, 'Supervisor', 5);
    $leaderPos = makePos($this->dmb, 'Leader', 6, $spvPos->id);
    $adminPos = makePos($this->dmb, 'Administration', 7, $spvPos->id);
    $techPos = makePos($this->dmb, 'Teknisi Listrik', 7, $leaderPos->id);

    [$hodEmp, $hodUser] = createEmpWithUser($this->dmb, $eng, null, $spvPos, 'Topo Sayuto', 'topo@dutamall.com');
    $eng->forceFill(['hod_employee_id' => $hodEmp->id, 'hod_user_id' => $hodUser->id])->save();

    [, $leaderUser] = createEmpWithUser($this->dmb, $eng, null, $leaderPos, 'Agus Purwanto', 'agus@dutamall.com');
    [, $adminUser] = createEmpWithUser($this->dmb, $eng, null, $adminPos, 'Annafi Admin', 'annafi@dutamall.com');
    [$techEmp, $techUser] = createEmpWithUser($this->dmb, $eng, null, $techPos, 'Purwanto Teknisi', 'purwanto@dutamall.com');

    $it = makeDept($this->dmb, 'DMB-IT', 'IT-CCTV');
    [, $requester] = createEmpWithUser($this->dmb, $it, null, null, 'Staff IT', 'staffit@dutamall.com');

    $wo = WorkOrder::create([
        'nomor_wo' => 'WO-DMB-STRUCT-1',
        'requester_user_id' => $requester->id,
        'target_tenant_id' => $this->dmb->id,
        'target_department_id' => $eng->id,
        'category' => WorkOrderCategory::Normal,
        'title' => 'Panel listrik gedung',
        'description' => 'MCB utama perlu dicek',
        'status' => WorkOrderStatus::WaitingHod,
        'released_at' => now(),
    ]);

    $recipients = app(HodNotificationResolver::class)->resolveForWorkOrder($wo)->pluck('id')->all();
    expect($recipients)->toContain($hodUser->id, $leaderUser->id, $adminUser->id)
        ->not->toContain($techUser->id);

    $service = app(WorkOrderRequestService::class);
    expect($service->isTargetHandler($hodUser, $wo))->toBeTrue()
        ->and($service->isTargetHandler($leaderUser, $wo))->toBeTrue()
        ->and($service->isTargetHandler($adminUser, $wo))->toBeTrue()
        ->and($service->isTargetHandler($techUser, $wo))->toBeFalse();

    // Admin Dept still wearing only `karyawan` role sees the WO in index, show, and can acceptAndAssign
    $this->actingAs($adminUser)->get(route('work-orders.index', ['tenant' => 'dmb']))
        ->assertOk()
        ->assertInertia(fn ($page) => $page->where('workOrders.data.0.id', $wo->id));

    $this->actingAs($adminUser)->get(route('work-orders.show', ['tenant' => 'dmb', 'workOrder' => $wo->id]))
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->where('can_handle_target', true)
            ->where('can_assign_target', true));

    $this->actingAs($adminUser)->post(route('work-orders.accept-assign', ['tenant' => 'dmb', 'workOrder' => $wo->id]), [
        'employees' => [$techEmp->id],
        'assignment_notes' => 'Tolong cek MCB lantai 2.',
    ])->assertRedirect();

    expect($wo->fresh()->status)->toBe(WorkOrderStatus::Assigned);
});

it('syncs structural roles non-destructively and skips employees with manual Super Admin override', function () {
    initTenant('dmb');

    $eng = makeDept($this->dmb, 'DMB-ENG', 'Engineering');
    $spvPos = makePos($this->dmb, 'Supervisor', 5);
    $leaderPos = makePos($this->dmb, 'Leader', 6, $spvPos->id);
    $adminPos = makePos($this->dmb, 'Administration', 7, $spvPos->id);
    $manualPos = makePos($this->dmb, 'Administration Override', 7, $spvPos->id);
    $staffPos = makePos($this->dmb, 'Teknisi Listrik', 7, $leaderPos->id);

    [$hodEmp, $hodUser] = createEmpWithUser($this->dmb, $eng, null, $spvPos, 'HOD Eng', 'hod@dutamall.com');
    $eng->forceFill(['hod_employee_id' => $hodEmp->id])->save();

    [, $leaderUser] = createEmpWithUser($this->dmb, $eng, null, $leaderPos, 'Leader Eng', 'leader@dutamall.com');
    [, $adminUser] = createEmpWithUser($this->dmb, $eng, null, $adminPos, 'Admin Eng', 'admin@dutamall.com');
    [$overrideEmp, $overrideUser] = createEmpWithUser($this->dmb, $eng, null, $manualPos, 'Override Admin', 'override@dutamall.com');
    [, $staffUser] = createEmpWithUser($this->dmb, $eng, null, $staffPos, 'Staff Biasa', 'staff@dutamall.com');

    AuditEvent::record($overrideEmp, $hodUser, 'akun.roles.sync', ['roles' => ['karyawan']], ['roles' => ['karyawan']]);

    $this->artisan('app:sync-structural-roles', ['--tenant' => 'dmb'])->assertSuccessful();

    expect($hodUser->fresh()->hasRole('hod'))->toBeTrue()
        ->and($leaderUser->fresh()->hasRole('team_leader'))->toBeTrue()
        ->and($adminUser->fresh()->hasRole('staf_admin_dept'))->toBeTrue()
        ->and($overrideUser->fresh()->hasRole('staf_admin_dept'))->toBeFalse()
        ->and($staffUser->fresh()->getRoleNames()->all())->toBe(['karyawan']);
});

// ---------------------------------------------------------------------------
// 2A: Origin Approver Target Correction + Multi-Unit Auto-Split
// ---------------------------------------------------------------------------

it('allows origin approver to correct target unit and spawn multi-unit child WOs independently', function () {
    Notification::fake();
    initTenant('dmb');

    $it = makeDept($this->dmb, 'DMB-IT', 'IT-CCTV');
    $eng = makeDept($this->dmb, 'DMB-ENG', 'Engineering');
    $bs = makeDept($this->dmb, 'DMB-BS', 'Building Service');
    $bmEng = makeDept($this->bm, 'BM-ENG', 'Engineering BM');

    $itHeadPos = makePos($this->dmb, 'Supervisor IT', 5);
    $itStaffPos = makePos($this->dmb, 'Staff IT', 7, $itHeadPos->id);

    [$itHodEmp, $itHod] = createEmpWithUser($this->dmb, $it, null, $itHeadPos, 'HOD IT', 'hodit@dutamall.com', 'hod');
    $it->forceFill(['hod_employee_id' => $itHodEmp->id, 'hod_user_id' => $itHod->id])->save();
    [, $itStaff] = createEmpWithUser($this->dmb, $it, null, $itStaffPos, 'Staff IT', 'staffit2@dutamall.com', 'karyawan');

    [$engHodEmp, $engHod] = createEmpWithUser($this->dmb, $eng, null, null, 'HOD Eng', 'hodeng@dutamall.com', 'hod');
    $eng->forceFill(['hod_employee_id' => $engHodEmp->id])->save();

    [$bmHodEmp, $bmHod] = createEmpWithUser($this->bm, $bmEng, null, null, 'HOD Eng BM', 'hodbm@dutamall.com', 'hod');
    $bmEng->forceFill(['hod_employee_id' => $bmHodEmp->id])->save();

    // Staff IT keliru mengirim ke Building Service; Atasan IT mengubah ke Engineering DMB + split ke Engineering BM
    $wo = WorkOrder::create([
        'nomor_wo' => 'WO-DMB-SPLIT-1',
        'requester_user_id' => $itStaff->id,
        'target_tenant_id' => $this->dmb->id,
        'target_department_id' => $bs->id,
        'category' => WorkOrderCategory::Normal,
        'title' => 'Bocor plafon kena panel & CCTV',
        'description' => 'Butuh penanganan kelistrikan dan plafon',
        'status' => WorkOrderStatus::PendingDeptApproval,
        'released_at' => null,
    ]);

    $this->actingAs($itHod)->post(route('work-orders.request.approve', ['tenant' => 'dmb', 'workOrder' => $wo->id]), [
        'target_tenant_id' => $this->dmb->id,
        'target_department_id' => $eng->id,
        'adjustment_notes' => 'Dialihkan ke Engineering karena terkait kelistrikan.',
        'additional_targets' => [
            [
                'target_tenant_id' => $this->bm->id,
                'target_department_id' => $bmEng->id,
                'notes' => 'Bantu inspeksi perangkat kembar di cabang BM.',
            ],
        ],
    ])->assertRedirect();

    $wo->refresh();
    $children = $wo->childWorkOrders()->get();

    expect($wo->status)->toBe(WorkOrderStatus::WaitingHod)
        ->and($wo->target_department_id)->toBe($eng->id)
        ->and($wo->released_at)->not->toBeNull()
        ->and($children)->toHaveCount(1)
        ->and($children->first()->target_tenant_id)->toBe($this->bm->id)
        ->and($children->first()->target_department_id)->toBe($bmEng->id)
        ->and($children->first()->status)->toBe(WorkOrderStatus::WaitingHod)
        ->and($children->first()->description)->toContain('[Catatan Atasan untuk unit ini]');

    Notification::assertSentTo($engHod, WorkOrderCreated::class);
    Notification::assertSentTo($bmHod, WorkOrderCreated::class);

    // Duplicate additional unit equal to primary is rejected
    $woDup = WorkOrder::create([
        'nomor_wo' => 'WO-DMB-SPLIT-2',
        'requester_user_id' => $itStaff->id,
        'target_tenant_id' => $this->dmb->id,
        'target_department_id' => $eng->id,
        'category' => WorkOrderCategory::Normal,
        'title' => 'Tes split duplikat',
        'description' => 'Harus ditolak',
        'status' => WorkOrderStatus::PendingDeptApproval,
        'released_at' => null,
    ]);

    $this->actingAs($itHod)->post(route('work-orders.request.approve', ['tenant' => 'dmb', 'workOrder' => $woDup->id]), [
        'additional_targets' => [
            ['target_tenant_id' => $this->dmb->id, 'target_department_id' => $eng->id],
        ],
    ])->assertSessionHasErrors('additional_targets');
});

// ---------------------------------------------------------------------------
// 3A: Consolidation / Merge Double WO into Active Parent + Co-Requester
// ---------------------------------------------------------------------------

it('consolidates duplicate WO into an active parent WO and grants co-requester visibility & completion alert', function () {
    Notification::fake();
    initTenant('dmb');

    $eng = makeDept($this->dmb, 'DMB-ENG', 'Engineering');
    $it = makeDept($this->dmb, 'DMB-IT', 'IT-CCTV');

    [$engHodEmp, $engHod] = createEmpWithUser($this->dmb, $eng, null, null, 'HOD Eng', 'hodeng3@dutamall.com', 'hod');
    $eng->forceFill(['hod_employee_id' => $engHodEmp->id])->save();
    [$techEmp] = createEmpWithUser($this->dmb, $eng, null, null, 'Teknisi 1', 'tech3@dutamall.com', 'karyawan');

    [, $requesterA] = createEmpWithUser($this->dmb, $it, null, null, 'Pelapor Pertama', 'reqa@dutamall.com', 'karyawan');
    [, $requesterB] = createEmpWithUser($this->dmb, $it, null, null, 'Pelapor Kedua', 'reqb@dutamall.com', 'karyawan');

    $parent = WorkOrder::create([
        'nomor_wo' => 'WO-DMB-PARENT-1',
        'requester_user_id' => $requesterA->id,
        'target_tenant_id' => $this->dmb->id,
        'target_department_id' => $eng->id,
        'category' => WorkOrderCategory::Normal,
        'title' => 'AC Lobby Utama Mati',
        'description' => 'AC lobby lantai 1 panas',
        'status' => WorkOrderStatus::InProgress,
        'assigned_at' => now(),
        'assigned_employees' => [$techEmp->id],
        'released_at' => now(),
    ]);

    $duplicate = WorkOrder::create([
        'nomor_wo' => 'WO-DMB-DUP-2',
        'requester_user_id' => $requesterB->id,
        'target_tenant_id' => $this->dmb->id,
        'target_department_id' => $eng->id,
        'category' => WorkOrderCategory::Normal,
        'title' => 'AC Pintu Lobby Panas',
        'description' => 'AC area lobby terasa panas',
        'status' => WorkOrderStatus::WaitingHod,
        'released_at' => now(),
    ]);

    // Merge candidates endpoint lists parent
    $this->actingAs($engHod)
        ->getJson(route('work-orders.merge-candidates', ['tenant' => 'dmb', 'workOrder' => $duplicate->id]))
        ->assertOk()
        ->assertJsonFragment(['nomor_wo' => 'WO-DMB-PARENT-1']);

    $this->actingAs($engHod)->post(route('work-orders.consolidate', ['tenant' => 'dmb', 'workOrder' => $duplicate->id]), [
        'target_work_order_id' => $parent->id,
        'notes' => 'Keluhan sama dengan laporan pagi.',
    ])->assertRedirect(route('work-orders.show', ['tenant' => 'dmb', 'workOrder' => $parent->id]));

    $duplicate->refresh();
    expect($duplicate->status)->toBe(WorkOrderStatus::Merged)
        ->and($duplicate->merged_into_work_order_id)->toBe($parent->id);

    Notification::assertSentTo($requesterB, WorkOrderConsolidated::class);

    // Co-Requester B now has access to view & see Parent WO in index
    $this->actingAs($requesterB)->get(route('work-orders.show', ['tenant' => 'dmb', 'workOrder' => $parent->id]))
        ->assertOk()
        ->assertInertia(fn ($page) => $page->where('merged_requests.0.nomor_wo', 'WO-DMB-DUP-2'));

    $this->actingAs($requesterB)->get(route('work-orders.index', ['tenant' => 'dmb']))
        ->assertOk()
        ->assertInertia(fn ($page) => $page->where(
            'workOrders.data',
            fn ($items) => collect($items)->pluck('id')->contains($parent->id)
                && collect($items)->pluck('id')->contains($duplicate->id)
        ));

    // When parent WO closes (submit -> verify), Co-Requester B also receives WorkOrderVerified!
    $parent->update(['status' => WorkOrderStatus::PendingVerify]);
    app(\App\Services\WorkOrderService::class)->approve($engHod, $parent);

    Notification::assertSentTo($requesterA, WorkOrderVerified::class);
    Notification::assertSentTo($requesterB, WorkOrderVerified::class);
});

// ---------------------------------------------------------------------------
// 4A: Target Unit Re-route with 3-Way Notification & Anti Ping-Pong Guard (max 2x)
// ---------------------------------------------------------------------------

it('allows target handler to reroute WO up to 2 times and reserves 3rd+ reroute for GM/Admin', function () {
    Notification::fake();
    initTenant('dmb');

    $it = makeDept($this->dmb, 'DMB-IT', 'IT-CCTV');
    $eng = makeDept($this->dmb, 'DMB-ENG', 'Engineering');
    $bs = makeDept($this->dmb, 'DMB-BS', 'Building Service');
    $hr = makeDept($this->dmb, 'DMB-HR', 'HRD-GA');

    [$itHodEmp, $itHod] = createEmpWithUser($this->dmb, $it, null, null, 'HOD IT', 'hodit4@dutamall.com', 'hod');
    $it->forceFill(['hod_employee_id' => $itHodEmp->id])->save();

    [$engHodEmp, $engHod] = createEmpWithUser($this->dmb, $eng, null, null, 'HOD Eng', 'hodeng4@dutamall.com', 'hod');
    $eng->forceFill(['hod_employee_id' => $engHodEmp->id])->save();

    [$bsHodEmp, $bsHod] = createEmpWithUser($this->dmb, $bs, null, null, 'HOD BS', 'hodbs4@dutamall.com', 'hod');
    $bs->forceFill(['hod_employee_id' => $bsHodEmp->id])->save();

    [$hrHodEmp, $hrHod] = createEmpWithUser($this->dmb, $hr, null, null, 'HOD HR', 'hodhr4@dutamall.com', 'hod');
    $hr->forceFill(['hod_employee_id' => $hrHodEmp->id])->save();

    [, $requester] = createEmpWithUser($this->dmb, $hr, null, null, 'Staff HR', 'staffhr4@dutamall.com', 'karyawan');
    [, $gm] = createEmpWithUser($this->dmb, null, null, null, 'General Manager', 'gm4@dutamall.com', 'general_manager');

    $wo = WorkOrder::create([
        'nomor_wo' => 'WO-DMB-REROUTE-1',
        'requester_user_id' => $requester->id,
        'target_tenant_id' => $this->dmb->id,
        'target_department_id' => $eng->id,
        'category' => WorkOrderCategory::Normal,
        'title' => 'Perbaikan akses pintu ruang HR',
        'description' => 'Pembaca kartu error',
        'status' => WorkOrderStatus::PendingDeptApproval,
        'released_at' => null,
    ]);

    // Origin HOD approves
    app(WorkOrderRequestService::class)->approve($hrHod, $wo);

    // Reroute #1: Engineering HOD -> IT-CCTV (should not require re-approval!)
    $this->actingAs($engHod)->post(route('work-orders.reroute', ['tenant' => 'dmb', 'workOrder' => $wo->id]), [
        'target_tenant_id' => $this->dmb->id,
        'target_department_id' => $it->id,
        'reason' => 'Access control RFID adalah wilayah kerja IT-CCTV.',
    ])->assertRedirect();

    $wo->refresh();
    expect($wo->target_department_id)->toBe($it->id)
        ->and($wo->status)->toBe(WorkOrderStatus::WaitingHod)
        ->and($wo->reroute_count)->toBe(1);

    Notification::assertSentTo([$itHod, $requester, $hrHod], WorkOrderRerouted::class);

    // Reroute to same unit is blocked
    $this->actingAs($itHod)->post(route('work-orders.reroute', ['tenant' => 'dmb', 'workOrder' => $wo->id]), [
        'target_tenant_id' => $this->dmb->id,
        'target_department_id' => $it->id,
        'reason' => 'Unit sama harus ditolak.',
    ])->assertSessionHasErrors('target_department_id');

    // Reroute #2: IT HOD -> Building Service
    $this->actingAs($itHod)->post(route('work-orders.reroute', ['tenant' => 'dmb', 'workOrder' => $wo->id]), [
        'target_tenant_id' => $this->dmb->id,
        'target_department_id' => $bs->id,
        'reason' => 'Pintu fisiknya kendala engsel Building Service.',
    ])->assertRedirect();

    expect($wo->fresh()->reroute_count)->toBe(2);

    // Reroute #3 by Building Service HOD is blocked by anti ping-pong guard (403)
    $this->actingAs($bsHod)->post(route('work-orders.reroute', ['tenant' => 'dmb', 'workOrder' => $wo->id]), [
        'target_tenant_id' => $this->dmb->id,
        'target_department_id' => $eng->id,
        'reason' => 'Lempar balik ke Engineering.',
    ])->assertForbidden();

    // GM overrides anti ping-pong lock cleanly
    $this->actingAs($gm)->post(route('work-orders.reroute', ['tenant' => 'dmb', 'workOrder' => $wo->id]), [
        'target_tenant_id' => $this->dmb->id,
        'target_department_id' => $eng->id,
        'reason' => 'Keputusan GM: Engineering tangani bersama vendor.',
    ])->assertRedirect();

    expect($wo->fresh()->target_department_id)->toBe($eng->id)
        ->and($wo->fresh()->reroute_count)->toBe(3);
});
