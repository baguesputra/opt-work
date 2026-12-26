<?php

namespace App\Services;

use App\Models\Department;
use App\Models\Division;
use App\Models\Employee;
use App\Models\Position;
use App\Models\Tenant;
use App\Models\User;
use App\Models\WorkData;
use App\Models\WorkDataPekerja;
use App\Models\WorkOrder;
use App\Models\WorkOrderEvent;
use App\Models\WorkOrderWorkLog;
use App\Models\WorkTimeLog;
use App\Notifications\WorkOrderAssigned;
use App\Notifications\WorkOrderCreated;
use App\Notifications\WorkOrderLeaderAssigned;
use App\Notifications\WorkOrderRejected;
use App\Notifications\WorkOrderReviewed;
use App\Notifications\WorkOrderSubmitted;
use App\Notifications\WorkOrderVerified;
use App\WorkOrderJobStatus;
use App\WorkOrderStatus;
use App\WorkOrderTicketStatus;
use Illuminate\Database\QueryException;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;

class WorkOrderService
{
    public function __construct(
        private HodNotificationResolver $hodNotificationResolver,
        private WorkPlanningService $workPlanningService,
        private WorkOrderRequestService $requestService,
        private WorkTimeLogService $workTimeLogService,
    ) {}

    /**
     * @param  array<string, mixed>  $data
     * @param  array<int, string>  $attachments
     */
    public function create(
        User $requester,
        ?Department $targetDepartment,
        array $data,
        array $attachments = [],
        ?Tenant $targetTenant = null,
        ?Division $targetDivision = null,
    ): WorkOrder {
        return DB::transaction(function () use ($requester, $targetDepartment, $data, $attachments, $targetTenant, $targetDivision): WorkOrder {
            if ($targetDivision !== null && $targetDepartment === null && $targetDivision->department_id !== null) {
                $targetDepartment = Department::withoutGlobalScope('tenant')->find($targetDivision->department_id);
            }

            if ($targetDepartment === null && $targetDivision === null) {
                throw ValidationException::withMessages([
                    'target_department_id' => 'Departemen atau divisi tujuan wajib dipilih.',
                ]);
            }

            $originTenant = Tenant::current()
                ?? $requester->resolvedHomeTenant()
                ?? $targetTenant
                ?? $targetDepartment?->tenant
                ?? $targetDivision?->tenant;

            $resolvedTargetTenantId = $targetTenant?->getKey()
                ?? $targetDepartment?->tenant_id
                ?? $targetDivision?->tenant_id
                ?? $originTenant?->getKey();

            // A3: seluruh staf wajib melalui approval Atasan Divisi / HOD asal.
            // Pemimpin/Supervisor/Admin otomatis bypass langsung ke unit tujuan.
            $needsApproval = $this->requestService->needsApproval($requester, $targetDepartment);

            $attempt = 0;

            $incident = $this->normalizeIncidentFields($data);

            while (true) {
                try {
                    $workOrder = WorkOrder::create([
                        'target_tenant_id' => $resolvedTargetTenantId,
                        'nomor_wo' => $this->generateNomorWo($originTenant),
                        'requester_user_id' => $requester->getKey(),
                        'target_department_id' => $targetDepartment?->getKey(),
                        'target_division_id' => $targetDivision?->getKey(),
                        'work_type_id' => $data['work_type_id'] ?? null,
                        'category' => $data['category'],
                        'incident_type' => $incident['incident_type'],
                        'loss_impact_type' => $incident['loss_impact_type'],
                        'estimated_loss_amount' => $incident['estimated_loss_amount'],
                        'loss_impact_notes' => $incident['loss_impact_notes'],
                        'title' => $data['title'],
                        'description' => $data['description'],
                        'location' => $data['location'] ?? null,
                        'location_id' => $data['location_id'] ?? null,
                        'location_detail' => $data['location_detail'] ?? null,
                        'priority' => $data['priority'] ?? null,
                        'personnel_count' => $data['personnel_count'] ?? null,
                        'damage_type' => $data['damage_type'] ?? null,
                        'attachments' => $attachments === [] ? null : $attachments,
                        'status' => $needsApproval
                            ? WorkOrderStatus::PendingDeptApproval->value
                            : WorkOrderStatus::WaitingHod->value,
                        'status_tiket' => $needsApproval
                            ? WorkOrderTicketStatus::PendingDeptApproval->value
                            : WorkOrderTicketStatus::WaitingHod->value,
                        'status_pekerjaan' => null,
                        // R8: unit tujuan buta terhadap WO sebelum atasan asal approve.
                        'released_at' => $needsApproval ? null : now(),
                        'requested_schedule_date' => $data['requested_schedule_date'] ?? null,
                    ]);

                    break;
                } catch (QueryException $exception) {
                    $attempt++;

                    if ($attempt >= 5 || ! $this->isDuplicateKey($exception)) {
                        throw $exception;
                    }
                }
            }

            if ($needsApproval) {
                $this->requestService->notifyApprovers($workOrder);
            } else {
                $this->hodNotificationResolver
                    ->resolveForWorkOrder($workOrder)
                    ->each(fn (User $recipient) => $recipient->notify(new WorkOrderCreated($workOrder)));
            }

            return $workOrder;
        });
    }

