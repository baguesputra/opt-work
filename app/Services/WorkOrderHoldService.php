<?php

namespace App\Services;

use App\Models\AuditEvent;
use App\Models\Department;
use App\Models\Division;
use App\Models\Employee;
use App\Models\Tenant;
use App\Models\User;
use App\Models\WorkOrder;
use App\Models\WorkOrderEvent;
use App\Models\WorkOrderHold;
use App\Notifications\WorkOrderHoldRejected;
use App\Notifications\WorkOrderHoldRequested;
use App\Notifications\WorkOrderPlacedOnHold;
use App\Notifications\WorkOrderPrerequisiteCompleted;
use App\Notifications\WorkOrderResumedFromHold;
use App\WorkOrderHoldCategory;
use App\WorkOrderJobStatus;
use App\WorkOrderStatus;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Mengelola pengajuan, persetujuan General Manager / DGM (1A), aktivasi,
 * dan penyelesaian status Tertunda (On-Hold) pada Work Order:
 * - Pengajuan oleh staf/HOD/admin disimpan sebagai `pending_gm`: WO tetap
 *   berjalan dan jam SLA TETAP AKTIF sampai GM cabang menyetujui.
 * - Pengajuan oleh GM/DGM cabang atau Super Admin otomatis disetujui.
 * - Pembuatan WO prasyarat ditunda sampai kendala disetujui agar tidak
 *   meninggalkan WO yatim bila ditolak GM.
 * - Saat disetujui: timer aktif diarsipkan sebagai histori parsial, SLA
 *   dibekukan, dan Purchasing/tim diberi notifikasi.
 */
class WorkOrderHoldService
{
    public function __construct(
        private WorkTimeLogService $workTimeLogService,
        private WorkOrderService $workOrderService,
        private DeadlineCalculator $deadlineCalculator,
        private HodNotificationResolver $hodNotificationResolver,
        private TenantAccess $tenantAccess,
    ) {}

    public function canDecideHold(User $user, WorkOrder $workOrder): bool
    {
        if ($user->isSuperAdmin()) {
            return true;
        }

        $executingTenantId = $workOrder->target_tenant_id ?: $workOrder->tenant_id;

        if (! $this->tenantAccess->canOperate($user, $executingTenantId)) {
            return false;
        }

        return $user->hasAnyRole(['general_manager', 'deputy_general_manager']);
    }

