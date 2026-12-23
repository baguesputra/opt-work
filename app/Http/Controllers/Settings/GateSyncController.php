<?php

namespace App\Http\Controllers\Settings;

use App\Http\Controllers\Controller;
use App\Models\AuditEvent;
use App\Models\Department;
use App\Models\Division;
use App\Models\Employee;
use App\Models\GateSyncLog;
use App\Models\GateSyncSetting;
use App\Models\Position;
use App\Models\Tenant;
use App\Models\User;
use App\Services\Gate\GateClient;
use App\Services\Gate\GateEmployeeSyncService;
use App\Services\Gate\GateMasterSyncService;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Inertia\Inertia;
use Inertia\Response;

class GateSyncController extends Controller
{
    public function index(GateClient $gate): Response
    {
        Gate::authorize('gate.read');

        $adaToken = $gate->isConfigured();
        $terhubung = false;
        $connectionError = null;
        $companies = [];

        if ($adaToken) {
            try {
                $companies = $gate->fetchCompanies();
                $terhubung = true;
            } catch (\Throwable $e) {
                $terhubung = false;
                $connectionError = $e->getMessage();
            }
        }

        $tenants = Tenant::query()->orderBy('name')->get([
            'id',
            'name',
            'code',
            'optigate_company_id',
            'is_active',
            'last_department_synced_at',
            'last_division_synced_at',
            'last_position_synced_at',
            'last_employee_synced_at',
        ]);

        return Inertia::render('settings/gate', [
            'gateStatus' => [
                'adaToken' => $adaToken,
                'terhubung' => $terhubung,
                'baseUrl' => $gate->baseUrl(),
                'error' => $connectionError,
                'pacuEnabled' => (bool) config('services.gate.pacu_enabled', false),
            ],
            'samlStatus' => [
                'authMode' => config('auth.mode', 'local'),
                'enabled' => (bool) config('auth.sso.enabled', true),
                'allowLocalLogin' => (bool) config('auth.allow_local_login', true),
                'metadataUrl' => config('services.saml2.metadata'),
                'spEntityId' => config('services.saml2.sp_entityid'),
                'spAcsUrl' => url((string) config('services.saml2.sp_acs', 'auth/sso/callback')),
                'spMetadataUrl' => route('sso.metadata'),
            ],
            'summary' => [
                'tenants' => $tenants->count(),
                'tenantsLinked' => $tenants->whereNotNull('optigate_company_id')->count(),
                'departments' => Department::withoutGlobalScopes()->where('is_active', true)->count(),
                'divisions' => Division::withoutGlobalScopes()->where('is_active', true)->count(),
                'positions' => Position::withoutGlobalScopes()->where('is_active', true)->count(),
                'employees' => Employee::withoutGlobalScopes()->count(),
                'employeesActive' => Employee::withoutGlobalScopes()->where('is_active', true)->count(),
                'users' => User::query()->count(),
                'usersSso' => User::query()->where('auth_provider', 'sso')->count(),
            ],
            'companies' => collect($companies)->map(function (array $company) use ($tenants): array {
                $matched = $tenants->firstWhere('optigate_company_id', (string) ($company['id'] ?? ''));

                return [
                    'id' => (string) ($company['id'] ?? ''),
                    'name' => $company['name'] ?? '—',
                    'code' => $company['code'] ?? null,
                    'tenant_name' => $matched?->name,
                    'tenant_code' => $matched?->code,
                    'is_active' => $matched?->is_active ?? false,
                ];
            })->values(),
            'setting' => GateSyncSetting::current(),
            'history' => GateSyncLog::with('user:id,name')
                ->latest()
                ->take(15)
                ->get([
                    'id',
                    'kind',
                    'source',
                    'scope',
                    'is_dry_run',
                    'count_cabang',
                    'count_departemen',
                    'count_divisi',
                    'count_jabatan',
                    'count_baru',
                    'count_diperbarui',
                    'count_dilewati',
                    'count_nonaktif',
                    'count_gagal',
                    'error_summary',
                    'user_id',
                    'created_at',
                ]),
        ]);
    }