    /**
     * 2A (Multi-Unit Auto-Split): buat WO turunan yang tertaut ke WO induk
     * untuk departemen/divisi tambahan saat atasan menyetujui permintaan.
     */
    public function createSplitChild(
        WorkOrder $parent,
        User $approver,
        Tenant $targetTenant,
        ?Department $targetDepartment,
        ?Division $targetDivision,
        ?string $unitNotes = null,
    ): WorkOrder {
        return DB::transaction(function () use ($parent, $approver, $targetTenant, $targetDepartment, $targetDivision, $unitNotes): WorkOrder {
            if ($targetDivision !== null && $targetDepartment === null && $targetDivision->department_id !== null) {
                $targetDepartment = Department::withoutGlobalScope('tenant')->find($targetDivision->department_id);
            }

            if ($targetDepartment === null && $targetDivision === null) {
                throw ValidationException::withMessages([
                    'additional_targets' => 'Setiap unit tambahan wajib memilih departemen atau divisi.',
                ]);
            }

            $originTenant = Tenant::query()->find($parent->tenant_id) ?? $targetTenant;
            $description = trim((string) $parent->description);
            if (filled($unitNotes)) {
                $description .= "\n\n[Catatan Atasan untuk unit ini]: ".trim($unitNotes);
            }

            $attempt = 0;

            while (true) {
                try {
                    $child = WorkOrder::create([
                        'tenant_id' => $parent->tenant_id,
                        'target_tenant_id' => $targetTenant->getKey(),
                        'parent_work_order_id' => $parent->getKey(),
                        'nomor_wo' => $this->generateNomorWo($originTenant),
                        'requester_user_id' => $parent->requester_user_id,
                        'target_department_id' => $targetDepartment?->getKey(),
                        'target_division_id' => $targetDivision?->getKey(),
                        'work_type_id' => $parent->work_type_id,
                        'category' => $parent->category->value,
                        'incident_type' => $parent->incident_type?->value ?? 'operational',
                        'loss_impact_type' => $parent->loss_impact_type,
                        'estimated_loss_amount' => $parent->estimated_loss_amount,
                        'loss_impact_notes' => $parent->loss_impact_notes,
                        'title' => $parent->title,
                        'description' => $description,
                        'location' => $parent->location,
                        'location_id' => $parent->location_id,
                        'location_detail' => $parent->location_detail,
                        'priority' => $parent->priority,
                        'personnel_count' => $parent->personnel_count,
                        'damage_type' => $parent->damage_type,
                        'attachments' => $parent->attachments,
                        'status' => WorkOrderStatus::WaitingHod->value,
                        'status_tiket' => WorkOrderTicketStatus::WaitingHod->value,
                        'status_pekerjaan' => null,
                        'released_at' => now(),
                        'requested_schedule_date' => $parent->requested_schedule_date,
                    ]);

                    break;
                } catch (QueryException $exception) {
                    $attempt++;

                    if ($attempt >= 5 || ! $this->isDuplicateKey($exception)) {
                        throw $exception;
                    }
                }
            }

            $child->loadMissing(['targetDepartment', 'targetDivision', 'targetTenant']);

            WorkOrderEvent::record(
                $child,
                $approver,
                'split_created',
                WorkOrderStatus::PendingDeptApproval->value,
                WorkOrderStatus::WaitingHod->value,
                [
                    'parent_id' => $parent->getKey(),
                    'parent_nomor_wo' => $parent->nomor_wo,
                    'unit_notes' => filled($unitNotes) ? trim($unitNotes) : null,
                ],
            );

            $this->hodNotificationResolver
                ->resolveForWorkOrder($child)
                ->each(fn (User $recipient) => $recipient->notify(new WorkOrderCreated($child)));

            return $child;
        });
    }

    /**
     * 2A (Kendala Dept Lain): buat WO Prasyarat yang langsung dirilis ke unit
     * tujuan agar pekerjaan pendukung bisa dijalankan paralel / berurutan.
     *
     * @param  array{title: string, description: string}  $data
     */
    public function createPrerequisiteForHold(
        User $actor,
        WorkOrder $parent,
        Tenant $targetTenant,
        ?Department $targetDepartment,
        ?Division $targetDivision,
        array $data,
    ): WorkOrder {
        return DB::transaction(function () use ($actor, $parent, $targetTenant, $targetDepartment, $targetDivision, $data): WorkOrder {
            $originTenant = Tenant::query()->find($parent->target_tenant_id ?: $parent->tenant_id) ?? $targetTenant;
            $description = trim($data['description'])
                ."\n\n[WO Prasyarat untuk {$parent->nomor_wo}: {$parent->title}]";

            $attempt = 0;

            while (true) {
                try {
                    $prereq = WorkOrder::create([
                        'tenant_id' => $originTenant->getKey(),
                        'target_tenant_id' => $targetTenant->getKey(),
                        'parent_work_order_id' => $parent->getKey(),
                        'nomor_wo' => $this->generateNomorWo($originTenant),
                        'requester_user_id' => $actor->getKey(),
                        'target_department_id' => $targetDepartment?->getKey(),
                        'target_division_id' => $targetDivision?->getKey(),
                        'work_type_id' => $parent->work_type_id,
                        'category' => $parent->category->value,
                        'title' => trim($data['title']),
                        'description' => $description,
                        'location' => $parent->location,
                        'location_id' => $parent->location_id,
                        'location_detail' => $parent->location_detail,
                        'priority' => $parent->priority,
                        'personnel_count' => $parent->personnel_count,
                        'damage_type' => $parent->damage_type,
                        'status' => WorkOrderStatus::WaitingHod->value,
                        'status_tiket' => WorkOrderTicketStatus::WaitingHod->value,
                        'status_pekerjaan' => null,
                        'released_at' => now(),
                    ]);

                    break;
                } catch (QueryException $exception) {
                    $attempt++;

                    if ($attempt >= 5 || ! $this->isDuplicateKey($exception)) {
                        throw $exception;
                    }
                }
            }

            $prereq->loadMissing(['targetDepartment', 'targetDivision', 'targetTenant']);

            WorkOrderEvent::record(
                $prereq,
                $actor,
                'created',
                null,
                WorkOrderStatus::WaitingHod->value,
                [
                    'prerequisite_for_id' => $parent->getKey(),
                    'prerequisite_for_nomor_wo' => $parent->nomor_wo,
                ],
            );

            $this->hodNotificationResolver
                ->resolveForWorkOrder($prereq)
                ->each(fn (User $recipient) => $recipient->notify(new WorkOrderCreated($prereq)));

            return $prereq;
        });
    }

    /**
     * Unique-constraint violation across drivers: MySQL 1062, sqlite 19/2067.
     */
    private function isDuplicateKey(QueryException $exception): bool
    {
        $sqlState = (string) ($exception->errorInfo[0] ?? '');
        $driverCode = (int) ($exception->errorInfo[1] ?? 0);

        return $sqlState === '23000' && in_array($driverCode, [1062, 19, 2067], true);
    }

