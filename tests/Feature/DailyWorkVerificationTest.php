<?php

use App\Models\DailyWork;
use App\Models\DailyWorkTemplate;
use App\Models\Department;
use App\Models\Division;
use App\Models\Employee;
use App\Models\Tenant;
use App\Models\User;
use App\Models\WorkOrder;
use App\Notifications\DailyWorkRejected;
use App\WorkOrderStatus;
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

it('lets employees create self_log activities with date lock and keeps mandatory SOP KPI isolated', function () {
    Storage::fake('local');
    config(['filesystems.default' => 'local']);

    $ctx = seedMallHierarchy();
    $today = CarbonImmutable::today(config('app.timezone', 'Asia/Makassar'));
    $photo = UploadedFile::fake()->image('printer-tenant.jpg', 640, 480);

    // Employee logs a submitted self_log with photo for today
    $this->actingAs($ctx['staffItUser'])
        ->post('/dmb/daily-work/self-log', [
            'work_date' => $today->toDateString(),
            'title' => 'Cek cepat printer tenant Lt. 2',
            'location' => 'Tenant A-12',
            'result_notes' => 'Kertas macet sudah dibersihkan.',
            'action' => 'submit',
            'attachments' => [$photo],
        ])
        ->assertRedirect('/dmb/daily-work');

    $selfLog = DailyWork::query()
        ->where('employee_id', $ctx['staffIt']->getKey())
        ->where('source', DailyWork::SOURCE_SELF_LOG)
        ->firstOrFail();

    expect($selfLog->status)->toBe(DailyWork::STATUS_SUBMITTED)
        ->and($selfLog->attachments)->toHaveCount(1)
        ->and($selfLog->template_id)->toBeNull();

    // Also test action=in_progress
    $this->actingAs($ctx['staffItUser'])
        ->post('/dmb/daily-work/self-log', [
            'work_date' => $today->toDateString(),
            'title' => 'Setting proyektor ruang meeting',
            'action' => 'in_progress',
        ])
        ->assertRedirect();

    expect(
        DailyWork::where('title', 'Setting proyektor ruang meeting')->value('status')
    )->toBe(DailyWork::STATUS_IN_PROGRESS);

    // Date lock rejects stale past date (5 days ago)
    $this->actingAs($ctx['staffItUser'])
        ->post('/dmb/daily-work/self-log', [
            'work_date' => $today->subDays(5)->toDateString(),
            'title' => 'Backdate mandiri',
            'action' => 'submit',
        ])
        ->assertSessionHasErrors('work_date');

    // Viewer without daily-work.update is blocked with 403
    $viewerUser = createUser([
        'tenant_id' => $ctx['tenant']->getKey(),
        'employee_id' => $ctx['outsider']->getKey(),
    ]);
    $viewerUser->assignRole('viewer');

    $this->actingAs($viewerUser)
        ->post('/dmb/daily-work/self-log', [
            'work_date' => $today->toDateString(),
            'title' => 'Viewer attempt',
        ])
        ->assertForbidden();

    // HOD verifies the self_log, while 1 mandatory template item remains pending -> mandatory SOP KPI must stay 0%!
    DailyWorkTemplate::factory()->create([
        'employee_id' => $ctx['staffIt']->getKey(),
        'weekdays' => [$today->dayOfWeek],
        'is_active' => true,
        'title' => 'Patroli Rutin Server',
    ]);

    $this->actingAs($ctx['hod'])
        ->post("/dmb/daily-work/{$selfLog->getKey()}/verify")
        ->assertRedirect();

    $this->actingAs($ctx['staffItUser'])
        ->get('/dmb/daily-work')
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->where('daySummary.effective_total', 1)
            ->where('daySummary.completed', 0)
            ->where('daySummary.completion_rate', 0)
            ->where('daySummary.self_log_total', 2)
            ->where('daySummary.self_log_verified', 1));

    $this->actingAs($ctx['gm'])
        ->get('/dmb/dashboard')
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->where('kpis.dailyWork.done', 0)
            ->where('kpis.dailyWork.total', 1)
            ->where('kpis.dailyWork.completionRate', 0)
            ->where('kpis.dailyWork.selfLogVerified', 1));
});

