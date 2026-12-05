<?php

use App\Models\DailyWork;
use App\Models\DailyWorkTemplate;
use App\Models\Department;
use App\Models\Division;
use App\Models\Employee;
use App\Models\Tenant;
use App\Models\User;
use App\Notifications\DailyWorkRejected;
use Carbon\CarbonImmutable;
use Database\Seeders\RoleAndPermissionSeeder;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;

beforeEach(function () {
    (new RoleAndPermissionSeeder)->run();
    createTestTenant([
        'optigate_company_id' => 1,
        'code' => 'dmb',
        'name' => 'Duta Mall Banjarmasin',
    ]);
    initTenant('dmb');
});

afterEach(function () {
    Tenant::forgetCurrent();
});

/**
 * @return array{
 *     tenant: Tenant,
 *     dept: Department,
 *     divIt: Division,
 *     divCctv: Division,
 *     hod: User,
 *     tl: User,
 *     gm: User,
 *     staffIt: Employee,
 *     staffItUser: User,
 *     staffCctv: Employee,
 *     outsider: Employee
 * }
 */
function seedMallHierarchy(): array
{
    $tenant = Tenant::where('code', 'dmb')->firstOrFail();
    $tenantId = $tenant->getKey();

    $dept = Department::factory()->create([
        'tenant_id' => $tenantId,
        'nama_department' => 'IT-CCTV',
    ]);
    $otherDept = Department::factory()->create([
        'tenant_id' => $tenantId,
        'nama_department' => 'Engineering',
    ]);

    $divIt = Division::factory()->create([
        'tenant_id' => $tenantId,
        'nama_division' => 'IT',
    ]);
    $divCctv = Division::factory()->create([
        'tenant_id' => $tenantId,
        'nama_division' => 'CCTV',
    ]);

    $hodEmp = Employee::factory()->create([
        'tenant_id' => $tenantId,
        'department_id' => $dept->getKey(),
    ]);
    $hod = createUser(['tenant_id' => $tenantId, 'employee_id' => $hodEmp->getKey()]);
    $hod->assignRole('hod');
    $dept->update(['hod_user_id' => $hod->getKey()]);

    $tlEmp = Employee::factory()->create([
        'tenant_id' => $tenantId,
        'department_id' => $dept->getKey(),
        'division_id' => $divIt->getKey(),
    ]);
    $tl = createUser(['tenant_id' => $tenantId, 'employee_id' => $tlEmp->getKey()]);
    $tl->assignRole('team_leader');

    $gmEmp = Employee::factory()->create(['tenant_id' => $tenantId]);
    $gm = createUser(['tenant_id' => $tenantId, 'employee_id' => $gmEmp->getKey()]);
    $gm->assignRole('general_manager');

    $staffIt = Employee::factory()->create([
        'tenant_id' => $tenantId,
        'department_id' => $dept->getKey(),
        'division_id' => $divIt->getKey(),
    ]);
    $staffItUser = createUser(['tenant_id' => $tenantId, 'employee_id' => $staffIt->getKey()]);
    $staffItUser->assignRole('karyawan');

    $staffCctv = Employee::factory()->create([
        'tenant_id' => $tenantId,
        'department_id' => $dept->getKey(),
        'division_id' => $divCctv->getKey(),
    ]);

    $outsider = Employee::factory()->create([
        'tenant_id' => $tenantId,
        'department_id' => $otherDept->getKey(),
    ]);

    return compact(
        'tenant',
        'dept',
        'divIt',
        'divCctv',
        'hod',
        'tl',
        'gm',
        'staffIt',
        'staffItUser',
        'staffCctv',
        'outsider',
    );
}

