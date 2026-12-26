<?php

namespace App\Http\Controllers;

use App\ExtendRequestStatus;
use App\Http\Requests\WorkOrder\AssignWorkOrderRequest;
use App\Http\Requests\WorkOrder\CancelWorkOrderRequest;
use App\Http\Requests\WorkOrder\RejectWorkOrderRequest;
use App\Http\Requests\WorkOrder\ReviewWorkOrderRequest;
use App\Http\Requests\WorkOrder\UpdateWorkOrderRequest;
use App\Models\AuditEvent;
use App\Models\Department;
use App\Models\Employee;
use App\Models\ExtendRequest;
use App\Models\Location;
use App\Models\Position;
use App\Models\Tenant;
use App\Models\User;
use App\Models\WorkData;
use App\Models\WorkOrder;
use App\Models\WorkOrderEvent;
use App\Models\WorkOrderHold;
use App\Models\WorkOrderWorkLog;
use App\Models\WorkTimeLog;
use App\Models\WorkType;
use App\Services\ExtendRequestService;
use App\Services\TenantAccess;
use App\Services\WorkOrderHoldService;
use App\Services\WorkOrderRequestService;
use App\Services\WorkOrderService;
use App\Services\WorkTimeLogService;
use App\Support\CsvExport;
use App\WorkOrderCategory;
use App\WorkOrderHoldCategory;
use App\WorkOrderIncidentType;
use App\WorkOrderStatus;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

class WorkOrderController extends Controller
{
    public function __construct(
        private WorkOrderService $workOrderService,
        private ExtendRequestService $extendRequestService,
        private WorkOrderRequestService $requestService,
        private WorkTimeLogService $workTimeLogService,
        private TenantAccess $tenantAccess,
        private WorkOrderHoldService $holdService,
    ) {}

    public function index(Request $request): Response
    {
        $user = $request->user();

        $validated = $request->validate([
            'tab' => ['nullable', 'in:all,mine,unit,on_hold,archive'],
            'direction' => ['nullable', 'in:all,internal,outgoing,incoming'],
            'search' => ['nullable', 'string', 'max:255'],
            'department_id' => ['nullable', 'string'],
            'location_id' => ['nullable', 'uuid'],
            'status' => ['nullable', 'string', 'max:50'],
            'category' => ['nullable', 'string', 'max:50'],
            'incident_type' => ['nullable', 'in:operational,incident,accident'],
            'from' => ['nullable', 'date'],
            'to' => ['nullable', 'date'],
            'post_mortem' => ['nullable', 'in:pending,finalized'],
            'handover' => ['nullable', 'in:pending'],
        ]);

        $tab = $validated['tab'] ?? 'all';
        $direction = $validated['direction'] ?? 'all';
        $hasOversight = $user->isSuperAdmin()
            || $user->hasAnyRole(['admin_tenant', 'general_manager', 'deputy_general_manager', 'viewer']);

        $handled = $hasOversight ? ['departments' => collect(), 'divisions' => collect()] : $this->requestService->handledUnitIds($user);
        $approvableWoIds = $hasOversight ? collect() : $this->requestService->originApprovableWorkOrderIds($user);

        $baseScope = function () use ($hasOversight, $user, $handled, $approvableWoIds): Builder {
            $query = WorkOrder::query();

            if (! $hasOversight) {
                $query->visibleFor($user, $handled['departments'], $handled['divisions'], $approvableWoIds);
            }

            return $query;
        };

        $closedScope = fn (): Builder => $baseScope()->where('status', WorkOrderStatus::Closed->value);

        $allCount = $baseScope()->count();
        $archiveCount = $closedScope()->count();
        $onHoldCount = $baseScope()->where('status', WorkOrderStatus::OnHold->value)->count();
        $inProgressGlobalCount = $baseScope()->whereIn('status', [
            WorkOrderStatus::Assigned->value,
            WorkOrderStatus::InProgress->value,
            WorkOrderStatus::Revision->value,
        ])->count();
        $pendingGlobalCount = $baseScope()->whereIn('status', [
            WorkOrderStatus::PendingDeptApproval->value,
            WorkOrderStatus::WaitingHod->value,
            WorkOrderStatus::HodApproved->value,
            WorkOrderStatus::Scheduled->value,
            WorkOrderStatus::PendingVerify->value,
        ])->count();
        $mineCount = $baseScope()
            ->where(function (Builder $q) use ($user): void {
                $q->where('requester_user_id', $user->getKey())
                    ->orWhereHas('mergedRequests', fn (Builder $m) => $m
                        ->withoutGlobalScope('tenant')
                        ->where('requester_user_id', $user->getKey()));
            })
            ->count();

        $handoverCount = $baseScope()
            ->where('awaiting_shift_handover', true)
            ->whereIn('status', [
                WorkOrderStatus::Assigned->value,
                WorkOrderStatus::InProgress->value,
                WorkOrderStatus::Revision->value,
            ])
            ->count();

        $canVerify = $user->can('work-order.verify') || $user->isSuperAdmin();
        $unitPendingIds = $baseScope()
            ->where(function (Builder $q): void {
                $q->whereIn('status', [
                    WorkOrderStatus::WaitingHod->value,
                    WorkOrderStatus::PendingVerify->value,
                    WorkOrderStatus::HodApproved->value,
                ])->orWhere(function (Builder $handoverQ): void {
                    $handoverQ->where('awaiting_shift_handover', true)
                        ->whereIn('status', [
                            WorkOrderStatus::Assigned->value,
                            WorkOrderStatus::InProgress->value,
                            WorkOrderStatus::Revision->value,
                        ]);
                });
            })
            ->get([
                'id',
                'tenant_id',
                'target_tenant_id',
                'target_department_id',
                'target_division_id',
                'pic_leader_employee_id',
                'assigned_employees',
                'awaiting_shift_handover',
                'released_at',
                'requester_user_id',
                'status',
            ])
            ->filter(function (WorkOrder $wo) use ($user, $canVerify): bool {
                $isPicLeader = $user->employee_id !== null
                    && $wo->pic_leader_employee_id !== null
                    && (string) $wo->pic_leader_employee_id === (string) $user->employee_id;

                if ($wo->status === WorkOrderStatus::WaitingHod) {
                    return $this->requestService->isTargetHandler($user, $wo);
                }

                if ($wo->status === WorkOrderStatus::HodApproved) {
                    if ($wo->pic_leader_employee_id !== null && empty($wo->assigned_employees)) {
                        return $isPicLeader || $this->requestService->isTargetHandler($user, $wo);
                    }

                    return false;
                }

                if ($wo->status === WorkOrderStatus::PendingVerify) {
                    return $canVerify && ($isPicLeader || $this->canActOnTarget($user, $wo));
                }

                if ($wo->awaiting_shift_handover && in_array($wo->status, [
                    WorkOrderStatus::Assigned,
                    WorkOrderStatus::InProgress,
                    WorkOrderStatus::Revision,
                ], true)) {
                    return $isPicLeader || $this->requestService->isTargetHandler($user, $wo);
                }

                return false;
            })
            ->pluck('id')
            ->values();
        $unitCount = $unitPendingIds->count();
        $finalizedCount = $closedScope()
            ->whereHas('workData', fn (Builder $q) => $q->withoutGlobalScope('tenant')->whereNotNull('finalized_at'))
            ->count();
        $pendingPostMortemCount = $closedScope()
            ->whereHas('workData', fn (Builder $q) => $q->withoutGlobalScope('tenant')->whereNull('finalized_at'))
            ->count();

        $avgHoursRaw = WorkData::withoutGlobalScope('tenant')
            ->whereIn('work_order_id', $closedScope()->select('id'))
            ->whereNotNull('jam_pengerjaan')
            ->avg('jam_pengerjaan');

        $activeTenantId = tenant()?->getTenantKey();

        $query = $baseScope()
            ->with([
                'tenant:id,code,name',
                'targetTenant:id,code,name',
                'requester',
                'targetDepartment',
                'targetDivision',
                'targetPosition:id,nama_position',
                'workType:id,code,name,is_other',
                'picLeader:id,nama_employee',
                'workData.picLead:id,name',
                'workData.pekerja.employee:id,nama_employee',
                'activeHold.notifiedDepartment:id,nama_department',
                'activeHold.blockingWorkOrder:id,nomor_wo,status',
            ])
            ->withCount(['mergedRequests', 'childWorkOrders']);

        if ($direction !== 'all' && $activeTenantId !== null) {
            match ($direction) {
                'internal' => $query
                    ->where('tenant_id', $activeTenantId)
                    ->where('target_tenant_id', $activeTenantId),
                'outgoing' => $query
                    ->where('tenant_id', $activeTenantId)
                    ->where('target_tenant_id', '!=', $activeTenantId),
                'incoming' => $query
                    ->where('target_tenant_id', $activeTenantId)
                    ->where('tenant_id', '!=', $activeTenantId),
                default => null,
            };
        }

        if (filled($validated['search'] ?? null)) {
            $search = $validated['search'];
            $query->where(fn (Builder $term) => $term
                ->where('title', 'like', "%{$search}%")
                ->orWhere('nomor_wo', 'like', "%{$search}%"));
        }

        if (filled($validated['department_id'] ?? null)) {
            $query->where('target_department_id', $validated['department_id']);
        }

        if (filled($validated['location_id'] ?? null)) {
            $activeTenantForLoc = tenant()?->getTenantKey();
            $filterLocIds = $activeTenantForLoc !== null
                ? Location::selfAndDescendantIds($validated['location_id'], $activeTenantForLoc)
                : [$validated['location_id']];
            $query->whereIn('location_id', $filterLocIds);
        }

        if ($tab === 'mine') {
            $query->where(function (Builder $q) use ($user): void {
                $q->where('requester_user_id', $user->getKey())
                    ->orWhereHas('mergedRequests', fn (Builder $m) => $m
                        ->withoutGlobalScope('tenant')
                        ->where('requester_user_id', $user->getKey()));
            });
        } elseif ($tab === 'unit') {
            if ($unitPendingIds->isEmpty()) {
                $query->whereRaw('1 = 0');
            } else {
                $query->whereIn('id', $unitPendingIds->all());
            }
        } elseif ($tab === 'on_hold') {
            $query->where('status', WorkOrderStatus::OnHold->value);
        }

        if ($tab === 'archive') {
            $query->where('status', WorkOrderStatus::Closed->value);

            if (filled($validated['from'] ?? null)) {
                $fromDate = Carbon::parse($validated['from'])->startOfDay();
                $query->whereHas('workData', fn (Builder $q) => $q->withoutGlobalScope('tenant')->where('tgl_selesai_aktual', '>=', $fromDate));
            }

            if (filled($validated['to'] ?? null)) {
                $toDate = Carbon::parse($validated['to'])->endOfDay();
                $query->whereHas('workData', fn (Builder $q) => $q->withoutGlobalScope('tenant')->where('tgl_selesai_aktual', '<=', $toDate));
            }

            if (($validated['post_mortem'] ?? null) === 'finalized') {
                $query->whereHas('workData', fn (Builder $q) => $q->withoutGlobalScope('tenant')->whereNotNull('finalized_at'));
            } elseif (($validated['post_mortem'] ?? null) === 'pending') {
                $query->whereHas('workData', fn (Builder $q) => $q->withoutGlobalScope('tenant')->whereNull('finalized_at'));
            }

            $query->orderByDesc('updated_at');
        } else {
            if (filled($validated['status'] ?? null)) {
                $query->where('status', $validated['status']);
            }

            if (filled($validated['category'] ?? null)) {
                $query->where('category', $validated['category']);
            }

            if (filled($validated['incident_type'] ?? null)) {
                $query->where('incident_type', $validated['incident_type']);
            }

            if (($validated['handover'] ?? null) === 'pending') {
                $query->where('awaiting_shift_handover', true);
            }

            $query->orderByDesc('created_at');
        }

        $workOrders = $query
            ->paginate(10)
            ->withQueryString();

        $activeStatusBlacklist = [
            WorkOrderStatus::Closed,
            WorkOrderStatus::Cancelled,
            WorkOrderStatus::Merged,
        ];

        $allAssignedIds = $workOrders->getCollection()
            ->reject(fn (WorkOrder $wo): bool => in_array($wo->status, $activeStatusBlacklist, true))
            ->flatMap(fn (WorkOrder $wo): array => is_array($wo->assigned_employees) ? $wo->assigned_employees : [])
            ->filter(fn ($id): bool => is_string($id) && $id !== '')
            ->unique()
            ->values();

        $bannedEmployeeIds = $allAssignedIds->isNotEmpty()
            ? Employee::withoutGlobalScope('tenant')
                ->whereIn('id', $allAssignedIds->all())
                ->whereNotNull('banned_at')
                ->pluck('id')
                ->map(fn ($id): string => (string) $id)
                ->flip()
                ->all()
            : [];

        $workOrders = $workOrders->through(function (WorkOrder $workOrder) use ($bannedEmployeeIds, $activeStatusBlacklist): array {
            [$deadlineState, $deadlineLabel] = $this->deadlineState($workOrder);
            $workData = $workOrder->workData;
            $bannedCount = 0;

            if (! in_array($workOrder->status, $activeStatusBlacklist, true) && is_array($workOrder->assigned_employees)) {
                foreach ($workOrder->assigned_employees as $empId) {
                    if (is_string($empId) && isset($bannedEmployeeIds[$empId])) {
                        $bannedCount++;
                    }
                }
            }

            return [
                'id' => $workOrder->getKey(),
                'nomor_wo' => $workOrder->nomor_wo,
                'title' => $workOrder->title,
                'description' => $workOrder->description,
                'location' => $workOrder->location,
                'location_id' => $workOrder->location_id,
                'location_detail' => $workOrder->location_detail,
                'category' => $workOrder->category->value,
                'incident_type' => $workOrder->incident_type?->value ?? 'operational',
                'loss_impact_type' => $workOrder->loss_impact_type,
                'estimated_loss_amount' => $workOrder->estimated_loss_amount,
                'loss_impact_notes' => $workOrder->loss_impact_notes,
                'status' => $workOrder->status->value,
                'scheduled_date' => $workOrder->scheduled_date?->toDateString(),
                'deadline_date' => $workOrder->deadline_date?->toDateString(),
                'created_at' => $workOrder->created_at?->toIso8601String(),
                'updated_at' => $workOrder->updated_at?->toIso8601String(),
                'is_cross_branch' => $workOrder->isCrossBranch(),
                'work_type_label' => $workOrder->resolvedWorkTypeLabel(),
                'personnel_count' => $workOrder->personnel_count,
                'parent_work_order_id' => $workOrder->parent_work_order_id,
                'merged_into_work_order_id' => $workOrder->merged_into_work_order_id,
                'merged_requests_count' => (int) ($workOrder->merged_requests_count ?? 0),
                'child_work_orders_count' => (int) ($workOrder->child_work_orders_count ?? 0),
                'progress_percent' => (int) ($workOrder->progress_percent ?? 0),
                'total_hold_minutes' => (int) ($workOrder->total_hold_minutes ?? 0),
                'awaiting_shift_handover' => (bool) $workOrder->awaiting_shift_handover,
                'handover_next_shift' => $workOrder->handover_next_shift,
                'dispatch_mode' => $workOrder->dispatch_mode ?? 'specific',
                'is_unclaimed_pool' => $workOrder->isUnclaimedPool(),
                'target_position_name' => $workOrder->targetPosition?->nama_position,
                'pic_leader_name' => $workOrder->picLeader?->nama_employee,
                'has_banned_assignee' => $bannedCount > 0,
                'banned_assignees_count' => $bannedCount,
                'active_hold' => $workOrder->activeHold === null ? null : [
                    'id' => $workOrder->activeHold->getKey(),
                    'category' => $workOrder->activeHold->category->value,
                    'category_label' => $workOrder->activeHold->category->label(),
                    'reason' => $workOrder->activeHold->reason,
                    'material_name' => $workOrder->activeHold->material_name,
                    'eta_date' => $workOrder->activeHold->eta_date?->toDateString(),
                    'started_at' => $workOrder->activeHold->started_at?->toIso8601String(),
                    'notified_department_name' => $workOrder->activeHold->notifiedDepartment?->nama_department,
                    'blocking_nomor_wo' => $workOrder->activeHold->blockingWorkOrder?->nomor_wo,
                ],
                'origin_tenant' => $workOrder->tenant ? [
                    'id' => $workOrder->tenant->getKey(),
                    'code' => $workOrder->tenant->code,
                    'name' => $workOrder->tenant->name,
                ] : null,
                'target_tenant' => $workOrder->targetTenant ? [
                    'id' => $workOrder->targetTenant->getKey(),
                    'code' => $workOrder->targetTenant->code,
                    'name' => $workOrder->targetTenant->name,
                ] : null,
                'requester' => $workOrder->requester ? [
                    'id' => $workOrder->requester->getKey(),
                    'name' => $workOrder->requester->name,
                ] : null,
                'target_department' => $workOrder->targetDepartment ? [
                    'id' => $workOrder->targetDepartment->getKey(),
                    'nama_department' => $workOrder->targetDepartment->nama_department,
                ] : null,
                'target_division' => $workOrder->targetDivision ? [
                    'id' => $workOrder->targetDivision->getKey(),
                    'nama_division' => $workOrder->targetDivision->nama_division,
                ] : null,
                'target_unit_label' => $workOrder->targetUnitLabel(),
                'deadline_state' => $deadlineState,
                'deadline_label' => $deadlineLabel,
                'work_data' => $workData === null ? null : [
                    'id' => $workData->getKey(),
                    'no_kerja' => $workData->no_kerja,
                    'tgl_mulai_aktual' => $workData->tgl_mulai_aktual?->toDateString(),
                    'tgl_selesai_aktual' => $workData->tgl_selesai_aktual?->toDateString(),
                    'jam_pengerjaan' => $workData->jam_pengerjaan !== null ? (string) $workData->jam_pengerjaan : null,
                    'active_man_hours' => $workData->active_man_hours !== null ? (string) $workData->active_man_hours : null,
                    'on_hold_hours' => $workData->on_hold_hours !== null ? (string) $workData->on_hold_hours : null,
                    'net_lead_hours' => $workData->net_lead_hours !== null ? (string) $workData->net_lead_hours : null,
                    'finalized_at' => $workData->finalized_at?->toIso8601String(),
                    'pic_lead_name' => $workData->picLead?->name,
                    'pekerja' => $workData->pekerja->map(fn ($p) => $p->employee?->nama_employee ?? $p->nama_employee)->values()->all(),
                ],
            ];
        });

        $pendingReceiptCount = $baseScope()
            ->where('status', WorkOrderStatus::WaitingHod->value)
            ->get(['id', 'tenant_id', 'target_tenant_id', 'target_department_id', 'target_division_id', 'released_at', 'requester_user_id'])
            ->filter(fn (WorkOrder $wo): bool => $this->requestService->isTargetHandler($user, $wo))
            ->count();

        return Inertia::render('work-orders/index', [
            'workOrders' => $workOrders,
            'tab' => $tab,
            'filters' => [
                'search' => $validated['search'] ?? '',
                'direction' => $direction,
                'department_id' => $validated['department_id'] ?? null,
                'location_id' => $validated['location_id'] ?? null,
                'status' => $validated['status'] ?? null,
                'category' => $validated['category'] ?? null,
                'incident_type' => $validated['incident_type'] ?? null,
                'from' => $validated['from'] ?? null,
                'to' => $validated['to'] ?? null,
                'post_mortem' => $validated['post_mortem'] ?? null,
                'handover' => $validated['handover'] ?? null,
            ],
            'departments' => Department::query()
                ->orderBy('nama_department')
                ->get(['id', 'nama_department']),
            'locations' => $this->activeLocationsFilterPayload(),
            'tabCounts' => [
                'all' => $allCount,
                'mine' => $mineCount,
                'unit' => $unitCount,
                'onHold' => $onHoldCount,
                'archive' => $archiveCount,
                'pendingPostMortem' => $pendingPostMortemCount,
                'pendingReceipt' => $pendingReceiptCount,
                'handover' => $handoverCount,
            ],
            'allStats' => [
                'total' => $allCount,
                'completed' => $archiveCount,
                'inProgress' => $inProgressGlobalCount,
                'onHold' => $onHoldCount,
                'pending' => $pendingGlobalCount,
            ],
            'archiveStats' => [
                'totalClosed' => $archiveCount,
                'finalizedCount' => $finalizedCount,
                'pendingCount' => $pendingPostMortemCount,
                'avgHours' => $avgHoursRaw !== null ? round((float) $avgHoursRaw, 1) : null,
            ],
        ]);
    }