    /**
     * Review di unit tujuan: eksekusi langsung atau jadwalkan.
     *
     * @param  array<string, mixed>  $data
     */
    public function review(User $hod, WorkOrder $workOrder, array $data): WorkOrder
    {
        return DB::transaction(function () use ($hod, $workOrder, $data): WorkOrder {
            $from = $workOrder->status;

            if (! in_array($from, [
                WorkOrderStatus::WaitingHod,
                WorkOrderStatus::HodApproved,
                WorkOrderStatus::Scheduled,
            ], true)) {
                abort(409, 'Work Order sudah meninggalkan tahap review.');
            }

            $action = (string) $data['action'];

            if ($action === 'schedule' && ! $workOrder->category->allowsScheduling()) {
                throw ValidationException::withMessages([
                    'hod_action' => 'Work Order Urgent wajib dieksekusi langsung — tidak dapat dijadwalkan.',
                ]);
            }

            $to = $action === 'schedule' ? WorkOrderStatus::Scheduled : WorkOrderStatus::HodApproved;
            $ticket = $action === 'schedule'
                ? WorkOrderTicketStatus::Scheduled
                : WorkOrderTicketStatus::HodApproved;

            $workOrder->update([
                'hod_action' => $action,
                'scheduled_date' => $data['scheduled_date'] ?? null,
                'hod_notes' => $data['hod_notes'] ?? null,
                'status' => $to,
                'status_tiket' => $ticket->value,
                'status_pekerjaan' => null,
            ]);

            if ($action === 'schedule') {
                $this->workPlanningService->createForWorkOrder($workOrder);
            } else {
                $this->workPlanningService->discardForWorkOrder($workOrder);
            }

            WorkOrderEvent::record(
                $workOrder,
                $hod,
                'reviewed',
                $from->value,
                $to->value,
                ['action' => $action, 'scheduled_date' => $data['scheduled_date'] ?? null],
            );

            $workOrder->requester->notify(new WorkOrderReviewed($workOrder));

            return $workOrder;
        });
    }

    /**
     * A4: Aksi terpadu Admin / Atasan / HOD tujuan — terima WO dan langsung
     * delegasikan ke 1+ staf pelaksana cabang tujuan dalam satu langkah (mendukung
     * status WaitingHod maupun HodApproved/Scheduled/Assigned).
     *
     * @param  array<string, mixed>  $data
     */
    public function acceptAndAssign(User $actor, WorkOrder $workOrder, array $data): WorkOrder
    {
        return DB::transaction(function () use ($actor, $workOrder, $data): WorkOrder {
            $from = $workOrder->status;

            if (! in_array($from, [
                WorkOrderStatus::WaitingHod,
                WorkOrderStatus::HodApproved,
                WorkOrderStatus::Scheduled,
                WorkOrderStatus::Assigned,
                WorkOrderStatus::InProgress,
                WorkOrderStatus::OnHold,
                WorkOrderStatus::Revision,
            ], true)) {
                abort(409, 'Work Order sudah meninggalkan tahap penerimaan / penugasan.');
            }

            $employees = $this->resolveAndValidateTargetEmployees($workOrder, $data['employees']);
            $wasWaitingHod = $from === WorkOrderStatus::WaitingHod;

            if ($wasWaitingHod) {
                $this->workPlanningService->discardForWorkOrder($workOrder);

                WorkOrderEvent::record(
                    $workOrder,
                    $actor,
                    'reviewed',
                    $from->value,
                    WorkOrderStatus::HodApproved->value,
                    ['action' => 'immediate', 'scheduled_date' => null, 'unified' => true],
                );
            }

            $this->finalizeAssignment(
                $actor,
                $workOrder,
                $employees,
                $wasWaitingHod ? WorkOrderStatus::HodApproved : $from,
                $data,
                setImmediateAction: $wasWaitingHod,
            );

            if ($wasWaitingHod) {
                $workOrder->requester->notify(new WorkOrderReviewed($workOrder));
            }

            return $workOrder;
        });
    }

    /**
     * 2A (2-Tahap via Leader): Admin/HOD unit tujuan meneruskan WO ke PIC Leader
     * agar Leader membagi langsung ke teknisi shift yang bertugas hari ini.
     */
    public function dispatchToLeader(
        User $actor,
        WorkOrder $workOrder,
        string $leaderEmployeeId,
        ?string $hodNotes = null,
    ): WorkOrder {
        return DB::transaction(function () use ($actor, $workOrder, $leaderEmployeeId, $hodNotes): WorkOrder {
            $from = $workOrder->status;

            if (! in_array($from, [
                WorkOrderStatus::WaitingHod,
                WorkOrderStatus::HodApproved,
                WorkOrderStatus::Scheduled,
            ], true)) {
                abort(409, 'Work Order sudah masuk tahap eksekusi atau ditutup.');
            }

            $leader = $this->resolveAndValidateTargetEmployees($workOrder, [$leaderEmployeeId])->first();
            $wasWaitingHod = $from === WorkOrderStatus::WaitingHod;

            if ($wasWaitingHod) {
                $this->workPlanningService->discardForWorkOrder($workOrder);
            }

            $attributes = [
                'pic_leader_employee_id' => $leader->getKey(),
                'hod_action' => 'immediate',
                'scheduled_date' => null,
                'status' => WorkOrderStatus::HodApproved->value,
                'status_tiket' => WorkOrderTicketStatus::HodApproved->value,
                'status_pekerjaan' => null,
            ];

            if (filled($hodNotes)) {
                $attributes['hod_notes'] = trim((string) $hodNotes);
            }

            $workOrder->update($attributes);

            WorkOrderEvent::record(
                $workOrder,
                $actor,
                'dispatched_to_leader',
                $from->value,
                WorkOrderStatus::HodApproved->value,
                [
                    'leader_employee_id' => $leader->getKey(),
                    'leader_name' => $leader->nama_employee,
                    'hod_notes' => filled($hodNotes) ? trim((string) $hodNotes) : null,
                ],
            );

            $leaderUser = $leader->user;
            if ($leaderUser !== null && $leaderUser->is_active !== false && $leaderUser->getKey() !== $actor->getKey()) {
                $leaderUser->notify(new WorkOrderLeaderAssigned($workOrder, $actor, 'dispatch_to_leader'));
            }

            if ($wasWaitingHod && $workOrder->requester !== null) {
                $workOrder->requester->notify(new WorkOrderReviewed($workOrder));
            }

            return $workOrder;
        });
    }