    public function updateSchedule(Request $request): RedirectResponse
    {
        Gate::authorize('gate.update');

        $validated = $request->validate([
            'schedule_enabled' => ['nullable', 'boolean'],
            'karyawan_interval_minutes' => ['required', 'integer', 'min:5', 'max:1440'],
            'master_daily_at' => ['required', 'date_format:H:i'],
            'jit_enabled' => ['nullable', 'boolean'],
            'grace_miss_count' => ['required', 'integer', 'min:1', 'max:10'],
        ]);

        $before = GateSyncSetting::current()->only([
            'schedule_enabled',
            'karyawan_interval_minutes',
            'master_daily_at',
            'jit_enabled',
            'grace_miss_count',
        ]);

        $after = [
            'schedule_enabled' => (bool) ($validated['schedule_enabled'] ?? false),
            'karyawan_interval_minutes' => (int) $validated['karyawan_interval_minutes'],
            'master_daily_at' => (string) $validated['master_daily_at'],
            'jit_enabled' => (bool) ($validated['jit_enabled'] ?? false),
            'grace_miss_count' => (int) $validated['grace_miss_count'],
        ];

        GateSyncSetting::saveSettings($after);

        AuditEvent::recordSystem(
            subjectType: 'gate_sync_setting',
            subjectId: 'global',
            actor: $request->user(),
            action: 'gate.schedule.update',
            before: $before,
            after: $after,
        );

        return back()->with('success', 'Jadwal sinkronisasi otomatis OptiGate disimpan.');
    }

    public function syncMaster(Request $request, GateMasterSyncService $masterSync): RedirectResponse
    {
        Gate::authorize('gate.update');

        $validated = $request->validate([
            'company_id' => ['nullable', 'string', 'max:50'],
            'dry_run' => ['nullable', 'boolean'],
        ]);

        $dryRun = (bool) ($validated['dry_run'] ?? false);
        $companyId = filled($validated['company_id'] ?? null) ? (string) $validated['company_id'] : null;

        try {
            $result = $masterSync->syncMaster($companyId, $dryRun);
        } catch (\Throwable $e) {
            report($e);

            return back()->withErrors(['gate' => 'Sinkronisasi master gagal: '.$e->getMessage()]);
        }

        if (! $dryRun) {
            GateSyncLog::create([
                'kind' => 'master',
                'source' => 'manual',
                'scope' => GateSyncLog::makeScope(['company' => $companyId]),
                'is_dry_run' => false,
                'count_cabang' => $result['cabang'],
                'count_departemen' => $result['departemen'],
                'count_divisi' => $result['divisi'],
                'count_jabatan' => $result['jabatan'],
                'count_gagal' => count($result['gagal']),
                'error_summary' => $result['gagal'] !== [] ? implode(' | ', array_slice($result['gagal'], 0, 5)) : null,
                'user_id' => $request->user()?->getKey(),
            ]);

            AuditEvent::recordSystem(
                subjectType: 'gate_sync',
                subjectId: 'master',
                actor: $request->user(),
                action: 'gate.sync.trigger',
                context: [
                    'kind' => 'master',
                    'company_id' => $companyId,
                    'cabang' => $result['cabang'],
                    'departemen' => $result['departemen'],
                    'divisi' => $result['divisi'],
                    'jabatan' => $result['jabatan'],
                    'gagal' => count($result['gagal']),
                ],
            );
        }

        $prefix = $dryRun ? 'Pratinjau: ' : '';

        return back()->with(
            'success',
            $prefix."Master selesai: {$result['cabang']} cabang, {$result['departemen']} departemen, {$result['divisi']} divisi, {$result['jabatan']} jabatan."
            .($result['gagal'] !== [] ? ' Gagal: '.implode(' ', array_slice($result['gagal'], 0, 2)) : ''),
        );
    }

