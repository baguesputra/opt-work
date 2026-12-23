<?php

namespace App\Http\Controllers;

use App\Http\Requests\Role\StoreRoleRequest;
use App\Http\Requests\Role\UpdateRoleRequest;
use App\Models\AuditEvent;
use App\Models\Role;
use App\Models\User;
use Illuminate\Contracts\Database\Eloquent\Builder;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;
use Spatie\Permission\Models\Permission;

/**
 * Hak Akses — Peran (roles). Global surface at /hak-akses, outside the
 * {tenant} prefix; every action is permission-gated (ADR-0004). System roles
 * cannot be renamed or deleted, and the super_admin role's permissions are
 * locked because its Gate bypass makes them decorative.
 */
class RoleController extends Controller
{
    private const PROTECTED_SELF_PERMISSIONS = ['role.read', 'role.update'];

    public function index(Request $request): Response
    {
        Gate::authorize('role.read');

        $search = $request->string('search')->trim()->toString();
        $sort = $request->string('sort')->toString();

        [$sortColumn, $sortDirection] = match ($sort) {
            'name' => ['name', 'asc'],
            '-name' => ['name', 'desc'],
            'users' => ['users_count', 'desc'],
            default => ['is_system', 'desc'],
        };

        $roles = Role::query()
            ->with('permissions:id,name')
            ->withCount('users')
            ->when($search !== '', fn (Builder $query) => $query->where('name', 'like', '%'.addcslashes($search, '%_\\').'%'))
            ->orderBy($sortColumn, $sortDirection)
            ->orderBy('name')
            ->paginate(min($request->integer('per_page', 50), 100))
            ->withQueryString();

        $permissionGroups = $this->permissionGroups();

        return Inertia::render('roles/index', [
            'roles' => $roles,
            'filters' => [
                'search' => $search,
                'sort' => $sort,
            ],
            'permissionGroups' => $permissionGroups,
            'authRoles' => $request->user()->getRoleNames()->values()->all(),
            'protectedPermissions' => self::PROTECTED_SELF_PERMISSIONS,
            'stats' => [
                'totalRoles' => Role::query()->where('guard_name', 'web')->count(),
                'systemRoles' => Role::query()->where('guard_name', 'web')->where('is_system', true)->count(),
                'customRoles' => Role::query()->where('guard_name', 'web')->where('is_system', false)->count(),
                'totalPermissions' => Permission::query()->where('guard_name', 'web')->count(),
                'totalGroups' => count($permissionGroups),
                'assignedUsers' => (int) DB::table('model_has_roles')
                    ->where('model_type', User::class)
                    ->distinct('model_id')
                    ->count('model_id'),
            ],
        ]);
    }

    public function store(StoreRoleRequest $request): RedirectResponse
    {
        Gate::authorize('role.create');

        DB::transaction(function () use ($request): void {
            $role = Role::create(['name' => $request->validated('name'), 'guard_name' => 'web']);
            $permissions = $request->validated('permissions') ?? [];

            if ($request->validated('permissions') !== null) {
                $role->syncPermissions($permissions);
            }

            sort($permissions);
            AuditEvent::record(
                $role,
                $request->user(),
                'role.create',
                null,
                ['name' => $role->name, 'permissions' => array_values($permissions)],
            );
        });

        return back();
    }

    public function update(UpdateRoleRequest $request, Role $role): RedirectResponse
    {
        Gate::authorize('role.update');

        $name = $request->validated('name');

        if ($role->is_system && $name !== $role->name) {
            return back()->withErrors(['name' => 'Peran sistem tidak dapat diubah namanya.']);
        }

        $permissions = $request->validated('permissions');

        if ($permissions !== null) {
            if ($role->name === 'super_admin') {
                return back()->withErrors(['permissions' => 'Izin super_admin tidak dapat diubah karena peran ini melewati semua gate.']);
            }

            if ($lockoutError = $this->selfLockoutMessage($request, $role, $permissions)) {
                return back()->withErrors(['permissions' => $lockoutError]);
            }
        }

        DB::transaction(function () use ($request, $role, $name, $permissions): void {
            $beforePerms = $role->permissions()->pluck('name')->sort()->values()->all();
            $before = ['name' => $role->name, 'permissions' => $beforePerms];

            $role->update(['name' => $name]);

            if ($permissions !== null) {
                $role->syncPermissions($permissions);
                $afterPerms = collect($permissions)->sort()->values()->all();
            } else {
                $afterPerms = $beforePerms;
            }

            AuditEvent::record(
                $role,
                $request->user(),
                'role.update',
                $before,
                ['name' => $role->name, 'permissions' => $afterPerms],
            );
        });

        return back();
    }

