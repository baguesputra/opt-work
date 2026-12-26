<?php

use App\Models\Department;
use App\Models\Employee;
use App\Models\Tenant;
use App\Models\User;
use App\Models\WorkData;
use App\Models\WorkOrder;
use App\Models\WorkOrderHold;
use App\Models\WorkOrderWorkLog;
use App\Models\WorkTimeLog;
use App\Notifications\WorkOrderPlacedOnHold;
use App\Notifications\WorkOrderPrerequisiteCompleted;
use App\Notifications\WorkOrderResumedFromHold;
use App\WorkOrderCategory;
use App\WorkOrderHoldCategory;
use App\WorkOrderStatus;
use Database\Seeders\RoleAndPermissionSeeder;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;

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
function makeShiftActor(Tenant $tenant, Department $dept, string $name, string $role = 'karyawan'): array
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

it('records multi-shift work logs via timer Selesai Shift and resets timer for the next day without closing WO', function () {
    Storage::fake('s3');
    initTenant('dmb');

    $eng = Department::create([
        'tenant_id' => $this->dmb->getKey(),
        'kode_department' => 'DMB-ENG',
        'nama_department' => 'Engineering',
    ]);

    [, $requester] = makeShiftActor($this->dmb, $eng, 'Pemohon WO', 'karyawan');
    [$techEmp, $techUser] = makeShiftActor($this->dmb, $eng, 'Teknisi Pagi', 'karyawan');

    Carbon::setTestNow(Carbon::parse('2026-12-14 08:00:00', 'Asia/Makassar'));

    $wo = WorkOrder::create([
        'nomor_wo' => 'WO-DMB-SHIFT-1',
        'requester_user_id' => $requester->getKey(),
        'target_tenant_id' => $this->dmb->getKey(),
        'target_department_id' => $eng->getKey(),
        'category' => WorkOrderCategory::Normal,
        'title' => 'Perbaikan Motor AHU Lt.2',
        'description' => 'Motor bergetar keras',
        'status' => WorkOrderStatus::Assigned,
        'assigned_at' => now(),
        'deadline_date' => Carbon::parse('2026-12-22'),
        'assigned_employees' => [$techEmp->getKey()],
        'released_at' => now(),
    ]);

    $this->actingAs($techUser)->post(route('work-orders.work-time.accept', ['tenant' => 'dmb', 'workOrder' => $wo->getKey()]))
        ->assertRedirect();
    $this->actingAs($techUser)->post(route('work-orders.work-time.start', ['tenant' => 'dmb', 'workOrder' => $wo->getKey()]))
        ->assertRedirect();

    // 2 jam kemudian, teknisi menyelesaikan shift pagi
    Carbon::setTestNow(Carbon::parse('2026-12-14 10:00:00', 'Asia/Makassar'));

    $this->actingAs($techUser)->post(route('work-orders.work-logs.store', ['tenant' => 'dmb', 'workOrder' => $wo->getKey()]), [
        'shift_label' => 'pagi',
        'progress_percent' => 50,
        'summary' => 'Bongkar motor fan & bersihkan rumah keong.',
        'handover_notes' => 'Shift berikutnya lanjut pasang bearing baru.',
        'photos' => [UploadedFile::fake()->image('progres-1.jpg')],
    ])->assertRedirect(route('work-orders.show', ['tenant' => 'dmb', 'workOrder' => $wo->getKey()]));

    $wo->refresh();
    $log = WorkOrderWorkLog::query()->where('work_order_id', $wo->getKey())->sole();
    $timer = WorkTimeLog::query()->where('work_order_id', $wo->getKey())->where('employee_id', $techEmp->getKey())->sole();

    expect($wo->status)->toBe(WorkOrderStatus::InProgress)
        ->and($wo->progress_percent)->toBe(50)
        ->and($log->entry_type)->toBe('shift_done')
        ->and($log->shift_label)->toBe('pagi')
        ->and($log->duration_minutes)->toBe(120)
        ->and($log->handover_notes)->toBe('Shift berikutnya lanjut pasang bearing baru.')
        ->and($log->photos)->toHaveCount(1)
        ->and($timer->started_at)->toBeNull()
        ->and($timer->accepted_at)->not->toBeNull();

    // Keesokan harinya teknisi sama dapat menekan Mulai Bekerja lagi untuk shift kedua!
    Carbon::setTestNow(Carbon::parse('2026-12-15 08:30:00', 'Asia/Makassar'));

    $this->actingAs($techUser)->post(route('work-orders.work-time.start', ['tenant' => 'dmb', 'workOrder' => $wo->getKey()]))
        ->assertRedirect();

    expect($timer->fresh()->started_at)->not->toBeNull();
});