    /**
     * Ekspor CSV daftar Work Order sesuai filter & tab aktif (UTF-8 BOM).
     */
    public function export(Request $request): StreamedResponse
    {
        Gate::authorize('work-order.read');

        $user = $request->user();
        $validated = $request->validate([
            'tab' => ['nullable', 'in:all,mine,unit,on_hold,archive'],
            'direction' => ['nullable', 'in:all,internal,outgoing,incoming'],
            'search' => ['nullable', 'string', 'max:255'],
            'department_id' => ['nullable', 'string'],
            'location_id' => ['nullable', 'uuid'],
            'status' => ['nullable', 'string', 'max:50'],
            'category' => ['nullable', 'string', 'max:50'],
            'incident_type' => ['nullable', 'in:operational,incident,accident'],
            'from' => ['nullable', 'date'],
            'to' => ['nullable', 'date'],
            'post_mortem' => ['nullable', 'in:pending,finalized'],
            'handover' => ['nullable', 'in:pending'],
        ]);

        $tab = $validated['tab'] ?? 'all';
        $direction = $validated['direction'] ?? 'all';
        $hasOversight = $user->isSuperAdmin()
            || $user->hasAnyRole(['admin_tenant', 'general_manager', 'deputy_general_manager', 'viewer']);

        $handled = $hasOversight ? ['departments' => collect(), 'divisions' => collect()] : $this->requestService->handledUnitIds($user);
        $approvableWoIds = $hasOversight ? collect() : $this->requestService->originApprovableWorkOrderIds($user);
        $activeTenantId = tenant()?->getTenantKey();

        $query = WorkOrder::query()
            ->with([
                'tenant:id,code,name',
                'targetTenant:id,code,name',
                'requester:id,name',
                'targetDepartment:id,nama_department',
                'targetDivision:id,nama_division',
                'workType:id,code,name,is_other',
                'workData',
            ]);

        if (! $hasOversight) {
            $query->visibleFor($user, $handled['departments'], $handled['divisions'], $approvableWoIds);
        }

        if ($direction !== 'all' && $activeTenantId !== null) {
            match ($direction) {
                'internal' => $query
                    ->where('tenant_id', $activeTenantId)
                    ->where('target_tenant_id', $activeTenantId),
                'outgoing' => $query
                    ->where('tenant_id', $activeTenantId)
                    ->where('target_tenant_id', '!=', $activeTenantId),
                'incoming' => $query
                    ->where('target_tenant_id', $activeTenantId)
                    ->where('tenant_id', '!=', $activeTenantId),
                default => null,
            };
        }

        if (filled($validated['search'] ?? null)) {
            $search = $validated['search'];
            $query->where(fn (Builder $term) => $term
                ->where('title', 'like', "%{$search}%")
                ->orWhere('nomor_wo', 'like', "%{$search}%"));
        }

        if (filled($validated['department_id'] ?? null)) {
            $query->where('target_department_id', $validated['department_id']);
        }

        if (filled($validated['location_id'] ?? null)) {
            $activeTenantForLoc = tenant()?->getTenantKey();
            $filterLocIds = $activeTenantForLoc !== null
                ? Location::selfAndDescendantIds($validated['location_id'], $activeTenantForLoc)
                : [$validated['location_id']];
            $query->whereIn('location_id', $filterLocIds);
        }

        if ($tab === 'mine') {
            $query->where(function (Builder $q) use ($user): void {
                $q->where('requester_user_id', $user->getKey())
                    ->orWhereHas('mergedRequests', fn (Builder $m) => $m
                        ->withoutGlobalScope('tenant')
                        ->where('requester_user_id', $user->getKey()));
            });
        } elseif ($tab === 'unit') {
            $canVerify = $user->can('work-order.verify') || $user->isSuperAdmin();
            $unitPendingIds = (clone $query)
                ->where(function (Builder $q): void {
                    $q->whereIn('status', [
                        WorkOrderStatus::WaitingHod->value,
                        WorkOrderStatus::PendingVerify->value,
                        WorkOrderStatus::HodApproved->value,
                    ])->orWhere(function (Builder $handoverQ): void {
                        $handoverQ->where('awaiting_shift_handover', true)
                            ->whereIn('status', [
                                WorkOrderStatus::Assigned->value,
                                WorkOrderStatus::InProgress->value,
                                WorkOrderStatus::Revision->value,
                            ]);
                    });
                })
                ->get([
                    'id',
                    'tenant_id',
                    'target_tenant_id',
                    'target_department_id',
                    'target_division_id',
                    'pic_leader_employee_id',
                    'assigned_employees',
                    'awaiting_shift_handover',
                    'released_at',
                    'requester_user_id',
                    'status',
                ])
                ->filter(function (WorkOrder $wo) use ($user, $canVerify): bool {
                    $isPicLeader = $user->employee_id !== null
                        && $wo->pic_leader_employee_id !== null
                        && (string) $wo->pic_leader_employee_id === (string) $user->employee_id;

                    if ($wo->status === WorkOrderStatus::WaitingHod) {
                        return $this->requestService->isTargetHandler($user, $wo);
                    }

                    if ($wo->status === WorkOrderStatus::HodApproved) {
                        return $wo->pic_leader_employee_id !== null
                            && empty($wo->assigned_employees)
                            && ($isPicLeader || $this->requestService->isTargetHandler($user, $wo));
                    }

                    if ($wo->status === WorkOrderStatus::PendingVerify) {
                        return $canVerify && ($isPicLeader || $this->canActOnTarget($user, $wo));
                    }

                    return $wo->awaiting_shift_handover
                        && ($isPicLeader || $this->requestService->isTargetHandler($user, $wo));
                })
                ->pluck('id');

            if ($unitPendingIds->isEmpty()) {
                $query->whereRaw('1 = 0');
            } else {
                $query->whereIn('id', $unitPendingIds->all());
            }
        } elseif ($tab === 'on_hold') {
            $query->where('status', WorkOrderStatus::OnHold->value);
        }

        if ($tab === 'archive') {
            $query->where('status', WorkOrderStatus::Closed->value);

            if (filled($validated['from'] ?? null)) {
                $fromDate = Carbon::parse($validated['from'])->startOfDay();
                $query->whereHas('workData', fn (Builder $q) => $q->withoutGlobalScope('tenant')->where('tgl_selesai_aktual', '>=', $fromDate));
            }

            if (filled($validated['to'] ?? null)) {
                $toDate = Carbon::parse($validated['to'])->endOfDay();
                $query->whereHas('workData', fn (Builder $q) => $q->withoutGlobalScope('tenant')->where('tgl_selesai_aktual', '<=', $toDate));
            }

            if (($validated['post_mortem'] ?? null) === 'finalized') {
                $query->whereHas('workData', fn (Builder $q) => $q->withoutGlobalScope('tenant')->whereNotNull('finalized_at'));
            } elseif (($validated['post_mortem'] ?? null) === 'pending') {
                $query->whereHas('workData', fn (Builder $q) => $q->withoutGlobalScope('tenant')->whereNull('finalized_at'));
            }

            $query->orderByDesc('updated_at');
        } else {
            if (filled($validated['status'] ?? null)) {
                $query->where('status', $validated['status']);
            }

            if (filled($validated['category'] ?? null)) {
                $query->where('category', $validated['category']);
            }

            if (filled($validated['incident_type'] ?? null)) {
                $query->where('incident_type', $validated['incident_type']);
            }

            if (($validated['handover'] ?? null) === 'pending') {
                $query->where('awaiting_shift_handover', true);
            }

            $query->orderByDesc('created_at');
        }

        $headers = [
            'Nomor WO',
            'Judul',
            'Prioritas',
            'Klasifikasi Kejadian',
            'Dampak Kerugian',
            'Estimasi Kerugian (Rp)',
            'Status',
            'Jenis Pekerjaan',
            'Cabang Asal',
            'Cabang Tujuan',
            'Unit Tujuan',
            'Pemohon',
            'Lokasi',
            'Progres (%)',
            'Tanggal Dibuat',
            'Deadline',
            'Status SLA',
            'Total Jam Aktif',
            'Total Jam Tertunda',
            'Tanggal Selesai Aktual',
            'Post-Mortem Final',
        ];

        $rows = (function () use ($query) {
            foreach ($query->limit(5000)->cursor() as $wo) {
                [, $deadlineLabel] = $this->deadlineState($wo);
                $workData = $wo->workData;

                yield [
                    $wo->nomor_wo,
                    $wo->title,
                    $wo->category->label(),
                    $wo->incident_type?->label() ?? 'Operasional',
                    $wo->loss_impact_type,
                    $wo->estimated_loss_amount,
                    $wo->status->label(),
                    $wo->resolvedWorkTypeLabel(),
                    $wo->tenant?->code,
                    $wo->targetTenant?->code,
                    $wo->targetUnitLabel(),
                    $wo->requester?->name,
                    $wo->location,
                    (int) ($wo->progress_percent ?? 0),
                    $wo->created_at?->toDateTimeString(),
                    $wo->deadline_date?->toDateString(),
                    $deadlineLabel,
                    $workData?->active_man_hours !== null ? (string) $workData->active_man_hours : null,
                    $workData?->on_hold_hours !== null ? (string) $workData->on_hold_hours : null,
                    $workData?->tgl_selesai_aktual?->toDateString(),
                    $workData?->finalized_at !== null ? 'Ya' : 'Tidak',
                ];
            }
        })();

        $tenantCode = tenant()?->code ?? 'semua';
        $filename = 'work-orders-'.$tenantCode.'-'.now()->format('Ymd').'.csv';

        AuditEvent::recordSystem(
            subjectType: 'report',
            subjectId: 'work-orders',
            actor: $user,
            action: 'report.export.work_orders',
            context: [
                'tab' => $tab,
                'filters' => array_filter($validated, fn ($v) => filled($v)),
            ],
        );

        return CsvExport::stream($filename, $headers, $rows);
    }

