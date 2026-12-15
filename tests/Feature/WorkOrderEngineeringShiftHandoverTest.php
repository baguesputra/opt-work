<?php

use App\Models\Department;
use App\Models\Employee;
use App\Models\Position;
use App\Models\Tenant;
use App\Models\User;
use App\Models\WorkData;
use App\Models\WorkOrder;
use App\Notifications\WorkOrderAssigned;
use App\Notifications\WorkOrderLeaderAssigned;
use App\Notifications\WorkOrderShiftHandover;
use App\WorkOrderCategory;
use App\WorkOrderStatus;
use Database\Seeders\RoleAndPermissionSeeder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Notification;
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
 * @return array{0: Employee, 1: User}
 */
function makeEngActor(
    Tenant $tenant,
    Department $dept,
    string $name,
    string $role = 'karyawan',
    ?Position $position = null,
): array {
    $emp = Employee::factory()->create([
        'tenant_id' => $tenant->getKey(),
        'department_id' => $dept->getKey(),
        'position_id' => $position?->getKey(),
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

it('supports 2-tier dispatch to leader and keeps WO visible in leader unit queue', function () {
    Notification::fake();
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

    $posLeader = Position::create([
        'tenant_id' => $this->dmb->getKey(),
        'department_id' => $eng->getKey(),
        'kode_position' => 'ENG-LDR',
        'nama_position' => 'Leader',
    ]);
    $posAc = Position::create([
        'tenant_id' => $this->dmb->getKey(),
        'department_id' => $eng->getKey(),
        'parent_position_id' => $posLeader->getKey(),
        'kode_position' => 'ENG-AC',
        'nama_position' => 'Teknisi AC',
    ]);

    [, $requester] = makeEngActor($this->dmb, $ops, 'Pemohon OPS', 'karyawan');
    [, $adminUser] = makeEngActor($this->dmb, $eng, 'Admin Engineering', 'staf_admin_dept');
    [$leaderEmp, $leaderUser] = makeEngActor($this->dmb, $eng, 'Agus Leader', 'team_leader', $posLeader);
    [$techEmp, $techUser] = makeEngActor($this->dmb, $eng, 'Budi AC', 'karyawan', $posAc);

    $wo = WorkOrder::create([
        'nomor_wo' => 'WO-ENG-2TIER-01',
        'requester_user_id' => $requester->getKey(),
        'target_tenant_id' => $this->dmb->getKey(),
        'target_department_id' => $eng->getKey(),
        'category' => WorkOrderCategory::Normal,
        'title' => 'AC Lobby Barat Panas',
        'description' => 'Butuh pengecekan tekanan freon & motor fan',
        'status' => WorkOrderStatus::WaitingHod,
        'released_at' => now(),
    ]);

    $this->actingAs($adminUser)
        ->post(route('work-orders.dispatch-leader', ['tenant' => 'dmb', 'workOrder' => $wo->getKey()]), [
            'pic_leader_employee_id' => $leaderEmp->getKey(),
            'hod_notes' => 'Mohon bagikan ke teknisi AC shift siang.',
        ])
        ->assertRedirect();

    $wo->refresh();
    expect($wo->status)->toBe(WorkOrderStatus::HodApproved)
        ->and($wo->pic_leader_employee_id)->toBe($leaderEmp->getKey())
        ->and($wo->assigned_employees)->toBeNull();

    Notification::assertSentTo($leaderUser, WorkOrderLeaderAssigned::class, function ($notification) {
        return $notification->mode === 'dispatch_to_leader';
    });

    // Leader melihat WO tersebut pada tab unit dan langsung mendelegasikan ke teknisi AC
    $this->actingAs($leaderUser)
        ->get(route('work-orders.index', ['tenant' => 'dmb', 'tab' => 'unit']))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('workOrders.data.0.nomor_wo', 'WO-ENG-2TIER-01')
            ->where('workOrders.data.0.pic_leader_name', 'Agus Leader')
        );

    $this->actingAs($leaderUser)
        ->post(route('work-orders.accept-assign', ['tenant' => 'dmb', 'workOrder' => $wo->getKey()]), [
            'employees' => [$techEmp->getKey()],
            'pic_leader_employee_id' => $leaderEmp->getKey(),
            'assignment_notes' => 'Cek kompresor dan drain.',
        ])
        ->assertRedirect();

    $wo->refresh();
    expect($wo->status)->toBe(WorkOrderStatus::Assigned)
        ->and($wo->assigned_employees)->toBe([$techEmp->getKey()]);

    Notification::assertSentTo($techUser, WorkOrderAssigned::class);
});

it('sends oversight notification to pic leader on direct delegation and manages full shift handover flow', function () {
    Notification::fake();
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

    $posLeader = Position::create([
        'tenant_id' => $this->dmb->getKey(),
        'department_id' => $eng->getKey(),
        'kode_position' => 'ENG-LDR',
        'nama_position' => 'Leader',
    ]);
    $posAc = Position::create([
        'tenant_id' => $this->dmb->getKey(),
        'department_id' => $eng->getKey(),
        'parent_position_id' => $posLeader->getKey(),
        'kode_position' => 'ENG-AC',
        'nama_position' => 'Teknisi AC',
    ]);

    [, $requester] = makeEngActor($this->dmb, $ops, 'Pemohon OPS', 'karyawan');
    [$hodEmp, $hodUser] = makeEngActor($this->dmb, $eng, 'HOD Engineering', 'hod');
    $eng->update(['hod_user_id' => $hodUser->getKey(), 'hod_employee_id' => $hodEmp->getKey()]);
    [, $adminUser] = makeEngActor($this->dmb, $eng, 'Admin Engineering', 'staf_admin_dept');
    [$leaderEmp, $leaderUser] = makeEngActor($this->dmb, $eng, 'Jaini Leader', 'team_leader', $posLeader);
    [$shiftAImp, $shiftAUser] = makeEngActor($this->dmb, $eng, 'Teknisi Pagi AC', 'karyawan', $posAc);
    [$shiftBEmp, $shiftBUser] = makeEngActor($this->dmb, $eng, 'Teknisi Siang AC', 'karyawan', $posAc);

    Carbon::setTestNow(Carbon::parse('2026-12-15 09:00:00', 'Asia/Makassar'));

    $wo = WorkOrder::create([
        'nomor_wo' => 'WO-ENG-SHIFT-HO',
        'requester_user_id' => $requester->getKey(),
        'target_tenant_id' => $this->dmb->getKey(),
        'target_department_id' => $eng->getKey(),
        'category' => WorkOrderCategory::Normal,
        'title' => 'Perbaikan Chiller Wing A',
        'description' => 'Valve bocor dan perlu flushing',
        'status' => WorkOrderStatus::WaitingHod,
        'released_at' => now(),
    ]);

    // 1. Admin langsung delegasikan ke Shift A + tetapkan Jaini sebagai PIC Leader Pengawas
    $this->actingAs($adminUser)
        ->post(route('work-orders.accept-assign', ['tenant' => 'dmb', 'workOrder' => $wo->getKey()]), [
            'employees' => [$shiftAImp->getKey()],
            'pic_leader_employee_id' => $leaderEmp->getKey(),
            'assignment_notes' => 'Tangani segera shift pagi.',
        ])
        ->assertRedirect();

    $wo->refresh();
    expect($wo->assigned_employees)->toBe([$shiftAImp->getKey()])
        ->and($wo->pic_leader_employee_id)->toBe($leaderEmp->getKey());

    Notification::assertSentTo($shiftAUser, WorkOrderAssigned::class);
    Notification::assertSentTo($leaderUser, WorkOrderLeaderAssigned::class, function ($n) {
        return $n->mode === 'oversight' && in_array('Teknisi Pagi AC', $n->assigneeNames, true);
    });

    // 2. Shift A bekerja 90 menit lalu Selesai Shift dengan needs_handover = true
    $this->actingAs($shiftAUser)->post(route('work-orders.work-time.accept', ['tenant' => 'dmb', 'workOrder' => $wo->getKey()]))->assertRedirect();
    $this->actingAs($shiftAUser)->post(route('work-orders.work-time.start', ['tenant' => 'dmb', 'workOrder' => $wo->getKey()]))->assertRedirect();

    Carbon::setTestNow(Carbon::parse('2026-12-15 10:30:00', 'Asia/Makassar'));

    $this->actingAs($shiftAUser)
        ->post(route('work-orders.work-logs.store', ['tenant' => 'dmb', 'workOrder' => $wo->getKey()]), [
            'shift_label' => 'pagi',
            'next_shift_label' => 'siang',
            'needs_handover' => true,
            'progress_percent' => 55,
            'summary' => 'Valve lama sudah dilepas dan dibersihkan.',
            'handover_notes' => 'Pasang seal kit baru lalu test pressure.',
        ])
        ->assertRedirect();

    $wo->refresh();
    expect($wo->awaiting_shift_handover)->toBeTrue()
        ->and($wo->handover_next_shift)->toBe('siang')
        ->and($wo->handover_notes_latest)->toBe('Pasang seal kit baru lalu test pressure.')
        ->and($wo->handover_from_employee_id)->toBe($shiftAImp->getKey());

    Notification::assertSentTo($leaderUser, WorkOrderShiftHandover::class, function ($n) {
        return $n->needsHandover === true && $n->nextShift === 'siang';
    });
    Notification::assertNotSentTo($shiftAUser, WorkOrderShiftHandover::class);

    // Filter daftar ?handover=pending menemukan WO ini dan detail show mengembalikan live_state = shift_done & leader_candidates
    $this->actingAs($leaderUser)
        ->get(route('work-orders.index', ['tenant' => 'dmb', 'handover' => 'pending']))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('tabCounts.handover', 1)
            ->where('workOrders.data.0.awaiting_shift_handover', true)
            ->where('workOrders.data.0.handover_next_shift', 'siang')
        );

    $this->actingAs($leaderUser)
        ->get(route('work-orders.show', ['tenant' => 'dmb', 'workOrder' => $wo->getKey()]))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('pic_leader.nama_employee', 'Jaini Leader')
            ->where('shift_handover.awaiting', true)
            ->where('shift_handover.next_shift_label', 'siang')
            ->where('assignees.0.live_state', 'shift_done')
            ->where('assignees.0.position_name', 'Teknisi AC')
            ->has('leader_candidates', 1)
        );

    // 3. Leader oper ke Teknisi Shift Siang (ganti tim aktif dengan clear_handover=true)
    $this->actingAs($leaderUser)
        ->post(route('work-orders.assign', ['tenant' => 'dmb', 'workOrder' => $wo->getKey()]), [
            'employees' => [$shiftBEmp->getKey()],
            'pic_leader_employee_id' => $leaderEmp->getKey(),
            'clear_handover' => true,
            'assignment_notes' => 'Lanjutkan pemasangan seal kit.',
        ])
        ->assertRedirect();

    $wo->refresh();
    expect($wo->awaiting_shift_handover)->toBeFalse()
        ->and($wo->assigned_employees)->toBe([$shiftBEmp->getKey()]);

    Notification::assertSentTo($shiftBUser, WorkOrderAssigned::class, function ($n) {
        return $n->handoverNote === 'Pasang seal kit baru lalu test pressure.';
    });

    // 4. Teknisi Shift B selesaikan pekerjaan dan HOD verifikasi tutup -> Shift A & Shift B keduanya terekam di WorkDataPekerja
    $this->actingAs($shiftBUser)->post(route('work-orders.work-time.accept', ['tenant' => 'dmb', 'workOrder' => $wo->getKey()]))->assertRedirect();
    $this->actingAs($shiftBUser)->post(route('work-orders.work-time.start', ['tenant' => 'dmb', 'workOrder' => $wo->getKey()]))->assertRedirect();

    Carbon::setTestNow(Carbon::parse('2026-12-15 11:30:00', 'Asia/Makassar'));

    $this->actingAs($shiftBUser)
        ->post(route('work-orders.submit', ['tenant' => 'dmb', 'workOrder' => $wo->getKey()]), [
            'result_notes' => 'Seal kit terpasang, pressure normal, chiller dingin.',
        ])
        ->assertRedirect();

    $this->actingAs($hodUser)
        ->post(route('work-orders.verify', ['tenant' => 'dmb', 'workOrder' => $wo->getKey()]))
        ->assertRedirect();

    $workData = WorkData::withoutGlobalScope('tenant')->where('work_order_id', $wo->getKey())->with('pekerja')->firstOrFail();
    $workerIds = $workData->pekerja->pluck('employee_id')->all();

    expect($workerIds)->toContain($shiftAImp->getKey())
        ->toContain($shiftBEmp->getKey())
        ->not->toContain($leaderEmp->getKey());
});
