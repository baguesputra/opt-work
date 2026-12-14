<?php

namespace App\Console\Commands;

use App\Models\GateSyncLog;
use App\Models\GateSyncSetting;
use App\Services\Gate\GateEmployeeSyncService;
use Illuminate\Console\Command;

class GateSyncEmployees extends Command
{
    protected $signature = 'gate:sync-employees
        {--company= : Filter company_id / ID atau kode tenant}
        {--department= : Filter department_id OptiGate}
        {--limit= : Batas jumlah baris karyawan}
        {--dry-run : Pratinjau tanpa menyimpan}
        {--source=jadwal : Sumber eksekusi (manual|jadwal)}';

    protected $description = 'Sinkronisasi karyawan dari OptiGate ke tabel employees & auto-provisi akun SSO tertaut';

    public function handle(GateEmployeeSyncService $employeeSync): int
    {
        $dryRun = (bool) $this->option('dry-run');
        $company = $this->option('company') ? (string) $this->option('company') : null;
        $department = $this->option('department') ? (string) $this->option('department') : null;
        $limit = $this->option('limit') ? (int) $this->option('limit') : null;
        $source = in_array($this->option('source'), ['manual', 'jadwal'], true)
            ? (string) $this->option('source')
            : 'jadwal';

        if (! $dryRun && ! GateSyncLog::whereIn('kind', ['master', 'semua'])->where('is_dry_run', false)->exists()) {
            $this->call('gate:sync-master', ['--company' => $company, '--source' => $source]);
        }

        $hasil = $employeeSync->sync(
            $company,
            $department,
            $dryRun,
            $limit,
            GateSyncSetting::current()->grace_miss_count ?? 2,
        );

        GateSyncLog::create([
            'kind' => 'karyawan',
            'source' => $source,
            'scope' => GateSyncLog::makeScope([
                'company' => $company,
                'department' => $department,
                'limit' => $limit,
            ]),
            'is_dry_run' => $dryRun,
            'count_baru' => count($hasil['baru']),
            'count_diperbarui' => count($hasil['diperbarui']),
            'count_dilewati' => $hasil['dilewati'],
            'count_nonaktif' => $hasil['nonaktif'],
            'count_gagal' => count($hasil['gagal']),
            'error_summary' => $hasil['gagal'] !== [] ? implode(' | ', array_slice($hasil['gagal'], 0, 5)) : null,
        ]);

        $this->info(
            'Karyawan selesai: '
            .count($hasil['baru']).' baru, '
            .count($hasil['diperbarui']).' diperbarui, '
            .$hasil['dilewati'].' dilewati, '
            .$hasil['nonaktif'].' nonaktif, '
            .count($hasil['gagal']).' gagal.'
        );

        foreach ($hasil['gagal'] as $err) {
            $this->error($err);
        }

        return $hasil['gagal'] === [] ? self::SUCCESS : self::FAILURE;
    }
}
