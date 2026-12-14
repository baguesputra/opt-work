<?php

use App\ExtendRequestStatus;
use App\Models\Department;
use App\Models\Employee;
use App\Models\ExtendRequest;
use App\Models\Tenant;
use App\Models\WorkOrder;
use App\Models\WorkOrderHold;
use App\Services\WorkPlanningService;
use App\WorkOrderCategory;
use App\WorkOrderHoldCategory;
use App\WorkOrderStatus;
use Database\Seeders\RoleAndPermissionSeeder;
use Illuminate\Support\Carbon;
use Inertia\Testing\AssertableInertia as Assert;

beforeEach(function () {
    (new RoleAndPermissionSeeder)->run();
    $this->dmb = createTestTenant([
        'optigate_company_id' => 10,
        'code' => 'dmb',
        'name' => 'Duta Mall Banjarmasin',
    ]);
    initTenant('dmb');
});

afterEach(function () {
    Carbon::setTestNow();
    Tenant::forgetCurrent();
});

/**
 * @return array{0: Employee, 1: \App\Models\User}
 */
function makeUxActor(Tenant $tenant, Department $dept, string $name, string $role = 'karyawan'): array
{
    $emp = Employee::factory()->create([
        'tenant_id' => $tenant->getKey(),
        'department_id' => $dept->getKey(),
        'nama_employee' => $name,
    ]);
    $user = createUser([
        'tenant_id' => $tenant->getKey(),
        'employee_id' => $emp->getKey(),
        'name' => $name,
    ]);
    $user->assignRole($role);

    return [$emp, $user];
}

