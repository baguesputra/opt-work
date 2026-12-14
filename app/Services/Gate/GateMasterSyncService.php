<?php

namespace App\Services\Gate;

use App\Models\Department;
use App\Models\Division;
use App\Models\Employee;
use App\Models\Position;
use App\Models\Tenant;
use App\Services\StructuralAuthorityResolver;
use Illuminate\Contracts\Cache\LockTimeoutException;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use RuntimeException;

class GateMasterSyncService
{
    public function __construct(
        private GateClient $gate,
        private StructuralAuthorityResolver $structuralAuthority,
    ) {}

    /**
     * Sinkronisasi daftar cabang (tenants) dari /api/companies.
     *
     * @return array{created: int, updated: int, reactivated: int, deactivated: int, total: int, errors: list<string>}
     */
    public function syncTenants(bool $dryRun = false, ?string $onlyCompanyId = null): array
    {
        $companies = collect($this->gate->fetchCompanies());

        if ($onlyCompanyId !== null && $onlyCompanyId !== '') {
            $companies = $companies->filter(
                fn (array $c) => (string) ($c['id'] ?? '') === $onlyCompanyId,
            )->values();
        }

        if ($dryRun) {
            return [
                'created' => 0,
                'updated' => 0,
                'reactivated' => 0,
                'deactivated' => 0,
                'total' => $companies->count(),
                'errors' => [],
            ];
        }

        $created = 0;
        $updated = 0;
        $reactivated = 0;

        foreach ($companies as $company) {
            $optigateCompanyId = isset($company['id']) ? (string) $company['id'] : null;
            $code = isset($company['code']) ? Str::lower(trim((string) $company['code'])) : null;
            $name = isset($company['name']) ? trim((string) $company['name']) : null;

            if (! $optigateCompanyId || ! $code || ! $name) {
                Log::warning('Optigate tenant sync: company tidak lengkap, dilewati.', ['company_id' => $optigateCompanyId]);

                continue;
            }

            $tenant = Tenant::query()->where('optigate_company_id', $optigateCompanyId)->first()
                ?? Tenant::query()->whereRaw('LOWER(TRIM(code)) = ?', [$code])->first()
                ?? new Tenant(['optigate_company_id' => $optigateCompanyId]);

            $isNew = ! $tenant->exists;
            $wasInactive = ! $isNew && ! $tenant->is_active;

            $tenant->fill([
                'optigate_company_id' => $optigateCompanyId,
                'code' => $code,
                'name' => $name,
            ]);

            if ($wasInactive) {
                $tenant->forceFill(['is_active' => true, 'deactivated_at' => null]);
            }

            if ($isNew) {
                $created++;
            } elseif ($wasInactive) {
                $reactivated++;
            } elseif ($tenant->isDirty()) {
                $updated++;
            }

            $tenant->save();
        }

        $deactivated = $onlyCompanyId === null || $onlyCompanyId === ''
            ? $this->deactivateMissingTenants($companies)
            : 0;

        return [
            'created' => $created,
            'updated' => $updated,
            'reactivated' => $reactivated,
            'deactivated' => $deactivated,
            'total' => $companies->count(),
            'errors' => [],
        ];
    }

    /**
     * Sinkronisasi lengkap: cabang (tenants) -> departments -> divisions -> positions (2-pass).
     *
     * @return array{cabang: int, departemen: int, divisi: int, jabatan: int, gagal: list<string>, tenants_processed: int}
     */
    public function syncMaster(?string $companyOrTenant = null, bool $dryRun = false, bool $includeTenants = true): array
    {
        try {
            return Cache::lock('gate-sync-master', 300)->block(
                10,
                fn () => $this->runMasterSync($companyOrTenant, $dryRun, $includeTenants),
            );
        } catch (LockTimeoutException) {
            throw new RuntimeException('Sinkronisasi master Gate sedang berjalan di proses lain. Coba lagi sebentar lagi.');
        }
    }

