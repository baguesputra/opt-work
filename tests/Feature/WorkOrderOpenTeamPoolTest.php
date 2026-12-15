<?php

use App\Models\Department;
use App\Models\Employee;
use App\Models\Position;
use App\Models\Tenant;
use App\Models\User;
use App\Models\WorkData;
use App\Models\WorkOrder;
use App\Models\WorkTimeLog;
use App\Notifications\WorkOrderLeaderAssigned;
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
function makePoolActor(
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

it('allows authorized users to toggle department default dispatch mode and blocks regular staff', function () {
    initTenant('dmb');

    $eng = Department::create([
        'tenant_id' => $this->dmb->getKey(),
        'kode_department' => 'DMB-ENG',
        'nama_department' => 'Engineering',
    ]);

    [, $adminTenant] = makePoolActor($this->dmb, $eng, 'Admin Tenant', 'admin_tenant');
    [, $staff] = makePoolActor($this->dmb, $eng, 'Staf Biasa', 'karyawan');

    expect($eng->default_dispatch_mode ?? 'specific')->toBe('specific');

    $this->actingAs($staff)
        ->patch(route('departments.dispatch-mode.update', ['tenant' => 'dmb', 'department' => $eng->getKey()]), [
            'default_dispatch_mode' => 'team_pool',
        ])
        ->assertForbidden();

    $this->actingAs($adminTenant)
        ->patch(route('departments.dispatch-mode.update', ['tenant' => 'dmb', 'department' => $eng->getKey()]), [
            'default_dispatch_mode' => 'team_pool',
        ])
        ->assertRedirect();

    expect($eng->fresh()->default_dispatch_mode)->toBe('team_pool');
});

it('opens WO to team pool, isolates visibility to target unit, and lets matching tech 1-click claim & cross-specialty tech join', function () {
    Notification::fake();
    initTenant('dmb');

    $eng = Department::create([
        'tenant_id' => $this->dmb->getKey(),
        'kode_department' => 'DMB-ENG',
        'nama_department' => 'Engineering',
        'default_dispatch_mode' => 'team_pool',
    ]);
    $it = Department::create([
        'tenant_id' => $this->dmb->getKey(),
        'kode_department' => 'DMB-IT',
        'nama_department' => 'IT-CCTV',
        'default_dispatch_mode' => 'specific',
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
    $posListrik = Position::create([
        'tenant_id' => $this->dmb->getKey(),
        'department_id' => $eng->getKey(),
        'parent_position_id' => $posLeader->getKey(),
        'kode_position' => 'ENG-EL',
        'nama_position' => 'Teknisi Listrik',
    ]);

    [, $requester] = makePoolActor($this->dmb, $it, 'Requester IT', 'karyawan');
    [, $otherItStaff] = makePoolActor($this->dmb, $it, 'Rekan IT Lain', 'karyawan');
    [, $adminEng] = makePoolActor($this->dmb, $eng, 'Admin Engineering', 'staf_admin_dept');
    [$leaderEmp, $leaderUser] = makePoolActor($this->dmb, $eng, 'Agus Leader', 'team_leader', $posLeader);
    [$acEmp, $acUser] = makePoolActor($this->dmb, $eng, 'Budi AC', 'karyawan', $posAc);
    [$elEmp, $elUser] = makePoolActor($this->dmb, $eng, 'Candra Listrik', 'karyawan', $posListrik);

    $wo = WorkOrder::create([
        'nomor_wo' => 'WO-POOL-001',
        'requester_user_id' => $requester->getKey(),
        'target_tenant_id' => $this->dmb->getKey(),
        'target_department_id' => $eng->getKey(),
        'category' => WorkOrderCategory::Normal,
        'title' => 'AHU Lantai 3 Berisik',
        'description' => 'Cek bearing dan suplai listrik unit AHU lantai 3.',
        'status' => WorkOrderStatus::WaitingHod,
        'released_at' => now(),
    ]);

    $this->actingAs($adminEng)
        ->post(route('work-orders.open-pool', ['tenant' => 'dmb', 'workOrder' => $wo->getKey()]), [
            'target_position_id' => $posAc->getKey(),
            'pic_leader_employee_id' => $leaderEmp->getKey(),
            'assignment_notes' => 'Prioritas ditangani shift pagi/siang.',
        ])
        ->assertRedirect();

    $wo->refresh();
    expect($wo->dispatch_mode)->toBe('team_pool')
        ->and($wo->status)->toBe(WorkOrderStatus::Assigned)
        ->and($wo->target_position_id)->toBe($posAc->getKey())
        ->and($wo->pic_leader_employee_id)->toBe($leaderEmp->getKey())
        ->and($wo->assigned_employees)->toBe([])
        ->and($wo->deadline_date)->not->toBeNull();

    Notification::assertSentTo($leaderUser, WorkOrderLeaderAssigned::class, fn ($n) => $n->mode === 'pool_opened');

    // Karyawan departemen lain (non-pemohon) tidak melihat WO pool di index maupun Papan Unit,
    // tidak mendapat aksi claim di detail, dan ditolak 403 saat mencoba claim-pool.
    $this->actingAs($otherItStaff)
        ->get(route('work-orders.index', ['tenant' => 'dmb']))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page->where('workOrders.data', []));

    $this->actingAs($otherItStaff)
        ->get(route('work-orders.my', ['tenant' => 'dmb', 'view' => 'pool']))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page->where('pool_summary.total', 0));

    $this->actingAs($otherItStaff)
        ->get(route('work-orders.show', ['tenant' => 'dmb', 'workOrder' => $wo->getKey()]))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('can_claim_pool', false)
            ->where('can_join_pool', false)
            ->where('can_take_handover', false));

    $this->actingAs($otherItStaff)
        ->post(route('work-orders.claim-pool', ['tenant' => 'dmb', 'workOrder' => $wo->getKey()]), [
            'mode' => 'claim',
        ])
        ->assertForbidden();

    // Teknisi Engineering melihat WO terbuka di Papan Unit (dengan flag Sesuai Keahlian untuk Teknisi AC).
    $this->actingAs($acUser)
        ->get(route('work-orders.my', ['tenant' => 'dmb', 'view' => 'pool']))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('work-orders/my')
            ->where('pool_summary.total', 1)
            ->where('pool_work_orders.0.id', $wo->getKey())
            ->where('pool_work_orders.0.matches_position', true)
            ->where('pool_work_orders.0.pool_action', 'claim'));

    // 4A: 1-klik Claim oleh Teknisi AC langsung menugaskan diri + memulai timer kerja.
    Carbon::setTestNow(Carbon::parse('2026-12-15 09:30:00'));

    $this->actingAs($acUser)
        ->post(route('work-orders.claim-pool', ['tenant' => 'dmb', 'workOrder' => $wo->getKey()]), [
            'mode' => 'claim',
            'from_my' => true,
        ])
        ->assertRedirect(route('work-orders.my', ['tenant' => 'dmb', 'view' => 'mine']));

    $wo->refresh();
    expect($wo->status)->toBe(WorkOrderStatus::InProgress)
        ->and($wo->assigned_employees)->toBe([$acEmp->getKey()]);

    $acTimer = WorkTimeLog::withoutGlobalScope('tenant')
        ->where('work_order_id', $wo->getKey())
        ->where('employee_id', $acEmp->getKey())
        ->first();
    expect($acTimer)->not->toBeNull()
        ->and($acTimer->accepted_at)->not->toBeNull()
        ->and($acTimer->started_at)->not->toBeNull()
        ->and($acTimer->finished_at)->toBeNull();

    Notification::assertSentTo($leaderUser, WorkOrderLeaderAssigned::class, fn ($n) => $n->mode === 'pool_claimed');

    // 2A: Teknisi lintas keahlian (Listrik) tetap diizinkan Gabung Bantu pada unit yang sama.
    $this->actingAs($elUser)
        ->post(route('work-orders.claim-pool', ['tenant' => 'dmb', 'workOrder' => $wo->getKey()]), [
            'mode' => 'join',
        ])
        ->assertRedirect();

    $wo->refresh();
    expect($wo->assigned_employees)->toBe([$acEmp->getKey(), $elEmp->getKey()]);

    $elTimer = WorkTimeLog::withoutGlobalScope('tenant')
        ->where('work_order_id', $wo->getKey())
        ->where('employee_id', $elEmp->getKey())
        ->first();
    expect($elTimer)->not->toBeNull()
        ->and($elTimer->timerState())->toBe('running');

    Notification::assertSentTo($leaderUser, WorkOrderLeaderAssigned::class, fn ($n) => $n->mode === 'pool_joined');
});