it('serves role-aware work-orders index tabs, global allStats, and live Inertia navCounts', function () {
    initTenant('dmb');

    $eng = Department::create([
        'tenant_id' => $this->dmb->getKey(),
        'kode_department' => 'DMB-ENG',
        'nama_department' => 'Engineering',
    ]);
    $ops = Department::create([
        'tenant_id' => $this->dmb->getKey(),
        'kode_department' => 'DMB-OPS',
        'nama_department' => 'Operational',
    ]);

    [, $requester] = makeUxActor($this->dmb, $ops, 'Pemohon OPS', 'karyawan');
    [$techEmp, $techUser] = makeUxActor($this->dmb, $eng, 'Teknisi Lapangan', 'karyawan');
    [$hodEmp, $hodUser] = makeUxActor($this->dmb, $eng, 'HOD Engineering', 'hod');
    $eng->update(['hod_user_id' => $hodUser->getKey(), 'hod_employee_id' => $hodEmp->getKey()]);

    $woAssigned = WorkOrder::create([
        'nomor_wo' => 'WO-UX-001',
        'requester_user_id' => $requester->getKey(),
        'target_tenant_id' => $this->dmb->getKey(),
        'target_department_id' => $eng->getKey(),
        'category' => WorkOrderCategory::Normal,
        'title' => 'Perbaikan Panel Listrik Lt.1',
        'description' => 'MCB tripping',
        'status' => WorkOrderStatus::Assigned,
        'assigned_at' => now(),
        'deadline_date' => now()->addDays(3),
        'assigned_employees' => [$techEmp->getKey()],
        'released_at' => now(),
    ]);

    $woHold = WorkOrder::create([
        'nomor_wo' => 'WO-UX-002',
        'requester_user_id' => $requester->getKey(),
        'target_tenant_id' => $this->dmb->getKey(),
        'target_department_id' => $eng->getKey(),
        'category' => WorkOrderCategory::Normal,
        'title' => 'Ganti Bearing Pompa Air',
        'description' => 'Menunggu bearing dari Purchasing',
        'status' => WorkOrderStatus::OnHold,
        'assigned_at' => now(),
        'deadline_date' => now()->addDays(4),
        'assigned_employees' => [$techEmp->getKey()],
        'released_at' => now(),
    ]);

    WorkOrderHold::create([
        'tenant_id' => $this->dmb->getKey(),
        'work_order_id' => $woHold->getKey(),
        'category' => WorkOrderHoldCategory::WaitingMaterial,
        'reason' => 'Menunggu bearing SKF',
        'started_at' => now()->subHours(2),
        'created_by' => $techUser->getKey(),
    ]);

    $woWaiting = WorkOrder::create([
        'nomor_wo' => 'WO-UX-003',
        'requester_user_id' => $requester->getKey(),
        'target_tenant_id' => $this->dmb->getKey(),
        'target_department_id' => $eng->getKey(),
        'category' => WorkOrderCategory::Accident,
        'title' => 'Kaca Pintu Utama Retak',
        'description' => 'Butuh peninjauan cepat unit Engineering',
        'status' => WorkOrderStatus::WaitingHod,
        'released_at' => now(),
    ]);

    // Requester sees tab=mine (their 3 requested WOs)
    $this->actingAs($requester)
        ->get(route('work-orders.index', ['tenant' => 'dmb', 'tab' => 'mine']))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('tab', 'mine')
            ->where('allStats.total', 3)
            ->where('allStats.onHold', 1)
            ->has('workOrders.data', 3)
        );

    // Technician sees live myAssignments navCount and their 2 visible WOs
    $this->actingAs($techUser)
        ->get(route('work-orders.index', ['tenant' => 'dmb', 'tab' => 'all']))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('tab', 'all')
            ->where('navCounts.myAssignments', 2)
            ->where('allStats.total', 2)
            ->where('allStats.onHold', 1)
            ->has('workOrders.data', 2)
        );

    // On-hold tab shows only OnHold WO
    $this->actingAs($techUser)
        ->get(route('work-orders.index', ['tenant' => 'dmb', 'tab' => 'on_hold']))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('tab', 'on_hold')
            ->has('workOrders.data', 1)
            ->where('workOrders.data.0.id', $woHold->getKey())
        );

    // HOD sees pending unit inbox count & tab=unit filtered strictly
    $this->actingAs($hodUser)
        ->get(route('work-orders.index', ['tenant' => 'dmb', 'tab' => 'unit']))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('tab', 'unit')
            ->where('navCounts.hasUnitInbox', true)
            ->where('navCounts.pendingUnitActions', 1)
            ->has('workOrders.data', 1)
            ->where('workOrders.data.0.id', $woWaiting->getKey())
        );

    expect($woAssigned->getKey())->not->toBeNull();
});