    /**
     * @param  array<string, mixed>  $data
     */
    public function placeOnHold(User $actor, WorkOrder $workOrder, array $data): WorkOrderHold
    {
        return DB::transaction(function () use ($actor, $workOrder, $data): WorkOrderHold {
            /** @var WorkOrder $locked */
            $locked = WorkOrder::withoutGlobalScope('tenant')
                ->whereKey($workOrder->getKey())
                ->lockForUpdate()
                ->firstOrFail();

            $from = $locked->status;

            if (! in_array($from, [
                WorkOrderStatus::Assigned,
                WorkOrderStatus::InProgress,
                WorkOrderStatus::Revision,
            ], true)) {
                abort(409, 'Kendala hanya dapat diajukan saat Work Order berada pada tahap penugasan, pengerjaan, atau revisi.');
            }

            if ($locked->pendingHold()->exists()) {
                abort(409, 'Sudah ada pengajuan kendala yang menunggu persetujuan General Manager.');
            }

            $category = WorkOrderHoldCategory::from((string) $data['category']);
            $executingTenantId = $locked->target_tenant_id ?: $locked->tenant_id;

            $notifiedDepartmentId = null;
            $blockingWorkOrderId = null;
            $prerequisitePayload = null;

            if ($category === WorkOrderHoldCategory::WaitingMaterial && ! empty($data['notify_purchasing'])) {
                $notifiedDepartmentId = $this->resolvePurchasingDepartmentId(
                    $executingTenantId,
                    filled($data['notified_department_id'] ?? null) ? (string) $data['notified_department_id'] : null,
                );
            }

            if ($category === WorkOrderHoldCategory::WaitingOtherDept) {
                if (! empty($data['create_prerequisite_wo'])) {
                    $prerequisitePayload = $this->validatePrerequisitePayload($executingTenantId, $data);
                } elseif (filled($data['blocking_work_order_id'] ?? null)) {
                    $blockingWorkOrderId = $this->validateBlockingWorkOrder(
                        $locked,
                        (string) $data['blocking_work_order_id'],
                    );
                }
            }

            $autoApprove = $this->canDecideHold($actor, $locked);

            $hold = new WorkOrderHold([
                'work_order_id' => $locked->getKey(),
                'created_by_user_id' => $actor->getKey(),
                'category' => $category->value,
                'approval_status' => $autoApprove ? WorkOrderHold::APPROVAL_APPROVED : WorkOrderHold::APPROVAL_PENDING,
                'approved_by_user_id' => $autoApprove ? $actor->getKey() : null,
                'decided_at' => $autoApprove ? now() : null,
                'decision_notes' => $autoApprove ? 'Disetujui otomatis oleh General Manager / Pimpinan.' : null,
                'reason' => trim((string) $data['reason']),
                'material_name' => filled($data['material_name'] ?? null) ? trim((string) $data['material_name']) : null,
                'material_qty' => filled($data['material_qty'] ?? null) ? trim((string) $data['material_qty']) : null,
                'pr_po_number' => filled($data['pr_po_number'] ?? null) ? trim((string) $data['pr_po_number']) : null,
                'vendor_name' => filled($data['vendor_name'] ?? null) ? trim((string) $data['vendor_name']) : null,
                'notified_department_id' => $notifiedDepartmentId,
                'blocking_work_order_id' => $blockingWorkOrderId,
                'prerequisite_payload' => $prerequisitePayload,
                'eta_date' => filled($data['eta_date'] ?? null) ? $data['eta_date'] : null,
                'started_at' => $autoApprove ? now() : null,
                'duration_minutes' => 0,
                'sla_business_days_shifted' => 0,
            ]);
            $hold->forceFill(['tenant_id' => $executingTenantId]);
            $hold->save();

            if ($autoApprove) {
                return $this->activateHold($actor, $locked, $hold, $from, $data['reason'] ?? null);
            }

            WorkOrderEvent::record(
                $locked,
                $actor,
                'hold_requested',
                $from->value,
                $from->value,
                [
                    'hold_id' => $hold->getKey(),
                    'category' => $category->value,
                    'category_label' => $category->label(),
                    'reason_preview' => str($hold->reason)->limit(120)->toString(),
                    'material_name' => $hold->material_name,
                    'eta_date' => $hold->eta_date?->toDateString(),
                ],
            );

            $gmRecipients = $this->resolveBranchGmRecipients($executingTenantId)
                ->reject(fn (User $user): bool => $user->getKey() === $actor->getKey());

            $gmRecipients->each(
                fn (User $recipient) => $recipient->notify(new WorkOrderHoldRequested($locked, $hold, $actor)),
            );

            return $hold;
        });
    }

    public function approveHold(User $approver, WorkOrderHold $hold, ?string $decisionNotes = null): WorkOrderHold
    {
        return DB::transaction(function () use ($approver, $hold, $decisionNotes): WorkOrderHold {
            /** @var WorkOrder $locked */
            $locked = WorkOrder::withoutGlobalScope('tenant')
                ->whereKey($hold->work_order_id)
                ->lockForUpdate()
                ->firstOrFail();

            if (! $this->canDecideHold($approver, $locked)) {
                abort(403, 'Hanya General Manager atau Deputy GM cabang yang berhak menyetujui kendala ini.');
            }

            /** @var WorkOrderHold $lockedHold */
            $lockedHold = WorkOrderHold::withoutGlobalScope('tenant')
                ->whereKey($hold->getKey())
                ->lockForUpdate()
                ->firstOrFail();

            if (! $lockedHold->isPendingApproval()) {
                abort(409, 'Pengajuan kendala ini sudah diputuskan atau dibatalkan.');
            }

            $from = $locked->status;
            if (! in_array($from, [
                WorkOrderStatus::Assigned,
                WorkOrderStatus::InProgress,
                WorkOrderStatus::Revision,
            ], true)) {
                abort(409, 'Work Order sudah tidak berada pada tahap pengerjaan aktif.');
            }

            $lockedHold->forceFill([
                'approval_status' => WorkOrderHold::APPROVAL_APPROVED,
                'approved_by_user_id' => $approver->getKey(),
                'decided_at' => now(),
                'decision_notes' => filled($decisionNotes) ? trim((string) $decisionNotes) : null,
                'started_at' => now(),
            ])->save();

            $activated = $this->activateHold(
                $approver,
                $locked,
                $lockedHold,
                $from,
                $lockedHold->reason,
                isGmDecision: true,
            );

            AuditEvent::record(
                $locked,
                $approver,
                'work_order.hold.approve',
                ['approval_status' => WorkOrderHold::APPROVAL_PENDING],
                [
                    'approval_status' => WorkOrderHold::APPROVAL_APPROVED,
                    'hold_id' => $activated->getKey(),
                    'nomor_wo' => $locked->nomor_wo,
                    'category' => $activated->category->value,
                ],
            );

            return $activated;
        });
    }

