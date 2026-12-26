<?php

use App\Http\Controllers\Admin\DashboardController;
use App\Http\Controllers\DailyWorkController;
use App\Http\Controllers\ExtendRequestController;
use App\Http\Controllers\MasterData\DepartmentController;
use App\Http\Controllers\MasterData\DivisionController;
use App\Http\Controllers\MasterData\EmployeeController;
use App\Http\Controllers\MasterData\PositionController;
use App\Http\Controllers\MasterData\PositionTreeController;
use App\Http\Controllers\NotificationController;
use App\Http\Controllers\DashboardController as TenantDashboardController;
use App\Http\Controllers\QuickSearchController;
use App\Http\Controllers\SamlController;
use App\Http\Controllers\TenantController;
use App\Http\Controllers\TenantSwitchController;
use App\Http\Controllers\WorkOrderController;
use App\Http\Controllers\WorkOrderExecutionController;
use App\Http\Controllers\WorkPlanningController;
use App\Http\Controllers\WorkTimeLogController;
use App\Models\Tenant;
use Illuminate\Support\Facades\Route;

Route::get('/', function () {
    if (! auth()->check()) {
        if (request()->query('local') === '1' && config('auth.allow_local_login', false)) {
            return redirect()->route('login', ['local' => 1]);
        }

        $ssoConfigured = (bool) config('auth.sso.enabled', true)
            && (filled(config('services.saml2.metadata')) || filled(config('services.saml2.acs')));

        if ($ssoConfigured && (config('auth.mode', 'local') === 'sso' || ! config('auth.allow_local_login', true))) {
            return redirect()->route('sso.redirect');
        }

        return redirect()->route('login');
    }

    return app(\App\Services\LoginLanding::class)->redirect(auth()->user());
})->name('home');

Route::middleware(['auth'])->group(function () {
    Route::prefix('notifications')->name('notifications.')->group(function (): void {
        Route::post('{id}/read', [NotificationController::class, 'markAsRead'])->name('read');
        Route::post('read-all', [NotificationController::class, 'markAllAsRead'])->name('read-all');
    });

    // Tenant switching routes (signed URLs for security)
    Route::get('tenant/switch/{tenant}', [TenantSwitchController::class, 'switch'])
        ->name('tenant.switch')
        ->middleware('signed');

    // Same-page switching: the client sends the current route name + params,
    // the backend computes the equivalent page for the target tenant.
    Route::post('tenant/switching', [TenantSwitchController::class, 'switching'])
        ->name('tenant.switching');

    Route::get('tenant/switch-url/{tenant}', [TenantSwitchController::class, 'signedSwitchUrl'])
        ->name('tenant.switch-url');

    Route::post('tenant/stop-impersonating', [TenantSwitchController::class, 'stopImpersonating'])
        ->name('tenant.stop-impersonating');

    Route::get('tenant/impersonation-status', [TenantSwitchController::class, 'impersonationStatus'])
        ->name('tenant.impersonation-status');
});

// Central Admin Panel â€” outside {tenant} prefix, for superadmins/executives only
Route::middleware(['auth', 'ensure.platform.tenant.access'])->prefix('admin')->name('admin.')->group(function () {
    Route::get('/', fn () => redirect()->route('admin.dashboard'))->name('root');
    Route::get('dashboard', [DashboardController::class, 'index'])->name('dashboard');
});

// Unit Bisnis (cabang) â€” platform level, super admin only.
// Tenants are synced from the Optigate API; there is no manual CRUD.
// Lives at its own /tenants root, not under the user's settings section.
Route::middleware(['auth', 'ensure.platform.tenant.access'])->prefix('tenants')->name('tenants.')->group(function () {
    Route::get('/', [TenantController::class, 'index'])->name('index');
    Route::post('sync', [TenantController::class, 'sync'])->name('sync');
    Route::get('{tenant}', [TenantController::class, 'show'])->name('show');
});

