<?php

namespace App\Http\Controllers\Settings;

use App\Http\Controllers\Controller;
use App\Models\AuditEvent;
use App\Models\Location;
use App\Models\Tenant;
use App\Services\TenantAccess;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Pengaturan Sistem — Master Penempatan / Lokasi Fisik hierarkis per cabang
 * (mis. DM1 › P2, DM2 › Rooftop DM2, Area Parkir › Parkir Timur).
 */
class LocationController extends Controller
{
    public function __construct(
        protected TenantAccess $tenantAccess,
    ) {}

    public function index(Request $request): Response
    {
        Gate::authorize('location.read');

        $user = $request->user();
        $operableTenants = $this->tenantAccess->operableTenants($user);
        $selectedTenant = $this->resolveSelectedTenant($request, $operableTenants);

        $raw = Location::withoutGlobalScope('tenant')
            ->where('tenant_id', $selectedTenant->getKey())
            ->withCount(['workOrders', 'children'])
            ->ordered()
            ->get();

        $byParent = $raw->groupBy(fn (Location $loc): string => (string) ($loc->parent_id ?? '__root__'));
        $ordered = [];

        $walk = function (string $parentKey, int $depth, string $parentPath) use (&$walk, &$ordered, $byParent): void {
            $children = $byParent->get($parentKey, collect());

            foreach ($children as $loc) {
                /** @var Location $loc */
                $fullPath = $parentPath !== '' ? $parentPath.' › '.$loc->name : $loc->name;
                $ordered[] = [
                    'id' => $loc->getKey(),
                    'tenant_id' => $loc->tenant_id,
                    'parent_id' => $loc->parent_id,
                    'code' => $loc->code,
                    'name' => $loc->name,
                    'type' => $loc->type,
                    'type_label' => $loc->typeLabel(),
                    'description' => $loc->description,
                    'sort_order' => (int) $loc->sort_order,
                    'is_active' => (bool) $loc->is_active,
                    'depth' => $depth,
                    'full_path' => $fullPath,
                    'work_orders_count' => (int) ($loc->work_orders_count ?? 0),
                    'children_count' => (int) ($loc->children_count ?? 0),
                ];

                $walk((string) $loc->getKey(), $depth + 1, $fullPath);
            }
        };

        $walk('__root__', 0, '');

        // Safeguard: append any orphan nodes whose parent is missing
        $seen = array_column($ordered, 'id');
        foreach ($raw as $loc) {
            if (! in_array($loc->getKey(), $seen, true)) {
                $ordered[] = [
                    'id' => $loc->getKey(),
                    'tenant_id' => $loc->tenant_id,
                    'parent_id' => null,
                    'code' => $loc->code,
                    'name' => $loc->name,
                    'type' => $loc->type,
                    'type_label' => $loc->typeLabel(),
                    'description' => $loc->description,
                    'sort_order' => (int) $loc->sort_order,
                    'is_active' => (bool) $loc->is_active,
                    'depth' => 0,
                    'full_path' => $loc->name,
                    'work_orders_count' => (int) ($loc->work_orders_count ?? 0),
                    'children_count' => (int) ($loc->children_count ?? 0),
                ];
            }
        }

        return Inertia::render('settings/locations/index', [
            'selectedTenant' => [
                'id' => $selectedTenant->getKey(),
                'code' => $selectedTenant->code,
                'name' => $selectedTenant->name,
            ],
            'operableTenants' => $operableTenants->map(fn (Tenant $t): array => [
                'id' => $t->getKey(),
                'code' => $t->code,
                'name' => $t->name,
            ])->values(),
            'locations' => $ordered,
            'typeOptions' => Location::typeOptions(),
            'stats' => [
                'total' => count($ordered),
                'active' => collect($ordered)->where('is_active', true)->count(),
                'roots' => collect($ordered)->where('depth', 0)->count(),
                'linkedWos' => collect($ordered)->sum('work_orders_count'),
            ],
        ]);
    }