    public function rejectHold(User $approver, WorkOrderHold $hold, string $reason): WorkOrderHold
    {
        return DB::transaction(function () use ($approver, $hold, $reason): WorkOrderHold {
            /** @var WorkOrder $locked */
            $locked = WorkOrder::withoutGlobalScope('tenant')
                ->whereKey($hold->work_order_id)
                ->lockForUpdate()
                ->firstOrFail();

            if (! $this->canDecideHold($approver, $locked)) {
                abort(403, 'Hanya General Manager atau Deputy GM cabang yang berhak menolak kendala ini.');
            }

            /** @var WorkOrderHold $lockedHold */
            $lockedHold = WorkOrderHold::withoutGlobalScope('tenant')
                ->whereKey($hold->getKey())
                ->lockForUpdate()
                ->firstOrFail();

            if (! $lockedHold->isPendingApproval()) {
                abort(409, 'Pengajuan kendala ini sudah diputuskan atau dibatalkan.');
            }

            $cleanReason = trim($reason);

            $lockedHold->forceFill([
                'approval_status' => WorkOrderHold::APPROVAL_REJECTED,
                'approved_by_user_id' => $approver->getKey(),
                'decided_at' => now(),
                'resolved_at' => now(),
                'resolved_by_user_id' => $approver->getKey(),
                'decision_notes' => $cleanReason,
            ])->save();

            WorkOrderEvent::record(
                $locked,
                $approver,
                'hold_rejected',
                $locked->status->value,
                $locked->status->value,
                [
                    'hold_id' => $lockedHold->getKey(),
                    'reason' => $cleanReason,
                ],
            );

            AuditEvent::record(
                $locked,
                $approver,
                'work_order.hold.reject',
                ['approval_status' => WorkOrderHold::APPROVAL_PENDING],
                [
                    'approval_status' => WorkOrderHold::APPROVAL_REJECTED,
                    'hold_id' => $lockedHold->getKey(),
                    'nomor_wo' => $locked->nomor_wo,
                    'reason' => $cleanReason,
                ],
            );

            $lockedHold->loadMissing('createdBy');
            $recipients = $this->gatherExecutionTeamAndHandlers($locked);
            if ($lockedHold->createdBy !== null) {
                $recipients->push($lockedHold->createdBy);
            }

            $recipients
                ->filter()
                ->unique('id')
                ->reject(fn (User $u): bool => $u->getKey() === $approver->getKey())
                ->each(fn (User $u) => $u->notify(new WorkOrderHoldRejected($locked, $lockedHold, $approver, $cleanReason)));

            return $lockedHold;
        });
    }