    /**
     * @return array{cabang: int, departemen: int, divisi: int, jabatan: int, gagal: list<string>, tenants_processed: int}
     */
    private function runMasterSync(?string $companyOrTenant, bool $dryRun, bool $includeTenants): array
    {
        $summary = [
            'cabang' => 0,
            'departemen' => 0,
            'divisi' => 0,
            'jabatan' => 0,
            'gagal' => [],
            'tenants_processed' => 0,
        ];

        if ($includeTenants) {
            try {
                $onlyCompany = ($companyOrTenant !== null && $companyOrTenant !== '' && ! Tenant::query()->where('id', $companyOrTenant)->orWhere('code', $companyOrTenant)->exists())
                    ? $companyOrTenant
                    : null;

                $tenantResult = $this->syncTenants($dryRun, $onlyCompany);
                $summary['cabang'] = $tenantResult['created'] + $tenantResult['updated'] + $tenantResult['reactivated'];
            } catch (\Throwable $e) {
                report($e);
                $summary['gagal'][] = 'Cabang: '.$e->getMessage();

                return $summary;
            }
        }

        $tenants = $this->resolveTenants($companyOrTenant);

        foreach ($tenants as $tenant) {
            if (blank($tenant->optigate_company_id)) {
                continue;
            }

            try {
                $dept = $this->syncDepartmentsForTenant($tenant, $dryRun);
                $div = $this->syncDivisionsForTenant($tenant, $dryRun);
                $pos = $this->syncPositionsForTenant($tenant, $dryRun);

                $summary['departemen'] += $dept['created'] + $dept['updated'];
                $summary['divisi'] += $div['created'] + $div['updated'];
                $summary['jabatan'] += $pos['created'] + $pos['updated'];
                $summary['tenants_processed']++;
            } catch (\Throwable $e) {
                report($e);
                $summary['gagal'][] = "{$tenant->name}: ".$e->getMessage();
            }
        }

        return $summary;
    }

    /**
     * @return array{created: int, updated: int, deactivated: int, total: int}
     */
    public function syncDepartmentsForTenant(Tenant $tenant, bool $dryRun = false): array
    {
        if (blank($tenant->optigate_company_id)) {
            return ['created' => 0, 'updated' => 0, 'deactivated' => 0, 'total' => 0];
        }

        $departments = collect($this->gate->fetchDepartments($tenant->optigate_company_id));

        if ($dryRun) {
            return ['created' => 0, 'updated' => 0, 'deactivated' => 0, 'total' => $departments->count()];
        }

        $hodUserIds = $this->portalUserMap($tenant);
        $created = 0;
        $updated = 0;

        DB::transaction(function () use ($tenant, $departments, $hodUserIds, &$created, &$updated): void {
            foreach ($departments as $dept) {
                if (blank($dept['id'] ?? null)) {
                    continue;
                }

                $portalId = (string) $dept['id'];
                $kode = filled($dept['code'] ?? null) ? trim((string) $dept['code']) : $portalId;

                $record = Department::withoutGlobalScopes()
                    ->where('tenant_id', $tenant->id)
                    ->where('optigate_department_id', $portalId)
                    ->first()
                    ?? Department::withoutGlobalScopes()
                        ->where('tenant_id', $tenant->id)
                        ->where('kode_department', $kode)
                        ->first()
                    ?? new Department;

                $isNew = ! $record->exists;

                $portalHodId = $dept['hod']['id'] ?? $dept['hod_user_id'] ?? null;
                $portalManagerId = $dept['manager']['id'] ?? $dept['manager_user_id'] ?? null;

                $record->forceFill([
                    'tenant_id' => $tenant->id,
                    'optigate_department_id' => $portalId,
                    'kode_department' => $kode,
                    'nama_department' => $dept['name'] ?? null,
                    'hod_user_id' => ($portalHodId ? ($hodUserIds[(string) $portalHodId] ?? null) : null) ?? $record->hod_user_id,
                    'manager_user_id' => ($portalManagerId ? ($hodUserIds[(string) $portalManagerId] ?? null) : null) ?? $record->manager_user_id,
                    'is_active' => true,
                ])->save();

                $isNew ? $created++ : $updated++;
            }
        });

        $this->resolveDepartmentLeaders($tenant, $departments);

        $activeIds = $departments
            ->filter(fn (array $dept) => filled($dept['id'] ?? null))
            ->map(fn (array $dept) => (string) $dept['id'])
            ->values();

        $deactivated = 0;
        if ($activeIds->isNotEmpty()) {
            $deactivated = (int) Department::withoutGlobalScopes()
                ->where('tenant_id', $tenant->id)
                ->whereNotNull('optigate_department_id')
                ->whereNotIn('optigate_department_id', $activeIds->all())
                ->where('is_active', true)
                ->update(['is_active' => false]);
        }

        Tenant::query()->whereKey($tenant->id)->update([
            'last_department_synced_at' => now(),
        ]);

        return [
            'created' => $created,
            'updated' => $updated,
            'deactivated' => $deactivated,
            'total' => $departments->count(),
        ];
    }

