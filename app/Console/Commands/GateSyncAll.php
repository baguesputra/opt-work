<?php

namespace App\Console\Commands;

use App\Models\GateSyncLog;
use App\Models\GateSyncSetting;
use App\Services\Gate\GateEmployeeSyncService;
use App\Services\Gate\GateMasterSyncService;
use Illuminate\Console\Command;

class GateSyncAll extends Command
{
    protected $signature = 'gate:sync-all
        {--company= : Filter company_id / ID atau kode tenant}
        {--limit= : Batas jumlah baris karyawan}
        {--dry-run : Pratinjau tanpa menyimpan}
        {--source=jadwal : Sumber eksekusi (manual|jadwal)}';

    protected $description = 'Sinkronisasi penuh OptiGate: cabang, departemen, divisi, jabatan, dan karyawan';

    public function handle(GateMasterSyncService $masterSync, GateEmployeeSyncService $employeeSync): int
    {
        $dryRun = (bool) $this->option('dry-run');
        $company = $this->option('company') ? (string) $this->option('company') : null;
        $limit = $this->option('limit') ? (int) $this->option('limit') : null;
        $source = in_array($this->option('source'), ['manual', 'jadwal'], true)
            ? (string) $this->option('source')
            : 'jadwal';

        $master = $masterSync->syncMaster($company, $dryRun);
        $karyawan = $employeeSync->sync(
            $company,
            null,
            $dryRun,
            $limit,
            GateSyncSetting::current()->grace_miss_count ?? 2,
        );

        $errors = array_merge($master['gagal'], $karyawan['gagal']);

        GateSyncLog::create([
            'kind' => 'semua',
            'source' => $source,
            'scope' => GateSyncLog::makeScope([
                'company' => $company,
                'limit' => $limit,
            ]),
            'is_dry_run' => $dryRun,
            'count_cabang' => $master['cabang'],
            'count_departemen' => $master['departemen'],
            'count_divisi' => $master['divisi'],
            'count_jabatan' => $master['jabatan'],
            'count_baru' => count($karyawan['baru']),
            'count_diperbarui' => count($karyawan['diperbarui']),
            'count_dilewati' => $karyawan['dilewati'],
            'count_nonaktif' => $karyawan['nonaktif'],
            'count_gagal' => count($errors),
            'error_summary' => $errors !== [] ? implode(' | ', array_slice($errors, 0, 5)) : null,
        ]);

        $this->info(
            "Sinkronisasi selesai: {$master['cabang']} cabang, {$master['departemen']} dept, {$master['divisi']} divisi, {$master['jabatan']} jabatan; "
            .count($karyawan['baru']).' karyawan baru, '
            .count($karyawan['diperbarui']).' diperbarui, '
            .$karyawan['nonaktif'].' nonaktif.'
        );

        foreach ($errors as $err) {
            $this->error($err);
        }

        return $errors === [] ? self::SUCCESS : self::FAILURE;
    }
}
