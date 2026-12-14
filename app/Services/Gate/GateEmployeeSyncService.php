<?php

namespace App\Services\Gate;

use App\Models\Department;
use App\Models\Division;
use App\Models\Employee;
use App\Models\GateSyncSetting;
use App\Models\Position;
use App\Models\Tenant;
use App\Models\User;
use App\Services\LoginProvisioningService;
use App\Services\StructuralAuthorityResolver;
use Illuminate\Contracts\Cache\LockTimeoutException;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use RuntimeException;

class GateEmployeeSyncService
{
    public function __construct(
        private GateClient $gate,
        private GateMasterSyncService $masterSync,
        private LoginProvisioningService $provisioning,
        private StructuralAuthorityResolver $structuralAuthority,
    ) {}

    /**
     * Tarik & sinkronkan karyawan dari OptiGate REST API ke tabel `employees`,
     * auto-provisi akun SSO tertaut bagi karyawan ber-email valid (password acak
     * 64 karakter + role default `karyawan`), dan perbarui profil akun tertaut.
     *
     * @return array{baru: list<string>, diperbarui: list<string>, dilewati: int, nonaktif: int, gagal: list<string>}
     */
    public function sync(
        ?string $companyOrTenant = null,
        ?string $departmentGateId = null,
        bool $dryRun = false,
        ?int $limit = null,
        ?int $grace = null,
    ): array {
        try {
            return Cache::lock('gate-sync-employees', 300)->block(
                10,
                fn () => $this->runSync($companyOrTenant, $departmentGateId, $dryRun, $limit, $grace),
            );
        } catch (LockTimeoutException) {
            throw new RuntimeException('Sinkronisasi karyawan Gate sedang berjalan di proses lain. Coba lagi sebentar lagi.');
        }
    }

    /**
     * @return array{baru: list<string>, diperbarui: list<string>, dilewati: int, nonaktif: int, gagal: list<string>}
     */
    private function runSync(
        ?string $companyOrTenant,
        ?string $departmentGateId,
        bool $dryRun,
        ?int $limit,
        ?int $grace,
    ): array {
        $graceThreshold = max(1, $grace ?? (GateSyncSetting::current()->grace_miss_count ?: 2));
        $tenants = $this->masterSync->resolveTenants($companyOrTenant);

        $summary = [
            'baru' => [],
            'diperbarui' => [],
            'dilewati' => 0,
            'nonaktif' => 0,
            'gagal' => [],
        ];

        $remainingLimit = $limit;

        foreach ($tenants as $tenant) {
            if (blank($tenant->optigate_company_id)) {
                continue;
            }

            if ($remainingLimit !== null && $remainingLimit <= 0) {
                break;
            }

            $filter = array_filter([
                'company_id' => $tenant->optigate_company_id,
                'department_id' => $departmentGateId,
                'with' => 'position.department,position.division',
            ], fn ($value) => $value !== null && $value !== '');

            try {
                $rows = $this->gate->fetchUsers($filter);
            } catch (\Throwable $e) {
                report($e);
                $summary['gagal'][] = "{$tenant->name}: ".$e->getMessage();

                continue;
            }

            if ($remainingLimit !== null) {
                $rows = array_slice($rows, 0, $remainingLimit);
                $remainingLimit -= count($rows);
            }

            $maps = $this->buildTenantOrgMaps($tenant);
            $seenPortalIds = [];

            foreach ($rows as $row) {
                $portalId = isset($row['id']) ? (string) $row['id'] : null;
                $name = trim((string) ($row['name'] ?? ''));

                if (! $portalId || $name === '') {
                    $summary['dilewati']++;

                    continue;
                }

                $seenPortalIds[] = $portalId;

                if ($dryRun) {
                    $exists = Employee::withoutGlobalScopes()
                        ->where('tenant_id', $tenant->id)
                        ->where('optigate_user_id', $portalId)
                        ->exists();

                    $label = $name.(filled($row['nik'] ?? null) ? " ({$row['nik']})" : '');
                    $summary[$exists ? 'diperbarui' : 'baru'][] = $label;

                    continue;
                }

                try {
                    $status = $this->upsertEmployeeForTenant($tenant, $row, $maps);
                    $label = $name.(filled($row['nik'] ?? null) ? " ({$row['nik']})" : '');
                    $summary[$status][] = $label;
                } catch (\Throwable $e) {
                    report($e);
                    $summary['gagal'][] = "{$name}: ".$e->getMessage();
                }
            }

            if (! $dryRun) {
                if (blank($departmentGateId) && $limit === null && $seenPortalIds !== []) {
                    $summary['nonaktif'] += $this->markMissingEmployees($tenant, $seenPortalIds, $graceThreshold);
                }

                $this->masterSync->resolveDepartmentLeaders($tenant);

                Tenant::query()->whereKey($tenant->id)->update([
                    'last_employee_synced_at' => now(),
                ]);
            }
        }

        return $summary;
    }