it('enforces require_photo and handles photo submission and secure attachment download', function () {
    Storage::fake('local');
    config(['filesystems.default' => 'local']);

    $ctx = seedMallHierarchy();
    $today = CarbonImmutable::today(config('app.timezone', 'Asia/Makassar'))->toDateString();

    $work = DailyWork::factory()->create([
        'employee_id' => $ctx['staffIt']->getKey(),
        'work_date' => $today,
        'require_photo' => true,
        'require_verification' => true,
        'due_time' => '10:00',
    ]);

    // Reject submit without photo when require_photo=true.
    $this->actingAs($ctx['staffItUser'])
        ->post("/dmb/daily-work/{$work->getKey()}/submit", [
            'location' => 'Ruang Server',
            'result_notes' => 'Sudah dicek',
        ])
        ->assertSessionHasErrors('attachments');

    // Submit with valid photo succeeds -> status becomes submitted.
    $photo = UploadedFile::fake()->image('server-rack.jpg', 640, 480);

    $this->actingAs($ctx['staffItUser'])
        ->post("/dmb/daily-work/{$work->getKey()}/submit", [
            'location' => 'Ruang Server',
            'result_notes' => 'Suhu 20C aman',
            'attachments' => [$photo],
        ])
        ->assertRedirect();

    $work->refresh();
    expect($work->status)->toBe(DailyWork::STATUS_SUBMITTED)
        ->and($work->attachments)->toHaveCount(1)
        ->and($work->result_notes)->toBe('Suhu 20C aman');

    Storage::disk('local')->assertExists($work->attachments[0]);

    // Owner and HOD can download; another unrelated employee without scope gets 403.
    $this->actingAs($ctx['staffItUser'])
        ->get("/dmb/daily-work/{$work->getKey()}/attachments/0")
        ->assertOk();

    $this->actingAs($ctx['hod'])
        ->get("/dmb/daily-work/{$work->getKey()}/attachments/0")
        ->assertOk();

    $outsiderUser = createUser([
        'tenant_id' => $ctx['tenant']->getKey(),
        'employee_id' => $ctx['outsider']->getKey(),
    ]);
    $outsiderUser->assignRole('karyawan');

    $this->actingAs($outsiderUser)
        ->get("/dmb/daily-work/{$work->getKey()}/attachments/0")
        ->assertForbidden();
});

it('supports full reject -> notify -> resubmit -> verify lifecycle', function () {
    Notification::fake();
    $ctx = seedMallHierarchy();
    $today = CarbonImmutable::today(config('app.timezone', 'Asia/Makassar'))->toDateString();

    $work = DailyWork::factory()->create([
        'employee_id' => $ctx['staffIt']->getKey(),
        'work_date' => $today,
        'status' => DailyWork::STATUS_SUBMITTED,
        'submitted_at' => now(),
    ]);

    // HOD rejects with reason -> status becomes rejected, rejection_count=1, notification sent.
    $this->actingAs($ctx['hod'])
        ->post("/dmb/daily-work/{$work->getKey()}/reject", [
            'rejection_reason' => 'Foto belum menampilkan angka thermometer.',
        ])
        ->assertRedirect();

    $work->refresh();
    expect($work->status)->toBe(DailyWork::STATUS_REJECTED)
        ->and($work->rejection_count)->toBe(1)
        ->and($work->rejection_reason)->toBe('Foto belum menampilkan angka thermometer.');

    Notification::assertSentTo($ctx['staffItUser'], DailyWorkRejected::class);

    // Employee resubmits -> back to submitted.
    $this->actingAs($ctx['staffItUser'])
        ->post("/dmb/daily-work/{$work->getKey()}/submit", [
            'result_notes' => 'Foto thermometer dilampirkan ulang.',
        ])
        ->assertRedirect();

    expect($work->fresh()->status)->toBe(DailyWork::STATUS_SUBMITTED);

    // Team Leader verifies -> status becomes verified and locked.
    $this->actingAs($ctx['tl'])
        ->post("/dmb/daily-work/{$work->getKey()}/verify", [
            'verification_notes' => 'Lengkap dan jelas.',
        ])
        ->assertRedirect();

    $work->refresh();
    expect($work->status)->toBe(DailyWork::STATUS_VERIFIED)
        ->and($work->verified_by)->toBe($ctx['tl']->getKey())
        ->and($work->verified_at)->not->toBeNull();

    // Locked item cannot be changed by employee afterwards.
    $this->actingAs($ctx['staffItUser'])
        ->patch("/dmb/daily-work/{$work->getKey()}", ['status' => 'in_progress'])
        ->assertSessionHasErrors('status');
});

