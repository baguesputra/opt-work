<?php

namespace App\Http\Controllers;

use App\Models\User;
use App\Models\WorkOrder;
use App\Models\WorkOrderHold;
use App\Models\WorkOrderWorkLog;
use App\Services\DailyWorkService;
use App\Services\TenantAccess;
use App\Services\WorkOrderHoldService;
use App\Services\WorkOrderRequestService;
use App\Services\WorkTimeLogService;
use App\WorkOrderHoldCategory;
use App\WorkOrderStatus;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Eksekusi harian & pengendalian kendala Work Order:
 * - Histori pengerjaan per shift / update progres tanpa menutup WO (`storeWorkLog`).
 * - Input kendala / status Tertunda On-Hold (`placeOnHold`, `resumeFromHold`).
 * - Daftar kandidat WO prasyarat lintas-dept (`blockingCandidates`).
 */
class WorkOrderExecutionController extends Controller
{
    public function __construct(
        private WorkTimeLogService $workTimeLogService,
        private WorkOrderHoldService $holdService,
        private WorkOrderRequestService $requestService,
        private TenantAccess $tenantAccess,
    ) {}

    public function storeWorkLog(Request $request): RedirectResponse
    {
        $user = $request->user();
        $workOrder = WorkOrder::query()
            ->where('id', $request->route('workOrder'))
            ->firstOrFail();

        $canTargetHandler = $this->canActOnTarget($user, $workOrder);
        $isAssignee = $this->isAssignee($user, $workOrder);

        abort_unless($isAssignee || $canTargetHandler || $user->isSuperAdmin(), 403);

        $validated = $request->validate([
            'shift_label' => ['nullable', Rule::in(['pagi', 'siang', 'malam', 'non_shift'])],
            'next_shift_label' => ['nullable', Rule::in(['pagi', 'siang', 'malam', 'non_shift'])],
            'needs_handover' => ['nullable', 'boolean'],
            'work_date' => ['nullable', 'date'],
            'duration_minutes' => ['nullable', 'integer', 'min:0', 'max:1440'],
            'progress_percent' => ['nullable', 'integer', 'min:0', 'max:100'],
            'summary' => ['required', 'string', 'min:3', 'max:2000'],
            'handover_notes' => ['nullable', 'string', 'max:1000'],
            'photos' => ['nullable', 'array', 'max:2'],
            'photos.*' => ['image', 'mimes:jpg,jpeg,png,webp', 'max:2048'],
        ]);

        $disk = app(DailyWorkService::class)->workOrderAttachmentDisk();
        $targetTenantId = $workOrder->target_tenant_id ?: $workOrder->tenant_id;

        $photoPaths = collect($request->file('photos', []))
            ->map(fn ($file) => Storage::disk($disk)->putFile('work-orders/'.$targetTenantId.'/work-logs', $file))
            ->all();

        $this->workTimeLogService->recordShiftLog(
            $user,
            $workOrder,
            $validated,
            $photoPaths,
            allowTargetHandler: $canTargetHandler,
        );

        $targetRoute = $request->boolean('from_my') ? 'work-orders.my' : 'work-orders.show';
        $routeParams = $request->boolean('from_my')
            ? ['tenant' => tenant()?->code]
            : ['tenant' => tenant()?->code, 'workOrder' => $workOrder];

        return redirect()
            ->route($targetRoute, $routeParams)
            ->with('success', 'Progres & histori pengerjaan WO '.$workOrder->nomor_wo.' tersimpan.');
    }

    public function workLogPhoto(Request $request, string $workOrder, string $workLog, string $index)
    {
        $workOrderId = $request->route('workOrder');
        $workLogId = $request->route('workLog');
        $photoIndex = (int) $request->route('index');

        $workOrderModel = WorkOrder::query()
            ->where('id', $workOrderId)
            ->firstOrFail();

        Gate::authorize('work-order.view', $workOrderModel);

        $logModel = WorkOrderWorkLog::withoutGlobalScope('tenant')
            ->where('id', $workLogId)
            ->where('work_order_id', $workOrderModel->getKey())
            ->firstOrFail();

        $path = $logModel->photos[$photoIndex] ?? null;
        abort_if($path === null, 404);

        $disk = app(DailyWorkService::class)->workOrderAttachmentDisk();
        abort_if(! Storage::disk($disk)->exists($path), 404);

        return $disk === 's3'
            ? redirect(Storage::disk('s3')->url($path))
            : Storage::disk($disk)->response($path);
    }