    public function syncEmployees(Request $request, GateEmployeeSyncService $employeeSync): RedirectResponse
    {
        Gate::authorize('gate.update');

        $validated = $request->validate([
            'company_id' => ['nullable', 'string', 'max:50'],
            'limit' => ['nullable', 'integer', 'min:1', 'max:1000'],
            'dry_run' => ['nullable', 'boolean'],
        ]);

        $dryRun = (bool) ($validated['dry_run'] ?? false);
        $companyId = filled($validated['company_id'] ?? null) ? (string) $validated['company_id'] : null;
        $limit = isset($validated['limit']) ? (int) $validated['limit'] : null;

        try {
            $result = $employeeSync->sync(
                $companyId,
                null,
                $dryRun,
                $limit,
                GateSyncSetting::current()->grace_miss_count ?? 2,
            );
        } catch (\Throwable $e) {
            report($e);

            return back()->withErrors(['gate' => 'Sinkronisasi karyawan gagal: '.$e->getMessage()]);
        }

        if (! $dryRun) {
            GateSyncLog::create([
                'kind' => 'karyawan',
                'source' => 'manual',
                'scope' => GateSyncLog::makeScope([
                    'company' => $companyId,
                    'limit' => $limit,
                ]),
                'is_dry_run' => false,
                'count_baru' => count($result['baru']),
                'count_diperbarui' => count($result['diperbarui']),
                'count_dilewati' => $result['dilewati'],
                'count_nonaktif' => $result['nonaktif'],
                'count_gagal' => count($result['gagal']),
                'error_summary' => $result['gagal'] !== [] ? implode(' | ', array_slice($result['gagal'], 0, 5)) : null,
                'user_id' => $request->user()?->getKey(),
            ]);

            AuditEvent::recordSystem(
                subjectType: 'gate_sync',
                subjectId: 'karyawan',
                actor: $request->user(),
                action: 'gate.sync.trigger',
                context: [
                    'kind' => 'karyawan',
                    'company_id' => $companyId,
                    'baru' => count($result['baru']),
                    'diperbarui' => count($result['diperbarui']),
                    'nonaktif' => $result['nonaktif'],
                    'gagal' => count($result['gagal']),
                ],
            );
        }

        $prefix = $dryRun ? 'Pratinjau: ' : '';

        return back()->with(
            'success',
            $prefix.'Karyawan selesai: '
            .count($result['baru']).' baru, '
            .count($result['diperbarui']).' diperbarui, '
            .$result['dilewati'].' dilewati, '
            .$result['nonaktif'].' nonaktif, '
            .count($result['gagal']).' gagal.',
        );
    }

    public function syncAll(
        Request $request,
        GateMasterSyncService $masterSync,
        GateEmployeeSyncService $employeeSync,
    ): RedirectResponse {
        Gate::authorize('gate.update');

        $validated = $request->validate([
            'company_id' => ['nullable', 'string', 'max:50'],
            'limit' => ['nullable', 'integer', 'min:1', 'max:1000'],
            'dry_run' => ['nullable', 'boolean'],
        ]);

        $dryRun = (bool) ($validated['dry_run'] ?? false);
        $companyId = filled($validated['company_id'] ?? null) ? (string) $validated['company_id'] : null;
        $limit = isset($validated['limit']) ? (int) $validated['limit'] : null;

        try {
            $master = $masterSync->syncMaster($companyId, $dryRun);
            $karyawan = $employeeSync->sync(
                $companyId,
                null,
                $dryRun,
                $limit,
                GateSyncSetting::current()->grace_miss_count ?? 2,
            );
        } catch (\Throwable $e) {
            report($e);

            return back()->withErrors(['gate' => 'Sinkronisasi gagal: '.$e->getMessage()]);
        }

        $errors = array_merge($master['gagal'], $karyawan['gagal']);

        if (! $dryRun) {
            GateSyncLog::create([
                'kind' => 'semua',
                'source' => 'manual',
                'scope' => GateSyncLog::makeScope([
                    'company' => $companyId,
                    'limit' => $limit,
                ]),
                'is_dry_run' => false,
                'count_cabang' => $master['cabang'],
                'count_departemen' => $master['departemen'],
                'count_divisi' => $master['divisi'],
                'count_jabatan' => $master['jabatan'],
                'count_baru' => count($karyawan['baru']),
                'count_diperbarui' => count($karyawan['diperbarui']),
                'count_dilewati' => $karyawan['dilewati'],
                'count_nonaktif' => $karyawan['nonaktif'],
                'count_gagal' => count($errors),
                'error_summary' => $errors !== [] ? implode(' | ', array_slice($errors, 0, 5)) : null,
                'user_id' => $request->user()?->getKey(),
            ]);

            AuditEvent::recordSystem(
                subjectType: 'gate_sync',
                subjectId: 'semua',
                actor: $request->user(),
                action: 'gate.sync.trigger',
                context: [
                    'kind' => 'semua',
                    'company_id' => $companyId,
                    'cabang' => $master['cabang'],
                    'baru' => count($karyawan['baru']),
                    'diperbarui' => count($karyawan['diperbarui']),
                    'nonaktif' => $karyawan['nonaktif'],
                    'gagal' => count($errors),
                ],
            );
        }

        $prefix = $dryRun ? 'Pratinjau: ' : '';

        return back()->with(
            'success',
            $prefix."Selesai: {$master['cabang']} cabang, {$master['departemen']} dept, {$master['divisi']} divisi, {$master['jabatan']} jabatan; "
            .count($karyawan['baru']).' karyawan baru, '
            .count($karyawan['diperbarui']).' diperbarui, '
            .$karyawan['nonaktif'].' nonaktif.',
        );
    }
}
