<?php

use App\Models\Department;
use App\Models\Division;
use App\Models\Employee;
use App\Models\Position;
use App\Models\Tenant;
use App\Models\WorkData;
use App\Models\WorkOrder;
use App\Models\WorkType;
use App\Notifications\WorkOrderAssigned;
use App\Notifications\WorkOrderCreated;
use App\Notifications\WorkOrderRequestSubmitted;
use App\WorkOrderStatus;
use Database\Seeders\RoleAndPermissionSeeder;
use Database\Seeders\WorkTypeSeeder;
use Illuminate\Support\Facades\Notification;

beforeEach(function () {
    (new RoleAndPermissionSeeder)->run();
    (new WorkTypeSeeder)->run();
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
    createTestTenant([
        'optigate_company_id' => 3,
        'code' => 'bm',
        'name' => 'Big Mall Samarinda',
    ]);
});

afterEach(function () {
    Tenant::forgetCurrent();
});

it('routes all staff-created WOs (same-dept, cross-dept, cross-branch) through origin approval and auto-bypasses supervisors/HOD/admin', function () {
    Notification::fake();

    $hq = initTenant('hq');
    $dmb = Tenant::where('code', 'dmb')->firstOrFail();

    $deptIt = Department::create(['kode_department' => 'IT', 'nama_department' => 'IT']);
    $divInfra = Division::create(['department_id' => $deptIt->getKey(), 'kode_division' => 'INF', 'nama_division' => 'Infrastruktur']);

    $deptEngHq = Department::create(['kode_department' => 'ENG', 'nama_department' => 'Engineering HQ']);

    // DMB department (target lintas cabang)
    $dmb->makeCurrent();
    $deptEngDmb = Department::create(['kode_department' => 'ENG-DMB', 'nama_department' => 'Engineering DMB']);

    $hq->makeCurrent();

    // Hierarki jabatan HQ IT: Manager Jabatan -> Staf Jabatan
    $parentPos = Position::create(['department_id' => $deptIt->getKey(), 'division_id' => $divInfra->getKey(), 'kode_position' => 'POS-SPV', 'nama_position' => 'IT Supervisor']);
    $staffPos = Position::create(['department_id' => $deptIt->getKey(), 'division_id' => $divInfra->getKey(), 'parent_position_id' => $parentPos->getKey(), 'kode_position' => 'POS-STF', 'nama_position' => 'IT Staff']);

    $spvEmp = Employee::factory()->create(['tenant_id' => $hq->getKey(), 'department_id' => $deptIt->getKey(), 'division_id' => $divInfra->getKey(), 'position_id' => $parentPos->getKey()]);
    $spvUser = createUser(['tenant_id' => $hq->getKey(), 'employee_id' => $spvEmp->getKey()]);
    $spvUser->assignRole('karyawan'); // bahkan tanpa role hod, jabatan atasan (parent_position_id) harus jadi approver & bypass

    $staffEmp = Employee::factory()->create(['tenant_id' => $hq->getKey(), 'department_id' => $deptIt->getKey(), 'division_id' => $divInfra->getKey(), 'position_id' => $staffPos->getKey()]);
    $staffUser = createUser(['tenant_id' => $hq->getKey(), 'employee_id' => $staffEmp->getKey()]);
    $staffUser->assignRole('karyawan');

    $hodEmp = Employee::factory()->create(['tenant_id' => $hq->getKey(), 'department_id' => $deptIt->getKey()]);
    $hodUser = createUser(['tenant_id' => $hq->getKey(), 'employee_id' => $hodEmp->getKey()]);
    $hodUser->assignRole('hod');
    // Simulasikan pola real DMB: hod_user_id null tapi hod_employee_id terisi!
    $deptIt->update(['hod_employee_id' => $hodEmp->getKey()]);

    // 1. Staf ke departemenNYA SENDIRI -> tetap pending_dept_approval (A3)
    $this->actingAs($staffUser)
        ->post('/hq/work-orders', [
            'title' => 'Same-dept staff WO',
            'description' => 'Butuh approval atasan dulu',
            'category' => 'normal',
            'target_tenant_id' => $hq->getKey(),
            'target_department_id' => $deptIt->getKey(),
        ])
        ->assertRedirect();

    $sameDeptWo = WorkOrder::withoutGlobalScope('tenant')->where('title', 'Same-dept staff WO')->firstOrFail();
    expect($sameDeptWo->status)->toBe(WorkOrderStatus::PendingDeptApproval)
        ->and($sameDeptWo->released_at)->toBeNull();

    Notification::assertSentTo($spvUser, WorkOrderRequestSubmitted::class);
    Notification::assertSentTo($hodUser, WorkOrderRequestSubmitted::class);

    // 2. Staf ke departemen lain di cabang sama -> pending_dept_approval
    $this->actingAs($staffUser)
        ->post('/hq/work-orders', [
            'title' => 'Cross-dept staff WO',
            'description' => 'Perbaikan AC HQ',
            'category' => 'normal',
            'target_tenant_id' => $hq->getKey(),
            'target_department_id' => $deptEngHq->getKey(),
        ])
        ->assertRedirect();

    $crossDeptWo = WorkOrder::withoutGlobalScope('tenant')->where('title', 'Cross-dept staff WO')->firstOrFail();
    expect($crossDeptWo->status)->toBe(WorkOrderStatus::PendingDeptApproval);

    // 3. Staf ke Unit Bisnis lain (HQ -> DMB) -> pending_dept_approval
    $this->actingAs($staffUser)
        ->post('/hq/work-orders', [
            'title' => 'Cross-branch staff WO',
            'description' => 'Instalasi jaringan DMB',
            'category' => 'owner',
            'target_tenant_id' => $dmb->getKey(),
            'target_department_id' => $deptEngDmb->getKey(),
        ])
        ->assertRedirect();

    $crossBranchWo = WorkOrder::withoutGlobalScope('tenant')->where('title', 'Cross-branch staff WO')->firstOrFail();
    expect($crossBranchWo->status)->toBe(WorkOrderStatus::PendingDeptApproval)
        ->and($crossBranchWo->nomor_wo)->toStartWith('WO-HQ-')
        ->and($crossBranchWo->target_tenant_id)->toBe($dmb->getKey());

    // 4. Atasan jabatan langsung (parent_position_id) dan HOD (hod_employee_id) keduanya bisa approve, pembuat tidak bisa
    $this->actingAs($staffUser)
        ->post("/hq/work-orders/{$sameDeptWo->getKey()}/request/approve")
        ->assertForbidden();

    $this->actingAs($spvUser)
        ->post("/hq/work-orders/{$sameDeptWo->getKey()}/request/approve")
        ->assertRedirect();

    expect($sameDeptWo->refresh()->status)->toBe(WorkOrderStatus::WaitingHod);

    $this->actingAs($hodUser)
        ->post("/hq/work-orders/{$crossBranchWo->getKey()}/request/approve")
        ->assertRedirect();

    expect($crossBranchWo->refresh()->status)->toBe(WorkOrderStatus::WaitingHod)
        ->and($crossBranchWo->released_at)->not->toBeNull();

    // 5. HOD atau Atasan membuat WO sendiri -> auto-bypass langsung ke waiting_hod
    $this->actingAs($hodUser)
        ->post('/hq/work-orders', [
            'title' => 'HOD direct WO',
            'description' => 'Langsung ke target',
            'category' => 'normal',
            'target_tenant_id' => $dmb->getKey(),
            'target_department_id' => $deptEngDmb->getKey(),
        ])
        ->assertRedirect();

    $hodWo = WorkOrder::withoutGlobalScope('tenant')->where('title', 'HOD direct WO')->firstOrFail();
    expect($hodWo->status)->toBe(WorkOrderStatus::WaitingHod)
        ->and($hodWo->released_at)->not->toBeNull();
});

