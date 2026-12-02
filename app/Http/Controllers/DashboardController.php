<?php

namespace App\Http\Controllers;

use App\Models\DailyWork;
use App\Models\DailyWorkTemplate;
use App\Models\Department;
use App\Models\Employee;
use App\Models\User;
use App\Models\WorkData;
use App\Models\WorkOrder;
use App\Models\WorkOrderEvent;
use App\Models\WorkTimeLog;
use App\WorkOrderCategory;
use App\WorkOrderStatus;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Inertia\Inertia;
use Inertia\Response;

class DashboardController extends Controller
{
    /**
     * Roles with branch-wide operational visibility on the dashboard.
     *
     * @var list<string>
     */
    private const OVERSIGHT_ROLES = [
        'admin_tenant',
        'general_manager',
        'deputy_general_manager',
        'viewer',
    ];

    /**
     * Terminal statuses excluded from "active orders".
     *
     * @var list<string>
     */
    private const TERMINAL_STATUSES = [
        WorkOrderStatus::Closed->value,
        WorkOrderStatus::Cancelled->value,
    ];

    public function index(Request $request): Response
    {
        $user = $request->user();

        $validated = $request->validate([
            'tab' => ['nullable', 'in:all,urgent,in_progress,pending,completed'],
            'search' => ['nullable', 'string', 'max:255'],
            'department_id' => ['nullable', 'string', 'max:64'],
            'category' => ['nullable', 'in:accident,owner,normal'],
        ]);

        $tab = $validated['tab'] ?? 'all';
        $search = trim((string) ($validated['search'] ?? ''));
        $departmentFilter = trim((string) ($validated['department_id'] ?? ''));
        $categoryFilter = trim((string) ($validated['category'] ?? ''));

        $now = CarbonImmutable::now(config('app.timezone', 'Asia/Makassar'));
        $today = $now->startOfDay();
        $yesterday = $today->subDay();

        $reviewableDepartmentIds = $this->reviewableDepartmentIds($user);
        $hasBranchOversight = $this->hasBranchOversight($user);

        // Base visibility query reused across KPIs, queue, charts, and feed.
        $baseQuery = fn (): Builder => $this->scopedWorkOrderQuery(
            $user,
            $reviewableDepartmentIds,
            $hasBranchOversight,
        );

        // ── 1. KPI: Active Work Orders ───────────────────────────────────────
        $activeOrders = $baseQuery()
            ->whereNotIn('status', self::TERMINAL_STATUSES)
            ->get([
                'id',
                'category',
                'status',
                'target_department_id',
                'assigned_employees',
                'deadline_date',
                'is_escalated',
                'created_at',
            ]);

        $activeTotal = $activeOrders->count();
        $activeAccident = $activeOrders->where('category', WorkOrderCategory::Accident)->count();
        $activeOwner = $activeOrders->where('category', WorkOrderCategory::Owner)->count();
        $activeNormal = $activeOrders->where('category', WorkOrderCategory::Normal)->count();

        $createdToday = $baseQuery()
            ->whereBetween('created_at', [$today, $today->endOfDay()])
            ->count();
        $createdYesterday = $baseQuery()
            ->whereBetween('created_at', [$yesterday, $yesterday->endOfDay()])
            ->count();
        $deltaVsYesterday = $createdToday - $createdYesterday;

        // ── 2. KPI: Daily Work Progress (Today) ──────────────────────────────
        $dailyWorkMetrics = $this->computeDailyWorkMetrics($user, $reviewableDepartmentIds, $hasBranchOversight, $today);

        // ── 3. KPI: Workforce / Active Assignees ─────────────────────────────
        $activeEmployeesQuery = Employee::query()->whereNull('banned_at');
        if (! $hasBranchOversight && $reviewableDepartmentIds->isNotEmpty()) {
            $activeEmployeesQuery->whereIn('department_id', $reviewableDepartmentIds);
        } elseif (! $hasBranchOversight && $user->employee_id !== null) {
            $ownDeptId = Employee::query()->where('id', $user->employee_id)->value('department_id');
            if ($ownDeptId !== null) {
                $activeEmployeesQuery->where('department_id', $ownDeptId);
            }
        }
        $totalEmployees = $activeEmployeesQuery->count();

        $assignedEmployeeIds = $activeOrders
            ->flatMap(fn (WorkOrder $wo) => is_array($wo->assigned_employees) ? $wo->assigned_employees : [])
            ->filter()
            ->unique();

        $runningTimerEmployeeIds = WorkTimeLog::query()
            ->whereNotNull('started_at')
            ->whereNull('finished_at')
            ->whereNull('paused_at')
            ->pluck('employee_id')
            ->filter()
            ->unique();

        $activeAssignedCount = $assignedEmployeeIds->merge($runningTimerEmployeeIds)->unique()->count();
        $standbyEmployees = max(0, $totalEmployees - $activeAssignedCount);
        $activeDepartmentsCount = $activeOrders->pluck('target_department_id')->filter()->unique()->count();
        $utilizationRate = $totalEmployees > 0
            ? (int) min(100, round(($activeAssignedCount / $totalEmployees) * 100))
            : 0;

        // ── 4. KPI: SLA Compliance ───────────────────────────────────────────
        $slaWorkOrders = $baseQuery()
            ->where('status', '!=', WorkOrderStatus::Cancelled->value)
            ->whereNotNull('deadline_date')
            ->get(['status', 'deadline_date', 'is_escalated', 'updated_at']);

        $slaTotal = $slaWorkOrders->count();
        $slaBreached = $slaWorkOrders->filter(function (WorkOrder $wo) use ($today): bool {
            if ($wo->is_escalated) {
                return true;
            }
            if ($wo->status === WorkOrderStatus::Closed) {
                return $wo->updated_at !== null && $wo->updated_at->startOfDay()->gt($wo->deadline_date);
            }

            return $wo->deadline_date !== null && $wo->deadline_date->lt($today);
        })->count();

        $complianceRate = $slaTotal > 0
            ? round((($slaTotal - $slaBreached) / $slaTotal) * 100, 1)
            : 100.0;
        $targetRate = 95.0;

        $avgResolutionHours = $this->computeAvgResolutionHours($baseQuery);

        $escalatedCount = $activeOrders->filter(function (WorkOrder $wo) use ($today): bool {
            return $wo->is_escalated
                || ($wo->deadline_date !== null && $wo->deadline_date->lt($today));
        })->count();

        // ── 5. Queue Counts & Paginated Work Orders ──────────────────────────
        $pendingStatuses = [
            WorkOrderStatus::Draft->value,
            WorkOrderStatus::PendingDeptApproval->value,
            WorkOrderStatus::RejectedByDept->value,
            WorkOrderStatus::WaitingHod->value,
            WorkOrderStatus::HodApproved->value,
            WorkOrderStatus::Scheduled->value,
            WorkOrderStatus::PendingVerify->value,
            WorkOrderStatus::Revision->value,
        ];
        $inProgressStatuses = [
            WorkOrderStatus::Assigned->value,
            WorkOrderStatus::InProgress->value,
        ];

        $queueCounts = [
            'all' => $activeTotal,
            'urgent' => $activeAccident + $activeOwner,
            'in_progress' => $activeOrders->whereIn('status', [WorkOrderStatus::Assigned, WorkOrderStatus::InProgress])->count(),
            'pending' => $activeOrders->filter(fn (WorkOrder $wo) => in_array($wo->status->value, $pendingStatuses, true))->count(),
            'completed' => $baseQuery()->where('status', WorkOrderStatus::Closed->value)->count(),
        ];

        $queueQuery = $baseQuery()
            ->with(['requester:id,name', 'targetDepartment:id,nama_department,kode_department'])
            ->when($tab === 'all', fn (Builder $q) => $q->whereNotIn('status', self::TERMINAL_STATUSES))
            ->when($tab === 'urgent', fn (Builder $q) => $q
                ->whereNotIn('status', self::TERMINAL_STATUSES)
                ->whereIn('category', [WorkOrderCategory::Accident->value, WorkOrderCategory::Owner->value]))
            ->when($tab === 'in_progress', fn (Builder $q) => $q->whereIn('status', $inProgressStatuses))
            ->when($tab === 'pending', fn (Builder $q) => $q->whereIn('status', $pendingStatuses))
            ->when($tab === 'completed', fn (Builder $q) => $q->where('status', WorkOrderStatus::Closed->value))
            ->when($search !== '', fn (Builder $q) => $q->where(function (Builder $term) use ($search): void {
                $term->where('nomor_wo', 'like', "%{$search}%")
                    ->orWhere('title', 'like', "%{$search}%")
                    ->orWhere('location', 'like', "%{$search}%");
            }))
            ->when($departmentFilter !== '', fn (Builder $q) => $q->where('target_department_id', $departmentFilter))
            ->when($categoryFilter !== '', fn (Builder $q) => $q->where('category', $categoryFilter))
            ->orderByRaw("CASE category WHEN 'accident' THEN 1 WHEN 'owner' THEN 2 ELSE 3 END")
            ->orderByRaw('CASE WHEN deadline_date IS NULL THEN 1 ELSE 0 END')
            ->orderBy('deadline_date')
            ->orderByDesc('created_at');

        $paginator = $queueQuery->paginate(6)->withQueryString();

        // Batch resolve assigned employee names (zero N+1).
        $pageEmployeeIds = $paginator->getCollection()
            ->flatMap(fn (WorkOrder $wo) => is_array($wo->assigned_employees) ? $wo->assigned_employees : [])
            ->filter()
            ->unique()
            ->values();

        $employeeNamesMap = $pageEmployeeIds->isNotEmpty()
            ? Employee::query()
                ->whereIn('id', $pageEmployeeIds)
                ->pluck('nama_employee', 'id')
            : collect();

        $canReview = $user->can('work-order.review');
        $canAssign = $user->can('work-order.assign');
        $canVerify = $user->can('work-order.verify');
        $canSubmit = $user->can('work-order.submit');

        $queueItems = $paginator->through(function (WorkOrder $wo) use (
            $employeeNamesMap,
            $today,
            $user,
            $reviewableDepartmentIds,
            $hasBranchOversight,
            $canReview,
            $canAssign,
            $canVerify,
            $canSubmit,
        ): array {
            [$slaState, $slaLabel] = $this->resolveSla($wo, $today);

            $ids = is_array($wo->assigned_employees) ? array_values(array_filter($wo->assigned_employees)) : [];
            $names = collect($ids)
                ->map(fn ($id) => $employeeNamesMap->get((string) $id))
                ->filter()
                ->values()
                ->all();

            $isTargetDeptReviewer = $hasBranchOversight
                || $reviewableDepartmentIds->contains($wo->target_department_id);
            $isAssignee = $user->employee_id !== null
                && in_array((string) $user->employee_id, array_map('strval', $ids), true);

            return [
                'id' => $wo->getKey(),
                'nomor_wo' => $wo->nomor_wo,
                'title' => $wo->title,
                'location' => $wo->location,
                'category' => $wo->category->value,
                'category_label' => $wo->category->label(),
                'status' => $wo->status->value,
                'status_label' => $wo->status->label(),
                'progress' => $this->statusProgress($wo->status),
                'department' => $wo->targetDepartment ? [
                    'id' => $wo->targetDepartment->getKey(),
                    'name' => $wo->targetDepartment->nama_department ?? $wo->targetDepartment->kode_department,
                ] : null,
                'assignees' => [
                    'names' => $names,
                    'count' => count($ids),
                ],
                'deadline_date' => $wo->deadline_date?->toDateString(),
                'scheduled_date' => $wo->scheduled_date?->toDateString(),
                'sla_state' => $slaState,
                'sla_label' => $slaLabel,
                'can_review' => $canReview && $isTargetDeptReviewer && $wo->status === WorkOrderStatus::WaitingHod,
                'can_assign' => $canAssign && $isTargetDeptReviewer && in_array($wo->status, [
                    WorkOrderStatus::HodApproved,
                    WorkOrderStatus::Scheduled,
                    WorkOrderStatus::Assigned,
                ], true),
                'can_verify' => $canVerify && $isTargetDeptReviewer && $wo->status === WorkOrderStatus::PendingVerify,
                'can_submit' => $canSubmit && $isAssignee && in_array($wo->status, [
                    WorkOrderStatus::Assigned,
                    WorkOrderStatus::InProgress,
                    WorkOrderStatus::Revision,
                ], true),
            ];
        });

        // ── 6. Live Feed (WorkOrderEvent) ────────────────────────────────────
        $visibleWoIds = $baseQuery()->pluck('id');
        $liveFeed = $visibleWoIds->isNotEmpty()
            ? WorkOrderEvent::query()
                ->with(['workOrder:id,nomor_wo,title', 'user:id,name'])
                ->whereIn('work_order_id', $visibleWoIds)
                ->latest('created_at')
                ->limit(6)
                ->get()
                ->map(fn (WorkOrderEvent $event): array => $this->formatFeedEvent($event, $now))
                ->values()
                ->all()
            : [];

        // ── 7. Department Load & Availability Board ──────────────────────────
        $departments = Department::query()
            ->where('is_active', true)
            ->withCount(['employees' => fn (Builder $q) => $q->whereNull('banned_at')])
            ->orderBy('nama_department')
            ->get(['id', 'kode_department', 'nama_department']);

        $activeByDept = $activeOrders->groupBy('target_department_id');

        $departmentLoad = $departments
            ->map(function (Department $dept) use ($activeByDept): array {
                /** @var Collection<int, WorkOrder> $deptWos */
                $deptWos = $activeByDept->get($dept->getKey(), collect());
                $activeWo = $deptWos->count();
                $urgentWo = $deptWos->filter(fn (WorkOrder $wo) => $wo->category->isUrgent())->count();
                $assignedCount = $deptWos
                    ->flatMap(fn (WorkOrder $wo) => is_array($wo->assigned_employees) ? $wo->assigned_employees : [])
                    ->filter()
                    ->unique()
                    ->count();
                $totalEmp = (int) $dept->employees_count;
                $availableEmp = max(0, $totalEmp - $assignedCount);

                $status = match (true) {
                    $urgentWo > 0 || ($totalEmp > 0 && $availableEmp === 0) => 'busy',
                    $activeWo === 0 || ($totalEmp > 0 && $availableEmp >= max(1, (int) ceil($totalEmp * 0.4))) => 'available',
                    default => 'normal',
                };

                $availabilityLabel = match ($status) {
                    'busy' => $urgentWo > 0 ? "{$urgentWo} Urgent" : 'Sibuk',
                    'available' => $totalEmp > 0 ? "{$availableEmp} Tersedia" : 'Tersedia',
                    default => "{$activeWo} WO Aktif",
                };

                return [
                    'id' => $dept->getKey(),
                    'name' => $dept->nama_department ?? $dept->kode_department,
                    'code' => $dept->kode_department,
                    'active_wo' => $activeWo,
                    'urgent_wo' => $urgentWo,
                    'assigned_count' => $assignedCount,
                    'total_employees' => $totalEmp,
                    'availability_label' => $availabilityLabel,
                    'status' => $status,
                ];
            })
            ->sortByDesc('active_wo')
            ->take(5)
            ->values()
            ->all();

        // ── 8. Weekly Operational Trend (7 days) ─────────────────────────────
        $weeklyTrend = $this->computeWeeklyTrend($baseQuery, $visibleWoIds, $today);

        // ── 9. Distribution by Department & Category ─────────────────────────
        $allVisibleOrders = $baseQuery()
            ->where('status', '!=', WorkOrderStatus::Cancelled->value)
            ->get(['target_department_id', 'category', 'status']);

        $totalDistOrders = max(1, $allVisibleOrders->count());
        $deptNamesById = $departments->pluck('nama_department', 'id');

        $departmentDistribution = $allVisibleOrders
            ->groupBy('target_department_id')
            ->map(function (Collection $group, $deptId) use ($deptNamesById, $totalDistOrders): array {
                $count = $group->count();
                $active = $group->where('status', '!=', WorkOrderStatus::Closed)->count();

                return [
                    'id' => (string) $deptId,
                    'name' => (string) ($deptNamesById->get($deptId) ?: 'Lainnya'),
                    'count' => $count,
                    'active_count' => $active,
                    'percentage' => (int) round(($count / $totalDistOrders) * 100),
                ];
            })
            ->sortByDesc('count')
            ->take(5)
            ->values()
            ->all();

        $categoryDistribution = collect(WorkOrderCategory::cases())
            ->map(function (WorkOrderCategory $cat) use ($allVisibleOrders, $totalDistOrders): array {
                $group = $allVisibleOrders->where('category', $cat);
                $count = $group->count();

                return [
                    'id' => $cat->value,
                    'name' => $cat->label(),
                    'count' => $count,
                    'active_count' => $group->where('status', '!=', WorkOrderStatus::Closed)->count(),
                    'percentage' => (int) round(($count / $totalDistOrders) * 100),
                ];
            })
            ->values()
            ->all();

        return Inertia::render('dashboard', [
            'meta' => [
                'date_label' => $now->locale('id')->translatedFormat('l, j F Y'),
                'time_label' => $now->format('H:i').' WITA',
                'scope_label' => $hasBranchOversight ? 'Seluruh Cabang' : 'Lingkup Departemen & Tugas Anda',
            ],
            'kpis' => [
                'activeOrders' => [
                    'total' => $activeTotal,
                    'accident' => $activeAccident,
                    'owner' => $activeOwner,
                    'normal' => $activeNormal,
                    'deltaVsYesterday' => $deltaVsYesterday,
                ],
                'dailyWork' => $dailyWorkMetrics,
                'workforce' => [
                    'activeAssigned' => $activeAssignedCount,
                    'totalEmployees' => $totalEmployees,
                    'standbyEmployees' => $standbyEmployees,
                    'activeDepartments' => $activeDepartmentsCount,
                    'utilizationRate' => $utilizationRate,
                ],
                'sla' => [
                    'complianceRate' => $complianceRate,
                    'avgResolutionHours' => $avgResolutionHours,
                    'targetRate' => $targetRate,
                    'deltaVsTarget' => round($complianceRate - $targetRate, 1),
                    'escalatedCount' => $escalatedCount,
                ],
            ],
            'queue' => [
                'filters' => [
                    'tab' => $tab,
                    'search' => $search,
                    'department_id' => $departmentFilter,
                    'category' => $categoryFilter,
                ],
                'counts' => $queueCounts,
                'items' => $queueItems,
                'departments' => $departments->map(fn (Department $d) => [
                    'id' => $d->getKey(),
                    'name' => $d->nama_department ?? $d->kode_department,
                ])->values()->all(),
            ],
            'liveFeed' => $liveFeed,
            'departmentLoad' => $departmentLoad,
            'weeklyTrend' => $weeklyTrend,
            'distribution' => [
                'byDepartment' => $departmentDistribution,
                'byCategory' => $categoryDistribution,
            ],
        ]);
    }

