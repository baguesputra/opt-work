<?php

namespace App\Models;

use App\Models\Concerns\BelongsToTenant;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Histori pengerjaan per sesi / shift pada satu Work Order (3A).
 *
 * @property string $id
 * @property string $tenant_id
 * @property string $work_order_id
 * @property string|null $employee_id
 * @property int|null $user_id
 * @property Carbon $work_date
 * @property string|null $shift_label
 * @property string $entry_type
 * @property Carbon|null $started_at
 * @property Carbon|null $ended_at
 * @property int $duration_minutes
 * @property int|null $progress_percent
 * @property string $summary
 * @property string|null $handover_notes
 * @property array<int, string>|null $photos
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 */
#[Fillable([
    'work_order_id',
    'employee_id',
    'user_id',
    'work_date',
    'shift_label',
    'entry_type',
    'started_at',
    'ended_at',
    'duration_minutes',
    'progress_percent',
    'summary',
    'handover_notes',
    'photos',
])]
class WorkOrderWorkLog extends Model
{
    use BelongsToTenant, HasFactory, HasUuids;

    protected function casts(): array
    {
        return [
            'work_date' => 'date',
            'started_at' => 'datetime',
            'ended_at' => 'datetime',
            'duration_minutes' => 'integer',
            'progress_percent' => 'integer',
            'photos' => 'array',
        ];
    }

    /**
     * @return BelongsTo<WorkOrder, $this>
     */
    public function workOrder(): BelongsTo
    {
        return $this->belongsTo(WorkOrder::class)->withoutGlobalScope('tenant');
    }

    /**
     * @return BelongsTo<Employee, $this>
     */
    public function employee(): BelongsTo
    {
        return $this->belongsTo(Employee::class)->withoutGlobalScope('tenant');
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
