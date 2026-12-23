<?php

use App\Models\DailyWork;
use App\Models\Department;
use App\Models\Employee;
use App\Models\Tenant;
use App\Models\User;
use App\Models\WorkOrder;
use App\Support\CsvExport;
use Database\Seeders\RoleAndPermissionSeeder;

beforeEach(function () {
    (new RoleAndPermissionSeeder)->run();
    $this->t1 = createTestTenant(['optigate_company_id' => 101, 'code' => 'dmb', 'name' => 'Duta Mall BJM']);
    $this->t2 = createTestTenant(['optigate_company_id' => 102, 'code' => 'dmp', 'name' => 'Duta Mall PLK']);
});

afterEach(function () {
    Tenant::forgetCurrent();
});

it('neutralizes spreadsheet formula injection in CsvExport cells', function () {
    expect(CsvExport::sanitizeCell('=CMD|"/C calc"!A0'))->toBe("'=CMD|\"/C calc\"!A0");
    expect(CsvExport::sanitizeCell('+SUM(A1:A2)'))->toBe("'+SUM(A1:A2)");
    expect(CsvExport::sanitizeCell('-100+200'))->toBe("'-100+200");
    expect(CsvExport::sanitizeCell('@import'))->toBe("'@import");
    expect(CsvExport::sanitizeCell(-42))->toBe('-42');
    expect(CsvExport::sanitizeCell(true))->toBe('Ya');
    expect(CsvExport::sanitizeCell(false))->toBe('Tidak');
    expect(CsvExport::sanitizeCell('Normal text'))->toBe('Normal text');
});

it('exports tenant-scoped work orders as UTF-8 BOM CSV with active filters', function () {
    initTenant('dmb');
    $dept = Department::create(['kode_department' => 'ENG-1', 'nama_department' => 'Engineering']);
    $admin = User::factory()->create(['tenant_id' => $this->t1->id]);
    $admin->assignRole('admin_tenant');

    WorkOrder::create([
        'nomor_wo' => 'WO-EXP-001',
        'requester_user_id' => $admin->id,
        'target_tenant_id' => $this->t1->id,
        'target_department_id' => $dept->id,
        'category' => 'normal',
        'title' => '=Perbaikan AC Lobby',
        'description' => 'AC mati',
        'status' => 'waiting_hod',
        'released_at' => now(),
    ]);
    Tenant::forgetCurrent();

    initTenant('dmp');
    $dept2 = Department::create(['kode_department' => 'ENG-2', 'nama_department' => 'Engineering PLK']);
    $user2 = User::factory()->create(['tenant_id' => $this->t2->id]);
    WorkOrder::create([
        'nomor_wo' => 'WO-EXP-OTHER',
        'requester_user_id' => $user2->id,
        'target_tenant_id' => $this->t2->id,
        'target_department_id' => $dept2->id,
        'category' => 'normal',
        'title' => 'Cabang Lain',
        'description' => 'Tidak boleh muncul',
        'status' => 'waiting_hod',
        'released_at' => now(),
    ]);
    Tenant::forgetCurrent();

    $response = $this->actingAs($admin)->get('/dmb/work-orders/export?search=WO-EXP-001');

    $response->assertOk();
    expect($response->headers->get('content-type'))->toContain('text/csv');

    $csv = $response->streamedContent();
    expect(str_starts_with($csv, "\xEF\xBB\xBF"))->toBeTrue();
    expect($csv)->toContain('Nomor WO');
    expect($csv)->toContain('WO-EXP-001');
    expect($csv)->toContain("'=Perbaikan AC Lobby");
    expect($csv)->not->toContain('WO-EXP-OTHER');
});

it('forbids work order export without work-order.read permission', function () {
    initTenant('dmb');
    $role = \App\Models\Role::firstOrCreate(['name' => 'tanpa_wo', 'guard_name' => 'web']);
    $user = User::factory()->create(['tenant_id' => $this->t1->id]);
    $user->assignRole($role);

    $this->actingAs($user)
        ->get('/dmb/work-orders/export')
        ->assertForbidden();
});

it('exports team daily work compliance summary CSV scoped to active tenant', function () {
    initTenant('dmb');
    $dept = Department::create(['kode_department' => 'OPS-1', 'nama_department' => 'Operasional']);
    $hod = User::factory()->create(['tenant_id' => $this->t1->id]);
    $hod->assignRole('admin_tenant');

    $employee = Employee::create([
        'nama_employee' => 'Budi Daily',
        'department_id' => $dept->id,
    ]);

    DailyWork::create([
        'employee_id' => $employee->id,
        'work_date' => now()->toDateString(),
        'title' => 'Cek Panel',
        'status' => DailyWork::STATUS_VERIFIED,
        'source' => 'template',
    ]);
    Tenant::forgetCurrent();

    initTenant('dmp');
    Employee::create(['nama_employee' => 'Karyawan Cabang Lain']);
    Tenant::forgetCurrent();

    $response = $this->actingAs($hod)->get('/dmb/daily-work/team/export?date='.now()->toDateString());

    $response->assertOk();
    expect($response->headers->get('content-type'))->toContain('text/csv');

    $csv = $response->streamedContent();
    expect(str_starts_with($csv, "\xEF\xBB\xBF"))->toBeTrue();
    expect($csv)->toContain('Nama Karyawan');
    expect($csv)->toContain('Budi Daily');
    expect($csv)->not->toContain('Karyawan Cabang Lain');
});
