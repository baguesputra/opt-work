<?php

namespace App\Models;

use App\Models\Concerns\BelongsToTenant;
use App\WorkOrderHoldCategory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Catatan kendala / status On-Hold pada satu Work Order (1A + 2A).
 *
 * @property string $id
 * @property string $tenant_id
 * @property string $work_order_id
 * @property int|null $created_by_user_id
 * @property int|null $resolved_by_user_id
 * @property int|null $approved_by_user_id
 * @property Carbon|null $decided_at
 * @property string|null $decision_notes
 * @property WorkOrderHoldCategory $category
 * @property string $approval_status
 * @property string $reason
 * @property string|null $material_name
 * @property string|null $material_qty
 * @property string|null $pr_po_number
 * @property string|null $vendor_name
 * @property string|null $notified_department_id
 * @property string|null $blocking_work_order_id
 * @property array<string, mixed>|null $prerequisite_payload
 * @property Carbon|null $eta_date
 * @property Carbon|null $started_at
 * @property Carbon|null $resolved_at
 * @property int $duration_minutes
 * @property int $sla_business_days_shifted
 * @property string|null $resolution_notes
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 */
#[Fillable([
    'work_order_id',
    'created_by_user_id',
    'resolved_by_user_id',
    'approved_by_user_id',
    'decided_at',
    'decision_notes',
    'category',
    'approval_status',
    'reason',
    'material_name',
    'material_qty',
    'pr_po_number',
    'vendor_name',
    'notified_department_id',
    'blocking_work_order_id',
    'prerequisite_payload',
    'eta_date',
    'started_at',
    'resolved_at',
    'duration_minutes',
    'sla_business_days_shifted',
    'resolution_notes',
])]
class WorkOrderHold extends Model
{
    use BelongsToTenant, HasFactory, HasUuids;

    public const APPROVAL_PENDING = 'pending_gm';

    public const APPROVAL_APPROVED = 'approved';

    public const APPROVAL_REJECTED = 'rejected';

    protected function casts(): array
    {
        return [
            'category' => WorkOrderHoldCategory::class,
            'prerequisite_payload' => 'array',
            'eta_date' => 'date',
            'decided_at' => 'datetime',
            'started_at' => 'datetime',
            'resolved_at' => 'datetime',
            'duration_minutes' => 'integer',
            'sla_business_days_shifted' => 'integer',
        ];
    }

    public function isPendingApproval(): bool
    {
        return $this->approval_status === self::APPROVAL_PENDING && $this->resolved_at === null;
    }

    public function isApproved(): bool
    {
        return $this->approval_status === self::APPROVAL_APPROVED;
    }

    public function isRejected(): bool
    {
        return $this->approval_status === self::APPROVAL_REJECTED;
    }

    public function isActive(): bool
    {
        return $this->approval_status === self::APPROVAL_APPROVED && $this->resolved_at === null;
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function approvedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'approved_by_user_id');
    }

    /**
     * @return BelongsTo<WorkOrder, $this>
     */
    public function workOrder(): BelongsTo
    {
        return $this->belongsTo(WorkOrder::class)->withoutGlobalScope('tenant');
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function createdBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by_user_id');
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function resolvedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'resolved_by_user_id');
    }

    /**
     * @return BelongsTo<Department, $this>
     */
    public function notifiedDepartment(): BelongsTo
    {
        return $this->belongsTo(Department::class, 'notified_department_id')->withoutGlobalScope('tenant');
    }

    /**
     * @return BelongsTo<WorkOrder, $this>
     */
    public function blockingWorkOrder(): BelongsTo
    {
        return $this->belongsTo(WorkOrder::class, 'blocking_work_order_id')->withoutGlobalScope('tenant');
    }
}