it('supports quick progress logging and live team additions mid-execution without regressing status', function () {
    initTenant('dmb');

    $eng = Department::create([
        'tenant_id' => $this->dmb->getKey(),
        'kode_department' => 'DMB-ENG',
        'nama_department' => 'Engineering',
    ]);

    [$spvEmp, $spvUser] = makeShiftActor($this->dmb, $eng, 'SPV Eng', 'team_leader');
    $eng->forceFill(['hod_employee_id' => $spvEmp->getKey()])->save();

    [$tech1Emp, $tech1User] = makeShiftActor($this->dmb, $eng, 'Teknisi 1', 'karyawan');
    [$tech2Emp, $tech2User] = makeShiftActor($this->dmb, $eng, 'Teknisi 2 Shift Malam', 'karyawan');

    $wo = WorkOrder::create([
        'nomor_wo' => 'WO-DMB-TEAM-2',
        'requester_user_id' => $spvUser->getKey(),
        'target_tenant_id' => $this->dmb->getKey(),
        'target_department_id' => $eng->getKey(),
        'category' => WorkOrderCategory::Normal,
        'title' => 'Perbaikan Panel LVMDP',
        'description' => 'Cek konektor kabel',
        'status' => WorkOrderStatus::InProgress,
        'assigned_at' => now()->subHour(),
        'deadline_date' => now()->addDays(5),
        'assigned_employees' => [$tech1Emp->getKey()],
        'released_at' => now(),
    ]);

    // Quick log tanpa menyalakan timer terlebih dahulu
    $this->actingAs($tech1User)->post(route('work-orders.work-logs.store', ['tenant' => 'dmb', 'workOrder' => $wo->getKey()]), [
        'shift_label' => 'pagi',
        'duration_minutes' => 90,
        'progress_percent' => 40,
        'summary' => 'Inspeksi terminal & bersihkan debu.',
    ])->assertRedirect();

    // SPV menambah Teknisi 2 (plus ikut turun ke lapangan) saat WO sudah in_progress
    $this->actingAs($spvUser)->post(route('work-orders.assign', ['tenant' => 'dmb', 'workOrder' => $wo->getKey()]), [
        'employees' => [$tech1Emp->getKey(), $tech2Emp->getKey(), $spvEmp->getKey()],
        'assignment_notes' => 'Tambahkan teknisi shift malam',
    ])->assertRedirect();

    $wo->refresh();
    expect($wo->status)->toBe(WorkOrderStatus::InProgress)
        ->and($wo->assigned_employees)->toContain($tech1Emp->getKey(), $tech2Emp->getKey(), $spvEmp->getKey());

    // Teknisi 2 & Team Leader yang ditugaskan bisa mencatat progres dan submit hasil final
    $this->actingAs($tech2User)->post(route('work-orders.work-logs.store', ['tenant' => 'dmb', 'workOrder' => $wo->getKey()]), [
        'shift_label' => 'malam',
        'duration_minutes' => 60,
        'progress_percent' => 80,
        'summary' => 'Kencangkan lug & uji beban.',
    ])->assertRedirect();

    $this->actingAs($spvUser)->post(route('work-orders.submit', ['tenant' => 'dmb', 'workOrder' => $wo->getKey()]), [
        'result_notes' => 'Semua fase normal.',
    ])->assertRedirect();

    expect($wo->fresh()->status)->toBe(WorkOrderStatus::PendingVerify)
        ->and($wo->fresh()->progress_percent)->toBe(100);
});