    public function placeOnHold(Request $request): RedirectResponse
    {
        $user = $request->user();
        $workOrder = WorkOrder::query()
            ->where('id', $request->route('workOrder'))
            ->firstOrFail();

        $canAct = $this->isAssignee($user, $workOrder)
            || $this->canActOnTarget($user, $workOrder)
            || $user->isSuperAdmin();

        abort_unless($canAct, 403, 'Hanya pelaksana atau penanggung jawab unit tujuan yang dapat menandai kendala.');

        $validated = $request->validate([
            'category' => ['required', Rule::in(array_column(WorkOrderHoldCategory::cases(), 'value'))],
            'reason' => ['required', 'string', 'min:5', 'max:2000'],
            'material_name' => ['required_if:category,waiting_material', 'nullable', 'string', 'max:255'],
            'material_qty' => ['nullable', 'string', 'max:64'],
            'pr_po_number' => ['nullable', 'string', 'max:100'],
            'vendor_name' => ['nullable', 'string', 'max:150'],
            'eta_date' => ['nullable', 'date'],
            'notify_purchasing' => ['nullable', 'boolean'],
            'notified_department_id' => ['nullable', 'string'],
            'blocking_work_order_id' => ['nullable', 'string'],
            'create_prerequisite_wo' => ['nullable', 'boolean'],
            'prereq_target_tenant_id' => ['nullable', 'string'],
            'prereq_target_department_id' => ['nullable', 'string'],
            'prereq_target_division_id' => ['nullable', 'string'],
            'prereq_title' => ['nullable', 'string', 'max:255'],
            'prereq_description' => ['nullable', 'string', 'max:2000'],
        ]);

        $hold = $this->holdService->placeOnHold($user, $workOrder, $validated);

        $targetRoute = $request->boolean('from_my') ? 'work-orders.my' : 'work-orders.show';
        $routeParams = $request->boolean('from_my')
            ? ['tenant' => tenant()?->code]
            : ['tenant' => tenant()?->code, 'workOrder' => $workOrder];

        $message = $hold->isApproved()
            ? 'WO '.$workOrder->nomor_wo.' ditandai Tertunda (Kendala) — jam SLA dijeda.'
            : 'Pengajuan kendala WO '.$workOrder->nomor_wo.' dikirim ke General Manager cabang untuk persetujuan (SLA tetap berjalan hingga disetujui).';

        return redirect()
            ->route($targetRoute, $routeParams)
            ->with('success', $message);
    }