it('allows bulk verification and excuse day within managerial scope only', function () {
    $ctx = seedMallHierarchy();
    $today = CarbonImmutable::today(config('app.timezone', 'Asia/Makassar'));
    $weekday = $today->dayOfWeek;

    $submittedA = DailyWork::factory()->create([
        'employee_id' => $ctx['staffIt']->getKey(),
        'work_date' => $today->toDateString(),
        'status' => DailyWork::STATUS_SUBMITTED,
    ]);
    $submittedB = DailyWork::factory()->create([
        'employee_id' => $ctx['staffCctv']->getKey(),
        'work_date' => $today->toDateString(),
        'status' => DailyWork::STATUS_SUBMITTED,
    ]);
    $outsiderItem = DailyWork::factory()->create([
        'employee_id' => $ctx['outsider']->getKey(),
        'work_date' => $today->toDateString(),
        'status' => DailyWork::STATUS_SUBMITTED,
    ]);

    // HOD bulk verifies A, B, and attempts outsiderItem -> only A & B are verified!
    $this->actingAs($ctx['hod'])
        ->post('/dmb/daily-work/bulk-verify', [
            'ids' => [$submittedA->getKey(), $submittedB->getKey(), $outsiderItem->getKey()],
        ])
        ->assertRedirect();

    expect($submittedA->fresh()->status)->toBe(DailyWork::STATUS_VERIFIED)
        ->and($submittedB->fresh()->status)->toBe(DailyWork::STATUS_VERIFIED)
        ->and($outsiderItem->fresh()->status)->toBe(DailyWork::STATUS_SUBMITTED);

    // Excuse Day materializes active template and sets pending items to excused.
    DailyWorkTemplate::factory()->create([
        'employee_id' => $ctx['staffIt']->getKey(),
        'weekdays' => [$weekday],
        'is_active' => true,
        'title' => 'Cek Backup NAS',
    ]);

    $this->actingAs($ctx['hod'])
        ->post('/dmb/daily-work/team/excuse-day', [
            'employee_id' => $ctx['staffIt']->getKey(),
            'work_date' => $today->toDateString(),
            'excuse_reason' => 'Cuti',
        ])
        ->assertRedirect();

    $excusedItem = DailyWork::query()
        ->where('employee_id', $ctx['staffIt']->getKey())
        ->where('title', 'Cek Backup NAS')
        ->firstOrFail();

    expect($excusedItem->status)->toBe(DailyWork::STATUS_EXCUSED)
        ->and($excusedItem->excuse_reason)->toBe('Cuti');
});

it('allows opening team hub without employee query for GM, Super Admin, HOD, and TL', function () {
    $ctx = seedMallHierarchy();

    // Super Admin
    $superAdmin = createUser(['tenant_id' => null, 'is_super_admin' => true]);
    $this->actingAs($superAdmin)->get('/dmb/daily-work/team')
        ->assertOk()
        ->assertInertia(fn ($page) => $page->component('daily-work/team')->where('mode', 'overview'));

    // GM (branch oversight) sees all departments
    $this->actingAs($ctx['gm'])->get('/dmb/daily-work/team')
        ->assertOk()
        ->assertInertia(fn ($page) => $page->where('mode', 'overview'));

    // HOD sees team in department (including IT & CCTV divisions, excluding outsider dept)
    $this->actingAs($ctx['hod'])->get('/dmb/daily-work/team')
        ->assertOk()
        ->assertInertia(function ($page) use ($ctx) {
            $ids = collect($page->toArray()['props']['employeeSummaries'])->pluck('employee_id')->all();
            expect($ids)->toContain($ctx['staffIt']->getKey(), $ctx['staffCctv']->getKey())
                ->not->toContain($ctx['outsider']->getKey());
        });

    // Team Leader with division_id scopes cleanly to division IT (sees staffIt, not staffCctv)
    $this->actingAs($ctx['tl'])->get('/dmb/daily-work/team')
        ->assertOk()
        ->assertInertia(function ($page) use ($ctx) {
            $ids = collect($page->toArray()['props']['employeeSummaries'])->pluck('employee_id')->all();
            expect($ids)->toContain($ctx['staffIt']->getKey())
                ->not->toContain($ctx['staffCctv']->getKey());
        });
});

