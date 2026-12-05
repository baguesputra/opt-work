<?php

namespace App\Console\Commands;

use App\Models\Tenant;
use App\Services\DailyWorkService;
use Carbon\CarbonImmutable;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;

#[Signature('app:materialize-daily-work {--date= : Tanggal Y-m-d (default hari ini WITA)} {--tenant= : Kode cabang spesifik (opsional)}')]
#[Description('Materialisasi tugas rutin harian aktif untuk seluruh cabang aktif agar KPI harian bebas bias.')]
class MaterializeDailyWork extends Command
{
    public function handle(DailyWorkService $dailyWorkService): int
    {
        $tz = config('app.timezone', 'Asia/Makassar');
        $dateOption = $this->option('date');

        try {
            $date = filled($dateOption)
                ? CarbonImmutable::createFromFormat('Y-m-d', (string) $dateOption, $tz)->startOfDay()
                : CarbonImmutable::today($tz)->startOfDay();
        } catch (\Throwable) {
            $this->error('Format --date harus YYYY-MM-DD.');

            return Command::FAILURE;
        }

        $tenantCode = $this->option('tenant');

        $tenants = Tenant::query()
            ->where('is_active', true)
            ->when(filled($tenantCode), fn ($query) => $query->where('code', (string) $tenantCode))
            ->get();

        if ($tenants->isEmpty()) {
            $this->warn('Tidak ada cabang aktif yang cocok.');

            return Command::SUCCESS;
        }

        $previousTenant = Tenant::current();
        $totalCreated = 0;

        try {
            foreach ($tenants as $tenant) {
                $tenant->makeCurrent();

                $created = $dailyWorkService->materializeForTenant($date);
                $totalCreated += $created;
                $this->line("[{$tenant->code}] {$created} tugas harian baru dibuat untuk {$date->toDateString()}.");
            }
        } finally {
            if ($previousTenant !== null) {
                $previousTenant->makeCurrent();
            } else {
                Tenant::forgetCurrent();
            }
        }

        $this->info("Selesai: total {$totalCreated} instance tugas harian dibuat.");

        return Command::SUCCESS;
    }
}