it('places WO on_hold for waiting_material with Purchasing coordination, freezes SLA escalation, and shifts deadline on resume', function () {
    Notification::fake();
    initTenant('dmb');

    $eng = Department::create([
        'tenant_id' => $this->dmb->getKey(),
        'kode_department' => 'DMB-ENG',
        'nama_department' => 'Engineering',
    ]);
    $purchasing = Department::create([
        'tenant_id' => $this->dmb->getKey(),
        'kode_department' => 'DMB-PURCHASING',
        'nama_department' => 'Purchasing',
    ]);

    [, $requester] = makeShiftActor($this->dmb, $eng, 'Pemohon Mall', 'karyawan');
    [$engHodEmp, $engHod] = makeShiftActor($this->dmb, $eng, 'HOD Eng', 'hod');
    $eng->forceFill(['hod_employee_id' => $engHodEmp->getKey()])->save();

    [$purHodEmp, $purHod] = makeShiftActor($this->dmb, $purchasing, 'Admin Purchasing', 'hod');
    $purchasing->forceFill(['hod_employee_id' => $purHodEmp->getKey()])->save();

    [$techEmp, $techUser] = makeShiftActor($this->dmb, $eng, 'Teknisi Lapangan', 'karyawan');
    [, $gmUser] = makeShiftActor($this->dmb, $eng, 'General Manager Cabang', 'general_manager');

    // Senin pagi 08:00
    Carbon::setTestNow(Carbon::parse('2026-12-14 08:00:00', 'Asia/Makassar'));
    $initialDeadline = Carbon::parse('2026-12-18'); // Jumat (sudah ditetapkan, namun seolah sudah mepet)

    $wo = WorkOrder::create([
        'nomor_wo' => 'WO-DMB-HOLD-1',
        'requester_user_id' => $requester->getKey(),
        'target_tenant_id' => $this->dmb->getKey(),
        'target_department_id' => $eng->getKey(),
        'category' => WorkOrderCategory::Normal,
        'title' => 'Penggantian Pompa Booster',
        'description' => 'Seal pompa bocor parah',
        'status' => WorkOrderStatus::Assigned,
        'assigned_at' => now(),
        'deadline_date' => $initialDeadline,
        'assigned_employees' => [$techEmp->getKey()],
        'released_at' => now(),
    ]);

    // Mulai timer 30 menit sebelum ketemu kendala barang kosong
    $this->actingAs($techUser)->post(route('work-orders.work-time.accept', ['tenant' => 'dmb', 'workOrder' => $wo->getKey()]));
    $this->actingAs($techUser)->post(route('work-orders.work-time.start', ['tenant' => 'dmb', 'workOrder' => $wo->getKey()]));

    Carbon::setTestNow(Carbon::parse('2026-12-14 08:30:00', 'Asia/Makassar'));

    $this->actingAs($techUser)->post(route('work-orders.holds.store', ['tenant' => 'dmb', 'workOrder' => $wo->getKey()]), [
        'category' => WorkOrderHoldCategory::WaitingMaterial->value,
        'reason' => 'Mechanical seal ukuran 32mm stok gudang kosong.',
        'material_name' => 'Mechanical Seal 32mm',
        'material_qty' => '2 pcs',
        'pr_po_number' => 'PR-2026-088',
        'eta_date' => '2026-12-16',
        'notify_purchasing' => true,
        'notified_department_id' => $purchasing->getKey(),
    ])->assertRedirect();

    $hold = WorkOrderHold::query()->where('work_order_id', $wo->getKey())->sole();
    expect($hold->approval_status)->toBe(WorkOrderHold::APPROVAL_PENDING)
        ->and($wo->fresh()->status)->toBe(WorkOrderStatus::InProgress);

    // GM menyetujui pengajuan kendala -> barulah WO berstatus OnHold & SLA dijeda
    $this->actingAs($gmUser)->post(route('work-orders.holds.approve', [
        'tenant' => 'dmb',
        'workOrder' => $wo->getKey(),
        'hold' => $hold->getKey(),
    ]), [
        'decision_notes' => 'Disetujui, Purchasing segera proses.',
    ])->assertRedirect();

    $wo->refresh();
    $hold->refresh();
    $autoPausedLog = WorkOrderWorkLog::query()->where('work_order_id', $wo->getKey())->sole();

    expect($wo->status)->toBe(WorkOrderStatus::OnHold)
        ->and($wo->on_hold_previous_status)->toBe('in_progress')
        ->and($hold->approval_status)->toBe(WorkOrderHold::APPROVAL_APPROVED)
        ->and($hold->notified_department_id)->toBe($purchasing->getKey())
        ->and($autoPausedLog->entry_type)->toBe('hold_pause')
        ->and($autoPausedLog->duration_minutes)->toBe(30);

    Notification::assertSentTo([$engHod, $requester, $purHod], WorkOrderPlacedOnHold::class);

    // Purchasing bisa melihat halaman detail WO tanpa 403
    $this->actingAs($purHod)
        ->get(route('work-orders.show', ['tenant' => 'dmb', 'workOrder' => $wo->getKey()]))
        ->assertOk();

    // Meski melewati deadline, app:check-deadline-escalation TIDAK mengeskalasi WO On-Hold
    Carbon::setTestNow(Carbon::parse('2026-12-23 09:00:00', 'Asia/Makassar'));
    $this->artisan('app:check-deadline-escalation')->assertSuccessful();
    expect($wo->fresh()->is_escalated)->toBeFalse()
        ->and($wo->fresh()->escalation_h3_sent_at)->toBeNull();

    // Kembali ke Rabu 16 Des 09:30 -> hold sejak Senin 14 Des 08:30 = +2 hari kerja (Selasa & Rabu)
    Carbon::setTestNow(Carbon::parse('2026-12-16 09:30:00', 'Asia/Makassar'));

    $this->actingAs($purHod)->post(route('work-orders.holds.resume', ['tenant' => 'dmb', 'workOrder' => $wo->getKey()]), [
        'resolution_notes' => 'Barang seal sudah diterima di gudang.',
    ])->assertRedirect();

    $wo->refresh();
    $hold->refresh();

    // Deadline awal Jum 18 Des + 2 hari kerja (lewat Sab/Min 19-20) -> Sel 22 Des
    expect($wo->status)->toBe(WorkOrderStatus::InProgress)
        ->and($wo->total_hold_minutes)->toBeGreaterThan(2800)
        ->and($hold->sla_business_days_shifted)->toBe(2)
        ->and($wo->deadline_date->toDateString())->toBe('2026-12-22');

    Notification::assertSentTo([$techUser, $engHod, $requester], WorkOrderResumedFromHold::class);
});