    /**
     * 1A + 2A (Hybrid Open Team Pool): Admin/HOD/Leader membuka WO ke Papan Tim / Shift
     * unit tujuan agar teknisi shift yang bertugas dapat langsung mengambil & mengerjakan.
     *
     * @param  array<string, mixed>  $data
     */
    public function openToTeamPool(User $actor, WorkOrder $workOrder, array $data = []): WorkOrder
    {
        return DB::transaction(function () use ($actor, $workOrder, $data): WorkOrder {
            $from = $workOrder->status;

            if (! in_array($from, [
                WorkOrderStatus::WaitingHod,
                WorkOrderStatus::HodApproved,
                WorkOrderStatus::Scheduled,
                WorkOrderStatus::Assigned,
                WorkOrderStatus::InProgress,
                WorkOrderStatus::Revision,
            ], true)) {
                abort(409, 'Work Order sudah meninggalkan tahap pembagian tugas.');
            }

            $targetTenantId = $workOrder->target_tenant_id ?: $workOrder->tenant_id;
            $targetPosition = null;
            $positionId = $data['target_position_id'] ?? null;

            if (filled($positionId)) {
                $targetPosition = Position::withoutGlobalScope('tenant')
                    ->where('tenant_id', $targetTenantId)
                    ->find((string) $positionId);

                if ($targetPosition === null
                    || ($workOrder->target_department_id !== null
                        && $targetPosition->department_id !== $workOrder->target_department_id)) {
                    throw ValidationException::withMessages([
                        'target_position_id' => 'Jabatan/keahlian yang dipilih tidak berasal dari unit tujuan WO ini.',
                    ]);
                }
            }

            $wasWaitingHod = $from === WorkOrderStatus::WaitingHod;

            if ($wasWaitingHod) {
                $this->workPlanningService->discardForWorkOrder($workOrder);
            }

            $preserveExecution = in_array($from, [
                WorkOrderStatus::InProgress,
                WorkOrderStatus::Revision,
            ], true);

            $targetStatus = $preserveExecution ? $from : WorkOrderStatus::Assigned;
            $targetJobStatus = match ($targetStatus) {
                WorkOrderStatus::InProgress => WorkOrderJobStatus::InProgress->value,
                WorkOrderStatus::Revision => WorkOrderJobStatus::Revision->value,
                default => WorkOrderJobStatus::Assigned->value,
            };

            $firstAssignment = $workOrder->assigned_at === null;
            $attributes = [
                'dispatch_mode' => 'team_pool',
                'target_position_id' => $targetPosition?->getKey(),
                'assigned_employees' => $preserveExecution ? ($workOrder->assigned_employees ?? []) : [],
                'status' => $targetStatus->value,
                'status_tiket' => WorkOrderTicketStatus::HodApproved->value,
                'status_pekerjaan' => $targetJobStatus,
                'assigned_at' => $firstAssignment ? now() : $workOrder->assigned_at,
                'deadline_date' => $workOrder->deadline_date
                    ?? app(DeadlineCalculator::class)->calculate($workOrder->category, now()),
                'hod_action' => 'immediate',
                'scheduled_date' => null,
            ];

            if (array_key_exists('assignment_notes', $data)) {
                $attributes['assignment_notes'] = filled($data['assignment_notes'])
                    ? trim((string) $data['assignment_notes'])
                    : null;
            }

            if (array_key_exists('hod_notes', $data) && filled($data['hod_notes'])) {
                $attributes['hod_notes'] = trim((string) $data['hod_notes']);
            }

            if (array_key_exists('pic_leader_employee_id', $data)) {
                $leaderId = $data['pic_leader_employee_id'];
                $attributes['pic_leader_employee_id'] = filled($leaderId)
                    ? $this->resolveAndValidateTargetEmployees($workOrder, [(string) $leaderId])->first()->getKey()
                    : null;
            }

            $workOrder->update($attributes);

            WorkOrderEvent::record(
                $workOrder,
                $actor,
                'opened_to_pool',
                $from->value,
                $targetStatus->value,
                [
                    'target_position_id' => $targetPosition?->getKey(),
                    'target_position_name' => $targetPosition?->nama_position,
                    'pic_leader_employee_id' => $workOrder->pic_leader_employee_id,
                    'assignment_notes' => $workOrder->assignment_notes,
                    'deadline_date' => $workOrder->deadline_date?->toDateString(),
                ],
            );

            if ($wasWaitingHod && $workOrder->requester !== null) {
                $workOrder->requester->notify(new WorkOrderReviewed($workOrder));
            }

            $positionLabel = $targetPosition !== null ? [$targetPosition->nama_position] : [];
            $this->resolveOversightLeaders($workOrder)
                ->reject(fn (User $leader): bool => $leader->getKey() === $actor->getKey())
                ->each(fn (User $leader) => $leader->notify(
                    new WorkOrderLeaderAssigned($workOrder, $actor, 'pool_opened', $positionLabel),
                ));

            return $workOrder;
        });
    }

