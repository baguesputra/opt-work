<?php

use App\Models\Department;
use App\Models\Employee;
use App\Models\Tenant;
use App\Models\User;
use App\Models\WorkOrder;
use App\Models\WorkOrderHold;
use App\Notifications\WorkOrderHoldRejected;
use App\Notifications\WorkOrderHoldRequested;
use App\Notifications\WorkOrderPlacedOnHold;
use App\WorkOrderCategory;
use App\WorkOrderHoldCategory;
use App\WorkOrderStatus;
use Database\Seeders\RoleAndPermissionSeeder;
use Illuminate\Support\Facades\Notification;

beforeEach(function () {
    (new RoleAndPermissionSeeder)->run();
    $this->dmb = createTestTenant([
        'optigate_company_id' => 20,
        'code' => 'dmb',
        'name' => 'Duta Mall Banjarmasin',
    ]);
    initTenant('dmb');

    $this->eng = Department::create([
        'tenant_id' => $this->dmb->getKey(),
        'kode_department' => 'DMB-ENG',
        'nama_department' => 'Engineering',
    ]);
    $this->bs = Department::create([
        'tenant_id' => $this->dmb->getKey(),
        'kode_department' => 'DMB-BS',
        'nama_department' => 'Building Service',
    ]);
});

afterEach(fn () => Tenant::forgetCurrent());

function makeHoldTestActor(Tenant $tenant, Department $dept, string $name, string $role): array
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

it('keeps WO active and SLA running while pending GM approval, and defers prerequisite WO creation until approved', function () {
    Notification::fake();

    [$techEmp, $tech] = makeHoldTestActor($this->dmb, $this->eng, 'Teknisi', 'karyawan');
    [, $gm] = makeHoldTestActor($this->dmb, $this->eng, 'GM Cabang', 'general_manager');
    [, $dgm] = makeHoldTestActor($this->dmb, $this->eng, 'Deputy GM', 'deputy_general_manager');

    $wo = WorkOrder::create([
        'nomor_wo' => 'WO-HOLD-GM-1',
        'requester_user_id' => $tech->getKey(),
        'target_tenant_id' => $this->dmb->getKey(),
        'target_department_id' => $this->eng->getKey(),
        'category' => WorkOrderCategory::Normal,
        'title' => 'Perbaikan AHU Lobby',
        'description' => 'Butuh pembongkaran plafon',
        'status' => WorkOrderStatus::InProgress,
        'assigned_at' => now(),
        'deadline_date' => now()->addDays(4),
        'assigned_employees' => [$techEmp->getKey()],
        'released_at' => now(),
    ]);

    $this->actingAs($tech)->post(route('work-orders.holds.store', ['tenant' => 'dmb', 'workOrder' => $wo->getKey()]), [
        'category' => WorkOrderHoldCategory::WaitingOtherDept->value,
        'reason' => 'Akses plafon belum dibuka oleh Building Service.',
        'create_prerequisite_wo' => true,
        'prereq_target_tenant_id' => $this->dmb->getKey(),
        'prereq_target_department_id' => $this->bs->getKey(),
        'prereq_title' => 'Buka Plafon Lobby',
    ])->assertRedirect();

    $hold = WorkOrderHold::query()->where('work_order_id', $wo->getKey())->sole();
    $wo->refresh();

    expect($hold->approval_status)->toBe(WorkOrderHold::APPROVAL_PENDING)
        ->and($hold->started_at)->toBeNull()
        ->and($hold->blocking_work_order_id)->toBeNull()
        ->and($wo->status)->toBe(WorkOrderStatus::InProgress)
        ->and(WorkOrder::query()->count())->toBe(1);

    Notification::assertSentTo([$gm, $dgm], WorkOrderHoldRequested::class);

    // Non-GM (karyawan) tidak dapat menyetujui maupun mengakses inbox GM
    $this->actingAs($tech)
        ->get(route('work-orders.hold-approvals', ['tenant' => 'dmb']))
        ->assertForbidden();
    $this->actingAs($tech)
        ->post(route('work-orders.holds.approve', ['tenant' => 'dmb', 'workOrder' => $wo->getKey(), 'hold' => $hold->getKey()]))
        ->assertForbidden();

    // Deputy GM dapat melihat inbox & menyetujui kendala sebagai backup GM
    $this->actingAs($dgm)
        ->get(route('work-orders.hold-approvals', ['tenant' => 'dmb']))
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->component('work-orders/hold-approvals')
            ->has('holds', 1));

    $this->actingAs($dgm)
        ->post(route('work-orders.holds.approve', ['tenant' => 'dmb', 'workOrder' => $wo->getKey(), 'hold' => $hold->getKey()]), [
            'decision_notes' => 'Disetujui oleh DGM.',
        ])
        ->assertRedirect();

    $hold->refresh();
    $wo->refresh();

    expect($hold->approval_status)->toBe(WorkOrderHold::APPROVAL_APPROVED)
        ->and($hold->started_at)->not->toBeNull()
        ->and($hold->blocking_work_order_id)->not->toBeNull()
        ->and($wo->status)->toBe(WorkOrderStatus::OnHold)
        ->and(WorkOrder::query()->count())->toBe(2);

    Notification::assertSentTo($tech, WorkOrderPlacedOnHold::class);
});

