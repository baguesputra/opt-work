<?php

namespace App\Console\Commands;

use App\Models\Tenant;
use App\Services\Gate\GateClient;
use App\Services\Gate\GateMasterSyncService;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Log;
use Throwable;

#[Signature('app:sync-divisions {--tenant= : ID tenant tujuan (default: semua tenant Optigate)}')]
#[Description('Sinkronisasi division dari Optigate Portal API per company.')]
class SyncDivisions extends Command
{
    public function handle(GateClient $gate, GateMasterSyncService $masterSync): int
    {
        if (! $gate->isConfigured()) {
            $this->error('Konfigurasi portal belum diatur. Tambahkan GATE_BASE_URL dan GATE_TOKEN di file .env.');

            return Command::FAILURE;
        }

        $tenantOpt = $this->option('tenant') ?: Tenant::current()?->id;
        $tenants = $masterSync->resolveTenants($tenantOpt ? (string) $tenantOpt : null);

        if ($tenants->isEmpty()) {
            $this->warn('Tidak ada tenant Optigate untuk disinkronkan.');

            return Command::SUCCESS;
        }

        $totalCreated = 0;
        $totalUpdated = 0;
        $totalDeactivated = 0;

        foreach ($tenants as $tenant) {
            if (blank($tenant->optigate_company_id)) {
                $this->warn("Tenant {$tenant->id} ({$tenant->name}) dilewati: tidak memiliki optigate_company_id.");

                continue;
            }

            try {
                $res = $masterSync->syncDivisionsForTenant($tenant);
                $totalCreated += $res['created'];
                $totalUpdated += $res['updated'];
                $totalDeactivated += $res['deactivated'];
            } catch (Throwable $exception) {
                $this->error("Gagal mengambil division untuk tenant {$tenant->id}: ".$exception->getMessage());
                Log::error('Optigate division sync: gagal mengambil data division.', [
                    'tenant_id' => $tenant->id,
                    'exception' => $exception,
                ]);

                return Command::FAILURE;
            }
        }

        $this->info("Sinkronisasi selesai: {$totalCreated} dibuat, {$totalUpdated} diperbarui, {$totalDeactivated} dinonaktifkan.");

        return Command::SUCCESS;
    }
}
