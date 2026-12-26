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

it('supports batch sub-location creation with auto sort_order and preserves tree order in payloads', function () {
    $root = Location::withoutGlobalScope('tenant')->create([
        'tenant_id' => $this->dmb->getKey(),
        'parent_id' => null,
        'name' => 'Tower A',
        'type' => 'building',
        'sort_order' => 10,
        'is_active' => true,
    ]);

    $this->actingAs($this->admin)
        ->post(route('locations.store'), [
            'tenant_id' => $this->dmb->getKey(),
            'parent_id' => $root->getKey(),
            'batch_mode' => true,
            'batch_names' => "Lantai 2, Lantai 10\nLantai 1",
            'type' => 'floor',
        ])
        ->assertSessionHasNoErrors()
        ->assertRedirect();

    $children = Location::withoutGlobalScope('tenant')
        ->where('parent_id', $root->getKey())
        ->orderBy('sort_order')
        ->get(['name', 'sort_order']);

    expect($children->pluck('name')->all())->toBe(['Lantai 2', 'Lantai 10', 'Lantai 1'])
        ->and($children->pluck('sort_order')->all())->toBe([10, 20, 30]);

    $tree = Location::treeOrderedForTenant($this->dmb->getKey(), onlyActive: true);
    $childNames = collect($tree)->where('parent_id', $root->getKey())->pluck('name')->values()->all();
    expect($childNames)->toBe(['Lantai 2', 'Lantai 10', 'Lantai 1']);
});

