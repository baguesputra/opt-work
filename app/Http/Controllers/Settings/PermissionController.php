<?php

namespace App\Http\Controllers\Settings;

use App\Http\Controllers\Controller;
use App\Http\Requests\Settings\StorePermissionRequest;
use App\Http\Requests\Settings\UpdatePermissionRequest;
use App\Models\AuditEvent;
use Illuminate\Contracts\Database\Eloquent\Builder;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Str;
use Inertia\Inertia;
use Inertia\Response;
use Spatie\Permission\Models\Permission;

/**
 * Hak Akses — Izin (permissions). Batch-creates resource+actions in one
 * transaction (port of opti-asset, adapted to the closed per-resource verb
 * map). Deleting is refused while a role still uses the permission (ADR-0004).
 */
class PermissionController extends Controller
{
    public function index(Request $request): Response
    {
        Gate::authorize('permission.read');

        $perPage = min($request->integer('per_page', 50), 200);

        $search = $request->string('search')->trim()->toString();
        $group = $request->string('group')->trim()->toString();
        $sort = $request->string('sort')->toString();

        [$sortColumn, $sortDirection] = match ($sort) {
            '-name' => ['name', 'desc'],
            default => ['name', 'asc'],
        };

        $filteredQuery = Permission::query()
            ->withCount('roles')
            ->with('roles:id,name')
            ->when($search !== '', fn (Builder $query) => $query->where('name', 'like', '%'.addcslashes($search, '%_\\').'%'))
            ->when($group !== '', fn (Builder $query) => $query->where('name', 'like', addcslashes($group, '%_\\').'.%'))
            ->orderBy($sortColumn, $sortDirection);

        $permissions = (clone $filteredQuery)
            ->paginate($perPage)
            ->withQueryString();

        $allPermissions = (clone $filteredQuery)
            ->get(['id', 'name'])
            ->map(fn (Permission $permission): array => [
                'id' => $permission->id,
                'name' => $permission->name,
                'roles_count' => (int) $permission->roles_count,
                'roles' => $permission->roles->pluck('name')->values()->all(),
            ])
            ->values();

        $allNamesWithCount = Permission::query()
            ->withCount('roles')
            ->get(['id', 'name']);

        $groups = $allNamesWithCount
            ->pluck('name')
            ->map(fn (string $name): string => Str::beforeLast($name, '.'))
            ->countBy()
            ->map(fn (int $count, string $name): array => ['name' => $name, 'count' => $count])
            ->sortBy('name')
            ->values();

        $totalPermissions = $allNamesWithCount->count();
        $usedPermissions = $allNamesWithCount->filter(fn (Permission $p): bool => (int) $p->roles_count > 0)->count();

        return Inertia::render('settings/permissions/index', [
            'permissions' => $permissions,
            'allPermissions' => $allPermissions,
            'filters' => [
                'search' => $search,
                'group' => $group,
                'sort' => $sort,
            ],
            'groups' => $groups,
            'stats' => [
                'total' => $totalPermissions,
                'groups' => $groups->count(),
                'used' => $usedPermissions,
                'unused' => max(0, $totalPermissions - $usedPermissions),
            ],
        ]);
    }

    public function store(StorePermissionRequest $request): RedirectResponse
    {
        Gate::authorize('permission.create');

        $validated = $request->validated();

        DB::transaction(function () use ($request, $validated): void {
            $created = [];
            foreach ($validated['actions'] as $action) {
                $perm = Permission::firstOrCreate([
                    'name' => $validated['resource'].'.'.$action,
                    'guard_name' => 'web',
                ]);
                $created[] = $perm->name;
            }

            AuditEvent::recordSystem(
                subjectType: 'permission',
                subjectId: $validated['resource'],
                actor: $request->user(),
                action: 'permission.create',
                after: ['permissions' => $created],
            );
        });

        return back();
    }

    public function update(UpdatePermissionRequest $request, Permission $permission): RedirectResponse
    {
        Gate::authorize('permission.update');

        DB::transaction(function () use ($request, $permission): void {
            $oldName = $permission->name;
            $permission->update(['name' => $request->validated('name')]);

            AuditEvent::record(
                $permission,
                $request->user(),
                'permission.update',
                ['name' => $oldName],
                ['name' => $permission->name],
            );
        });

        return back();
    }

    public function destroy(Request $request, Permission $permission): RedirectResponse
    {
        Gate::authorize('permission.delete');

        if ($permission->roles()->exists()) {
            return back()->withErrors(['permission' => 'Izin tidak dapat dihapus karena masih digunakan oleh peran.']);
        }

        DB::transaction(function () use ($request, $permission): void {
            AuditEvent::record(
                $permission,
                $request->user(),
                'permission.delete',
                ['name' => $permission->name],
                null,
            );

            $permission->delete();
        });

        return back();
    }
}