    private function hasBranchOversight(User $user): bool
    {
        return $user->isSuperAdmin() || $user->hasAnyRole(self::OVERSIGHT_ROLES);
    }

    /**
     * @return Collection<int, string>
     */
    private function reviewableDepartmentIds(User $user): Collection
    {
        return Department::query()
            ->where(function (Builder $q) use ($user): void {
                $q->where('hod_user_id', $user->getKey())
                    ->orWhere('manager_user_id', $user->getKey());

                if ($user->employee_id !== null) {
                    $q->orWhere('hod_employee_id', $user->employee_id);
                }
            })
            ->pluck('id');
    }

    /**
     * @param  Collection<int, string>  $reviewableDepartmentIds
     */
    private function scopedWorkOrderQuery(
        User $user,
        Collection $reviewableDepartmentIds,
        bool $hasBranchOversight,
    ): Builder {
        $query = WorkOrder::query();

        if (! $hasBranchOversight) {
            $query->visibleFor($user, $reviewableDepartmentIds);
        }

        return $query;
    }

    /**
     * @param  Collection<int, string>  $reviewableDepartmentIds
     * @return array{completionRate: int, done: int, inProgress: int, pending: int, total: int, source: string}
     */
    private function computeDailyWorkMetrics(
        User $user,
        Collection $reviewableDepartmentIds,
        bool $hasBranchOversight,
        CarbonImmutable $today,
    ): array {
        $dailyQuery = DailyWork::query()
            ->whereBetween('work_date', [$today->startOfDay(), $today->endOfDay()]);

        $employeeFilterIds = null;
        if (! $hasBranchOversight) {
            if ($reviewableDepartmentIds->isNotEmpty()) {
                $employeeFilterIds = Employee::query()
                    ->whereIn('department_id', $reviewableDepartmentIds)
                    ->pluck('id');
                if ($user->employee_id !== null) {
                    $employeeFilterIds = $employeeFilterIds->push($user->employee_id)->unique();
                }
                $dailyQuery->whereIn('employee_id', $employeeFilterIds);
            } elseif ($user->employee_id !== null) {
                $employeeFilterIds = collect([$user->employee_id]);
                $dailyQuery->where('employee_id', $user->employee_id);
            } else {
                $dailyQuery->whereRaw('1 = 0');
            }
        }

        $todayItems = $dailyQuery->get(['status']);

        if ($todayItems->isNotEmpty()) {
            $total = $todayItems->count();
            $done = $todayItems->where('status', 'done')->count();
            $inProgress = $todayItems->where('status', 'in_progress')->count();
            $pending = $todayItems->where('status', 'pending')->count();

            return [
                'completionRate' => (int) round(($done / $total) * 100),
                'done' => $done,
                'inProgress' => $inProgress,
                'pending' => $pending,
                'total' => $total,
                'source' => 'daily_works',
            ];
        }

        // Materialize-on-view fallback: count active templates scheduled for today's weekday.
        $weekday = $today->dayOfWeek;
        $templateQuery = DailyWorkTemplate::query()->where('is_active', true);

        if ($employeeFilterIds !== null) {
            $templateQuery->whereIn('employee_id', $employeeFilterIds);
        } elseif (! $hasBranchOversight) {
            $templateQuery->whereRaw('1 = 0');
        }

        $scheduledTemplates = $templateQuery->get(['weekdays'])
            ->filter(fn (DailyWorkTemplate $tpl) => is_array($tpl->weekdays) && in_array($weekday, $tpl->weekdays, true))
            ->count();

        return [
            'completionRate' => 0,
            'done' => 0,
            'inProgress' => 0,
            'pending' => $scheduledTemplates,
            'total' => $scheduledTemplates,
            'source' => 'templates',
        ];
    }

