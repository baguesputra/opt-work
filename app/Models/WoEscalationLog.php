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
 * Guard anti-dobel & audit trail pengiriman eskalasi dinamis per siklus extend.
 *
 * @property string $id
 * @property string $tenant_id
 * @property string $work_order_id
 * @property string|null $wo_escalation_rule_id
 * @property int $days_overdue_snapshot
 * @property string $rule_label_snapshot
 * @property int $extend_cycle
 * @property array<int, array<string, mixed>>|null $recipients_snapshot
 * @property bool $used_fallback
 * @property Carbon $sent_at
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 */
#[Fillable([
    'tenant_id',
    'work_order_id',
    'wo_escalation_rule_id',
    'days_overdue_snapshot',
    'rule_label_snapshot',
    'extend_cycle',
    'recipients_snapshot',
    'used_fallback',
    'sent_at',
])]
class WoEscalationLog extends Model
{
    use BelongsToTenant, HasFactory, HasUuids;

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'days_overdue_snapshot' => 'integer',
            'extend_cycle' => 'integer',
            'recipients_snapshot' => 'array',
            'used_fallback' => 'boolean',
            'sent_at' => 'datetime',
        ];
    }

    /**
     * @return BelongsTo<WorkOrder, $this>
     */
    public function workOrder(): BelongsTo
    {
        return $this->belongsTo(WorkOrder::class, 'work_order_id')
            ->withoutGlobalScope('tenant');
    }

    /**
     * @return BelongsTo<WoEscalationRule, $this>
     */
    public function rule(): BelongsTo
    {
        return $this->belongsTo(WoEscalationRule::class, 'wo_escalation_rule_id')
            ->withoutGlobalScope('tenant');
    }
}
