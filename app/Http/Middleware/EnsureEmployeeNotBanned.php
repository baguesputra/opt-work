<?php

namespace App\Http\Middleware;

use App\Models\Employee;
use App\Models\User;
use App\Services\LoginLanding;
use Closure;
use Illuminate\Http\Request;

/**
 * Q7 ban & active-status enforcement: a banned or deactivated user/karyawan
 * gets no usable session anywhere in the portal.
 */
class EnsureEmployeeNotBanned
{
    public function __construct(protected LoginLanding $landing) {}

    public function handle(Request $request, Closure $next): mixed
    {
        $user = $request->user();

        if ($user === null || $user->isSuperAdmin()) {
            return $next($request);
        }

        if ($user->is_active === false) {
            return $this->landing->deny('inactive_account');
        }

        $state = $this->employeeBlockReason($user);

        if ($state !== null) {
            return $this->landing->deny($state);
        }

        return $next($request);
    }

    protected function employeeBlockReason(User $user): ?string
    {
        if ($user->employee_id !== null) {
            $linked = Employee::withoutGlobalScope('tenant')
                ->whereKey($user->employee_id)
                ->first();

            if ($linked !== null) {
                if ($linked->isBanned()) {
                    return 'banned';
                }

                if ($linked->is_active === false) {
                    return 'inactive_account';
                }

                return null;
            }
        }

        $sameEmail = Employee::query()
            ->whereRaw('LOWER(email) = LOWER(?)', [$user->email])
            ->first();

        if ($sameEmail === null) {
            return null;
        }

        if ($sameEmail->isBanned()) {
            return 'banned';
        }

        if ($sameEmail->is_active === false) {
            return 'inactive_account';
        }

        return null;
    }
}
