<?php

use App\Http\Controllers\Settings\AuditLogController;
use App\Http\Controllers\Settings\EscalationController;
use App\Http\Controllers\Settings\GateSyncController;
use App\Http\Controllers\Settings\LocationController;
use App\Http\Controllers\Settings\PermissionController;
use App\Http\Controllers\Settings\ProfileController;
use App\Http\Controllers\Settings\SecurityController;
use App\Http\Controllers\Settings\WhatsAppController;
use App\Http\Controllers\Settings\WorkTypeController;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

Route::middleware(['auth'])->group(function () {
    Route::get('settings', function (Request $request) {
        $user = $request->user();

        if ($user?->can('role.read')) {
            return to_route('roles.index');
        }

        if ($user?->can('permission.read')) {
            return to_route('permissions.index');
        }

        if ($user?->can('whatsapp.read')) {
            return to_route('whatsapp.index');
        }

        if ($user?->can('gate.read')) {
            return to_route('gate.index');
        }

        if ($user?->can('work-type.read')) {
            return to_route('work-types.index');
        }

        if ($user?->can('location.read')) {
            return to_route('locations.index');
        }

        if ($user?->can('escalation.read')) {
            return to_route('escalation.index');
        }

        if ($user?->can('audit.read')) {
            return to_route('audit-logs.index');
        }

        return to_route('profile.edit');
    })->name('settings.index');

    Route::get('settings/profile', [ProfileController::class, 'edit'])->name('profile.edit');
    Route::patch('settings/profile', [ProfileController::class, 'update'])->name('profile.update');
});

Route::middleware(['auth', 'verified'])->group(function () {
    Route::delete('settings/profile', [ProfileController::class, 'destroy'])->name('profile.destroy');

    Route::get('settings/security', [SecurityController::class, 'edit'])
        ->name('security.edit');

    Route::put('settings/password', [SecurityController::class, 'update'])
        ->middleware('throttle:6,1')
        ->name('user-password.update');

    Route::redirect('settings/appearance', '/settings/profile')->name('appearance.edit');
});

// Hak Akses (roles) moved out of the settings section: see routes/hak-akses.php.

Route::middleware(['auth'])->prefix('settings/permissions')->name('permissions.')->group(function (): void {
    Route::get('/', [PermissionController::class, 'index'])->name('index');
    Route::post('/', [PermissionController::class, 'store'])->name('store');
    Route::patch('{permission}', [PermissionController::class, 'update'])->name('update');
    Route::delete('{permission}', [PermissionController::class, 'destroy'])->name('destroy');
});

// Gateway WhatsApp per tenant (ADR-0009 amendmen). Aksi kelola di-Gate di
// controller (whatsapp.update), halaman sendiri butuh whatsapp.read — pola
// sama dengan permissions di atas (tanpa route middleware permission).
Route::middleware(['auth'])->prefix('settings/whatsapp')->name('whatsapp.')->group(function (): void {
    Route::get('/', [WhatsAppController::class, 'index'])->name('index');
    Route::post('/', [WhatsAppController::class, 'store'])->name('store');
    Route::post('/start', [WhatsAppController::class, 'start'])->name('start');
    Route::post('/stop', [WhatsAppController::class, 'stop'])->name('stop');
    Route::get('/qr', [WhatsAppController::class, 'qr'])->name('qr');
    Route::post('/test', [WhatsAppController::class, 'test'])->name('test');
    Route::post('/outbox/{waMessage}/retry', [WhatsAppController::class, 'retry'])->name('outbox.retry');
});

// Sinkronisasi OptiGate & konfigurasi jadwal (terkontrol gate.read / gate.update).
Route::middleware(['auth'])->prefix('settings/gate')->name('gate.')->group(function (): void {
    Route::get('/', [GateSyncController::class, 'index'])->name('index');
    Route::post('/sync', [GateSyncController::class, 'syncAll'])->name('sync');
    Route::post('/sync-master', [GateSyncController::class, 'syncMaster'])->name('sync-master');
    Route::post('/sync-employees', [GateSyncController::class, 'syncEmployees'])->name('sync-employees');
    Route::post('/schedule', [GateSyncController::class, 'updateSchedule'])->name('schedule');
});

// Master global Jenis Pekerjaan Work Order (terkontrol work-type.*).
Route::middleware(['auth'])->prefix('settings/work-types')->name('work-types.')->group(function (): void {
    Route::get('/', [WorkTypeController::class, 'index'])->name('index');
    Route::post('/', [WorkTypeController::class, 'store'])->name('store');
    Route::patch('{workType}', [WorkTypeController::class, 'update'])->name('update');
    Route::delete('{workType}', [WorkTypeController::class, 'destroy'])->name('destroy');
});

// Master Penempatan / Lokasi fisik hierarkis per cabang (terkontrol location.*).
Route::middleware(['auth'])->prefix('settings/locations')->name('locations.')->group(function (): void {
    Route::get('/', [LocationController::class, 'index'])->name('index');
    Route::post('/', [LocationController::class, 'store'])->name('store');
    Route::post('/seed-defaults', [LocationController::class, 'seedDefaults'])->name('seed-defaults');
    Route::patch('{location}', [LocationController::class, 'update'])->name('update');
    Route::delete('{location}', [LocationController::class, 'destroy'])->name('destroy');
});

// Pengaturan Eskalasi Keterlambatan SLA per cabang (terkontrol escalation.*).
Route::middleware(['auth'])->prefix('settings/escalation')->name('escalation.')->group(function (): void {
    Route::get('/', [EscalationController::class, 'index'])->name('index');
    Route::post('/rules', [EscalationController::class, 'store'])->name('rules.store');
    Route::patch('/rules/{rule}', [EscalationController::class, 'update'])->name('rules.update');
    Route::delete('/rules/{rule}', [EscalationController::class, 'destroy'])->name('rules.destroy');
    Route::post('/copy', [EscalationController::class, 'copyToTenants'])->name('copy');
    Route::get('/simulate', [EscalationController::class, 'simulate'])->name('simulate');
});

// Pembaca Log Audit sistem (terkontrol audit.read, append-only).
Route::middleware(['auth'])->prefix('settings/audit-logs')->name('audit-logs.')->group(function (): void {
    Route::get('/', [AuditLogController::class, 'index'])->name('index');
    Route::get('/export', [AuditLogController::class, 'export'])->name('export');
});
