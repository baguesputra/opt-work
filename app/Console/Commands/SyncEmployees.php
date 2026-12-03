<?php

namespace App\Console\Commands;

use App\Models\Tenant;
use App\Services\Gate\GateClient;
use App\Services\Gate\GateEmployeeSyncService;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Log;
use Throwable;

#[Signature('app:sync-employees {--tenant= : ID tenant tujuan (default: tenant aktif)}')]
#[Description('Auto-sync employees data from Optigate Portal API to local database')]
class SyncEmployees extends Command
{
    public function handle(GateClient $gate, GateEmployeeSyncService $employeeSync): int
    {
        if (! $gate->isConfigured()) {
            $this->error('Konfigurasi portal belum diatur. Tambahkan GATE_BASE_URL dan GATE_TOKEN di file .env.');

            return Command::FAILURE;
        }

        $tenantId = $this->option('tenant') ?: Tenant::current()?->id;

        if (! $tenantId) {
            $this->error('Tidak ada tenant aktif. Gunakan --tenant=<id> atau aktifkan tenant terlebih dahulu.');

            return Command::FAILURE;
        }

        $tenant = Tenant::query()->find($tenantId);

        if (! $tenant) {
            $this->error("Tenant {$tenantId} tidak ditemukan.");

            return Command::FAILURE;
        }

        if (blank($tenant->optigate_company_id)) {
            $this->error('Tenant tidak memiliki optigate_company_id — tarik per company agar karyawan tidak tercampur antar cabang.');

            return Command::FAILURE;
        }

        $this->info("Memulai sinkronisasi employee untuk tenant {$tenantId}...");

        try {
            $res = $employeeSync->sync((string) $tenant->id);
        } catch (Throwable $th) {
            $errorMsg = 'Exception API Employee: '.$th->getMessage();
            $this->error($errorMsg);
            Log::error($errorMsg);

            return Command::FAILURE;
        }

        if ($res['gagal'] !== []) {
            foreach ($res['gagal'] as $err) {
                $this->error($err);
            }

            return Command::FAILURE;
        }

        $count = count($res['baru']) + count($res['diperbarui']);
        $this->info("Sinkronisasi selesai! {$count} data berhasil diproses ({$res['nonaktif']} nonaktif).");

        return Command::SUCCESS;
    }
}
