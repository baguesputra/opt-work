<?php

namespace App\Models;

use App\Models\Concerns\BelongsToTenant;
use App\WorkOrderCategory;
use App\WorkOrderIncidentType;
use App\WorkOrderJobStatus;
use App\WorkOrderStatus;
use App\WorkOrderTicketStatus;
use Database\Factories\WorkOrderFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;

/**
 * @property string $id
 * @property string $tenant_id
 * @property string $target_tenant_id
 * @property string $nomor_wo
 * @property int $requester_user_id
 * @property string|null $target_department_id
 * @property string|null $target_division_id
 * @property string|null $target_position_id
 * @property string|null $parent_work_order_id
 * @property string|null $merged_into_work_order_id
 * @property Carbon|null $merged_at
 * @property int|null $merged_by_user_id
 * @property string|null $merge_notes
 * @property int $reroute_count
 * @property string|null $work_type_id
 * @property WorkOrderCategory $category
 * @property WorkOrderIncidentType $incident_type
 * @property string|null $loss_impact_type
 * @property int|null $estimated_loss_amount
 * @property string|null $loss_impact_notes
 * @property string $title
 * @property string $description
 * @property string|null $location
 * @property string|null $location_id
 * @property string|null $location_detail
 * @property string|null $priority
 * @property int|null $personnel_count
 * @property string|null $damage_type
 * @property array<int, string>|null $attachments
 * @property WorkOrderStatus $status
 * @property WorkOrderTicketStatus|null $status_tiket
 * @property WorkOrderJobStatus|null $status_pekerjaan
 * @property int $progress_percent
 * @property Carbon|null $on_hold_at
 * @property string|null $on_hold_previous_status
 * @property int $total_hold_minutes
 * @property Carbon|null $released_at
 * @property Carbon|null $requested_schedule_date
 * @property string|null $hod_action
 * @property string $dispatch_mode
 * @property Carbon|null $scheduled_date
 * @property Carbon|null $assigned_at
 * @property string|null $hod_notes
 * @property list<string>|null $assigned_employees
 * @property string|null $pic_leader_employee_id
 * @property string|null $assignment_notes
 * @property bool $awaiting_shift_handover
 * @property Carbon|null $handover_requested_at
 * @property string|null $handover_next_shift
 * @property string|null $handover_notes_latest
 * @property string|null $handover_from_employee_id
 * @property Carbon|null $deadline_date
 * @property Carbon|null $escalation_h3_sent_at
 * @property Carbon|null $escalation_h5_sent_at
 * @property Carbon|null $escalation_h6_sent_at
 * @property bool $is_escalated
 * @property int $extend_count
 * @property string|null $extend_reason
 * @property Carbon|null $extended_at
 * @property string|null $request_rejection_reason
 * @property string|null $result_notes
 * @property array<int, string>|null $result_attachments
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 */
#[Fillable([
    'target_tenant_id',
    'nomor_wo',
    'requester_user_id',
    'target_department_id',
    'target_division_id',
    'target_position_id',
    'parent_work_order_id',
    'merged_into_work_order_id',
    'merged_at',
    'merged_by_user_id',
    'merge_notes',
    'reroute_count',
    'work_type_id',
    'category',
    'incident_type',
    'loss_impact_type',
    'estimated_loss_amount',
    'loss_impact_notes',
    'title',
    'description',
    'location',
    'location_id',
    'location_detail',
    'priority',
    'personnel_count',
    'damage_type',
    'attachments',
    'status',
    'status_tiket',
    'status_pekerjaan',
    'progress_percent',
    'awaiting_shift_handover',
    'handover_requested_at',
    'handover_next_shift',
    'handover_notes_latest',
    'handover_from_employee_id',
    'on_hold_at',
    'on_hold_previous_status',
    'total_hold_minutes',
    'requested_schedule_date',
    'hod_action',
    'dispatch_mode',
    'scheduled_date',
    'assigned_at',
    'hod_notes',
    'assigned_employees',
    'pic_leader_employee_id',
    'assignment_notes',
    'deadline_date',
    'escalation_h3_sent_at',
    'escalation_h5_sent_at',
    'escalation_h6_sent_at',
    'is_escalated',
    'extend_count',
    'extend_reason',
    'extended_at',
    'released_at',
    'request_rejection_reason',
    'result_notes',
    'result_attachments',
])]
class WorkOrder extends Model
{
    /** @use HasFactory<WorkOrderFactory> */
    use BelongsToTenant, HasFactory, HasUuids;

