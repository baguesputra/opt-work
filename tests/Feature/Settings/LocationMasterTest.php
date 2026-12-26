<?php

use App\Models\Department;
use App\Models\Location;
use App\Models\Tenant;
use App\Models\WorkOrder;
use App\WorkOrderCategory;
use Database\Seeders\RoleAndPermissionSeeder;

beforeEach(function () {
    (new RoleAndPermissionSeeder)->run();
    $this->dmb = createTestTenant([
        'optigate_company_id' => 40,
        'code' => 'dmb',
        'name' => 'Duta Mall Banjarmasin',
    ]);
    $this->dmp = createTestTenant([
        'optigate_company_id' => 41,
        'code' => 'dmp',
        'name' => 'Duta Mall Palangkaraya',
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

afterEach(fn () => Tenant::forgetCurrent());

it('seeds mall default locations and supports CRUD with anti-cycle and in-use guards', function () {
    $this->actingAs($this->admin)
        ->post(route('locations.seed-defaults'), ['tenant_id' => $this->dmb->getKey()])
        ->assertRedirect();

    $dm1 = Location::withoutGlobalScope('tenant')
        ->where('tenant_id', $this->dmb->getKey())
        ->where('name', 'DM1')
        ->firstOrFail();

    expect(Location::withoutGlobalScope('tenant')->where('tenant_id', $this->dmb->getKey())->where('name', 'Parkir Timur')->exists())->toBeTrue()
        ->and(Location::withoutGlobalScope('tenant')->where('tenant_id', $this->dmb->getKey())->where('name', 'Rooftop DM1')->exists())->toBeTrue()
        ->and(Location::withoutGlobalScope('tenant')->where('tenant_id', $this->dmb->getKey())->where('name', 'Rooftop DM2')->exists())->toBeTrue();

    // Idempotent seed kedua tidak menduplikasi baris
    $countBefore = Location::withoutGlobalScope('tenant')->where('tenant_id', $this->dmb->getKey())->count();
    $this->actingAs($this->admin)
        ->post(route('locations.seed-defaults'), ['tenant_id' => $this->dmb->getKey()])
        ->assertRedirect();
    expect(Location::withoutGlobalScope('tenant')->where('tenant_id', $this->dmb->getKey())->count())->toBe($countBefore);

    // Anti-cycle: DM1 tidak boleh menjadi anak dari sub-lokasinya sendiri
    $p2 = Location::withoutGlobalScope('tenant')
        ->where('tenant_id', $this->dmb->getKey())
        ->where('parent_id', $dm1->getKey())
        ->where('name', 'P2')
        ->firstOrFail();

    $this->actingAs($this->admin)
        ->patch(route('locations.update', ['location' => $dm1->getKey()]), [
            'parent_id' => $p2->getKey(),
            'name' => 'DM1',
            'type' => 'building',
        ])
        ->assertSessionHasErrors('parent_id');

    // Hapus P2 saat belum dipakai berhasil
    $this->actingAs($this->admin)
        ->delete(route('locations.destroy', ['location' => $p2->getKey()]))
        ->assertRedirect();

    expect(Location::withoutGlobalScope('tenant')->whereKey($p2->getKey())->exists())->toBeFalse();
});

it('requires location_id when branch has master locations, snapshots full path, filters index, and falls back when branch has none', function () {
    $this->admin->givePermissionTo('work-order.create', 'work-order.read');

    Location::seedMallDefaultsForTenant($this->dmb);
    $p3 = Location::withoutGlobalScope('tenant')
        ->where('tenant_id', $this->dmb->getKey())
        ->where('name', 'P3')
        ->whereHas('parent', fn ($q) => $q->where('name', 'DM1'))
        ->firstOrFail();

    // Tanpa location_id & tanpa fallback text -> ditolak validasi
    $this->actingAs($this->admin)
        ->post(route('work-orders.store', ['tenant' => 'dmb']), [
            'title' => 'Perbaikan Lampu P3',
            'description' => 'Mati total',
            'category' => WorkOrderCategory::Normal->value,
            'target_tenant_id' => $this->dmb->getKey(),
            'target_department_id' => $this->eng->getKey(),
        ])
        ->assertSessionHasErrors('location_id');

    // Dengan location_id + location_detail -> tersimpan dual storage & snapshot
    $this->actingAs($this->admin)
        ->post(route('work-orders.store', ['tenant' => 'dmb']), [
            'title' => 'Perbaikan Lampu P3',
            'description' => 'Mati total',
            'category' => WorkOrderCategory::Normal->value,
            'target_tenant_id' => $this->dmb->getKey(),
            'target_department_id' => $this->eng->getKey(),
            'location_id' => $p3->getKey(),
            'location_detail' => 'Dekat Lift Timur',
        ])
        ->assertRedirect();

    $wo = WorkOrder::query()->where('title', 'Perbaikan Lampu P3')->sole();
    expect($wo->location_id)->toBe($p3->getKey())
        ->and($wo->location_detail)->toBe('Dekat Lift Timur')
        ->and($wo->location)->toBe('DM1 › P3 — Dekat Lift Timur');

    // Filter index by location_id
    $this->actingAs($this->admin)
        ->get(route('work-orders.index', ['tenant' => 'dmb', 'location_id' => $p3->getKey()]))
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->has('workOrders.data', 1)
            ->where('workOrders.data.0.id', $wo->getKey()));

    // Cabang DMP tanpa master lokasi -> fallback teks bebas diterima
    initTenant('dmp');
    $dmpEng = Department::create([
        'tenant_id' => $this->dmp->getKey(),
        'kode_department' => 'DMP-ENG',
        'nama_department' => 'Engineering',
    ]);
    $dmpAdmin = createUser(['tenant_id' => $this->dmp->getKey()]);
    $dmpAdmin->assignRole('admin_tenant');

    $this->actingAs($dmpAdmin)
        ->post(route('work-orders.store', ['tenant' => 'dmp']), [
            'title' => 'WO Cabang Tanpa Master Lokasi',
            'description' => 'Cek panel',
            'location' => 'Gudang Belakang Lt. 1',
            'category' => WorkOrderCategory::Normal->value,
            'target_tenant_id' => $this->dmp->getKey(),
            'target_department_id' => $dmpEng->getKey(),
        ])
        ->assertSessionHasNoErrors()
        ->assertRedirect();

    $dmpWo = WorkOrder::withoutGlobalScope('tenant')->where('title', 'WO Cabang Tanpa Master Lokasi')->sole();
    expect($dmpWo->location_id)->toBeNull()
        ->and($dmpWo->location)->toBe('Gudang Belakang Lt. 1');
});