    /**
     * @return array{0: 'on_track'|'due_soon'|'overdue'|'escalated', 1: string}
     */
    private function deadlineState(WorkOrder $workOrder): array
    {
        if ($workOrder->status === WorkOrderStatus::OnHold) {
            return ['on_track', 'SLA dijeda (Tertunda)'];
        }

        if ($workOrder->deadline_date === null) {
            return ['on_track', 'Sesuai jadwal'];
        }

        $diff = Carbon::today()
            ->startOfDay()
            ->diff($workOrder->deadline_date->startOfDay());

        if ($diff->invert === 1) {
            $daysLate = (int) $diff->days;

            return $daysLate >= 3 || $workOrder->is_escalated
                ? ['escalated', 'Eskalasi H+'.$daysLate]
                : ['overdue', 'Telat H+'.$daysLate];
        }

        $daysUntil = (int) $diff->days;

        return match (true) {
            $daysUntil === 0 => ['due_soon', 'Deadline hari ini'],
            $daysUntil === 1 => ['due_soon', 'Deadline besok'],
            default => ['on_track', 'Sesuai jadwal'],
        };
    }

    public function create(Request $request): Response
    {
        Gate::authorize('work-order.create');

        $requesterDepartment = $this->requestService->requesterDepartment($request->user());

        return Inertia::render('work-orders/create', [
            'departments' => Department::query()
                ->where('is_active', true)
                ->orderBy('nama_department')
                ->get(['id', 'kode_department', 'nama_department']),
            'targetBranches' => $this->requestService->targetBranchesPayload(),
            'workTypes' => $this->requestService->activeWorkTypesPayload(),
            'defaultTargetTenantId' => tenant()?->getTenantKey(),
            'willNeedOriginApproval' => $this->requestService->needsApproval($request->user()),
            'categories' => WorkOrderCategory::options(),
            'requesterDepartment' => $requesterDepartment ? [
                'id' => $requesterDepartment->getKey(),
                'nama_department' => $requesterDepartment->nama_department,
            ] : null,
        ]);
    }

    public function store(Request $request): RedirectResponse
    {
        Gate::authorize('work-order.create');

        $validated = $request->validate([
            'title' => ['required', 'string', 'max:255'],
            'description' => ['required', 'string'],
            'location' => ['nullable', 'string', 'max:255'],
            'location_id' => ['nullable', 'uuid'],
            'location_detail' => ['nullable', 'string', 'max:160'],
            'category' => ['required', Rule::enum(WorkOrderCategory::class)],
            'incident_type' => ['nullable', Rule::enum(WorkOrderIncidentType::class)],
            'loss_impact_type' => ['nullable', 'string', Rule::in(WorkOrderIncidentType::lossImpactValues())],
            'estimated_loss_amount' => ['nullable', 'integer', 'min:0', 'max:999999999999'],
            'loss_impact_notes' => ['nullable', 'string', 'max:255'],
            'personnel_count' => ['nullable', 'integer', 'min:1', 'max:500'],
            'work_type_id' => ['nullable', 'uuid', Rule::exists('work_types', 'id')],
            'damage_type' => ['nullable', 'string', 'max:120'],
            'target_tenant_id' => ['nullable', 'string', Rule::exists('tenants', 'id')],
            'target_department_id' => ['nullable', 'uuid'],
            'target_division_id' => ['nullable', 'uuid'],
            'attachments' => ['nullable', 'array', 'max:3'],
            'attachments.*' => ['image', 'mimes:jpg,jpeg,png,webp', 'max:2048'],
        ]);

        [$targetTenant, $targetDepartment, $targetDivision] = $this->requestService->resolveAndValidateTarget(
            $validated['target_tenant_id'] ?? null,
            $validated['target_department_id'] ?? null,
            $validated['target_division_id'] ?? null,
        );

        $validated['damage_type'] = $this->validateAndNormalizeWorkType(
            $validated['work_type_id'] ?? null,
            $validated['damage_type'] ?? null,
        );

        $originTenant = Tenant::current() ?? $targetTenant;
        [$locationId, $locationDetail, $locationSnapshot] = $this->resolveAndValidateLocation(
            $originTenant,
            $targetTenant,
            $validated['location_id'] ?? null,
            $validated['location_detail'] ?? null,
            $validated['location'] ?? null,
            null,
        );
        $validated['location_id'] = $locationId;
        $validated['location_detail'] = $locationDetail;
        $validated['location'] = $locationSnapshot;

        $attachments = collect($request->file('attachments', []))
            ->map(fn ($file) => Storage::disk('s3')->putFile('work-orders/'.tenant()?->getTenantKey(), $file))
            ->all();

        $workOrder = $this->workOrderService->create(
            $request->user(),
            $targetDepartment,
            $validated,
            $attachments,
            $targetTenant,
            $targetDivision,
        );

        return redirect()
            ->route('work-orders.show', ['tenant' => tenant()?->code, 'workOrder' => $workOrder])
            ->with('success', 'Work Order '.$workOrder->nomor_wo.' berhasil dibuat.');
    }

    public function edit(Request $request): Response
    {
        $workOrder = WorkOrder::query()
            ->with(['workType', 'targetTenant:id,code,name', 'targetDepartment:id,kode_department,nama_department', 'targetDivision:id,kode_division,nama_division'])
            ->where('id', $request->route('workOrder'))
            ->firstOrFail();

        Gate::authorize('work-order.update', $workOrder);

        return Inertia::render('work-orders/edit', [
            'workOrder' => $workOrder,
            'currentLocationNode' => $this->currentLocationNodePayload($workOrder),
            'departments' => Department::query()
                ->where('is_active', true)
                ->orderBy('nama_department')
                ->get(['id', 'nama_department']),
            'targetBranches' => $this->requestService->targetBranchesPayload(),
            'workTypes' => $this->requestService->activeWorkTypesPayload(),
            'categories' => WorkOrderCategory::options(),
        ]);
    }

    public function update(UpdateWorkOrderRequest $request): RedirectResponse
    {
        $workOrder = WorkOrder::query()
            ->where('id', $request->route('workOrder'))
            ->firstOrFail();

        Gate::authorize('work-order.update', $workOrder);

        $validated = $request->validated();

        [$targetTenant, $targetDepartment, $targetDivision] = $this->requestService->resolveAndValidateTarget(
            $validated['target_tenant_id'] ?? $workOrder->target_tenant_id,
            $validated['target_department_id'] ?? null,
            $validated['target_division_id'] ?? null,
        );

        $damageType = $this->validateAndNormalizeWorkType(
            $validated['work_type_id'] ?? null,
            $validated['damage_type'] ?? null,
        );

        $originTenant = $workOrder->tenant ?? Tenant::current() ?? $targetTenant;
        [$locationId, $locationDetail, $locationSnapshot] = $this->resolveAndValidateLocation(
            $originTenant,
            $targetTenant,
            $validated['location_id'] ?? null,
            $validated['location_detail'] ?? null,
            $validated['location'] ?? null,
            $workOrder,
        );

        $incident = $this->workOrderService->normalizeIncidentFields($validated);

        $workOrder->update([
            'title' => $validated['title'],
            'description' => $validated['description'],
            'location_id' => $locationId,
            'location_detail' => $locationDetail,
            'location' => $locationSnapshot,
            'category' => $validated['category'],
            'incident_type' => $incident['incident_type'],
            'loss_impact_type' => $incident['loss_impact_type'],
            'estimated_loss_amount' => $incident['estimated_loss_amount'],
            'loss_impact_notes' => $incident['loss_impact_notes'],
            'target_tenant_id' => $targetTenant->getKey(),
            'target_department_id' => $targetDepartment?->getKey(),
            'target_division_id' => $targetDivision?->getKey(),
            'work_type_id' => $validated['work_type_id'] ?? null,
            'damage_type' => $damageType,
            'personnel_count' => $validated['personnel_count'] ?? null,
        ]);

        return redirect()
            ->route('work-orders.show', ['tenant' => tenant()?->code, 'workOrder' => $workOrder])
            ->with('success', 'WO '.$workOrder->nomor_wo.' diperbarui.');
    }

    public function destroy(Request $request): RedirectResponse
    {
        $workOrder = WorkOrder::query()
            ->where('id', $request->route('workOrder'))
            ->firstOrFail();

        Gate::authorize('work-order.delete', $workOrder);

        $nomorWo = $workOrder->nomor_wo;
        DB::transaction(function () use ($request, $workOrder): void {
            AuditEvent::record(
                $workOrder,
                $request->user(),
                'work_order.delete',
                [
                    'nomor_wo' => $workOrder->nomor_wo,
                    'title' => $workOrder->title,
                    'status' => $workOrder->status->value,
                    'category' => $workOrder->category->value,
                ],
                null,
            );

            $workOrder->delete();
        });

        return redirect()
            ->route('work-orders.index', ['tenant' => tenant()?->code])
            ->with('success', 'WO '.$nomorWo.' dihapus.');
    }

    public function review(ReviewWorkOrderRequest $request): RedirectResponse
    {
        $workOrder = WorkOrder::query()
            ->where('id', $request->route('workOrder'))
            ->firstOrFail();

        if (! $request->user()?->can('work-order.review') && ! $this->requestService->isTargetHandler($request->user(), $workOrder)) {
            Gate::authorize('work-order.review');
        }

        $this->assertTargetActorScope($request->user(), $workOrder);

        $this->workOrderService->review($request->user(), $workOrder, $request->validated());

        $workOrder->refresh();

        return redirect()
            ->route('work-orders.show', ['tenant' => tenant()?->code, 'workOrder' => $workOrder])
            ->with('success', 'Keputusan penerimaan WO '.$workOrder->nomor_wo.' tersimpan.');
    }

    public function assignSubmit(AssignWorkOrderRequest $request): RedirectResponse
    {
        $workOrder = WorkOrder::query()
            ->where('id', $request->route('workOrder'))
            ->firstOrFail();

        if (! $request->user()?->can('work-order.assign') && ! $this->requestService->isTargetHandler($request->user(), $workOrder)) {
            Gate::authorize('work-order.assign');
        }

        $this->assertTargetActorScope($request->user(), $workOrder);

        $this->workOrderService->assign($request->user(), $workOrder, $request->validated());

        $workOrder->refresh();

        return redirect()
            ->route('work-orders.show', ['tenant' => tenant()?->code, 'workOrder' => $workOrder])
            ->with('success', 'Penugasan WO '.$workOrder->nomor_wo.' tersimpan.');
    }

    /**
     * A4 & 1A: Aksi terpadu penerima unit tujuan (HOD / SPV-Leader / Admin Dept) —
     * terima WO & langsung delegasikan ke 1+ staf pelaksana dalam 1 langkah.
     */
    public function acceptAndAssign(Request $request): RedirectResponse
    {
        $user = $request->user();

        $workOrder = WorkOrder::query()
            ->where('id', $request->route('workOrder'))
            ->firstOrFail();

        abort_unless(
            $user !== null && $this->requestService->isTargetHandler($user, $workOrder),
            403,
            'Anda bukan penerima/penanggung jawab unit tujuan Work Order ini.',
        );

        $validated = $request->validate([
            'employees' => ['required', 'array', 'min:1'],
            'employees.*' => ['uuid'],
            'pic_leader_employee_id' => ['nullable', 'uuid'],
            'clear_handover' => ['nullable', 'boolean'],
            'assignment_notes' => ['nullable', 'string', 'max:2000'],
            'hod_notes' => ['nullable', 'string', 'max:2000'],
        ]);

        $this->workOrderService->acceptAndAssign($user, $workOrder, $validated);

        $workOrder->refresh();

        return redirect()
            ->route('work-orders.show', ['tenant' => tenant()?->code, 'workOrder' => $workOrder])
            ->with('success', 'WO '.$workOrder->nomor_wo.' diterima dan didelegasikan ke pelaksana.');
    }

    /**
     * 2A: Admin / HOD unit tujuan meneruskan WO ke PIC Leader agar Leader
     * membagi langsung ke teknisi shift yang bertugas hari ini.
     */
    public function dispatchToLeader(Request $request): RedirectResponse
    {
        $user = $request->user();

        $workOrder = WorkOrder::query()
            ->where('id', $request->route('workOrder'))
            ->firstOrFail();

        abort_unless(
            $user !== null && $this->requestService->isTargetHandler($user, $workOrder),
            403,
            'Anda bukan penerima/penanggung jawab unit tujuan Work Order ini.',
        );

        $validated = $request->validate([
            'pic_leader_employee_id' => ['required', 'uuid'],
            'hod_notes' => ['nullable', 'string', 'max:2000'],
        ]);

        $this->workOrderService->dispatchToLeader(
            $user,
            $workOrder,
            $validated['pic_leader_employee_id'],
            $validated['hod_notes'] ?? null,
        );

        $workOrder->refresh();

        return redirect()
            ->route('work-orders.show', ['tenant' => tenant()?->code, 'workOrder' => $workOrder])
            ->with('success', 'WO '.$workOrder->nomor_wo.' diteruskan ke Leader Pengawas untuk pembagian teknisi shift.');
    }

    /**
     * 1A + 2A: Buka WO ke Papan Tim / Shift unit tujuan (Open Team Pool).
     */
    public function openToPool(Request $request): RedirectResponse
    {
        $user = $request->user();

        $workOrder = WorkOrder::query()
            ->where('id', $request->route('workOrder'))
            ->firstOrFail();

        abort_unless(
            $user !== null && ($this->requestService->isTargetHandler($user, $workOrder)
                || ($user->can('work-order.assign') && $this->canActOnTarget($user, $workOrder))),
            403,
            'Anda bukan penerima/penanggung jawab unit tujuan Work Order ini.',
        );

        $validated = $request->validate([
            'target_position_id' => ['nullable', 'uuid'],
            'pic_leader_employee_id' => ['nullable', 'uuid'],
            'assignment_notes' => ['nullable', 'string', 'max:2000'],
            'hod_notes' => ['nullable', 'string', 'max:2000'],
        ]);

        $this->workOrderService->openToTeamPool($user, $workOrder, $validated);

        $workOrder->refresh();

        return redirect()
            ->route('work-orders.show', ['tenant' => tenant()?->code, 'workOrder' => $workOrder])
            ->with('success', 'WO '.$workOrder->nomor_wo.' dibuka ke Papan Tim / Shift agar teknisi bertugas dapat langsung mengambil tugas.');
    }

    /**
     * 1A + 4A: Teknisi mengambil WO dari Papan Unit (`claim`), bergabung membantu
     * (`join`), atau mengambil estafet shift (`take_handover`) + auto-start timer.
     */
    public function claimFromPool(Request $request): RedirectResponse
    {
        $user = $request->user();
        abort_unless($user !== null, 403);

        $workOrder = WorkOrder::query()
            ->where('id', $request->route('workOrder'))
            ->firstOrFail();

        $validated = $request->validate([
            'mode' => ['nullable', 'in:claim,join,take_handover'],
            'from_my' => ['nullable', 'boolean'],
        ]);

        $result = $this->workOrderService->claimFromPool(
            $user,
            $workOrder,
            $validated['mode'] ?? 'claim',
        );

        $updated = $result['workOrder'];
        $flash = match ($result['action']) {
            'shift_handover_claimed' => 'Estafet shift WO '.$updated->nomor_wo.' berhasil Anda ambil — timer langsung berjalan.',
            'pool_joined' => 'Anda bergabung membantu WO '.$updated->nomor_wo.' — timer Anda langsung berjalan.',
            default => 'WO '.$updated->nomor_wo.' berhasil diambil dari Papan Unit — timer langsung berjalan.',
        };

        if ($request->boolean('from_my')) {
            return redirect()
                ->route('work-orders.my', ['tenant' => tenant()?->code, 'view' => 'mine'])
                ->with('success', $flash);
        }

        return redirect()
            ->route('work-orders.show', ['tenant' => tenant()?->code, 'workOrder' => $updated])
            ->with('success', $flash);
    }

