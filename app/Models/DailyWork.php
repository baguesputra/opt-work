<?php

namespace App\Models;

use App\Models\Concerns\BelongsToTenant;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * FR-5.3–5.4: Instance tugas harian satu karyawan pada satu tanggal —
 * gabungan template ter-materialize (source=template) dan tugas tambahan
 * (source=adhoc, FR-5.2) dengan alur submit bukti, verifikasi/revisi, dan excuse.
 *
 * @property string $id
 * @property string $tenant_id
 * @property string $employee_id
 * @property Carbon $work_date
 * @property string $title
 * @property string|null $description
 * @property string|null $location
 * @property string|null $due_time
 * @property bool $require_photo
 * @property bool $require_verification
 * @property string $status
 * @property Carbon|null $done_at
 * @property string|null $result_notes
 * @property array<int, string>|null $attachments
 * @property Carbon|null $submitted_at
 * @property int|null $verified_by
 * @property Carbon|null $verified_at
 * @property string|null $verification_notes
 * @property int|null $rejected_by
 * @property Carbon|null $rejected_at
 * @property string|null $rejection_reason
 * @property int $rejection_count
 * @property int|null $excused_by
 * @property Carbon|null $excused_at
 * @property string|null $excuse_reason
 * @property string $source
 * @property string|null $template_id
 * @property string|null $escalated_work_order_id
 * @property Carbon|null $escalated_at
 * @property int|null $escalated_by
 * @property int|null $created_by
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 */
#[Fillable([
    'employee_id',
    'work_date',
    'title',
    'description',
    'location',
    'due_time',
    'require_photo',
    'require_verification',
    'status',
    'done_at',
    'result_notes',
    'attachments',
    'submitted_at',
    'verified_by',
    'verified_at',
    'verification_notes',
    'rejected_by',
    'rejected_at',
    'rejection_reason',
    'rejection_count',
    'excused_by',
    'excused_at',
    'excuse_reason',
    'source',
    'template_id',
    'escalated_work_order_id',
    'escalated_at',
    'escalated_by',
    'created_by',
])]
class DailyWork extends Model
{
    use BelongsToTenant, HasFactory, HasUuids;

    public const SOURCE_TEMPLATE = 'template';

    public const SOURCE_ADHOC = 'adhoc';

    public const SOURCE_SELF_LOG = 'self_log';

    public const STATUS_PENDING = 'pending';

    public const STATUS_IN_PROGRESS = 'in_progress';

    public const STATUS_SUBMITTED = 'submitted';

    public const STATUS_VERIFIED = 'verified';

    public const STATUS_DONE = 'done';

    public const STATUS_REJECTED = 'rejected';

    public const STATUS_EXCUSED = 'excused';

    protected $casts = [
        'work_date' => 'date',
        'done_at' => 'datetime',
        'require_photo' => 'boolean',
        'require_verification' => 'boolean',
        'attachments' => 'array',
        'submitted_at' => 'datetime',
        'verified_at' => 'datetime',
        'rejected_at' => 'datetime',
        'rejection_count' => 'integer',
        'excused_at' => 'datetime',
        'escalated_at' => 'datetime',
    ];

    public function employee(): BelongsTo
    {
        return $this->belongsTo(Employee::class, 'employee_id');
    }

    public function template(): BelongsTo
    {
        return $this->belongsTo(DailyWorkTemplate::class, 'template_id');
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function verifier(): BelongsTo
    {
        return $this->belongsTo(User::class, 'verified_by');
    }

    public function rejecter(): BelongsTo
    {
        return $this->belongsTo(User::class, 'rejected_by');
    }

    public function excuser(): BelongsTo
    {
        return $this->belongsTo(User::class, 'excused_by');
    }

    public function escalatedWorkOrder(): BelongsTo
    {
        return $this->belongsTo(WorkOrder::class, 'escalated_work_order_id');
    }

    public function escalator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'escalated_by');
    }

    public function isCompleted(): bool
    {
        return in_array($this->status, [self::STATUS_VERIFIED, self::STATUS_DONE], true);
    }

    public function isLocked(): bool
    {
        return in_array($this->status, [self::STATUS_VERIFIED, self::STATUS_DONE, self::STATUS_EXCUSED], true);
    }

    /**
     * Date-lock anti-manipulasi: karyawan hanya dapat mengisi/mengubah tugas
     * untuk hari ini (WITA), atau kemarin sebelum jam 09:00 WITA (toleransi shift malam).
     */
    public function isEditableDate(?CarbonImmutable $now = null): bool
    {
        $tz = config('app.timezone', 'Asia/Makassar');
        $current = ($now ?? CarbonImmutable::now($tz))->setTimezone($tz);
        $today = $current->startOfDay();
        $workDay = CarbonImmutable::instance($this->work_date)->setTimezone($tz)->startOfDay();

        if ($workDay->isSameDay($today)) {
            return true;
        }

        return $workDay->isSameDay($today->subDay()) && $current->hour < 9;
    }
}
