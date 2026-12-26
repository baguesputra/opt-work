<?php

namespace App\Http\Controllers;

use App\ExtendRequestStatus;
use App\Models\DailyWork;
use App\Models\DailyWorkTemplate;
use App\Models\Department;
use App\Models\Employee;
use App\Models\ExtendRequest;
use App\Models\Tenant;
use App\Models\User;
use App\Models\WoEscalationLog;
use App\Models\WoEscalationRule;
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
        WorkOrderStatus::Merged->value,
        WorkOrderStatus::Cancelled->value,
    ];

    /**
     * Status yang tidak dihitung sebagai pekerjaan aktif/KPI (dibatalkan atau dikonsolidasi ke induk).
     *
     * @var list<string>
     */
    private const EXCLUDED_NON_WORK_STATUSES = [
        WorkOrderStatus::Merged->value,
        WorkOrderStatus::Cancelled->value,
    ];

    public function index(Request $request): Response
    {
        $user = $request->user();

        $validated = $request->validate([
            'month' => ['nullable', 'regex:/^\d{4}-\d{2}$/'],
            'trend_days' => ['nullable', 'integer', 'in:7,14,30'],
        ]);

        $trendDays = (int) ($validated['trend_days'] ?? 7);

        $tz = config('app.timezone', 'Asia/Makassar');
        $now = CarbonImmutable::now($tz);
        $today = $now->startOfDay();
        $yesterday = $today->subDay();

        $reviewableDepartmentIds = $this->reviewableDepartmentIds($user);
        $hasBranchOversight = $this->hasBranchOversight($user);

        // Base visibility query reused across KPIs, calendar, department summary, and trend.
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
        $onHoldCount = $activeOrders->where('status', WorkOrderStatus::OnHold)->count();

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
            ->whereNotIn('status', self::EXCLUDED_NON_WORK_STATUSES)
            ->whereNotNull('deadline_date')
            ->get(['status', 'deadline_date', 'is_escalated', 'updated_at']);

        $slaTotal = $slaWorkOrders->count();
        $slaBreached = $slaWorkOrders->filter(function (WorkOrder $wo) use ($today): bool {
            if ($wo->status === WorkOrderStatus::OnHold) {
                return false;
            }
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
            if ($wo->status === WorkOrderStatus::OnHold) {
                return false;
            }

            return $wo->is_escalated
                || ($wo->deadline_date !== null && $wo->deadline_date->lt($today));
        })->count();

        // ── 5. Kalender Operasional Work Order (Pending, Dikerjakan, Selesai) ──
        $calendar = $this->buildCalendarPayload(
            $baseQuery,
            $validated['month'] ?? null,
            $today,
            $tz,
            $user,
            $reviewableDepartmentIds,
            $hasBranchOversight,
        );

        // ── 6. Unified Department Summary (Distribusi + Kesiapan) & Komposisi ──
        $departments = Department::query()
            ->where('is_active', true)
            ->withCount(['employees' => fn (Builder $q) => $q->whereNull('banned_at')])
            ->orderBy('nama_department')
            ->get(['id', 'kode_department', 'nama_department']);

        $allVisibleOrders = $baseQuery()
            ->whereNotIn('status', self::EXCLUDED_NON_WORK_STATUSES)
            ->get([
                'target_department_id',
                'category',
                'status',
                'assigned_employees',
                'deadline_date',
                'is_escalated',
            ]);

        $departmentSummary = $this->buildDepartmentSummary($departments, $allVisibleOrders);
        $composition = $this->buildComposition($allVisibleOrders, $today);

        // ── 7. Actionable Exception Strip ("Perlu Tindakan") ─────────────────
        $canVerify = $user->can('work-order.verify');
        $canDecideExtends = $user->can('work-order.extend-approve')
            || $user->can('work-planning.approve');

        $requestService = app(\App\Services\WorkOrderRequestService::class);
        $approvableWoIds = $requestService->originApprovableWorkOrderIds($user);

        $actionAlerts = [
            'escalatedOrOverdue' => $escalatedCount,
            'onHold' => $onHoldCount,
            'pendingApprovals' => $user->can('work-order.approve-request') || $user->isSuperAdmin()
                ? $approvableWoIds->count()
                : 0,
            'pendingVerify' => $canVerify
                ? $activeOrders->filter(fn (WorkOrder $wo) => $wo->status === WorkOrderStatus::PendingVerify
                    && ($hasBranchOversight || $reviewableDepartmentIds->contains($wo->target_department_id)))->count()
                : 0,
            'pendingExtends' => $canDecideExtends
                ? ExtendRequest::query()
                    ->whereIn('status', array_map(
                        fn (ExtendRequestStatus $s) => $s->value,
                        ExtendRequestStatus::pendingStates(),
                    ))
                    ->count()
                : 0,
        ];

        // ── 8. Operational Trend (7 / 14 / 30 hari, default 7) ───────────────
        $visibleWoIds = $baseQuery()->pluck('id');
        $operationalTrend = $this->computeOperationalTrend($baseQuery, $visibleWoIds, $today, $trendDays);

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
                    'onHold' => $onHoldCount,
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
            'calendar' => $calendar,
            'departmentSummary' => $departmentSummary,
            'composition' => $composition,
            'actionAlerts' => $actionAlerts,
            'operationalTrend' => $operationalTrend,
        ]);
    }

    /**
     * Build month-scoped calendar events for completed, in-progress, and pending WOs.
     *
     * @param  callable(): Builder  $baseQuery
     * @param  Collection<int, string>  $reviewableDepartmentIds
     * @return array{
     *     month: string,
     *     today: string,
     *     events: list<array<string, mixed>>,
     *     counts: array{all: int, pending: int, in_progress: int, completed: int, urgent: int}
     * }
     */
    private function buildCalendarPayload(
        callable $baseQuery,
        ?string $requestedMonth,
        CarbonImmutable $today,
        string $tz,
        User $user,
        Collection $reviewableDepartmentIds,
        bool $hasBranchOversight,
    ): array {
        try {
            $monthStart = $requestedMonth !== null
                ? CarbonImmutable::createFromFormat('Y-m', $requestedMonth, $tz)->startOfMonth()
                : $today->startOfMonth();
        } catch (\Throwable) {
            $monthStart = $today->startOfMonth();
        }

        $gridStart = $monthStart->startOfWeek(CarbonImmutable::MONDAY);
        $gridEnd = $monthStart->endOfMonth()->endOfWeek(CarbonImmutable::SUNDAY)->endOfDay();

        $gridStartDate = $gridStart->toDateString();
        $gridEndDate = $gridEnd->toDateString();

        $candidates = $baseQuery()
            ->whereNotIn('status', self::EXCLUDED_NON_WORK_STATUSES)
            ->with([
                'planning:id,work_order_id,tgl_jadwal,jam_mulai,jam_selesai',
                'targetDepartment:id,nama_department,kode_department',
            ])
            ->where(function (Builder $q) use ($gridStart, $gridEnd, $gridStartDate, $gridEndDate): void {
                $q->whereBetween('scheduled_date', [$gridStartDate, $gridEndDate])
                    ->orWhereBetween('deadline_date', [$gridStartDate, $gridEndDate])
                    ->orWhereBetween('created_at', [$gridStart, $gridEnd])
                    ->orWhere(function (Builder $closedQ) use ($gridStart, $gridEnd): void {
                        $closedQ->where('status', WorkOrderStatus::Closed->value)
                            ->whereBetween('updated_at', [$gridStart, $gridEnd]);
                    })
                    ->orWhereHas('planning', function (Builder $planQ) use ($gridStartDate, $gridEndDate): void {
                        $planQ->whereBetween('tgl_jadwal', [$gridStartDate, $gridEndDate]);
                    });
            })
            ->get([
                'id',
                'nomor_wo',
                'title',
                'location',
                'category',
                'status',
                'target_department_id',
                'assigned_employees',
                'scheduled_date',
                'deadline_date',
                'is_escalated',
                'extend_count',
                'created_at',
                'updated_at',
            ]);

        $activeTenant = Tenant::current();
        $escalationRules = $activeTenant !== null
            ? WoEscalationRule::withoutGlobalScope('tenant')
                ->where('tenant_id', $activeTenant->getKey())
                ->where('is_active', true)
                ->ordered()
                ->get(['id', 'days_overdue', 'label'])
            : collect();

        if ($escalationRules->isEmpty()) {
            $escalationRules = collect([
                (object) ['id' => null, 'days_overdue' => 7, 'label' => 'Manager Cabang'],
                (object) ['id' => null, 'days_overdue' => 10, 'label' => 'Direktur'],
                (object) ['id' => null, 'days_overdue' => 12, 'label' => 'Direktur'],
            ]);
        }

        $activeWoIds = $candidates
            ->whereNotIn('status', [WorkOrderStatus::Closed, WorkOrderStatus::OnHold])
            ->pluck('id')
            ->values();

        $escalationLogsByWoId = $activeWoIds->isNotEmpty()
            ? WoEscalationLog::withoutGlobalScope('tenant')
                ->whereIn('work_order_id', $activeWoIds)
                ->get(['work_order_id', 'wo_escalation_rule_id', 'days_overdue_snapshot', 'extend_cycle'])
                ->groupBy('work_order_id')
            : collect();

        $closedWoIds = $candidates
            ->where('status', WorkOrderStatus::Closed)
            ->pluck('id')
            ->values();

        $closedDateByWoId = collect();
        if ($closedWoIds->isNotEmpty()) {
            $closedDateByWoId = WorkOrderEvent::query()
                ->whereIn('work_order_id', $closedWoIds)
                ->where(function (Builder $q): void {
                    $q->whereIn('action', ['verified', 'closed'])
                        ->orWhere('to_status', WorkOrderStatus::Closed->value);
                })
                ->orderByDesc('created_at')
                ->get(['work_order_id', 'created_at'])
                ->unique('work_order_id')
                ->mapWithKeys(fn (WorkOrderEvent $ev) => [
                    (string) $ev->work_order_id => $ev->created_at?->timezone($tz)->toDateString(),
                ]);
        }

        $allAssignedIds = $candidates
            ->flatMap(fn (WorkOrder $wo) => is_array($wo->assigned_employees) ? $wo->assigned_employees : [])
            ->filter()
            ->unique()
            ->values();

        $employeeNamesMap = $allAssignedIds->isNotEmpty()
            ? Employee::query()->whereIn('id', $allAssignedIds)->pluck('nama_employee', 'id')
            : collect();

        $canReview = $user->can('work-order.review');
        $canAssign = $user->can('work-order.assign');
        $canVerify = $user->can('work-order.verify');
        $canSubmit = $user->can('work-order.submit');

        $bucketOrder = [
            'in_progress' => 1,
            'pending' => 2,
            'completed' => 3,
        ];

        $visualTierOrder = [
            'escalation_final' => 0,
            'escalation_2' => 1,
            'escalation_1' => 2,
            'open' => 3,
            'completed' => 4,
        ];

        $events = $candidates
            ->map(function (WorkOrder $wo) use (
                $closedDateByWoId,
                $employeeNamesMap,
                $escalationRules,
                $escalationLogsByWoId,
                $today,
                $tz,
                $user,
                $reviewableDepartmentIds,
                $hasBranchOversight,
                $canReview,
                $canAssign,
                $canVerify,
                $canSubmit,
            ): ?array {
                if ($wo->status === WorkOrderStatus::Closed) {
                    $calendarDate = $closedDateByWoId->get((string) $wo->getKey())
                        ?? $wo->updated_at?->timezone($tz)->toDateString()
                        ?? $wo->created_at?->timezone($tz)->toDateString();
                } elseif ($wo->planning?->tgl_jadwal !== null) {
                    $calendarDate = $wo->planning->tgl_jadwal->toDateString();
                } elseif ($wo->scheduled_date !== null) {
                    $calendarDate = $wo->scheduled_date->toDateString();
                } elseif ($wo->deadline_date !== null) {
                    $calendarDate = $wo->deadline_date->toDateString();
                } else {
                    $calendarDate = $wo->created_at?->timezone($tz)->toDateString();
                }

                if ($calendarDate === null) {
                    return null;
                }

                [$slaState, $slaLabel] = $this->resolveSla($wo, $today);

                $bucket = match ($wo->status) {
                    WorkOrderStatus::Closed => 'completed',
                    WorkOrderStatus::Assigned,
                    WorkOrderStatus::InProgress,
                    WorkOrderStatus::Revision => 'in_progress',
                    default => 'pending',
                };

                $isOnHold = $wo->status === WorkOrderStatus::OnHold;
                $daysLate = 0;
                $visualTier = 'open';
                $escalationLevelLabel = null;

                if ($wo->status === WorkOrderStatus::Closed) {
                    $visualTier = 'completed';
                } elseif ($isOnHold) {
                    // 4A: WO On-Hold tampil Hijau + ikon jeda agar kalender tetap 5 warna bersih.
                    $visualTier = 'open';
                } else {
                    if ($wo->deadline_date !== null && $today->gt($wo->deadline_date->startOfDay())) {
                        $daysLate = (int) $wo->deadline_date->startOfDay()->diffInDays($today);
                    }

                    $woLogs = ($escalationLogsByWoId->get((string) $wo->getKey()) ?? collect())
                        ->where('extend_cycle', (int) ($wo->extend_count ?? 0));

                    $totalTiers = $escalationRules->count();
                    $highestIndex = -1;

                    foreach ($escalationRules->values() as $idx => $rule) {
                        $matchedByDays = $daysLate >= (int) $rule->days_overdue;
                        $matchedByLog = $woLogs->contains(function ($log) use ($rule): bool {
                            if ($rule->id !== null && $log->wo_escalation_rule_id === $rule->id) {
                                return true;
                            }

                            return (int) $log->days_overdue_snapshot >= (int) $rule->days_overdue;
                        });

                        if ($matchedByDays || $matchedByLog) {
                            $highestIndex = $idx;
                        }
                    }

                    if ($highestIndex >= 0) {
                        $matchedRule = $escalationRules->values()->get($highestIndex);
                        $escalationLevelLabel = "Eskalasi H+{$matchedRule->days_overdue} · {$matchedRule->label}";

                        if ($totalTiers <= 1 || $highestIndex >= $totalTiers - 1) {
                            $visualTier = 'escalation_final';
                        } elseif ($totalTiers === 2 || $highestIndex === 0) {
                            $visualTier = 'escalation_1';
                        } else {
                            $visualTier = 'escalation_2';
                        }
                    }
                }

                $isUrgent = $wo->category->isUrgent()
                    || in_array($visualTier, ['escalation_1', 'escalation_2', 'escalation_final'], true)
                    || in_array($slaState, ['overdue', 'escalated'], true);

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

                $scheduledTime = null;
                if ($wo->planning?->jam_mulai) {
                    $startHm = substr((string) $wo->planning->jam_mulai, 0, 5);
                    $endHm = $wo->planning->jam_selesai ? substr((string) $wo->planning->jam_selesai, 0, 5) : null;
                    $scheduledTime = $endHm ? "{$startHm}–{$endHm}" : $startHm;
                }

                return [
                    'id' => $wo->getKey(),
                    'nomor_wo' => $wo->nomor_wo,
                    'title' => $wo->title,
                    'location' => $wo->location,
                    'category' => $wo->category->value,
                    'category_label' => $wo->category->label(),
                    'status' => $wo->status->value,
                    'status_label' => $wo->status->label(),
                    'bucket' => $bucket,
                    'visual_tier' => $visualTier,
                    'escalation_level_label' => $escalationLevelLabel,
                    'is_on_hold' => $isOnHold,
                    'days_late' => $daysLate,
                    'is_urgent' => $isUrgent,
                    'calendar_date' => $calendarDate,
                    'scheduled_date' => $wo->scheduled_date?->toDateString(),
                    'deadline_date' => $wo->deadline_date?->toDateString(),
                    'scheduled_time' => $scheduledTime,
                    'department' => $wo->targetDepartment ? [
                        'id' => $wo->targetDepartment->getKey(),
                        'name' => $wo->targetDepartment->nama_department ?? $wo->targetDepartment->kode_department,
                        'code' => $wo->targetDepartment->kode_department,
                    ] : null,
                    'assignees' => [
                        'names' => $names,
                        'count' => count($ids),
                    ],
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
            })
            ->filter(fn (?array $ev) => $ev !== null
                && $ev['calendar_date'] >= $gridStartDate
                && $ev['calendar_date'] <= $gridEndDate)
            ->sort(function (array $a, array $b) use ($visualTierOrder): int {
                $tierCmp = ($visualTierOrder[$a['visual_tier']] ?? 9) <=> ($visualTierOrder[$b['visual_tier']] ?? 9);
                if ($tierCmp !== 0) {
                    return $tierCmp;
                }

                return strcmp((string) $a['nomor_wo'], (string) $b['nomor_wo']);
            })
            ->values();

        $tierLabels = [
            'escalation_1' => $escalationRules->count() >= 2
                ? 'H+'.$escalationRules->values()->first()->days_overdue.' '.$escalationRules->values()->first()->label
                : 'Eskalasi Manager',
            'escalation_2' => $escalationRules->count() >= 3
                ? 'H+'.$escalationRules->values()->get(1)->days_overdue.' '.$escalationRules->values()->get(1)->label
                : 'Eskalasi Lanjut',
            'escalation_final' => 'H+'.$escalationRules->values()->last()->days_overdue.' '.$escalationRules->values()->last()->label.' (Akhir)',
        ];

        return [
            'month' => $monthStart->format('Y-m'),
            'today' => $today->toDateString(),
            'events' => $events->all(),
            'tier_labels' => $tierLabels,
            'counts' => [
                'all' => $events->count(),
                'pending' => $events->where('bucket', 'pending')->count(),
                'in_progress' => $events->where('bucket', 'in_progress')->count(),
                'completed' => $events->where('bucket', 'completed')->count(),
                'urgent' => $events->where('is_urgent', true)->count(),
                'open' => $events->where('visual_tier', 'open')->count(),
                'escalation_1' => $events->where('visual_tier', 'escalation_1')->count(),
                'escalation_2' => $events->where('visual_tier', 'escalation_2')->count(),
                'escalation_final' => $events->where('visual_tier', 'escalation_final')->count(),
            ],
        ];
    }

    /**
     * Unified department distribution + team readiness rows.
     *
     * @param  Collection<int, Department>  $departments
     * @param  Collection<int, WorkOrder>  $allVisibleOrders
     * @return list<array<string, mixed>>
     */
    private function buildDepartmentSummary(Collection $departments, Collection $allVisibleOrders): array
    {
        $totalOrders = max(1, $allVisibleOrders->count());
        $byDept = $allVisibleOrders->groupBy('target_department_id');

        return $departments
            ->map(function (Department $dept) use ($byDept, $totalOrders): array {
                /** @var Collection<int, WorkOrder> $deptWos */
                $deptWos = $byDept->get($dept->getKey(), collect());
                $closedWos = $deptWos->where('status', WorkOrderStatus::Closed);
                $activeWos = $deptWos->where('status', '!=', WorkOrderStatus::Closed);

                $inProgressWo = $activeWos->whereIn('status', [
                    WorkOrderStatus::Assigned,
                    WorkOrderStatus::InProgress,
                    WorkOrderStatus::Revision,
                ])->count();
                $activeWo = $activeWos->count();
                $pendingWo = max(0, $activeWo - $inProgressWo);
                $closedWo = $closedWos->count();
                $totalWo = $deptWos->count();
                $urgentWo = $activeWos->filter(fn (WorkOrder $wo) => $wo->category->isUrgent())->count();

                $assignedCount = $activeWos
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
                    'pending_wo' => $pendingWo,
                    'in_progress_wo' => $inProgressWo,
                    'closed_wo' => $closedWo,
                    'total_wo' => $totalWo,
                    'urgent_wo' => $urgentWo,
                    'assigned_count' => $assignedCount,
                    'total_employees' => $totalEmp,
                    'availability_label' => $availabilityLabel,
                    'status' => $status,
                    'share_pct' => (int) round(($totalWo / $totalOrders) * 100),
                ];
            })
            ->sort(function (array $a, array $b): int {
                $activeCmp = $b['active_wo'] <=> $a['active_wo'];
                if ($activeCmp !== 0) {
                    return $activeCmp;
                }
                $totalCmp = $b['total_wo'] <=> $a['total_wo'];
                if ($totalCmp !== 0) {
                    return $totalCmp;
                }

                return strcmp((string) $a['name'], (string) $b['name']);
            })
            ->take(8)
            ->values()
            ->all();
    }

    /**
     * Mutually exclusive composition slices for the executive Donut chart.
     *
     * @param  Collection<int, WorkOrder>  $allVisibleOrders
     * @return array{
     *     total: int,
     *     byStatus: list<array{key: string, label: string, count: int, percentage: int}>,
     *     byCategory: list<array{key: string, label: string, count: int, percentage: int}>
     * }
     */
    private function buildComposition(Collection $allVisibleOrders, CarbonImmutable $today): array
    {
        $total = $allVisibleOrders->count();
        $denom = max(1, $total);

        $completedCount = 0;
        $overdueCount = 0;
        $onHoldCount = 0;
        $inProgressCount = 0;
        $pendingCount = 0;

        foreach ($allVisibleOrders as $wo) {
            if ($wo->status === WorkOrderStatus::Closed) {
                $completedCount++;

                continue;
            }

            if ($wo->status === WorkOrderStatus::OnHold) {
                $onHoldCount++;

                continue;
            }

            $isOverdue = $wo->is_escalated
                || ($wo->deadline_date !== null && $wo->deadline_date->lt($today));

            if ($isOverdue) {
                $overdueCount++;

                continue;
            }

            if (in_array($wo->status, [
                WorkOrderStatus::Assigned,
                WorkOrderStatus::InProgress,
                WorkOrderStatus::Revision,
            ], true)) {
                $inProgressCount++;

                continue;
            }

            $pendingCount++;
        }

        $byStatus = [
            [
                'key' => 'completed',
                'label' => 'Selesai',
                'count' => $completedCount,
                'percentage' => (int) round(($completedCount / $denom) * 100),
            ],
            [
                'key' => 'in_progress',
                'label' => 'Dikerjakan',
                'count' => $inProgressCount,
                'percentage' => (int) round(($inProgressCount / $denom) * 100),
            ],
            [
                'key' => 'on_hold',
                'label' => 'Tertunda',
                'count' => $onHoldCount,
                'percentage' => (int) round(($onHoldCount / $denom) * 100),
            ],
            [
                'key' => 'pending',
                'label' => 'Pending',
                'count' => $pendingCount,
                'percentage' => (int) round(($pendingCount / $denom) * 100),
            ],
            [
                'key' => 'overdue',
                'label' => 'Telat / Eskalasi',
                'count' => $overdueCount,
                'percentage' => (int) round(($overdueCount / $denom) * 100),
            ],
        ];

        $byCategory = collect(WorkOrderCategory::cases())
            ->map(function (WorkOrderCategory $cat) use ($allVisibleOrders, $denom): array {
                $count = $allVisibleOrders->where('category', $cat)->count();

                return [
                    'key' => $cat->value,
                    'label' => $cat->label(),
                    'count' => $count,
                    'percentage' => (int) round(($count / $denom) * 100),
                ];
            })
            ->values()
            ->all();

        return [
            'total' => $total,
            'byStatus' => $byStatus,
            'byCategory' => $byCategory,
        ];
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
            $requestService = app(\App\Services\WorkOrderRequestService::class);
            $handled = $requestService->handledUnitIds($user);
            $approvableWoIds = $requestService->originApprovableWorkOrderIds($user);
            $mergedDepartments = $reviewableDepartmentIds->merge($handled['departments'])->unique()->values();
            $query->visibleFor($user, $mergedDepartments, $handled['divisions'], $approvableWoIds);
        }

        return $query;
    }

    /**
     * Hitung metrik Daily Work hari ini secara anti-bias:
     * menggabungkan baris daily_works wajib (`template`/`adhoc`) dengan template
     * aktif hari ini yang belum ter-materialize, mengecualikan status `excused`,
     * serta melaporkan Aktivitas Mandiri (`self_log`) secara terpisah.
     *
     * @param  Collection<int, string>  $reviewableDepartmentIds
     * @return array{completionRate: int, done: int, inProgress: int, pending: int, submitted: int, excused: int, selfLogVerified: int, total: int, source: string}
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
                    ->whereNull('banned_at')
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

        $selfLogVerified = (clone $dailyQuery)
            ->where('source', DailyWork::SOURCE_SELF_LOG)
            ->whereIn('status', [DailyWork::STATUS_VERIFIED, DailyWork::STATUS_DONE])
            ->count();

        $todayItems = $dailyQuery
            ->where('source', '!=', DailyWork::SOURCE_SELF_LOG)
            ->get(['id', 'status', 'template_id', 'employee_id']);

        $weekday = $today->dayOfWeek;
        $templateQuery = DailyWorkTemplate::query()
            ->where('is_active', true)
            ->whereHas('employee', fn (Builder $emp) => $emp->whereNull('banned_at'));

        if ($employeeFilterIds !== null) {
            $templateQuery->whereIn('employee_id', $employeeFilterIds);
        } elseif (! $hasBranchOversight) {
            $templateQuery->whereRaw('1 = 0');
        }

        $scheduledTemplates = $templateQuery->get(['id', 'weekdays'])
            ->filter(fn (DailyWorkTemplate $tpl) => is_array($tpl->weekdays) && in_array($weekday, $tpl->weekdays, true));

        $materializedTemplateIds = $todayItems->pluck('template_id')->filter()->flip();
        $unmaterializedCount = $scheduledTemplates
            ->filter(fn (DailyWorkTemplate $tpl) => ! isset($materializedTemplateIds[$tpl->getKey()]))
            ->count();

        $done = $todayItems->whereIn('status', [DailyWork::STATUS_VERIFIED, DailyWork::STATUS_DONE])->count();
        $submitted = $todayItems->where('status', DailyWork::STATUS_SUBMITTED)->count();
        $inProgress = $todayItems->whereIn('status', [DailyWork::STATUS_IN_PROGRESS, DailyWork::STATUS_SUBMITTED])->count();
        $excused = $todayItems->where('status', DailyWork::STATUS_EXCUSED)->count();
        $pending = $todayItems->whereIn('status', [DailyWork::STATUS_PENDING, DailyWork::STATUS_REJECTED])->count()
            + $unmaterializedCount;

        $effectiveTotal = $done + $inProgress + $pending;
        $completionRate = $effectiveTotal > 0
            ? (int) round(($done / $effectiveTotal) * 100)
            : 0;

        return [
            'completionRate' => $completionRate,
            'done' => $done,
            'inProgress' => $inProgress,
            'pending' => $pending,
            'submitted' => $submitted,
            'excused' => $excused,
            'selfLogVerified' => $selfLogVerified,
            'total' => $effectiveTotal,
            'source' => $todayItems->isNotEmpty() ? 'daily_works' : 'templates',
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
     * @param  callable(): Builder  $baseQuery
     * @param  Collection<int, string>  $visibleWoIds
     * @return array{
     *     days: int,
     *     series: list<array{date: string, label: string, fullLabel: string, opened: int, resolved: int, net: int}>,
     *     summary: array{totalOpened: int, totalResolved: int, resolutionRate: int, netBacklog: int, avgOpenedPerDay: float}
     * }
     */
    private function computeOperationalTrend(
        callable $baseQuery,
        Collection $visibleWoIds,
        CarbonImmutable $today,
        int $trendDays,
    ): array {
        $start = $today->subDays($trendDays - 1)->startOfDay();
        $end = $today->endOfDay();

        $openedCounts = $baseQuery()
            ->whereNotIn('status', self::EXCLUDED_NON_WORK_STATUSES)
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

        $series = [];
        $totalOpened = 0;
        $totalResolved = 0;

        for ($i = $trendDays - 1; $i >= 0; $i--) {
            $day = $today->subDays($i);
            $key = $day->toDateString();
            $opened = (int) $openedCounts->get($key, 0);
            $resolved = (int) $resolvedCounts->get($key, 0);

            $totalOpened += $opened;
            $totalResolved += $resolved;

            $series[] = [
                'date' => $key,
                'label' => $trendDays === 7
                    ? $day->locale('id')->translatedFormat('D, j')
                    : $day->locale('id')->translatedFormat('j M'),
                'fullLabel' => $day->locale('id')->translatedFormat('l, j M Y'),
                'opened' => $opened,
                'resolved' => $resolved,
                'net' => $opened - $resolved,
            ];
        }

        $resolutionRate = $totalOpened > 0
            ? (int) round(($totalResolved / $totalOpened) * 100)
            : ($totalResolved > 0 ? 100 : 0);

        return [
            'days' => $trendDays,
            'series' => $series,
            'summary' => [
                'totalOpened' => $totalOpened,
                'totalResolved' => $totalResolved,
                'resolutionRate' => $resolutionRate,
                'netBacklog' => $totalOpened - $totalResolved,
                'avgOpenedPerDay' => round($totalOpened / max(1, $trendDays), 1),
            ],
        ];
    }
}
