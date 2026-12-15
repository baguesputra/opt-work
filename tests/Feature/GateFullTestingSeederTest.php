<?php

use App\Models\DailyWork;
use App\Models\DailyWorkTemplate;
use App\Models\Department;
use App\Models\Employee;
use App\Models\ExtendRequest;
use App\Models\Position;
use App\Models\Tenant;
use App\Models\WorkData;
use App\Models\WorkOrder;
use App\Models\WorkOrderHold;
use App\Models\WorkOrderWorkLog;
use App\Models\WorkPlanning;
use App\WorkOrderStatus;
use Database\Seeders\GateFullTestingSeeder;
use Database\Seeders\RoleAndPermissionSeeder;
use Illuminate\Support\Facades\DB;

afterEach(function () {
    Tenant::forgetCurrent();
});

it('seeds full multi-module Gate test dataset idempotently without touching master data or hq', function () {
    (new RoleAndPermissionSeeder)->run();

    $hq = createTestTenant(['optigate_company_id' => 1, 'code' => 'hq', 'name' => 'Head Office']);
    $dmb = createTestTenant(['optigate_company_id' => 10, 'code' => 'dmb', 'name' => 'Duta Mall Banjarmasin']);
    $dmp = createTestTenant(['optigate_company_id' => 11, 'code' => 'dmp', 'name' => 'Duta Mall Palangkaraya']);
    $bm = createTestTenant(['optigate_company_id' => 12, 'code' => 'bm', 'name' => 'Big Mall Samarinda']);

    $superAdmin = App\Models\User::where('email', 'superadmin@appdutamall.com')->first()
        ?? createUser([
            'tenant_id' => null,
            'is_super_admin' => true,
            'email' => 'superadmin@appdutamall.com',
            'name' => 'Super Admin',
        ]);
    $superAdmin->assignRole('super_admin');

    // Marker WO on `hq` that MUST remain untouched.
    $hq->makeCurrent();
    $hqDept = Department::create(['kode_department' => 'HQ-MTC', 'nama_department' => 'Maintenance']);
    $hqUser = createUser(['tenant_id' => $hq->getKey(), 'name' => 'HQ Staff']);
    $hqMarkerWo = WorkOrder::create([
        'nomor_wo' => 'WO-HQ-MARKER-01',
        'requester_user_id' => $hqUser->getKey(),
        'target_department_id' => $hqDept->getKey(),
        'category' => \App\WorkOrderCategory::Normal,
        'title' => 'Marker HQ Untouched',
        'description' => 'Must survive GateFullTestingSeeder reset.',
    ]);
    Tenant::forgetCurrent();

    // Minimal Gate-like org on dmb, dmp, bm.
    $makePerson = function (Tenant $t, Department $d, string $name, string $role = 'karyawan', ?Position $pos = null) {
        $emp = Employee::factory()->create([
            'tenant_id' => $t->getKey(),
            'department_id' => $d->getKey(),
            'position_id' => $pos?->getKey(),
            'nama_employee' => $name,
        ]);
        $user = createUser([
            'tenant_id' => $t->getKey(),
            'employee_id' => $emp->getKey(),
            'name' => $name,
        ]);
        $user->assignRole($role);

        return [$emp, $user];
    };

    $dmb->makeCurrent();
    $eng = Department::create(['kode_department' => 'DMB-ENG', 'nama_department' => 'Engineering', 'default_dispatch_mode' => 'team_pool']);
    $it = Department::create(['kode_department' => 'DMB-IT', 'nama_department' => 'IT-CCTV']);
    $bs = Department::create(['kode_department' => 'DMB-BS', 'nama_department' => 'Building Service']);
    $mkt = Department::create(['kode_department' => 'DMB-MKT', 'nama_department' => 'Marketing']);
    $hrd = Department::create(['kode_department' => 'DMB-HRD', 'nama_department' => 'HRD-GA']);
    $acc = Department::create(['kode_department' => 'DMB-ACC', 'nama_department' => 'Accounting & Finance']);
    $pur = Department::create(['kode_department' => 'DMB-PUR', 'nama_department' => 'Purchasing']);
    $tnc = Department::create(['kode_department' => 'DMB-TNC', 'nama_department' => 'Tenancy']);

    $posLeader = Position::create(['tenant_id' => $dmb->getKey(), 'department_id' => $eng->getKey(), 'kode_position' => 'ENG-L', 'nama_position' => 'Leader']);
    $posAc = Position::create(['tenant_id' => $dmb->getKey(), 'department_id' => $eng->getKey(), 'kode_position' => 'ENG-AC', 'nama_position' => 'Teknisi AC']);
    $posListrik = Position::create(['tenant_id' => $dmb->getKey(), 'department_id' => $eng->getKey(), 'kode_position' => 'ENG-EL', 'nama_position' => 'Teknisi Listrik']);

    [, $engHod] = $makePerson($dmb, $eng, 'HOD Eng', 'hod');
    $eng->update(['hod_user_id' => $engHod->getKey()]);
    $makePerson($dmb, $eng, 'Leader Eng', 'team_leader', $posLeader);
    $makePerson($dmb, $eng, 'Admin Eng', 'staf_admin_dept');
    $makePerson($dmb, $eng, 'Teknisi AC 1', 'karyawan', $posAc);
    $makePerson($dmb, $eng, 'Teknisi Listrik 1', 'karyawan', $posListrik);

    foreach ([$it, $bs, $mkt, $hrd, $acc, $pur, $tnc] as $dept) {
        [, $hod] = $makePerson($dmb, $dept, 'HOD '.$dept->kode_department, 'hod');
        $dept->update(['hod_user_id' => $hod->getKey()]);
        $makePerson($dmb, $dept, 'Staf '.$dept->kode_department, 'karyawan');
    }
    Tenant::forgetCurrent();

    $dmp->makeCurrent();
    $dmpIt = Department::create(['kode_department' => 'DMP-IT', 'nama_department' => 'IT-CCTV']);
    $makePerson($dmp, $dmpIt, 'DMP Staff', 'karyawan');
    Tenant::forgetCurrent();

    $bm->makeCurrent();
    $bmIt = Department::create(['kode_department' => 'BM-IT', 'nama_department' => 'IT-CCTV']);
    $makePerson($bm, $bmIt, 'BM Staff', 'karyawan');
    Tenant::forgetCurrent();

    $empCountBefore = Employee::withoutGlobalScope('tenant')->count();

    // Run twice to ensure idempotency.
    (new GateFullTestingSeeder)->run();
    (new GateFullTestingSeeder)->run();

    // 1. Master Gate & HQ marker intact
    expect(Employee::withoutGlobalScope('tenant')->count())->toBe($empCountBefore)
        ->and(WorkOrder::withoutGlobalScope('tenant')->where('id', $hqMarkerWo->getKey())->exists())->toBeTrue();

    // 2. Full Work Order scenario coverage
    $dmbWos = WorkOrder::withoutGlobalScope('tenant')->where('tenant_id', $dmb->getKey())->orWhere('target_tenant_id', $dmb->getKey())->get();
    expect($dmbWos->count())->toBeGreaterThanOrEqual(40)
        ->and($dmbWos->where('status', WorkOrderStatus::PendingDeptApproval)->count())->toBe(4)
        ->and($dmbWos->where('status', WorkOrderStatus::RejectedByDept)->count())->toBe(1)
        ->and($dmbWos->where('status', WorkOrderStatus::HodApproved)->whereNotNull('pic_leader_employee_id')->count())->toBeGreaterThanOrEqual(1)
        ->and($dmbWos->where('dispatch_mode', 'team_pool')->count())->toBe(6)
        ->and($dmbWos->where('awaiting_shift_handover', true)->count())->toBe(2)
        ->and($dmbWos->where('status', WorkOrderStatus::OnHold)->count())->toBe(3)
        ->and($dmbWos->where('status', WorkOrderStatus::Scheduled)->count())->toBe(3)
        ->and($dmbWos->where('status', WorkOrderStatus::PendingVerify)->count())->toBe(3)
        ->and($dmbWos->where('status', WorkOrderStatus::Closed)->count())->toBe(8)
        ->and($dmbWos->where('status', WorkOrderStatus::Merged)->count())->toBe(1)
        ->and($dmbWos->where('status', WorkOrderStatus::Cancelled)->count())->toBe(1)
        ->and($dmbWos->whereNotNull('parent_work_order_id')->count())->toBe(1)
        ->and(WorkOrder::withoutGlobalScope('tenant')->whereColumn('tenant_id', '!=', 'target_tenant_id')->count())->toBe(4);

    // 3. Sub-modules populated cleanly
    expect(WorkOrderHold::withoutGlobalScope('tenant')->count())->toBe(3)
        ->and(WorkPlanning::withoutGlobalScope('tenant')->where('status_jadwal', WorkPlanning::STATUS_PENDING)->count())->toBe(1)
        ->and(ExtendRequest::withoutGlobalScope('tenant')->count())->toBe(2)
        ->and(WorkOrderWorkLog::withoutGlobalScope('tenant')->count())->toBeGreaterThanOrEqual(4)
        ->and(WorkData::withoutGlobalScope('tenant')->where('tenant_id', $dmb->getKey())->whereNotNull('finalized_at')->count())->toBe(5)
        ->and(WorkData::withoutGlobalScope('tenant')->where('tenant_id', $dmb->getKey())->whereNull('finalized_at')->count())->toBe(3);

    // 4. Daily Work v2 & Notifications
    expect(DailyWorkTemplate::withoutGlobalScope('tenant')->where('tenant_id', $dmb->getKey())->count())->toBe(18)
        ->and(DailyWork::withoutGlobalScope('tenant')->where('tenant_id', $dmb->getKey())->count())->toBeGreaterThanOrEqual(90)
        ->and(DailyWork::withoutGlobalScope('tenant')->where('tenant_id', $dmb->getKey())->whereNotNull('escalated_work_order_id')->count())->toBe(2)
        ->and(DB::table('notifications')->count())->toBeGreaterThanOrEqual(20);
});