    public function submit(Request $request): RedirectResponse
    {
        $user = $request->user();

        $workOrder = WorkOrder::query()
            ->where('id', $request->route('workOrder'))
            ->firstOrFail();

        $isAssignee = $user?->employee_id !== null
            && in_array((string) $user->employee_id, $workOrder->assigned_employees ?? [], true);

        abort_unless(
            $user !== null && ($user->can('work-order.submit') || $isAssignee || $user->isSuperAdmin()),
            403,
        );

        $validated = $request->validate([
            'result_notes' => ['required', 'string', 'max:2000'],
            'result_attachments' => ['nullable', 'array', 'max:3'],
            'result_attachments.*' => ['image', 'mimes:jpg,jpeg,png,webp', 'max:2048'],
        ]);

        $attachments = collect($request->file('result_attachments', []))
            ->map(fn ($file) => Storage::disk('s3')->putFile('work-orders/'.tenant()?->getTenantKey(), $file))
            ->all();

        $this->workOrderService->submit(
            $request->user(),
            $workOrder,
            $validated['result_notes'],
            $attachments,
        );

        $workOrder->refresh();

        return redirect()
            ->route(
                $request->boolean('from_my') ? 'work-orders.my' : 'work-orders.show',
                $request->boolean('from_my')
                    ? ['tenant' => tenant()?->code]
                    : ['tenant' => tenant()?->code, 'workOrder' => $workOrder],
            )
            ->with('success', 'Hasil WO '.$workOrder->nomor_wo.' diserahkan — menunggu verifikasi.');
    }

    public function verify(Request $request): RedirectResponse
    {
        Gate::authorize('work-order.verify');

        $workOrder = WorkOrder::query()
            ->where('id', $request->route('workOrder'))
            ->firstOrFail();

        $this->assertTargetActorScope($request->user(), $workOrder);

        $this->workOrderService->approve($request->user(), $workOrder);

        $workOrder->refresh();

        return redirect()
            ->route('work-orders.show', ['tenant' => tenant()?->code, 'workOrder' => $workOrder])
            ->with('success', 'WO '.$workOrder->nomor_wo.' terverifikasi dan ditutup.');
    }

    public function reject(Request $request): RedirectResponse
    {
        Gate::authorize('work-order.verify');

        $workOrder = WorkOrder::query()
            ->where('id', $request->route('workOrder'))
            ->firstOrFail();

        $this->assertTargetActorScope($request->user(), $workOrder);

        $validated = $request->validate([
            'revision_notes' => ['required', 'string', 'max:2000'],
        ]);

        $this->workOrderService->reject(
            $request->user(),
            $workOrder,
            $validated['revision_notes'],
        );

        $workOrder->refresh();

        return redirect()
            ->route('work-orders.show', ['tenant' => tenant()?->code, 'workOrder' => $workOrder])
            ->with('success', 'Hasil WO '.$workOrder->nomor_wo.' dikembalikan untuk revisi.');
    }

    public function approveRequest(Request $request): RedirectResponse
    {
        $workOrder = WorkOrder::query()
            ->where('id', $request->route('workOrder'))
            ->firstOrFail();

        $validated = $request->validate([
            'target_tenant_id' => ['nullable', 'string', Rule::exists('tenants', 'id')],
            'target_department_id' => ['nullable', 'uuid'],
            'target_division_id' => ['nullable', 'uuid'],
            'adjustment_notes' => ['nullable', 'string', 'max:500'],
            'additional_targets' => ['nullable', 'array', 'max:5'],
            'additional_targets.*.target_tenant_id' => ['nullable', 'string', Rule::exists('tenants', 'id')],
            'additional_targets.*.target_department_id' => ['nullable', 'uuid'],
            'additional_targets.*.target_division_id' => ['nullable', 'uuid'],
            'additional_targets.*.notes' => ['nullable', 'string', 'max:500'],
        ]);

        $updated = $this->requestService->approve($request->user(), $workOrder, $validated);

        $splitCount = $updated->childWorkOrders()->count();
        $message = $splitCount > 0
            ? 'Permintaan WO '.$updated->nomor_wo.' disetujui & diteruskan (beserta '.$splitCount.' WO terkait tambahan).'
            : 'Permintaan WO '.$updated->nomor_wo.' disetujui — diteruskan ke unit tujuan.';

        return redirect()
            ->route('work-orders.show', ['tenant' => tenant()?->code, 'workOrder' => $updated])
            ->with('success', $message);
    }

    /**
     * 3A: Cari kandidat WO Induk aktif untuk konsolidasi (double WO).
     */
    public function mergeCandidates(Request $request): JsonResponse
    {
        $user = $request->user();
        $workOrder = WorkOrder::query()
            ->where('id', $request->route('workOrder'))
            ->firstOrFail();

        $allowed = $user !== null && (
            $this->requestService->isApprover($user, $workOrder)
            || $this->requestService->isTargetHandler($user, $workOrder)
        );

        abort_unless($allowed, 403, 'Anda tidak berhak mengakses kandidat konsolidasi WO ini.');

        $search = $request->string('q')->toString();

        $candidates = $this->requestService
            ->duplicateCandidates($workOrder, 10, $search)
            ->map(fn (WorkOrder $candidate): array => $this->mapMergeCandidate($candidate))
            ->values();

        return response()->json(['data' => $candidates]);
    }

    /**
     * 3A: Konsolidasi / gabung permintaan ke WO Induk aktif.
     */
    public function consolidate(Request $request): RedirectResponse
    {
        $workOrder = WorkOrder::query()
            ->where('id', $request->route('workOrder'))
            ->firstOrFail();

        $validated = $request->validate([
            'target_work_order_id' => ['required', 'uuid'],
            'notes' => ['nullable', 'string', 'max:1000'],
        ]);

        $merged = $this->requestService->consolidate(
            $request->user(),
            $workOrder,
            $validated['target_work_order_id'],
            $validated['notes'] ?? null,
        );

        $parent = $merged->mergedInto;

        $flashMessage = match (true) {
            $parent !== null && $parent->status === WorkOrderStatus::Closed => 'WO '.$merged->nomor_wo.' digabungkan ke WO '.$parent->nomor_wo.' yang sudah selesai.',
            $parent !== null => 'WO '.$merged->nomor_wo.' berhasil dikonsolidasikan ke WO Induk '.$parent->nomor_wo.'.',
            default => 'WO '.$merged->nomor_wo.' berhasil dikonsolidasikan.',
        };

        return redirect()
            ->route('work-orders.show', [
                'tenant' => tenant()?->code,
                'workOrder' => $parent ?? $merged,
            ])
            ->with('success', $flashMessage);
    }

    /**
     * 4A: Unit penerima mengalihkan (re-route) WO ke departemen/divisi/cabang lain.
     */
    public function reroute(Request $request): RedirectResponse
    {
        $workOrder = WorkOrder::query()
            ->where('id', $request->route('workOrder'))
            ->firstOrFail();

        $validated = $request->validate([
            'target_tenant_id' => ['nullable', 'string', Rule::exists('tenants', 'id')],
            'target_department_id' => ['nullable', 'uuid'],
            'target_division_id' => ['nullable', 'uuid'],
            'reason' => ['required', 'string', 'min:5', 'max:1000'],
        ], [
            'reason.required' => 'Alasan pengalihan unit wajib diisi.',
            'reason.min' => 'Alasan pengalihan minimal 5 karakter.',
        ]);

        $updated = $this->requestService->reroute($request->user(), $workOrder, $validated);
        $updated->loadMissing(['targetTenant', 'targetDepartment', 'targetDivision']);

        $canStillView = $request->user() !== null && Gate::forUser($request->user())->allows('work-order.view', $updated);

        $route = $canStillView
            ? route('work-orders.show', ['tenant' => tenant()?->code, 'workOrder' => $updated])
            : route('work-orders.index', ['tenant' => tenant()?->code]);

        $targetLabel = ($updated->isCrossBranch() && $updated->targetTenant?->name ? $updated->targetTenant->name.' · ' : '')
            .$updated->targetUnitLabel();

        return redirect($route)
            ->with('success', 'WO '.$updated->nomor_wo.' berhasil dialihkan ke '.$targetLabel.'.');
    }

    public function rejectRequest(RejectWorkOrderRequest $request): RedirectResponse
    {
        $workOrder = WorkOrder::query()
            ->where('id', $request->route('workOrder'))
            ->firstOrFail();

        $this->requestService->reject($request->user(), $workOrder, $request->validated('reason'));

        $workOrder->refresh();

        return redirect()
            ->route('work-orders.show', ['tenant' => tenant()?->code, 'workOrder' => $workOrder])
            ->with('success', 'Permintaan WO '.$workOrder->nomor_wo.' ditolak.');
    }

    public function updateRequest(UpdateWorkOrderRequest $request): RedirectResponse
    {
        $workOrder = WorkOrder::query()
            ->where('id', $request->route('workOrder'))
            ->firstOrFail();

        $validated = $request->validated();

        [$targetTenant, $targetDepartment, $targetDivision] = $this->requestService->resolveAndValidateTarget(
            $validated['target_tenant_id'] ?? $workOrder->target_tenant_id,
            $validated['target_department_id'] ?? null,
            $validated['target_division_id'] ?? null,
        );

        $damageType = $this->validateAndNormalizeWorkType(
            $validated['work_type_id'] ?? null,
            $validated['damage_type'] ?? null,
        );

        $originTenant = $workOrder->tenant ?? Tenant::current() ?? $targetTenant;
        [$locationId, $locationDetail, $locationSnapshot] = $this->resolveAndValidateLocation(
            $originTenant,
            $targetTenant,
            $validated['location_id'] ?? null,
            $validated['location_detail'] ?? null,
            $validated['location'] ?? null,
            $workOrder,
        );

        $incident = $this->workOrderService->normalizeIncidentFields($validated);

        $this->requestService->updateRejected($request->user(), $workOrder, [
            'title' => $validated['title'],
            'description' => $validated['description'],
            'location_id' => $locationId,
            'location_detail' => $locationDetail,
            'location' => $locationSnapshot,
            'category' => $validated['category'],
            'incident_type' => $incident['incident_type'],
            'loss_impact_type' => $incident['loss_impact_type'],
            'estimated_loss_amount' => $incident['estimated_loss_amount'],
            'loss_impact_notes' => $incident['loss_impact_notes'],
            'target_tenant_id' => $targetTenant->getKey(),
            'target_department_id' => $targetDepartment?->getKey(),
            'target_division_id' => $targetDivision?->getKey(),
            'work_type_id' => $validated['work_type_id'] ?? null,
            'damage_type' => $damageType,
            'personnel_count' => $validated['personnel_count'] ?? null,
        ]);

        $workOrder->refresh();

        return redirect()
            ->route('work-orders.show', ['tenant' => tenant()?->code, 'workOrder' => $workOrder])
            ->with('success', 'Revisi WO '.$workOrder->nomor_wo.' tersimpan — silakan ajukan ulang.');
    }

    public function resubmitRequest(Request $request): RedirectResponse
    {
        $workOrder = WorkOrder::query()
            ->where('id', $request->route('workOrder'))
            ->firstOrFail();

        $this->requestService->resubmit($request->user(), $workOrder);

        $workOrder->refresh();

        return redirect()
            ->route('work-orders.show', ['tenant' => tenant()?->code, 'workOrder' => $workOrder])
            ->with('success', 'WO '.$workOrder->nomor_wo.' diajukan ulang ke atasan/HOD.');
    }

    public function cancelRequest(CancelWorkOrderRequest $request): RedirectResponse
    {
        $workOrder = WorkOrder::query()
            ->where('id', $request->route('workOrder'))
            ->firstOrFail();

        $this->requestService->cancel(
            $request->user(),
            $workOrder,
            $request->validated('reason'),
            $request->validated('duplicate_of'),
        );

        $workOrder->refresh();

        return redirect()
            ->route('work-orders.index', ['tenant' => tenant()?->code])
            ->with('success', 'WO '.$workOrder->nomor_wo.' dibatalkan.');
    }

    /**
     * Approval inbox: seluruh pengajuan WO staf asal yang menunggu keputusan
     * Atasan Divisi / HOD asal pada cabang aktif.
     */
    public function approvals(Request $request): Response
    {
        $user = $request->user();

        $validated = $request->validate([
            'search' => ['nullable', 'string', 'max:255'],
            'category' => ['nullable', 'in:normal,accident,owner'],
        ]);

        $allPending = WorkOrder::query()
            ->with([
                'requester:id,name,employee_id',
                'tenant:id,code,name',
                'targetTenant:id,code,name',
                'targetDepartment:id,nama_department',
                'targetDivision:id,nama_division',
                'workType:id,code,name,is_other',
            ])
            ->where('status', WorkOrderStatus::PendingDeptApproval->value)
            ->orderByDesc('created_at')
            ->get()
            ->filter(fn (WorkOrder $workOrder): bool => $this->requestService->canDecide($user, $workOrder))
            ->values()
            ->map(function (WorkOrder $workOrder): array {
                $dupes = $this->requestService
                    ->duplicateCandidates($workOrder, 3)
                    ->pluck('nomor_wo')
                    ->all();

                return [
                    'id' => $workOrder->getKey(),
                    'nomor_wo' => $workOrder->nomor_wo,
                    'title' => $workOrder->title,
                    'description' => $workOrder->description,
                    'location' => $workOrder->location,
                    'category' => $workOrder->category->value,
                    'requester_name' => $workOrder->requester?->name,
                    'target_department' => $workOrder->targetDepartment?->nama_department,
                    'target_division' => $workOrder->targetDivision?->nama_division,
                    'target_unit_label' => $workOrder->targetUnitLabel(),
                    'target_tenant_code' => $workOrder->targetTenant?->code,
                    'target_tenant_name' => $workOrder->targetTenant?->name,
                    'is_cross_branch' => $workOrder->isCrossBranch(),
                    'work_type_label' => $workOrder->resolvedWorkTypeLabel(),
                    'attachments_count' => count($workOrder->attachments ?? []),
                    'created_at' => $workOrder->created_at->toIso8601String(),
                    'duplicate_numbers' => $dupes,
                ];
            });

        $summary = [
            'total' => $allPending->count(),
            'urgent' => $allPending->whereIn('category', ['accident', 'owner'])->count(),
            'crossBranch' => $allPending->where('is_cross_branch', true)->count(),
            'withDuplicates' => $allPending->filter(fn (array $item): bool => count($item['duplicate_numbers']) > 0)->count(),
        ];

        $searchTerm = strtolower(trim((string) ($validated['search'] ?? '')));
        $categoryFilter = $validated['category'] ?? null;

        $filtered = $allPending
            ->when($categoryFilter !== null, fn ($col) => $col->where('category', $categoryFilter))
            ->when($searchTerm !== '', fn ($col) => $col->filter(function (array $item) use ($searchTerm): bool {
                return str_contains(strtolower((string) $item['nomor_wo']), $searchTerm)
                    || str_contains(strtolower((string) $item['title']), $searchTerm)
                    || str_contains(strtolower((string) ($item['requester_name'] ?? '')), $searchTerm)
                    || str_contains(strtolower((string) ($item['target_unit_label'] ?? '')), $searchTerm);
            }))
            ->values();

        $page = max(1, (int) $request->integer('page', 1));
        $perPage = 12;
        $sliced = $filtered->forPage($page, $perPage)->values();

        $requests = new LengthAwarePaginator(
            $sliced,
            $filtered->count(),
            $perPage,
            $page,
            [
                'path' => $request->url(),
                'query' => $request->query(),
            ],
        );

        return Inertia::render('work-orders/approvals', [
            'requests' => $requests,
            'summary' => $summary,
            'filters' => [
                'search' => $validated['search'] ?? '',
                'category' => $categoryFilter,
            ],
        ]);
    }

