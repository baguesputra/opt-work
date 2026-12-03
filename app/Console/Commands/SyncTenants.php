<?php

namespace App\Console\Commands;

use App\Services\Gate\GateClient;
use App\Services\Gate\GateMasterSyncService;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Log;
use Throwable;

#[Signature('app:sync-tenants')]
#[Description('Sinkronisasi cabang (tenant) dari company di Optigate Portal API: buat, perbarui, nonaktifkan yang hilang, aktifkan kembali yang muncul lagi.')]
class SyncTenants extends Command
{
    public function handle(GateClient $gate, GateMasterSyncService $masterSync): int
    {
        if (! $gate->isConfigured()) {
            $this->error('Konfigurasi portal belum diatur. Tambahkan GATE_BASE_URL dan GATE_TOKEN (atau WEB_PORTAL_URL / WEB_PORTAL_TOKEN) di file .env.');

            return Command::FAILURE;
        }

        try {
            $result = $masterSync->syncTenants();
        } catch (Throwable $exception) {
            $this->error('Gagal mengambil data perusahaan dari Optigate: '.$exception->getMessage());
            Log::error('Optigate tenant sync: gagal mengambil data company.', ['exception' => $exception]);

            return Command::FAILURE;
        }

        $this->info("Sinkronisasi selesai: {$result['created']} dibuat, {$result['updated']} diperbarui, {$result['reactivated']} diaktifkan kembali, {$result['deactivated']} dinonaktifkan.");

        return Command::SUCCESS;
    }
}
