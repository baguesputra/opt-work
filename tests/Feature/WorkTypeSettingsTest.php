<?php

use App\Models\Department;
use App\Models\WorkOrder;
use App\Models\WorkType;
use Database\Seeders\RoleAndPermissionSeeder;
use Database\Seeders\WorkTypeSeeder;

beforeEach(function () {
    (new RoleAndPermissionSeeder)->run();
    (new WorkTypeSeeder)->run();
    createTestTenant([
        'optigate_company_id' => 1,
        'code' => 'hq',
        'name' => 'Head Office',
    ]);
    initTenant('hq');
});

it('seeds all seven default work types including Lain-lain as other', function () {
    expect(WorkType::count())->toBe(7);

    $names = WorkType::ordered()->pluck('name')->all();
    expect($names)->toBe([
        'Sipil',
        'Electrical',
        'Mechanical',
        'Plumbing',
        'Transportasi',
        'IT / Jaringan',
        'Lain-lain',
    ]);

    $other = WorkType::where('code', 'lain_lain')->firstOrFail();
    expect($other->is_other)->toBeTrue();
});

it('allows admin_tenant and super_admin to manage work types', function () {
    $hq = initTenant('hq');
    $admin = createUser(['tenant_id' => $hq->getKey()]);
    $admin->assignRole('admin_tenant');

    $this->actingAs($admin)
        ->get('/settings/work-types')
        ->assertOk()
        ->assertInertia(fn ($page) => $page->component('settings/work-types/index')->has('workTypes', 7));

    $this->actingAs($admin)
        ->post('/settings/work-types', [
            'name' => 'Landscape & Taman',
            'description' => 'Perawatan area hijau',
            'sort_order' => 65,
            'is_other' => false,
            'is_active' => true,
        ])
        ->assertRedirect('/settings/work-types');

    $created = WorkType::where('name', 'Landscape & Taman')->firstOrFail();
    expect($created->code)->toBe('landscape_taman');

    $this->actingAs($admin)
        ->patch("/settings/work-types/{$created->getKey()}", [
            'name' => 'Landscape Mall',
            'is_active' => false,
        ])
        ->assertRedirect('/settings/work-types');

    expect($created->refresh()->name)->toBe('Landscape Mall')
        ->and($created->is_active)->toBeFalse();

    $this->actingAs($admin)
        ->delete("/settings/work-types/{$created->getKey()}")
        ->assertRedirect('/settings/work-types');

    expect(WorkType::find($created->getKey()))->toBeNull();
});

it('forbids karyawan from accessing work-type settings endpoints', function () {
    $hq = initTenant('hq');
    $staff = createUser(['tenant_id' => $hq->getKey()]);
    $staff->assignRole('karyawan');

    $sipil = WorkType::where('code', 'sipil')->firstOrFail();

    $this->actingAs($staff)->get('/settings/work-types')->assertForbidden();
    $this->actingAs($staff)->post('/settings/work-types', ['name' => 'X'])->assertForbidden();
    $this->actingAs($staff)->patch("/settings/work-types/{$sipil->getKey()}", ['name' => 'Y'])->assertForbidden();
    $this->actingAs($staff)->delete("/settings/work-types/{$sipil->getKey()}")->assertForbidden();
});

it('blocks deleting a work type used by a work order and hides deactivated types from WO create', function () {
    $hq = initTenant('hq');
    $admin = createUser(['tenant_id' => $hq->getKey()]);
    $admin->assignRole('admin_tenant');

    $dept = Department::create([
        'kode_department' => 'ENG',
        'nama_department' => 'Engineering',
    ]);

    $workType = WorkType::where('code', 'sipil')->firstOrFail();

    $wo = WorkOrder::factory()->create([
        'requester_user_id' => $admin->getKey(),
        'target_department_id' => $dept->getKey(),
        'work_type_id' => $workType->getKey(),
    ]);

    $this->actingAs($admin)
        ->delete("/settings/work-types/{$workType->getKey()}")
        ->assertSessionHas('error');

    expect(WorkType::find($workType->getKey()))->not->toBeNull();

    // Nonaktifkan -> tetap ada di arsip WO, namun tidak muncul pada form create.
    $this->actingAs($admin)
        ->patch("/settings/work-types/{$workType->getKey()}", [
            'name' => $workType->name,
            'is_active' => false,
        ])
        ->assertRedirect('/settings/work-types');

    $this->actingAs($admin)
        ->get('/hq/work-orders/create')
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->where('workTypes', fn ($rows) => collect($rows)->pluck('id')->doesntContain($workType->getKey())));

    expect($wo->fresh()->resolvedWorkTypeLabel())->toBe('Sipil');
});