it('creates a prerequisite WO for another department and auto-notifies when the prerequisite WO closes, then splits KPI on WorkData', function () {
    Notification::fake();
    initTenant('dmb');

    $eng = Department::create([
        'tenant_id' => $this->dmb->getKey(),
        'kode_department' => 'DMB-ENG',
        'nama_department' => 'Engineering',
    ]);
    $bs = Department::create([
        'tenant_id' => $this->dmb->getKey(),
        'kode_department' => 'DMB-BS',
        'nama_department' => 'Building Service',
    ]);

    [, $requester] = makeShiftActor($this->dmb, $eng, 'Pemohon', 'karyawan');
    [$engEmp, $engUser] = makeShiftActor($this->dmb, $eng, 'Teknisi Eng', 'karyawan');
    [$bsHodEmp, $bsHod] = makeShiftActor($this->dmb, $bs, 'SPV Building Service', 'hod');
    $bs->forceFill(['hod_employee_id' => $bsHodEmp->getKey()])->save();

    Carbon::setTestNow(Carbon::parse('2026-12-14 09:00:00', 'Asia/Makassar'));

    $mainWo = WorkOrder::create([
        'nomor_wo' => 'WO-DMB-MAIN-1',
        'requester_user_id' => $requester->getKey(),
        'target_tenant_id' => $this->dmb->getKey(),
        'target_department_id' => $eng->getKey(),
        'category' => WorkOrderCategory::Normal,
        'title' => 'Tarik Kabel LAN & Listrik Tenant Baru',
        'description' => 'Butuh buka akses plafon lebih dulu.',
        'status' => WorkOrderStatus::InProgress,
        'assigned_at' => now(),
        'deadline_date' => Carbon::parse('2026-12-22'),
        'assigned_employees' => [$engEmp->getKey()],
        'released_at' => now(),
    ]);

    $this->actingAs($engUser)->post(route('work-orders.work-logs.store', ['tenant' => 'dmb', 'workOrder' => $mainWo->getKey()]), [
        'shift_label' => 'pagi',
        'duration_minutes' => 90,
        'progress_percent' => 30,
        'summary' => 'Tarik jalur awal sampai koridor.',
    ])->assertRedirect();

    $this->actingAs($engUser)->post(route('work-orders.holds.store', ['tenant' => 'dmb', 'workOrder' => $mainWo->getKey()]), [
        'category' => WorkOrderHoldCategory::WaitingOtherDept->value,
        'reason' => 'Plafon GRC harus dibobok dulu oleh Building Service.',
        'create_prerequisite_wo' => true,
        'prereq_target_tenant_id' => $this->dmb->getKey(),
        'prereq_target_department_id' => $bs->getKey(),
        'prereq_title' => 'Buka Plafon GRC Koridor Tenant A1',
    ])->assertRedirect();

    $hold = WorkOrderHold::query()->where('work_order_id', $mainWo->getKey())->sole();

    // Sebelum GM menyetujui, WO prasyarat belum dibuat agar tidak yatim
    expect($hold->approval_status)->toBe(WorkOrderHold::APPROVAL_PENDING)
        ->and($hold->blocking_work_order_id)->toBeNull();

    [, $gmUser] = makeShiftActor($this->dmb, $eng, 'GM Cabang', 'general_manager');
    $this->actingAs($gmUser)->post(route('work-orders.holds.approve', [
        'tenant' => 'dmb',
        'workOrder' => $mainWo->getKey(),
        'hold' => $hold->getKey(),
    ]))->assertRedirect();

    $hold->refresh();
    $prereqWo = WorkOrder::query()->findOrFail($hold->blocking_work_order_id);

    expect($prereqWo->target_department_id)->toBe($bs->getKey())
        ->and($prereqWo->status)->toBe(WorkOrderStatus::WaitingHod);

    // Building Service menyelesaikan & memverifikasi WO prasyarat
    $prereqWo->update(['status' => WorkOrderStatus::PendingVerify]);
    $this->actingAs($bsHod)->post(route('work-orders.verify', ['tenant' => 'dmb', 'workOrder' => $prereqWo->getKey()]))
        ->assertRedirect();

    Notification::assertSentTo($engUser, WorkOrderPrerequisiteCompleted::class);

    // Lanjutkan & selesaikan WO utama -> WorkData harus memisahkan active_man_hours vs on_hold_hours
    Carbon::setTestNow(Carbon::parse('2026-12-14 13:00:00', 'Asia/Makassar')); // 4 jam tertunda
    $this->actingAs($engUser)->post(route('work-orders.holds.resume', ['tenant' => 'dmb', 'workOrder' => $mainWo->getKey()]))
        ->assertRedirect();

    $this->actingAs($engUser)->post(route('work-orders.submit', ['tenant' => 'dmb', 'workOrder' => $mainWo->getKey()]), [
        'result_notes' => 'Instalasi selesai 100%.',
    ])->assertRedirect();

    [$engHodEmp, $engHod] = makeShiftActor($this->dmb, $eng, 'HOD Eng 2', 'hod');
    $eng->forceFill(['hod_employee_id' => $engHodEmp->getKey()])->save();

    $this->actingAs($engHod)->post(route('work-orders.verify', ['tenant' => 'dmb', 'workOrder' => $mainWo->getKey()]))
        ->assertRedirect();

    $workData = WorkData::query()->where('work_order_id', $mainWo->getKey())->sole();

    expect((float) $workData->active_man_hours)->toBe(1.5)
        ->and((float) $workData->on_hold_hours)->toBe(4.0);
});

