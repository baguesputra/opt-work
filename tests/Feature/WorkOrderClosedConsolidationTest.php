<?php

use App\Models\Department;
use App\Models\Employee;
use App\Models\Tenant;
use App\Models\WorkData;
use App\Models\WorkOrder;
use App\Notifications\WorkOrderConsolidated;
use App\WorkOrderCategory;
use App\WorkOrderStatus;
use Database\Seeders\RoleAndPermissionSeeder;
use Illuminate\Support\Facades\Notification;

beforeEach(function () {
    (new RoleAndPermissionSeeder)->run();
    $this->dmb = createTestTenant([
        'optigate_company_id' => 30,
        'code' => 'dmb',
        'name' => 'Duta Mall Banjarmasin',
    ]);
    initTenant('dmb');

    $this->eng = Department::create([
        'tenant_id' => $this->dmb->getKey(),
        'kode_department' => 'DMB-ENG',
        'nama_department' => 'Engineering',
    ]);
});

afterEach(fn () => Tenant::forgetCurrent());

it('consolidates duplicate WO into a Closed parent without mutating parent and sends completion notification', function () {
    Notification::fake();

    $hodEmp = Employee::factory()->create([
        'tenant_id' => $this->dmb->getKey(),
        'department_id' => $this->eng->getKey(),
    ]);
    $hod = createUser([
        'tenant_id' => $this->dmb->getKey(),
        'employee_id' => $hodEmp->getKey(),
    ]);
    $hod->assignRole('hod');
    $this->eng->forceFill(['hod_employee_id' => $hodEmp->getKey()])->save();

    $requester = createUser(['tenant_id' => $this->dmb->getKey()]);
    $requester->assignRole('karyawan');

    $closedParent = WorkOrder::create([
        'nomor_wo' => 'WO-CLOSED-PARENT',
        'requester_user_id' => $hod->getKey(),
        'target_tenant_id' => $this->dmb->getKey(),
        'target_department_id' => $this->eng->getKey(),
        'category' => WorkOrderCategory::Normal,
        'title' => 'Perbaikan Lampu Koridor Timur',
        'description' => 'Lampu mati',
        'status' => WorkOrderStatus::Closed,
        'result_notes' => 'Sudah diganti LED 18W baru.',
        'released_at' => now()->subDays(2),
    ]);

    WorkData::create([
        'tenant_id' => $this->dmb->getKey(),
        'work_order_id' => $closedParent->getKey(),
        'no_kerja' => 'KD-001',
        'tgl_selesai_aktual' => now()->subDay()->toDateString(),
        'hasil_kesimpulan' => 'Normal kembali.',
    ]);

    $activeParent = WorkOrder::create([
        'nomor_wo' => 'WO-ACTIVE-PARENT',
        'requester_user_id' => $hod->getKey(),
        'target_tenant_id' => $this->dmb->getKey(),
        'target_department_id' => $this->eng->getKey(),
        'category' => WorkOrderCategory::Normal,
        'title' => 'Perbaikan Lampu Koridor Barat',
        'description' => 'Kedip',
        'status' => WorkOrderStatus::InProgress,
        'released_at' => now(),
    ]);

    // Duplikat sudah di tahap HodApproved namun belum ada pelaksana -> tetap boleh dikonsolidasikan
    $duplicate = WorkOrder::create([
        'nomor_wo' => 'WO-DUP-1',
        'requester_user_id' => $requester->getKey(),
        'target_tenant_id' => $this->dmb->getKey(),
        'target_department_id' => $this->eng->getKey(),
        'category' => WorkOrderCategory::Normal,
        'title' => 'Lampu Koridor Timur Mati Lagi',
        'description' => 'Laporan duplikat',
        'status' => WorkOrderStatus::HodApproved,
        'assigned_employees' => [],
        'released_at' => now(),
    ]);

    // mergeCandidates menampilkan WO aktif lebih dulu sebelum WO Closed
    $res = $this->actingAs($hod)
        ->getJson(route('work-orders.merge-candidates', [
            'tenant' => 'dmb',
            'workOrder' => $duplicate->getKey(),
            'q' => 'Lampu',
        ]))
        ->assertOk();

    $data = $res->json('data');
    expect($data)->toHaveCount(2)
        ->and($data[0]['nomor_wo'])->toBe('WO-ACTIVE-PARENT')
        ->and($data[1]['nomor_wo'])->toBe('WO-CLOSED-PARENT')
        ->and($data[1]['is_closed'])->toBeTrue();

    // Gabungkan ke WO yang sudah Closed
    $this->actingAs($hod)->post(route('work-orders.consolidate', [
        'tenant' => 'dmb',
        'workOrder' => $duplicate->getKey(),
    ]), [
        'target_work_order_id' => $closedParent->getKey(),
        'notes' => 'Sudah ditangani kemarin.',
    ])->assertRedirect();

    $duplicate->refresh();
    $closedParent->refresh();

    expect($duplicate->status)->toBe(WorkOrderStatus::Merged)
        ->and($duplicate->merged_into_work_order_id)->toBe($closedParent->getKey())
        ->and($closedParent->status)->toBe(WorkOrderStatus::Closed)
        ->and($closedParent->result_notes)->toBe('Sudah diganti LED 18W baru.');

    Notification::assertSentTo($requester, WorkOrderConsolidated::class, function (WorkOrderConsolidated $notif) use ($requester) {
        $payload = $notif->toArray($requester);

        return ($payload['parent_is_closed'] ?? false) === true
            && str_contains((string) ($payload['message'] ?? ''), 'telah selesai');
    });
});