it('filters work-orders.my cleanly and redirects inline actions back with from_my', function () {
    initTenant('dmb');

    $eng = Department::create([
        'tenant_id' => $this->dmb->getKey(),
        'kode_department' => 'DMB-ENG',
        'nama_department' => 'Engineering',
    ]);

    [, $requester] = makeUxActor($this->dmb, $eng, 'Pemohon ENG', 'karyawan');
    [$techEmp, $techUser] = makeUxActor($this->dmb, $eng, 'Teknisi UX', 'karyawan');
    $techUser->givePermissionTo(['work-order.submit', 'work-order.read']);

    $wo = WorkOrder::create([
        'nomor_wo' => 'WO-MY-101',
        'requester_user_id' => $requester->getKey(),
        'target_tenant_id' => $this->dmb->getKey(),
        'target_department_id' => $eng->getKey(),
        'category' => WorkOrderCategory::Normal,
        'title' => 'Perbaikan Chiller Lobby',
        'description' => 'Suhu naik di lobby',
        'location' => 'Ruang Chiller B1',
        'status' => WorkOrderStatus::Assigned,
        'assigned_at' => now(),
        'deadline_date' => now()->addDay(),
        'assigned_employees' => [$techEmp->getKey()],
        'released_at' => now(),
    ]);

    $myUrl = route('work-orders.my', ['tenant' => 'dmb']);

    $this->actingAs($techUser)
        ->get(route('work-orders.my', ['tenant' => 'dmb', 'status' => 'new', 'search' => 'Chiller']))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('summary.total', 1)
            ->where('summary.assigned', 1)
            ->where('summary.dueSoonOrLate', 1)
            ->has('assignments.data', 1)
            ->where('assignments.data.0.nomor_wo', 'WO-MY-101')
        );

    $this->actingAs($techUser)->post(
        route('work-orders.work-time.accept', ['tenant' => 'dmb', 'workOrder' => $wo->getKey()]),
        ['from_my' => true],
    )->assertRedirect($myUrl);

    $this->actingAs($techUser)->post(
        route('work-orders.work-time.start', ['tenant' => 'dmb', 'workOrder' => $wo->getKey()]),
        ['from_my' => true],
    )->assertRedirect($myUrl);

    $this->actingAs($techUser)->post(
        route('work-orders.work-logs.store', ['tenant' => 'dmb', 'workOrder' => $wo->getKey()]),
        [
            'shift_label' => 'pagi',
            'progress_percent' => 60,
            'summary' => 'Bersihkan kondensor unit chiller lobby.',
            'from_my' => true,
        ],
    )->assertRedirect($myUrl);

    $this->actingAs($techUser)->post(
        route('work-orders.holds.store', ['tenant' => 'dmb', 'workOrder' => $wo->getKey()]),
        [
            'category' => WorkOrderHoldCategory::WaitingMaterial->value,
            'material_name' => 'Freon R134a',
            'reason' => 'Menunggu freon R134a dari Purchasing',
            'from_my' => true,
        ],
    )->assertRedirect($myUrl);

    $this->actingAs($techUser)->post(
        route('work-orders.holds.resume', ['tenant' => 'dmb', 'workOrder' => $wo->getKey()]),
        [
            'resolution_notes' => 'Freon tersedia dan terpasang',
            'from_my' => true,
        ],
    )->assertRedirect($myUrl);

    $this->actingAs($techUser)->post(
        route('work-orders.submit', ['tenant' => 'dmb', 'workOrder' => $wo->getKey()]),
        [
            'result_notes' => 'Chiller kembali normal di 19 derajat.',
            'from_my' => true,
        ],
    )->assertRedirect($myUrl);

    expect($wo->fresh()->status)->toBe(WorkOrderStatus::PendingVerify);
});

