<?php

namespace App\Services;

use App\Models\AuditEvent;
use App\Models\Tenant;
use App\Models\User;
use Illuminate\Http\RedirectResponse;
use Illuminate\Support\Facades\Auth;

/**
 * Role-aware post-login landing (one rule for every login path).
 *
 * Authorization is resolved from the user's roles/permissions per request —
 * the Spatie role pivot is never snapshotted into the session at login time,
 * so this resolver only decides WHERE a freshly authenticated user lands:
 *
 * - No active role at all  → session ended, denied ('no_role'): a login that
 *   may do nothing is not a usable session.
 * - Platform super admin   → central admin panel (unit bisnis picker).
 * - Home tenant membership → that cabang's dashboard.
 * - Role but no membership → session ended, denied ('no_tenant').
 */
class LoginLanding
{
    /**
     * End the freshly started session before bouncing to the denial page —
     * a rejected login must not stay authenticated.
     */
    public function deny(string $reason): RedirectResponse
    {
        $user = Auth::guard('web')->user();

        AuditEvent::recordSystem(
            subjectType: 'auth',
            subjectId: $reason,
            actor: $user instanceof User ? $user : null,
            action: 'auth.sso.denied',
            context: ['reason' => $reason],
            tenantId: $user instanceof User ? $user->tenant_id : null,
        );

        Auth::guard('web')->logout();

        return redirect()
            ->route('sso.gagal')
            ->with('saml.denial_reason', $reason);
    }

    public function redirect(User $user): RedirectResponse
    {
        // Platform accounts are never denied: a super admin (flag or role)
        // bypasses every gate and tenant scope, so the no-role rule does not
        // apply to it (Task 3: unrestricted access).
        if ($user->isSuperAdmin()) {
            return redirect()->route('admin.dashboard');
        }

        // hasAnyRole() with no arguments is always false in Spatie — the
        // question is whether the akun holds ANY active (non-guest) role.
        $roleNames = $user->getRoleNames();

        if ($roleNames->isEmpty()) {
            return $this->deny('no_role');
        }

        if ($roleNames->count() === 1 && $roleNames->first() === 'guest') {
            return $this->deny('guest_provisioning');
        }

        $tenant = $user->resolvedHomeTenant();

        if ($tenant === null) {
            return $this->deny('no_tenant');
        }

        if (! $tenant->is_active || $tenant->deactivated_at !== null) {
            return $this->deny('inactive');
        }

        if ($user->tenant_id !== $tenant->id) {
            $user->forceFill(['tenant_id' => $tenant->id])->save();
        }

        $tenant->makeCurrent();

        if (request()->hasSession()) {
            request()->session()->put('current_tenant_id', $tenant->id);
        }

        return redirect()->route('dashboard', ['tenant' => $tenant->code]);
    }
}
