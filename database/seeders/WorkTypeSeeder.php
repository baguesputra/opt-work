<?php

namespace Database\Seeders;

use App\Models\WorkType;
use Illuminate\Database\Seeder;

class WorkTypeSeeder extends Seeder
{
    /**
     * Master default Jenis Pekerjaan (global lintas Unit Bisnis).
     * Idempoten melalui updateOrCreate berdasarkan `code`.
     *
     * @var array<int, array{code: string, name: string, description: string, sort_order: int, is_other: bool}>
     */
    public const DEFAULTS = [
        [
            'code' => 'sipil',
            'name' => 'Sipil',
            'description' => 'Pekerjaan struktur, bangunan, keramik, cat, plafon, dan area fisik.',
            'sort_order' => 10,
            'is_other' => false,
        ],
        [
            'code' => 'electrical',
            'name' => 'Electrical',
            'description' => 'Instalasi listrik, panel, penerangan, genset, dan kelistrikan.',
            'sort_order' => 20,
            'is_other' => false,
        ],
        [
            'code' => 'mechanical',
            'name' => 'Mechanical',
            'description' => 'Sistem AC/HVAC, chiller, pompa mekanik, dan mesin operasional.',
            'sort_order' => 30,
            'is_other' => false,
        ],
        [
            'code' => 'plumbing',
            'name' => 'Plumbing',
            'description' => 'Instalasi air bersih, saluran pembuangan, sanitasi, dan pipa.',
            'sort_order' => 40,
            'is_other' => false,
        ],
        [
            'code' => 'transportasi',
            'name' => 'Transportasi',
            'description' => 'Lift, eskalator, travelator, dan fasilitas transportasi vertikal gedung.',
            'sort_order' => 50,
            'is_other' => false,
        ],
        [
            'code' => 'it_jaringan',
            'name' => 'IT / Jaringan',
            'description' => 'Jaringan internet, Wi-Fi, CCTV, printer, komputer, dan perangkat lunak.',
            'sort_order' => 60,
            'is_other' => false,
        ],
        [
            'code' => 'lain_lain',
            'name' => 'Lain-lain',
            'description' => 'Jenis pekerjaan khusus di luar kategori standar (isi keterangan manual).',
            'sort_order' => 99,
            'is_other' => true,
        ],
    ];

    public function run(): void
    {
        foreach (self::DEFAULTS as $item) {
            WorkType::query()->updateOrCreate(
                ['code' => $item['code']],
                [
                    'name' => $item['name'],
                    'description' => $item['description'],
                    'sort_order' => $item['sort_order'],
                    'is_other' => $item['is_other'],
                    'is_active' => true,
                ],
            );
        }
    }
}