it('lets incoming shift technician self-claim shift handover from open pool and preserves multi-shift WorkData', function () {
    Notification::fake();
    initTenant('dmb');

    $eng = Department::create([
        'tenant_id' => $this->dmb->getKey(),
        'kode_department' => 'DMB-ENG',
        'nama_department' => 'Engineering',
        'default_dispatch_mode' => 'team_pool',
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

    [, $hodUser] = makePoolActor($this->dmb, $eng, 'HOD Engineering', 'hod');
    $eng->update(['hod_user_id' => $hodUser->getKey()]);
    [$leaderEmp, $leaderUser] = makePoolActor($this->dmb, $eng, 'Leader Shift', 'team_leader', $posLeader);
    [$shift1Emp, $shift1User] = makePoolActor($this->dmb, $eng, 'Teknisi Pagi', 'karyawan', $posAc);
    [$shift2Emp, $shift2User] = makePoolActor($this->dmb, $eng, 'Teknisi Siang', 'karyawan', $posAc);

    $wo = WorkOrder::create([
        'nomor_wo' => 'WO-POOL-HO-01',
        'requester_user_id' => $hodUser->getKey(),
        'target_tenant_id' => $this->dmb->getKey(),
        'target_department_id' => $eng->getKey(),
        'category' => WorkOrderCategory::Normal,
        'title' => 'Overhaul Pompa Chiller',
        'description' => 'Butuh estafet antar shift.',
        'status' => WorkOrderStatus::WaitingHod,
        'released_at' => now(),
    ]);

    $this->actingAs($hodUser)
        ->post(route('work-orders.open-pool', ['tenant' => 'dmb', 'workOrder' => $wo->getKey()]), [
            'pic_leader_employee_id' => $leaderEmp->getKey(),
        ])
        ->assertRedirect();

    // Shift 1 claim & start.
    Carbon::setTestNow(Carbon::parse('2026-12-15 08:00:00'));
    $this->actingAs($shift1User)
        ->post(route('work-orders.claim-pool', ['tenant' => 'dmb', 'workOrder' => $wo->getKey()]), [
            'mode' => 'claim',
        ])
        ->assertRedirect();

    // Shift 1 selesai shift & meminta estafet ke Shift Siang.
    Carbon::setTestNow(Carbon::parse('2026-12-15 12:00:00'));
    $this->actingAs($shift1User)
        ->post(route('work-orders.work-logs.store', ['tenant' => 'dmb', 'workOrder' => $wo->getKey()]), [
            'shift_label' => 'pagi',
            'progress_percent' => 50,
            'summary' => 'Pembongkaran pompa dan pembersihan selesai 50%.',
            'handover_notes' => 'Lanjutkan pemasangan seal baru di Shift Siang.',
            'needs_handover' => true,
            'next_shift_label' => 'siang',
        ])
        ->assertRedirect()
        ->assertSessionHasNoErrors();

    $wo->refresh();
    expect($wo->awaiting_shift_handover)->toBeTrue()
        ->and($wo->handover_next_shift)->toBe('siang');

    // Shift 2 melihat WO ini di Papan Unit dengan aksi Ambil Estafet, tanpa perlu ditag Leader dulu.
    $this->actingAs($shift2User)
        ->get(route('work-orders.my', ['tenant' => 'dmb', 'view' => 'pool']))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('pool_summary.handover', 1)
            ->where('pool_work_orders.0.pool_action', 'take_handover'));

    // Shift 2 ambil estafet 1-klik.
    Carbon::setTestNow(Carbon::parse('2026-12-15 13:00:00'));
    $this->actingAs($shift2User)
        ->post(route('work-orders.claim-pool', ['tenant' => 'dmb', 'workOrder' => $wo->getKey()]), [
            'mode' => 'take_handover',
        ])
        ->assertRedirect();

    $wo->refresh();
    expect($wo->awaiting_shift_handover)->toBeFalse()
        ->and($wo->assigned_employees)->toBe([$shift2Emp->getKey()]);

    Notification::assertSentTo($leaderUser, WorkOrderLeaderAssigned::class, fn ($n) => $n->mode === 'handover_claimed');

    // Shift 2 serahkan hasil final dan HOD tutup WO.
    Carbon::setTestNow(Carbon::parse('2026-12-15 15:30:00'));
    $this->actingAs($shift2User)
        ->post(route('work-orders.submit', ['tenant' => 'dmb', 'workOrder' => $wo->getKey()]), [
            'result_notes' => 'Seal terpasang dan pompa dites berjalan normal.',
        ])
        ->assertRedirect();

    $this->actingAs($hodUser)
        ->post(route('work-orders.verify', ['tenant' => 'dmb', 'workOrder' => $wo->getKey()]))
        ->assertRedirect();

    $workData = WorkData::withoutGlobalScope('tenant')
        ->with('pekerja')
        ->where('work_order_id', $wo->getKey())
        ->first();

    expect($workData)->not->toBeNull()
        ->and($workData->pekerja->pluck('employee_id')->all())->toEqualCanonicalizing([
            $shift1Emp->getKey(),
            $shift2Emp->getKey(),
        ]);
});
