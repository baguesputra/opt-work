<?php

namespace App\Models;

use App\Models\Concerns\BelongsToTenant;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/**
 * Master penempatan / lokasi fisik hierarkis per cabang (mis. DM1 › P2,
 * Area Parkir › Parkir Timur, DM2 › Rooftop DM2).
 *
 * @property string $id
 * @property string $tenant_id
 * @property string|null $parent_id
 * @property string|null $code
 * @property string $name
 * @property string $type
 * @property string|null $description
 * @property int $sort_order
 * @property bool $is_active
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 */
#[Fillable([
    'tenant_id',
    'parent_id',
    'code',
    'name',
    'type',
    'description',
    'sort_order',
    'is_active',
])]
class Location extends Model
{
    use BelongsToTenant, HasFactory, HasUuids;

    /**
     * @var array<string, string>
     */
    public const TYPES = [
        'building' => 'Gedung',
        'zone' => 'Zona',
        'floor' => 'Lantai',
        'area' => 'Area',
        'room' => 'Ruang / Titik',
    ];

    protected function casts(): array
    {
        return [
            'sort_order' => 'integer',
            'is_active' => 'boolean',
        ];
    }

    /**
     * @return BelongsTo<Tenant, $this>
     */
    public function tenant(): BelongsTo
    {
        return $this->belongsTo(Tenant::class, 'tenant_id');
    }

    /**
     * @return BelongsTo<Location, $this>
     */
    public function parent(): BelongsTo
    {
        return $this->belongsTo(self::class, 'parent_id')->withoutGlobalScope('tenant');
    }

    /**
     * @return HasMany<Location, $this>
     */
    public function children(): HasMany
    {
        return $this->hasMany(self::class, 'parent_id')
            ->withoutGlobalScope('tenant')
            ->orderBy('sort_order')
            ->orderBy('name');
    }

    /**
     * @return HasMany<WorkOrder, $this>
     */
    public function workOrders(): HasMany
    {
        return $this->hasMany(WorkOrder::class, 'location_id')->withoutGlobalScope('tenant');
    }

    /**
     * @param  Builder<self>  $query
     * @return Builder<self>
     */
    public function scopeOrdered(Builder $query): Builder
    {
        return $query->orderBy('sort_order')->orderBy('name');
    }

    public function typeLabel(): string
    {
        return self::TYPES[$this->type] ?? $this->type;
    }

    /**
     * Jalur lokasi lengkap dengan guard anti-siklus (maks. 4 tingkat ke atas).
     */
    public function fullPath(): string
    {
        $parts = [$this->name];
        $visited = [$this->getKey()];
        $currentParentId = $this->parent_id;
        $depth = 0;

        while ($currentParentId !== null && $depth < 4) {
            if (in_array($currentParentId, $visited, true)) {
                break;
            }
            $visited[] = $currentParentId;

            $parent = static::withoutGlobalScope('tenant')
                ->find($currentParentId, ['id', 'parent_id', 'name']);

            if ($parent === null) {
                break;
            }

            array_unshift($parts, $parent->name);
            $currentParentId = $parent->parent_id;
            $depth++;
        }

        return implode(' › ', $parts);
    }

    /**
     * @return list<array{value: string, label: string}>
     */
    public static function typeOptions(): array
    {
        $options = [];
        foreach (self::TYPES as $value => $label) {
            $options[] = ['value' => $value, 'label' => $label];
        }

        return $options;
    }

    /**
     * Kembalikan seluruh lokasi satu cabang dalam urutan pohon ketat
     * (`sort_order` -> `name`), dilengkapi `depth`, `root_id`, `root_name`,
     * dan `full_path` untuk dropdown WO maupun halaman Master Lokasi.
     *
     * @return list<array{
     *     id: string,
     *     tenant_id: string,
     *     parent_id: string|null,
     *     code: string|null,
     *     name: string,
     *     type: string,
     *     type_label: string,
     *     description: string|null,
     *     sort_order: int,
     *     is_active: bool,
     *     depth: int,
     *     root_id: string,
     *     root_name: string,
     *     full_path: string,
     * }>
     */
    public static function treeOrderedForTenant(string $tenantId, bool $onlyActive = true): array
    {
        $query = static::withoutGlobalScope('tenant')
            ->where('tenant_id', $tenantId)
            ->ordered();

        if ($onlyActive) {
            $query->where('is_active', true);
        }

        $raw = $query->get();
        $byParent = $raw->groupBy(fn (self $loc): string => (string) ($loc->parent_id ?? '__root__'));
        $ordered = [];
        $seen = [];

        $walk = function (
            string $parentKey,
            int $depth,
            string $parentPath,
            ?string $rootId,
            ?string $rootName,
        ) use (&$walk, &$ordered, &$seen, $byParent): void {
            $children = $byParent->get($parentKey, collect());

            foreach ($children as $loc) {
                /** @var self $loc */
                $id = (string) $loc->getKey();
                if (isset($seen[$id])) {
                    continue;
                }
                $seen[$id] = true;

                $currentRootId = $rootId ?? $id;
                $currentRootName = $rootName ?? $loc->name;
                $fullPath = $parentPath !== '' ? $parentPath.' › '.$loc->name : $loc->name;

                $ordered[] = [
                    'id' => $id,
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
                    'root_id' => $currentRootId,
                    'root_name' => $currentRootName,
                    'full_path' => $fullPath,
                ];

                $walk($id, $depth + 1, $fullPath, $currentRootId, $currentRootName);
            }
        };

        $walk('__root__', 0, '', null, null);

        // Safeguard: tambahkan node yatim (parent nonaktif/hilang) di depth 0
        foreach ($raw as $loc) {
            /** @var self $loc */
            $id = (string) $loc->getKey();
            if (! isset($seen[$id])) {
                $seen[$id] = true;
                $ordered[] = [
                    'id' => $id,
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
                    'root_id' => $id,
                    'root_name' => $loc->name,
                    'full_path' => $loc->name,
                ];
            }
        }

        return $ordered;
    }