    /**
     * Resolve HOD employee & user + manager user IDs after employees are synced.
     *
     * @param  Collection<int, array<string, mixed>>|null  $departments
     */
    public function resolveDepartmentLeaders(Tenant $tenant, ?Collection $departments = null): int
    {
        if (blank($tenant->optigate_company_id)) {
            return 0;
        }

        $departments ??= collect($this->gate->fetchDepartments($tenant->optigate_company_id));
        $hodUserIds = $this->portalUserMap($tenant);

        $portalPersonIds = $departments
            ->flatMap(fn (array $dept) => [
                $dept['hod']['id'] ?? $dept['hod_user_id'] ?? null,
                $dept['manager']['id'] ?? $dept['manager_user_id'] ?? null,
            ])
            ->filter(fn ($id) => filled($id))
            ->map(fn ($id) => (string) $id)
            ->unique()
            ->values();

        $employeeByPortalId = Employee::withoutGlobalScopes()
            ->where('tenant_id', $tenant->id)
            ->whereNotNull('optigate_user_id')
            ->whereIn('optigate_user_id', $portalPersonIds->all())
            ->get()
            ->keyBy(fn (Employee $employee) => (string) $employee->optigate_user_id);

        $updated = 0;

        foreach ($departments as $dept) {
            if (blank($dept['id'] ?? null)) {
                continue;
            }

            $departmentRecord = Department::withoutGlobalScopes()
                ->where('tenant_id', $tenant->id)
                ->where('optigate_department_id', (string) $dept['id'])
                ->first();

            if (! $departmentRecord) {
                continue;
            }

            $changes = [];

            $portalHodId = $dept['hod']['id'] ?? $dept['hod_user_id'] ?? null;
            if (filled($portalHodId)) {
                $hodEmployeeId = $employeeByPortalId->get((string) $portalHodId)?->id;
                if ($hodEmployeeId !== $departmentRecord->hod_employee_id) {
                    $changes['hod_employee_id'] = $hodEmployeeId;
                }

                $hodUserId = $hodUserIds[(string) $portalHodId] ?? null;
                if ($hodUserId !== null && $hodUserId !== $departmentRecord->hod_user_id) {
                    $changes['hod_user_id'] = $hodUserId;
                }
            }

            $portalManagerId = $dept['manager']['id'] ?? $dept['manager_user_id'] ?? null;
            if (filled($portalManagerId)) {
                $managerUserId = $hodUserIds[(string) $portalManagerId] ?? null;
                if ($managerUserId !== null && $managerUserId !== $departmentRecord->manager_user_id) {
                    $changes['manager_user_id'] = $managerUserId;
                }
            }

            if ($changes !== []) {
                Department::withoutGlobalScopes()
                    ->where('id', $departmentRecord->id)
                    ->update($changes);
                $updated++;
            }

            if (filled($portalHodId)) {
                $hodEmployee = $employeeByPortalId->get((string) $portalHodId);
                if ($hodEmployee !== null) {
                    $hodUser = $hodEmployee->user;
                    if ($hodUser !== null) {
                        $this->structuralAuthority->syncStructuralRolesForUser($hodUser, $hodEmployee);
                    }
                }
            }
        }

        return $updated;
    }