it('enforces strict location_id on new WO, supports cross-branch origin/target, allows legacy/inactive edit, and filters hierarchically', function () {
    $this->admin->givePermissionTo('work-order.create', 'work-order.read', 'work-order.update');

    $third = createTestTenant([
        'optigate_company_id' => 42,
        'code' => 'dmc',
        'name' => 'Duta Mall Cabang Lain',
    ]);

    Location::seedMallDefaultsForTenant($this->dmb);
    $dm1 = Location::withoutGlobalScope('tenant')
        ->where('tenant_id', $this->dmb->getKey())
        ->where('name', 'DM1')
        ->firstOrFail();
    $p3 = Location::withoutGlobalScope('tenant')
        ->where('tenant_id', $this->dmb->getKey())
        ->where('parent_id', $dm1->getKey())
        ->where('name', 'P3')
        ->firstOrFail();

    initTenant('dmc');
    $dmcLoc = Location::withoutGlobalScope('tenant')->create([
        'tenant_id' => $third->getKey(),
        'name' => 'Gedung Cabang 3',
        'type' => 'building',
        'is_active' => true,
    ]);

    initTenant('dmp');
    $dmpEng = Department::create([
        'tenant_id' => $this->dmp->getKey(),
        'kode_department' => 'DMP-ENG',
        'nama_department' => 'Engineering',
    ]);
    $dmpTargetLoc = Location::withoutGlobalScope('tenant')->create([
        'tenant_id' => $this->dmp->getKey(),
        'name' => 'Area Tujuan DMP',
        'type' => 'building',
        'is_active' => true,
    ]);

    initTenant('dmb');

    // 1. WO baru pada cabang bermaster lokasi DITOLAK walau teks bebas `location` diisi
    $this->actingAs($this->admin)
        ->post(route('work-orders.store', ['tenant' => 'dmb']), [
            'title' => 'WO Strict Test',
            'description' => 'Coba bypass teks bebas',
            'location' => 'Parkiran liar',
            'category' => WorkOrderCategory::Normal->value,
            'target_tenant_id' => $this->dmb->getKey(),
            'target_department_id' => $this->eng->getKey(),
        ])
        ->assertSessionHasErrors('location_id');

    // 2. Lintas cabang (origin DMB -> target DMP): lokasi dari cabang ASAL DMB diizinkan
    $this->actingAs($this->admin)
        ->post(route('work-orders.store', ['tenant' => 'dmb']), [
            'title' => 'WO Lintas Cabang Asal DMB',
            'description' => 'Kejadian di DMB dikerjakan tim DMP',
            'category' => WorkOrderCategory::Normal->value,
            'target_tenant_id' => $this->dmp->getKey(),
            'target_department_id' => $dmpEng->getKey(),
            'location_id' => $p3->getKey(),
            'location_detail' => 'Koridor Timur',
        ])
        ->assertSessionHasNoErrors()
        ->assertRedirect();

    $crossWo = WorkOrder::withoutGlobalScope('tenant')->where('title', 'WO Lintas Cabang Asal DMB')->sole();
    expect($crossWo->location_id)->toBe($p3->getKey())
        ->and($crossWo->location)->toBe('DM1 › P3 — Koridor Timur');

    // 3. Lokasi dari cabang ke-3 (DMC) yang tidak terkait DITOLAK
    $this->actingAs($this->admin)
        ->post(route('work-orders.store', ['tenant' => 'dmb']), [
            'title' => 'WO Cabang Ketiga Ilegal',
            'description' => 'Salah lokasi',
            'category' => WorkOrderCategory::Normal->value,
            'target_tenant_id' => $this->dmp->getKey(),
            'target_department_id' => $dmpEng->getKey(),
            'location_id' => $dmcLoc->getKey(),
        ])
        ->assertSessionHasErrors('location_id');

    // 4. Filter hierarkis: pilih induk DM1 mengembalikan WO di sub-lokasi DM1 › P3
    $this->actingAs($this->admin)
        ->get(route('work-orders.index', ['tenant' => 'dmb', 'location_id' => $dm1->getKey()]))
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->has('workOrders.data', 1)
            ->where('workOrders.data.0.id', $crossWo->getKey())
            ->where('workOrders.data.0.location', 'DM1 › P3 — Koridor Timur'));

    // Export CSV juga memakai filter hierarkis yang sama
    $csvResponse = $this->actingAs($this->admin)
        ->get(route('work-orders.export', ['tenant' => 'dmb', 'location_id' => $dm1->getKey()]))
        ->assertOk();
    expect($csvResponse->streamedContent())->toContain('WO Lintas Cabang Asal DMB');

    // 5. Edit WO lama bertulisan bebas (location_id null) tetap lolos
    $legacyWo = WorkOrder::create([
        'nomor_wo' => 'WO-LEGACY-1',
        'requester_user_id' => $this->admin->getKey(),
        'target_tenant_id' => $this->dmb->getKey(),
        'target_department_id' => $this->eng->getKey(),
        'category' => WorkOrderCategory::Normal,
        'title' => 'WO Lama Teks Bebas',
        'description' => 'Sebelum master lokasi',
        'location' => 'Gudang Lama Lt. 1',
        'location_id' => null,
        'released_at' => now(),
    ]);

    $this->actingAs($this->admin)
        ->put(route('work-orders.update', ['tenant' => 'dmb', 'workOrder' => $legacyWo->getKey()]), [
            'title' => 'WO Lama Teks Bebas Revisi',
            'description' => 'Sebelum master lokasi',
            'location' => 'Gudang Lama Lt. 1',
            'category' => WorkOrderCategory::Normal->value,
            'target_tenant_id' => $this->dmb->getKey(),
            'target_department_id' => $this->eng->getKey(),
        ])
        ->assertSessionHasNoErrors()
        ->assertRedirect();

    // 6. Edit WO dengan lokasi yang sudah dinonaktifkan tetap lolos bila tidak diubah
    $p3->forceFill(['is_active' => false])->save();
    $this->actingAs($this->admin)
        ->put(route('work-orders.update', ['tenant' => 'dmb', 'workOrder' => $crossWo->getKey()]), [
            'title' => 'WO Lintas Cabang Asal DMB Update',
            'description' => 'Kejadian di DMB dikerjakan tim DMP',
            'category' => WorkOrderCategory::Normal->value,
            'target_tenant_id' => $this->dmp->getKey(),
            'target_department_id' => $dmpEng->getKey(),
            'location_id' => $p3->getKey(),
            'location_detail' => 'Koridor Timur Update',
        ])
        ->assertSessionHasNoErrors()
        ->assertRedirect();

    expect($crossWo->fresh()->location)->toBe('DM1 › P3 — Koridor Timur Update')
        ->and($dmpTargetLoc->is_active)->toBeTrue();
});