    /**
     * 1A + 2A + 4A: Teknisi unit tujuan mengambil WO dari Papan Unit (`claim`),
     * bergabung membantu rekan yang sudah aktif (`join`), atau mengambil alih
     * estafet shift berikutnya (`take_handover`) dengan auto-accept + mulai timer 1-klik.
     *
     * @return array{workOrder: WorkOrder, action: string}
     */
    public function claimFromPool(User $actor, WorkOrder $workOrder, string $mode = 'claim'): array
    {
        return DB::transaction(function () use ($actor, $workOrder, $mode): array {
            $locked = WorkOrder::withoutGlobalScope('tenant')
                ->whereKey($workOrder->getKey())
                ->lockForUpdate()
                ->firstOrFail();

            if ($locked->released_at === null) {
                abort(403, 'Work Order ini belum dirilis ke unit tujuan.');
            }

            if (! $locked->isTeamPool()) {
                abort(409, 'Work Order ini tidak dibuka pada mode Papan Tim / Shift.');
            }

            if ($locked->status === WorkOrderStatus::OnHold) {
                abort(409, 'Work Order sedang tertunda (kendala). Selesaikan kendala terlebih dahulu.');
            }

            $from = $locked->status;

            if (! in_array($from, [
                WorkOrderStatus::Assigned,
                WorkOrderStatus::InProgress,
                WorkOrderStatus::Revision,
            ], true)) {
                abort(409, 'Work Order tidak berada pada tahap eksekusi aktif.');
            }

            $actorEmployee = $actor->employee_id !== null
                ? Employee::withoutGlobalScope('tenant')->with('position')->find($actor->employee_id)
                : null;

            if ($actorEmployee === null || ! $locked->employeeMatchesTargetUnit($actorEmployee)) {
                abort(403, 'Hanya karyawan aktif pada unit kerja tujuan yang dapat mengambil Work Order ini.');
            }

            $empId = (string) $actorEmployee->getKey();
            $currentAssignees = array_values(array_unique(array_filter(
                $locked->assigned_employees ?? [],
                fn (mixed $id): bool => is_string($id) && $id !== '',
            )));
            $isHandover = (bool) $locked->awaiting_shift_handover;

            if ($mode === 'take_handover' && ! $isHandover) {
                abort(409, 'Estafet shift pada Work Order ini sudah diambil teknisi lain.');
            }

            $positionMatched = $locked->target_position_id !== null
                && $actorEmployee->position_id === $locked->target_position_id;
            $now = now();

            if ($isHandover) {
                // Pertahankan rekan yang masih memiliki timer berjalan/dijeda dan ganti yang sudah selesai shift.
                $stillWorkingIds = $currentAssignees === []
                    ? []
                    : WorkTimeLog::withoutGlobalScope('tenant')
                        ->where('work_order_id', $locked->getKey())
                        ->whereIn('employee_id', $currentAssignees)
                        ->whereNotNull('started_at')
                        ->whereNull('finished_at')
                        ->pluck('employee_id')
                        ->map(fn (mixed $id): string => (string) $id)
                        ->all();

                $nextAssignees = array_values(array_unique([...$stillWorkingIds, $empId]));
                $eventAction = 'shift_handover_claimed';
                $notifMode = 'handover_claimed';
            } elseif ($currentAssignees === []) {
                $nextAssignees = [$empId];
                $eventAction = 'pool_claimed';
                $notifMode = 'pool_claimed';
            } else {
                if (in_array($empId, $currentAssignees, true)) {
                    $existingLog = $this->workTimeLogService->logFor($locked, $empId);
                    if ($existingLog !== null
                        && $existingLog->started_at !== null
                        && $existingLog->finished_at === null
                        && $existingLog->paused_at === null) {
                        abort(409, 'Anda sudah sedang mengerjakan Work Order ini.');
                    }

                    $nextAssignees = $currentAssignees;
                } else {
                    $nextAssignees = array_values(array_unique([...$currentAssignees, $empId]));
                }

                $eventAction = 'pool_joined';
                $notifMode = 'pool_joined';
            }

            $updateAttributes = [
                'assigned_employees' => $nextAssignees,
                'status' => WorkOrderStatus::InProgress->value,
                'status_pekerjaan' => WorkOrderJobStatus::InProgress->value,
                'assigned_at' => $locked->assigned_at ?? $now,
                'deadline_date' => $locked->deadline_date
                    ?? app(DeadlineCalculator::class)->calculate($locked->category, $now),
            ];

            if ($isHandover) {
                $updateAttributes['awaiting_shift_handover'] = false;
                $updateAttributes['handover_requested_at'] = null;
                $updateAttributes['handover_next_shift'] = null;
            }

            $locked->update($updateAttributes);

            $this->workTimeLogService->acceptAndStartForClaim($locked, $empId, $now);

            WorkOrderEvent::record(
                $locked,
                $actor,
                $eventAction,
                $from->value,
                WorkOrderStatus::InProgress->value,
                [
                    'employee_id' => $empId,
                    'employee_name' => $actorEmployee->nama_employee,
                    'position_name' => $actorEmployee->position?->nama_position,
                    'position_matched' => $positionMatched,
                    'active_team_size' => count($nextAssignees),
                ],
            );

            $this->resolveOversightLeaders($locked)
                ->reject(fn (User $leader): bool => $leader->getKey() === $actor->getKey())
                ->each(fn (User $leader) => $leader->notify(
                    new WorkOrderLeaderAssigned($locked, $actor, $notifMode, [$actorEmployee->nama_employee]),
                ));

            return [
                'workOrder' => $locked->fresh(),
                'action' => $eventAction,
            ];
        });
    }

    /**
     * Assign 1+ karyawan pelaksana to a reviewed work order (FR-1.x).
     *
     * @param  array<string, mixed>  $data  validated AssignWorkOrderRequest payload
     */
    public function assign(User $assigner, WorkOrder $workOrder, array $data): WorkOrder
    {
        return DB::transaction(function () use ($assigner, $workOrder, $data): WorkOrder {
            $from = $workOrder->status;

            if ($from === WorkOrderStatus::WaitingHod) {
                abort(409, 'Review HOD dulu sebelum menugaskan karyawan.');
            }

            if (! in_array($from, [
                WorkOrderStatus::HodApproved,
                WorkOrderStatus::Scheduled,
                WorkOrderStatus::Assigned,
                WorkOrderStatus::InProgress,
                WorkOrderStatus::OnHold,
                WorkOrderStatus::Revision,
            ], true)) {
                abort(409, 'Work Order sudah meninggalkan tahap penugasan.');
            }

            $employees = $this->resolveAndValidateTargetEmployees($workOrder, $data['employees']);

            $this->finalizeAssignment($assigner, $workOrder, $employees, $from, $data, setImmediateAction: false);

            return $workOrder;
        });
    }

    /**
     * FR-1.7: pelaksana menyerahkan hasil pekerjaan — catatan wajib, foto opsional (maks 3).
     *
     * @param  array<int, string>  $attachments
     */
    public function submit(User $actor, WorkOrder $workOrder, string $notes, array $attachments = []): WorkOrder
    {
        return DB::transaction(function () use ($actor, $workOrder, $notes, $attachments): WorkOrder {
            $from = $workOrder->status;

            if (! in_array($from, [WorkOrderStatus::Assigned, WorkOrderStatus::InProgress, WorkOrderStatus::Revision], true)) {
                abort(409, 'Work Order belum ditugaskan atau sedang menunggu hasil verifikasi.');
            }

            $workOrder->update([
                'result_notes' => $notes,
                'result_attachments' => $attachments === [] ? null : $attachments,
                'status' => WorkOrderStatus::PendingVerify->value,
                'status_tiket' => null,
                'status_pekerjaan' => WorkOrderJobStatus::PendingVerify->value,
                'progress_percent' => 100,
                'awaiting_shift_handover' => false,
            ]);

            WorkOrderEvent::record(
                $workOrder,
                $actor,
                'submitted',
                $from->value,
                WorkOrderStatus::PendingVerify->value,
                [
                    'notes_preview' => str($notes)->limit(120)->toString(),
                    'attachment_count' => count($attachments),
                ],
            );

            $now = now();

            if ($actor->employee_id !== null) {
                $actorTimer = $this->workTimeLogService->logFor($workOrder, (string) $actor->employee_id);
                if ($actorTimer !== null && $actorTimer->started_at !== null && $actorTimer->finished_at === null) {
                    $finalLog = new WorkOrderWorkLog([
                        'work_order_id' => $workOrder->getKey(),
                        'employee_id' => (string) $actor->employee_id,
                        'user_id' => $actor->getKey(),
                        'work_date' => $now->copy()->timezone(config('app.timezone', 'Asia/Makassar'))->toDateString(),
                        'shift_label' => null,
                        'entry_type' => 'final_submit',
                        'started_at' => $actorTimer->started_at,
                        'ended_at' => $now,
                        'duration_minutes' => max(1, (int) round($actorTimer->elapsedSeconds($now) / 60)),
                        'progress_percent' => 100,
                        'summary' => $notes,
                        'photos' => $attachments === [] ? null : array_slice($attachments, 0, 2),
                    ]);
                    $finalLog->forceFill([
                        'tenant_id' => $workOrder->target_tenant_id ?: $workOrder->tenant_id,
                    ]);
                    $finalLog->save();
                }
            }

            $this->workTimeLogService->finishAllActive($workOrder, $now);

            $submitRecipients = $this->hodNotificationResolver->resolveForWorkOrder($workOrder);

            if ($workOrder->pic_leader_employee_id !== null) {
                $picLeaderUser = $workOrder->picLeader()->with('user')->first()?->user;
                if ($picLeaderUser !== null && $picLeaderUser->is_active !== false) {
                    $submitRecipients = $submitRecipients->push($picLeaderUser)->unique('id')->values();
                }
            }

            $submitRecipients->each(fn (User $recipient) => $recipient->notify(new WorkOrderSubmitted($workOrder)));

            return $workOrder;
        });
    }

