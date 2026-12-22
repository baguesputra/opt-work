<?php

namespace App\Models;

use App\Models\Concerns\BelongsToTenant;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/**
 * Jenjang eskalasi keterlambatan Work Order yang dapat diatur per cabang (H+7, H+10, H+12, dst.).
 * Karyawan penerima dapat berasal dari cabang mana saja (termasuk HQ/Direksi).
 *
 * @property string $id
 * @property string $tenant_id
 * @property int $days_overdue
 * @property string $label
 * @property bool $include_target_hod
 * @property bool $is_active
 * @property int $sort_order
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 */
#[Fillable([
    'tenant_id',
    'days_overdue',
    'label',
    'include_target_hod',
    'is_active',
    'sort_order',
])]
class WoEscalationRule extends Model
{
    use BelongsToTenant, HasFactory, HasUuids;

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'days_overdue' => 'integer',
            'include_target_hod' => 'boolean',
            'is_active' => 'boolean',
            'sort_order' => 'integer',
        ];
    }

    /**
     * @return BelongsTo<Tenant, $this>
     */
    public function tenant(): BelongsTo
    {
        return $this->belongsTo(Tenant::class, 'tenant_id');
    }

    /**
     * Karyawan penerima lintas cabang — sengaja bypass scope tenant agar
     * pejabat HQ/cabang lain selalu ikut ter-resolve di mana pun aturan dievaluasi.
     *
     * @return BelongsToMany<Employee, $this>
     */
    public function employees(): BelongsToMany
    {
        return $this->belongsToMany(
            Employee::class,
            'wo_escalation_rule_employees',
            'wo_escalation_rule_id',
            'employee_id',
        )
            ->withoutGlobalScope('tenant')
            ->withTimestamps();
    }

    /**
     * @return HasMany<WoEscalationLog, $this>
     */
    public function logs(): HasMany
    {
        return $this->hasMany(WoEscalationLog::class, 'wo_escalation_rule_id');
    }

    /**
     * @param  Builder<self>  $query
     * @return Builder<self>
     */
    public function scopeOrdered(Builder $query): Builder
    {
        return $query->orderBy('days_overdue')->orderBy('sort_order');
    }

    /**
     * Buat 3 jenjang default (H+7, H+10, H+12) hanya bila cabang belum punya aturan sama sekali.
     */
    public static function ensureDefaultsForTenant(Tenant $tenant): void
    {
        $exists = static::withoutGlobalScope('tenant')
            ->where('tenant_id', $tenant->getKey())
            ->exists();

        if ($exists) {
            return;
        }

        $defaults = [
            [
                'days_overdue' => 7,
                'label' => 'Manager Cabang',
                'include_target_hod' => false,
                'sort_order' => 10,
            ],
            [
                'days_overdue' => 10,
                'label' => 'Direktur',
                'include_target_hod' => false,
                'sort_order' => 20,
            ],
            [
                'days_overdue' => 12,
                'label' => 'Direktur',
                'include_target_hod' => false,
                'sort_order' => 30,
            ],
        ];

        foreach ($defaults as $row) {
            static::withoutGlobalScope('tenant')->firstOrCreate(
                [
                    'tenant_id' => $tenant->getKey(),
                    'days_overdue' => $row['days_overdue'],
                ],
                [
                    'label' => $row['label'],
                    'include_target_hod' => $row['include_target_hod'],
                    'is_active' => true,
                    'sort_order' => $row['sort_order'],
                ],
            );
        }
    }
}
