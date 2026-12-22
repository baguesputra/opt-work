<?php

use App\Models\Department;
use App\Models\Tenant;
use App\Models\WorkOrder;
use App\WorkOrderCategory;
use App\WorkOrderIncidentType;
use Database\Seeders\RoleAndPermissionSeeder;

beforeEach(function () {
    (new RoleAndPermissionSeeder)->run();

    createTestTenant([
        'optigate_company_id' => 1,
        'code' => 'dmb',
        'name' => 'Duta Mall Banjarmasin',
    ]);
});

afterEach(function () {
    Tenant::forgetCurrent();
});

it('defaults incident_type to operational when omitted on create', function () {
    $tenant = initTenant('dmb');
    $user = createUser(['tenant_id' => $tenant->id]);
    $user->assignRole('admin_tenant');
    $dept = Department::create([
        'kode_department' => 'ENG',
        'nama_department' => 'Engineering',
    ]);

    $this->actingAs($user)
        ->post("/{$tenant->code}/work-orders", [
            'title' => 'Pasang Stopkontak Baru',
            'description' => 'Pemasangan titik listrik ruang rapat.',
            'category' => WorkOrderCategory::Normal->value,
            'target_tenant_id' => $tenant->id,
            'target_department_id' => $dept->id,
        ])
        ->assertSessionHasNoErrors()
        ->assertRedirect();

    $wo = WorkOrder::firstOrFail();

    expect($wo->incident_type)->toBe(WorkOrderIncidentType::Operational)
        ->and($wo->loss_impact_type)->toBeNull()
        ->and($wo->estimated_loss_amount)->toBeNull()
        ->and($wo->loss_impact_notes)->toBeNull();
});

it('clears loss fields when incident_type is incident', function () {
    $tenant = initTenant('dmb');
    $user = createUser(['tenant_id' => $tenant->id]);
    $user->assignRole('admin_tenant');
    $dept = Department::create([
        'kode_department' => 'ENG',
        'nama_department' => 'Engineering',
    ]);

    $this->actingAs($user)
        ->post("/{$tenant->code}/work-orders", [
            'title' => 'Plafon Koridor Kendur',
            'description' => 'Terdeteksi sebelum jatuh, area sudah diamankan.',
            'category' => WorkOrderCategory::Accident->value,
            'incident_type' => WorkOrderIncidentType::Incident->value,
            'loss_impact_type' => 'asset_damage',
            'estimated_loss_amount' => 500000,
            'loss_impact_notes' => 'Seharusnya tidak tersimpan',
            'target_tenant_id' => $tenant->id,
            'target_department_id' => $dept->id,
        ])
        ->assertSessionHasNoErrors()
        ->assertRedirect();

    $wo = WorkOrder::firstOrFail();

    expect($wo->category)->toBe(WorkOrderCategory::Accident)
        ->and($wo->incident_type)->toBe(WorkOrderIncidentType::Incident)
        ->and($wo->loss_impact_type)->toBeNull()
        ->and($wo->estimated_loss_amount)->toBeNull()
        ->and($wo->loss_impact_notes)->toBeNull();
});

it('stores loss details for accident, filters in index, and clears loss fields when switched back to operational', function () {
    $tenant = initTenant('dmb');
    $user = createUser(['tenant_id' => $tenant->id]);
    $user->assignRole('admin_tenant');
    $dept = Department::create([
        'kode_department' => 'ENG',
        'nama_department' => 'Engineering',
    ]);

    $this->actingAs($user)
        ->post("/{$tenant->code}/work-orders", [
            'title' => 'Pipa Air Pecah di Koridor Tenant',
            'description' => 'Kebocoran mengenai barang display tenant.',
            'category' => WorkOrderCategory::Accident->value,
            'incident_type' => WorkOrderIncidentType::Accident->value,
            'loss_impact_type' => 'financial_tenant',
            'estimated_loss_amount' => 2500000,
            'loss_impact_notes' => '2 dus barang display basah',
            'target_tenant_id' => $tenant->id,
            'target_department_id' => $dept->id,
        ])
        ->assertSessionHasNoErrors()
        ->assertRedirect();

    $accidentWo = WorkOrder::where('title', 'Pipa Air Pecah di Koridor Tenant')->firstOrFail();

    expect($accidentWo->incident_type)->toBe(WorkOrderIncidentType::Accident)
        ->and($accidentWo->loss_impact_type)->toBe('financial_tenant')
        ->and($accidentWo->estimated_loss_amount)->toBe(2500000)
        ->and($accidentWo->loss_impact_notes)->toBe('2 dus barang display basah');

    // Create another operational WO for filter verification
    WorkOrder::factory()->create([
        'tenant_id' => $tenant->id,
        'target_tenant_id' => $tenant->id,
        'target_department_id' => $dept->id,
        'requester_user_id' => $user->id,
        'title' => 'WO Rutin Normal',
        'incident_type' => WorkOrderIncidentType::Operational,
    ]);

    $this->actingAs($user)
        ->get("/{$tenant->code}/work-orders?incident_type=accident")
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->has('workOrders.data', 1)
            ->where('workOrders.data.0.id', $accidentWo->id)
            ->where('workOrders.data.0.incident_type', 'accident')
            ->where('filters.incident_type', 'accident')
        );

    // Update back to operational → loss details cleared cleanly
    $this->actingAs($user)
        ->patch("/{$tenant->code}/work-orders/{$accidentWo->id}", [
            'title' => $accidentWo->title,
            'description' => $accidentWo->description,
            'category' => WorkOrderCategory::Normal->value,
            'incident_type' => WorkOrderIncidentType::Operational->value,
            'loss_impact_type' => 'financial_tenant',
            'estimated_loss_amount' => 2500000,
            'loss_impact_notes' => 'Should clear',
            'target_tenant_id' => $tenant->id,
            'target_department_id' => $dept->id,
        ])
        ->assertSessionHasNoErrors()
        ->assertRedirect();

    $accidentWo->refresh();
    expect($accidentWo->incident_type)->toBe(WorkOrderIncidentType::Operational)
        ->and($accidentWo->loss_impact_type)->toBeNull()
        ->and($accidentWo->estimated_loss_amount)->toBeNull()
        ->and($accidentWo->loss_impact_notes)->toBeNull();
});
