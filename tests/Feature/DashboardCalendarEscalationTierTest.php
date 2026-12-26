<?php

use App\Models\Department;
use App\Models\Tenant;
use App\Models\WoEscalationRule;
use App\Models\WorkOrder;
use App\WorkOrderCategory;
use App\WorkOrderStatus;
use Database\Seeders\RoleAndPermissionSeeder;
use Illuminate\Support\Carbon;

beforeEach(function () {
    (new RoleAndPermissionSeeder)->run();
    $this->dmb = createTestTenant([
        'optigate_company_id' => 50,
        'code' => 'dmb',
        'name' => 'Duta Mall Banjarmasin',
    ]);
    initTenant('dmb');

    $this->eng = Department::create([
        'tenant_id' => $this->dmb->getKey(),
        'kode_department' => 'DMB-ENG',
        'nama_department' => 'Engineering',
    ]);
    $this->admin = createUser(['tenant_id' => $this->dmb->getKey()]);
    $this->admin->assignRole('admin_tenant');
});

afterEach(function () {
    Carbon::setTestNow();
    Tenant::forgetCurrent();
});

it('classifies calendar events into 5 dynamic escalation visual tiers and sorts worst-tier first', function () {
    Carbon::setTestNow(Carbon::parse('2026-12-20 09:00:00', 'Asia/Makassar'));

    WoEscalationRule::create([
        'tenant_id' => $this->dmb->getKey(),
        'days_overdue' => 7,
        'label' => 'Manager Cabang',
        'sort_order' => 1,
        'is_active' => true,
    ]);
    WoEscalationRule::create([
        'tenant_id' => $this->dmb->getKey(),
        'days_overdue' => 10,
        'label' => 'Direktur',
        'sort_order' => 2,
        'is_active' => true,
    ]);
    WoEscalationRule::create([
        'tenant_id' => $this->dmb->getKey(),
        'days_overdue' => 12,
        'label' => 'Direktur',
        'sort_order' => 3,
        'is_active' => true,
    ]);

    $makeWo = fn (string $no, WorkOrderStatus $status, string $deadline, ?string $scheduled = '2026-12-15') => WorkOrder::create([
        'nomor_wo' => $no,
        'requester_user_id' => $this->admin->getKey(),
        'target_tenant_id' => $this->dmb->getKey(),
        'target_department_id' => $this->eng->getKey(),
        'category' => WorkOrderCategory::Normal,
        'title' => "WO {$no}",
        'description' => 'Test tier kalender',
        'status' => $status,
        'scheduled_date' => $scheduled,
        'deadline_date' => $deadline,
        'released_at' => now(),
    ]);

    $makeWo('WO-DONE', WorkOrderStatus::Closed, '2026-12-15', '2026-12-15');
    $makeWo('WO-OPEN', WorkOrderStatus::InProgress, '2026-12-22', '2026-12-15');
    $makeWo('WO-HOLD', WorkOrderStatus::OnHold, '2026-12-01', '2026-12-15');
    $makeWo('WO-ESC-1', WorkOrderStatus::InProgress, '2026-12-12', '2026-12-15'); // H+8 -> tier 1 (kuning)
    $makeWo('WO-ESC-2', WorkOrderStatus::InProgress, '2026-12-10', '2026-12-15'); // H+10 -> tier 2 (merah)
    $makeWo('WO-ESC-F', WorkOrderStatus::InProgress, '2026-12-07', '2026-12-15'); // H+13 -> final (merah pekat)

    $response = $this->actingAs($this->admin)
        ->get(route('dashboard', ['tenant' => 'dmb', 'month' => '2026-12']))
        ->assertOk();

    $events = collect($response->original->getData()['page']['props']['calendar']['events'] ?? []);
    $byNo = $events->keyBy('nomor_wo');

    expect($byNo['WO-DONE']['visual_tier'])->toBe('completed')
        ->and($byNo['WO-OPEN']['visual_tier'])->toBe('open')
        ->and($byNo['WO-HOLD']['visual_tier'])->toBe('open')
        ->and($byNo['WO-HOLD']['is_on_hold'])->toBeTrue()
        ->and($byNo['WO-ESC-1']['visual_tier'])->toBe('escalation_1')
        ->and($byNo['WO-ESC-2']['visual_tier'])->toBe('escalation_2')
        ->and($byNo['WO-ESC-F']['visual_tier'])->toBe('escalation_final');

    // Urutan event pada hari yang sama: final -> tier 2 -> tier 1 -> open -> completed
    $sameDayOrder = $events->pluck('nomor_wo')->values()->all();
    expect($sameDayOrder[0])->toBe('WO-ESC-F')
        ->and($sameDayOrder[1])->toBe('WO-ESC-2')
        ->and($sameDayOrder[2])->toBe('WO-ESC-1')
        ->and(end($sameDayOrder))->toBe('WO-DONE');
});