    public function my(Request $request): Response
    {
        $user = $request->user();
        $employeeId = (string) ($user->employee_id ?? '');

        $validated = $request->validate([
            'view' => ['nullable', 'in:mine,pool'],
            'pool_filter' => ['nullable', 'in:all,handover,unclaimed,matched,active'],
            'search' => ['nullable', 'string', 'max:255'],
            'status' => ['nullable', 'in:all,new,in_progress,on_hold,revision'],
        ]);

        $statusFilter = $validated['status'] ?? 'all';
        $poolFilter = $validated['pool_filter'] ?? 'all';
        $search = trim((string) ($validated['search'] ?? ''));

        $baseAssigned = WorkOrder::query()
            ->whereIn('status', [
                WorkOrderStatus::Assigned->value,
                WorkOrderStatus::InProgress->value,
                WorkOrderStatus::OnHold->value,
                WorkOrderStatus::Revision->value,
            ]);

        if ($employeeId === '') {
            $baseAssigned->whereRaw('1 = 0');
        } else {
            $baseAssigned->whereJsonContains('assigned_employees', $employeeId);
        }

        $allAssignedMeta = (clone $baseAssigned)->get(['id', 'status', 'deadline_date']);
        $today = Carbon::today();
        $summary = [
            'total' => $allAssignedMeta->count(),
            'assigned' => $allAssignedMeta->where('status', WorkOrderStatus::Assigned)->count(),
            'inProgress' => $allAssignedMeta->where('status', WorkOrderStatus::InProgress)->count(),
            'onHold' => $allAssignedMeta->where('status', WorkOrderStatus::OnHold)->count(),
            'revision' => $allAssignedMeta->where('status', WorkOrderStatus::Revision)->count(),
            'dueSoonOrLate' => $allAssignedMeta->filter(fn (WorkOrder $wo): bool => $wo->status !== WorkOrderStatus::OnHold
                && $wo->deadline_date !== null
                && $wo->deadline_date->lte($today->copy()->addDay()))->count(),
        ];

        $actorEmployee = $employeeId !== ''
            ? Employee::withoutGlobalScope('tenant')
                ->with([
                    'position' => fn ($q) => $q->withoutGlobalScope('tenant')->select('id', 'nama_position'),
                    'department' => fn ($q) => $q->withoutGlobalScope('tenant')->select('id', 'nama_department', 'default_dispatch_mode'),
                ])
                ->find($employeeId, ['id', 'tenant_id', 'department_id', 'division_id', 'position_id', 'banned_at'])
            : null;

        $allPoolRaw = collect();
        if ($actorEmployee !== null
            && ! $actorEmployee->isBanned()
            && ($actorEmployee->department_id !== null || $actorEmployee->division_id !== null)) {
            $allPoolRaw = WorkOrder::query()
                ->with([
                    'requester:id,name',
                    'tenant:id,code,name',
                    'targetTenant:id,code,name',
                    'targetDepartment:id,nama_department',
                    'targetDivision:id,nama_division',
                    'targetPosition:id,nama_position',
                    'workType:id,code,name,is_other',
                    'picLeader:id,nama_employee',
                    'handoverFromEmployee:id,nama_employee',
                ])
                ->where('dispatch_mode', 'team_pool')
                ->whereNotNull('released_at')
                ->where('target_tenant_id', $actorEmployee->tenant_id)
                ->whereIn('status', [
                    WorkOrderStatus::Assigned->value,
                    WorkOrderStatus::InProgress->value,
                    WorkOrderStatus::Revision->value,
                ])
                ->where(function (Builder $unitQ) use ($actorEmployee): void {
                    if ($actorEmployee->department_id !== null) {
                        $unitQ->where('target_department_id', $actorEmployee->department_id);
                    }
                    if ($actorEmployee->division_id !== null) {
                        $method = $actorEmployee->department_id !== null ? 'orWhere' : 'where';
                        $unitQ->{$method}(function (Builder $divOnlyQ) use ($actorEmployee): void {
                            $divOnlyQ->whereNull('target_department_id')
                                ->where('target_division_id', $actorEmployee->division_id);
                        });
                    }
                })
                ->orderBy('deadline_date')
                ->orderByDesc('created_at')
                ->get()
                ->reject(fn (WorkOrder $wo): bool => in_array($employeeId, $wo->assigned_employees ?? [], true))
                ->values();
        }

        $poolAssigneeIds = $allPoolRaw
            ->flatMap(fn (WorkOrder $wo): array => $wo->assigned_employees ?? [])
            ->filter()
            ->unique()
            ->values()
            ->all();

        $poolEmployeeNames = $poolAssigneeIds === []
            ? collect()
            : Employee::withoutGlobalScope('tenant')
                ->whereIn('id', $poolAssigneeIds)
                ->pluck('nama_employee', 'id');

        $allPoolItems = $allPoolRaw
            ->map(function (WorkOrder $wo) use ($actorEmployee, $poolEmployeeNames): array {
                [$dlState, $dlLabel] = $this->deadlineState($wo);
                $assignedIds = array_values(array_filter($wo->assigned_employees ?? []));
                $isHandover = (bool) $wo->awaiting_shift_handover;
                $isUnclaimed = $assignedIds === [];
                $matchesPosition = $wo->target_position_id !== null
                    && $actorEmployee?->position_id !== null
                    && $wo->target_position_id === $actorEmployee->position_id;

                $poolAction = $isHandover ? 'take_handover' : ($isUnclaimed ? 'claim' : 'join');
                $activeWorkers = collect($assignedIds)
                    ->map(fn (string $id): ?string => $poolEmployeeNames->get($id))
                    ->filter()
                    ->values()
                    ->all();

                return [
                    'id' => $wo->getKey(),
                    'nomor_wo' => $wo->nomor_wo,
                    'title' => $wo->title,
                    'description' => $wo->description,
                    'category' => $wo->category->value,
                    'status' => $wo->status->value,
                    'location' => $wo->location,
                    'assignment_notes' => $wo->assignment_notes,
                    'hod_notes' => $wo->hod_notes,
                    'deadline_date' => $wo->deadline_date?->toDateString(),
                    'deadline_state' => $dlState,
                    'deadline_label' => $dlLabel,
                    'target_unit_label' => $wo->targetUnitLabel(),
                    'target_position_name' => $wo->targetPosition?->nama_position,
                    'matches_position' => $matchesPosition,
                    'is_cross_branch' => $wo->isCrossBranch(),
                    'origin_tenant_code' => $wo->tenant?->code,
                    'work_type_label' => $wo->resolvedWorkTypeLabel(),
                    'pic_leader_name' => $wo->picLeader?->nama_employee,
                    'progress_percent' => (int) ($wo->progress_percent ?? 0),
                    'personnel_count' => $wo->personnel_count,
                    'awaiting_shift_handover' => $isHandover,
                    'handover_next_shift' => $wo->handover_next_shift,
                    'handover_notes' => $wo->handover_notes_latest,
                    'handover_from_name' => $wo->handoverFromEmployee?->nama_employee,
                    'is_unclaimed' => $isUnclaimed,
                    'pool_action' => $poolAction,
                    'active_workers' => $activeWorkers,
                ];
            })
            ->sortByDesc(fn (array $item): int => ($item['awaiting_shift_handover'] ? 1000 : 0)
                + ($item['is_unclaimed'] ? 100 : 0)
                + ($item['matches_position'] ? 10 : 0))
            ->values();

        $poolSummary = [
            'total' => $allPoolItems->count(),
            'handover' => $allPoolItems->where('awaiting_shift_handover', true)->count(),
            'unclaimed' => $allPoolItems->where('is_unclaimed', true)->count(),
            'matchedSpecialty' => $allPoolItems->where('matches_position', true)->count(),
            'activeJoinable' => $allPoolItems
                ->filter(fn (array $item): bool => ! $item['is_unclaimed'] && ! $item['awaiting_shift_handover'])
                ->count(),
        ];

        $activeView = $validated['view']
            ?? (($summary['total'] === 0 && $poolSummary['total'] > 0 && $statusFilter === 'all' && $search === '')
                ? 'pool'
                : 'mine');

        $filteredPoolItems = $allPoolItems
            ->when($poolFilter === 'handover', fn ($c) => $c->where('awaiting_shift_handover', true))
            ->when($poolFilter === 'unclaimed', fn ($c) => $c->where('is_unclaimed', true))
            ->when($poolFilter === 'matched', fn ($c) => $c->where('matches_position', true))
            ->when($poolFilter === 'active', fn ($c) => $c->filter(
                fn (array $item): bool => ! $item['is_unclaimed'] && ! $item['awaiting_shift_handover'],
            ))
            ->when($search !== '' && $activeView === 'pool', function ($c) use ($search) {
                $needle = mb_strtolower($search);

                return $c->filter(function (array $item) use ($needle): bool {
                    return str_contains(mb_strtolower((string) $item['nomor_wo']), $needle)
                        || str_contains(mb_strtolower((string) $item['title']), $needle)
                        || str_contains(mb_strtolower((string) ($item['location'] ?? '')), $needle)
                        || str_contains(mb_strtolower((string) ($item['target_position_name'] ?? '')), $needle);
                });
            })
            ->values()
            ->all();

        $workOrdersQuery = (clone $baseAssigned)->with([
            'requester:id,name',
            'tenant:id,code,name',
            'targetTenant:id,code,name',
            'targetDepartment:id,nama_department',
            'targetDivision:id,nama_division',
            'workType:id,code,name,is_other',
            'activeHold:id,work_order_id,category,reason,eta_date,started_at',
        ]);

        match ($statusFilter) {
            'new' => $workOrdersQuery->where('status', WorkOrderStatus::Assigned->value),
            'in_progress' => $workOrdersQuery->where('status', WorkOrderStatus::InProgress->value),
            'on_hold' => $workOrdersQuery->where('status', WorkOrderStatus::OnHold->value),
            'revision' => $workOrdersQuery->where('status', WorkOrderStatus::Revision->value),
            default => null,
        };

        if ($search !== '') {
            $workOrdersQuery->where(function (Builder $q) use ($search): void {
                $q->where('nomor_wo', 'like', "%{$search}%")
                    ->orWhere('title', 'like', "%{$search}%")
                    ->orWhere('location', 'like', "%{$search}%");
            });
        }

        $workOrders = $workOrdersQuery
            ->orderBy('deadline_date')
            ->orderByDesc('created_at')
            ->paginate(12)
            ->withQueryString();

        $workOrderIds = $workOrders->getCollection()
            ->map(fn (WorkOrder $workOrder) => $workOrder->getKey())
            ->all();

        $assigners = WorkOrderEvent::withoutGlobalScope('tenant')
            ->whereIn('work_order_id', $workOrderIds)
            ->where('action', 'assigned')
            ->with('user:id,name')
            ->orderByDesc('created_at')
            ->get()
            ->groupBy('work_order_id')
            ->map(fn ($events) => $events->first()?->user?->name);

        $timeLogs = $employeeId === ''
            ? collect()
            : WorkTimeLog::withoutGlobalScope('tenant')
                ->whereIn('work_order_id', $workOrderIds)
                ->where('employee_id', $employeeId)
                ->get()
                ->keyBy('work_order_id');

        $assignments = $workOrders->through(function (WorkOrder $workOrder) use ($assigners, $timeLogs): array {
            $timeLog = $timeLogs->get($workOrder->getKey());

            return [
                'id' => $workOrder->getKey(),
                'tenant_id' => $workOrder->tenant_id,
                'target_tenant_id' => $workOrder->target_tenant_id,
                'nomor_wo' => $workOrder->nomor_wo,
                'title' => $workOrder->title,
                'description' => $workOrder->description,
                'location' => $workOrder->location,
                'location_id' => $workOrder->location_id,
                'location_detail' => $workOrder->location_detail,
                'category' => $workOrder->category->value,
                'status' => $workOrder->status->value,
                'location' => $workOrder->location,
                'assignment_notes' => $workOrder->assignment_notes,
                'deadline_date' => $workOrder->deadline_date?->toDateString(),
                'deadline_state' => $this->deadlineState($workOrder)[0],
                'deadline_label' => $this->deadlineState($workOrder)[1],
                'target_department' => $workOrder->targetDepartment?->nama_department,
                'target_unit_label' => $workOrder->targetUnitLabel(),
                'is_cross_branch' => $workOrder->isCrossBranch(),
                'origin_tenant_code' => $workOrder->tenant?->code,
                'origin_tenant_name' => $workOrder->tenant?->name,
                'work_type_label' => $workOrder->resolvedWorkTypeLabel(),
                'assigner_name' => $assigners->get($workOrder->getKey()),
                'attachments_count' => count($workOrder->attachments ?? []),
                'progress_percent' => (int) ($workOrder->progress_percent ?? 0),
                'active_hold' => $workOrder->activeHold === null ? null : [
                    'category_label' => $workOrder->activeHold->category->label(),
                    'reason' => $workOrder->activeHold->reason,
                    'eta_date' => $workOrder->activeHold->eta_date?->toDateString(),
                ],
                'time_log' => $timeLog === null ? null : [
                    'state' => $timeLog->timerState(),
                    'elapsed_seconds' => $timeLog->elapsedSeconds(),
                ],
            ];
        });

        $activeTenantId = tenant()?->getTenantKey();
        $purchasingDepartments = $activeTenantId === null
            ? []
            : Department::withoutGlobalScope('tenant')
                ->where('tenant_id', $activeTenantId)
                ->where('is_active', true)
                ->orderBy('nama_department')
                ->get(['id', 'kode_department', 'nama_department'])
                ->map(function (Department $dept): array {
                    $hay = strtolower($dept->nama_department.' '.$dept->kode_department);

                    return [
                        'id' => $dept->getKey(),
                        'nama_department' => $dept->nama_department,
                        'is_purchasing' => str_contains($hay, 'purchasing')
                            || str_contains($hay, 'procurement')
                            || str_contains($hay, 'pengadaan'),
                    ];
                })
                ->sortByDesc('is_purchasing')
                ->values()
                ->all();

        return Inertia::render('work-orders/my', [
            'assignments' => $assignments,
            'summary' => $summary,
            'pool_work_orders' => $filteredPoolItems,
            'pool_summary' => $poolSummary,
            'my_position_name' => $actorEmployee?->position?->nama_position,
            'unit_uses_team_pool' => ($actorEmployee?->department?->default_dispatch_mode ?? 'specific') === 'team_pool',
            'filters' => [
                'view' => $activeView,
                'pool_filter' => $poolFilter,
                'search' => $search,
                'status' => $statusFilter,
            ],
            'purchasing_departments' => $purchasingDepartments,
            'targetBranches' => $employeeId !== '' ? $this->requestService->targetBranchesPayload() : [],
        ]);
    }