    /**
     * Sinkronisasi satu baris karyawan dari API Gate (dipakai saat login SSO & JIT).
     *
     * @param  array<string, mixed>  $row
     */
    public function syncOneFromGateRow(array $row, ?Tenant $fallbackTenant = null, bool $provisionUser = false): ?Employee
    {
        $tenant = $this->resolveTenantFromRow($row) ?? $fallbackTenant;

        if (! $tenant) {
            return null;
        }

        $maps = $this->buildTenantOrgMaps($tenant);
        $this->upsertEmployeeForTenant($tenant, $row, $maps, $provisionUser);

        $portalId = isset($row['id']) ? (string) $row['id'] : null;

        if (! $portalId) {
            return null;
        }

        return Employee::withoutGlobalScopes()
            ->where('tenant_id', $tenant->id)
            ->where('optigate_user_id', $portalId)
            ->first();
    }

    /**
     * @param  array<string, mixed>  $row
     * @param  array{departments: \Illuminate\Support\Collection<string, Department>, divisions: \Illuminate\Support\Collection<string, Division>, positions: \Illuminate\Support\Collection<string, Position>}  $maps
     * @return 'baru'|'diperbarui'
     */
    private function upsertEmployeeForTenant(Tenant $tenant, array $row, array $maps, bool $provisionUser = true): string
    {
        return DB::transaction(function () use ($tenant, $row, $maps, $provisionUser): string {
            $portalId = (string) $row['id'];
            $nik = filled($row['nik'] ?? null) ? trim((string) $row['nik']) : null;
            $name = trim((string) ($row['name'] ?? ''));
            $email = filled($row['email'] ?? null) ? trim((string) $row['email']) : null;

            $employee = Employee::withoutGlobalScopes()
                ->where('tenant_id', $tenant->id)
                ->where('optigate_user_id', $portalId)
                ->first();

            if (! $employee && $nik !== null) {
                $employee = Employee::withoutGlobalScopes()
                    ->where('tenant_id', $tenant->id)
                    ->where('nik_employee', $nik)
                    ->whereNull('optigate_user_id')
                    ->first();
            }

            $isNew = $employee === null;
            $employee ??= new Employee;

            $posPayload = is_array($row['position'] ?? null) ? $row['position'] : [];
            $portalPosId = $row['position_id'] ?? $posPayload['id'] ?? null;
            $localPosition = filled($portalPosId)
                ? $maps['positions']->get((string) $portalPosId)
                : null;

            $portalDeptId = $row['department_id'] ?? $posPayload['department']['id'] ?? $posPayload['department_id'] ?? null;
            $departmentId = filled($portalDeptId)
                ? ($maps['departments']->get((string) $portalDeptId)?->getKey() ?? $localPosition?->department_id)
                : $localPosition?->department_id;

            $portalDivId = $row['division_id'] ?? $posPayload['division']['id'] ?? $posPayload['division_id'] ?? null;
            $divisionId = filled($portalDivId)
                ? ($maps['divisions']->get((string) $portalDivId)?->getKey() ?? $localPosition?->division_id)
                : $localPosition?->division_id;

            $isActive = array_key_exists('is_active', $row)
                ? (bool) $row['is_active']
                : ($employee->exists ? (bool) $employee->is_active : true);

            $resolvedPhoto = $this->resolvePhotoUrl($row);
            $existingPhoto = ($employee->photo_url && ! $this->isSessionGatedGateMediaUrl($employee->photo_url))
                ? $employee->photo_url
                : null;
            $photoUrl = $resolvedPhoto ?? $existingPhoto;

            $employee->forceFill([
                'tenant_id' => $tenant->id,
                'optigate_user_id' => $portalId,
                'nik_employee' => $nik ?? $employee->nik_employee,
                'nama_employee' => $name,
                'email' => $email ?? $employee->email,
                'number' => $row['whatsapp_number'] ?? $employee->number,
                'photo_url' => $photoUrl,
                'last_login_ip' => $row['last_login_ip'] ?? $employee->last_login_ip,
                'department_id' => $departmentId,
                'position_id' => $localPosition?->getKey(),
                'division_id' => $divisionId,
                'is_active' => $isActive,
                'gate_synced_at' => now(),
                'gate_miss_count' => 0,
            ])->save();

            if ($provisionUser) {
                $this->provisionUserForEmployee($employee);
            } else {
                $this->refreshLinkedUser($employee, $email, $isActive);
            }

            return $isNew ? 'baru' : 'diperbarui';
        });
    }

