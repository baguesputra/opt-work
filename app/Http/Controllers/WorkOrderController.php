<?php

namespace App\Http\Controllers;

use App\ExtendRequestStatus;
use App\Http\Requests\WorkOrder\AssignWorkOrderRequest;
use App\Http\Requests\WorkOrder\CancelWorkOrderRequest;
use App\Http\Requests\WorkOrder\RejectWorkOrderRequest;
use App\Http\Requests\WorkOrder\ReviewWorkOrderRequest;
use App\Http\Requests\WorkOrder\UpdateWorkOrderRequest;
use App\Models\Department;
use App\Models\Employee;
use App\Models\ExtendRequest;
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
use App\Services\WorkOrderRequestService;
use App\Services\WorkOrderService;
use App\Services\WorkTimeLogService;
use App\WorkOrderCategory;
use App\WorkOrderHoldCategory;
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

class WorkOrderController extends Controller
{
    public function __construct(
        private WorkOrderService $workOrderService,
        private ExtendRequestService $extendRequestService,
        private WorkOrderRequestService $requestService,
        private WorkTimeLogService $workTimeLogService,
        private TenantAccess $tenantAccess,
    ) {}

    public function index(Request $request): Response
    {
        $user = $request->user();

        $validated = $request->validate([
            'tab' => ['nullable', 'in:all,mine,unit,on_hold,archive'],
            'direction' => ['nullable', 'in:all,internal,outgoing,incoming'],
            'search' => ['nullable', 'string', 'max:255'],
            'department_id' => ['nullable', 'string'],
            'status' => ['nullable', 'string', 'max:50'],
            'category' => ['nullable', 'string', 'max:50'],
            'from' => ['nullable', 'date'],
            'to' => ['nullable', 'date'],
            'post_mortem' => ['nullable', 'in:pending,finalized'],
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

        $canVerify = $user->can('work-order.verify') || $user->isSuperAdmin();
        $unitPendingIds = $baseScope()
            ->whereIn('status', [
                WorkOrderStatus::WaitingHod->value,
                WorkOrderStatus::PendingVerify->value,
            ])
            ->get([
                'id',
                'tenant_id',
                'target_tenant_id',
                'target_department_id',
                'target_division_id',
                'released_at',
                'requester_user_id',
                'status',
            ])
            ->filter(function (WorkOrder $wo) use ($user, $canVerify): bool {
                if ($wo->status === WorkOrderStatus::WaitingHod) {
                    return $this->requestService->isTargetHandler($user, $wo);
                }

                if ($wo->status === WorkOrderStatus::PendingVerify) {
                    return $canVerify && $this->canActOnTarget($user, $wo);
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
                'workType:id,code,name,is_other',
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

            $query->orderByDesc('created_at');
        }

        $workOrders = $query
            ->paginate(10)
            ->withQueryString()
            ->through(function (WorkOrder $workOrder): array {
                [$deadlineState, $deadlineLabel] = $this->deadlineState($workOrder);
                $workData = $workOrder->workData;

                return [
                    'id' => $workOrder->getKey(),
                    'nomor_wo' => $workOrder->nomor_wo,
                    'title' => $workOrder->title,
                    'description' => $workOrder->description,
                    'category' => $workOrder->category->value,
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
                'status' => $validated['status'] ?? null,
                'category' => $validated['category'] ?? null,
                'from' => $validated['from'] ?? null,
                'to' => $validated['to'] ?? null,
                'post_mortem' => $validated['post_mortem'] ?? null,
            ],
            'departments' => Department::query()
                ->orderBy('nama_department')
                ->get(['id', 'nama_department']),
            'tabCounts' => [
                'all' => $allCount,
                'mine' => $mineCount,
                'unit' => $unitCount,
                'onHold' => $onHoldCount,
                'archive' => $archiveCount,
                'pendingPostMortem' => $pendingPostMortemCount,
                'pendingReceipt' => $pendingReceiptCount,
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
            'category' => ['required', Rule::enum(WorkOrderCategory::class)],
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

        $workOrder->update([
            'title' => $validated['title'],
            'description' => $validated['description'],
            'location' => $validated['location'] ?? null,
            'category' => $validated['category'],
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

        $workOrder->delete();

        return redirect()
            ->route('work-orders.index', ['tenant' => tenant()?->code])
            ->with('success', 'WO '.$workOrder->nomor_wo.' dihapus.');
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
            'assignment_notes' => ['nullable', 'string', 'max:2000'],
            'hod_notes' => ['nullable', 'string', 'max:2000'],
        ]);

        $this->workOrderService->acceptAndAssign($user, $workOrder, $validated);

        $workOrder->refresh();

        return redirect()
            ->route('work-orders.show', ['tenant' => tenant()?->code, 'workOrder' => $workOrder])
            ->with('success', 'WO '.$workOrder->nomor_wo.' diterima dan didelegasikan ke pelaksana.');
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

        return redirect()
            ->route('work-orders.show', [
                'tenant' => tenant()?->code,
                'workOrder' => $parent ?? $merged,
            ])
            ->with(
                'success',
                $parent !== null
                    ? 'WO '.$merged->nomor_wo.' berhasil dikonsolidasikan ke WO Induk '.$parent->nomor_wo.'.'
                    : 'WO '.$merged->nomor_wo.' berhasil dikonsolidasikan.',
            );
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

        $this->requestService->updateRejected($request->user(), $workOrder, [
            'title' => $validated['title'],
            'description' => $validated['description'],
            'location' => $validated['location'] ?? null,
            'category' => $validated['category'],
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
            'search' => ['nullable', 'string', 'max:255'],
            'status' => ['nullable', 'in:all,new,in_progress,on_hold,revision'],
        ]);

        $statusFilter = $validated['status'] ?? 'all';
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
            'filters' => [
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
            'targetDepartment:id,kode_department,nama_department',
            'targetDivision:id,kode_division,nama_division',
            'workType:id,code,name,is_other',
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
            'mergedRequests.requester:id,name',
            'mergedBy:id,name',
            'workLogs.employee:id,nama_employee,nik_employee,photo_url',
            'workLogs.user:id,name',
            'holds.createdBy:id,name',
            'holds.resolvedBy:id,name',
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

        $canHandleTarget = $user !== null
            && $workOrderModel->released_at !== null
            && $this->requestService->isTargetHandler($user, $workOrderModel);

        $canVerifyTarget = $user !== null
            && $workOrderModel->released_at !== null
            && $user->can('work-order.verify')
            && $this->canActOnTarget($user, $workOrderModel);

        $shouldLoadEmployees = $canHandleTarget || ($user !== null && $user->can('work-order.assign') && $this->canActOnTarget($user, $workOrderModel));

        $employees = $shouldLoadEmployees
            ? $this->targetAssignableEmployees($workOrderModel)
            : collect();

        $assignees = $workOrderModel->assigned_employees !== null
            ? Employee::withoutGlobalScope('tenant')
                ->where('tenant_id', $targetTenantId)
                ->whereIn('id', $workOrderModel->assigned_employees)
                ->orderBy('nama_employee')
                ->get(['id', 'nama_employee', 'nik_employee', 'photo_url'])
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
            && $workOrderModel->status === WorkOrderStatus::WaitingHod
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
        $notifiedDeptHandler = $user !== null
            && $activeHoldModel?->notified_department_id !== null
            && $this->requestService->handledUnitIds($user)['departments']->contains($activeHoldModel->notified_department_id);

        $canLogWork = $user !== null
            && $executionStage
            && ($isAssignee || $canActTarget || $user->isSuperAdmin());

        $canPlaceHold = $user !== null
            && $executionStage
            && ($isAssignee || $canActTarget || $user->isSuperAdmin());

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
            'can_resume_hold' => $canResumeHold,
            'can_manage_team' => $canManageTeam,
            'can_submit_result' => $canSubmitResult,
            'work_logs' => $workLogsPayload,
            'active_hold' => $activeHoldModel === null ? null : $mapHold($activeHoldModel),
            'hold_history' => $workOrderModel->holds
                ->reject(fn (WorkOrderHold $hold): bool => $hold->isActive())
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

        return $this->requestService->isTargetHandler($user, $workOrder);
    }

    /**
     * Daftar staf pelaksana di cabang & unit tujuan, mengelompokkan staf di
     * `target_division_id` ke bagian paling atas.
     *
     * @return \Illuminate\Support\Collection<int, array<string, mixed>>
     */
    private function targetAssignableEmployees(WorkOrder $workOrder): \Illuminate\Support\Collection
    {
        $targetTenantId = $workOrder->target_tenant_id ?: $workOrder->tenant_id;

        $query = Employee::withoutGlobalScope('tenant')
            ->with(['division' => fn ($q) => $q->withoutGlobalScope('tenant')->select('id', 'nama_division')])
            ->where('tenant_id', $targetTenantId)
            ->whereNull('banned_at');

        if ($workOrder->target_department_id !== null) {
            $query->where('department_id', $workOrder->target_department_id);
        } elseif ($workOrder->target_division_id !== null) {
            $query->where('division_id', $workOrder->target_division_id);
        } else {
            return collect();
        }

        return $query
            ->orderBy('nama_employee')
            ->get(['id', 'nama_employee', 'nik_employee', 'photo_url', 'division_id'])
            ->map(function (Employee $emp) use ($workOrder): array {
                $inTargetDivision = $workOrder->target_division_id !== null
                    && $emp->division_id === $workOrder->target_division_id;

                return [
                    'id' => $emp->getKey(),
                    'nama_employee' => $emp->nama_employee,
                    'nik_employee' => $emp->nik_employee,
                    'photo_url' => $emp->photo_url,
                    'division_id' => $emp->division_id,
                    'division_name' => $emp->division?->nama_division,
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
        return [
            'id' => $candidate->getKey(),
            'nomor_wo' => $candidate->nomor_wo,
            'title' => $candidate->title,
            'status' => $candidate->status->value,
            'location' => $candidate->location,
            'requester_name' => $candidate->requester?->name,
            'target_unit_label' => $candidate->targetUnitLabel(),
            'target_tenant_name' => $candidate->targetTenant?->name,
            'is_cross_branch' => $candidate->isCrossBranch(),
            'created_at' => $candidate->created_at?->toIso8601String(),
        ];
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