    /**
     * Kembalikan ID lokasi beserta seluruh turunan (anak/cucu/dst) untuk
     * filter hierarkis daftar & ekspor Work Order.
     *
     * @return list<string>
     */
    public static function selfAndDescendantIds(string $locationId, string $tenantId): array
    {
        $rows = static::withoutGlobalScope('tenant')
            ->where('tenant_id', $tenantId)
            ->get(['id', 'parent_id']);

        $childrenMap = [];
        foreach ($rows as $row) {
            if ($row->parent_id !== null) {
                $childrenMap[(string) $row->parent_id][] = (string) $row->id;
            }
        }

        $result = [];
        $visited = [];
        $queue = [$locationId];

        while ($queue !== []) {
            $current = array_shift($queue);
            if (isset($visited[$current])) {
                continue;
            }
            $visited[$current] = true;
            $result[] = $current;

            foreach ($childrenMap[$current] ?? [] as $childId) {
                if (! isset($visited[$childId])) {
                    $queue[] = $childId;
                }
            }
        }

        return $result;
    }

    /**
     * Muat struktur penempatan standar Mall (idempoten, aman dijalankan berulang).
     */
    public static function seedMallDefaultsForTenant(Tenant $tenant): int
    {
        $tree = [
            [
                'code' => 'DM1',
                'name' => 'DM1',
                'type' => 'building',
                'sort_order' => 10,
                'children' => [
                    ['code' => 'DM1-GF', 'name' => 'GF', 'type' => 'floor', 'sort_order' => 10],
                    ['code' => 'DM1-MZ', 'name' => 'Mezanine', 'type' => 'floor', 'sort_order' => 20],
                    ['code' => 'DM1-P1', 'name' => 'P1', 'type' => 'floor', 'sort_order' => 30],
                    ['code' => 'DM1-P2', 'name' => 'P2', 'type' => 'floor', 'sort_order' => 40],
                    ['code' => 'DM1-P3', 'name' => 'P3', 'type' => 'floor', 'sort_order' => 50],
                    ['code' => 'DM1-P4', 'name' => 'P4', 'type' => 'floor', 'sort_order' => 60],
                    ['code' => 'DM1-RT', 'name' => 'Rooftop DM1', 'type' => 'area', 'sort_order' => 70],
                ],
            ],
            [
                'code' => 'DM2',
                'name' => 'DM2',
                'type' => 'building',
                'sort_order' => 20,
                'children' => [
                    ['code' => 'DM2-GF', 'name' => 'GF', 'type' => 'floor', 'sort_order' => 10],
                    ['code' => 'DM2-MZ', 'name' => 'Mezanine', 'type' => 'floor', 'sort_order' => 20],
                    ['code' => 'DM2-P1', 'name' => 'P1', 'type' => 'floor', 'sort_order' => 30],
                    ['code' => 'DM2-P2', 'name' => 'P2', 'type' => 'floor', 'sort_order' => 40],
                    ['code' => 'DM2-P3', 'name' => 'P3', 'type' => 'floor', 'sort_order' => 50],
                    ['code' => 'DM2-P4', 'name' => 'P4', 'type' => 'floor', 'sort_order' => 60],
                    ['code' => 'DM2-RT', 'name' => 'Rooftop DM2', 'type' => 'area', 'sort_order' => 70],
                ],
            ],
            [
                'code' => 'PARKIR',
                'name' => 'Area Parkir',
                'type' => 'zone',
                'sort_order' => 30,
                'children' => [
                    ['code' => 'PK-TIMUR', 'name' => 'Parkir Timur', 'type' => 'area', 'sort_order' => 10],
                    ['code' => 'PK-UTARA', 'name' => 'Parkir Utara', 'type' => 'area', 'sort_order' => 20],
                    ['code' => 'PK-SELATAN', 'name' => 'Parkir Selatan', 'type' => 'area', 'sort_order' => 30],
                    ['code' => 'PK-MZ', 'name' => 'Parkir Mezanine', 'type' => 'area', 'sort_order' => 40],
                ],
            ],
        ];

        $createdCount = 0;

        foreach ($tree as $rootData) {
            $root = static::withoutGlobalScope('tenant')->firstOrCreate(
                [
                    'tenant_id' => $tenant->getKey(),
                    'parent_id' => null,
                    'name' => $rootData['name'],
                ],
                [
                    'code' => $rootData['code'],
                    'type' => $rootData['type'],
                    'sort_order' => $rootData['sort_order'],
                    'is_active' => true,
                ],
            );

            if ($root->wasRecentlyCreated) {
                $createdCount++;
            }

            foreach ($rootData['children'] as $childData) {
                $child = static::withoutGlobalScope('tenant')->firstOrCreate(
                    [
                        'tenant_id' => $tenant->getKey(),
                        'parent_id' => $root->getKey(),
                        'name' => $childData['name'],
                    ],
                    [
                        'code' => $childData['code'],
                        'type' => $childData['type'],
                        'sort_order' => $childData['sort_order'],
                        'is_active' => true,
                    ],
                );

                if ($child->wasRecentlyCreated) {
                    $createdCount++;
                }
            }
        }

        return $createdCount;
    }
}
