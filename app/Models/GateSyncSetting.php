<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class GateSyncSetting extends Model
{
    protected $fillable = [
        'schedule_enabled',
        'karyawan_interval_minutes',
        'master_daily_at',
        'jit_enabled',
        'grace_miss_count',
    ];

    protected static ?self $memo = null;

    protected function casts(): array
    {
        return [
            'schedule_enabled' => 'boolean',
            'jit_enabled' => 'boolean',
            'karyawan_interval_minutes' => 'integer',
            'grace_miss_count' => 'integer',
        ];
    }

    public static function current(): self
    {
        if (static::$memo && static::$memo->exists) {
            return static::$memo;
        }

        try {
            return static::$memo ??= static::first() ?? new static(self::defaults());
        } catch (\Throwable) {
            return new static(self::defaults());
        }
    }

    /**
     * @param  array<string, mixed>  $attrs
     */
    public static function saveSettings(array $attrs): self
    {
        $model = static::first();

        if ($model) {
            $model->update($attrs);
        } else {
            $model = static::create($attrs);
        }

        static::$memo = $model->fresh();

        return static::$memo;
    }

    public static function resetMemo(): void
    {
        static::$memo = null;
    }

    /**
     * @return array<string, mixed>
     */
    public static function defaults(): array
    {
        return [
            'schedule_enabled' => true,
            'karyawan_interval_minutes' => 15,
            'master_daily_at' => '02:00',
            'jit_enabled' => true,
            'grace_miss_count' => 2,
        ];
    }
}