it('filters origin approvals inbox and supports inline extend approval redirects with from_inbox', function () {
    initTenant('dmb');

    $ops = Department::create([
        'tenant_id' => $this->dmb->getKey(),
        'kode_department' => 'DMB-OPS',
        'nama_department' => 'Operational',
    ]);
    $eng = Department::create([
        'tenant_id' => $this->dmb->getKey(),
        'kode_department' => 'DMB-ENG',
        'nama_department' => 'Engineering',
    ]);

    [, $requester] = makeUxActor($this->dmb, $ops, 'Staf OPS', 'karyawan');
    [$opsHodEmp, $opsHod] = makeUxActor($this->dmb, $ops, 'HOD OPS', 'hod');
    $opsHod->givePermissionTo(['work-order.approve-request', 'work-order.read']);
    $ops->update(['hod_user_id' => $opsHod->getKey(), 'hod_employee_id' => $opsHodEmp->getKey()]);

    WorkOrder::create([
        'nomor_wo' => 'WO-APR-1',
        'requester_user_id' => $requester->getKey(),
        'target_tenant_id' => $this->dmb->getKey(),
        'target_department_id' => $eng->getKey(),
        'category' => WorkOrderCategory::Normal,
        'title' => 'Lampu Koridor Redup',
        'description' => 'Butuh penggantian ballast',
        'status' => WorkOrderStatus::PendingDeptApproval,
    ]);

    WorkOrder::create([
        'nomor_wo' => 'WO-APR-2',
        'requester_user_id' => $requester->getKey(),
        'target_tenant_id' => $this->dmb->getKey(),
        'target_department_id' => $eng->getKey(),
        'category' => WorkOrderCategory::Accident,
        'title' => 'Pipa Bocor Eskalator Timur',
        'description' => 'Air merembes ke panel',
        'status' => WorkOrderStatus::PendingDeptApproval,
    ]);

    $this->actingAs($opsHod)
        ->get(route('work-orders.approvals', ['tenant' => 'dmb', 'category' => 'accident', 'search' => 'Eskalator']))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('summary.total', 2)
            ->where('summary.urgent', 1)
            ->has('requests.data', 1)
            ->where('requests.data.0.nomor_wo', 'WO-APR-2')
        );

    // Extend Approvals inline flow + schedule_extends.*.id
    [$engHodEmp, $engHod] = makeUxActor($this->dmb, $eng, 'HOD ENG', 'hod');
    $engHod->givePermissionTo(['work-order.extend-approve', 'work-order.read']);
    $eng->update(['hod_user_id' => $engHod->getKey(), 'hod_employee_id' => $engHodEmp->getKey()]);

    $gm = createUser(['tenant_id' => $this->dmb->getKey(), 'name' => 'GM Mall']);
    $gm->assignRole('general_manager');

    $overdueWo = WorkOrder::create([
        'nomor_wo' => 'WO-EXT-UX',
        'requester_user_id' => $requester->getKey(),
        'target_tenant_id' => $this->dmb->getKey(),
        'target_department_id' => $eng->getKey(),
        'category' => WorkOrderCategory::Normal,
        'title' => 'Extend Inbox Test',
        'description' => 'Overdue test',
        'status' => WorkOrderStatus::Assigned,
        'assigned_at' => now()->subDays(8),
        'deadline_date' => now()->subDays(2),
        'released_at' => now()->subDays(8),
    ]);

    $extendRequest = ExtendRequest::create([
        'work_order_id' => $overdueWo->getKey(),
        'requested_by_user_id' => $requester->getKey(),
        'days' => 2,
        'reason' => 'Menunggu teknisi spesialis',
        'status' => ExtendRequestStatus::PendingHod,
    ]);

    $scheduledWo = WorkOrder::create([
        'nomor_wo' => 'WO-SCH-UX',
        'requester_user_id' => $requester->getKey(),
        'target_tenant_id' => $this->dmb->getKey(),
        'target_department_id' => $eng->getKey(),
        'category' => WorkOrderCategory::Normal,
        'title' => 'Schedule Inbox Test',
        'description' => 'Scheduled test',
        'status' => WorkOrderStatus::Scheduled,
        'hod_action' => 'schedule',
        'scheduled_date' => now()->addDays(5),
        'released_at' => now(),
    ]);

    $planning = app(WorkPlanningService::class)->createForWorkOrder($scheduledWo);
    $planning->update([
        'status_jadwal' => 'pending_extend_approval',
        'proposed_tgl_jadwal' => now()->addDays(10)->toDateString(),
        'extend_reason' => 'Tunda akhir pekan',
        'extend_requested_by' => $engHod->getKey(),
    ]);

    $inboxUrl = route('work-orders.extend-approvals', ['tenant' => 'dmb']);

    $this->actingAs($gm)
        ->get($inboxUrl)
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('can_decide_schedule', true)
            ->has('schedule_extends', 1)
            ->where('schedule_extends.0.id', $planning->getKey())
        );

    $this->actingAs($engHod)->post(
        route('work-orders.extend-requests.approve', [
            'tenant' => 'dmb',
            'workOrder' => $overdueWo->getKey(),
            'extendRequest' => $extendRequest->getKey(),
        ]),
        ['from_inbox' => true],
    )->assertRedirect($inboxUrl);

    $this->actingAs($gm)->post(
        route('work-planning.reject', [
            'tenant' => 'dmb',
            'workPlanning' => $planning->getKey(),
        ]),
        [
            'notes' => 'Tetap ikuti jadwal awal',
            'from_inbox' => true,
        ],
    )->assertRedirect($inboxUrl);
});
