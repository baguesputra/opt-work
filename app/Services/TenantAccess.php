<?php

namespace App\Services;

use App\Models\Tenant;
use App\Models\User;
use Illuminate\Database\Eloquent\Collection;

class TenantAccess
{
    public function canOperate(User $user, ?string $tenantId): bool
    {
        if (! $tenantId) {
            return false;
        }

        if ($user->isSuperAdmin()) {
            return true;
        }

        // tenantId can be either the ULID (from session/user) or code (from route)
        // Resolve to ULID for comparison
        $tenant = Tenant::where('id', $tenantId)->first()
            ?? Tenant::whereCode($tenantId)->first();

        if (! $tenant) {
            return false;
        }

        $homeTenantId = $user->resolvedHomeTenantId();

        return $homeTenantId !== null && $homeTenantId === $tenant->id;
    }

    public function operableTenants(User $user): Collection
    {
        if ($user->isSuperAdmin()) {
            return Tenant::query()->get();
        }

        $homeTenantId = $user->resolvedHomeTenantId();

        if (! $homeTenantId) {
            return Tenant::query()->whereRaw('1 = 0')->get();
        }

        return Tenant::query()->where('id', $homeTenantId)->get();
    }

    public function canManageTenants(User $user): bool
    {
        return $user->isSuperAdmin();
    }
}