    /**
     * @param  callable(): Builder  $baseQuery
     */
    private function computeAvgResolutionHours(callable $baseQuery): ?float
    {
        $visibleIds = $baseQuery()->pluck('id');
        if ($visibleIds->isEmpty()) {
            return null;
        }

        $avgWorkData = WorkData::query()
            ->whereIn('work_order_id', $visibleIds)
            ->whereNotNull('jam_pengerjaan')
            ->avg('jam_pengerjaan');

        if ($avgWorkData !== null) {
            return round((float) $avgWorkData, 1);
        }

        $finishedLogs = WorkTimeLog::query()
            ->whereIn('work_order_id', $visibleIds)
            ->whereNotNull('started_at')
            ->whereNotNull('finished_at')
            ->get(['started_at', 'finished_at', 'paused_seconds', 'paused_at']);

        if ($finishedLogs->isEmpty()) {
            return null;
        }

        $avgSeconds = $finishedLogs->avg(fn (WorkTimeLog $log) => $log->elapsedSeconds());

        return $avgSeconds > 0 ? round($avgSeconds / 3600, 1) : null;
    }

    /**
     * Deterministic stage progress percentage derived from WorkOrderStatus.
     */
    private function statusProgress(WorkOrderStatus $status): int
    {
        return match ($status) {
            WorkOrderStatus::Draft => 5,
            WorkOrderStatus::PendingDeptApproval => 12,
            WorkOrderStatus::RejectedByDept => 10,
            WorkOrderStatus::WaitingHod => 22,
            WorkOrderStatus::HodApproved => 35,
            WorkOrderStatus::Scheduled => 40,
            WorkOrderStatus::Assigned => 55,
            WorkOrderStatus::InProgress => 75,
            WorkOrderStatus::Revision => 65,
            WorkOrderStatus::PendingVerify => 90,
            WorkOrderStatus::Closed => 100,
            WorkOrderStatus::Cancelled => 0,
        };
    }

