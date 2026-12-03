<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class GateSyncLog extends Model
{
    protected $fillable = [
        'kind',
        'source',
        'scope',
        'is_dry_run',
        'count_cabang',
        'count_departemen',
        'count_divisi',
        'count_jabatan',
        'count_baru',
        'count_diperbarui',
        'count_dilewati',
        'count_nonaktif',
        'count_gagal',
        'error_summary',
        'user_id',
    ];

    protected function casts(): array
    {
        return [
            'is_dry_run' => 'boolean',
        ];
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /**
     * @param  array<string, mixed>  $filter
     */
    public static function makeScope(array $filter): ?string
    {
        $scope = collect($filter)
            ->filter(fn ($value) => $value !== null && $value !== '')
            ->map(fn ($value, $key) => "{$key}={$value}")
            ->implode(', ');

        return $scope !== '' ? $scope : null;
    }
}
