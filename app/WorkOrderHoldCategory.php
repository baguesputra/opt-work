<?php

namespace App;

enum WorkOrderHoldCategory: string
{
    case WaitingMaterial = 'waiting_material';

    case WaitingOtherDept = 'waiting_other_dept';

    case WaitingVendor = 'waiting_vendor';

    case WaitingAccessOther = 'waiting_access_other';

    public function label(): string
    {
        return match ($this) {
            self::WaitingMaterial => 'Menunggu Barang / Purchasing',
            self::WaitingOtherDept => 'Menunggu Pekerjaan Dept Lain',
            self::WaitingVendor => 'Menunggu Vendor / Pihak Ketiga',
            self::WaitingAccessOther => 'Menunggu Akses Area / Lainnya',
        };
    }

    /**
     * @return list<array{value: string, label: string}>
     */
    public static function options(): array
    {
        return array_map(
            fn (self $category): array => [
                'value' => $category->value,
                'label' => $category->label(),
            ],
            self::cases(),
        );
    }
}
