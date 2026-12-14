<?php

namespace App\Services;

use App\Models\AuditEvent;
use App\Models\Department;
use App\Models\Employee;
use App\Models\Position;
use App\Models\Role;
use App\Models\User;
use Illuminate\Support\Collection;

/**
 * Resolusi otoritas struktural berbasis organisasi OptiGate (`1A`):
 * - Kepala Departemen (`departments.hod_employee_id` / `hod_user_id` / `manager_user_id`)
 * - Supervisor / Leader yang memiliki posisi bawahan (`positions.parent_position_id`)
 * - Admin Departemen (`positions.nama_position` mengandung Admin / Administration / Administrasi)
 *
 * Dipakai ganda:
 * 1. Pengakuan langsung pada alur notifikasi, visibilitas, & aksi penerimaan WO
 *    meskipun user masih memegang role default `karyawan`.
 * 2. Auto-bootstrap role Spatie secara non-destruktif saat sync OptiGate & command
 *    `app:sync-structural-roles` (tanpa menimpa customisasi manual Super Admin).
 */
class StructuralAuthorityResolver
{
    private const ADMIN_POSITION_REGEX = '/\b(admin|administration|administrasi|tata\s+usaha)\b/i';

    public function isDepartmentHod(Employee $employee, ?Department $department = null): bool
    {
        $userId = $employee->user()->value('id');

        $query = Department::withoutGlobalScope('tenant')
            ->where('tenant_id', $employee->tenant_id)
            ->where('is_active', true);

        if ($department !== null) {
            $query->whereKey($department->getKey());
        }

        return $query->where(function ($q) use ($employee, $userId): void {
            $q->where('hod_employee_id', $employee->getKey());

            if ($userId !== null) {
                $q->orWhere('hod_user_id', $userId)
                    ->orWhere('manager_user_id', $userId);
            }
        })->exists();
    }

    public function isSupervisoryPosition(Employee $employee): bool
    {
        if ($employee->position_id === null) {
            return false;
        }

        return Position::withoutGlobalScope('tenant')
            ->where('tenant_id', $employee->tenant_id)
            ->where('parent_position_id', $employee->position_id)
            ->exists();
    }

    public function isAdminPosition(Employee $employee): bool
    {
        if ($employee->position_id === null) {
            return false;
        }

        $position = Position::withoutGlobalScope('tenant')
            ->where('tenant_id', $employee->tenant_id)
            ->find($employee->position_id);

        if ($position === null) {
            return false;
        }

        return preg_match(self::ADMIN_POSITION_REGEX, (string) $position->nama_position) === 1;
    }

    public function isStructuralOriginApprover(User $user): bool
    {
        if ($user->isSuperAdmin()) {
            return true;
        }

        if ($user->hasAnyRole([
            'hod',
            'team_leader',
            'general_manager',
            'deputy_general_manager',
            'admin_tenant',
        ])) {
            return true;
        }

        if ($user->employee_id === null) {
            return false;
        }

        $employee = Employee::withoutGlobalScope('tenant')->find($user->employee_id);

        if ($employee === null || $employee->isBanned() || ! $employee->is_active) {
            return false;
        }

        return $this->isDepartmentHod($employee) || $this->isSupervisoryPosition($employee);
    }

    /**
     * Simpulkan role Spatie dasar dari posisi struktural karyawan.
     *
     * @return list<string>
     */
    public function inferStructuralRoles(Employee $employee): array
    {
        if ($this->isDepartmentHod($employee)) {
            return ['hod'];
        }

        if ($this->isSupervisoryPosition($employee)) {
            return ['team_leader'];
        }

        if ($this->isAdminPosition($employee)) {
            return ['staf_admin_dept'];
        }

        return [];
    }

    /**
     * Cek apakah Super Admin pernah mengkustomisasi role karyawan ini secara manual.
     */
    public function hasManualRoleOverride(Employee $employee): bool
    {
        return AuditEvent::query()
            ->where('action', 'akun.roles.sync')
            ->where('subject_type', Employee::class)
            ->where('subject_id', $employee->getKey())
            ->exists();
    }

    /**
     * Tambahkan role struktural secara non-destruktif (hanya menambah role yang
     * belum dimiliki; tidak pernah mencabut role existing; melewati karyawan yang
     * sudah di-custom manual lewat AuditEvent `akun.roles.sync`).
     *
     * @return list<string> Role yang baru ditambahkan
     */
    public function syncStructuralRolesForUser(User $user, ?Employee $employee = null, bool $force = false): array
    {
        if ($user->isSuperAdmin() || $user->is_active === false) {
            return [];
        }

        $employee ??= $user->employee_id !== null
            ? Employee::withoutGlobalScope('tenant')->find($user->employee_id)
            : null;

        if ($employee === null || ! $employee->is_active || $employee->isBanned()) {
            return [];
        }

        if (! $force && $this->hasManualRoleOverride($employee)) {
            return [];
        }

        $inferred = $this->inferStructuralRoles($employee);
        if ($inferred === []) {
            return [];
        }

        $existingCatalog = Role::query()
            ->where('guard_name', 'web')
            ->whereIn('name', $inferred)
            ->pluck('name')
            ->all();

        $missing = array_values(array_filter(
            $existingCatalog,
            fn (string $roleName): bool => ! $user->hasRole($roleName),
        ));

        if ($missing === []) {
            return [];
        }

        $user->assignRole($missing);

        return $missing;
    }

    /**
     * Kumpulan User penangan struktural di unit tujuan (SPV/Leader ber-bawahan
     * + staf posisi Administration/Admin) sebagai pengaman jika role Spatie belum terpasang.
     *
     * @return Collection<int, User>
     */
    public function structuralTargetHandlerUsers(
        string $targetTenantId,
        ?Department $department,
        ?string $targetDivisionId = null,
    ): Collection {
        if ($department === null && $targetDivisionId === null) {
            return collect();
        }

        $parentPositionIds = Position::withoutGlobalScope('tenant')
            ->where('tenant_id', $targetTenantId)
            ->whereNotNull('parent_position_id')
            ->pluck('parent_position_id')
            ->filter()
            ->unique()
            ->values()
            ->all();

        $adminPositionIds = Position::withoutGlobalScope('tenant')
            ->where('tenant_id', $targetTenantId)
            ->get(['id', 'nama_position'])
            ->filter(fn (Position $p): bool => preg_match(self::ADMIN_POSITION_REGEX, (string) $p->nama_position) === 1)
            ->pluck('id')
            ->all();

        $handlerPositionIds = array_values(array_unique(array_merge($parentPositionIds, $adminPositionIds)));

        if ($handlerPositionIds === []) {
            return collect();
        }

        $employees = Employee::withoutGlobalScope('tenant')
            ->with('user')
            ->where('tenant_id', $targetTenantId)
            ->where('is_active', true)
            ->whereNull('banned_at')
            ->whereIn('position_id', $handlerPositionIds)
            ->where(function ($q) use ($department, $targetDivisionId): void {
                if ($department !== null) {
                    $q->where('department_id', $department->getKey());

                    if ($targetDivisionId !== null) {
                        $q->where(function ($sub) use ($targetDivisionId): void {
                            $sub->where('division_id', $targetDivisionId)
                                ->orWhereNull('division_id');
                        });
                    }
                } elseif ($targetDivisionId !== null) {
                    $q->where('division_id', $targetDivisionId);
                }
            })
            ->get();

        return $employees
            ->map(fn (Employee $employee): ?User => $employee->user)
            ->filter()
            ->values();
    }
}