it('creates batch templates by division and eliminates partial-materialization dashboard bias', function () {
    $ctx = seedMallHierarchy();
    $today = CarbonImmutable::today(config('app.timezone', 'Asia/Makassar'));
    $weekday = $today->dayOfWeek;

    // Add a second employee in IT division
    $staffIt2 = Employee::factory()->create([
        'tenant_id' => $ctx['tenant']->getKey(),
        'department_id' => $ctx['dept']->getKey(),
        'division_id' => $ctx['divIt']->getKey(),
    ]);

    // Create 1 template targeting entire IT division -> creates for TL, staffIt, and staffIt2 (3 active employees)
    $this->actingAs($ctx['hod'])
        ->post('/dmb/daily-work/templates', [
            'target_mode' => 'division',
            'division_id' => $ctx['divIt']->getKey(),
            'title' => 'Cek Jaringan WiFi Mall',
            'default_location' => 'Lantai 1-3',
            'due_time' => '11:00',
            'weekdays' => [$weekday],
            'require_photo' => true,
            'require_verification' => true,
        ])
        ->assertRedirect();

    expect(DailyWorkTemplate::where('title', 'Cek Jaringan WiFi Mall')->count())->toBe(3);

    // Simulate staffIt completes their task, staffIt2 & TL have NOT opened /daily-work yet -> wipe non-verified rows first
    DailyWork::query()
        ->whereIn('employee_id', [$staffIt2->getKey(), $ctx['tl']->employee_id])
        ->delete();

    DailyWork::query()
        ->where('employee_id', $ctx['staffIt']->getKey())
        ->where('title', 'Cek Jaringan WiFi Mall')
        ->update(['status' => DailyWork::STATUS_VERIFIED]);

    // Dashboard must compute 1/3 (33%), NOT 1/1 (100%)!
    $this->actingAs($ctx['gm'])
        ->get('/dmb/dashboard')
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->where('kpis.dailyWork.done', 1)
            ->where('kpis.dailyWork.total', 3)
            ->where('kpis.dailyWork.completionRate', 33));
});

it('materializes active templates via artisan command and never materializes future dates', function () {
    $ctx = seedMallHierarchy();
    $today = CarbonImmutable::today(config('app.timezone', 'Asia/Makassar'));
    $tomorrow = $today->addDay();

    DailyWorkTemplate::factory()->create([
        'employee_id' => $ctx['staffIt']->getKey(),
        'weekdays' => [$today->dayOfWeek, $tomorrow->dayOfWeek],
        'is_active' => true,
        'title' => 'Cek UPS',
    ]);

    // Visiting tomorrow's page must NOT materialize tomorrow's row
    $this->actingAs($ctx['staffItUser'])
        ->get('/dmb/daily-work?date='.$tomorrow->toDateString())
        ->assertOk()
        ->assertInertia(fn ($page) => $page->where('dailyWork.total', 0));

    expect(DailyWork::whereDate('work_date', $tomorrow->toDateString())->count())->toBe(0);

    // Artisan command materializes today for active tenants
    $this->artisan('app:materialize-daily-work', [
        '--tenant' => 'dmb',
        '--date' => $today->toDateString(),
    ])->assertSuccessful();

    expect(
        DailyWork::where('employee_id', $ctx['staffIt']->getKey())
            ->whereBetween('work_date', [$today->startOfDay(), $today->endOfDay()])
            ->where('title', 'Cek UPS')
            ->exists()
    )->toBeTrue();
});