    /**
     * @return array{created: int, updated: int, deactivated: int, total: int}
     */
    public function syncDivisionsForTenant(Tenant $tenant, bool $dryRun = false): array
    {
        if (blank($tenant->optigate_company_id)) {
            return ['created' => 0, 'updated' => 0, 'deactivated' => 0, 'total' => 0];
        }

        $divisions = collect($this->gate->fetchDivisions($tenant->optigate_company_id));

        if ($dryRun) {
            return ['created' => 0, 'updated' => 0, 'deactivated' => 0, 'total' => $divisions->count()];
        }

        $departmentsByPortalId = Department::withoutGlobalScopes()
            ->where('tenant_id', $tenant->id)
            ->whereNotNull('optigate_department_id')
            ->get()
            ->keyBy(fn (Department $department) => (string) $department->optigate_department_id);

        $created = 0;
        $updated = 0;

        DB::transaction(function () use ($tenant, $divisions, $departmentsByPortalId, &$created, &$updated): void {
            foreach ($divisions as $div) {
                if (blank($div['id'] ?? null)) {
                    continue;
                }

                $portalDepartmentId = $div['department_id'] ?? null;
                $localDepartmentId = filled($portalDepartmentId)
                    ? $departmentsByPortalId->get((string) $portalDepartmentId)?->getKey()
                    : null;

                $record = Division::withoutGlobalScopes()->firstOrNew([
                    'tenant_id' => $tenant->id,
                    'optigate_division_id' => (string) $div['id'],
                ]);

                $isNew = ! $record->exists;

                $record->forceFill([
                    'tenant_id' => $tenant->id,
                    'optigate_division_id' => (string) $div['id'],
                    'department_id' => $localDepartmentId,
                    'kode_division' => $div['code'] ?? null,
                    'nama_division' => $div['name'] ?? null,
                    'is_direct' => array_key_exists('is_direct', $div) ? (bool) $div['is_direct'] : false,
                    'is_active' => true,
                ])->save();

                $isNew ? $created++ : $updated++;
            }
        });

        $activeIds = $divisions
            ->filter(fn (array $div) => filled($div['id'] ?? null))
            ->map(fn (array $div) => (string) $div['id'])
            ->values();

        $deactivated = 0;
        if ($activeIds->isNotEmpty()) {
            $deactivated = (int) Division::withoutGlobalScopes()
                ->where('tenant_id', $tenant->id)
                ->whereNotNull('optigate_division_id')
                ->whereNotIn('optigate_division_id', $activeIds->all())
                ->where('is_active', true)
                ->update(['is_active' => false]);
        }

        Tenant::query()->whereKey($tenant->id)->update([
            'last_division_synced_at' => now(),
        ]);

        return [
            'created' => $created,
            'updated' => $updated,
            'deactivated' => $deactivated,
            'total' => $divisions->count(),
        ];
    }

    /**
     * 2-pass upsert agar parent_position_id selalu terisi meskipun urutan API acak.
     *
     * @return array{created: int, updated: int, deactivated: int, total: int}
     */
    public function syncPositionsForTenant(Tenant $tenant, bool $dryRun = false): array
    {
        if (blank($tenant->optigate_company_id)) {
            return ['created' => 0, 'updated' => 0, 'deactivated' => 0, 'total' => 0];
        }

        $positions = collect($this->gate->fetchPositions($tenant->optigate_company_id));

        if ($dryRun) {
            return ['created' => 0, 'updated' => 0, 'deactivated' => 0, 'total' => $positions->count()];
        }

        $departmentsByPortalId = Department::withoutGlobalScopes()
            ->where('tenant_id', $tenant->id)
            ->whereNotNull('optigate_department_id')
            ->get()
            ->keyBy(fn (Department $d) => (string) $d->optigate_department_id);

        $divisionsByPortalId = Division::withoutGlobalScopes()
            ->where('tenant_id', $tenant->id)
            ->whereNotNull('optigate_division_id')
            ->get()
            ->keyBy(fn (Division $d) => (string) $d->optigate_division_id);

        $created = 0;
        $updated = 0;

        DB::transaction(function () use ($tenant, $positions, $departmentsByPortalId, $divisionsByPortalId, &$created, &$updated): void {
            /** @var array<string, Position> $localByPortalId */
            $localByPortalId = Position::withoutGlobalScopes()
                ->where('tenant_id', $tenant->id)
                ->whereNotNull('optigate_position_id')
                ->get()
                ->keyBy(fn (Position $p) => (string) $p->optigate_position_id)
                ->all();

            // Pass 1: create/update node jabatan
            foreach ($positions as $position) {
                if (blank($position['id'] ?? null)) {
                    continue;
                }

                $portalId = (string) $position['id'];
                $portalDepartmentId = $position['department_id'] ?? null;
                $portalDivisionId = $position['division_id'] ?? null;

                $isVacant = $position['is_vacant'] ?? true;
                if (! isset($position['is_vacant'])) {
                    $isVacant = ($position['users_count'] ?? $position['employees_count'] ?? 0) === 0;
                }

                $record = $localByPortalId[$portalId] ?? new Position;
                $isNew = ! $record->exists;

                $record->forceFill([
                    'tenant_id' => $tenant->id,
                    'optigate_position_id' => $portalId,
                    'nama_position' => $position['name'] ?? null,
                    'department_id' => $portalDepartmentId ? $departmentsByPortalId->get((string) $portalDepartmentId)?->getKey() : null,
                    'division_id' => $portalDivisionId ? $divisionsByPortalId->get((string) $portalDivisionId)?->getKey() : null,
                    'level' => $position['level'] ?? null,
                    'level_label' => $position['level_label'] ?? null,
                    'is_direct' => (bool) ($position['is_direct'] ?? false),
                    'is_vacant' => (bool) $isVacant,
                    'is_active' => true,
                ])->save();

                $localByPortalId[$portalId] = $record;
                $isNew ? $created++ : $updated++;
            }

            // Pass 2: link parent_position_id across full map
            foreach ($positions as $position) {
                if (blank($position['id'] ?? null)) {
                    continue;
                }

                $portalId = (string) $position['id'];
                $record = $localByPortalId[$portalId] ?? null;
                if (! $record) {
                    continue;
                }

                $portalParentId = $position['parent_position_id'] ?? null;
                $localParentId = filled($portalParentId)
                    ? ($localByPortalId[(string) $portalParentId]?->getKey() ?? null)
                    : null;

                if ($localParentId === $record->getKey()) {
                    $localParentId = null;
                }

                if ($record->parent_position_id !== $localParentId) {
                    $record->forceFill(['parent_position_id' => $localParentId])->save();
                }
            }
        });

        $activeIds = $positions
            ->filter(fn (array $pos) => filled($pos['id'] ?? null))
            ->map(fn (array $pos) => (string) $pos['id'])
            ->values();

        $deactivated = 0;
        if ($activeIds->isNotEmpty()) {
            $deactivated = (int) Position::withoutGlobalScopes()
                ->where('tenant_id', $tenant->id)
                ->whereNotNull('optigate_position_id')
                ->whereNotIn('optigate_position_id', $activeIds->all())
                ->where('is_active', true)
                ->update(['is_active' => false]);
        }

        Tenant::query()->whereKey($tenant->id)->update([
            'last_position_synced_at' => now(),
        ]);

        return [
            'created' => $created,
            'updated' => $updated,
            'deactivated' => $deactivated,
            'total' => $positions->count(),
        ];
    }

