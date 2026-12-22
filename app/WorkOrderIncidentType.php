<?php

namespace App;

/**
 * Klasifikasi sifat kejadian & dampak kerugian Work Order (terpisah dari Tipe Prioritas).
 */
enum WorkOrderIncidentType: string
{
    case Operational = 'operational';

    case Incident = 'incident';

    case Accident = 'accident';

    /**
     * @return list<array{value: string, label: string, description: string}>
     */
    public static function options(): array
    {
        return array_map(
            fn (self $type) => [
                'value' => $type->value,
                'label' => $type->label(),
                'description' => $type->description(),
            ],
            [self::Operational, self::Incident, self::Accident],
        );
    }

    /**
     * @return list<array{value: string, label: string}>
     */
    public static function lossImpactOptions(): array
    {
        return [
            ['value' => 'asset_damage', 'label' => 'Kerusakan Aset / Fasilitas'],
            ['value' => 'financial_tenant', 'label' => 'Kerugian Finansial / Tenant'],
            ['value' => 'safety_injury', 'label' => 'Keselamatan / Cedera'],
            ['value' => 'service_downtime', 'label' => 'Gangguan Layanan / Downtime'],
            ['value' => 'other', 'label' => 'Dampak Kerugian Lainnya'],
        ];
    }

    /**
     * @return list<string>
     */
    public static function lossImpactValues(): array
    {
        return array_column(self::lossImpactOptions(), 'value');
    }

    public static function lossImpactLabel(?string $value): ?string
    {
        if ($value === null || trim($value) === '') {
            return null;
        }

        foreach (self::lossImpactOptions() as $option) {
            if ($option['value'] === $value) {
                return $option['label'];
            }
        }

        return null;
    }

    public function label(): string
    {
        return match ($this) {
            self::Operational => 'Operasional',
            self::Incident => 'Insiden',
            self::Accident => 'Accident',
        };
    }

    public function description(): string
    {
        return match ($this) {
            self::Operational => 'Pekerjaan rutin atau permintaan layanan normal.',
            self::Incident => 'Kejadian tidak terduga / hampir celaka — tidak menimbulkan kerugian.',
            self::Accident => 'Kejadian yang menimbulkan kerugian (aset, finansial, layanan, atau cedera).',
        };
    }
}
