<?php

namespace App\Console\Commands;

use App\Models\Employee;
use App\Models\Tenant;
use App\Services\StructuralAuthorityResolver;
use Illuminate\Console\Command;

class SyncStructuralRoles extends Command
{
    protected $signature = 'app:sync-structural-roles
        {--tenant= : Filter ID atau kode tenant}
        {--dry-run : Pratinjau tanpa menulis}';

    protected $description = 'Sinkronkan role dasar (hod, team_leader, staf_admin_dept) dari struktur jabatan OptiGate secara non-destruktif';

    public function handle(StructuralAuthorityResolver $resolver): int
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
            ->with('user')
            ->when($tenant !== null, fn ($q) => $q->where('tenant_id', $tenant->id))
            ->where('is_active', true)
            ->whereNull('banned_at')
            ->whereHas('user')
            ->orderBy('nama_employee')
            ->get();

        $counts = [
            'hod' => 0,
            'team_leader' => 0,
            'staf_admin_dept' => 0,
            'updated' => 0,
            'skipped_override' => 0,
        ];

        foreach ($employees as $employee) {
            $user = $employee->user;
            if (! $user || $user->isSuperAdmin() || $user->is_active === false) {
                continue;
            }

            if ($resolver->hasManualRoleOverride($employee)) {
                $counts['skipped_override']++;

                continue;
            }

            if ($dryRun) {
                $inferred = $resolver->inferStructuralRoles($employee);
                $missing = array_values(array_filter(
                    $inferred,
                    fn (string $role) => ! $user->hasRole($role),
                ));

                if ($missing !== []) {
                    $counts['updated']++;
                    foreach ($missing as $role) {
                        $counts[$role] = ($counts[$role] ?? 0) + 1;
                    }
                    $this->line(sprintf(
                        '  [dry-run] %s (%s) -> +%s',
                        $employee->nama_employee,
                        $employee->nik_employee ?? '-',
                        implode(', ', $missing),
                    ));
                }

                continue;
            }

            $added = $resolver->syncStructuralRolesForUser($user, $employee);
            if ($added !== []) {
                $counts['updated']++;
                foreach ($added as $role) {
                    $counts[$role] = ($counts[$role] ?? 0) + 1;
                }
            }
        }

        $prefix = $dryRun ? '[Dry-Run] ' : '';
        $this->info(sprintf(
            '%sSync role struktural selesai: %d akun diperbarui (hod: %d, team_leader: %d, staf_admin_dept: %d, dilewati manual override: %d).',
            $prefix,
            $counts['updated'],
            $counts['hod'],
            $counts['team_leader'],
            $counts['staf_admin_dept'],
            $counts['skipped_override'],
        ));

        return self::SUCCESS;
    }
}