it('escalates daily work to a work order, copies photos, preserves cross-dept gate, and blocks duplicates', function () {
    Storage::fake('local');
    Storage::fake('s3');
    config(['filesystems.default' => 'local']);
    Notification::fake();

    $ctx = seedMallHierarchy();
    $today = CarbonImmutable::today(config('app.timezone', 'Asia/Makassar'))->toDateString();
    $engineeringDept = Department::where('nama_department', 'Engineering')->firstOrFail();

    // 1. Owner escalates same-dept routine pending item with uploaded evidence -> becomes waiting_hod + advances item to submitted
    $photo = UploadedFile::fake()->image('kabel-putus.jpg', 800, 600);
    $routine = DailyWork::factory()->create([
        'employee_id' => $ctx['staffIt']->getKey(),
        'work_date' => $today,
        'title' => 'Cek switch lantai 2',
        'location' => 'Shaft Lantai 2',
        'source' => DailyWork::SOURCE_TEMPLATE,
        'status' => DailyWork::STATUS_PENDING,
        'require_verification' => true,
    ]);

    $this->actingAs($ctx['staffItUser'])
        ->post("/dmb/daily-work/{$routine->getKey()}/submit", [
            'location' => 'Shaft Lantai 2',
            'result_notes' => 'Switch port 1-8 mati total',
            'attachments' => [$photo],
        ])
        ->assertRedirect();

    $routine->refresh();

    // Cross-dept escalation (IT-CCTV -> Engineering) triggers pending_dept_approval gate!
    $this->actingAs($ctx['staffItUser'])
        ->post("/dmb/daily-work/{$routine->getKey()}/escalate", [
            'title' => 'Perbaikan power panel shaft lantai 2',
            'description' => 'Temuan saat cek switch, MCB shaft lantai 2 tripped berulang.',
            'location' => 'Shaft Lantai 2',
            'target_department_id' => $engineeringDept->getKey(),
            'category' => 'accident',
            'priority' => 'high',
            'damage_type' => 'Kelistrikan',
            'copy_attachments' => true,
        ])
        ->assertRedirect();

    $routine->refresh();
    expect($routine->escalated_work_order_id)->not->toBeNull()
        ->and($routine->escalated_by)->toBe($ctx['staffItUser']->getKey());

    $wo = WorkOrder::findOrFail($routine->escalated_work_order_id);
    expect($wo->status)->toBe(WorkOrderStatus::PendingDeptApproval)
        ->and($wo->attachments)->toHaveCount(1);

    Storage::disk('s3')->assertExists($wo->attachments[0]);

    // Duplicate escalation is blocked
    $this->actingAs($ctx['hod'])
        ->post("/dmb/daily-work/{$routine->getKey()}/escalate", [
            'title' => 'Duplikat eskalasi',
            'description' => 'Tidak boleh lolos',
            'target_department_id' => $engineeringDept->getKey(),
            'category' => 'normal',
        ])
        ->assertSessionHasErrors('daily_work');

    // Outsider cannot escalate someone else's item
    $otherPending = DailyWork::factory()->create([
        'employee_id' => $ctx['staffIt']->getKey(),
        'work_date' => $today,
        'status' => DailyWork::STATUS_PENDING,
    ]);
    $outsiderUser = createUser([
        'tenant_id' => $ctx['tenant']->getKey(),
        'employee_id' => $ctx['outsider']->getKey(),
    ]);
    $outsiderUser->assignRole('karyawan');

    $this->actingAs($outsiderUser)
        ->post("/dmb/daily-work/{$otherPending->getKey()}/escalate", [
            'title' => 'Unauthorized',
            'description' => 'Blocked',
            'target_department_id' => $engineeringDept->getKey(),
            'category' => 'normal',
        ])
        ->assertForbidden();

    // HOD escalates a pending same-dept item -> WO lands in waiting_hod & DailyWork moves from pending -> submitted
    $this->actingAs($ctx['hod'])
        ->post("/dmb/daily-work/{$otherPending->getKey()}/escalate", [
            'title' => 'Ganti kabel UTP CCTV Koridor',
            'description' => 'Dieskalasi HOD dari pantau harian.',
            'target_department_id' => $ctx['dept']->getKey(),
            'category' => 'normal',
        ])
        ->assertRedirect();

    $otherPending->refresh();
    $hodWo = WorkOrder::findOrFail($otherPending->escalated_work_order_id);
    expect($hodWo->status)->toBe(WorkOrderStatus::WaitingHod)
        ->and($otherPending->status)->toBe(DailyWork::STATUS_SUBMITTED);

    // WorkOrder show includes source_daily_work provenance
    $this->actingAs($ctx['hod'])
        ->get("/dmb/work-orders/{$hodWo->getKey()}")
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->where('source_daily_work.id', $otherPending->getKey())
            ->where('source_daily_work.employee_id', $ctx['staffIt']->getKey()));
});