$renderSsoDenied = function () {
    $messages = [
        'no_company_data' => 'Login berhasil, tetapi akun Anda tidak membawa data perusahaan dari portal. Hubungi administrator.',
        'no_match' => 'Perusahaan pada akun Anda belum terdaftar sebagai unit bisnis. Minta administrator menjalankan sinkronisasi.',
        'multiple_matches' => 'Data perusahaan Anda terdeteksi ganda pada sistem. Hubungi administrator untuk perbaikan.',
        'inactive' => 'Unit bisnis Anda sedang tidak aktif. Hubungi administrator untuk mengaktifkannya kembali.',
        'no_role' => 'Akun Anda belum memiliki peran aktif. Minta administrator menetapkan peran Anda terlebih dahulu.',
        'no_tenant' => 'Akun Anda belum terhubung ke unit bisnis mana pun. Hubungi administrator.',
        'banned' => 'Akun Anda terkait dengan karyawan yang sedang diblokir. Hubungi administrator.',
        'inactive_account' => 'Akun karyawan Anda dinonaktifkan di OptiGate/sistem. Hubungi administrator.',
        'not_registered' => 'Akun SSO Anda belum terdaftar pada data karyawan OptiGate cabang mana pun. Hubungi administrator untuk sinkronisasi.',
        'local_account_conflict' => 'Email ini terhubung dengan akun lokal atau identitas SSO berbeda. Hubungi administrator untuk penautan akun.',
        'rate_limited' => 'Terlalu banyak percobaan login SSO. Tunggu sebentar lalu coba lagi.',
        'sso_failed' => 'Autentikasi SSO OptiGate gagal diproses. Silakan coba lagi.',
        'guest_provisioning' => 'Akun Anda hanya memiliki peran tamu dan belum memiliki akses ke unit bisnis. Minta administrator menambahkan peran.',
    ];

    $reason = session('saml.denial_reason');

    return inertia('saml/denied', [
        'message' => $messages[$reason] ?? 'Anda tidak dapat mengakses sistem saat ini. Hubungi administrator.',
        'authMode' => config('auth.mode', 'local'),
        'ssoEnabled' => (bool) config('auth.sso.enabled', true),
        'allowLocalLogin' => (bool) config('auth.allow_local_login', true),
        'gateBaseUrl' => rtrim((string) config('services.gate.base_url', 'https://gate.appdutamall.com'), '/'),
    ]);
};

// Primary OptiGate SAML SSO routes (matching D:\Project\tenancy & D:\Project\koperasi-app).
Route::prefix('auth/sso')->group(function () use ($renderSsoDenied) {
    Route::get('redirect', [SamlController::class, 'redirect'])->name('sso.redirect');
    Route::match(['get', 'post'], 'callback', [SamlController::class, 'acs'])
        ->middleware('throttle:sso-callback')
        ->name('sso.callback');
    Route::get('logout', [SamlController::class, 'initiateLogout'])->name('sso.logout');
    Route::match(['get', 'post'], 'slo', [SamlController::class, 'sls'])->name('sso.slo');
    Route::get('metadata', [SamlController::class, 'metadata'])->name('sso.metadata');
    Route::get('gagal', $renderSsoDenied)->name('sso.gagal');
});

// Backwards-compatible SAML endpoint aliases.
Route::prefix('saml')->group(function () use ($renderSsoDenied) {
    Route::get('redirect', [SamlController::class, 'redirect'])->name('saml.redirect');
    Route::match(['get', 'post'], 'acs', [SamlController::class, 'acs'])
        ->middleware('throttle:sso-callback')
        ->name('saml.acs');
    Route::get('denied', $renderSsoDenied)->name('saml.denied');
    Route::match(['get', 'post'], 'sls', [SamlController::class, 'sls'])->name('saml.sls');
    Route::match(['get', 'post'], 'logout', [SamlController::class, 'sls'])->name('saml.logout');
    Route::post('slo', [SamlController::class, 'initiateLogout'])->name('saml.slo');
    Route::get('metadata', [SamlController::class, 'metadata'])->name('saml.metadata');
});