it('enforces cross-branch isolation, supports standalone divisions, unified target accept-assign, optional personnel, and cross-branch WorkData', function () {
    Notification::fake();

    $hq = initTenant('hq');
    $dmb = Tenant::where('code', 'dmb')->firstOrFail();
    $bm = Tenant::where('code', 'bm')->firstOrFail();

    // HQ requester + HOD
    $deptHq = Department::create(['kode_department' => 'OPS', 'nama_department' => 'Operasional HQ']);
    $reqEmp = Employee::factory()->create(['tenant_id' => $hq->getKey(), 'department_id' => $deptHq->getKey()]);
    $requester = createUser(['tenant_id' => $hq->getKey(), 'employee_id' => $reqEmp->getKey()]);
    $requester->assignRole('karyawan');

    $hqHodEmp = Employee::factory()->create(['tenant_id' => $hq->getKey(), 'department_id' => $deptHq->getKey()]);
    $hqHod = createUser(['tenant_id' => $hq->getKey(), 'employee_id' => $hqHodEmp->getKey()]);
    $hqHod->assignRole('hod');

    // DMB target department + sub-division + standalone division (Asset)
    $dmb->makeCurrent();
    $dmbDept = Department::create(['kode_department' => 'ENG', 'nama_department' => 'Engineering']);
    $dmbDivSub = Division::create(['department_id' => $dmbDept->getKey(), 'kode_division' => 'ME', 'nama_division' => 'Mekanik']);
    $dmbAssetDiv = Division::create(['department_id' => null, 'kode_division' => 'AST', 'nama_division' => 'Asset', 'is_direct' => true]);

    $dmbAdminEmp = Employee::factory()->create(['tenant_id' => $dmb->getKey(), 'department_id' => $dmbDept->getKey()]);
    $dmbAdmin = createUser(['tenant_id' => $dmb->getKey(), 'employee_id' => $dmbAdminEmp->getKey()]);
    $dmbAdmin->assignRole('staf_admin_dept');

    $dmbTechEmp = Employee::factory()->create(['tenant_id' => $dmb->getKey(), 'department_id' => $dmbDept->getKey(), 'division_id' => $dmbDivSub->getKey()]);
    $dmbTech = createUser(['tenant_id' => $dmb->getKey(), 'employee_id' => $dmbTechEmp->getKey()]);
    $dmbTech->assignRole('karyawan');

    $dmbAssetStaffEmp = Employee::factory()->create(['tenant_id' => $dmb->getKey(), 'department_id' => null, 'division_id' => $dmbAssetDiv->getKey()]);
    $dmbAssetStaff = createUser(['tenant_id' => $dmb->getKey(), 'employee_id' => $dmbAssetStaffEmp->getKey()]);
    $dmbAssetStaff->assignRole('karyawan');

    $dmbOtherDept = Department::create(['kode_department' => 'HR', 'nama_department' => 'HRD']);
    $dmbOutsiderEmp = Employee::factory()->create(['tenant_id' => $dmb->getKey(), 'department_id' => $dmbOtherDept->getKey()]);
    $dmbOutsiderAdmin = createUser(['tenant_id' => $dmb->getKey(), 'employee_id' => $dmbOutsiderEmp->getKey()]);
    $dmbOutsiderAdmin->assignRole('staf_admin_dept');

    $bm->makeCurrent();
    $bmAdmin = createUser(['tenant_id' => $bm->getKey()]);
    $bmAdmin->assignRole('admin_tenant');

    $otherWorkType = WorkType::where('code', 'lain_lain')->firstOrFail();

    // 1. Buat WO lintas cabang HQ -> DMB (tanpa personnel_count & pakai Lain-lain custom)
    $hq->makeCurrent();
    $this->actingAs($requester)
        ->post('/hq/work-orders', [
            'title' => 'Kalibrasi Panel Genset DMB',
            'description' => 'Butuh dukungan teknis dari tim DMB',
            'category' => 'accident',
            'target_tenant_id' => $dmb->getKey(),
            'target_department_id' => $dmbDept->getKey(),
            'target_division_id' => $dmbDivSub->getKey(),
            'work_type_id' => $otherWorkType->getKey(),
            'damage_type' => 'Kalibrasi Khusus',
            'personnel_count' => null,
        ])
        ->assertRedirect();

    $wo = WorkOrder::withoutGlobalScope('tenant')->where('title', 'Kalibrasi Panel Genset DMB')->firstOrFail();
    expect($wo->status)->toBe(WorkOrderStatus::PendingDeptApproval)
        ->and($wo->personnel_count)->toBeNull()
        ->and($wo->resolvedWorkTypeLabel())->toBe('Lain-lain: Kalibrasi Khusus')
        ->and($wo->targetUnitLabel())->toBe('Engineering · Mekanik');

    // 2. Sebelum di-approve: DMB wajib 404 (isolasi belum rilis), BM selalu 404
    $this->actingAs($dmbAdmin)->get("/dmb/work-orders/{$wo->getKey()}")->assertNotFound();
    $this->actingAs($bmAdmin)->get("/bm/work-orders/{$wo->getKey()}")->assertNotFound();

    // 3. Approve di cabang asal -> rilis ke DMB + notifikasi ber-URL /dmb/...
    $this->actingAs($hqHod)->post("/hq/work-orders/{$wo->getKey()}/request/approve")->assertRedirect();

    $wo->refresh();
    expect($wo->released_at)->not->toBeNull();
    expect($wo->urlForRecipient($dmbAdmin))->toContain('/dmb/work-orders/'.$wo->getKey());
    expect($wo->urlForRecipient($requester))->toContain('/hq/work-orders/'.$wo->getKey());

    Notification::assertSentTo($dmbAdmin, WorkOrderCreated::class);

    // 4. Outsider di DMB (staf_admin_dept departemen HR) ditolak 403 saat accept-assign Engineering
    $this->actingAs($dmbOutsiderAdmin)
        ->post("/dmb/work-orders/{$wo->getKey()}/accept-assign", [
            'employees' => [$dmbTechEmp->getKey()],
        ])
        ->assertForbidden();

    // Origin HOD tidak boleh mengeksekusi unit tujuan
    $this->actingAs($hqHod)
        ->post("/hq/work-orders/{$wo->getKey()}/accept-assign", [
            'employees' => [$dmbTechEmp->getKey()],
        ])
        ->assertForbidden();

    // 5. Urgent Kecelakaan masih memblokir jadwal
    $this->actingAs($dmbAdmin)
        ->post("/dmb/work-orders/{$wo->getKey()}/review", [
            'action' => 'schedule',
            'scheduled_date' => now()->addDays(2)->toDateString(),
        ])
        ->assertSessionHasErrors('hod_action');

    // 6. Admin unit tujuan (staf_admin_dept DMB Engineering) menerima & mendelegasikan dalam 1 langkah (A4)
    $this->actingAs($dmbAdmin)
        ->post("/dmb/work-orders/{$wo->getKey()}/accept-assign", [
            'employees' => [$dmbTechEmp->getKey()],
            'assignment_notes' => 'Bawa alat ukur',
            'hod_notes' => 'Prioritaskan hari ini',
        ])
        ->assertRedirect();

    $wo->refresh();
    expect($wo->status)->toBe(WorkOrderStatus::Assigned)
        ->and($wo->assigned_at)->not->toBeNull()
        ->and($wo->deadline_date)->not->toBeNull()
        ->and($wo->assigned_employees)->toBe([$dmbTechEmp->getKey()]);

    Notification::assertSentTo($dmbTech, WorkOrderAssigned::class);

    // 7. Pelaksana submit & GM DMB verifikasi -> WorkData milik target_tenant_id (DMB), tetap tampil di HQ
    $dmb->makeCurrent();
    $this->actingAs($dmbTech)
        ->post("/dmb/work-orders/{$wo->getKey()}/submit", [
            'result_notes' => 'Selesai kalibrasi',
        ])
        ->assertRedirect();

    $dmbHodEmp = Employee::factory()->create(['tenant_id' => $dmb->getKey(), 'department_id' => $dmbDept->getKey()]);
    $dmbHod = createUser(['tenant_id' => $dmb->getKey(), 'employee_id' => $dmbHodEmp->getKey()]);
    $dmbHod->assignRole('hod');

    $this->actingAs($dmbHod)
        ->post("/dmb/work-orders/{$wo->getKey()}/verify")
        ->assertRedirect();

    $workData = WorkData::withoutGlobalScope('tenant')->where('work_order_id', $wo->getKey())->firstOrFail();
    expect($workData->tenant_id)->toBe($dmb->getKey());

    // Origin branch tetap dapat melihat show + work_data + pekerjanya
    $hq->makeCurrent();
    $this->actingAs($requester)
        ->get("/hq/work-orders/{$wo->getKey()}")
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->where('workOrder.is_cross_branch', true)
            ->where('work_data.id', $workData->getKey())
            ->has('work_data.pekerja', 1));

    // 8. Divisi Independen (Asset tanpa department) dapat dijadikan target + personel dicentang (integer)
    $this->actingAs($hqHod)
        ->post('/hq/work-orders', [
            'title' => 'Inventarisasi Aset DMB',
            'description' => 'Cek stiker aset',
            'category' => 'normal',
            'target_tenant_id' => $dmb->getKey(),
            'target_department_id' => null,
            'target_division_id' => $dmbAssetDiv->getKey(),
            'personnel_count' => 2,
        ])
        ->assertRedirect();

    $assetWo = WorkOrder::withoutGlobalScope('tenant')->where('title', 'Inventarisasi Aset DMB')->firstOrFail();
    expect($assetWo->target_department_id)->toBeNull()
        ->and($assetWo->target_division_id)->toBe($dmbAssetDiv->getKey())
        ->and($assetWo->personnel_count)->toBe(2)
        ->and($assetWo->targetUnitLabel())->toBe('Asset');

    $dmbAssetAdminEmp = Employee::factory()->create(['tenant_id' => $dmb->getKey(), 'department_id' => null, 'division_id' => $dmbAssetDiv->getKey()]);
    $dmbAssetAdmin = createUser(['tenant_id' => $dmb->getKey(), 'employee_id' => $dmbAssetAdminEmp->getKey()]);
    $dmbAssetAdmin->assignRole('staf_admin_dept');

    $this->actingAs($dmbAssetAdmin)
        ->post("/dmb/work-orders/{$assetWo->getKey()}/accept-assign", [
            'employees' => [$dmbAssetStaffEmp->getKey()],
        ])
        ->assertRedirect();

    expect($assetWo->refresh()->status)->toBe(WorkOrderStatus::Assigned);
});