    public function cancelPendingHold(User $actor, WorkOrderHold $hold): WorkOrderHold
    {
        return DB::transaction(function () use ($actor, $hold): WorkOrderHold {
            /** @var WorkOrder $locked */
            $locked = WorkOrder::withoutGlobalScope('tenant')
                ->whereKey($hold->work_order_id)
                ->lockForUpdate()
                ->firstOrFail();

            /** @var WorkOrderHold $lockedHold */
            $lockedHold = WorkOrderHold::withoutGlobalScope('tenant')
                ->whereKey($hold->getKey())
                ->lockForUpdate()
                ->firstOrFail();

            if (! $lockedHold->isPendingApproval()) {
                abort(409, 'Hanya pengajuan kendala yang masih menunggu persetujuan yang dapat dibatalkan.');
            }

            $isOwner = $lockedHold->created_by_user_id === $actor->getKey();
            $isHandler = app(WorkOrderRequestService::class)->isTargetHandler($actor, $locked);

            if (! $isOwner && ! $isHandler && ! $this->canDecideHold($actor, $locked)) {
                abort(403, 'Anda tidak berwenang membatalkan pengajuan kendala ini.');
            }

            $lockedHold->forceFill([
                'approval_status' => WorkOrderHold::APPROVAL_REJECTED,
                'resolved_at' => now(),
                'resolved_by_user_id' => $actor->getKey(),
                'decided_at' => now(),
                'decision_notes' => 'Dibatalkan oleh '.$actor->name.' sebelum diputuskan General Manager.',
            ])->save();

            WorkOrderEvent::record(
                $locked,
                $actor,
                'hold_cancelled',
                $locked->status->value,
                $locked->status->value,
                ['hold_id' => $lockedHold->getKey()],
            );

            return $lockedHold;
        });
    }

    public function resumeFromHold(User $actor, WorkOrder $workOrder, ?string $resolutionNotes = null): WorkOrderHold
    {
        return DB::transaction(function () use ($actor, $workOrder, $resolutionNotes): WorkOrderHold {
            /** @var WorkOrder $locked */
            $locked = WorkOrder::withoutGlobalScope('tenant')
                ->whereKey($workOrder->getKey())
                ->lockForUpdate()
                ->firstOrFail();

            if ($locked->status !== WorkOrderStatus::OnHold) {
                abort(409, 'Work Order ini sedang tidak berada dalam status Tertunda.');
            }

            /** @var WorkOrderHold|null $hold */
            $hold = $locked->activeHold()->first();

            if ($hold === null) {
                abort(409, 'Data kendala aktif tidak ditemukan pada Work Order ini.');
            }

            $now = now();
            $startedAt = $hold->started_at ?? $hold->decided_at ?? $hold->created_at ?? $now;
            $durationMinutes = max(1, (int) $startedAt->diffInMinutes($now));
            $businessDaysShifted = $this->deadlineCalculator->countBusinessDaysBetween($startedAt, $now);

            $hold->forceFill([
                'resolved_at' => $now,
                'resolved_by_user_id' => $actor->getKey(),
                'duration_minutes' => $durationMinutes,
                'sla_business_days_shifted' => $businessDaysShifted,
                'resolution_notes' => filled($resolutionNotes) ? trim((string) $resolutionNotes) : null,
            ])->save();

            $restored = WorkOrderStatus::tryFrom((string) $locked->on_hold_previous_status);
            if (! in_array($restored, [
                WorkOrderStatus::Assigned,
                WorkOrderStatus::InProgress,
                WorkOrderStatus::Revision,
            ], true)) {
                $restored = WorkOrderStatus::InProgress;
            }

            $newDeadline = $locked->deadline_date;
            if ($newDeadline !== null && $businessDaysShifted > 0) {
                $newDeadline = $this->deadlineCalculator->addBusinessDays($newDeadline, $businessDaysShifted);
            }

            $restoredJobStatus = match ($restored) {
                WorkOrderStatus::Assigned => WorkOrderJobStatus::Assigned->value,
                WorkOrderStatus::Revision => WorkOrderJobStatus::Revision->value,
                default => WorkOrderJobStatus::InProgress->value,
            };

            $locked->forceFill([
                'status' => $restored->value,
                'status_pekerjaan' => $restoredJobStatus,
                'total_hold_minutes' => (int) $locked->total_hold_minutes + $durationMinutes,
                'on_hold_at' => null,
                'on_hold_previous_status' => null,
                'deadline_date' => $newDeadline,
            ])->save();

            WorkOrderEvent::record(
                $locked,
                $actor,
                'resumed_from_hold',
                WorkOrderStatus::OnHold->value,
                $restored->value,
                [
                    'hold_id' => $hold->getKey(),
                    'duration_minutes' => $durationMinutes,
                    'sla_business_days_shifted' => $businessDaysShifted,
                    'new_deadline_date' => $newDeadline?->toDateString(),
                    'resolution_notes' => $hold->resolution_notes,
                ],
            );

            $recipients = $this->gatherHoldRecipients($locked, null)
                ->reject(fn (User $user): bool => $user->getKey() === $actor->getKey());

            $recipients->each(
                fn (User $recipient) => $recipient->notify(new WorkOrderResumedFromHold($locked, $hold, $actor)),
            );

            return $hold;
        });
    }