    public function store(Request $request): RedirectResponse
    {
        Gate::authorize('location.create');

        $user = $request->user();
        $operableTenants = $this->tenantAccess->operableTenants($user);
        $tenant = $this->resolveSelectedTenant($request, $operableTenants);

        $validated = $request->validate([
            'parent_id' => ['nullable', 'uuid'],
            'code' => ['nullable', 'string', 'max:40'],
            'name' => ['required_unless:batch_mode,true', 'nullable', 'string', 'max:120'],
            'batch_mode' => ['nullable', 'boolean'],
            'batch_names' => ['required_if:batch_mode,true', 'nullable', 'string', 'max:2000'],
            'type' => ['required', Rule::in(array_keys(Location::TYPES))],
            'description' => ['nullable', 'string', 'max:255'],
            'sort_order' => ['nullable', 'integer', 'min:0', 'max:9999'],
            'is_active' => ['nullable', 'boolean'],
        ]);

        if (filled($validated['parent_id'] ?? null)) {
            $parent = Location::withoutGlobalScope('tenant')
                ->where('tenant_id', $tenant->getKey())
                ->find($validated['parent_id']);

            if ($parent === null) {
                return back()->withErrors(['parent_id' => 'Lokasi induk tidak ditemukan pada cabang ini.']);
            }
        }

        if ($request->boolean('batch_mode')) {
            $parts = preg_split('/[\r\n,]+/', (string) ($validated['batch_names'] ?? '')) ?: [];
            $names = array_values(array_filter(array_map('trim', $parts), fn (string $n): bool => $n !== ''));

            if ($names === []) {
                throw ValidationException::withMessages([
                    'batch_names' => 'Masukkan minimal satu nama lokasi.',
                ]);
            }

            if (count($names) > 30) {
                throw ValidationException::withMessages([
                    'batch_names' => 'Maksimal 30 lokasi sekaligus dalam satu proses tambah cepat.',
                ]);
            }

            foreach ($names as $itemName) {
                if (mb_strlen($itemName) > 120) {
                    throw ValidationException::withMessages([
                        'batch_names' => 'Setiap nama lokasi maksimal 120 karakter ("'.mb_substr($itemName, 0, 30).'…").',
                    ]);
                }
            }

            $createdCount = DB::transaction(function () use ($request, $tenant, $validated, $names): int {
                $nextSort = (int) Location::withoutGlobalScope('tenant')
                    ->where('tenant_id', $tenant->getKey())
                    ->where('parent_id', $validated['parent_id'] ?? null)
                    ->max('sort_order');

                $baseSort = isset($validated['sort_order']) ? (int) $validated['sort_order'] : ($nextSort + 10);

                foreach ($names as $idx => $itemName) {
                    $location = Location::withoutGlobalScope('tenant')->create([
                        'tenant_id' => $tenant->getKey(),
                        'parent_id' => $validated['parent_id'] ?? null,
                        'code' => null,
                        'name' => $itemName,
                        'type' => $validated['type'],
                        'description' => filled($validated['description'] ?? null) ? trim((string) $validated['description']) : null,
                        'sort_order' => $baseSort + ($idx * 10),
                        'is_active' => (bool) ($validated['is_active'] ?? true),
                    ]);

                    AuditEvent::record(
                        $location,
                        $request->user(),
                        'location.create',
                        null,
                        [
                            'name' => $location->name,
                            'type' => $location->type,
                            'parent_id' => $location->parent_id,
                            'is_active' => (bool) $location->is_active,
                            'batch' => true,
                        ],
                    );
                }

                return count($names);
            });

            return back()->with('success', "Berhasil menambahkan {$createdCount} lokasi sekaligus.");
        }

        $location = DB::transaction(function () use ($request, $tenant, $validated): Location {
            $maxSort = (int) Location::withoutGlobalScope('tenant')
                ->where('tenant_id', $tenant->getKey())
                ->where('parent_id', $validated['parent_id'] ?? null)
                ->max('sort_order');

            $location = Location::withoutGlobalScope('tenant')->create([
                'tenant_id' => $tenant->getKey(),
                'parent_id' => $validated['parent_id'] ?? null,
                'code' => filled($validated['code'] ?? null) ? trim((string) $validated['code']) : null,
                'name' => trim((string) $validated['name']),
                'type' => $validated['type'],
                'description' => filled($validated['description'] ?? null) ? trim((string) $validated['description']) : null,
                'sort_order' => (int) ($validated['sort_order'] ?? ($maxSort + 10)),
                'is_active' => (bool) ($validated['is_active'] ?? true),
            ]);

            AuditEvent::record(
                $location,
                $request->user(),
                'location.create',
                null,
                [
                    'name' => $location->name,
                    'type' => $location->type,
                    'parent_id' => $location->parent_id,
                    'is_active' => (bool) $location->is_active,
                ],
            );

            return $location;
        });

        return back()->with('success', 'Lokasi "'.$location->name.'" berhasil ditambahkan.');
    }

