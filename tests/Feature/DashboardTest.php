<?php

use App\Models\Department;
use App\Models\Tenant;
use App\Models\User;
use App\Models\WorkOrder;
use App\WorkOrderStatus;
use Inertia\Testing\AssertableInertia as Assert;

test('guests are redirected to the sso portal', function () {
    config()->set('auth.mode', 'sso');
    config()->set('auth.sso.enabled', true);
    config()->set('services.saml2.metadata', 'https://gate.example.test/saml/metadata');

    $response = $this->get(route('dashboard', ['tenant' => 'hq']));
    $response->assertRedirect(route('sso.redirect'));
});

test('authenticated users can visit the dashboard', function () {
    $tenant = Tenant::factory()->create([
        'code' => 'hq',
        'optigate_company_id' => 1,
        'name' => 'Headquarters',
    ]);
    $user = User::factory()->create(['tenant_id' => $tenant->id]);
    $this->actingAs($user);

    $response = $this->get(route('dashboard', ['tenant' => 'hq']));
    $response->assertOk();
});

test('shares only the branches a user may operate', function () {
    $hq = Tenant::factory()->create([
        'code' => 'hq',
        'optigate_company_id' => 1,
        'name' => 'Headquarters',
    ]);
    $plant1 = Tenant::factory()->create([
        'code' => 'plant-1',
        'optigate_company_id' => 2,
        'name' => 'Plant 1',
    ]);

    $branchUser = User::factory()->create(['tenant_id' => $hq->id]);
    $platformUser = User::factory()->create(['is_super_admin' => true]);

    $this->actingAs($branchUser)
        ->get(route('dashboard', ['tenant' => 'hq']))
        ->assertOk()
        ->assertInertia(
            fn ($page) => $page
                ->where('tenants', [['id' => $hq->id, 'name' => 'Headquarters', 'code' => 'hq', 'is_active' => true]])
                ->missing('auth.role')
                ->etc(),
        );

    $this->actingAs($platformUser)
        ->get(route('dashboard', ['tenant' => 'hq']))
        ->assertOk()
        ->assertInertia(
            fn ($page) => $page
                ->has('tenants', 2)
                ->etc(),
        );
});

test('dashboard provides calendar, executive summary, and 7-day default operational trend props', function () {
    $tenant = Tenant::factory()->create([
        'code' => 'dmb',
        'optigate_company_id' => 10,
        'name' => 'Duta Mall Banjarmasin',
    ]);
    $tenant->makeCurrent();

    $user = User::factory()->create([
        'tenant_id' => $tenant->id,
        'is_super_admin' => true,
    ]);
    $department = Department::factory()->create(['nama_department' => 'Engineering']);

    $monthKey = now('Asia/Makassar')->format('Y-m');
    $scheduledDate = now('Asia/Makassar')->startOfMonth()->addDays(2)->toDateString();

    $pendingWo = WorkOrder::factory()->create([
        'requester_user_id' => $user->id,
        'target_department_id' => $department->id,
        'status' => WorkOrderStatus::WaitingHod,
        'scheduled_date' => $scheduledDate,
        'deadline_date' => $scheduledDate,
    ]);

    $closedWo = WorkOrder::factory()->create([
        'requester_user_id' => $user->id,
        'target_department_id' => $department->id,
        'status' => WorkOrderStatus::Closed,
    ]);

    $this->actingAs($user)
        ->get(route('dashboard', ['tenant' => 'dmb']))
        ->assertOk()
        ->assertInertia(
            fn (Assert $page) => $page
                ->component('dashboard')
                ->where('calendar.month', $monthKey)
                ->where('calendar.counts.all', 2)
                ->where('calendar.counts.pending', 1)
                ->where('calendar.counts.completed', 1)
                ->has('calendar.events', 2)
                ->has('departmentSummary', 1)
                ->where('composition.total', 2)
                ->has('composition.byStatus', 5)
                ->has('composition.byCategory', 3)
                ->has('actionAlerts.escalatedOrOverdue')
                ->where('operationalTrend.days', 7)
                ->has('operationalTrend.series', 7)
                ->where('operationalTrend.summary.totalOpened', 2),
        );

    expect($pendingWo->id)->not->toBe($closedWo->id);
});

test('dashboard operational trend supports 14 and 30 day switches', function () {
    $tenant = Tenant::factory()->create([
        'code' => 'hq',
        'optigate_company_id' => 11,
        'name' => 'Headquarters',
    ]);
    $user = User::factory()->create(['tenant_id' => $tenant->id]);

    $this->actingAs($user)
        ->get(route('dashboard', ['tenant' => 'hq', 'trend_days' => 14]))
        ->assertOk()
        ->assertInertia(
            fn (Assert $page) => $page
                ->where('operationalTrend.days', 14)
                ->has('operationalTrend.series', 14),
        );

    $this->actingAs($user)
        ->get(route('dashboard', ['tenant' => 'hq', 'trend_days' => 30]))
        ->assertOk()
        ->assertInertia(
            fn (Assert $page) => $page
                ->where('operationalTrend.days', 30)
                ->has('operationalTrend.series', 30),
        );
});