it('filters verificationQueue by search, separates scoped vs global pending counts, and narrows divisions by department', function () {
    $ctx = seedMallHierarchy();
    $today = CarbonImmutable::today(config('app.timezone', 'Asia/Makassar'));
    $yesterday = $today->subDay();

    $engineeringDept = Department::where('nama_department', 'Engineering')->firstOrFail();
    $divMech = Division::factory()->create([
        'tenant_id' => $ctx['tenant']->getKey(),
        'nama_division' => 'Mekanik',
    ]);
    $ctx['outsider']->update([
        'department_id' => $engineeringDept->getKey(),
        'division_id' => $divMech->getKey(),
        'nama_employee' => 'Budi Teknisi',
    ]);
    $ctx['staffIt']->update(['nama_employee' => 'Andi Network']);
    $ctx['staffCctv']->update(['nama_employee' => 'Citra Kamera']);

    DailyWork::factory()->create([
        'employee_id' => $ctx['staffIt']->getKey(),
        'work_date' => $today->toDateString(),
        'title' => 'Pengecekan Switch Utama',
        'status' => DailyWork::STATUS_SUBMITTED,
        'submitted_at' => now(),
    ]);
    DailyWork::factory()->create([
        'employee_id' => $ctx['staffCctv']->getKey(),
        'work_date' => $yesterday->toDateString(),
        'title' => 'Kalibrasi Kamera Lobby',
        'status' => DailyWork::STATUS_SUBMITTED,
        'submitted_at' => now()->subDay(),
    ]);
    DailyWork::factory()->create([
        'employee_id' => $ctx['outsider']->getKey(),
        'work_date' => $today->toDateString(),
        'title' => 'Pengecekan Pompa Air',
        'status' => DailyWork::STATUS_SUBMITTED,
        'submitted_at' => now(),
    ]);

    // 1. Search by task title filters verificationQueue
    $this->actingAs($ctx['gm'])
        ->get('/dmb/daily-work/team?tab=verification&search=Kalibrasi')
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->where('tab', 'verification')
            ->has('verificationQueue', 1)
            ->where('verificationQueue.0.title', 'Kalibrasi Kamera Lobby'));

    // 2. Search by employee name filters verificationQueue
    $this->actingAs($ctx['gm'])
        ->get('/dmb/daily-work/team?tab=verification&search=Andi%20Network')
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->has('verificationQueue', 1)
            ->where('verificationQueue.0.employee_name', 'Andi Network'));

    // 3. verification_scope=date narrows queue & verification_queue_total while pending_verifications keeps all-dates total
    $this->actingAs($ctx['gm'])
        ->get('/dmb/daily-work/team?tab=verification&verification_scope=date&date='.$today->toDateString())
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->where('teamStats.pending_verifications', 3)
            ->where('teamStats.verification_queue_total', 2)
            ->has('verificationQueue', 2));

    // 4. Selecting a department narrows divisions list to only divisions inside that department
    $this->actingAs($ctx['gm'])
        ->get('/dmb/daily-work/team?tab=verification&department_id='.$engineeringDept->getKey())
        ->assertOk()
        ->assertInertia(function ($page) use ($divMech) {
            $divIds = collect($page->toArray()['props']['divisions'])->pluck('id')->all();
            expect($divIds)->toBe([$divMech->getKey()]);
        });
});
