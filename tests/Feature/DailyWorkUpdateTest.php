<?php

use App\Models\DailyWork;
use App\Models\Employee;
use App\Models\Tenant;
use Carbon\CarbonImmutable;
use Database\Seeders\RoleAndPermissionSeeder;

/**
 * FR-5.4: karyawan mengubah status dan lokasi item Daily Work miliknya
 * untuk hari ini (atau kemarin < 09:00 WITA); transisi done mengisi
 * done_at & submitted_at; tanggal masa depan/lama terkunci oleh date-lock.
 */
beforeEach(function () {
    (new RoleAndPermissionSeeder)->run();
    createTestTenant([
        'optigate_company_id' => 1,
        'code' => 'hq',
        'name' => 'Head Office',
    ]);
    initTenant('hq');
});

afterEach(function () {
    Tenant::forgetCurrent();
});

/**
 * @param  array<string, mixed>  $overrides
 * @return array{0: DailyWork, 1: \App\Models\User, 2: Employee}
 */
function makeOwnedDailyWork(array $overrides = []): array
{
    $tenantId = Tenant::where('code', 'hq')->first()->getKey();
    $employee = Employee::factory()->create(['tenant_id' => $tenantId]);
    $user = createUser(['tenant_id' => $tenantId, 'employee_id' => $employee->getKey()]);
    $user->givePermissionTo('daily-work.read');
    $user->givePermissionTo('daily-work.update');

    $dailyWork = DailyWork::factory()->create(array_merge([
        'employee_id' => $employee->getKey(),
        'work_date' => CarbonImmutable::today(config('app.timezone', 'Asia/Makassar'))->toDateString(),
    ], $overrides));

    return [$dailyWork, $user, $employee];
}

it('lets the owner update status and location of today item', function () {
    [$dailyWork, $user] = makeOwnedDailyWork();

    $this->actingAs($user)
        ->from('/hq/daily-work')
        ->patch("/hq/daily-work/{$dailyWork->getKey()}", [
            'status' => 'in_progress',
            'location' => 'Ruang Server Lt. 3',
        ])
        ->assertRedirect('/hq/daily-work');

    $dailyWork->refresh();
    expect($dailyWork->status)->toBe('in_progress')
        ->and($dailyWork->location)->toBe('Ruang Server Lt. 3');
});

it('redirects back with date query when updating yesterday item before 09:00 WITA', function () {
    $tz = config('app.timezone', 'Asia/Makassar');
    $now = CarbonImmutable::parse('2026-12-05 08:30:00', $tz);
    $this->travelTo($now);

    $yesterday = $now->subDay()->toDateString();
    [$dailyWork, $user] = makeOwnedDailyWork(['work_date' => $yesterday]);

    $this->actingAs($user)
        ->from('/hq/daily-work?date='.$yesterday)
        ->patch("/hq/daily-work/{$dailyWork->getKey()}", [
            'status' => 'in_progress',
            'location' => 'Basement 1',
        ])
        ->assertRedirect('/hq/daily-work?date='.$yesterday);
});

it('moves item to submitted when done with require_verification=true and verified when false', function () {
    [$needsVerify, $user] = makeOwnedDailyWork(['require_verification' => true]);

    $this->actingAs($user)->patch("/hq/daily-work/{$needsVerify->getKey()}", [
        'status' => 'done',
    ])->assertRedirect();

    $needsVerify->refresh();
    expect($needsVerify->status)->toBe(DailyWork::STATUS_SUBMITTED)
        ->and($needsVerify->done_at)->not->toBeNull()
        ->and($needsVerify->submitted_at)->not->toBeNull()
        ->and($needsVerify->verified_at)->toBeNull();

    $autoApprove = DailyWork::factory()->create([
        'employee_id' => $user->employee_id,
        'work_date' => CarbonImmutable::today(config('app.timezone', 'Asia/Makassar'))->toDateString(),
        'require_verification' => false,
    ]);

    $this->actingAs($user)->patch("/hq/daily-work/{$autoApprove->getKey()}", [
        'status' => 'done',
    ])->assertRedirect();

    $autoApprove->refresh();
    expect($autoApprove->status)->toBe(DailyWork::STATUS_VERIFIED)
        ->and($autoApprove->verified_at)->not->toBeNull();
});

it('rejects updating future or stale past items via date lock', function () {
    [$futureItem, $user] = makeOwnedDailyWork(['work_date' => '2100-01-01']);

    $this->actingAs($user)
        ->patch("/hq/daily-work/{$futureItem->getKey()}", ['status' => 'done'])
        ->assertSessionHasErrors('work_date');

    $oldItem = DailyWork::factory()->create([
        'employee_id' => $user->employee_id,
        'work_date' => CarbonImmutable::today(config('app.timezone', 'Asia/Makassar'))->subDays(5)->toDateString(),
    ]);

    $this->actingAs($user)
        ->patch("/hq/daily-work/{$oldItem->getKey()}", ['status' => 'done'])
        ->assertSessionHasErrors('work_date');
});

it('rejects updating an item owned by another employee with 403', function () {
    [$dailyWork] = makeOwnedDailyWork();

    $tenantId = Tenant::where('code', 'hq')->first()->getKey();
    $otherEmployee = Employee::factory()->create(['tenant_id' => $tenantId]);
    $otherUser = createUser(['tenant_id' => $tenantId, 'employee_id' => $otherEmployee->getKey()]);
    $otherUser->givePermissionTo('daily-work.update');

    $this->actingAs($otherUser)
        ->patch("/hq/daily-work/{$dailyWork->getKey()}", ['status' => 'done'])
        ->assertForbidden();
});

it('rejects a user without daily-work update permission with 403', function () {
    $tenantId = Tenant::where('code', 'hq')->first()->getKey();
    $employee = Employee::factory()->create(['tenant_id' => $tenantId]);
    $user = createUser(['tenant_id' => $tenantId, 'employee_id' => $employee->getKey()]);

    $dailyWork = DailyWork::factory()->create([
        'employee_id' => $employee->getKey(),
        'work_date' => CarbonImmutable::today()->toDateString(),
    ]);

    $this->actingAs($user)
        ->patch("/hq/daily-work/{$dailyWork->getKey()}", ['status' => 'done'])
        ->assertForbidden();
});
