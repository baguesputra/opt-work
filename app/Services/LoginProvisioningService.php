<?php

namespace App\Services;

use App\Models\Employee;
use App\Models\Role;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

/**
 * Role bootstrap at SSO login (ADR-0006 + opsi 1A OptiGate auto-provisioning).
 */
class LoginProvisioningService
{
    private const SUPER_ADMIN_ROLE = 'super_admin';

    private const EMPLOYEE_DEFAULT_ROLE = 'karyawan';

    private const GUEST_ROLE = 'guest';

    public function provision(User $user, bool $assignEmployeeDefaultRole = false): void
    {
        DB::transaction(function () use ($user, $assignEmployeeDefaultRole): void {
            $this->ensurePlatformSuperAdmin($user);
            $this->ensureDefaultRole($user, $assignEmployeeDefaultRole);
        });

        $user->refresh();
    }

    private function ensurePlatformSuperAdmin(User $user): void
    {
        if (! $this->isPlatformAccount($user->email)) {
            return;
        }

        Role::firstOrCreate([
            'name' => self::SUPER_ADMIN_ROLE,
            'guard_name' => 'web',
        ]);

        $user->assignRole(self::SUPER_ADMIN_ROLE);

        if (! $user->is_super_admin) {
            $user->forceFill(['is_super_admin' => true])->save();
        }

        if ($user->employee_id !== null) {
            return;
        }

        $employee = Employee::withEmailAnyTenant($user->email);

        if ($employee !== null) {
            $user->forceFill(['employee_id' => $employee->getKey()])->save();
        }
    }

    private function ensureDefaultRole(User $user, bool $assignEmployeeDefaultRole): void
    {
        if ($this->isPlatformAccount($user->email)) {
            return;
        }

        if ($user->isSuperAdmin() || $user->roles()->exists()) {
            return;
        }

        // Opsi 1A: karyawan Gate aktif yang ter-link otomatis mendapat role `karyawan`.
        if ($assignEmployeeDefaultRole && $user->employee_id !== null) {
            if (Role::where('name', self::EMPLOYEE_DEFAULT_ROLE)->where('guard_name', 'web')->exists()) {
                $user->assignRole(self::EMPLOYEE_DEFAULT_ROLE);

                return;
            }
        }

        // Akun tanpa link karyawan (atau bila role karyawan belum di-seed) tetap fail-closed ke `guest`.
        if (! Role::where('name', self::GUEST_ROLE)->where('guard_name', 'web')->exists()) {
            Log::critical('Login provisioning: the guest role is missing — run db:seed.', [
                'user_id' => $user->getKey(),
            ]);

            return;
        }

        $user->assignRole(self::GUEST_ROLE);
    }

    private function isPlatformAccount(string $email): bool
    {
        $configured = config('auth.super_admin_email');

        return is_string($configured)
            && $configured !== ''
            && strcasecmp($configured, $email) === 0;
    }
}