    /**
     * @return array{0: string, 1: string}
     */
    private function resolveSla(WorkOrder $wo, CarbonImmutable $today): array
    {
        if ($wo->status === WorkOrderStatus::Closed) {
            return ['completed', 'Selesai'];
        }

        if ($wo->status === WorkOrderStatus::Cancelled) {
            return ['none', 'Dibatalkan'];
        }

        if ($wo->status === WorkOrderStatus::Scheduled && $wo->scheduled_date !== null && $wo->deadline_date === null) {
            return ['scheduled', 'Jadwal '.$wo->scheduled_date->locale('id')->translatedFormat('j M')];
        }

        if ($wo->deadline_date === null) {
            return ['none', 'Menunggu jadwal'];
        }

        $deadline = CarbonImmutable::parse($wo->deadline_date)->startOfDay();
        $diffDays = (int) $today->diffInDays($deadline, false);

        if ($wo->is_escalated) {
            $late = abs(min(0, $diffDays));

            return ['escalated', $late > 0 ? "Telat {$late} hari · Eskalasi" : 'Eskalasi H+6'];
        }

        if ($diffDays < 0) {
            $late = abs($diffDays);

            return ['overdue', "Telat {$late} hari"];
        }

        if ($diffDays === 0) {
            return ['due_soon', 'Jatuh tempo hari ini'];
        }

        if ($diffDays === 1) {
            return ['due_soon', 'Sisa 1 hari'];
        }

        return ['on_track', "Sisa {$diffDays} hari"];
    }