    /**
     * Inbox persetujuan kendala (On-Hold) khusus General Manager / Deputy GM cabang.
     */
    public function holdApprovals(Request $request): Response
    {
        $user = $request->user();
        $activeTenant = tenant();

        abort_unless(
            $user !== null && (
                $user->isSuperAdmin()
                || $user->hasAnyRole(['general_manager', 'deputy_general_manager'])
            ),
            403,
            'Hanya General Manager atau Deputy GM yang dapat mengakses persetujuan kendala.',
        );

        $search = trim((string) $request->query('search', ''));
        $category = trim((string) $request->query('category', ''));

        $query = WorkOrderHold::withoutGlobalScope('tenant')
            ->with([
                'workOrder' => fn ($q) => $q->withoutGlobalScope('tenant')
                    ->with(['targetDepartment:id,nama_department', 'targetDivision:id,nama_division']),
                'createdBy:id,name',
                'notifiedDepartment:id,nama_department',
                'blockingWorkOrder:id,nomor_wo,title',
            ])
            ->where('approval_status', WorkOrderHold::APPROVAL_PENDING)
            ->whereNull('resolved_at');

        if ($activeTenant !== null) {
            $query->where('tenant_id', $activeTenant->getKey());
        }

        $all = $query->orderByDesc('created_at')->get()
            ->filter(fn (WorkOrderHold $hold): bool => $hold->workOrder !== null && $this->holdService->canDecideHold($user, $hold->workOrder))
            ->values();

        $summary = [
            'total' => $all->count(),
            'waitingMaterial' => $all->where('category', WorkOrderHoldCategory::WaitingMaterial)->count(),
            'waitingOtherDept' => $all->where('category', WorkOrderHoldCategory::WaitingOtherDept)->count(),
            'waitingVendor' => $all->where('category', WorkOrderHoldCategory::WaitingVendor)->count(),
        ];

        $filtered = $all
            ->when($category !== '', fn ($col) => $col->filter(fn (WorkOrderHold $h): bool => $h->category->value === $category))
            ->when($search !== '', function ($col) use ($search) {
                $needle = mb_strtolower($search);

                return $col->filter(function (WorkOrderHold $h) use ($needle): bool {
                    return str_contains(mb_strtolower((string) $h->workOrder?->nomor_wo), $needle)
                        || str_contains(mb_strtolower((string) $h->workOrder?->title), $needle)
                        || str_contains(mb_strtolower($h->reason), $needle)
                        || str_contains(mb_strtolower((string) $h->createdBy?->name), $needle);
                });
            })
            ->values()
            ->map(fn (WorkOrderHold $h): array => [
                'id' => $h->getKey(),
                'work_order_id' => $h->work_order_id,
                'nomor_wo' => $h->workOrder?->nomor_wo ?? '—',
                'work_order_title' => $h->workOrder?->title ?? '—',
                'work_order_category' => $h->workOrder?->category->value ?? 'normal',
                'target_unit_label' => $h->workOrder?->targetUnitLabel(),
                'category' => $h->category->value,
                'category_label' => $h->category->label(),
                'reason' => $h->reason,
                'material_name' => $h->material_name,
                'material_qty' => $h->material_qty,
                'pr_po_number' => $h->pr_po_number,
                'vendor_name' => $h->vendor_name,
                'eta_date' => $h->eta_date?->toDateString(),
                'notified_department_name' => $h->notifiedDepartment?->nama_department,
                'blocking_nomor_wo' => $h->blockingWorkOrder?->nomor_wo,
                'has_prerequisite_payload' => is_array($h->prerequisite_payload) && $h->prerequisite_payload !== [],
                'prerequisite_title' => $h->prerequisite_payload['prereq_title'] ?? null,
                'created_by_name' => $h->createdBy?->name,
                'created_at' => $h->created_at?->toIso8601String(),
            ]);

        return Inertia::render('work-orders/hold-approvals', [
            'holds' => $filtered,
            'summary' => $summary,
            'filters' => [
                'search' => $search,
                'category' => $category,
            ],
        ]);
    }

    public function approveHold(Request $request): RedirectResponse
    {
        $workOrder = WorkOrder::query()
            ->where('id', $request->route('workOrder'))
            ->firstOrFail();

        $hold = WorkOrderHold::withoutGlobalScope('tenant')
            ->where('id', $request->route('hold'))
            ->where('work_order_id', $workOrder->getKey())
            ->firstOrFail();

        $validated = $request->validate([
            'decision_notes' => ['nullable', 'string', 'max:1000'],
        ]);

        $this->holdService->approveHold(
            $request->user(),
            $hold,
            $validated['decision_notes'] ?? null,
        );

        return back()->with('success', 'Kendala WO '.$workOrder->nomor_wo.' disetujui — WO kini Tertunda dan jam SLA dijeda.');
    }

    public function rejectHold(Request $request): RedirectResponse
    {
        $workOrder = WorkOrder::query()
            ->where('id', $request->route('workOrder'))
            ->firstOrFail();

        $hold = WorkOrderHold::withoutGlobalScope('tenant')
            ->where('id', $request->route('hold'))
            ->where('work_order_id', $workOrder->getKey())
            ->firstOrFail();

        $validated = $request->validate([
            'reason' => ['required', 'string', 'min:5', 'max:1000'],
        ], [
            'reason.required' => 'Alasan penolakan kendala wajib diisi.',
            'reason.min' => 'Alasan penolakan minimal 5 karakter.',
        ]);

        $this->holdService->rejectHold($request->user(), $hold, $validated['reason']);

        return back()->with('success', 'Pengajuan kendala WO '.$workOrder->nomor_wo.' ditolak — pengerjaan dan SLA tetap berjalan.');
    }