    /**
     * @return Collection<int, Tenant>
     */
    public function resolveTenants(?string $companyOrTenant = null): Collection
    {
        if (filled($companyOrTenant)) {
            $tenant = Tenant::query()
                ->where('id', $companyOrTenant)
                ->orWhere('code', $companyOrTenant)
                ->orWhere('optigate_company_id', $companyOrTenant)
                ->first();

            return collect($tenant ? [$tenant] : []);
        }

        return Tenant::query()
            ->whereNotNull('optigate_company_id')
            ->where('is_active', true)
            ->orderBy('name')
            ->get();
    }

    /**
     * @return array<string, int>
     */
    protected function portalUserMap(Tenant $tenant): array
    {
        return Employee::withoutGlobalScopes()
            ->where('tenant_id', $tenant->id)
            ->whereNotNull('optigate_user_id')
            ->whereHas('user')
            ->with('user:id,employee_id')
            ->get()
            ->filter(fn (Employee $employee) => $employee->user !== null)
            ->mapWithKeys(fn (Employee $employee) => [(string) $employee->optigate_user_id => (int) $employee->user->id])
            ->all();
    }

    /**
     * @param  Collection<int, array<string, mixed>>  $companies
     */
    private function deactivateMissingTenants(Collection $companies): int
    {
        $seenIds = $companies->pluck('id')->filter()->map(fn ($id) => (string) $id)->all();

        if ($seenIds === []) {
            return 0;
        }

        $missing = Tenant::query()
            ->whereNotNull('optigate_company_id')
            ->where('is_active', true)
            ->whereNotIn('optigate_company_id', $seenIds)
            ->get();

        foreach ($missing as $tenant) {
            $tenant->forceFill(['is_active' => false, 'deactivated_at' => now()])->save();
            Log::warning('Optigate tenant sync: tenant dinonaktifkan.', [
                'tenant_id' => $tenant->id,
                'optigate_company_id' => $tenant->optigate_company_id,
                'code' => $tenant->code,
            ]);
        }

        return $missing->count();
    }
}
