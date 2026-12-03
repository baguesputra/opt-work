<?php

namespace App\Console\Commands;

use App\Models\GateSyncLog;
use App\Services\Gate\GateMasterSyncService;
use Illuminate\Console\Command;

class GateSyncMaster extends Command
{
    protected $signature = 'gate:sync-master
        {--company= : Filter company_id / ID atau kode tenant}
        {--dry-run : Pratinjau tanpa menyimpan}
        {--source=jadwal : Sumber eksekusi (manual|jadwal)}';

    protected $description = 'Sinkronisasi cabang dan master organisasi OptiGate (departemen, divisi, jabatan)';

    public function handle(GateMasterSyncService $masterSync): int
    {
        $dryRun = (bool) $this->option('dry-run');
        $company = $this->option('company') ? (string) $this->option('company') : null;
        $source = in_array($this->option('source'), ['manual', 'jadwal'], true)
            ? (string) $this->option('source')
            : 'jadwal';

        $hasil = $masterSync->syncMaster($company, $dryRun);

        GateSyncLog::create([
            'kind' => 'master',
            'source' => $source,
            'scope' => GateSyncLog::makeScope(['company' => $company]),
            'is_dry_run' => $dryRun,
            'count_cabang' => $hasil['cabang'],
            'count_departemen' => $hasil['departemen'],
            'count_divisi' => $hasil['divisi'],
            'count_jabatan' => $hasil['jabatan'],
            'count_gagal' => count($hasil['gagal']),
            'error_summary' => $hasil['gagal'] !== [] ? implode(' | ', array_slice($hasil['gagal'], 0, 5)) : null,
        ]);

        $this->info("Master selesai: {$hasil['cabang']} cabang, {$hasil['departemen']} departemen, {$hasil['divisi']} divisi, {$hasil['jabatan']} jabatan.");

        foreach ($hasil['gagal'] as $err) {
            $this->error($err);
        }

        return $hasil['gagal'] === [] ? self::SUCCESS : self::FAILURE;
    }
}
