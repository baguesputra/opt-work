<?php

namespace App\Console\Commands;

use App\Models\User;
use App\Services\Gate\GateEmployeeSyncService;
use App\Services\Gate\GateMasterSyncService;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Artisan;
use Spatie\Permission\Models\Role;

#[Signature('app:sync-tenant-data {--tenant= : ID atau kode tenant (default: semua tenant)}')]
#[Description('Sinkronisasi data tenant: departments, divisions, positions, employees, lalu resolusi HOD.')]
class SyncTenantData extends Command
{
    public function handle(GateMasterSyncService $masterSync, GateEmployeeSyncService $employeeSync): int
    {
        $tenantKey = $this->option('tenant') ? (string) $this->option('tenant') : null;
        $tenants = $masterSync->resolveTenants($tenantKey);

        if ($tenants->isEmpty()) {
            $this->warn('Tidak ada tenant ditemukan.');

            return self::SUCCESS;
        }

        $errors = [];

        foreach ($tenants as $tenant) {
            $this->info("Memproses tenant {$tenant->code} ({$tenant->name})");

            $master = $masterSync->syncMaster($tenant->id, false, false);
            $karyawan = $employeeSync->sync($tenant->id);

            $errors = array_merge($errors, $master['gagal'], $karyawan['gagal']);
        }

        if (class_exists('Database\\Seeders\\RoleAndPermissionSeeder')) {
            Artisan::call('db:seed', ['--class' => 'Database\\Seeders\\RoleAndPermissionSeeder']);
        }

        $email = config('auth.super_admin_email');
        if ($email) {
            $user = User::whereRaw('LOWER(email)=LOWER(?)', [$email])->first();

            if ($user) {
                $role = Role::where('name', 'super_admin')->first();

                if ($role) {
                    $user->syncRoles([$role]);
                    $this->info("Menetapkan role super_admin untuk {$email}");
                }
            } else {
                $this->warn("User superadmin dengan email {$email} tidak ditemukan.");
            }
        }

        if ($errors !== []) {
            foreach ($errors as $error) {
                $this->error($error);
            }

            return self::FAILURE;
        }

        $this->info('Sinkronisasi tenant data selesai.');

        return self::SUCCESS;
    }
}
