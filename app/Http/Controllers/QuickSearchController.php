<?php

namespace App\Http\Controllers;

use App\Models\Department;
use App\Models\Employee;
use App\Models\User;
use App\Models\WorkOrder;
use App\Services\WorkOrderRequestService;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class QuickSearchController extends Controller
{
    private const OVERSIGHT_ROLES = [
        'admin_tenant',
        'general_manager',
        'deputy_general_manager',
        'viewer',
    ];

    public function index(Request $request): JsonResponse
    {
        $user = $request->user();

        $validated = $request->validate([
            'q' => ['nullable', 'string', 'max:120'],
        ]);

        $term = trim((string) ($validated['q'] ?? ''));

        if (mb_strlen($term) < 2) {
            return response()->json([
                'work_orders' => [],
                'employees' => [],
                'departments' => [],
            ]);
        }

        $tenantCode = (string) $request->route('tenant');
        $hasBranchOversight = $this->hasBranchOversight($user);
        $requestService = app(WorkOrderRequestService::class);

        // 1. Work Orders (scoped strictly to user visibility)
        $woQuery = WorkOrder::query()
            ->with([
                'targetTenant:id,code,name',
                'targetDepartment:id,nama_department',
                'targetDivision:id,nama_division',
            ]);

        if (! $hasBranchOversight) {
            $handled = $requestService->handledUnitIds($user);
            $approvableWoIds = $requestService->originApprovableWorkOrderIds($user);
            $woQuery->visibleFor($user, $handled['departments'], $handled['divisions'], $approvableWoIds);
        }

        $workOrders = $woQuery
            ->where(function (Builder $q) use ($term): void {
                $q->where('nomor_wo', 'like', "%{$term}%")
                    ->orWhere('title', 'like', "%{$term}%")
                    ->orWhere('location', 'like', "%{$term}%");
            })
            ->latest('created_at')
            ->limit(6)
            ->get(['id', 'tenant_id', 'target_tenant_id', 'nomor_wo', 'title', 'location', 'status', 'category', 'target_department_id', 'target_division_id'])
            ->map(fn (WorkOrder $wo): array => [
                'id' => $wo->getKey(),
                'nomor_wo' => $wo->nomor_wo,
                'title' => $wo->title,
                'location' => $wo->location,
                'status' => $wo->status->label(),
                'category' => $wo->category->value,
                'department' => $wo->targetUnitLabel(),
                'target_branch' => $wo->isCrossBranch() ? $wo->targetTenant?->code : null,
                'href' => route('work-orders.show', [
                    'tenant' => $tenantCode,
                    'workOrder' => $wo->getKey(),
                ]),
            ])
            ->values()
            ->all();

        // 2. Employees (scoped to active tenant via BelongsToTenant)
        $employees = Employee::query()
            ->with('department:id,nama_department')
            ->whereNull('banned_at')
            ->where(function (Builder $q) use ($term): void {
                $q->where('nama_employee', 'like', "%{$term}%")
                    ->orWhere('nik_employee', 'like', "%{$term}%")
                    ->orWhere('email', 'like', "%{$term}%");
            })
            ->orderBy('nama_employee')
            ->limit(5)
            ->get(['id', 'nama_employee', 'nik_employee', 'department_id'])
            ->map(fn (Employee $emp): array => [
                'id' => $emp->getKey(),
                'name' => $emp->nama_employee,
                'nik' => $emp->nik_employee,
                'department' => $emp->department?->nama_department,
                'href' => route('employees.show', [
                    'tenant' => $tenantCode,
                    'employee' => $emp->getKey(),
                ]),
            ])
            ->values()
            ->all();

        // 3. Departments
        $departments = Department::query()
            ->where('is_active', true)
            ->where(function (Builder $q) use ($term): void {
                $q->where('nama_department', 'like', "%{$term}%")
                    ->orWhere('kode_department', 'like', "%{$term}%");
            })
            ->orderBy('nama_department')
            ->limit(4)
            ->get(['id', 'kode_department', 'nama_department'])
            ->map(fn (Department $dept): array => [
                'id' => $dept->getKey(),
                'code' => $dept->kode_department,
                'name' => $dept->nama_department ?? $dept->kode_department,
                'href' => route('departments.show', [
                    'tenant' => $tenantCode,
                    'department' => $dept->getKey(),
                ]),
            ])
            ->values()
            ->all();

        return response()->json([
            'work_orders' => $workOrders,
            'employees' => $employees,
            'departments' => $departments,
        ]);
    }

    private function hasBranchOversight(User $user): bool
    {
        return $user->isSuperAdmin() || $user->hasAnyRole(self::OVERSIGHT_ROLES);
    }
}