    /**
     * FR-1.8: Verifikator menyetujui hasil submit → closed + snapshot Work Data.
     */
    public function approve(User $hod, WorkOrder $workOrder): WorkOrder
    {
        return DB::transaction(function () use ($hod, $workOrder): WorkOrder {
            $from = $workOrder->status;

            if ($from !== WorkOrderStatus::PendingVerify) {
                abort(409, 'Work Order tidak dalam tahap verifikasi hasil.');
            }

            $workOrder->update([
                'status' => WorkOrderStatus::Closed->value,
                'status_tiket' => WorkOrderTicketStatus::Closed->value,
                'status_pekerjaan' => null,
            ]);

            WorkOrderEvent::record(
                $workOrder,
                $hod,
                'verified',
                $from->value,
                WorkOrderStatus::Closed->value,
            );

            $this->generateWorkData($workOrder, $hod);

            app(WorkOrderHoldService::class)->notifyDependentWorkOrdersOnClose($workOrder, $hod);

            $this->verifyResultRecipients($workOrder)
                ->each(fn (User $recipient) => $recipient->notify(new WorkOrderVerified($workOrder)));

            return $workOrder;
        });
    }

    /**
     * FR-1.8: Verifikator menolak hasil → revision, catatan revisi wajib.
     */
    public function reject(User $hod, WorkOrder $workOrder, string $notes): WorkOrder
    {
        return DB::transaction(function () use ($hod, $workOrder, $notes): WorkOrder {
            $from = $workOrder->status;

            if ($from !== WorkOrderStatus::PendingVerify) {
                abort(409, 'Work Order tidak dalam tahap verifikasi hasil.');
            }

            $workOrder->update([
                'status' => WorkOrderStatus::Revision->value,
                'status_tiket' => null,
                'status_pekerjaan' => WorkOrderJobStatus::Revision->value,
                'hod_notes' => $notes,
            ]);

            WorkOrderEvent::record(
                $workOrder,
                $hod,
                'rejected',
                $from->value,
                WorkOrderStatus::Revision->value,
                ['notes' => $notes],
            );

            $this->verifyResultRecipients($workOrder)
                ->each(fn (User $recipient) => $recipient->notify(new WorkOrderRejected($workOrder, $notes)));

            return $workOrder;
        });
    }

    /**
     * Validasi pelaksana berada di cabang & unit kerja tujuan (mendukung lintas
     * cabang serta divisi independen tanpa departemen).
     *
     * @param  array<int, string>  $employeeIds
     * @return Collection<int, Employee>
     */
    private function resolveAndValidateTargetEmployees(WorkOrder $workOrder, array $employeeIds): Collection
    {
        $targetTenantId = $workOrder->target_tenant_id ?: $workOrder->tenant_id;
        $uniqueIds = array_values(array_unique($employeeIds));

        $employees = Employee::withoutGlobalScope('tenant')
            ->with('user')
            ->where('tenant_id', $targetTenantId)
            ->whereIn('id', $uniqueIds)
            ->get();

        if ($employees->count() !== count($uniqueIds)) {
            throw ValidationException::withMessages([
                'employees' => 'Ada karyawan yang tidak ditemukan di unit bisnis tujuan.',
            ]);
        }

        if ($workOrder->target_department_id !== null) {
            $outside = $employees->first(
                fn (Employee $employee): bool => $employee->department_id !== $workOrder->target_department_id,
            );

            if ($outside !== null) {
                throw ValidationException::withMessages([
                    'employees' => 'Karyawan '.$outside->nama_employee.' berada di luar department target WO.',
                ]);
            }
        } elseif ($workOrder->target_division_id !== null) {
            $outside = $employees->first(
                fn (Employee $employee): bool => $employee->division_id !== $workOrder->target_division_id,
            );

            if ($outside !== null) {
                throw ValidationException::withMessages([
                    'employees' => 'Karyawan '.$outside->nama_employee.' berada di luar divisi target WO.',
                ]);
            }
        }

        $banned = $employees->first(fn (Employee $employee): bool => $employee->isBanned());

        if ($banned !== null) {
            throw ValidationException::withMessages([
                'employees' => 'Karyawan '.$banned->nama_employee.' sedang diblokir dan tidak dapat ditugaskan.',
            ]);
        }

        return $employees;
    }