    /**
     * Pastikan karyawan yang ber-email valid memiliki akun `users` tertaut
     * (`auth_provider = 'sso'`, password acak 64 karakter, role default `karyawan`).
     * Aman dipanggil berulang: peran yang sudah ditetapkan admin tidak tertimpa.
     *
     * @return array{status: 'created'|'linked'|'updated'|'skipped', user: ?User, reason?: string}
     */
    public function provisionUserForEmployee(Employee $employee): array
    {
        $user = User::query()
            ->where('employee_id', $employee->getKey())
            ->first()
            ?? (filled($employee->optigate_user_id)
                ? User::query()->where('optigate_user_id', $employee->optigate_user_id)->first()
                : null);

        if ($user) {
            $this->refreshLinkedUser($employee, $employee->email, (bool) $employee->is_active);
            $fresh = $user->fresh();
            if ($fresh) {
                $this->provisioning->provision($fresh, assignEmployeeDefaultRole: true);
            }

            return ['status' => 'updated', 'user' => $user->fresh()];
        }

        $email = trim((string) ($employee->email ?? ''));
        if ($email === '' || ! filter_var($email, FILTER_VALIDATE_EMAIL)) {
            return ['status' => 'skipped', 'user' => null, 'reason' => 'invalid_email'];
        }

        $existing = User::query()
            ->whereRaw('LOWER(email) = LOWER(?)', [$email])
            ->first();

        if ($existing) {
            if ($existing->employee_id !== null && (string) $existing->employee_id !== (string) $employee->getKey()) {
                Log::warning('Gate auto-provision dilewati: email sudah tertaut ke karyawan lain.', [
                    'employee_id' => $employee->getKey(),
                    'user_id' => $existing->getKey(),
                    'email' => $email,
                ]);

                return ['status' => 'skipped', 'user' => null, 'reason' => 'email_conflict'];
            }

            if ($existing->isSuperAdmin()) {
                $updates = [
                    'gate_synced_at' => now(),
                ];
                if ($existing->employee_id === null) {
                    $updates['employee_id'] = $employee->getKey();
                }
                if ($existing->optigate_user_id === null && filled($employee->optigate_user_id)) {
                    $updates['optigate_user_id'] = $employee->optigate_user_id;
                }
                $existing->forceFill($updates)->save();

                return ['status' => 'linked', 'user' => $existing->fresh()];
            }

            if ($existing->auth_provider === 'local' && ! $existing->sso_id) {
                Log::warning('Gate auto-provision dilewati: email milik akun lokal break-glass.', [
                    'employee_id' => $employee->getKey(),
                    'user_id' => $existing->getKey(),
                    'email' => $email,
                ]);

                return ['status' => 'skipped', 'user' => null, 'reason' => 'local_account_conflict'];
            }

            $existing->forceFill([
                'employee_id' => $employee->getKey(),
                'optigate_user_id' => $existing->optigate_user_id ?: $employee->optigate_user_id,
                'tenant_id' => $employee->tenant_id,
                'name' => $employee->nama_employee,
                'phone' => filled($existing->phone) ? $existing->phone : $employee->number,
                'is_active' => (bool) $employee->is_active,
                'gate_synced_at' => now(),
            ])->save();

            $this->provisioning->provision($existing, assignEmployeeDefaultRole: true);
            $freshLinked = $existing->fresh();
            if ($freshLinked) {
                $this->structuralAuthority->syncStructuralRolesForUser($freshLinked, $employee);
            }

            return ['status' => 'linked', 'user' => $existing->fresh()];
        }

        $user = User::create([
            'name' => $employee->nama_employee,
            'email' => mb_strtolower($email),
            'phone' => $employee->number,
            'optigate_user_id' => $employee->optigate_user_id,
            'auth_provider' => 'sso',
            'password' => Hash::make(Str::random(64)),
            'email_verified_at' => now(),
            'employee_id' => $employee->getKey(),
            'tenant_id' => $employee->tenant_id,
            'is_active' => (bool) $employee->is_active,
            'gate_synced_at' => now(),
        ]);

        $this->provisioning->provision($user, assignEmployeeDefaultRole: true);
        $this->structuralAuthority->syncStructuralRolesForUser($user->fresh() ?? $user, $employee);

        return ['status' => 'created', 'user' => $user->fresh()];
    }