    public function destroy(Request $request, Role $role): RedirectResponse
    {
        Gate::authorize('role.delete');

        if ($role->is_system) {
            return back()->withErrors(['role' => 'Peran sistem tidak dapat dihapus.']);
        }

        if ($role->users()->exists()) {
            return back()->withErrors(['role' => 'Peran masih dipakai oleh pengguna dan tidak dapat dihapus.']);
        }

        DB::transaction(function () use ($request, $role): void {
            AuditEvent::record(
                $role,
                $request->user(),
                'role.delete',
                ['name' => $role->name, 'is_system' => (bool) $role->is_system],
                null,
            );

            $role->delete();
        });

        return back();
    }

    public function syncPermissions(Request $request, Role $role): RedirectResponse
    {
        Gate::authorize('role.update');

        $validated = $request->validate([
            'permissions' => ['present', 'array'],
            'permissions.*' => ['required', 'string', Rule::exists('permissions', 'name')->where('guard_name', 'web')],
        ], [
            'permissions.*.exists' => 'Izin :values tidak ditemukan.',
        ]);

        if ($role->name === 'super_admin') {
            return back()->withErrors(['permissions' => 'Izin super_admin tidak dapat diubah karena peran ini melewati semua gate.']);
        }

        if ($lockoutError = $this->selfLockoutMessage($request, $role, $validated['permissions'])) {
            return back()->withErrors(['permissions' => $lockoutError]);
        }

        DB::transaction(function () use ($request, $role, $validated): void {
            $before = $role->permissions()->pluck('name')->sort()->values()->all();
            $role->syncPermissions($validated['permissions']);
            $after = collect($validated['permissions'])->sort()->values()->all();

            AuditEvent::record(
                $role,
                $request->user(),
                'role.permissions.sync',
                ['permissions' => $before],
                ['permissions' => $after],
                ['role_name' => $role->name],
            );
        });

        return back();
    }

    /**
     * Prevent a non-super-admin from locking themselves out of Hak Akses by
     * revoking role.read or role.update from a role they currently hold.
     *
     * @param  list<string>  $incomingPermissions
     */
    private function selfLockoutMessage(Request $request, Role $role, array $incomingPermissions): ?string
    {
        $user = $request->user();

        if ($user === null || $user->isSuperAdmin() || ! $user->hasRole($role->name)) {
            return null;
        }

        $currentlyHeldProtected = $role->permissions()
            ->whereIn('name', self::PROTECTED_SELF_PERMISSIONS)
            ->pluck('name')
            ->all();

        $revoked = array_diff($currentlyHeldProtected, $incomingPermissions);

        if ($revoked === []) {
            return null;
        }

        return 'Tidak dapat mencabut izin '.implode(', ', $revoked).' dari peran yang sedang Anda gunakan.';
    }

    /**
     * The full catalogue grouped by resource prefix, for the permission Sheet.
     *
     * @return list<array{group: string, permissions: list<array{id: int|string, name: string}>}>
     */
    private function permissionGroups(): array
    {
        $groups = [];

        foreach (Permission::query()->orderBy('name')->get(['id', 'name']) as $permission) {
            $group = Str::beforeLast($permission->name, '.');

            $groups[$group]['group'] = $group;
            $groups[$group]['permissions'][] = ['id' => $permission->id, 'name' => $permission->name];
        }

        return array_values($groups);
    }
}
