<?php

namespace App;

enum WorkOrderCategory: string
{
    case Normal = 'normal';

    case Accident = 'accident';

    case Owner = 'owner';

    /**
     * @return array<string, string>
     */
    public static function options(): array
    {
        return array_map(
            fn (self $category) => ['value' => $category->value, 'label' => $category->label()],
            [self::Normal, self::Owner, self::Accident],
        );
    }

    public function label(): string
    {
        return match ($this) {
            self::Normal => 'Normal',
            self::Owner => 'Prioritas Owner',
            self::Accident => 'Urgent',
        };
    }

    /**
     * Work Order Urgent wajib dieksekusi langsung — sistem tidak
     * menampilkan opsi jadwal untuk kategori ini.
     */
    public function allowsScheduling(): bool
    {
        return $this !== self::Accident;
    }

    /**
     * Urgent categories (Accident, Owner) carry the 3-business-day SLA;
     * Normal carries 6 (FR-2.1).
     */
    public function isUrgent(): bool
    {
        return $this !== self::Normal;
    }
}