    public function cancelPendingHold(Request $request): RedirectResponse
    {
        $workOrder = WorkOrder::query()
            ->where('id', $request->route('workOrder'))
            ->firstOrFail();

        $hold = WorkOrderHold::withoutGlobalScope('tenant')
            ->where('id', $request->route('hold'))
            ->where('work_order_id', $workOrder->getKey())
            ->firstOrFail();

        $this->holdService->cancelPendingHold($request->user(), $hold);

        return back()->with('success', 'Pengajuan kendala WO '.$workOrder->nomor_wo.' dibatalkan.');
    }

    public function resumeFromHold(Request $request): RedirectResponse
    {
        $user = $request->user();
        $workOrder = WorkOrder::query()
            ->where('id', $request->route('workOrder'))
            ->firstOrFail();

        $workOrder->loadMissing('activeHold');
        $notifiedDeptId = $workOrder->activeHold?->notified_department_id;
        $isNotifiedDeptHandler = $notifiedDeptId !== null
            && $this->requestService->handledUnitIds($user)['departments']->contains($notifiedDeptId);

        $canAct = $this->isAssignee($user, $workOrder)
            || $this->canActOnTarget($user, $workOrder)
            || $isNotifiedDeptHandler
            || $user->isSuperAdmin();

        abort_unless($canAct, 403, 'Anda tidak berwenang melanjutkan Work Order ini.');

        $validated = $request->validate([
            'resolution_notes' => ['nullable', 'string', 'max:1000'],
        ]);

        $hold = $this->holdService->resumeFromHold(
            $user,
            $workOrder,
            $validated['resolution_notes'] ?? null,
        );

        $shifted = (int) $hold->sla_business_days_shifted;

        $targetRoute = $request->boolean('from_my') ? 'work-orders.my' : 'work-orders.show';
        $routeParams = $request->boolean('from_my')
            ? ['tenant' => tenant()?->code]
            : ['tenant' => tenant()?->code, 'workOrder' => $workOrder];

        return redirect()
            ->route($targetRoute, $routeParams)
            ->with(
                'success',
                'WO '.$workOrder->nomor_wo.' dilanjutkan kembali'
                .($shifted > 0 ? " (deadline digeser +{$shifted} hari kerja)." : '.'),
            );
    }

    public function blockingCandidates(Request $request): JsonResponse
    {
        $workOrder = WorkOrder::query()
            ->where('id', $request->route('workOrder'))
            ->firstOrFail();

        Gate::authorize('work-order.view', $workOrder);

        $search = trim((string) $request->query('search', ''));
        $executingTenantId = $workOrder->target_tenant_id ?: $workOrder->tenant_id;

        $query = WorkOrder::withoutGlobalScope('tenant')
            ->with(['targetTenant:id,code,name', 'targetDepartment:id,nama_department', 'targetDivision:id,nama_division'])
            ->where('id', '!=', $workOrder->getKey())
            ->where('target_tenant_id', $executingTenantId)
            ->whereIn('status', [
                WorkOrderStatus::WaitingHod->value,
                WorkOrderStatus::HodApproved->value,
                WorkOrderStatus::Scheduled->value,
                WorkOrderStatus::Assigned->value,
                WorkOrderStatus::InProgress->value,
                WorkOrderStatus::OnHold->value,
                WorkOrderStatus::Revision->value,
            ]);

        if ($search !== '') {
            $query->where(function ($q) use ($search): void {
                $q->where('nomor_wo', 'like', "%{$search}%")
                    ->orWhere('title', 'like', "%{$search}%");
            });
        }

        $candidates = $query
            ->orderByDesc('created_at')
            ->limit(15)
            ->get()
            ->map(fn (WorkOrder $item): array => [
                'id' => $item->getKey(),
                'nomor_wo' => $item->nomor_wo,
                'title' => $item->title,
                'status' => $item->status->value,
                'target_unit_label' => $item->targetUnitLabel(),
            ])
            ->values();

        return response()->json(['candidates' => $candidates]);
    }

    private function isAssignee(?User $user, WorkOrder $workOrder): bool
    {
        if ($user === null || $user->employee_id === null) {
            return false;
        }

        return in_array((string) $user->employee_id, $workOrder->assigned_employees ?? [], true);
    }

    private function canActOnTarget(?User $user, WorkOrder $workOrder): bool
    {
        if ($user === null) {
            return false;
        }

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
}