Route::middleware(['auth', 'tenant.access'])->prefix('{tenant}')->group(function () {
    Route::get('dashboard', [TenantDashboardController::class, 'index'])->name('dashboard');
    Route::get('quick-search', [QuickSearchController::class, 'index'])->name('quick-search');

    Route::get('work-orders/export', [WorkOrderController::class, 'export'])
        ->name('work-orders.export');

    Route::get('work-orders/approvals', [WorkOrderController::class, 'approvals'])
        ->name('work-orders.approvals');

    Route::get('work-orders/my', [WorkOrderController::class, 'my'])
        ->name('work-orders.my');

    Route::get('work-orders/extend-approvals', [ExtendRequestController::class, 'approvals'])
        ->name('work-orders.extend-approvals');

    Route::get('work-orders/hold-approvals', [WorkOrderExecutionController::class, 'holdApprovals'])
        ->name('work-orders.hold-approvals');

    // Dedicated GET page endpoints for the four WO workflow steps.
    // Placed before the resource block so literal segments take precedence
    // over the {workOrder} wildcard.
    Route::get('work-orders/{work_order}/hod-review', [WorkOrderController::class, 'hodReview'])
        ->name('work-orders.hod-review')
        ->middleware('permission:work-order.review');
    Route::get('work-orders/{work_order}/assign', [WorkOrderController::class, 'assignForm'])
        ->name('work-orders.assign-page')
        ->middleware('permission:work-order.assign');
    Route::get('work-orders/{work_order}/submit-results', [WorkOrderController::class, 'showSubmitResults'])
        ->name('work-orders.submit-results')
        ->middleware('permission:work-order.submit');
    Route::get('work-orders/{work_order}/verify', [WorkOrderController::class, 'showVerify'])
        ->name('work-orders.verify-page')
        ->middleware('permission:work-order.verify');

    Route::resource('work-orders', WorkOrderController::class)
        ->only(['index', 'create', 'store', 'show', 'edit', 'update', 'destroy'])
        ->names('work-orders')
        ->parameters(['work-orders' => 'workOrder']);
    Route::post('work-orders/{workOrder}/review', [WorkOrderController::class, 'review'])
        ->name('work-orders.review');
    Route::post('work-orders/{workOrder}/assign', [WorkOrderController::class, 'assignSubmit'])
        ->name('work-orders.assign');
    Route::post('work-orders/{workOrder}/accept-assign', [WorkOrderController::class, 'acceptAndAssign'])
        ->name('work-orders.accept-assign');
    Route::post('work-orders/{workOrder}/dispatch-leader', [WorkOrderController::class, 'dispatchToLeader'])
        ->name('work-orders.dispatch-leader');
    Route::post('work-orders/{workOrder}/open-pool', [WorkOrderController::class, 'openToPool'])
        ->name('work-orders.open-pool');
    Route::post('work-orders/{workOrder}/claim-pool', [WorkOrderController::class, 'claimFromPool'])
        ->name('work-orders.claim-pool');
    // Alias FE: URI berbeda (hindari duplikasi Wayfinder), aksi sama.
    Route::post('work-orders/{workOrder}/assign-submit', [WorkOrderController::class, 'assignSubmit'])
        ->name('work-orders.assign-submit');
    Route::post('work-orders/{workOrder}/submit', [WorkOrderController::class, 'submit'])
        ->name('work-orders.submit');
    Route::post('work-orders/{workOrder}/verify', [WorkOrderController::class, 'verify'])
        ->name('work-orders.verify');
    Route::post('work-orders/{workOrder}/verify-submit', [WorkOrderController::class, 'verify'])
        ->name('work-orders.verify-submit');
    Route::post('work-orders/{workOrder}/reject', [WorkOrderController::class, 'reject'])
        ->name('work-orders.reject');

    // Gerbang approval lintas-department (R1â€“R12).
    Route::post('work-orders/{workOrder}/request/approve', [WorkOrderController::class, 'approveRequest'])
        ->name('work-orders.request.approve');
    Route::post('work-orders/{workOrder}/request/reject', [WorkOrderController::class, 'rejectRequest'])
        ->name('work-orders.request.reject');
    Route::patch('work-orders/{workOrder}/request', [WorkOrderController::class, 'updateRequest'])
        ->name('work-orders.request.update');
    Route::post('work-orders/{workOrder}/request/resubmit', [WorkOrderController::class, 'resubmitRequest'])
        ->name('work-orders.request.resubmit');
    Route::post('work-orders/{workOrder}/request/cancel', [WorkOrderController::class, 'cancelRequest'])
        ->name('work-orders.request.cancel');
    Route::get('work-orders/{workOrder}/merge-candidates', [WorkOrderController::class, 'mergeCandidates'])
        ->name('work-orders.merge-candidates');
    Route::post('work-orders/{workOrder}/consolidate', [WorkOrderController::class, 'consolidate'])
        ->name('work-orders.consolidate');
    Route::post('work-orders/{workOrder}/reroute', [WorkOrderController::class, 'reroute'])
        ->name('work-orders.reroute');

    // Timer durasi kerja pelaksana (R15â€“R18) â€” selesai otomatis via submit.
    Route::post('work-orders/{workOrder}/work-time/accept', [WorkTimeLogController::class, 'accept'])
        ->name('work-orders.work-time.accept');
    Route::post('work-orders/{workOrder}/work-time/start', [WorkTimeLogController::class, 'start'])
        ->name('work-orders.work-time.start');
    Route::post('work-orders/{workOrder}/work-time/pause', [WorkTimeLogController::class, 'pause'])
        ->name('work-orders.work-time.pause');
    Route::post('work-orders/{workOrder}/work-time/resume', [WorkTimeLogController::class, 'resume'])
        ->name('work-orders.work-time.resume');
    Route::post('work-orders/{workOrder}/work-logs', [WorkOrderExecutionController::class, 'storeWorkLog'])
        ->name('work-orders.work-logs.store');
    Route::get('work-orders/{workOrder}/work-logs/{workLog}/photos/{index}', [WorkOrderExecutionController::class, 'workLogPhoto'])
        ->name('work-orders.work-logs.photo');
    Route::post('work-orders/{workOrder}/holds', [WorkOrderExecutionController::class, 'placeOnHold'])
        ->name('work-orders.holds.store');
    Route::post('work-orders/{workOrder}/holds/resume', [WorkOrderExecutionController::class, 'resumeFromHold'])
        ->name('work-orders.holds.resume');
    Route::post('work-orders/{workOrder}/holds/{hold}/approve', [WorkOrderExecutionController::class, 'approveHold'])
        ->name('work-orders.holds.approve');
    Route::post('work-orders/{workOrder}/holds/{hold}/reject', [WorkOrderExecutionController::class, 'rejectHold'])
        ->name('work-orders.holds.reject');
    Route::delete('work-orders/{workOrder}/holds/{hold}', [WorkOrderExecutionController::class, 'cancelPendingHold'])
        ->name('work-orders.holds.cancel');
    Route::get('work-orders/{workOrder}/blocking-candidates', [WorkOrderExecutionController::class, 'blockingCandidates'])
        ->name('work-orders.blocking-candidates');
    Route::get('work-orders/{workOrder}/attachments/{index}/{type?}', [WorkOrderController::class, 'attachment'])->name('work-orders.attachments.show');

    Route::post('work-orders/{workOrder}/extend-requests', [ExtendRequestController::class, 'store'])
        ->name('work-orders.extend-requests.store');
    Route::post('work-orders/{workOrder}/extend-requests/{extendRequest}/approve', [ExtendRequestController::class, 'approve'])
        ->name('work-orders.extend-requests.approve');
    Route::post('work-orders/{workOrder}/extend-requests/{extendRequest}/reject', [ExtendRequestController::class, 'reject'])
        ->name('work-orders.extend-requests.reject');
    Route::post('work-orders/{workOrder}/finalize', [WorkOrderController::class, 'finalizePostMortem'])
        ->name('work-orders.finalize');

    // FR-2.4 Work Planning â€” detail jadwal + Extend Work Schedule (DGM/GM).
    Route::patch('work-planning/{workPlanning}', [WorkPlanningController::class, 'update'])
        ->name('work-planning.update');
    Route::post('work-planning/{workPlanning}/extend', [WorkPlanningController::class, 'extend'])
        ->name('work-planning.extend');
    Route::post('work-planning/{workPlanning}/approve', [WorkPlanningController::class, 'approve'])
        ->name('work-planning.approve');
    Route::post('work-planning/{workPlanning}/reject', [WorkPlanningController::class, 'reject'])
        ->name('work-planning.reject');

    // FR-5.x Daily Work - template rutin per karyawan/divisi, ad-hoc, pantau
    // tim & antrean verifikasi. Rute statis ditempatkan SEBELUM parameter
    // `{dailyWork}` agar tidak tertangkap sebagai UUID.
    Route::get('daily-work', [DailyWorkController::class, 'index'])->name('daily-work.index');
    Route::get('daily-work/templates', [DailyWorkController::class, 'templatesIndex'])
        ->name('daily-work.templates');
    Route::post('daily-work/templates', [DailyWorkController::class, 'templateStore'])
        ->name('daily-work.templates.store');
    Route::patch('daily-work/templates/{template}', [DailyWorkController::class, 'templateUpdate'])
        ->name('daily-work.templates.update');
    Route::delete('daily-work/templates/{template}', [DailyWorkController::class, 'templateDestroy'])
        ->name('daily-work.templates.destroy');
    Route::post('daily-work/adhoc', [DailyWorkController::class, 'adhocStore'])
        ->name('daily-work.adhoc.store');
    Route::get('daily-work/team', [DailyWorkController::class, 'teamIndex'])
        ->name('daily-work.team');
    Route::get('daily-work/team/export', [DailyWorkController::class, 'teamExport'])
        ->name('daily-work.team.export');
    Route::post('daily-work/team/excuse-day', [DailyWorkController::class, 'excuseDay'])
        ->name('daily-work.team.excuse-day');
    Route::get('daily-work/verification', [DailyWorkController::class, 'verificationIndex'])
        ->name('daily-work.verification');
    Route::post('daily-work/bulk-verify', [DailyWorkController::class, 'bulkVerify'])
        ->name('daily-work.bulk-verify');
    Route::post('daily-work/self-log', [DailyWorkController::class, 'selfLogStore'])
        ->name('daily-work.self-log');

    Route::patch('daily-work/{dailyWork}', [DailyWorkController::class, 'update'])
        ->name('daily-work.update');
    Route::post('daily-work/{dailyWork}/submit', [DailyWorkController::class, 'submit'])
        ->name('daily-work.submit');
    Route::post('daily-work/{dailyWork}/verify', [DailyWorkController::class, 'verify'])
        ->name('daily-work.verify');
    Route::post('daily-work/{dailyWork}/reject', [DailyWorkController::class, 'reject'])
        ->name('daily-work.reject');
    Route::post('daily-work/{dailyWork}/excuse', [DailyWorkController::class, 'excuse'])
        ->name('daily-work.excuse');
    Route::post('daily-work/{dailyWork}/escalate', [DailyWorkController::class, 'escalateToWorkOrder'])
        ->name('daily-work.escalate');
    Route::get('daily-work/{dailyWork}/attachments/{index}', [DailyWorkController::class, 'attachment'])
        ->name('daily-work.attachment');

    Route::get('divisions', [DivisionController::class, 'index'])->name('divisions.index');
    Route::get('divisions/{division}', [DivisionController::class, 'show'])->name('divisions.show');
    Route::post('divisions/sync', [DivisionController::class, 'sync'])->name('divisions.sync');

    Route::get('employees', [EmployeeController::class, 'index'])->name('employees.index');
    Route::get('employees/{employee}', [EmployeeController::class, 'show'])->name('employees.show');
    Route::post('employees/sync', [EmployeeController::class, 'sync'])->name('employees.sync');
    // Role assignment on the linked akun (ADR-0005): route ungated, the
    // controller authorizes via Gate::authorize('akun.update').
    Route::post('employees/{employee}/akun/roles', [EmployeeController::class, 'syncAkunRoles'])
        ->name('employees.akun.roles.sync');
    Route::get('employees/{employee}/akun/search', [EmployeeController::class, 'akunSearch'])
        ->name('employees.akun.search');

    Route::post('employees/{employee}/akun', [EmployeeController::class, 'linkAkun'])
        ->name('employees.akun.link');
    Route::delete('employees/{employee}/akun', [EmployeeController::class, 'unlinkAkun'])
        ->name('employees.akun.unlink');
    // Record-level block on a karyawan (superadmin only); survives portal syncs.
    Route::post('employees/{employee}/ban', [EmployeeController::class, 'ban'])->name('employees.ban');
    Route::post('employees/{employee}/unban', [EmployeeController::class, 'unban'])->name('employees.unban');

    Route::get('departments', [DepartmentController::class, 'index'])->name('departments.index');
    Route::get('departments/{department}', [DepartmentController::class, 'show'])->name('departments.show');
    Route::patch('departments/{department}/dispatch-mode', [DepartmentController::class, 'updateDispatchMode'])->name('departments.dispatch-mode.update');
    Route::post('departments/sync', [DepartmentController::class, 'sync'])->name('departments.sync');

    Route::get('positions', [PositionController::class, 'index'])->name('positions.index');
    Route::get('positions/tree', [PositionTreeController::class, 'index'])->name('positions.tree');
    Route::get('positions/tree/{position}', [PositionTreeController::class, 'show'])->name('positions.tree.root');
    Route::get('positions/{position}', [PositionController::class, 'show'])->name('positions.show');
    Route::post('positions/sync', [PositionController::class, 'sync'])->name('positions.sync');
});

require __DIR__.'/hak-akses.php';
require __DIR__.'/settings.php';