it('surfaces on_hold count on dashboard without counting held WOs as SLA breached', function () {
    initTenant('dmb');

    $eng = Department::create([
        'tenant_id' => $this->dmb->getKey(),
        'kode_department' => 'DMB-ENG',
        'nama_department' => 'Engineering',
    ]);
    [, $admin] = makeShiftActor($this->dmb, $eng, 'Admin Cabang', 'admin_tenant');

    WorkOrder::create([
        'nomor_wo' => 'WO-DMB-DASH-HOLD',
        'requester_user_id' => $admin->getKey(),
        'target_tenant_id' => $this->dmb->getKey(),
        'target_department_id' => $eng->getKey(),
        'category' => WorkOrderCategory::Normal,
        'title' => 'Menunggu Part Vendor',
        'description' => 'Stok kosong',
        'status' => WorkOrderStatus::OnHold,
        'assigned_at' => now()->subDays(10),
        'deadline_date' => now()->subDays(3), // Lewat deadline, tapi sedang On-Hold!
        'on_hold_at' => now()->subDays(5),
        'released_at' => now(),
    ]);

    $this->actingAs($admin)
        ->get(route('dashboard', ['tenant' => 'dmb']))
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->where('actionAlerts.onHold', 1)
            ->where('actionAlerts.escalatedOrOverdue', 0)
            ->where('kpis.activeOrders.onHold', 1)
            ->where('kpis.sla.complianceRate', 100));
});