    /**
     * Perbarui profil dasar & status akun `users` yang sudah tertaut dengan employee ini.
     */
    private function refreshLinkedUser(Employee $employee, ?string $email, bool $isEmployeeActive): void
    {
        $user = User::query()
            ->where('employee_id', $employee->getKey())
            ->first()
            ?? (filled($employee->optigate_user_id)
                ? User::query()->where('optigate_user_id', $employee->optigate_user_id)->first()
                : null);

        if (! $user) {
            return;
        }

        $updates = [
            'name' => $employee->nama_employee,
            'optigate_user_id' => $employee->optigate_user_id,
            'gate_synced_at' => now(),
        ];

        if ($user->employee_id === null) {
            $updates['employee_id'] = $employee->getKey();
        }

        if (! $user->isSuperAdmin() && filled($employee->tenant_id) && $user->tenant_id !== $employee->tenant_id) {
            $updates['tenant_id'] = $employee->tenant_id;
        }

        if (filled($employee->number) && blank($user->phone)) {
            $updates['phone'] = $employee->number;
        }

        if ($email && strcasecmp($user->email, $email) !== 0) {
            $emailTaken = User::query()
                ->whereRaw('LOWER(email) = LOWER(?)', [$email])
                ->whereKeyNot($user->getKey())
                ->exists();

            if (! $emailTaken) {
                $updates['email'] = $email;
            }
        }

        if (! $user->isSuperAdmin()) {
            $updates['is_active'] = $isEmployeeActive;
        }

        $user->forceFill($updates)->save();
    }

    /**
     * @param  list<string>  $seenPortalIds
     */
    private function markMissingEmployees(Tenant $tenant, array $seenPortalIds, int $graceThreshold): int
    {
        $totalSynced = Employee::withoutGlobalScopes()
            ->where('tenant_id', $tenant->id)
            ->whereNotNull('optigate_user_id')
            ->where('is_active', true)
            ->count();

        if ($totalSynced === 0) {
            return 0;
        }

        $maxDeactivate = max(1, (int) ceil($totalSynced * 0.2));
        $deactivatedCount = 0;
        $limitExceeded = false;

        Employee::withoutGlobalScopes()
            ->where('tenant_id', $tenant->id)
            ->whereNotNull('optigate_user_id')
            ->whereNotIn('optigate_user_id', $seenPortalIds)
            ->where('is_active', true)
            ->chunkById(200, function ($employees) use ($graceThreshold, $maxDeactivate, &$deactivatedCount, &$limitExceeded): void {
                foreach ($employees as $employee) {
                    $missCount = (int) $employee->gate_miss_count + 1;
                    $shouldDeactivate = $missCount >= $graceThreshold;

                    if ($shouldDeactivate && $deactivatedCount >= $maxDeactivate) {
                        $limitExceeded = true;

                        continue;
                    }

                    $employee->forceFill([
                        'gate_miss_count' => $missCount,
                        'gate_synced_at' => now(),
                        'is_active' => $shouldDeactivate ? false : true,
                    ])->save();

                    if ($shouldDeactivate) {
                        $deactivatedCount++;
                        $linkedUser = User::query()->where('employee_id', $employee->getKey())->first();
                        if ($linkedUser && ! $linkedUser->isSuperAdmin()) {
                            $linkedUser->forceFill(['is_active' => false])->save();
                        }
                    }
                }
            });

        if ($limitExceeded) {
            Log::warning('GATE tandaiHilang melebihi batas aman 20% per run; deaktivasi selebihnya ditahan.', [
                'tenant_id' => $tenant->id,
                'deactivated' => $deactivatedCount,
                'limit' => $maxDeactivate,
            ]);
        }

        return $deactivatedCount;
    }