    public function update(Request $request, string $location): RedirectResponse
    {
        Gate::authorize('location.update');

        $model = Location::withoutGlobalScope('tenant')->findOrFail($location);
        $this->authorizeTenantAccess($request, $model->tenant_id);

        $validated = $request->validate([
            'parent_id' => ['nullable', 'uuid'],
            'code' => ['nullable', 'string', 'max:40'],
            'name' => ['required', 'string', 'max:120'],
            'type' => ['required', Rule::in(array_keys(Location::TYPES))],
            'description' => ['nullable', 'string', 'max:255'],
            'sort_order' => ['nullable', 'integer', 'min:0', 'max:9999'],
            'is_active' => ['nullable', 'boolean'],
        ]);

        $newParentId = filled($validated['parent_id'] ?? null) ? (string) $validated['parent_id'] : null;

        if ($newParentId !== null) {
            if ($newParentId === $model->getKey()) {
                return back()->withErrors(['parent_id' => 'Lokasi tidak boleh menjadi induk bagi dirinya sendiri.']);
            }

            $parent = Location::withoutGlobalScope('tenant')
                ->where('tenant_id', $model->tenant_id)
                ->find($newParentId);

            if ($parent === null) {
                return back()->withErrors(['parent_id' => 'Lokasi induk tidak ditemukan pada cabang ini.']);
            }

            // Anti-siklus: pastikan parent baru bukan turunan dari node ini
            $cursorId = $parent->parent_id;
            $visited = [$parent->getKey()];
            while ($cursorId !== null && ! in_array($cursorId, $visited, true)) {
                if ($cursorId === $model->getKey()) {
                    return back()->withErrors(['parent_id' => 'Lokasi induk tidak boleh merupakan sub-lokasi dari dirinya sendiri.']);
                }
                $visited[] = $cursorId;
                $cursorId = Location::withoutGlobalScope('tenant')->whereKey($cursorId)->value('parent_id');
            }
        }

        DB::transaction(function () use ($request, $model, $validated, $newParentId): void {
            $before = [
                'name' => $model->name,
                'code' => $model->code,
                'type' => $model->type,
                'parent_id' => $model->parent_id,
                'is_active' => (bool) $model->is_active,
            ];

            $model->update([
                'parent_id' => $newParentId,
                'code' => filled($validated['code'] ?? null) ? trim((string) $validated['code']) : null,
                'name' => trim($validated['name']),
                'type' => $validated['type'],
                'description' => filled($validated['description'] ?? null) ? trim((string) $validated['description']) : null,
                'sort_order' => (int) ($validated['sort_order'] ?? $model->sort_order),
                'is_active' => array_key_exists('is_active', $validated) ? (bool) $validated['is_active'] : $model->is_active,
            ]);

            AuditEvent::record(
                $model,
                $request->user(),
                'location.update',
                $before,
                [
                    'name' => $model->name,
                    'code' => $model->code,
                    'type' => $model->type,
                    'parent_id' => $model->parent_id,
                    'is_active' => (bool) $model->is_active,
                ],
            );
        });

        return back()->with('success', 'Lokasi "'.$model->name.'" diperbarui.');
    }

