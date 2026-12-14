<?php

namespace App\Services;

use App\Models\Department;
use App\Models\Employee;
use App\Models\User;
use App\Models\WorkOrder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Log;

class HodNotificationResolver
{
    public function __construct(
        private StructuralAuthorityResolver $structuralAuthority,
    ) {}
    /**
     * Penerima notifikasi unit tujuan untuk sebuah WO (mendukung lintas Unit Bisnis,
     * departemen, maupun divisi independen tanpa departemen):
     * - hod_user_id, manager_user_id, hod_employee_id->user
     * - User ber-role `hod` / `staf_admin_dept` / `team_leader` di unit tujuan
     * - Fallback terakhir: `admin_tenant` / `general_manager` / `deputy_general_manager`
     *   / `is_super_admin` di cabang tujuan + log kritikal.
     *
     * @return Collection<int, User>
     */
    public function resolveForWorkOrder(WorkOrder $workOrder): Collection
    {
        $targetTenantId = $workOrder->target_tenant_id ?: $workOrder->tenant_id;
        $recipients = collect();

        $department = $workOrder->target_department_id
            ? ($workOrder->relationLoaded('targetDepartment')
                ? $workOrder->targetDepartment
                : Department::withoutGlobalScope('tenant')->find($workOrder->target_department_id))
            : null;

        if ($department !== null) {
            $recipients = $recipients
                ->merge($this->usersById($department->hod_user_id))
                ->merge($this->usersById($department->manager_user_id));

            if ($department->hod_employee_id !== null) {
                $hodEmpUser = Employee::withoutGlobalScope('tenant')
                    ->with('user')
                    ->find($department->hod_employee_id)
                    ?->user;

                if ($hodEmpUser !== null) {
                    $recipients->push($hodEmpUser);
                }
            }

            // Role `hod` selalu ikut untuk departemen tujuan.
            $deptHods = User::query()
                ->whereHas('employee', fn ($q) => $q->withoutGlobalScope('tenant')
                    ->where('tenant_id', $targetTenantId)
                    ->where('department_id', $department->getKey())
                    ->whereNull('banned_at'))
                ->whereHas('roles', fn ($q) => $q->where('name', 'hod'))
                ->get();

            $recipients = $recipients->merge($deptHods);

            // Admin dept & Team Leader unit tujuan (saring ke divisi tujuan bila
            // WO spesifik divisi, atau staf admin level departemen tanpa divisi).
            $handlers = User::query()
                ->whereHas('employee', function ($q) use ($targetTenantId, $department, $workOrder): void {
                    $q->withoutGlobalScope('tenant')
                        ->where('tenant_id', $targetTenantId)
                        ->where('department_id', $department->getKey())
                        ->whereNull('banned_at');

                    if ($workOrder->target_division_id !== null) {
                        $q->where(function ($sub) use ($workOrder): void {
                            $sub->where('division_id', $workOrder->target_division_id)
                                ->orWhereNull('division_id');
                        });
                    }
                })
                ->whereHas('roles', fn ($q) => $q->whereIn('name', ['staf_admin_dept', 'team_leader']))
                ->get();

            $recipients = $recipients->merge($handlers);
        } elseif ($workOrder->target_division_id !== null) {
            // Divisi independen (tanpa departemen induk, mis. Asset / Sekretaris)
            $divHandlers = User::query()
                ->whereHas('employee', fn ($q) => $q->withoutGlobalScope('tenant')
                    ->where('tenant_id', $targetTenantId)
                    ->where('division_id', $workOrder->target_division_id)
                    ->whereNull('banned_at'))
                ->whereHas('roles', fn ($q) => $q->whereIn('name', ['hod', 'staf_admin_dept', 'team_leader']))
                ->get();

            $recipients = $recipients->merge($divHandlers);
        }

        // Pengaman struktural (1A): SPV/Leader ber-bawahan & Admin Dept di unit
        // tujuan tetap menerima notifikasi walaupun role Spatie masih `karyawan`.
        $recipients = $recipients->merge(
            $this->structuralAuthority->structuralTargetHandlerUsers(
                $targetTenantId,
                $department,
                $workOrder->target_division_id,
            ),
        );

        if ($recipients->isEmpty()) {
            $recipients = $this->branchFallback($targetTenantId);

            Log::critical('Fallback HOD: tidak ada penerima notifikasi untuk unit tujuan.', [
                'work_order_id' => $workOrder->getKey(),
                'department_id' => $workOrder->target_department_id,
                'division_id' => $workOrder->target_division_id,
                'target_tenant_id' => $targetTenantId,
            ]);
        }

        return $recipients->filter(fn (User $u) => $u->is_active !== false)->unique('id')->values();
    }

    /**
     * Backward-compatible resolver berbasis Department saja (dipakai ExtendRequest / eskalasi).
     *
     * @return Collection<int, User>
     */
    public function resolve(?Department $department): Collection
    {
        if ($department === null) {
            return collect();
        }

        $recipients = collect()
            ->merge($this->usersById($department->hod_user_id))
            ->merge($this->usersById($department->manager_user_id));

        if ($recipients->isEmpty() && $department->hod_employee_id !== null) {
            $hodEmpUser = Employee::withoutGlobalScope('tenant')
                ->with('user')
                ->find($department->hod_employee_id)
                ?->user;

            if ($hodEmpUser !== null) {
                $recipients->push($hodEmpUser);
            }
        }

        if ($recipients->isEmpty()) {
            $recipients = User::query()
                ->whereHas('employee', fn ($query) => $query
                    ->withoutGlobalScope('tenant')
                    ->where('tenant_id', $department->tenant_id)
                    ->where('department_id', $department->getKey())
                    ->whereNull('banned_at'))
                ->whereHas('roles', fn ($query) => $query->where('name', 'hod'))
                ->get();
        }

        if ($recipients->isEmpty()) {
            $recipients = $this->branchFallback($department->tenant_id);

            Log::critical('Fallback HOD: tidak ada penerima notifikasi untuk department tujuan.', [
                'department_id' => $department->getKey(),
                'tenant_id' => $department->tenant_id,
            ]);
        }

        return $recipients->filter(fn (User $u) => $u->is_active !== false)->unique('id')->values();
    }

    /**
     * @return Collection<int, User>
     */
    private function branchFallback(?string $tenantId): Collection
    {
        if ($tenantId === null) {
            return collect();
        }

        $admins = User::query()
            ->where('tenant_id', $tenantId)
            ->where(function ($q): void {
                $q->where('is_super_admin', true)
                    ->orWhereHas('roles', fn ($r) => $r->whereIn('name', ['admin_tenant', 'general_manager', 'deputy_general_manager']));
            })
            ->get();

        if ($admins->isNotEmpty()) {
            return $admins;
        }

        return User::query()
            ->where('is_super_admin', true)
            ->where('tenant_id', $tenantId)
            ->get();
    }

    /**
     * @return Collection<int, User>
     */
    private function usersById(?int $userId): Collection
    {
        if ($userId === null) {
            return collect();
        }

        return User::query()->whereKey($userId)->get();
    }
}
