<?php

namespace App\Services;

use App\Models\Department;
use App\Models\Division;
use App\Models\Employee;
use App\Models\Tenant;
use App\Models\User;
use App\Models\WorkOrder;
use App\Models\WorkOrderEvent;
use App\Models\WorkOrderHold;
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
 * Mengelola status Tertunda (On-Hold) & kendala Work Order (1A + 2A + 4A):
 * - Membekukan jam SLA & menghentikan timer aktif sebagai histori parsial.
 * - Koordinasi Purchasing (notifikasi otomatis + visibilitas WO).
 * - Koordinasi lintas departemen via tautan WO Prasyarat / buat WO baru.
 * - Menggeser deadline_date sesuai jumlah hari kerja selama tertunda.
 */
class WorkOrderHoldService
{
    public function __construct(
        private WorkTimeLogService $workTimeLogService,
        private WorkOrderService $workOrderService,
        private DeadlineCalculator $deadlineCalculator,
        private HodNotificationResolver $hodNotificationResolver,
    ) {}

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
                abort(409, 'Kendala hanya dapat diinput saat Work Order berada pada tahap penugasan, pengerjaan, atau revisi.');
            }

            $category = WorkOrderHoldCategory::from((string) $data['category']);
            $executingTenantId = $locked->target_tenant_id ?: $locked->tenant_id;

            // Arsipkan sesi timer pelaksana yang sedang berjalan agar tidak hilang & siap lanjut lagi nanti.
            $this->workTimeLogService->finishAllActive(
                $locked,
                now(),
                recordHoldLogs: true,
                actor: $actor,
                holdReason: (string) $data['reason'],
            );

            $notifiedDepartmentId = null;
            $blockingWorkOrderId = null;

            if ($category === WorkOrderHoldCategory::WaitingMaterial && ! empty($data['notify_purchasing'])) {
                $notifiedDepartmentId = $this->resolvePurchasingDepartmentId(
                    $executingTenantId,
                    filled($data['notified_department_id'] ?? null) ? (string) $data['notified_department_id'] : null,
                );
            }

            if ($category === WorkOrderHoldCategory::WaitingOtherDept) {
                if (! empty($data['create_prerequisite_wo'])) {
                    $prereqWo = $this->createPrerequisiteWorkOrder($actor, $locked, $executingTenantId, $data);
                    $blockingWorkOrderId = $prereqWo->getKey();
                } elseif (filled($data['blocking_work_order_id'] ?? null)) {
                    $blockingWorkOrderId = $this->validateBlockingWorkOrder(
                        $locked,
                        (string) $data['blocking_work_order_id'],
                    );
                }
            }

            $hold = new WorkOrderHold([
                'work_order_id' => $locked->getKey(),
                'created_by_user_id' => $actor->getKey(),
                'category' => $category->value,
                'reason' => trim((string) $data['reason']),
                'material_name' => filled($data['material_name'] ?? null) ? trim((string) $data['material_name']) : null,
                'material_qty' => filled($data['material_qty'] ?? null) ? trim((string) $data['material_qty']) : null,
                'pr_po_number' => filled($data['pr_po_number'] ?? null) ? trim((string) $data['pr_po_number']) : null,
                'vendor_name' => filled($data['vendor_name'] ?? null) ? trim((string) $data['vendor_name']) : null,
                'notified_department_id' => $notifiedDepartmentId,
                'blocking_work_order_id' => $blockingWorkOrderId,
                'eta_date' => filled($data['eta_date'] ?? null) ? $data['eta_date'] : null,
                'started_at' => now(),
                'duration_minutes' => 0,
                'sla_business_days_shifted' => 0,
            ]);
            $hold->forceFill(['tenant_id' => $executingTenantId]);
            $hold->save();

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
                'placed_on_hold',
                $from->value,
                WorkOrderStatus::OnHold->value,
                [
                    'hold_id' => $hold->getKey(),
                    'category' => $category->value,
                    'category_label' => $category->label(),
                    'reason_preview' => str($hold->reason)->limit(120)->toString(),
                    'material_name' => $hold->material_name,
                    'pr_po_number' => $hold->pr_po_number,
                    'notified_department' => $hold->notifiedDepartment?->nama_department,
                    'blocking_nomor_wo' => $hold->blockingWorkOrder?->nomor_wo,
                    'eta_date' => $hold->eta_date?->toDateString(),
                ],
            );

            $recipients = $this->gatherHoldRecipients($locked, $notifiedDepartmentId)
                ->reject(fn (User $user): bool => $user->getKey() === $actor->getKey());

            $recipients->each(
                fn (User $recipient) => $recipient->notify(new WorkOrderPlacedOnHold($locked, $hold, $actor)),
            );

            return $hold;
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
            $durationMinutes = max(1, (int) $hold->started_at->diffInMinutes($now));
            $businessDaysShifted = $this->deadlineCalculator->countBusinessDaysBetween($hold->started_at, $now);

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
     * @param  array<string, mixed>  $data
     */
    private function createPrerequisiteWorkOrder(
        User $actor,
        WorkOrder $parentWorkOrder,
        string $executingTenantId,
        array $data,
    ): WorkOrder {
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

        return $this->workOrderService->createPrerequisiteForHold(
            $actor,
            $parentWorkOrder,
            $targetTenant,
            $targetDepartment,
            $targetDivision,
            [
                'title' => (string) $data['prereq_title'],
                'description' => (string) ($data['prereq_description'] ?? $data['reason']),
            ],
        );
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