    /**
     * @return array{departments: \Illuminate\Support\Collection<string, Department>, divisions: \Illuminate\Support\Collection<string, Division>, positions: \Illuminate\Support\Collection<string, Position>}
     */
    private function buildTenantOrgMaps(Tenant $tenant): array
    {
        return [
            'departments' => Department::withoutGlobalScopes()
                ->where('tenant_id', $tenant->id)
                ->whereNotNull('optigate_department_id')
                ->get()
                ->keyBy(fn (Department $d) => (string) $d->optigate_department_id),
            'divisions' => Division::withoutGlobalScopes()
                ->where('tenant_id', $tenant->id)
                ->whereNotNull('optigate_division_id')
                ->get()
                ->keyBy(fn (Division $d) => (string) $d->optigate_division_id),
            'positions' => Position::withoutGlobalScopes()
                ->where('tenant_id', $tenant->id)
                ->whereNotNull('optigate_position_id')
                ->get()
                ->keyBy(fn (Position $p) => (string) $p->optigate_position_id),
        ];
    }

    /**
     * @param  array<string, mixed>  $row
     */
    private function resolveTenantFromRow(array $row): ?Tenant
    {
        $pos = is_array($row['position'] ?? null) ? $row['position'] : [];
        $dept = is_array($pos['department'] ?? null) ? $pos['department'] : [];

        $companyId = $row['company_id']
            ?? $pos['company_id']
            ?? $dept['company_id']
            ?? $dept['company']['id']
            ?? null;

        if (filled($companyId)) {
            $tenant = Tenant::query()->where('optigate_company_id', (string) $companyId)->first();
            if ($tenant) {
                return $tenant;
            }
        }

        $positionId = $row['position_id'] ?? $pos['id'] ?? null;
        if (filled($positionId)) {
            $position = Position::withoutGlobalScopes()->where('optigate_position_id', (string) $positionId)->first();
            if ($position) {
                return Tenant::query()->find($position->tenant_id);
            }
        }

        $departmentId = $row['department_id'] ?? $dept['id'] ?? $pos['department_id'] ?? null;
        if (filled($departmentId)) {
            $department = Department::withoutGlobalScopes()->where('optigate_department_id', (string) $departmentId)->first();
            if ($department) {
                return Tenant::query()->find($department->tenant_id);
            }
        }

        return null;
    }

    /**
     * @param  array<string, mixed>  $row
     */
    private function resolvePhotoUrl(array $row): ?string
    {
        $photoUrl = $this->normalizePhotoUrl($row['photo_url'] ?? null);
        $photo = $this->normalizePhotoUrl($row['photo'] ?? null);

        // OptiGate wraps external photos behind /media/user-photo/{uuid} which
        // requires a Gate browser session (302 -> /login). Prefer a direct public
        // photo_url (e.g. cdn.appdutamall.com), then direct external photo URL
        // (e.g. app.govindogroup.com), and avoid storing session-gated Gate URLs.
        if ($photoUrl !== null && ! $this->isSessionGatedGateMediaUrl($photoUrl)) {
            return $photoUrl;
        }

        if ($photo !== null) {
            return $photo;
        }

        return ($photoUrl !== null && ! $this->isSessionGatedGateMediaUrl($photoUrl))
            ? $photoUrl
            : null;
    }

    private function isSessionGatedGateMediaUrl(string $url): bool
    {
        return (bool) preg_match('#/media/user-photo/#i', $url);
    }

    private function normalizePhotoUrl(mixed $url): ?string
    {
        $clean = trim((string) $url);
        if ($clean === '' || strlen($clean) > 500) {
            return null;
        }

        return preg_match('#^https?://#i', $clean) ? $clean : null;
    }
}