    protected static function booted(): void
    {
        // Visibilitas dual-cabang (lintas Unit Bisnis):
        // - Cabang asal (`tenant_id = T`) selalu melihat WO keluar pada semua status.
        // - Cabang tujuan (`target_tenant_id = T`) HANYA melihat WO masuk setelah
        //   dirilis (`released_at IS NOT NULL`) dari atasan/HOD cabang asal.
        // - Cabang pihak ketiga tetap terisolasi (`1 = 0` bila Tenant::current() null).
        static::addGlobalScope('tenant', function (Builder $builder): void {
            $tenant = Tenant::current();

            if (! $tenant) {
                $builder->whereRaw('1 = 0');

                return;
            }

            $tenantId = $tenant->getKey();

            $builder->where(function (Builder $scoped) use ($tenantId): void {
                $scoped->where($scoped->qualifyColumn('tenant_id'), $tenantId)
                    ->orWhere(function (Builder $incoming) use ($tenantId): void {
                        $incoming->where($incoming->qualifyColumn('target_tenant_id'), $tenantId)
                            ->whereNotNull($incoming->qualifyColumn('released_at'));
                    });
            });
        });

        // ADR-0011 (R8): WO yang lahir tanpa melewati gerbang approval —
        // alur lama, factory, dan fixtures — langsung dianggap dirilis ke
        // unit tujuan. Gerbang hanya hidup di WorkOrderService::create(),
        // yang men-set released_at secara eksplisit (null selama pending).
        static::creating(function (WorkOrder $workOrder): void {
            if (! $workOrder->getAttribute('target_tenant_id')) {
                $fallbackTenantId = $workOrder->getAttribute('tenant_id') ?? Tenant::current()?->getKey();

                if ($fallbackTenantId !== null) {
                    $workOrder->forceFill(['target_tenant_id' => $fallbackTenantId]);
                }
            }

            if (! array_key_exists('released_at', $workOrder->getAttributes())) {
                $workOrder->released_at = now();
            }
        });
    }

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'category' => WorkOrderCategory::class,
            'incident_type' => WorkOrderIncidentType::class,
            'estimated_loss_amount' => 'integer',
            'status' => WorkOrderStatus::class,
            'status_tiket' => WorkOrderTicketStatus::class,
            'status_pekerjaan' => WorkOrderJobStatus::class,
            'progress_percent' => 'integer',
            'awaiting_shift_handover' => 'boolean',
            'handover_requested_at' => 'datetime',
            'on_hold_at' => 'datetime',
            'total_hold_minutes' => 'integer',
            'personnel_count' => 'integer',
            'reroute_count' => 'integer',
            'attachments' => 'array',
            'released_at' => 'datetime',
            'merged_at' => 'datetime',
            'requested_schedule_date' => 'date',
            'scheduled_date' => 'date',
            'assigned_at' => 'datetime',
            'assigned_employees' => 'array',
            'deadline_date' => 'date',
            'escalation_h3_sent_at' => 'datetime',
            'escalation_h5_sent_at' => 'datetime',
            'escalation_h6_sent_at' => 'datetime',
            'is_escalated' => 'boolean',
            'extended_at' => 'datetime',
            'result_attachments' => 'array',
        ];
    }

    /**
     * Cabang tujuan eksekusi WO.
     *
     * @return BelongsTo<Tenant, $this>
     */
    public function targetTenant(): BelongsTo
    {
        return $this->belongsTo(Tenant::class, 'target_tenant_id');
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function requester(): BelongsTo
    {
        return $this->belongsTo(User::class, 'requester_user_id');
    }

    /**
     * Departemen tujuan — `withoutGlobalScope('tenant')` agar WO lintas
     * cabang tetap dapat merender nama departemen tujuan di cabang asal.
     *
     * @return BelongsTo<Department, $this>
     */
    public function targetDepartment(): BelongsTo
    {
        return $this->belongsTo(Department::class, 'target_department_id')
            ->withoutGlobalScope('tenant');
    }

    /**
     * Divisi tujuan (opsional, atau divisi independen tanpa departemen).
     *
     * @return BelongsTo<Division, $this>
     */
    public function targetDivision(): BelongsTo
    {
        return $this->belongsTo(Division::class, 'target_division_id')
            ->withoutGlobalScope('tenant');
    }

    /**
     * Jabatan/keahlian target opsional saat dibuka ke Papan Tim / Shift (2A).
     *
     * @return BelongsTo<Position, $this>
     */
    public function targetPosition(): BelongsTo
    {
        return $this->belongsTo(Position::class, 'target_position_id')
            ->withoutGlobalScope('tenant');
    }

    /**
     * Master penempatan / lokasi fisik (opsional untuk WO lama).
     *
     * @return BelongsTo<Location, $this>
     */
    public function locationNode(): BelongsTo
    {
        return $this->belongsTo(Location::class, 'location_id')
            ->withoutGlobalScope('tenant');
    }

    /**
     * Master Jenis Pekerjaan global.
     *
     * @return BelongsTo<WorkType, $this>
     */
    public function workType(): BelongsTo
    {
        return $this->belongsTo(WorkType::class, 'work_type_id');
    }

    /**
     * WO induk asal apabila tiket ini lahir dari Multi-Unit Auto-Split (2A).
     *
     * @return BelongsTo<WorkOrder, $this>
     */
    public function parentWorkOrder(): BelongsTo
    {
        return $this->belongsTo(self::class, 'parent_work_order_id')
            ->withoutGlobalScope('tenant');
    }

    /**
     * Daftar WO turunan untuk unit tambahan (Multi-Unit Auto-Split, 2A).
     *
     * @return HasMany<WorkOrder, $this>
     */
    public function childWorkOrders(): HasMany
    {
        return $this->hasMany(self::class, 'parent_work_order_id')
            ->withoutGlobalScope('tenant');
    }

    /**
     * WO induk aktif tujuan apabila tiket ini dikonsolidasikan (3A).
     *
     * @return BelongsTo<WorkOrder, $this>
     */
    public function mergedInto(): BelongsTo
    {
        return $this->belongsTo(self::class, 'merged_into_work_order_id')
            ->withoutGlobalScope('tenant');
    }

    /**
     * Daftar permintaan duplikat yang dikonsolidasikan ke WO ini (Co-Requesters, 3A).
     *
     * @return HasMany<WorkOrder, $this>
     */
    public function mergedRequests(): HasMany
    {
        return $this->hasMany(self::class, 'merged_into_work_order_id')
            ->withoutGlobalScope('tenant');
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function mergedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'merged_by_user_id');
    }

    /**
     * Riwayat log pengerjaan per sesi / shift (3A).
     *
     * @return HasMany<WorkOrderWorkLog, $this>
     */
    public function workLogs(): HasMany
    {
        return $this->hasMany(WorkOrderWorkLog::class)
            ->withoutGlobalScope('tenant')
            ->orderByDesc('created_at');
    }

    /**
     * Seluruh catatan kendala / On-Hold pada WO ini (1A + 2A).
     *
     * @return HasMany<WorkOrderHold, $this>
     */
    public function holds(): HasMany
    {
        return $this->hasMany(WorkOrderHold::class)
            ->withoutGlobalScope('tenant')
            ->orderByDesc('created_at');
    }

    /**
     * Kendala aktif yang sudah disetujui GM dan sedang menahan WO ini (maks. 1).
     *
     * @return HasOne<WorkOrderHold, $this>
     */
    public function activeHold(): HasOne
    {
        return $this->hasOne(WorkOrderHold::class)
            ->withoutGlobalScope('tenant')
            ->where('approval_status', WorkOrderHold::APPROVAL_APPROVED)
            ->whereNull('resolved_at')
            ->orderByDesc('started_at');
    }

    /**
     * Pengajuan kendala yang masih menunggu persetujuan GM cabang (1A).
     *
     * @return HasOne<WorkOrderHold, $this>
     */
    public function pendingHold(): HasOne
    {
        return $this->hasOne(WorkOrderHold::class)
            ->withoutGlobalScope('tenant')
            ->where('approval_status', WorkOrderHold::APPROVAL_PENDING)
            ->whereNull('resolved_at')
            ->orderByDesc('created_at');
    }

    /**
     * Daftar WO lain yang tertahan menunggu WO ini selesai.
     *
     * @return HasMany<WorkOrderHold, $this>
     */
    public function blockedWorkOrderHolds(): HasMany
    {
        return $this->hasMany(WorkOrderHold::class, 'blocking_work_order_id')
            ->withoutGlobalScope('tenant');
    }

    /**
     * D1 — pihak yang berhak melihat daftar WO, dipakai index + timeline
     * bersama: Requester, approver cabang asal, reviewer/admin unit target
     * (setelah dirilis), DAN pelaksana yang tercantum di assigned_employees.
     *
     * @param  Collection<int|string, mixed>  $departmentIds  id department target yang dipegang user
     * @param  Collection<int|string, mixed>|null  $divisionIds  id divisi target yang dipegang user
     * @param  Collection<int|string, mixed>|null  $originApproverWoIds  id WO pending cabang asal yang boleh diputuskan user
     */
    public function scopeVisibleFor(
        Builder $query,
        User $user,
        Collection $departmentIds,
        ?Collection $divisionIds = null,
        ?Collection $originApproverWoIds = null,
    ): void {
        $query->where(function ($group) use ($user, $departmentIds, $divisionIds, $originApproverWoIds): void {
            $group->where('requester_user_id', $user->getKey());

            if ($departmentIds->isNotEmpty()) {
                $group->orWhere(function ($released) use ($departmentIds): void {
                    $released->whereIn('target_department_id', $departmentIds)
                        ->whereNotNull('released_at');
                });
            }

            if ($divisionIds !== null && $divisionIds->isNotEmpty()) {
                $group->orWhere(function ($releasedDiv) use ($divisionIds): void {
                    $releasedDiv->whereIn('target_division_id', $divisionIds)
                        ->whereNotNull('released_at');
                });
            }

            if ($originApproverWoIds !== null && $originApproverWoIds->isNotEmpty()) {
                $group->orWhereIn('id', $originApproverWoIds);
            }

            if ($user->employee_id !== null) {
                $empId = (string) $user->employee_id;
                $group->orWhereJsonContains('assigned_employees', $empId)
                    ->orWhere(function ($leaderQ) use ($empId): void {
                        $leaderQ->where('pic_leader_employee_id', $empId)
                            ->whereNotNull('released_at');
                    });

                $actorEmployee = Employee::withoutGlobalScope('tenant')
                    ->find($empId, ['id', 'tenant_id', 'department_id', 'division_id', 'banned_at']);

                if ($actorEmployee !== null
                    && ! $actorEmployee->isBanned()
                    && ($actorEmployee->department_id !== null || $actorEmployee->division_id !== null)) {
                    $group->orWhere(function ($poolQ) use ($actorEmployee): void {
                        $poolQ->where('dispatch_mode', 'team_pool')
                            ->whereNotNull('released_at')
                            ->where('target_tenant_id', $actorEmployee->tenant_id)
                            ->where(function ($unitQ) use ($actorEmployee): void {
                                if ($actorEmployee->department_id !== null) {
                                    $unitQ->where('target_department_id', $actorEmployee->department_id);
                                }
                                if ($actorEmployee->division_id !== null) {
                                    $method = $actorEmployee->department_id !== null ? 'orWhere' : 'where';
                                    $unitQ->{$method}(function ($divOnlyQ) use ($actorEmployee): void {
                                        $divOnlyQ->whereNull('target_department_id')
                                            ->where('target_division_id', $actorEmployee->division_id);
                                    });
                                }
                            });
                    });
                }
            }

            // 3A: Co-Requester yang permintaannya digabung ke WO Induk tetap bisa melihat WO Induk.
            $group->orWhereHas('mergedRequests', fn (Builder $merged) => $merged
                ->withoutGlobalScope('tenant')
                ->where('requester_user_id', $user->getKey()));

            // 2A: Departemen yang diberitahu pada kendala On-Hold (mis. Purchasing) dapat memantau WO terkait.
            if ($departmentIds->isNotEmpty()) {
                $group->orWhereHas('holds', fn (Builder $hold) => $hold
                    ->withoutGlobalScope('tenant')
                    ->whereIn('notified_department_id', $departmentIds));
            }
        });
    }

    /**
     * Apakah WO ini menggunakan mode Papan Tim / Shift (Open Team Pool).
     */
    public function isTeamPool(): bool
    {
        return $this->dispatch_mode === 'team_pool';
    }

    /**
     * Apakah WO ini terbuka di Papan Tim dan belum memiliki pelaksana aktif.
     */
    public function isUnclaimedPool(): bool
    {
        return $this->isTeamPool()
            && empty($this->assigned_employees)
            && in_array($this->status, [
                WorkOrderStatus::Assigned,
                WorkOrderStatus::InProgress,
                WorkOrderStatus::Revision,
            ], true);
    }

    /**
     * Apakah karyawan aktif (tidak dibanned) berada pada unit kerja tujuan WO ini.
     */
    public function employeeMatchesTargetUnit(Employee $employee): bool
    {
        $targetTenantId = $this->target_tenant_id ?: $this->tenant_id;

        if ($employee->tenant_id !== $targetTenantId || $employee->isBanned()) {
            return false;
        }

        if ($this->target_department_id !== null) {
            return $employee->department_id === $this->target_department_id;
        }

        if ($this->target_division_id !== null) {
            return $employee->division_id === $this->target_division_id;
        }

        return false;
    }

    /**
     * Apakah WO ini ditujukan ke Unit Bisnis berbeda dari cabang pengaju.
     */
    public function isCrossBranch(): bool
    {
        return filled($this->target_tenant_id) && $this->target_tenant_id !== $this->tenant_id;
    }

    /**
     * Label Jenis Pekerjaan efektif: menggabungkan master WorkType (termasuk
     * teks kustom apabila memilih "Lain-lain") atau fallback kolom legacy.
     */
    public function resolvedWorkTypeLabel(): ?string
    {
        $type = $this->workType;

        if ($type !== null) {
            if ($type->is_other && filled($this->damage_type)) {
                return $type->name.': '.trim((string) $this->damage_type);
            }

            return $type->name;
        }

        return filled($this->damage_type) ? trim((string) $this->damage_type) : null;
    }

    /**
     * Ringkasan unit kerja tujuan (Departemen · Divisi atau Divisi independen).
     */
    public function targetUnitLabel(): string
    {
        $dept = $this->targetDepartment?->nama_department;
        $div = $this->targetDivision?->nama_division;

        if (filled($dept) && filled($div)) {
            return "{$dept} · {$div}";
        }

        return (string) ($dept ?? $div ?? '-');
    }

    /**
     * Ringkasan klasifikasi kejadian untuk notifikasi (null untuk Operasional
     * agar pesan rutin tetap ringkas).
     */
    public function incidentSummaryLabel(): ?string
    {
        $type = $this->incident_type;

        if ($type === null || $type === WorkOrderIncidentType::Operational) {
            return null;
        }

        if ($type === WorkOrderIncidentType::Incident) {
            return 'Insiden (tanpa kerugian)';
        }

        $label = 'Accident';
        $impact = WorkOrderIncidentType::lossImpactLabel($this->loss_impact_type);

        if ($impact !== null) {
            $label .= ' — '.$impact;
        }

        if ($this->estimated_loss_amount !== null) {
            $label .= ' (Est. Rp '.number_format((float) $this->estimated_loss_amount, 0, ',', '.').')';
        }

        return $label;
    }

    /**
     * Leader pengawas lapangan (PIC koordinasi & estafet shift tanpa ikut timer teknisi).
     *
     * @return BelongsTo<Employee, $this>
     */
    public function picLeader(): BelongsTo
    {
        return $this->belongsTo(Employee::class, 'pic_leader_employee_id')
            ->withoutGlobalScope('tenant');
    }

    /**
     * Karyawan yang terakhir menyerahkan estafet shift pada WO ini.
     *
     * @return BelongsTo<Employee, $this>
     */
    public function handoverFromEmployee(): BelongsTo
    {
        return $this->belongsTo(Employee::class, 'handover_from_employee_id')
            ->withoutGlobalScope('tenant');
    }

    /**
     * URL detail WO yang aman terhadap middleware tenant penerima (mencegah
     * 403 lintas cabang saat pengguna cabang tujuan mengeklik link WA/email).
     */
    public function urlForRecipient(?User $recipient = null, ?string $fallbackTenantCode = null): string
    {
        $originCode = $this->relationLoaded('tenant')
            ? $this->tenant?->code
            : Tenant::query()->whereKey($this->tenant_id)->value('code');

        $targetCode = $this->relationLoaded('targetTenant')
            ? $this->targetTenant?->code
            : Tenant::query()->whereKey($this->target_tenant_id)->value('code');

        $chosenCode = null;

        if ($recipient !== null) {
            $homeTenantId = $recipient->resolvedHomeTenantId();

            if ($homeTenantId !== null && $homeTenantId === $this->target_tenant_id && filled($targetCode)) {
                $chosenCode = (string) $targetCode;
            } elseif ($homeTenantId !== null && $homeTenantId === $this->tenant_id && filled($originCode)) {
                $chosenCode = (string) $originCode;
            } elseif ($recipient->isSuperAdmin()) {
                $chosenCode = $fallbackTenantCode ?? $targetCode ?? $originCode;
            }
        }

        $chosenCode ??= $fallbackTenantCode ?? $originCode ?? $targetCode ?? 'hq';

        return route('work-orders.show', [
            'tenant' => $chosenCode,
            'workOrder' => $this->getKey(),
        ]);
    }

    /**
     * @return HasMany<WorkOrderEvent, $this>
     */
    public function events(): HasMany
    {
        return $this->hasMany(WorkOrderEvent::class)->withoutGlobalScope('tenant');
    }

    /**
     * Timer durasi kerja per pelaksana (ADR-0011, R16–R18).
     *
     * @return HasMany<WorkTimeLog, $this>
     */
    public function workTimeLogs(): HasMany
    {
        return $this->hasMany(WorkTimeLog::class)->withoutGlobalScope('tenant');
    }

    /**
     * @return HasMany<ExtendRequest, $this>
     */
    public function extendRequests(): HasMany
    {
        return $this->hasMany(ExtendRequest::class)->withoutGlobalScope('tenant');
    }

    /**
     * FR-2.4: detail jadwal per WO Terjadwal — dibuat saat review
     * 'schedule'; null untuk WO non-terjadwal.
     *
     * @return HasOne<WorkPlanning, $this>
     */
    public function planning(): HasOne
    {
        return $this->hasOne(WorkPlanning::class)->withoutGlobalScope('tenant');
    }

    /**
     * FR-3.1–3.3: Arsip Work Data & analitik post-mortem — dibuat otomatis
     * 1:1 saat WO closed.
     *
     * @return HasOne<WorkData, $this>
     */
    public function workData(): HasOne
    {
        return $this->hasOne(WorkData::class)->withoutGlobalScope('tenant');
    }

    /**
     * Tugas Daily Work asal apabila WO ini lahir lewat eskalasi lapangan.
     *
     * @return HasOne<DailyWork, $this>
     */
    public function sourceDailyWork(): HasOne
    {
        return $this->hasOne(DailyWork::class, 'escalated_work_order_id')->withoutGlobalScope('tenant');
    }

    /**
     * Resolve route binding for implicit model binding.
     * The route parameter is `work_order` (snake_case from resource route).
     */
    public function resolveRouteBinding($value, $field = null): ?self
    {
        if ($field === 'work_order' || $field === null) {
            return $this->where('id', $value)->first();
        }

        return parent::resolveRouteBinding($value, $field);
    }
}