    public function destroy(Request $request, string $location): RedirectResponse
    {
        Gate::authorize('location.delete');

        $model = Location::withoutGlobalScope('tenant')->findOrFail($location);
        $this->authorizeTenantAccess($request, $model->tenant_id);

        if ($model->children()->exists()) {
            return back()->with('error', 'Lokasi ini masih memiliki sub-lokasi. Hapus atau pindahkan sub-lokasi terlebih dahulu.');
        }

        if ($model->workOrders()->exists()) {
            return back()->with('error', 'Lokasi ini sudah digunakan pada Work Order. Nonaktifkan saja agar histori tetap utuh.');
        }

        $name = $model->name;
        DB::transaction(function () use ($request, $model): void {
            AuditEvent::record(
                $model,
                $request->user(),
                'location.delete',
                ['name' => $model->name, 'code' => $model->code, 'type' => $model->type],
                null,
            );
            $model->delete();
        });

        return back()->with('success', 'Lokasi "'.$name.'" dihapus.');
    }

    public function seedDefaults(Request $request): RedirectResponse
    {
        Gate::authorize('location.create');

        $user = $request->user();
        $operableTenants = $this->tenantAccess->operableTenants($user);
        $tenant = $this->resolveSelectedTenant($request, $operableTenants);

        $createdCount = DB::transaction(function () use ($request, $tenant): int {
            $created = Location::seedMallDefaultsForTenant($tenant);

            AuditEvent::recordSystem(
                subjectType: 'location',
                subjectId: (string) $tenant->getKey(),
                actor: $request->user(),
                action: 'location.seed_defaults',
                context: ['tenant_code' => $tenant->code, 'created_count' => $created],
                tenantId: (string) $tenant->getKey(),
            );

            return $created;
        });

        return back()->with(
            'success',
            $createdCount > 0
                ? "Struktur standar mall berhasil dimuat ({$createdCount} lokasi baru ditambahkan)."
                : 'Seluruh lokasi standar mall sudah tersedia pada cabang ini.',
        );
    }

    /**
     * @param  \Illuminate\Support\Collection<int, Tenant>  $operableTenants
     */
    private function resolveSelectedTenant(Request $request, $operableTenants): Tenant
    {
        $user = $request->user();
        $requestedTenantId = $request->query('tenant_id') ?? $request->input('tenant_id');

        if (filled($requestedTenantId)) {
            $tenant = Tenant::query()->find($requestedTenantId);
            if (! $tenant) {
                abort(404, 'Unit bisnis tidak ditemukan.');
            }

            if (! $user->isSuperAdmin() && ! $operableTenants->contains('id', $tenant->getKey())) {
                abort(403, 'Anda tidak memiliki akses ke master lokasi cabang ini.');
            }

            return $tenant;
        }

        $current = Tenant::current();
        if ($current && ($user->isSuperAdmin() || $operableTenants->contains('id', $current->getKey()))) {
            return $current;
        }

        $first = $operableTenants->first();
        if ($first) {
            return $first;
        }

        abort(404, 'Tidak ada unit bisnis yang tersedia.');
    }

    private function authorizeTenantAccess(Request $request, string $tenantId): void
    {
        $user = $request->user();
        if ($user->isSuperAdmin()) {
            return;
        }

        $operableIds = $this->tenantAccess->operableTenants($user)->pluck('id')->all();
        abort_unless(in_array($tenantId, $operableIds, true), 403, 'Anda tidak memiliki akses ke master lokasi cabang ini.');
    }
}
