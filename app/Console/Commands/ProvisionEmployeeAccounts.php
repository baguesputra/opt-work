<?php

namespace App\Console\Commands;

use App\Models\Employee;
use App\Models\Tenant;
use App\Services\Gate\GateEmployeeSyncService;
use Illuminate\Console\Command;

class ProvisionEmployeeAccounts extends Command
{
    protected $signature = 'app:provision-employee-accounts
        {--tenant= : Filter ID atau kode tenant}
        {--dry-run : Pratinjau tanpa menulis}';

    protected $description = 'Buat akun SSO tertaut (role default karyawan, password acak) untuk karyawan yang belum memiliki akun';

    public function handle(GateEmployeeSyncService $employeeSync): int
    {
        $tenantOption = $this->option('tenant');
        $tenant = null;

        if (filled($tenantOption)) {
            $tenant = Tenant::query()
                ->where('id', (string) $tenantOption)
                ->orWhere('code', (string) $tenantOption)
                ->first();

            if (! $tenant) {
                $this->error("Tenant '{$tenantOption}' tidak ditemukan.");

                return self::FAILURE;
            }
        }

        $dryRun = (bool) $this->option('dry-run');

        $employees = Employee::withoutGlobalScopes()
            ->when($tenant !== null, fn ($query) => $query->where('tenant_id', $tenant->id))
            ->whereNotNull('email')
            ->where('email', '!=', '')
            ->whereDoesntHave('user')
            ->orderBy('nama_employee')
            ->get();

        if ($dryRun) {
            $scope = $tenant ? "cabang {$tenant->code}" : 'semua cabang';
            $this->info("[Dry-Run] Ditemukan {$employees->count()} karyawan ber-email di {$scope} yang belum memiliki akun.");

            return self::SUCCESS;
        }

        $counts = [
            'created' => 0,
            'linked' => 0,
            'updated' => 0,
            'skipped' => 0,
            'failed' => 0,
        ];

        foreach ($employees as $employee) {
            try {
                $result = $employeeSync->provisionUserForEmployee($employee);
                $status = $result['status'] ?? 'skipped';
                $counts[$status] = ($counts[$status] ?? 0) + 1;
            } catch (\Throwable $e) {
                report($e);
                $counts['failed']++;
                $this->error("Gagal memproses {$employee->nama_employee} ({$employee->email}): {$e->getMessage()}");
            }
        }

        $this->info(sprintf(
            'Provisi akun selesai: %d dibuat, %d ditautkan, %d diperbarui, %d dilewati, %d gagal.',
            $counts['created'],
            $counts['linked'],
            $counts['updated'],
            $counts['skipped'],
            $counts['failed'],
        ));

        return $counts['failed'] === 0 ? self::SUCCESS : self::FAILURE;
    }
}