    /**
     * @return array<string, mixed>
     */
    private function formatFeedEvent(WorkOrderEvent $event, CarbonImmutable $now): array
    {
        $woNumber = $event->workOrder?->nomor_wo ?? 'WO';
        $actor = $event->user?->name ?? 'Sistem';
        $created = $event->created_at?->timezone($now->getTimezone()) ?? $now;

        [$verb, $tone] = match ($event->action) {
            'created' => ['membuat work order baru', 'info'],
            'request_approved', 'approved_request' => ['menyetujui permintaan lintas departemen', 'success'],
            'request_rejected', 'rejected_request' => ['menolak permintaan lintas departemen', 'danger'],
            'reviewed', 'hod_approved' => ['menyetujui review HOD', 'info'],
            'scheduled' => ['menjadwalkan pelaksanaan', 'info'],
            'assigned' => ['menugaskan pelaksana', 'info'],
            'started', 'in_progress' => ['memulai pengerjaan', 'warning'],
            'submitted' => ['mengirim hasil pengerjaan untuk verifikasi', 'warning'],
            'verified', 'closed' => ['memverifikasi dan menutup WO', 'success'],
            'revision', 'rejected' => ['meminta revisi pengerjaan', 'danger'],
            'escalated' => ['memicu eskalasi SLA', 'danger'],
            'extended', 'extend_approved' => ['memperpanjang tenggat SLA', 'warning'],
            'cancelled' => ['membatalkan work order', 'neutral'],
            default => [str_replace('_', ' ', $event->action), 'neutral'],
        };

        $toStatusLabel = $event->to_status
            ? (WorkOrderStatus::tryFrom($event->to_status)?->label() ?? $event->to_status)
            : null;

        $summary = $toStatusLabel
            ? "{$actor} {$verb} ({$toStatusLabel})"
            : "{$actor} {$verb}";

        return [
            'id' => $event->getKey(),
            'time' => $created->format('H:i'),
            'date' => $created->isSameDay($now)
                ? 'Hari ini'
                : $created->locale('id')->translatedFormat('j M'),
            'nomor_wo' => $woNumber,
            'work_order_id' => $event->work_order_id,
            'actor' => $actor,
            'summary' => $summary,
            'tone' => $tone,
        ];
    }