    public function show(Request $request): Response
    {
        $workOrderId = $request->route('workOrder');

        $workOrderModel = WorkOrder::query()
            ->where('id', $workOrderId)
            ->firstOrFail();

        Gate::authorize('work-order.view', $workOrderModel);

        $workOrderModel->load([
            'tenant:id,code,name',
            'targetTenant:id,code,name',
            'requester',
            'targetDepartment:id,kode_department,nama_department,default_dispatch_mode',
            'targetDivision:id,kode_division,nama_division',
            'targetPosition:id,nama_position',
            'workType:id,code,name,is_other',
            'picLeader:id,nama_employee,nik_employee,photo_url,position_id',
            'picLeader.position:id,nama_position',
            'handoverFromEmployee:id,nama_employee,photo_url',
            'sourceDailyWork.employee:id,nama_employee',
            'parentWorkOrder.targetTenant:id,code,name',
            'parentWorkOrder.targetDepartment:id,nama_department',
            'parentWorkOrder.targetDivision:id,nama_division',
            'childWorkOrders.targetTenant:id,code,name',
            'childWorkOrders.targetDepartment:id,nama_department',
            'childWorkOrders.targetDivision:id,nama_division',
            'mergedInto.targetTenant:id,code,name',
            'mergedInto.targetDepartment:id,nama_department',
            'mergedInto.targetDivision:id,nama_division',
            'mergedInto.workData',
            'mergedRequests.requester:id,name',
            'mergedBy:id,name',
            'workLogs.employee:id,nama_employee,nik_employee,photo_url',
            'workLogs.user:id,name',
            'holds.createdBy:id,name',
            'holds.resolvedBy:id,name',
            'holds.approvedBy:id,name',
            'holds.notifiedDepartment:id,nama_department',
            'holds.blockingWorkOrder.targetTenant:id,code,name',
            'holds.blockingWorkOrder.targetDepartment:id,nama_department',
            'holds.blockingWorkOrder.targetDivision:id,nama_division',
        ]);

        $requesterDepartmentName = $workOrderModel->requester
            ? $this->requestService->requesterDepartment($workOrderModel->requester)?->nama_department
            : null;

        $user = $request->user();
        $targetTenantId = $workOrderModel->target_tenant_id ?: $workOrderModel->tenant_id;

        $isAssignedPicLeader = $user !== null
            && $user->employee_id !== null
            && $workOrderModel->pic_leader_employee_id !== null
            && (string) $workOrderModel->pic_leader_employee_id === (string) $user->employee_id;

        $canHandleTarget = $user !== null
            && $workOrderModel->released_at !== null
            && ($isAssignedPicLeader || $this->requestService->isTargetHandler($user, $workOrderModel));

        $canVerifyTarget = $user !== null
            && $workOrderModel->released_at !== null
            && $user->can('work-order.verify')
            && $this->canActOnTarget($user, $workOrderModel);

        $shouldLoadEmployees = $canHandleTarget || ($user !== null && $user->can('work-order.assign') && $this->canActOnTarget($user, $workOrderModel));

        $employees = $shouldLoadEmployees
            ? $this->targetAssignableEmployees($workOrderModel)
            : collect();

        $leaderCandidates = $employees
            ->filter(fn (array $emp): bool => (bool) ($emp['is_leader'] ?? false))
            ->values()
            ->all();

        $targetPositions = ($shouldLoadEmployees && $workOrderModel->target_department_id !== null)
            ? Position::withoutGlobalScope('tenant')
                ->where('tenant_id', $targetTenantId)
                ->where('department_id', $workOrderModel->target_department_id)
                ->where('is_active', true)
                ->withCount(['employees' => fn ($q) => $q->withoutGlobalScope('tenant')->whereNull('banned_at')])
                ->orderBy('nama_position')
                ->get(['id', 'nama_position'])
                ->map(fn (Position $pos): array => [
                    'id' => $pos->getKey(),
                    'nama_position' => $pos->nama_position,
                    'employees_count' => (int) ($pos->employees_count ?? 0),
                ])
                ->values()
                ->all()
            : [];

        $targetDefaultDispatchMode = $workOrderModel->targetDepartment?->default_dispatch_mode ?? 'specific';

        $timeLogsByEmployee = $workOrderModel->workTimeLogs()
            ->get()
            ->keyBy('employee_id');

        $lastWorkLogsByEmployee = $workOrderModel->workLogs
            ->filter(fn (WorkOrderWorkLog $log): bool => $log->employee_id !== null)
            ->groupBy('employee_id')
            ->map(fn ($group): ?WorkOrderWorkLog => $group->first());

        $assignees = $workOrderModel->assigned_employees !== null
            ? Employee::withoutGlobalScope('tenant')
                ->with(['position' => fn ($q) => $q->withoutGlobalScope('tenant')->select('id', 'nama_position')])
                ->where('tenant_id', $targetTenantId)
                ->whereIn('id', $workOrderModel->assigned_employees)
                ->orderBy('nama_employee')
                ->get(['id', 'nama_employee', 'nik_employee', 'photo_url', 'position_id', 'banned_at'])
                ->map(function (Employee $emp) use ($timeLogsByEmployee, $lastWorkLogsByEmployee): array {
                    $empId = (string) $emp->getKey();
                    /** @var WorkTimeLog|null $tLog */
                    $tLog = $timeLogsByEmployee->get($empId);
                    /** @var WorkOrderWorkLog|null $lastLog */
                    $lastLog = $lastWorkLogsByEmployee->get($empId);
                    $timerState = $tLog?->timerState() ?? 'not_started';

                    $liveState = match (true) {
                        in_array($timerState, ['running', 'paused', 'finished'], true) => $timerState,
                        $lastLog?->entry_type === 'shift_done' => 'shift_done',
                        default => $timerState,
                    };

                    return [
                        'id' => $empId,
                        'nama_employee' => $emp->nama_employee,
                        'nik_employee' => $emp->nik_employee,
                        'photo_url' => $emp->photo_url,
                        'position_name' => $emp->position?->nama_position,
                        'live_state' => $liveState,
                        'elapsed_seconds' => $tLog?->elapsedSeconds() ?? 0,
                        'last_shift_label' => $lastLog?->shift_label,
                        'last_progress_percent' => $lastLog?->progress_percent,
                        'is_banned' => $emp->isBanned(),
                        'banned_at' => $emp->banned_at?->toIso8601String(),
                    ];
                })
                ->values()
            : collect();

        $events = $workOrderModel->events()
            ->with('user:id,name')
            ->orderByDesc('created_at')
            ->get()
            ->map(fn (WorkOrderEvent $event): array => [
                'id' => $event->id,
                'action' => $event->action,
                'from_status' => $event->from_status,
                'to_status' => $event->to_status,
                'meta' => $event->meta,
                'user_name' => $event->user?->name,
                'created_at' => $event->created_at->toIso8601String(),
            ]);

        $pendingExtend = $workOrderModel->extendRequests()
            ->whereIn('status', [
                ExtendRequestStatus::PendingTeamLeader->value,
                ExtendRequestStatus::PendingHod->value,
            ])
            ->orderByDesc('created_at')
            ->first();

        $extendRequests = $workOrderModel->extendRequests()
            ->with('requester:id,name')
            ->orderByDesc('created_at')
            ->get()
            ->map(fn (ExtendRequest $request): array => [
                'id' => $request->id,
                'days' => $request->days,
                'reason' => $request->reason,
                'status' => $request->status->value,
                'requester_name' => $request->requester?->name,
                'created_at' => $request->created_at->toIso8601String(),
            ]);

        $canRequestExtend = $user !== null && $pendingExtend === null
            ? $this->extendRequestService->canRequestExtend($user, $workOrderModel)
            : false;

        $canDecideExtend = $user !== null && $pendingExtend !== null
            ? $this->extendRequestService->canDecideExtend($user, $pendingExtend)
            : false;

        $canDecideRequest = $user !== null
            && $workOrderModel->status === WorkOrderStatus::PendingDeptApproval
            && $this->requestService->isApprover($user, $workOrderModel);

        $canCancelRequest = $user !== null
            && in_array($workOrderModel->status, [
                WorkOrderStatus::PendingDeptApproval,
                WorkOrderStatus::RejectedByDept,
            ], true)
            && ($workOrderModel->requester_user_id === $user->getKey()
                || $this->requestService->isApprover($user, $workOrderModel));

        $canEditRequest = $user !== null
            && $workOrderModel->status === WorkOrderStatus::RejectedByDept
            && $workOrderModel->requester_user_id === $user->getKey();

        $canCancelDuplicate = $user !== null
            && (
                $workOrderModel->status === WorkOrderStatus::WaitingHod
                || ($workOrderModel->status === WorkOrderStatus::HodApproved && empty($workOrderModel->assigned_employees))
            )
            && $this->requestService->isTargetHandler($user, $workOrderModel);

        $duplicateCandidates = ($canDecideRequest || $canCancelDuplicate)
            ? $this->requestService
                ->duplicateCandidates($workOrderModel, 8)
                ->map(fn (WorkOrder $candidate): array => $this->mapMergeCandidate($candidate))
                ->values()
                ->all()
            : [];

        $rerouteState = $user !== null
            ? $this->requestService->rerouteState($user, $workOrderModel)
            : [
                'allowed' => false,
                'locked_by_limit' => false,
                'count' => (int) ($workOrderModel->reroute_count ?? 0),
                'max' => WorkOrderRequestService::MAX_DEPARTMENT_REROUTES,
            ];

        $departments = $canEditRequest
            ? Department::query()
                ->where('is_active', true)
                ->orderBy('nama_department')
                ->get(['id', 'nama_department'])
            : collect();

        $myEmployeeId = (string) ($user?->employee_id ?? '');
        $isAssignee = $myEmployeeId !== ''
            && in_array($myEmployeeId, $workOrderModel->assigned_employees ?? [], true);

        $myTimeLog = $isAssignee
            ? $this->workTimeLogService->logFor($workOrderModel, $myEmployeeId)
            : null;

        $executionStage = in_array($workOrderModel->status, [
            WorkOrderStatus::Assigned,
            WorkOrderStatus::InProgress,
            WorkOrderStatus::Revision,
        ], true);

        $canAcceptTime = $isAssignee && $executionStage
            && ($myTimeLog === null || $myTimeLog->accepted_at === null);
        $canStartTime = $isAssignee && $executionStage
            && $myTimeLog?->accepted_at !== null
            && $myTimeLog?->started_at === null;
        $canPauseTime = $isAssignee && $executionStage
            && $myTimeLog?->started_at !== null
            && $myTimeLog?->finished_at === null
            && $myTimeLog?->paused_at === null;
        $canResumeTime = $isAssignee && $executionStage
            && $myTimeLog?->paused_at !== null;

        $myTimeLogPayload = $myTimeLog === null ? null : [
            'state' => $myTimeLog->timerState(),
            'elapsed_seconds' => $myTimeLog->elapsedSeconds(),
            'accepted_at' => $myTimeLog->accepted_at?->toIso8601String(),
            'started_at' => $myTimeLog->started_at?->toIso8601String(),
            'finished_at' => $myTimeLog->finished_at?->toIso8601String(),
        ];

        $planning = $workOrderModel->planning()->with('extendRequester:id,name')->first();

        $canUpdatePlanning = $user !== null
            && $planning !== null
            && $workOrderModel->status === WorkOrderStatus::Scheduled
            && ! $planning->isPending()
            && $user->can('work-planning.update');

        $canDecideSchedule = $user !== null
            && $planning !== null
            && $planning->isPending()
            && $planning->extend_requested_by !== $user?->getKey()
            && $user->can('work-planning.approve');

        [$deadlineState, $deadlineLabel] = $this->deadlineState($workOrderModel);
        $workOrderModel->setAttribute('deadline_state', $deadlineState);
        $workOrderModel->setAttribute('deadline_label', $deadlineLabel);
        $workOrderModel->setAttribute('is_cross_branch', $workOrderModel->isCrossBranch());
        $workOrderModel->setAttribute('work_type_label', $workOrderModel->resolvedWorkTypeLabel());
        $workOrderModel->setAttribute('target_unit_label', $workOrderModel->targetUnitLabel());

        $workData = $workOrderModel->workData()
            ->with(['picLead:id,name', 'pekerja.employee:id,nama_employee'])
            ->first();

        $canFinalizePostMortem = $user !== null
            && $workOrderModel->status === WorkOrderStatus::Closed
            && $workData !== null
            && $workData->finalized_at === null
            && $user->can('work-order.finalize');

        $canActTarget = $user !== null && $this->canActOnTarget($user, $workOrderModel);
        $activeHoldModel = $workOrderModel->holds->first(fn (WorkOrderHold $hold): bool => $hold->isActive());
        $pendingHoldModel = $workOrderModel->holds->first(fn (WorkOrderHold $hold): bool => $hold->isPendingApproval());
        $notifiedDeptHandler = $user !== null
            && $activeHoldModel?->notified_department_id !== null
            && $this->requestService->handledUnitIds($user)['departments']->contains($activeHoldModel->notified_department_id);

        $canLogWork = $user !== null
            && $executionStage
            && ($isAssignee || $canActTarget || $user->isSuperAdmin());

        $canPlaceHold = $user !== null
            && $executionStage
            && $pendingHoldModel === null
            && ($isAssignee || $canActTarget || $user->isSuperAdmin());

        $canDecideHold = $user !== null
            && $pendingHoldModel !== null
            && $this->holdService->canDecideHold($user, $workOrderModel);

        $canCancelPendingHold = $user !== null
            && $pendingHoldModel !== null
            && ($pendingHoldModel->created_by_user_id === $user->getKey() || $canDecideHold);

        $canResumeHold = $user !== null
            && $workOrderModel->status === WorkOrderStatus::OnHold
            && ($isAssignee || $canActTarget || $notifiedDeptHandler || $user->isSuperAdmin());

        $canManageTeam = $user !== null
            && ($canHandleTarget || $user->can('work-order.assign') || $user->isSuperAdmin())
            && $canActTarget
            && in_array($workOrderModel->status, [
                WorkOrderStatus::HodApproved,
                WorkOrderStatus::Scheduled,
                WorkOrderStatus::Assigned,
                WorkOrderStatus::InProgress,
                WorkOrderStatus::OnHold,
                WorkOrderStatus::Revision,
            ], true);

        $canSubmitResult = $user !== null
            && ($user->can('work-order.submit') || $isAssignee || $user->isSuperAdmin());

        $actorEmployeeForPool = ($myEmployeeId !== '' && $workOrderModel->released_at !== null && $workOrderModel->isTeamPool())
            ? Employee::withoutGlobalScope('tenant')->find($myEmployeeId, ['id', 'tenant_id', 'department_id', 'division_id', 'position_id', 'banned_at'])
            : null;
        $isPoolEligibleMember = $actorEmployeeForPool !== null
            && $workOrderModel->employeeMatchesTargetUnit($actorEmployeeForPool);
        $canPoolAct = $isPoolEligibleMember && $executionStage && ! $isAssignee;
        $canTakeHandover = $canPoolAct && (bool) $workOrderModel->awaiting_shift_handover;
        $canClaimPool = $canPoolAct && ! $canTakeHandover && empty($workOrderModel->assigned_employees);
        $canJoinPool = $canPoolAct && ! $canTakeHandover && ! empty($workOrderModel->assigned_employees);
        $poolMatchesPosition = $isPoolEligibleMember
            && $workOrderModel->target_position_id !== null
            && $actorEmployeeForPool->position_id === $workOrderModel->target_position_id;

        $purchasingDepartments = Department::withoutGlobalScope('tenant')
            ->where('tenant_id', $targetTenantId)
            ->where('is_active', true)
            ->orderBy('nama_department')
            ->get(['id', 'kode_department', 'nama_department'])
            ->map(function (Department $dept): array {
                $hay = strtolower($dept->nama_department.' '.$dept->kode_department);
                $isPurchasing = str_contains($hay, 'purchasing')
                    || str_contains($hay, 'procurement')
                    || str_contains($hay, 'pengadaan');

                return [
                    'id' => $dept->getKey(),
                    'nama_department' => $dept->nama_department,
                    'is_purchasing' => $isPurchasing,
                ];
            })
            ->sortByDesc('is_purchasing')
            ->values()
            ->all();

        $workLogsPayload = $workOrderModel->workLogs->map(fn (WorkOrderWorkLog $log): array => [
            'id' => $log->getKey(),
            'employee_id' => $log->employee_id,
            'employee_name' => $log->employee?->nama_employee ?? $log->user?->name ?? 'Pelaksana',
            'photo_url' => $log->employee?->photo_url,
            'work_date' => $log->work_date?->toDateString(),
            'shift_label' => $log->shift_label,
            'entry_type' => $log->entry_type,
            'started_at' => $log->started_at?->toIso8601String(),
            'ended_at' => $log->ended_at?->toIso8601String(),
            'duration_minutes' => (int) $log->duration_minutes,
            'progress_percent' => $log->progress_percent,
            'summary' => $log->summary,
            'handover_notes' => $log->handover_notes,
            'photos' => $log->photos ?? [],
            'created_at' => $log->created_at?->toIso8601String(),
        ])->values()->all();

        $mapHold = static function (WorkOrderHold $hold): array {
            $blocker = $hold->blockingWorkOrder;

            return [
                'id' => $hold->getKey(),
                'category' => $hold->category->value,
                'category_label' => $hold->category->label(),
                'approval_status' => $hold->approval_status ?? WorkOrderHold::APPROVAL_APPROVED,
                'approved_by_name' => $hold->approvedBy?->name,
                'decided_at' => $hold->decided_at?->toIso8601String(),
                'decision_notes' => $hold->decision_notes,
                'has_prerequisite_payload' => ! empty($hold->prerequisite_payload),
                'prerequisite_title' => $hold->prerequisite_payload['prereq_title'] ?? null,
                'reason' => $hold->reason,
                'material_name' => $hold->material_name,
                'material_qty' => $hold->material_qty,
                'pr_po_number' => $hold->pr_po_number,
                'vendor_name' => $hold->vendor_name,
                'notified_department_name' => $hold->notifiedDepartment?->nama_department,
                'blocking_work_order' => $blocker === null ? null : [
                    'id' => $blocker->getKey(),
                    'nomor_wo' => $blocker->nomor_wo,
                    'title' => $blocker->title,
                    'status' => $blocker->status->value,
                    'target_unit_label' => $blocker->targetUnitLabel(),
                    'target_tenant_name' => $blocker->targetTenant?->name,
                ],
                'eta_date' => $hold->eta_date?->toDateString(),
                'started_at' => $hold->started_at?->toIso8601String(),
                'resolved_at' => $hold->resolved_at?->toIso8601String(),
                'duration_minutes' => (int) $hold->duration_minutes,
                'sla_business_days_shifted' => (int) $hold->sla_business_days_shifted,
                'resolution_notes' => $hold->resolution_notes,
                'created_by_name' => $hold->createdBy?->name,
                'resolved_by_name' => $hold->resolvedBy?->name,
            ];
        };

        $totalLoggedMinutes = (int) $workOrderModel->workLogs->sum('duration_minutes');
        $uniqueWorkerCount = $workOrderModel->workLogs
            ->map(fn (WorkOrderWorkLog $log): string => (string) ($log->employee_id ?? $log->user_id ?? ''))
            ->filter()
            ->unique()
            ->count();

        return Inertia::render('work-orders/show', [
            'workOrder' => $workOrderModel,
            'current_location_node' => $this->currentLocationNodePayload($workOrderModel),
            'requester_department_name' => $requesterDepartmentName,
            'employees' => $employees,
            'assignees' => $assignees,
            'events' => $events,
            'extend_requests' => $extendRequests,
            'can_request_extend' => $canRequestExtend,
            'can_decide_extend' => $canDecideExtend,
            'can_handle_target' => $canHandleTarget,
            'can_assign_target' => $canHandleTarget,
            'can_review_target' => $canHandleTarget,
            'can_verify_target' => $canVerifyTarget,
            'can_consolidate' => $canDecideRequest || $canCancelDuplicate,
            'reroute_state' => $rerouteState,
            'planning' => $planning === null ? null : [
                'id' => $planning->id,
                'tgl_jadwal' => $planning->tgl_jadwal?->toDateString(),
                'original_tgl_jadwal' => $planning->original_tgl_jadwal?->toDateString(),
                'proposed_tgl_jadwal' => $planning->proposed_tgl_jadwal?->toDateString(),
                'jam_mulai' => $planning->jam_mulai,
                'jam_selesai' => $planning->jam_selesai,
                'jenis_pekerjaan' => $planning->jenis_pekerjaan,
                'lama_pekerjaan_hari' => $planning->lama_pekerjaan_hari,
                'budget' => $planning->budget === null ? null : (float) $planning->budget,
                'status_jadwal' => $planning->status_jadwal,
                'catatan' => $planning->catatan,
                'extend_count' => $planning->extend_count,
                'extend_reason' => $planning->extend_reason,
                'requester_name' => $planning->extendRequester?->name,
                'pending' => $planning->isPending(),
            ],
            'work_data' => $workData === null ? null : [
                'id' => $workData->getKey(),
                'no_kerja' => $workData->no_kerja,
                'tgl_mulai_aktual' => $workData->tgl_mulai_aktual?->toDateString(),
                'tgl_selesai_aktual' => $workData->tgl_selesai_aktual?->toDateString(),
                'jam_pengerjaan' => $workData->jam_pengerjaan !== null ? (string) $workData->jam_pengerjaan : null,
                'active_man_hours' => $workData->active_man_hours !== null ? (string) $workData->active_man_hours : null,
                'on_hold_hours' => $workData->on_hold_hours !== null ? (string) $workData->on_hold_hours : null,
                'net_lead_hours' => $workData->net_lead_hours !== null ? (string) $workData->net_lead_hours : null,
                'prediksi_penyebab' => $workData->prediksi_penyebab,
                'tindakan' => $workData->tindakan,
                'hasil_kesimpulan' => $workData->hasil_kesimpulan,
                'saran_solusi' => $workData->saran_solusi,
                'finalized_at' => $workData->finalized_at?->toIso8601String(),
                'pic_lead_name' => $workData->picLead?->name,
                'pekerja' => $workData->pekerja->map(fn ($p) => [
                    'id' => $p->getKey(),
                    'nama_employee' => $p->employee?->nama_employee ?? $p->nama_employee,
                    'role_pekerja' => $p->role_pekerja,
                ])->values()->all(),
            ],
            'can_finalize_post_mortem' => $canFinalizePostMortem,
            'can_update_planning' => $canUpdatePlanning,
            'can_decide_schedule' => $canDecideSchedule,
            'can_decide_request' => $canDecideRequest,
            'can_cancel_request' => $canCancelRequest,
            'can_edit_request' => $canEditRequest,
            'can_resubmit_request' => $canEditRequest,
            'can_cancel_duplicate' => $canCancelDuplicate,
            'is_requester' => $user?->getKey() === $workOrderModel->requester_user_id,
            'duplicate_candidates' => $duplicateCandidates,
            'merged_into' => $workOrderModel->mergedInto === null ? null : [
                'id' => $workOrderModel->mergedInto->getKey(),
                'nomor_wo' => $workOrderModel->mergedInto->nomor_wo,
                'title' => $workOrderModel->mergedInto->title,
                'status' => $workOrderModel->mergedInto->status->value,
                'is_closed' => $workOrderModel->mergedInto->status === WorkOrderStatus::Closed,
                'closed_at' => $workOrderModel->mergedInto->status === WorkOrderStatus::Closed
                    ? ($workOrderModel->mergedInto->workData?->tgl_selesai_aktual?->toDateString()
                        ?? $workOrderModel->mergedInto->updated_at?->toDateString())
                    : null,
                'resolution_summary' => $workOrderModel->mergedInto->status === WorkOrderStatus::Closed
                    ? ($workOrderModel->mergedInto->result_notes
                        ?? $workOrderModel->mergedInto->workData?->hasil_kesimpulan)
                    : null,
                'target_unit_label' => $workOrderModel->mergedInto->targetUnitLabel(),
                'target_tenant_name' => $workOrderModel->mergedInto->targetTenant?->name,
                'merged_at' => $workOrderModel->merged_at?->toIso8601String(),
                'merged_by_name' => $workOrderModel->mergedBy?->name,
                'merge_notes' => $workOrderModel->merge_notes,
            ],
            'merged_requests' => $workOrderModel->mergedRequests
                ->map(fn (WorkOrder $merged): array => [
                    'id' => $merged->getKey(),
                    'nomor_wo' => $merged->nomor_wo,
                    'title' => $merged->title,
                    'description' => $merged->description,
                    'requester_name' => $merged->requester?->name,
                    'merged_at' => $merged->merged_at?->toIso8601String(),
                    'merge_notes' => $merged->merge_notes,
                ])
                ->values()
                ->all(),
            'related_work_orders' => $this->buildRelatedWorkOrders($workOrderModel),
            'departments' => $departments,
            'targetBranches' => ($canEditRequest || $canDecideRequest || $canHandleTarget || $canPlaceHold)
                ? $this->requestService->targetBranchesPayload()
                : [],
            'workTypes' => $canEditRequest ? $this->requestService->activeWorkTypesPayload() : [],
            'is_assignee' => $isAssignee,
            'my_time_log' => $myTimeLogPayload,
            'can_accept_time' => $canAcceptTime,
            'can_start_time' => $canStartTime,
            'can_pause_time' => $canPauseTime,
            'can_resume_time' => $canResumeTime,
            'can_log_work' => $canLogWork,
            'can_place_hold' => $canPlaceHold,
            'can_decide_hold' => $canDecideHold,
            'can_cancel_pending_hold' => $canCancelPendingHold,
            'can_resume_hold' => $canResumeHold,
            'can_manage_team' => $canManageTeam,
            'can_submit_result' => $canSubmitResult,
            'work_logs' => $workLogsPayload,
            'active_hold' => $activeHoldModel === null ? null : $mapHold($activeHoldModel),
            'pending_hold' => $pendingHoldModel === null ? null : $mapHold($pendingHoldModel),
            'hold_history' => $workOrderModel->holds
                ->reject(fn (WorkOrderHold $hold): bool => $hold->isActive() || $hold->isPendingApproval())
                ->map($mapHold)
                ->values()
                ->all(),
            'execution_summary' => [
                'progress_percent' => (int) ($workOrderModel->progress_percent ?? 0),
                'total_logged_minutes' => $totalLoggedMinutes,
                'total_sessions' => count($workLogsPayload),
                'unique_workers' => $uniqueWorkerCount,
                'total_hold_minutes' => (int) ($workOrderModel->total_hold_minutes ?? 0),
            ],
            'purchasing_departments' => $purchasingDepartments,
            'hold_categories' => WorkOrderHoldCategory::options(),
            'pic_leader' => $workOrderModel->picLeader === null ? null : [
                'id' => $workOrderModel->picLeader->getKey(),
                'nama_employee' => $workOrderModel->picLeader->nama_employee,
                'nik_employee' => $workOrderModel->picLeader->nik_employee,
                'photo_url' => $workOrderModel->picLeader->photo_url,
                'position_name' => $workOrderModel->picLeader->position?->nama_position,
                'is_leader' => true,
            ],
            'leader_candidates' => $leaderCandidates,
            'target_default_dispatch_mode' => $targetDefaultDispatchMode,
            'target_positions' => $targetPositions,
            'target_position_name' => $workOrderModel->targetPosition?->nama_position,
            'can_claim_pool' => $canClaimPool,
            'can_join_pool' => $canJoinPool,
            'can_take_handover' => $canTakeHandover,
            'pool_matches_position' => $poolMatchesPosition,
            'shift_handover' => [
                'awaiting' => (bool) $workOrderModel->awaiting_shift_handover,
                'requested_at' => $workOrderModel->handover_requested_at?->toIso8601String(),
                'next_shift_label' => $workOrderModel->handover_next_shift,
                'notes' => $workOrderModel->handover_notes_latest,
                'from_employee_name' => $workOrderModel->handoverFromEmployee?->nama_employee,
                'from_employee_photo' => $workOrderModel->handoverFromEmployee?->photo_url,
            ],
            'source_daily_work' => $workOrderModel->sourceDailyWork === null ? null : [
                'id' => $workOrderModel->sourceDailyWork->getKey(),
                'title' => $workOrderModel->sourceDailyWork->title,
                'work_date' => $workOrderModel->sourceDailyWork->work_date->toDateString(),
                'source' => $workOrderModel->sourceDailyWork->source,
                'employee_id' => $workOrderModel->sourceDailyWork->employee_id,
                'employee_name' => $workOrderModel->sourceDailyWork->employee?->nama_employee,
            ],
        ]);
    }

