<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Department;
use App\Models\Division;
use App\Models\Employee;
use App\Models\Position;
use App\Models\Tenant;
use App\Models\WorkOrder;
use App\Services\TenantAccess;
use App\WorkOrderCategory;
use App\WorkOrderStatus;
use Carbon\CarbonImmutable;
use Inertia\Inertia;
use Inertia\Response;

class DashboardController extends Controller
{
    /**
     * Status terminal yang tidak dihitung sebagai Work Order aktif.
     *
     * @var list<string>
     */
    private const TERMINAL_STATUSES = [
        WorkOrderStatus::Closed->value,
        WorkOrderStatus::Cancelled->value,
        WorkOrderStatus::Merged->value,
    ];

    /**
     * Status non-pekerjaan yang dikecualikan dari total WO valid & kalkulasi penyelesaian.
     *
     * @var list<string>
     */
    private const NON_WORK_STATUSES = [
        WorkOrderStatus::Cancelled->value,
        WorkOrderStatus::Merged->value,
    ];

    public function __construct(
        protected TenantAccess $tenantAccess,
    ) {}

    public function index(): Response
    {
        $user = auth()->user();
        $tz = config('app.timezone', 'Asia/Makassar');
        $now = CarbonImmutable::now($tz);
        $today = $now->startOfDay();

        // Get operable tenants for the current user
        $tenants = $this->tenantAccess->operableTenants($user);

        $priorityCandidates = collect();

        $tenantData = $tenants->map(function (Tenant $tenant) use ($today, &$priorityCandidates): array {
            $tenant->makeCurrent();

            try {
                $divisionsCount = Division::query()->count();
                $departmentsCount = Department::query()->count();
                $positionsCount = Position::query()->count();
                $employeesCount = Employee::query()->whereNull('banned_at')->count();

                $validOrders = WorkOrder::query()
                    ->whereNotIn('status', self::NON_WORK_STATUSES)
                    ->with('targetDepartment:id,nama_department')
                    ->get([
                        'id',
                        'nomor_wo',
                        'title',
                        'category',
                        'status',
                        'deadline_date',
                        'is_escalated',
                        'target_department_id',
                        'created_at',
                    ]);

                $totalOrders = $validOrders->count();
                $closedOrders = $validOrders->where('status', WorkOrderStatus::Closed)->count();
                $activeOrders = $validOrders->reject(
                    fn (WorkOrder $wo) => in_array($wo->status->value, self::TERMINAL_STATUSES, true),
                );

                $openCount = $activeOrders->count();
                $urgentCount = $activeOrders->filter(
                    fn (WorkOrder $wo) => in_array($wo->category, [
                        WorkOrderCategory::Accident,
                        WorkOrderCategory::Owner,
                    ], true),
                )->count();
                $onHoldCount = $activeOrders->where('status', WorkOrderStatus::OnHold)->count();
                $pendingVerifyCount = $activeOrders->where('status', WorkOrderStatus::PendingVerify)->count();

                $overdueCount = $activeOrders->filter(function (WorkOrder $wo) use ($today): bool {
                    if ($wo->status === WorkOrderStatus::OnHold) {
                        return false;
                    }

                    return $wo->is_escalated
                        || ($wo->deadline_date !== null && $wo->deadline_date->lt($today));
                })->count();

                $completionRate = $totalOrders > 0
                    ? (int) round(($closedOrders / $totalOrders) * 100)
                    : 100;

                foreach ($activeOrders as $wo) {
                    $isOnHold = $wo->status === WorkOrderStatus::OnHold;
                    $isOverdue = ! $isOnHold && $wo->deadline_date !== null && $wo->deadline_date->lt($today);
                    $isUrgent = in_array($wo->category, [
                        WorkOrderCategory::Accident,
                        WorkOrderCategory::Owner,
                    ], true);

                    if (! $wo->is_escalated && ! $isOverdue && ! $isUrgent && ! $isOnHold) {
                        continue;
                    }

                    $priorityRank = match (true) {
                        $wo->is_escalated || $isOverdue => 0,
                        $isUrgent => 1,
                        $isOnHold => 2,
                        default => 3,
                    };

                    $priorityCandidates->push([
                        'priority_rank' => $priorityRank,
                        'sort_date' => $wo->deadline_date?->toDateString()
                            ?? $wo->created_at?->toDateString()
                            ?? '9999-12-31',
                        'id' => $wo->id,
                        'nomor_wo' => $wo->nomor_wo,
                        'title' => $wo->title,
                        'category' => $wo->category->value,
                        'status' => $wo->status->value,
                        'deadline_date' => $wo->deadline_date?->toDateString(),
                        'is_overdue' => $isOverdue,
                        'is_escalated' => (bool) $wo->is_escalated,
                        'tenant_code' => $tenant->code,
                        'tenant_name' => $tenant->name,
                        'target_department_name' => $wo->targetDepartment?->nama_department,
                    ]);
                }

                return [
                    'id' => $tenant->id,
                    'name' => $tenant->name,
                    'code' => $tenant->code,
                    'is_active' => (bool) $tenant->is_active,
                    'stats' => [
                        'divisions' => $divisionsCount,
                        'departments' => $departmentsCount,
                        'positions' => $positionsCount,
                        'employees' => $employeesCount,
                        'work_orders' => $totalOrders,
                        'open_work_orders' => $openCount,
                        'closed_work_orders' => $closedOrders,
                        'urgent_work_orders' => $urgentCount,
                        'overdue_work_orders' => $overdueCount,
                        'on_hold_work_orders' => $onHoldCount,
                        'pending_verify_work_orders' => $pendingVerifyCount,
                        'completion_rate' => $completionRate,
                    ],
                ];
            } finally {
                Tenant::forgetCurrent();
            }
        })->values();

        $totalTenants = $tenantData->count();
        $activeTenants = $tenantData->where('is_active', true)->count();
        $totalWorkOrders = $tenantData->sum(fn (array $t) => $t['stats']['work_orders']);
        $closedWorkOrders = $tenantData->sum(fn (array $t) => $t['stats']['closed_work_orders']);

        $summary = [
            'total_tenants' => $totalTenants,
            'active_tenants' => $activeTenants,
            'inactive_tenants' => $totalTenants - $activeTenants,
            'total_divisions' => $tenantData->sum(fn (array $t) => $t['stats']['divisions']),
            'total_departments' => $tenantData->sum(fn (array $t) => $t['stats']['departments']),
            'total_positions' => $tenantData->sum(fn (array $t) => $t['stats']['positions']),
            'total_employees' => $tenantData->sum(fn (array $t) => $t['stats']['employees']),
            'total_work_orders' => $totalWorkOrders,
            'open_work_orders' => $tenantData->sum(fn (array $t) => $t['stats']['open_work_orders']),
            'closed_work_orders' => $closedWorkOrders,
            'urgent_work_orders' => $tenantData->sum(fn (array $t) => $t['stats']['urgent_work_orders']),
            'overdue_work_orders' => $tenantData->sum(fn (array $t) => $t['stats']['overdue_work_orders']),
            'on_hold_work_orders' => $tenantData->sum(fn (array $t) => $t['stats']['on_hold_work_orders']),
            'pending_verify_work_orders' => $tenantData->sum(fn (array $t) => $t['stats']['pending_verify_work_orders']),
            'completion_rate' => $totalWorkOrders > 0
                ? (int) round(($closedWorkOrders / $totalWorkOrders) * 100)
                : 100,
        ];

        $priorityWatchlist = $priorityCandidates
            ->sortBy([
                ['priority_rank', 'asc'],
                ['sort_date', 'asc'],
                ['nomor_wo', 'asc'],
            ])
            ->take(6)
            ->map(function (array $item): array {
                unset($item['priority_rank'], $item['sort_date']);

                return $item;
            })
            ->values()
            ->all();

        return Inertia::render('admin/dashboard', [
            'meta' => [
                'date_label' => $now->locale('id')->translatedFormat('l, j F Y'),
                'time_label' => $now->format('H:i').' WITA',
                'scope_label' => 'Panel Eksekutif Lintas Cabang',
            ],
            'summary' => $summary,
            'tenants' => $tenantData,
            'priorityWatchlist' => $priorityWatchlist,
            'canManageTenants' => $this->tenantAccess->canManageTenants($user),
        ]);
    }
}