    /**
     * @param  callable(): Builder  $baseQuery
     * @param  Collection<int, string>  $visibleWoIds
     * @return list<array{date: string, label: string, fullLabel: string, opened: int, resolved: int}>
     */
    private function computeWeeklyTrend(callable $baseQuery, Collection $visibleWoIds, CarbonImmutable $today): array
    {
        $start = $today->subDays(6)->startOfDay();
        $end = $today->endOfDay();

        $openedCounts = $baseQuery()
            ->whereBetween('created_at', [$start, $end])
            ->get(['created_at'])
            ->groupBy(fn (WorkOrder $wo) => $wo->created_at?->timezone($today->getTimezone())->toDateString())
            ->map->count();

        $resolvedCounts = $visibleWoIds->isNotEmpty()
            ? WorkOrderEvent::query()
                ->whereIn('work_order_id', $visibleWoIds)
                ->where(function (Builder $q): void {
                    $q->whereIn('action', ['verified', 'closed'])
                        ->orWhere('to_status', WorkOrderStatus::Closed->value);
                })
                ->whereBetween('created_at', [$start, $end])
                ->get(['created_at', 'work_order_id'])
                ->unique('work_order_id')
                ->groupBy(fn (WorkOrderEvent $e) => $e->created_at?->timezone($today->getTimezone())->toDateString())
                ->map->count()
            : collect();

        $days = [];
        for ($i = 6; $i >= 0; $i--) {
            $day = $today->subDays($i);
            $key = $day->toDateString();

            $days[] = [
                'date' => $key,
                'label' => $day->locale('id')->translatedFormat('D, j'),
                'fullLabel' => $day->locale('id')->translatedFormat('l, j M Y'),
                'opened' => (int) ($openedCounts->get($key, 0)),
                'resolved' => (int) ($resolvedCounts->get($key, 0)),
            ];
        }

        return $days;
    }
}