    /**
     * Load the Work Order and its target employees for standalone workflow pages.
     *
     * @return array{workOrder: WorkOrder, employees: \Illuminate\Support\Collection<int, mixed>}
     */
    private function loadWorkOrderAndEmployees(Request $request): array
    {
        $workOrder = WorkOrder::query()
            ->where('id', $request->route('work_order'))
            ->firstOrFail();

        $employees = $this->targetAssignableEmployees($workOrder);

        return compact('workOrder', 'employees');
    }

    public function hodReview(Request $request): Response
    {
        ['workOrder' => $workOrder, 'employees' => $employees] = $this->loadWorkOrderAndEmployees($request);

        Gate::authorize('work-order.review', $workOrder);

        return Inertia::render('work-orders/hod-review', [
            'workOrder' => $workOrder,
            'employees' => $employees,
        ]);
    }

    public function assignForm(Request $request): Response
    {
        ['workOrder' => $workOrder, 'employees' => $employees] = $this->loadWorkOrderAndEmployees($request);

        Gate::authorize('work-order.assign', $workOrder);

        return Inertia::render('work-orders/assign', [
            'workOrder' => $workOrder,
            'employees' => $employees,
        ]);
    }

    public function showSubmitResults(Request $request): Response
    {
        ['workOrder' => $workOrder, 'employees' => $employees] = $this->loadWorkOrderAndEmployees($request);

        Gate::authorize('work-order.submit', $workOrder);

        return Inertia::render('work-orders/submit-results', [
            'workOrder' => $workOrder,
            'employees' => $employees,
        ]);
    }