    /**
     * @param  Collection<int, Employee>  $employees
     * @param  array<string, mixed>  $data
     */
    private function finalizeAssignment(
        User $assigner,
        WorkOrder $workOrder,
        Collection $employees,
        WorkOrderStatus $from,
        array $data,
        bool $setImmediateAction,
    ): void {
        $firstAssignment = $workOrder->assigned_at === null;
        $previousIds = collect($workOrder->assigned_employees ?? []);
        $wasAwaitingHandover = (bool) $workOrder->awaiting_shift_handover;
        $latestHandoverNote = $wasAwaitingHandover ? $workOrder->handover_notes_latest : null;
        $preserveActiveState = in_array($from, [
            WorkOrderStatus::InProgress,
            WorkOrderStatus::OnHold,
            WorkOrderStatus::Revision,
        ], true);

        $targetStatus = $preserveActiveState ? $from : WorkOrderStatus::Assigned;
        $targetJobStatus = match ($targetStatus) {
            WorkOrderStatus::InProgress => WorkOrderJobStatus::InProgress->value,
            WorkOrderStatus::OnHold => WorkOrderJobStatus::OnHold->value,
            WorkOrderStatus::Revision => WorkOrderJobStatus::Revision->value,
            default => WorkOrderJobStatus::Assigned->value,
        };

        $employeeIds = $employees->modelKeys();
        $removedIds = $previousIds->diff($employeeIds)->values()->all();
        $addedIds = collect($employeeIds)->diff($previousIds)->values();

        $attributes = [
            'assigned_employees' => $employeeIds,
            'assignment_notes' => $data['assignment_notes'] ?? null,
            'status' => $targetStatus,
            'status_tiket' => WorkOrderTicketStatus::HodApproved->value,
            'status_pekerjaan' => $targetJobStatus,
            'assigned_at' => $firstAssignment ? now() : $workOrder->assigned_at,
            'deadline_date' => $firstAssignment
                ? app(DeadlineCalculator::class)->calculate($workOrder->category, now())
                : $workOrder->deadline_date,
        ];

        if (array_key_exists('pic_leader_employee_id', $data)) {
            $leaderId = $data['pic_leader_employee_id'];
            $attributes['pic_leader_employee_id'] = filled($leaderId)
                ? $this->resolveAndValidateTargetEmployees($workOrder, [(string) $leaderId])->first()->getKey()
                : null;
        }

        if ($wasAwaitingHandover && ($addedIds->isNotEmpty() || ! empty($data['clear_handover']))) {
            $attributes['awaiting_shift_handover'] = false;
            $attributes['handover_requested_at'] = null;
            $attributes['handover_next_shift'] = null;
        }

        if ($setImmediateAction) {
            $attributes['hod_action'] = 'immediate';
            $attributes['scheduled_date'] = null;
            if (array_key_exists('hod_notes', $data)) {
                $attributes['hod_notes'] = $data['hod_notes'];
            }
        }

        $workOrder->update($attributes);

        // Saat penugasan pertama / status Assigned ulang, notifikasi ke semua; saat edit tim di tengah
        // pengerjaan, kirim notifikasi penugasan khusus kepada personel tambahan agar tidak spam tim lama.
        $notifyEmployees = $firstAssignment
            ? $employees
            : $employees->filter(fn (Employee $emp): bool => $addedIds->contains($emp->getKey()));

        $recipients = $notifyEmployees
            ->map(fn (Employee $employee) => $employee->user)
            ->filter();
        $unlinkedIds = $employees
            ->filter(fn (Employee $employee) => $employee->user === null)
            ->values()
            ->modelKeys();

        WorkOrderEvent::record(
            $workOrder,
            $assigner,
            'assigned',
            $from->value,
            $targetStatus->value,
            [
                'employee_ids' => $employeeIds,
                'added_employee_ids' => $addedIds->all(),
                'removed_employee_ids' => $removedIds,
                'pic_leader_employee_id' => $workOrder->pic_leader_employee_id,
                'notified_user_ids' => $recipients->pluck('id')->all(),
                'unlinked_employee_ids' => $unlinkedIds,
                'assignment_notes' => $data['assignment_notes'] ?? null,
                'deadline_date' => $workOrder->deadline_date?->toDateString(),
            ],
        );

        if ($wasAwaitingHandover && ($addedIds->isNotEmpty() || ! empty($data['clear_handover']))) {
            WorkOrderEvent::record(
                $workOrder,
                $assigner,
                'shift_handed_over',
                $from->value,
                $targetStatus->value,
                [
                    'added_employee_ids' => $addedIds->all(),
                    'removed_employee_ids' => $removedIds,
                    'notes' => $data['assignment_notes'] ?? null,
                ],
            );
        }

        if ($unlinkedIds !== []) {
            Log::warning('WO assigned to employees without a linked akun; no in-app notification possible.', [
                'work_order_id' => $workOrder->getKey(),
                'unlinked_employee_ids' => $unlinkedIds,
            ]);
        }

        $recipients->each(
            fn (User $recipient) => $recipient->notify(new WorkOrderAssigned($workOrder, $latestHandoverNote)),
        );

        // 2A: Notifikasi pantauan ke Leader Pengawas (PIC Leader bila dipilih, atau semua Team Leader unit).
        $assigneeNames = $employees->pluck('nama_employee')->values()->all();
        $oversightRecipients = $this->resolveOversightLeaders($workOrder)
            ->reject(fn (User $leader): bool => $leader->getKey() === $assigner->getKey())
            ->reject(fn (User $leader): bool => $recipients->contains('id', $leader->getKey()));

        $oversightRecipients->each(
            fn (User $leader) => $leader->notify(new WorkOrderLeaderAssigned($workOrder, $assigner, 'oversight', $assigneeNames)),
        );
    }

    /**
     * Kumpulan User Leader Pengawas (PIC Leader bila dipilih, atau Team Leader /
     * posisi supervisory non-HOD di unit tujuan).
     *
     * @return Collection<int, User>
     */
    private function resolveOversightLeaders(WorkOrder $workOrder): Collection
    {
        if ($workOrder->pic_leader_employee_id !== null) {
            $picUser = Employee::withoutGlobalScope('tenant')
                ->with('user')
                ->find($workOrder->pic_leader_employee_id)
                ?->user;

            return $picUser !== null && $picUser->is_active !== false
                ? collect([$picUser])
                : collect();
        }

        $structural = app(StructuralAuthorityResolver::class);
        $targetTenantId = $workOrder->target_tenant_id ?: $workOrder->tenant_id;
        $parentPositionIds = Position::withoutGlobalScope('tenant')
            ->where('tenant_id', $targetTenantId)
            ->whereNotNull('parent_position_id')
            ->pluck('parent_position_id')
            ->filter()
            ->unique()
            ->all();

        return $this->hodNotificationResolver
            ->resolveForWorkOrder($workOrder)
            ->toBase()
            ->filter(function (User $candidate) use ($parentPositionIds, $structural): bool {
                if ($candidate->hasRole('team_leader')) {
                    return true;
                }

                if ($candidate->employee_id === null) {
                    return false;
                }

                $emp = Employee::withoutGlobalScope('tenant')->find($candidate->employee_id);
                if ($emp === null || $structural->isDepartmentHod($emp)) {
                    return false;
                }

                return $emp->position_id !== null && in_array($emp->position_id, $parentPositionIds, true);
            })
            ->unique('id')
            ->values();
    }