    /**
     * 2A: Saat WO Prasyarat selesai diverifikasi & ditutup, beri notifikasi
     * otomatis kepada pelaksana & penanggung jawab WO yang menungguinya.
     */
    public function notifyDependentWorkOrdersOnClose(WorkOrder $closedWorkOrder, User $actor): void
    {
        $waitingHolds = WorkOrderHold::withoutGlobalScope('tenant')
            ->where('blocking_work_order_id', $closedWorkOrder->getKey())
            ->where('approval_status', WorkOrderHold::APPROVAL_APPROVED)
            ->whereNull('resolved_at')
            ->with(['workOrder.requester'])
            ->get();

        foreach ($waitingHolds as $hold) {
            $blockedWo = $hold->workOrder;

            if ($blockedWo === null || $blockedWo->status !== WorkOrderStatus::OnHold) {
                continue;
            }

            $recipients = $this->gatherExecutionTeamAndHandlers($blockedWo)
                ->reject(fn (User $user): bool => $user->getKey() === $actor->getKey());

            $recipients->each(
                fn (User $recipient) => $recipient->notify(
                    new WorkOrderPrerequisiteCompleted($blockedWo, $closedWorkOrder, $actor),
                ),
            );
        }
    }

    private function activateHold(
        User $actor,
        WorkOrder $locked,
        WorkOrderHold $hold,
        WorkOrderStatus $from,
        ?string $holdReason = null,
        bool $isGmDecision = false,
    ): WorkOrderHold {
        $executingTenantId = $locked->target_tenant_id ?: $locked->tenant_id;

        // Arsipkan sesi timer pelaksana yang sedang berjalan agar tidak hilang.
        $this->workTimeLogService->finishAllActive(
            $locked,
            now(),
            recordHoldLogs: true,
            actor: $actor,
            holdReason: (string) ($holdReason ?? $hold->reason),
        );

        // Bila ada WO prasyarat yang tertunda menunggu approval GM, buat sekarang.
        if ($hold->blocking_work_order_id === null && is_array($hold->prerequisite_payload) && $hold->prerequisite_payload !== []) {
            $prereqWo = $this->createPrerequisiteWorkOrderFromPayload(
                $hold->createdBy ?? $actor,
                $locked,
                $executingTenantId,
                $hold->prerequisite_payload,
            );
            $hold->forceFill(['blocking_work_order_id' => $prereqWo->getKey()])->save();
        }

        $locked->forceFill([
            'on_hold_previous_status' => $from->value,
            'on_hold_at' => now(),
            'status' => WorkOrderStatus::OnHold->value,
            'status_pekerjaan' => WorkOrderJobStatus::OnHold->value,
            'awaiting_shift_handover' => false,
        ])->save();

        $hold->load(['blockingWorkOrder:id,nomor_wo,title', 'notifiedDepartment:id,nama_department']);

        WorkOrderEvent::record(
            $locked,
            $actor,
            $isGmDecision ? 'hold_approved' : 'placed_on_hold',
            $from->value,
            WorkOrderStatus::OnHold->value,
            [
                'hold_id' => $hold->getKey(),
                'category' => $hold->category->value,
                'category_label' => $hold->category->label(),
                'reason_preview' => str($hold->reason)->limit(120)->toString(),
                'material_name' => $hold->material_name,
                'pr_po_number' => $hold->pr_po_number,
                'notified_department' => $hold->notifiedDepartment?->nama_department,
                'blocking_nomor_wo' => $hold->blockingWorkOrder?->nomor_wo,
                'eta_date' => $hold->eta_date?->toDateString(),
                'decision_notes' => $hold->decision_notes,
            ],
        );

        $recipients = $this->gatherHoldRecipients($locked, $hold->notified_department_id)
            ->reject(fn (User $user): bool => $user->getKey() === $actor->getKey());

        $recipients->each(
            fn (User $recipient) => $recipient->notify(new WorkOrderPlacedOnHold($locked, $hold, $actor)),
        );

        return $hold;
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private function validatePrerequisitePayload(string $executingTenantId, array $data): array
    {
        $targetTenant = filled($data['prereq_target_tenant_id'] ?? null)
            ? Tenant::query()->find((string) $data['prereq_target_tenant_id'])
            : Tenant::query()->find($executingTenantId);

        if ($targetTenant === null) {
            throw ValidationException::withMessages([
                'prereq_target_tenant_id' => 'Unit bisnis tujuan WO prasyarat wajib dipilih.',
            ]);
        }

        $targetDepartment = filled($data['prereq_target_department_id'] ?? null)
            ? Department::withoutGlobalScope('tenant')
                ->where('tenant_id', $targetTenant->getKey())
                ->where('is_active', true)
                ->find((string) $data['prereq_target_department_id'])
            : null;

        $targetDivision = filled($data['prereq_target_division_id'] ?? null)
            ? Division::withoutGlobalScope('tenant')
                ->where('tenant_id', $targetTenant->getKey())
                ->where('is_active', true)
                ->find((string) $data['prereq_target_division_id'])
            : null;

        if ($targetDivision !== null && $targetDepartment === null && $targetDivision->department_id !== null) {
            $targetDepartment = Department::withoutGlobalScope('tenant')->find($targetDivision->department_id);
        }

        if ($targetDepartment === null && $targetDivision === null) {
            throw ValidationException::withMessages([
                'prereq_target_department_id' => 'Departemen atau divisi tujuan WO prasyarat wajib dipilih.',
            ]);
        }

        if (! filled($data['prereq_title'] ?? null)) {
            throw ValidationException::withMessages([
                'prereq_title' => 'Judul WO prasyarat wajib diisi.',
            ]);
        }

        return [
            'prereq_target_tenant_id' => $targetTenant->getKey(),
            'prereq_target_department_id' => $targetDepartment?->getKey(),
            'prereq_target_division_id' => $targetDivision?->getKey(),
            'prereq_title' => trim((string) $data['prereq_title']),
            'prereq_description' => trim((string) ($data['prereq_description'] ?? $data['reason'])),
        ];
    }

    /**
     * @param  array<string, mixed>  $payload
     */
    private function createPrerequisiteWorkOrderFromPayload(
        User $actor,
        WorkOrder $parentWorkOrder,
        string $executingTenantId,
        array $payload,
    ): WorkOrder {
        $targetTenant = Tenant::query()->find((string) ($payload['prereq_target_tenant_id'] ?? $executingTenantId))
            ?? Tenant::query()->findOrFail($executingTenantId);

        $targetDepartment = filled($payload['prereq_target_department_id'] ?? null)
            ? Department::withoutGlobalScope('tenant')->find((string) $payload['prereq_target_department_id'])
            : null;

        $targetDivision = filled($payload['prereq_target_division_id'] ?? null)
            ? Division::withoutGlobalScope('tenant')->find((string) $payload['prereq_target_division_id'])
            : null;

        return $this->workOrderService->createPrerequisiteForHold(
            $actor,
            $parentWorkOrder,
            $targetTenant,
            $targetDepartment,
            $targetDivision,
            [
                'title' => (string) $payload['prereq_title'],
                'description' => (string) $payload['prereq_description'],
            ],
        );
    }

    private function resolvePurchasingDepartmentId(string $executingTenantId, ?string $explicitDepartmentId): ?string
    {
        if ($explicitDepartmentId !== null) {
            $dept = Department::withoutGlobalScope('tenant')
                ->where('tenant_id', $executingTenantId)
                ->where('is_active', true)
                ->find($explicitDepartmentId);

            if ($dept !== null) {
                return $dept->getKey();
            }
        }

        $auto = Department::withoutGlobalScope('tenant')
            ->where('tenant_id', $executingTenantId)
            ->where('is_active', true)
            ->where(function ($query): void {
                $query->whereRaw('LOWER(nama_department) LIKE ?', ['%purchasing%'])
                    ->orWhereRaw('LOWER(nama_department) LIKE ?', ['%procurement%'])
                    ->orWhereRaw('LOWER(nama_department) LIKE ?', ['%pengadaan%'])
                    ->orWhereRaw('LOWER(kode_department) LIKE ?', ['%purchasing%']);
            })
            ->first();

        return $auto?->getKey();
    }

    private function validateBlockingWorkOrder(WorkOrder $self, string $candidateId): string
    {
        if ($candidateId === $self->getKey()) {
            throw ValidationException::withMessages([
                'blocking_work_order_id' => 'Tidak dapat menautkan Work Order ke dirinya sendiri.',
            ]);
        }

        $candidate = WorkOrder::withoutGlobalScope('tenant')->find($candidateId);

        if ($candidate === null) {
            throw ValidationException::withMessages([
                'blocking_work_order_id' => 'WO prasyarat tidak ditemukan.',
            ]);
        }

        if (in_array($candidate->status, [
            WorkOrderStatus::Closed,
            WorkOrderStatus::Merged,
            WorkOrderStatus::Cancelled,
        ], true)) {
            throw ValidationException::withMessages([
                'blocking_work_order_id' => 'WO prasyarat yang dipilih sudah selesai / ditutup.',
            ]);
        }

        return $candidate->getKey();
    }

    /**
     * @return Collection<int, User>
     */
    private function resolveBranchGmRecipients(string $executingTenantId): Collection
    {
        $gms = User::withoutGlobalScope('tenant')
            ->where('tenant_id', $executingTenantId)
            ->whereHas('roles', fn ($q) => $q->whereIn('name', ['general_manager', 'deputy_general_manager']))
            ->get();

        if ($gms->isNotEmpty()) {
            return $gms->unique('id')->values();
        }

        $admins = User::withoutGlobalScope('tenant')
            ->where('tenant_id', $executingTenantId)
            ->whereHas('roles', fn ($q) => $q->where('name', 'admin_tenant'))
            ->get();

        if ($admins->isNotEmpty()) {
            return $admins->unique('id')->values();
        }

        return User::withoutGlobalScope('tenant')
            ->where('is_super_admin', true)
            ->get()
            ->unique('id')
            ->values();
    }

    /**
     * @return Collection<int, User>
     */
    private function gatherHoldRecipients(WorkOrder $workOrder, ?string $notifiedDepartmentId): Collection
    {
        $recipients = $this->gatherExecutionTeamAndHandlers($workOrder);

        $workOrder->loadMissing(['requester', 'mergedRequests.requester']);
        if ($workOrder->requester !== null) {
            $recipients->push($workOrder->requester);
        }
        foreach ($workOrder->mergedRequests as $merged) {
            if ($merged->requester !== null) {
                $recipients->push($merged->requester);
            }
        }

        if ($notifiedDepartmentId !== null) {
            $dept = Department::withoutGlobalScope('tenant')->find($notifiedDepartmentId);
            if ($dept !== null) {
                $recipients = $recipients->merge($this->hodNotificationResolver->resolve($dept));
            }
        }

        return $recipients->filter()->unique('id')->values();
    }

    /**
     * @return Collection<int, User>
     */
    private function gatherExecutionTeamAndHandlers(WorkOrder $workOrder): Collection
    {
        $executingTenantId = $workOrder->target_tenant_id ?: $workOrder->tenant_id;

        $assigneeUsers = Employee::withoutGlobalScope('tenant')
            ->where('tenant_id', $executingTenantId)
            ->whereIn('id', $workOrder->assigned_employees ?? [])
            ->with('user')
            ->get()
            ->toBase()
            ->map(fn (Employee $emp): ?User => $emp->user)
            ->filter();

        $recipients = $this->hodNotificationResolver
            ->resolveForWorkOrder($workOrder)
            ->toBase()
            ->merge($assigneeUsers);

        if ($workOrder->pic_leader_employee_id !== null) {
            $picLeaderUser = $workOrder->picLeader()->with('user')->first()?->user;
            if ($picLeaderUser !== null) {
                $recipients->push($picLeaderUser);
            }
        }

        return $recipients
            ->filter()
            ->unique('id')
            ->values();
    }
}