    public function showVerify(Request $request): Response
    {
        ['workOrder' => $workOrder, 'employees' => $employees] = $this->loadWorkOrderAndEmployees($request);

        Gate::authorize('work-order.verify', $workOrder);

        return Inertia::render('work-orders/verify', [
            'workOrder' => $workOrder,
            'employees' => $employees,
        ]);
    }

    /**
     * @return RedirectResponse
     */
    public function attachment(Request $request, string $index)
    {
        $workOrderId = $request->route('workOrder');

        $workOrderModel = WorkOrder::query()
            ->where('id', $workOrderId)
            ->firstOrFail();

        Gate::authorize('work-order.view', $workOrderModel);

        $path = match ($request->route('type')) {
            'result' => $workOrderModel->result_attachments[(int) $index] ?? null,
            default => $workOrderModel->attachments[(int) $index] ?? null,
        };

        abort_if($path === null, 404);

        $disk = app(\App\Services\DailyWorkService::class)->workOrderAttachmentDisk();

        abort_if(! Storage::disk($disk)->exists($path), 404);

        return $disk === 's3'
            ? redirect(Storage::disk('s3')->url($path))
            : Storage::disk($disk)->response($path);
    }

    public function finalizePostMortem(Request $request): RedirectResponse
    {
        Gate::authorize('work-order.finalize');

        $workOrder = WorkOrder::query()
            ->where('id', $request->route('workOrder'))
            ->firstOrFail();

        Gate::authorize('work-order.view', $workOrder);

        $workData = $workOrder->workData()->first();

        if ($workOrder->status !== WorkOrderStatus::Closed || $workData === null) {
            abort(409, 'Analitik Post-Mortem hanya tersedia setelah Work Order selesai.');
        }

        if ($workData->finalized_at !== null) {
            abort(409, 'Analitik Post-Mortem sudah difinalisasi dan bersifat append-only.');
        }

        $validated = $request->validate([
            'prediksi_penyebab' => ['required', 'string', 'max:2000'],
            'tindakan' => ['required', 'string', 'max:2000'],
            'hasil_kesimpulan' => ['required', 'string', 'max:2000'],
            'saran_solusi' => ['required', 'string', 'max:2000'],
        ]);

        DB::transaction(function () use ($request, $workOrder, $workData, $validated): void {
            $updated = WorkData::withoutGlobalScope('tenant')
                ->whereKey($workData->getKey())
                ->whereNull('finalized_at')
                ->update([
                    ...$validated,
                    'finalized_at' => now(),
                ]);

            if ($updated === 0) {
                abort(409, 'Analitik Post-Mortem sudah difinalisasi dan bersifat append-only.');
            }

            WorkOrderEvent::record(
                $workOrder,
                $request->user(),
                'post_mortem_finalized',
                $workOrder->status->value,
                $workOrder->status->value,
            );
        });

        return redirect()
            ->route('work-orders.show', ['tenant' => tenant()?->code, 'workOrder' => $workOrder])
            ->with('success', 'Analitik Post-Mortem '.$workOrder->nomor_wo.' tersimpan — arsip kini terkunci.');
    }

    /**
     * Validasi & normalisasi teks kustom bila memilih opsi "Lain-lain" pada
     * master Jenis Pekerjaan.
     */
    private function validateAndNormalizeWorkType(?string $workTypeId, ?string $damageType): ?string
    {
        if (! filled($workTypeId)) {
            return filled($damageType) ? trim((string) $damageType) : null;
        }

        $workType = WorkType::query()->where('is_active', true)->find($workTypeId);

        if ($workType === null) {
            throw ValidationException::withMessages([
                'work_type_id' => 'Jenis pekerjaan yang dipilih tidak tersedia atau tidak aktif.',
            ]);
        }

        if ($workType->is_other) {
            if (! filled($damageType)) {
                throw ValidationException::withMessages([
                    'damage_type' => 'Tuliskan rincian jenis pekerjaan saat memilih Lain-lain.',
                ]);
            }

            return trim((string) $damageType);
        }

        return null;
    }

    /**
     * Pastikan aktor benar-benar berwenang pada cabang & unit tujuan WO:
     * - Cabang asal tidak boleh mengeksekusi aksi unit tujuan pada WO keluar.
     * - Karyawan departemen lain tidak boleh menyentuh WO unit target lain.
     */
    private function assertTargetActorScope(?User $user, WorkOrder $workOrder): void
    {
        if ($user === null) {
            abort(403);
        }

        abort_unless(
            $this->canActOnTarget($user, $workOrder),
            403,
            'Anda tidak berwenang menindaklanjuti Work Order milik unit/cabang tujuan lain.',
        );
    }

    private function canActOnTarget(User $user, WorkOrder $workOrder): bool
    {
        if ($user->isSuperAdmin()) {
            return true;
        }

        $targetTenantId = $workOrder->target_tenant_id ?: $workOrder->tenant_id;

        if (! $this->tenantAccess->canOperate($user, $targetTenantId)) {
            return false;
        }

        if ($user->employee_id === null || $user->hasAnyRole(['admin_tenant', 'general_manager', 'deputy_general_manager'])) {
            return true;
        }

        if ($workOrder->pic_leader_employee_id !== null
            && (string) $user->employee_id === (string) $workOrder->pic_leader_employee_id) {
            return true;
        }

        return $this->requestService->isTargetHandler($user, $workOrder);
    }

    /**
     * Daftar staf pelaksana di cabang & unit tujuan, mengelompokkan staf di
     * `target_division_id` ke bagian paling atas serta menyertakan jabatan & flag leader (4A).
     *
     * @return \Illuminate\Support\Collection<int, array<string, mixed>>
     */
    private function targetAssignableEmployees(WorkOrder $workOrder): \Illuminate\Support\Collection
    {
        $targetTenantId = $workOrder->target_tenant_id ?: $workOrder->tenant_id;

        $query = Employee::withoutGlobalScope('tenant')
            ->with([
                'division' => fn ($q) => $q->withoutGlobalScope('tenant')->select('id', 'nama_division'),
                'position' => fn ($q) => $q->withoutGlobalScope('tenant')->select('id', 'nama_position'),
                'user.roles:id,name',
            ])
            ->where('tenant_id', $targetTenantId)
            ->whereNull('banned_at');

        if ($workOrder->target_department_id !== null) {
            $query->where('department_id', $workOrder->target_department_id);
        } elseif ($workOrder->target_division_id !== null) {
            $query->where('division_id', $workOrder->target_division_id);
        } else {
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

        return $query
            ->orderBy('nama_employee')
            ->get(['id', 'nama_employee', 'nik_employee', 'photo_url', 'division_id', 'position_id'])
            ->map(function (Employee $emp) use ($workOrder, $parentPositionIds): array {
                $inTargetDivision = $workOrder->target_division_id !== null
                    && $emp->division_id === $workOrder->target_division_id;

                $userRoles = $emp->user?->roles->pluck('name')->all() ?? [];
                $isHod = in_array('hod', $userRoles, true);
                $isLeader = in_array('team_leader', $userRoles, true)
                    || (! $isHod && $emp->position_id !== null && in_array($emp->position_id, $parentPositionIds, true));

                return [
                    'id' => $emp->getKey(),
                    'nama_employee' => $emp->nama_employee,
                    'nik_employee' => $emp->nik_employee,
                    'photo_url' => $emp->photo_url,
                    'division_id' => $emp->division_id,
                    'division_name' => $emp->division?->nama_division,
                    'position_name' => $emp->position?->nama_position,
                    'is_leader' => $isLeader,
                    'in_target_division' => $inTargetDivision,
                ];
            })
            ->sortByDesc('in_target_division')
            ->values();
    }

    /**
     * @return array<string, mixed>
     */
    private function mapMergeCandidate(WorkOrder $candidate): array
    {
        $isClosed = $candidate->status === WorkOrderStatus::Closed;

        return [
            'id' => $candidate->getKey(),
            'nomor_wo' => $candidate->nomor_wo,
            'title' => $candidate->title,
            'status' => $candidate->status->value,
            'is_closed' => $isClosed,
            'closed_at' => $isClosed
                ? ($candidate->workData?->tgl_selesai_aktual?->toDateString()
                    ?? $candidate->updated_at?->toDateString())
                : null,
            'resolution_summary' => $isClosed
                ? ($candidate->result_notes ?? $candidate->workData?->hasil_kesimpulan)
                : null,
            'location' => $candidate->location,
            'requester_name' => $candidate->requester?->name,
            'target_unit_label' => $candidate->targetUnitLabel(),
            'target_tenant_name' => $candidate->targetTenant?->name,
            'is_cross_branch' => $candidate->isCrossBranch(),
            'created_at' => $candidate->created_at?->toIso8601String(),
        ];
    }

    /**
     * Validasi & bentuk snapshot teks lokasi berdasarkan master penempatan.
     * - 3A: WO baru WAJIB memilih `location_id` bila cabang tujuan punya >= 1
     *   lokasi aktif (meski teks bebas `location` dikirim).
     * - Lintas cabang: izinkan `location_id` dari cabang asal maupun tujuan.
     * - Kompatibel mundur: edit WO lama bertulisan bebas (atau lokasi lama yang
     *   telah dinonaktifkan) tetap aman disimpan.
     *
     * @return array{0: string|null, 1: string|null, 2: string|null}
     */
    private function resolveAndValidateLocation(
        Tenant $originTenant,
        Tenant $targetTenant,
        ?string $locationId,
        ?string $locationDetail,
        ?string $fallbackText,
        ?WorkOrder $existingWorkOrder = null,
    ): array {
        $targetHasLocations = Location::withoutGlobalScope('tenant')
            ->where('tenant_id', $targetTenant->getKey())
            ->where('is_active', true)
            ->exists();

        $allowedTenantIds = array_values(array_unique([
            (string) $originTenant->getKey(),
            (string) $targetTenant->getKey(),
        ]));

        $trimmedDetail = filled($locationDetail) ? trim($locationDetail) : null;
        $trimmedFallback = filled($fallbackText) ? trim($fallbackText) : null;

        if (! filled($locationId)) {
            if (! $targetHasLocations) {
                return [null, $trimmedDetail, $trimmedFallback];
            }

            if ($existingWorkOrder !== null && $existingWorkOrder->location_id === null && $trimmedFallback !== null) {
                return [null, $trimmedDetail, $trimmedFallback];
            }

            throw ValidationException::withMessages([
                'location_id' => 'Pilih lokasi / penempatan Work Order dari master lokasi '.$targetTenant->name.'.',
            ]);
        }

        /** @var Location|null $location */
        $location = Location::withoutGlobalScope('tenant')
            ->whereIn('tenant_id', $allowedTenantIds)
            ->find($locationId);

        if ($location === null) {
            throw ValidationException::withMessages([
                'location_id' => 'Lokasi yang dipilih bukan milik cabang asal maupun tujuan Work Order.',
            ]);
        }

        $isUnchangedExisting = $existingWorkOrder !== null
            && (string) $existingWorkOrder->location_id === (string) $location->getKey();

        if (! $location->is_active && ! $isUnchangedExisting) {
            throw ValidationException::withMessages([
                'location_id' => 'Lokasi yang dipilih sudah tidak aktif. Silakan pilih lokasi aktif lainnya.',
            ]);
        }

        $snapshot = $location->fullPath();
        if ($trimmedDetail !== null) {
            $snapshot .= ' — '.$trimmedDetail;
        }

        return [$location->getKey(), $trimmedDetail, $snapshot];
    }

    /**
     * Metadata node lokasi saat ini (termasuk bila sudah dinonaktifkan) untuk
     * halaman edit / revisi WO.
     *
     * @return array{id: string, tenant_id: string, name: string, full_path: string, type_label: string, is_active: bool}|null
     */
    private function currentLocationNodePayload(WorkOrder $workOrder): ?array
    {
        if (! filled($workOrder->location_id)) {
            return null;
        }

        $loc = Location::withoutGlobalScope('tenant')->find($workOrder->location_id);
        if ($loc === null) {
            return null;
        }

        return [
            'id' => (string) $loc->getKey(),
            'tenant_id' => (string) $loc->tenant_id,
            'name' => $loc->name,
            'full_path' => $loc->fullPath(),
            'type_label' => $loc->typeLabel(),
            'is_active' => (bool) $loc->is_active,
        ];
    }

    /**
     * Daftar lokasi aktif cabang berjalan dalam urutan pohon (`sort_order`)
     * untuk dropdown filter hierarkis index Work Order.
     *
     * @return list<array{id: string, name: string, full_path: string, type: string, parent_id: string|null, depth: int, root_name: string}>
     */
    private function activeLocationsFilterPayload(): array
    {
        $tenantId = tenant()?->getTenantKey();
        if ($tenantId === null) {
            return [];
        }

        return array_map(
            fn (array $loc): array => [
                'id' => $loc['id'],
                'name' => $loc['name'],
                'full_path' => $loc['full_path'],
                'type' => $loc['type'],
                'parent_id' => $loc['parent_id'],
                'depth' => $loc['depth'],
                'root_name' => $loc['root_name'],
            ],
            Location::treeOrderedForTenant($tenantId, onlyActive: true),
        );
    }

    /**
     * Daftar WO terkait akibat Multi-Unit Auto-Split (induk + saudara/turunan).
     *
     * @return list<array<string, mixed>>
     */
    private function buildRelatedWorkOrders(WorkOrder $workOrder): array
    {
        $root = $workOrder->parentWorkOrder ?? $workOrder;
        $family = collect([$root])->merge(
            $root->getKey() === $workOrder->getKey()
                ? $workOrder->childWorkOrders
                : $root->childWorkOrders()->with(['targetTenant:id,code,name', 'targetDepartment:id,nama_department', 'targetDivision:id,nama_division'])->get(),
        );

        $siblings = $family
            ->reject(fn (WorkOrder $item): bool => $item->getKey() === $workOrder->getKey())
            ->unique(fn (WorkOrder $item) => $item->getKey())
            ->values();

        if ($siblings->isEmpty()) {
            return [];
        }

        return $siblings
            ->map(fn (WorkOrder $item): array => [
                'id' => $item->getKey(),
                'nomor_wo' => $item->nomor_wo,
                'title' => $item->title,
                'status' => $item->status->value,
                'target_unit_label' => $item->targetUnitLabel(),
                'target_tenant_name' => $item->targetTenant?->name,
                'is_cross_branch' => $item->isCrossBranch(),
                'is_parent' => $item->getKey() === $root->getKey() && $workOrder->parent_work_order_id !== null,
            ])
            ->values()
            ->all();
    }
}