it('rejects a pending hold without creating a prerequisite WO and notifies the requester', function () {
    Notification::fake();

    [$techEmp, $tech] = makeHoldTestActor($this->dmb, $this->eng, 'Teknisi', 'karyawan');
    [, $gm] = makeHoldTestActor($this->dmb, $this->eng, 'GM Cabang', 'general_manager');

    $wo = WorkOrder::create([
        'nomor_wo' => 'WO-HOLD-GM-2',
        'requester_user_id' => $tech->getKey(),
        'target_tenant_id' => $this->dmb->getKey(),
        'target_department_id' => $this->eng->getKey(),
        'category' => WorkOrderCategory::Normal,
        'title' => 'Perbaikan Lampu Parkir',
        'description' => 'Stok kurang',
        'status' => WorkOrderStatus::InProgress,
        'assigned_at' => now(),
        'deadline_date' => now()->addDays(4),
        'assigned_employees' => [$techEmp->getKey()],
        'released_at' => now(),
    ]);

    $this->actingAs($tech)->post(route('work-orders.holds.store', ['tenant' => 'dmb', 'workOrder' => $wo->getKey()]), [
        'category' => WorkOrderHoldCategory::WaitingOtherDept->value,
        'reason' => 'Perlu bantuan tim lain.',
        'create_prerequisite_wo' => true,
        'prereq_target_tenant_id' => $this->dmb->getKey(),
        'prereq_target_department_id' => $this->bs->getKey(),
        'prereq_title' => 'WO Prasyarat Tidak Jadi',
    ])->assertRedirect();

    $hold = WorkOrderHold::query()->where('work_order_id', $wo->getKey())->sole();

    $this->actingAs($gm)->post(route('work-orders.holds.reject', [
        'tenant' => 'dmb',
        'workOrder' => $wo->getKey(),
        'hold' => $hold->getKey(),
    ]), [
        'reason' => 'Masih tersedia stok cadangan di gudang.',
    ])->assertRedirect();

    $hold->refresh();
    $wo->refresh();

    expect($hold->approval_status)->toBe(WorkOrderHold::APPROVAL_REJECTED)
        ->and($hold->decision_notes)->toBe('Masih tersedia stok cadangan di gudang.')
        ->and($wo->status)->toBe(WorkOrderStatus::InProgress)
        ->and(WorkOrder::query()->count())->toBe(1);

    Notification::assertSentTo($tech, WorkOrderHoldRejected::class);
});

it('auto-approves holds submitted directly by the branch GM and allows requester to cancel pending hold', function () {
    [$techEmp, $tech] = makeHoldTestActor($this->dmb, $this->eng, 'Teknisi', 'karyawan');
    [, $gm] = makeHoldTestActor($this->dmb, $this->eng, 'GM Cabang', 'general_manager');

    $wo = WorkOrder::create([
        'nomor_wo' => 'WO-HOLD-GM-3',
        'requester_user_id' => $tech->getKey(),
        'target_tenant_id' => $this->dmb->getKey(),
        'target_department_id' => $this->eng->getKey(),
        'category' => WorkOrderCategory::Normal,
        'title' => 'Kalibrasi Chiller',
        'description' => 'Menunggu vendor',
        'status' => WorkOrderStatus::InProgress,
        'assigned_at' => now(),
        'deadline_date' => now()->addDays(4),
        'assigned_employees' => [$techEmp->getKey()],
        'released_at' => now(),
    ]);

    // Teknisi ajukan lalu batalkan
    $this->actingAs($tech)->post(route('work-orders.holds.store', ['tenant' => 'dmb', 'workOrder' => $wo->getKey()]), [
        'category' => WorkOrderHoldCategory::WaitingVendor->value,
        'reason' => 'Vendor belum konfirmasi jadwal kedatangan.',
    ])->assertRedirect();

    $pending = WorkOrderHold::query()->where('work_order_id', $wo->getKey())->sole();
    $this->actingAs($tech)->delete(route('work-orders.holds.cancel', [
        'tenant' => 'dmb',
        'workOrder' => $wo->getKey(),
        'hold' => $pending->getKey(),
    ]))->assertRedirect();

    expect($pending->fresh()->approval_status)->toBe(WorkOrderHold::APPROVAL_REJECTED)
        ->and($pending->fresh()->resolved_at)->not->toBeNull();

    // GM ajukan langsung -> auto-approve
    $this->actingAs($gm)->post(route('work-orders.holds.store', ['tenant' => 'dmb', 'workOrder' => $wo->getKey()]), [
        'category' => WorkOrderHoldCategory::WaitingVendor->value,
        'reason' => 'Vendor resmi dijadwalkan minggu depan.',
    ])->assertRedirect();

    $approved = WorkOrderHold::query()
        ->where('work_order_id', $wo->getKey())
        ->where('approval_status', WorkOrderHold::APPROVAL_APPROVED)
        ->sole();
    expect($approved->approval_status)->toBe(WorkOrderHold::APPROVAL_APPROVED)
        ->and($wo->fresh()->status)->toBe(WorkOrderStatus::OnHold);
});