    /**
     * @return Collection<int, User>
     */
    private function verifyResultRecipients(WorkOrder $workOrder): Collection
    {
        $targetTenantId = $workOrder->target_tenant_id ?: $workOrder->tenant_id;

        $assignees = Employee::withoutGlobalScope('tenant')
            ->where('tenant_id', $targetTenantId)
            ->whereIn('id', $workOrder->assigned_employees ?? [])
            ->with('user')
            ->get()
            ->toBase()
            ->map(fn (Employee $employee): ?User => $employee->user)
            ->filter();

        $coRequesters = $workOrder->mergedRequests()
            ->withoutGlobalScope('tenant')
            ->with('requester')
            ->get()
            ->toBase()
            ->map(fn (WorkOrder $merged): ?User => $merged->requester)
            ->filter();

        $recipients = collect()
            ->merge($assignees)
            ->merge($coRequesters);

        if ($workOrder->requester !== null) {
            $recipients->push($workOrder->requester);
        }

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

    /**
     * FR-3.1: snapshot Work Data milik cabang pelaksana (`target_tenant_id`) saat WO closed.
     */
    private function generateWorkData(WorkOrder $workOrder, User $hod): void
    {
        $targetTenantId = $workOrder->target_tenant_id ?: $workOrder->tenant_id;

        $loggedEmployeeIds = WorkOrderWorkLog::withoutGlobalScope('tenant')
            ->where('work_order_id', $workOrder->getKey())
            ->whereNotNull('employee_id')
            ->distinct()
            ->pluck('employee_id')
            ->all();

        $allWorkerIds = array_values(array_unique(array_merge(
            $workOrder->assigned_employees ?? [],
            $loggedEmployeeIds,
        )));

        $employees = Employee::withoutGlobalScope('tenant')
            ->where('tenant_id', $targetTenantId)
            ->whereIn('id', $allWorkerIds)
            ->get();

        $activeManMinutes = (int) WorkOrderWorkLog::withoutGlobalScope('tenant')
            ->where('work_order_id', $workOrder->getKey())
            ->sum('duration_minutes');

        if ($activeManMinutes === 0) {
            $elapsedSeconds = WorkTimeLog::withoutGlobalScope('tenant')
                ->where('work_order_id', $workOrder->getKey())
                ->get()
                ->sum(fn (WorkTimeLog $log): int => $log->elapsedSeconds());
            $activeManMinutes = (int) round($elapsedSeconds / 60);
        }

        $activeManHours = round($activeManMinutes / 60, 2);
        $onHoldHours = round(((int) $workOrder->total_hold_minutes) / 60, 2);
        $wallClockHours = $workOrder->assigned_at !== null
            ? max(0.0, (float) $workOrder->assigned_at->floatDiffInHours(now()))
            : 0.0;
        $netLeadHours = $onHoldHours > 0.0
            ? max(0.0, round($wallClockHours - $onHoldHours, 2))
            : round($wallClockHours, 2);

        $workData = new WorkData([
            'work_order_id' => $workOrder->getKey(),
            'no_kerja' => $workOrder->nomor_wo,
            'department_id' => $workOrder->target_department_id,
            'status_pekerjaan' => 'selesai',
            'tgl_mulai_aktual' => $workOrder->assigned_at,
            'tgl_selesai_aktual' => now(),
            'jam_pengerjaan' => $netLeadHours,
            'active_man_hours' => $activeManHours,
            'on_hold_hours' => $onHoldHours,
            'net_lead_hours' => $netLeadHours,
            'gambar_sebelum' => $workOrder->attachments ?? [],
            'gambar_sesudah' => $workOrder->result_attachments ?? [],
            'pic_lead_user_id' => $hod->getKey(),
        ]);
        $workData->forceFill(['tenant_id' => $targetTenantId]);
        $workData->save();

        foreach ($employees as $employee) {
            $pekerja = new WorkDataPekerja([
                'work_data_id' => $workData->getKey(),
                'employee_id' => $employee->getKey(),
                'nama_employee' => $employee->nama_employee,
                'role_pekerja' => 'pelaksana',
            ]);
            $pekerja->forceFill(['tenant_id' => $targetTenantId]);
            $pekerja->save();
        }
    }

    /**
     * Normalisasi field Klasifikasi Kejadian (Opsi 1A):
     * - Default `incident_type` = 'operational'
     * - Field kerugian hanya disimpan bila `incident_type === 'accident'`.
     *
     * @param  array<string, mixed>  $data
     * @return array{incident_type: string, loss_impact_type: string|null, estimated_loss_amount: int|null, loss_impact_notes: string|null}
     */
    public function normalizeIncidentFields(array $data): array
    {
        $incidentType = (string) ($data['incident_type'] ?? 'operational');
        if (! in_array($incidentType, ['operational', 'incident', 'accident'], true)) {
            $incidentType = 'operational';
        }

        if ($incidentType !== 'accident') {
            return [
                'incident_type' => $incidentType,
                'loss_impact_type' => null,
                'estimated_loss_amount' => null,
                'loss_impact_notes' => null,
            ];
        }

        $lossAmount = $data['estimated_loss_amount'] ?? null;

        return [
            'incident_type' => 'accident',
            'loss_impact_type' => filled($data['loss_impact_type'] ?? null)
                ? (string) $data['loss_impact_type']
                : null,
            'estimated_loss_amount' => $lossAmount !== null && $lossAmount !== ''
                ? (int) $lossAmount
                : null,
            'loss_impact_notes' => filled($data['loss_impact_notes'] ?? null)
                ? trim((string) $data['loss_impact_notes'])
                : null,
        ];
    }

    private function generateNomorWo(?Tenant $originTenant): string
    {
        $tenantCode = $originTenant?->code ?? 'WO';
        $prefix = 'WO-'.strtoupper($tenantCode).'-'.now()->format('Ymd').'-';

        $query = WorkOrder::withoutGlobalScope('tenant')
            ->where('nomor_wo', 'like', $prefix.'%');

        if ($originTenant !== null) {
            $query->where('tenant_id', $originTenant->getKey());
        }

        $last = $query->max('nomor_wo');

        $sequence = $last === null ? 1 : ((int) str($last)->afterLast('-')->toString() + 1);

        return $prefix.str_pad((string) $sequence, 4, '0', STR_PAD_LEFT);
    }
}
