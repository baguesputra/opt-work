<?php

namespace App\Services;

use App\Models\Department;
use App\Models\Division;
use App\Models\Employee;
use App\Models\Location;
use App\Models\Position;
use App\Models\Tenant;
use App\Models\User;
use App\Models\WorkOrder;
use App\Models\WorkOrderEvent;
use App\Models\WorkType;
use App\Notifications\WorkOrderCancelled;
use App\Notifications\WorkOrderConsolidated;
use App\Notifications\WorkOrderCreated;
use App\Notifications\WorkOrderRequestApproved;
use App\Notifications\WorkOrderRequestRejected;
use App\Notifications\WorkOrderRequestSubmitted;
use App\Notifications\WorkOrderRerouted;
use App\WorkOrderStatus;
use App\WorkOrderTicketStatus;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;

/**
 * Gerbang approval asal (revisi alur A3) & resolver kewenangan penerima unit
 * tujuan (A4).
 *
 * Aturan A3 (revisi alur WO):
 * - SEMUA WO yang dibuat oleh staf biasa (baik sesama departemen, lintas
 *   departemen, maupun lintas Unit Bisnis) masuk ke status
 *   `pending_dept_approval` (`released_at = null`) untuk direview terlebih
 *   dahulu oleh Atasan langsung divisinya (`Position.parent_position_id` /
 *   `team_leader`) atau HOD departemen asal.
 * - Jika pembuatnya sendiri adalah level pimpinan/supervisor/admin
 *   (`hod`, `team_leader`, `general_manager`, `deputy_general_manager`,
 *   `admin_tenant`, `super_admin`, atau memegang jabatan yang membawahi
 *   jabatan lain / tercantum sebagai HOD departemen / tidak tertaut karyawan),
 *   WO langsung dirilis (`waiting_hod`, `released_at = now()`).
 * - Anti self-approval selalu berlaku di setiap lapis approver.
 */
class WorkOrderRequestService
{
    /**
     * Batas pengalihan (re-route) antar departemen oleh HOD/SPV/Admin (4A).
     * Pengalihan ke-3 dan seterusnya hanya boleh dilakukan GM/DGM/Admin Cabang/Super Admin.
     */
    public const MAX_DEPARTMENT_REROUTES = 2;

    public function __construct(
        private HodNotificationResolver $hodNotificationResolver,
        private TenantAccess $tenantAccess,
        private StructuralAuthorityResolver $structuralAuthority,
    ) {}

    /**
     * Profil karyawan milik requester (lintas scope tenant agar selalu aman).
     */
    public function requesterEmployee(User $requester): ?Employee
    {
        if ($requester->employee_id === null) {
            return null;
        }

        return Employee::withoutGlobalScope('tenant')
            ->with([
                'department' => fn ($q) => $q->withoutGlobalScope('tenant'),
                'division' => fn ($q) => $q->withoutGlobalScope('tenant'),
                'position' => fn ($q) => $q->withoutGlobalScope('tenant'),
            ])
            ->find($requester->employee_id);
    }

    /**
     * Department milik requester via karyawan ter-link (aman lintas scope).
     */
    /**
     * Daftar Unit Bisnis aktif beserta Departemen & Divisi tujuan untuk picker
     * bertingkat (lintas cabang + divisi independen).
     *
     * @return list<array<string, mixed>>
     */
    public function targetBranchesPayload(): array
    {
        $tenants = Tenant::query()
            ->where('is_active', true)
            ->orderBy('name')
            ->get(['id', 'code', 'name']);

        $departmentsByTenant = Department::withoutGlobalScope('tenant')
            ->where('is_active', true)
            ->orderBy('nama_department')
            ->get(['id', 'tenant_id', 'kode_department', 'nama_department'])
            ->groupBy('tenant_id');

        $divisionsByDept = Division::withoutGlobalScope('tenant')
            ->where('is_active', true)
            ->orderBy('nama_division')
            ->get(['id', 'tenant_id', 'department_id', 'kode_division', 'nama_division']);

        $subDivisionsByDeptId = $divisionsByDept
            ->whereNotNull('department_id')
            ->groupBy('department_id');

        $standaloneByTenant = $divisionsByDept
            ->whereNull('department_id')
            ->groupBy('tenant_id');

        $locationsByTenant = Location::withoutGlobalScope('tenant')
            ->where('is_active', true)
            ->ordered()
            ->get(['id', 'tenant_id', 'parent_id', 'code', 'name', 'type', 'sort_order'])
            ->groupBy('tenant_id');

        return $tenants->map(function (Tenant $t) use ($departmentsByTenant, $subDivisionsByDeptId, $standaloneByTenant, $locationsByTenant): array {
            $depts = ($departmentsByTenant->get($t->getKey()) ?? collect())
                ->map(fn (Department $d): array => [
                    'id' => $d->getKey(),
                    'kode_department' => $d->kode_department,
                    'nama_department' => $d->nama_department ?? $d->kode_department,
                    'divisions' => ($subDivisionsByDeptId->get($d->getKey()) ?? collect())
                        ->map(fn (Division $div): array => [
                            'id' => $div->getKey(),
                            'kode_division' => $div->kode_division,
                            'nama_division' => $div->nama_division,
                        ])
                        ->values()
                        ->all(),
                ])
                ->values()
                ->all();

            $standaloneDivs = ($standaloneByTenant->get($t->getKey()) ?? collect())
                ->map(fn (Division $div): array => [
                    'id' => $div->getKey(),
                    'kode_division' => $div->kode_division,
                    'nama_division' => $div->nama_division,
                ])
                ->values()
                ->all();

            $tenantLocs = $locationsByTenant->get($t->getKey()) ?? collect();
            $locById = $tenantLocs->keyBy('id');

            $locations = $tenantLocs
                ->map(function (Location $loc) use ($locById): array {
                    $parts = [$loc->name];
                    $parentId = $loc->parent_id;
                    $depth = 0;
                    $visited = [$loc->getKey()];
                    while ($parentId !== null && $depth < 4) {
                        if (in_array($parentId, $visited, true)) {
                            break;
                        }
                        $visited[] = $parentId;
                        $parent = $locById->get($parentId);
                        if ($parent === null) {
                            break;
                        }
                        array_unshift($parts, $parent->name);
                        $parentId = $parent->parent_id;
                        $depth++;
                    }

                    return [
                        'id' => $loc->getKey(),
                        'parent_id' => $loc->parent_id,
                        'code' => $loc->code,
                        'name' => $loc->name,
                        'type' => $loc->type,
                        'type_label' => $loc->typeLabel(),
                        'full_path' => implode(' › ', $parts),
                    ];
                })
                ->sortBy('full_path')
                ->values()
                ->all();

            return [
                'id' => $t->getKey(),
                'code' => $t->code,
                'name' => $t->name,
                'departments' => $depts,
                'standalone_divisions' => $standaloneDivs,
                'locations' => $locations,
            ];
        })->values()->all();
    }

    /**
     * Daftar master Jenis Pekerjaan aktif (global).
     *
     * @return list<array<string, mixed>>
     */
    public function activeWorkTypesPayload(): array
    {
        return WorkType::query()
            ->active()
            ->ordered()
            ->get(['id', 'code', 'name', 'description', 'is_other'])
            ->map(fn (WorkType $type): array => [
                'id' => $type->getKey(),
                'code' => $type->code,
                'name' => $type->name,
                'description' => $type->description,
                'is_other' => $type->is_other,
            ])
            ->values()
            ->all();
    }

    /**
     * Validasi target cabang + departemen + divisi untuk form create / edit / eskalasi.
     *
     * @return array{0: Tenant, 1: ?Department, 2: ?Division}
     */
    public function resolveAndValidateTarget(
        ?string $targetTenantId,
        ?string $targetDepartmentId,
        ?string $targetDivisionId,
    ): array {
        $resolvedTenantId = filled($targetTenantId) ? $targetTenantId : tenant()?->getTenantKey();
        $targetTenant = $resolvedTenantId !== null
            ? Tenant::query()->where('is_active', true)->find($resolvedTenantId)
            : null;

        if ($targetTenant === null) {
            throw ValidationException::withMessages([
                'target_tenant_id' => 'Unit Bisnis tujuan tidak ditemukan atau tidak aktif.',
            ]);
        }

        $targetDepartment = null;
        if (filled($targetDepartmentId)) {
            $targetDepartment = Department::withoutGlobalScope('tenant')
                ->where('tenant_id', $targetTenant->getKey())
                ->where('is_active', true)
                ->find($targetDepartmentId);

            if ($targetDepartment === null) {
                throw ValidationException::withMessages([
                    'target_department_id' => 'Departemen tujuan tidak valid untuk Unit Bisnis yang dipilih.',
                ]);
            }
        }

        $targetDivision = null;
        if (filled($targetDivisionId)) {
            $targetDivision = Division::withoutGlobalScope('tenant')
                ->where('tenant_id', $targetTenant->getKey())
                ->where('is_active', true)
                ->find($targetDivisionId);

            if ($targetDivision === null) {
                throw ValidationException::withMessages([
                    'target_division_id' => 'Divisi tujuan tidak valid untuk Unit Bisnis yang dipilih.',
                ]);
            }

            if ($targetDepartment !== null && $targetDivision->department_id !== $targetDepartment->getKey()) {
                throw ValidationException::withMessages([
                    'target_division_id' => 'Divisi tidak berada di bawah departemen tujuan yang dipilih.',
                ]);
            }

            if ($targetDepartment === null && $targetDivision->department_id !== null) {
                $targetDepartment = Department::withoutGlobalScope('tenant')
                    ->where('tenant_id', $targetTenant->getKey())
                    ->where('is_active', true)
                    ->find($targetDivision->department_id);
            }
        }

        if ($targetDepartment === null && $targetDivision === null) {
            throw ValidationException::withMessages([
                'target_department_id' => 'Pilih departemen atau divisi tujuan.',
            ]);
        }

        return [$targetTenant, $targetDepartment, $targetDivision];
    }

    /**
     * ID departemen & divisi yang menjadi tanggung jawab user pada cabang aktif
     * (untuk scopeVisibleFor pada daftar, quick search, dan dashboard).
     *
     * @return array{departments: Collection<int, string>, divisions: Collection<int, string>}
     */
    public function handledUnitIds(User $user): array
    {
        $departmentIds = Department::query()
            ->where(function ($q) use ($user): void {
                $q->where('hod_user_id', $user->getKey())
                    ->orWhere('manager_user_id', $user->getKey());

                if ($user->employee_id !== null) {
                    $q->orWhere('hod_employee_id', $user->employee_id);
                }
            })
            ->pluck('id');

        $divisionIds = collect();

        if ($user->employee_id !== null) {
            $employee = Employee::query()->find($user->employee_id);

            if ($employee !== null && (
                $user->hasAnyRole(['hod', 'team_leader', 'staf_admin_dept'])
                || $this->structuralAuthority->isSupervisoryPosition($employee)
                || $this->structuralAuthority->isAdminPosition($employee)
            )) {
                if ($employee->department_id !== null) {
                    $departmentIds->push($employee->department_id);
                }
                if ($employee->division_id !== null) {
                    $divisionIds->push($employee->division_id);
                }
            }

            if ($employee?->position_id !== null) {
                $subordinatePositions = Position::query()
                    ->where('parent_position_id', $employee->position_id)
                    ->get(['department_id', 'division_id']);

                $departmentIds = $departmentIds->merge(
                    $subordinatePositions->pluck('department_id')->filter(),
                );
                $divisionIds = $divisionIds->merge(
                    $subordinatePositions->pluck('division_id')->filter(),
                );
            }
        }

        return [
            'departments' => $departmentIds->filter()->unique()->values(),
            'divisions' => $divisionIds->filter()->unique()->values(),
        ];
    }

    /**
     * ID WO pending di cabang aktif yang dapat diputuskan oleh user ini.
     *
     * @return Collection<int, string>
     */
    public function originApprovableWorkOrderIds(User $user): Collection
    {
        if (! $user->can('work-order.approve-request') && ! $user->isSuperAdmin()) {
            // Atasan posisi mungkin belum diberi permission approve-request secara manual;
            // tetap cek canDecide jika user bukan staf biasa.
            if ($user->employee_id === null) {
                return collect();
            }
        }

        return WorkOrder::query()
            ->where('status', WorkOrderStatus::PendingDeptApproval->value)
            ->with(['requester'])
            ->get(['id', 'requester_user_id', 'status'])
            ->filter(fn (WorkOrder $wo) => $this->canDecide($user, $wo))
            ->pluck('id')
            ->values();
    }

    public function requesterDepartment(User $requester): ?Department
    {
        return $this->requesterEmployee($requester)?->department;
    }

    /**
     * A3: semua staf wajib melalui gerbang review Atasan Divisi / HOD asal.
     * Akun pimpinan/supervisor atau akun tanpa karyawan tertaut otomatis
     * melewati gerbang ini.
     */
    public function needsApproval(User $requester, ?Department $targetDepartment = null): bool
    {
        if ($requester->isSuperAdmin()) {
            return false;
        }

        if ($requester->hasAnyRole([
            'admin_tenant',
            'general_manager',
            'deputy_general_manager',
            'hod',
            'team_leader',
        ])) {
            return false;
        }

        $employee = $this->requesterEmployee($requester);

        if ($employee === null) {
            return false;
        }

        $dept = $employee->department;

        if ($dept !== null && (
            $dept->hod_user_id === $requester->getKey()
            || $dept->manager_user_id === $requester->getKey()
            || $dept->hod_employee_id === $employee->getKey()
        )) {
            return false;
        }

        if ($employee->position_id !== null) {
            $hasSubordinates = Position::withoutGlobalScope('tenant')
                ->where('tenant_id', $employee->tenant_id)
                ->where('parent_position_id', $employee->position_id)
                ->exists();

            if ($hasSubordinates) {
                return false;
            }
        }

        return true;
    }

    /**
     * Daftar approver yang berhak memutuskan WO staf asal:
     * gabungan (inklusif) Atasan langsung berdasarkan struktur jabatan
     * (`Position.parent_position_id`) + `team_leader` divisi/dept +
     * HOD/Manager departemen asal (`hod_user_id`, `hod_employee_id`,
     * `manager_user_id`, role `hod`). Requester selalu dikecualikan.
     *
     * @return Collection<int, User>
     */
    public function approversFor(User $requester): Collection
    {
        $employee = $this->requesterEmployee($requester);

        if ($employee === null) {
            return collect();
        }

        $originTenantId = $employee->tenant_id;
        $candidates = collect();

        // 1. Atasan langsung via Position.parent_position_id (walk up max 3 tingkat)
        if ($employee->position_id !== null) {
            $candidates = $candidates->merge(
                $this->supervisorsFromPositionHierarchy($employee, $originTenantId),
            );
        }

        // 2. Team Leader pada divisi yang sama (atau departemen yang sama)
        $teamLeaders = User::query()
            ->whereHas('roles', fn ($q) => $q->where('name', 'team_leader'))
            ->whereHas('employee', function ($q) use ($employee, $originTenantId): void {
                $q->withoutGlobalScope('tenant')
                    ->where('tenant_id', $originTenantId)
                    ->whereNull('banned_at');

                if ($employee->division_id !== null) {
                    $q->where(function ($sub) use ($employee): void {
                        $sub->where('division_id', $employee->division_id);
                        if ($employee->department_id !== null) {
                            $sub->orWhere(fn ($d) => $d->where('department_id', $employee->department_id)->whereNull('division_id'));
                        }
                    });
                } elseif ($employee->department_id !== null) {
                    $q->where('department_id', $employee->department_id);
                } else {
                    $q->whereRaw('1 = 0');
                }
            })
            ->get();

        $candidates = $candidates->merge($teamLeaders);

        // 3. HOD / Deputy Manager departemen asal
        $department = $employee->department;
        if ($department !== null) {
            $candidates = $candidates
                ->merge($this->usersById($department->hod_user_id))
                ->merge($this->usersById($department->manager_user_id))
                ->merge($this->userForEmployeeId($department->hod_employee_id))
                ->merge($this->usersWithRoleInDepartment($department, 'hod'));
        }

        $filtered = $candidates
            ->filter(fn (User $u) => $u->is_active !== false)
            ->reject(fn (User $u) => $u->getKey() === $requester->getKey())
            ->unique('id')
            ->values();

        // 4. Fallback cabang apabila unit pengaju sama sekali belum punya atasan/HOD
        if ($filtered->isEmpty()) {
            $fallback = User::query()
                ->where('tenant_id', $originTenantId)
                ->where(function ($q): void {
                    $q->where('is_super_admin', true)
                        ->orWhereHas('roles', fn ($r) => $r->whereIn('name', ['general_manager', 'deputy_general_manager', 'admin_tenant']));
                })
                ->get()
                ->filter(fn (User $u) => $u->is_active !== false)
                ->reject(fn (User $u) => $u->getKey() === $requester->getKey())
                ->unique('id')
                ->values();

            Log::warning('Gerbang approval asal: memakai fallback pimpinan/admin cabang karena atasan/HOD unit belum terdefinisi.', [
                'requester_user_id' => $requester->getKey(),
                'department_id' => $employee->department_id,
                'division_id' => $employee->division_id,
                'tenant_id' => $originTenantId,
            ]);

            return $fallback;
        }

        return $filtered;
    }

    /**
     * Keanggotaan di daftar approver cabang asal (tanpa cek status WO).
     */
    public function isApprover(User $user, WorkOrder $workOrder): bool
    {
        if ($user->isSuperAdmin()) {
            return true;
        }

        $requester = $workOrder->relationLoaded('requester')
            && $workOrder->requester !== null
            && array_key_exists('employee_id', $workOrder->requester->getAttributes())
            ? $workOrder->requester
            : User::query()->find($workOrder->requester_user_id);

        if ($requester === null) {
            return false;
        }

        return $this->approversFor($requester)
            ->contains(fn (User $approver) => $approver->getKey() === $user->getKey());
    }

    /**
     * Boleh memutuskan permintaan asal (approve/reject) saat WO pending.
     */
    public function canDecide(User $user, WorkOrder $workOrder): bool
    {
        if ($workOrder->status !== WorkOrderStatus::PendingDeptApproval) {
            return false;
        }

        return $this->isApprover($user, $workOrder);
    }

    /**
     * A4: Otoritas penerima & pendelegasi di UNIT TUJUAN (berlaku untuk Admin
     * departemen/cabang maupun Atasan/HOD departemen/divisi tujuan, serta GM/DGM).
     * Otomatis menolak apabila WO belum dirilis (`released_at === null`).
     */
    public function isTargetHandler(User $user, WorkOrder $workOrder): bool
    {
        if ($workOrder->released_at === null) {
            return false;
        }

        if ($user->isSuperAdmin()) {
            return true;
        }

        $targetTenantId = $workOrder->target_tenant_id ?: $workOrder->tenant_id;

        if (! $this->tenantAccess->canOperate($user, $targetTenantId)) {
            return false;
        }

        if ($user->hasAnyRole(['admin_tenant', 'general_manager', 'deputy_general_manager'])) {
            return true;
        }

        $department = $workOrder->target_department_id
            ? ($workOrder->relationLoaded('targetDepartment')
                ? $workOrder->targetDepartment
                : Department::withoutGlobalScope('tenant')->find($workOrder->target_department_id))
            : null;

        if ($department !== null) {
            if ($department->hod_user_id === $user->getKey()
                || $department->manager_user_id === $user->getKey()
                || ($user->employee_id !== null && $department->hod_employee_id === $user->employee_id)) {
                return true;
            }
        }

        if ($user->employee_id === null) {
            return false;
        }

        $employee = Employee::withoutGlobalScope('tenant')->find($user->employee_id);

        if ($employee === null || $employee->tenant_id !== $targetTenantId || $employee->isBanned()) {
            return false;
        }

        if ($user->hasAnyRole(['hod', 'team_leader', 'staf_admin_dept'])
            || $this->structuralAuthority->isSupervisoryPosition($employee)
            || $this->structuralAuthority->isAdminPosition($employee)
        ) {
            if ($department !== null && $employee->department_id === $department->getKey()) {
                return true;
            }

            if ($workOrder->target_division_id !== null && $employee->division_id === $workOrder->target_division_id) {
                return true;
            }
        }

        // Untuk divisi independen (tanpa departemen): atasan langsung dari posisi di divisi tsb
        if ($department === null && $workOrder->target_division_id !== null && $employee->position_id !== null) {
            $parentPosIds = Position::withoutGlobalScope('tenant')
                ->where('tenant_id', $targetTenantId)
                ->where('division_id', $workOrder->target_division_id)
                ->whereNotNull('parent_position_id')
                ->pluck('parent_position_id');

            if ($parentPosIds->contains($employee->position_id)) {
                return true;
            }
        }

        return false;
    }

    /**
     * Alias lama untuk cancel-duplikat saat review.
     */
    public function isTargetReviewer(User $user, WorkOrder $workOrder): bool
    {
        return $this->isTargetHandler($user, $workOrder);
    }

    /**
     * Kandidat WO Induk aktif untuk konsolidasi / deteksi double WO (3A).
     * Tanpa parameter search: mencocokkan unit tujuan yang sama atau judul serupa
     * dalam 30 hari terakhir. Dengan search: cari berdasarkan nomor WO / judul / lokasi.
     *
     * @return Collection<int, WorkOrder>
     */
    public function duplicateCandidates(WorkOrder $workOrder, int $limit = 8, ?string $search = null): Collection
    {
        // 2A: WorkOrderStatus::Closed DIIZINKAN sebagai induk konsolidasi agar
        // permintaan duplikat terhadap pekerjaan yang sudah selesai langsung
        // memberi tahu pemohon bahwa pekerjaannya telah tuntas.
        $excluded = [
            WorkOrderStatus::Cancelled->value,
            WorkOrderStatus::RejectedByDept->value,
            WorkOrderStatus::Merged->value,
            WorkOrderStatus::Draft->value,
        ];

        $query = WorkOrder::query()
            ->with([
                'requester:id,name',
                'targetTenant:id,code,name',
                'targetDepartment:id,nama_department',
                'targetDivision:id,nama_division',
                'workData' => fn ($q) => $q->withoutGlobalScope('tenant')
                    ->select('id', 'work_order_id', 'tgl_selesai_aktual', 'tindakan', 'hasil_kesimpulan'),
            ])
            ->whereKeyNot($workOrder->getKey())
            ->whereNull('merged_into_work_order_id')
            ->whereNotIn('status', $excluded);

        $term = trim((string) ($search ?? ''));

        if ($term !== '') {
            $like = '%'.addcslashes($term, '%_\\').'%';
            $query->where(function ($q) use ($like): void {
                $q->where('nomor_wo', 'like', $like)
                    ->orWhere('title', 'like', $like)
                    ->orWhere('location', 'like', $like)
                    ->orWhereHas('targetDepartment', fn ($d) => $d->withoutGlobalScope('tenant')->where('nama_department', 'like', $like));
            });

            return $query
                ->orderByRaw("CASE WHEN status = 'closed' THEN 1 ELSE 0 END ASC")
                ->orderByDesc('created_at')
                ->limit($limit)
                ->get();
        }

        $normalizedTitle = mb_strtolower(trim($workOrder->title));

        return $query
            ->where('created_at', '>=', now()->subDays(30))
            ->where(function ($q) use ($workOrder, $normalizedTitle): void {
                $q->whereRaw('LOWER(TRIM(title)) = ?', [$normalizedTitle]);

                if ($workOrder->target_department_id !== null) {
                    $q->orWhere('target_department_id', $workOrder->target_department_id);
                } elseif ($workOrder->target_division_id !== null) {
                    $q->orWhere('target_division_id', $workOrder->target_division_id);
                }
            })
            ->orderByRaw('CASE WHEN LOWER(TRIM(title)) = ? THEN 0 ELSE 1 END', [$normalizedTitle])
            ->orderByRaw("CASE WHEN status = 'closed' THEN 1 ELSE 0 END ASC")
            ->orderByDesc('created_at')
            ->limit($limit)
            ->get();
    }

    /**
     * Approve oleh Atasan pengaju → rilis ke cabang & unit tujuan,
     * mendukung koreksi unit tujuan dan Multi-Unit Auto-Split (2A).
     *
     * @param  array<string, mixed>  $options
     */
    public function approve(User $approver, WorkOrder $workOrder, array $options = []): WorkOrder
    {
        return DB::transaction(function () use ($approver, $workOrder, $options): WorkOrder {
            if ($workOrder->status !== WorkOrderStatus::PendingDeptApproval) {
                abort(409, 'Work Order tidak dalam tahap persetujuan atasan.');
            }

            if (! $this->isApprover($approver, $workOrder)) {
                abort(403, 'Hanya atasan langsung atau HOD pengaju yang dapat menyetujui permintaan ini.');
            }

            $workOrder->loadMissing(['targetTenant', 'targetDepartment', 'targetDivision']);
            $previousUnitLabel = $workOrder->targetUnitLabel();
            $previousBranchId = $workOrder->target_tenant_id ?: $workOrder->tenant_id;

            $targetAdjusted = false;
            $adjustmentMeta = null;

            $hasOverride = array_key_exists('target_tenant_id', $options)
                || array_key_exists('target_department_id', $options)
                || array_key_exists('target_division_id', $options);

            if ($hasOverride) {
                $newTenantId = $options['target_tenant_id'] ?? $previousBranchId;
                $newDeptId = array_key_exists('target_department_id', $options)
                    ? ($options['target_department_id'] ?: null)
                    : $workOrder->target_department_id;
                $newDivId = array_key_exists('target_division_id', $options)
                    ? ($options['target_division_id'] ?: null)
                    : $workOrder->target_division_id;

                [$resolvedTenant, $resolvedDept, $resolvedDiv] = $this->resolveAndValidateTarget(
                    $newTenantId,
                    $newDeptId,
                    $newDivId,
                );

                $changed = $resolvedTenant->getKey() !== $previousBranchId
                    || $resolvedDept?->getKey() !== $workOrder->target_department_id
                    || $resolvedDiv?->getKey() !== $workOrder->target_division_id;

                if ($changed) {
                    $workOrder->forceFill([
                        'target_tenant_id' => $resolvedTenant->getKey(),
                        'target_department_id' => $resolvedDept?->getKey(),
                        'target_division_id' => $resolvedDiv?->getKey(),
                    ]);
                    $targetAdjusted = true;
                    $toLabel = trim(($resolvedDept?->nama_department ?? '').($resolvedDiv ? ($resolvedDept ? ' · ' : '').$resolvedDiv->nama_division : ''));
                    $adjustmentMeta = [
                        'from_unit' => $previousUnitLabel,
                        'to_unit' => $toLabel !== '' ? $toLabel : '-',
                        'notes' => filled($options['adjustment_notes'] ?? null) ? trim((string) $options['adjustment_notes']) : null,
                    ];
                }
            }

            $from = $workOrder->status;
            $workOrder->fill([
                'status' => WorkOrderStatus::WaitingHod->value,
                'status_tiket' => WorkOrderTicketStatus::WaitingHod->value,
                'released_at' => now(),
            ])->save();

            $eventMeta = $targetAdjusted ? ['target_adjusted' => $adjustmentMeta] : [];

            WorkOrderEvent::record(
                $workOrder,
                $approver,
                'request_approved',
                $from->value,
                WorkOrderStatus::WaitingHod->value,
                $eventMeta,
            );

            // Multi-Unit Auto-Split (2A)
            $additionalTargets = is_array($options['additional_targets'] ?? null) ? $options['additional_targets'] : [];
            if ($additionalTargets !== []) {
                $seenKeys = [
                    $this->targetTupleKey(
                        $workOrder->target_tenant_id ?: $workOrder->tenant_id,
                        $workOrder->target_department_id,
                        $workOrder->target_division_id,
                    ),
                ];

                /** @var WorkOrderService $woService */
                $woService = app(WorkOrderService::class);
                $spawned = [];

                foreach ($additionalTargets as $extra) {
                    [$extraTenant, $extraDept, $extraDiv] = $this->resolveAndValidateTarget(
                        $extra['target_tenant_id'] ?? ($workOrder->target_tenant_id ?: $workOrder->tenant_id),
                        $extra['target_department_id'] ?? null,
                        $extra['target_division_id'] ?? null,
                    );

                    $tupleKey = $this->targetTupleKey(
                        $extraTenant->getKey(),
                        $extraDept?->getKey(),
                        $extraDiv?->getKey(),
                    );

                    if (in_array($tupleKey, $seenKeys, true)) {
                        throw ValidationException::withMessages([
                            'additional_targets' => 'Unit tujuan tambahan tidak boleh sama dengan tujuan utama atau ganda.',
                        ]);
                    }
                    $seenKeys[] = $tupleKey;

                    $child = $woService->createSplitChild(
                        $workOrder,
                        $approver,
                        $extraTenant,
                        $extraDept,
                        $extraDiv,
                        isset($extra['notes']) ? (string) $extra['notes'] : null,
                    );

                    $spawned[] = [
                        'id' => $child->getKey(),
                        'nomor_wo' => $child->nomor_wo,
                        'unit' => $child->targetUnitLabel(),
                    ];
                }

                WorkOrderEvent::record(
                    $workOrder,
                    $approver,
                    'split_spawned',
                    WorkOrderStatus::WaitingHod->value,
                    WorkOrderStatus::WaitingHod->value,
                    ['children' => $spawned],
                );
            }

            $workOrder->refresh();

            $this->hodNotificationResolver
                ->resolveForWorkOrder($workOrder)
                ->each(fn (User $recipient) => $recipient->notify(new WorkOrderCreated($workOrder)));

            $workOrder->requester->notify(new WorkOrderRequestApproved($workOrder));

            return $workOrder->fresh(['childWorkOrders']);
        });
    }

    /**
     * 3A: Konsolidasi / gabung permintaan duplikat ke WO Induk yang aktif.
     * Pemohon WO yang digabung otomatis menjadi Co-Requester pada WO Induk.
     */
    public function consolidate(
        User $actor,
        WorkOrder $workOrder,
        string $targetWorkOrderId,
        ?string $notes = null,
    ): WorkOrder {
        return DB::transaction(function () use ($actor, $workOrder, $targetWorkOrderId, $notes): WorkOrder {
            $from = $workOrder->status;

            $allowed = match (true) {
                $from === WorkOrderStatus::PendingDeptApproval => $this->isApprover($actor, $workOrder),
                $from === WorkOrderStatus::WaitingHod => $this->isTargetHandler($actor, $workOrder),
                // 2A: izinkan konsolidasi juga di tahap HodApproved sebelum ditugaskan ke pelaksana.
                $from === WorkOrderStatus::HodApproved => $this->isTargetHandler($actor, $workOrder)
                    && empty($workOrder->assigned_employees),
                default => false,
            };

            if (! $allowed) {
                abort(403, 'Anda tidak berhak mengkonsolidasikan Work Order pada tahap ini.');
            }

            $parent = WorkOrder::withoutGlobalScope('tenant')
                ->with(['workData' => fn ($q) => $q->withoutGlobalScope('tenant')])
                ->find($targetWorkOrderId);

            // 2A: Closed DIIZINKAN sebagai WO Induk agar pemohon langsung tahu pekerjaan sudah selesai.
            $nonMergeable = [
                WorkOrderStatus::Cancelled,
                WorkOrderStatus::RejectedByDept,
                WorkOrderStatus::Merged,
                WorkOrderStatus::Draft,
            ];

            if ($parent === null
                || $parent->getKey() === $workOrder->getKey()
                || $parent->merged_into_work_order_id !== null
                || in_array($parent->status, $nonMergeable, true)
            ) {
                throw ValidationException::withMessages([
                    'target_work_order_id' => 'WO Induk tidak valid, dibatalkan, atau merupakan WO gabungan.',
                ]);
            }

            $parentIsClosed = $parent->status === WorkOrderStatus::Closed;

            $relatedBranches = array_filter([
                $workOrder->tenant_id,
                $workOrder->target_tenant_id,
            ]);
            $parentBranches = array_filter([
                $parent->tenant_id,
                $parent->target_tenant_id,
            ]);

            if (array_intersect($relatedBranches, $parentBranches) === [] && ! $actor->isSuperAdmin()) {
                throw ValidationException::withMessages([
                    'target_work_order_id' => 'WO Induk berada di luar cabang yang terkait.',
                ]);
            }

            $cleanNotes = filled($notes) ? trim($notes) : null;

            $workOrder->forceFill([
                'status' => WorkOrderStatus::Merged->value,
                'status_tiket' => WorkOrderTicketStatus::Merged->value,
                'merged_into_work_order_id' => $parent->getKey(),
                'merged_at' => now(),
                'merged_by_user_id' => $actor->getKey(),
                'merge_notes' => $cleanNotes,
            ])->save();

            WorkOrderEvent::record(
                $workOrder,
                $actor,
                'merged_into',
                $from->value,
                WorkOrderStatus::Merged->value,
                [
                    'parent_id' => $parent->getKey(),
                    'parent_nomor_wo' => $parent->nomor_wo,
                    'parent_was_closed' => $parentIsClosed,
                    'notes' => $cleanNotes,
                ],
            );

            WorkOrderEvent::record(
                $parent,
                $actor,
                'request_consolidated',
                $parent->status->value,
                $parent->status->value,
                [
                    'merged_wo_id' => $workOrder->getKey(),
                    'merged_nomor_wo' => $workOrder->nomor_wo,
                    'merged_requester_name' => $workOrder->requester?->name,
                    'parent_was_closed' => $parentIsClosed,
                    'notes' => $cleanNotes,
                ],
            );

            if ($workOrder->requester !== null) {
                $workOrder->requester->notify(new WorkOrderConsolidated(
                    $workOrder,
                    $parent,
                    $actor,
                    $cleanNotes,
                ));
            }

            return $workOrder->fresh(['mergedInto']);
        });
    }

    /**
     * Evaluasi izin re-route & pagar anti ping-pong (4A).
     *
     * @return array{allowed: bool, locked_by_limit: bool, count: int, max: int}
     */
    public function rerouteState(User $user, WorkOrder $workOrder): array
    {
        $count = (int) ($workOrder->reroute_count ?? 0);
        $max = self::MAX_DEPARTMENT_REROUTES;

        if ($workOrder->status !== WorkOrderStatus::WaitingHod
            || $workOrder->released_at === null
            || ! $this->isTargetHandler($user, $workOrder)
        ) {
            return [
                'allowed' => false,
                'locked_by_limit' => false,
                'count' => $count,
                'max' => $max,
            ];
        }

        $isExecutive = $user->isSuperAdmin()
            || $user->hasAnyRole(['general_manager', 'deputy_general_manager', 'admin_tenant']);

        $locked = $count >= $max && ! $isExecutive;

        return [
            'allowed' => ! $locked,
            'locked_by_limit' => $locked,
            'count' => $count,
            'max' => $max,
        ];
    }

    /**
     * 4A: Unit penerima mengalihkan (re-route) WO ke departemen/divisi/cabang
     * lain apabila bukan lingkup wilayah kerjanya, tanpa mengulang approval awal.
     *
     * @param  array<string, mixed>  $data
     */
    public function reroute(User $actor, WorkOrder $workOrder, array $data): WorkOrder
    {
        return DB::transaction(function () use ($actor, $workOrder, $data): WorkOrder {
            if ($workOrder->status !== WorkOrderStatus::WaitingHod || $workOrder->released_at === null) {
                abort(409, 'Pengalihan unit hanya dapat dilakukan saat WO menunggu penerimaan unit.');
            }

            if (! $this->isTargetHandler($actor, $workOrder)) {
                abort(403, 'Hanya HOD, Supervisor/Leader, atau Admin unit tujuan yang berhak mengalihkan WO.');
            }

            $state = $this->rerouteState($actor, $workOrder);
            if ($state['locked_by_limit']) {
                abort(403, 'Batas pengalihan unit (maks. 2x) tercapai. Eskalasikan ke GM / DGM / Admin Cabang.');
            }

            $workOrder->loadMissing(['targetTenant', 'targetDepartment', 'targetDivision']);
            $currentBranchId = $workOrder->target_tenant_id ?: $workOrder->tenant_id;
            $fromLabel = ($workOrder->targetTenant?->name ? $workOrder->targetTenant->name.' · ' : '')
                .$workOrder->targetUnitLabel();

            [$newTenant, $newDept, $newDiv] = $this->resolveAndValidateTarget(
                $data['target_tenant_id'] ?? $currentBranchId,
                $data['target_department_id'] ?? null,
                $data['target_division_id'] ?? null,
            );

            $sameTarget = $newTenant->getKey() === $currentBranchId
                && $newDept?->getKey() === $workOrder->target_department_id
                && $newDiv?->getKey() === $workOrder->target_division_id;

            if ($sameTarget) {
                throw ValidationException::withMessages([
                    'target_department_id' => 'Unit tujuan baru harus berbeda dari unit saat ini.',
                ]);
            }

            $reason = trim((string) ($data['reason'] ?? ''));
            $nextCount = (int) ($workOrder->reroute_count ?? 0) + 1;

            $workOrder->forceFill([
                'target_tenant_id' => $newTenant->getKey(),
                'target_department_id' => $newDept?->getKey(),
                'target_division_id' => $newDiv?->getKey(),
                'reroute_count' => $nextCount,
            ])->save();

            $workOrder->refresh();
            $workOrder->load(['targetTenant', 'targetDepartment', 'targetDivision']);
            $toLabel = ($workOrder->targetTenant?->name ? $workOrder->targetTenant->name.' · ' : '')
                .$workOrder->targetUnitLabel();

            WorkOrderEvent::record(
                $workOrder,
                $actor,
                'rerouted',
                WorkOrderStatus::WaitingHod->value,
                WorkOrderStatus::WaitingHod->value,
                [
                    'from_unit' => $fromLabel,
                    'to_unit' => $toLabel,
                    'reason' => $reason,
                    'reroute_count' => $nextCount,
                ],
            );

            // Notifikasi 3 arah: (1) penerima unit baru, (2) requester, (3) approver asal
            $originApproverIds = $workOrder->events()
                ->where('action', 'request_approved')
                ->pluck('user_id')
                ->filter()
                ->unique()
                ->all();

            $originApprovers = $originApproverIds !== []
                ? User::query()->whereIn('id', $originApproverIds)->get()
                : collect();

            $newTargetHandlers = $this->hodNotificationResolver->resolveForWorkOrder($workOrder);

            $recipients = collect()
                ->merge($newTargetHandlers)
                ->push($workOrder->requester)
                ->merge($originApprovers)
                ->filter()
                ->unique('id')
                ->reject(fn (User $u): bool => $u->getKey() === $actor->getKey())
                ->values();

            $recipients->each(fn (User $recipient) => $recipient->notify(
                new WorkOrderRerouted($workOrder, $actor, $fromLabel, $toLabel, $reason),
            ));

            return $workOrder;
        });
    }

    private function targetTupleKey(?string $tenantId, ?string $deptId, ?string $divId): string
    {
        return ($tenantId ?? '').'|'.($deptId ?? '').'|'.($divId ?? '');
    }

    /**
     * Reject oleh Atasan Divisi / HOD asal → alasan wajib.
     */
    public function reject(User $approver, WorkOrder $workOrder, string $reason): WorkOrder
    {
        return DB::transaction(function () use ($approver, $workOrder, $reason): WorkOrder {
            if ($workOrder->status !== WorkOrderStatus::PendingDeptApproval) {
                abort(409, 'Work Order tidak dalam tahap persetujuan unit pengaju.');
            }

            if (! $this->isApprover($approver, $workOrder)) {
                abort(403, 'Hanya atasan divisi atau HOD pengaju yang dapat menolak permintaan ini.');
            }

            $from = $workOrder->status;
            $workOrder->update([
                'status' => WorkOrderStatus::RejectedByDept->value,
                'status_tiket' => WorkOrderTicketStatus::RejectedByDept->value,
                'request_rejection_reason' => $reason,
            ]);

            WorkOrderEvent::record(
                $workOrder,
                $approver,
                'request_rejected',
                $from->value,
                WorkOrderStatus::RejectedByDept->value,
                ['reason' => $reason],
            );

            $workOrder->requester->notify(new WorkOrderRequestRejected($workOrder, $reason));

            return $workOrder;
        });
    }

    /**
     * Revisi WO yang ditolak sebelum resubmit.
     *
     * @param  array<string, mixed>  $data
     */
    public function updateRejected(User $requester, WorkOrder $workOrder, array $data): WorkOrder
    {
        return DB::transaction(function () use ($requester, $workOrder, $data): WorkOrder {
            $this->assertRequester($requester, $workOrder);

            if ($workOrder->status !== WorkOrderStatus::RejectedByDept) {
                abort(409, 'Hanya Work Order yang ditolak unit pengaju yang dapat direvisi.');
            }

            $workOrder->update($data);

            WorkOrderEvent::record(
                $workOrder,
                $requester,
                'request_updated',
                WorkOrderStatus::RejectedByDept->value,
                WorkOrderStatus::RejectedByDept->value,
                ['fields' => array_keys($data)],
            );

            return $workOrder;
        });
    }

    /**
     * Ajukan ulang WO yang ditolak.
     */
    public function resubmit(User $requester, WorkOrder $workOrder): WorkOrder
    {
        return DB::transaction(function () use ($requester, $workOrder): WorkOrder {
            $this->assertRequester($requester, $workOrder);

            if ($workOrder->status !== WorkOrderStatus::RejectedByDept) {
                abort(409, 'Hanya Work Order yang ditolak unit pengaju yang bisa diajukan ulang.');
            }

            $from = $workOrder->status;
            $workOrder->update([
                'status' => WorkOrderStatus::PendingDeptApproval->value,
                'status_tiket' => WorkOrderTicketStatus::PendingDeptApproval->value,
                'request_rejection_reason' => null,
            ]);

            WorkOrderEvent::record(
                $workOrder,
                $requester,
                'resubmitted',
                $from->value,
                WorkOrderStatus::PendingDeptApproval->value,
            );

            $this->notifyApprovers($workOrder);

            return $workOrder;
        });
    }

    /**
     * Cancel terminal:
     * (a) belum rilis (Pending/Rejected): requester ATAU approver unit asal;
     * (b) saat review (WaitingHod): penerima/reviewer unit tujuan sebagai duplikat.
     */
    public function cancel(User $actor, WorkOrder $workOrder, ?string $reason = null, ?string $duplicateOfWorkOrderId = null): WorkOrder
    {
        return DB::transaction(function () use ($actor, $workOrder, $reason, $duplicateOfWorkOrderId): WorkOrder {
            $from = $workOrder->status;
            $isRequester = $workOrder->requester_user_id === $actor->getKey();

            $allowed = match (true) {
                $from === WorkOrderStatus::PendingDeptApproval,
                $from === WorkOrderStatus::RejectedByDept => $isRequester || $this->isApprover($actor, $workOrder),
                $from === WorkOrderStatus::WaitingHod => $duplicateOfWorkOrderId !== null
                    && $this->isTargetHandler($actor, $workOrder),
                default => false,
            };

            if (! $allowed) {
                abort(403, 'Anda tidak berhak membatalkan Work Order ini pada tahap ini.');
            }

            $meta = ['reason' => $reason];

            if ($duplicateOfWorkOrderId !== null) {
                $duplicate = WorkOrder::query()->whereKey($duplicateOfWorkOrderId)->first();

                if ($duplicate === null || $duplicate->getKey() === $workOrder->getKey()) {
                    throw ValidationException::withMessages([
                        'duplicate_of' => 'Work Order duplikat tidak ditemukan.',
                    ]);
                }

                $meta['duplicate_of'] = $duplicate->nomor_wo;
                $meta['duplicate_of_id'] = $duplicate->getKey();
            }

            $workOrder->update([
                'status' => WorkOrderStatus::Cancelled->value,
                'status_tiket' => WorkOrderTicketStatus::Cancelled->value,
            ]);

            WorkOrderEvent::record(
                $workOrder,
                $actor,
                'cancelled',
                $from->value,
                WorkOrderStatus::Cancelled->value,
                $meta,
            );

            $workOrder->requester->notify(new WorkOrderCancelled(
                $workOrder,
                $reason,
                $meta['duplicate_of'] ?? null,
            ));

            return $workOrder;
        });
    }

    public function notifyApprovers(WorkOrder $workOrder): void
    {
        $duplicates = $this->duplicateCandidates($workOrder)
            ->pluck('nomor_wo')
            ->all();

        $this->approversFor($workOrder->requester)
            ->each(fn (User $recipient) => $recipient->notify(
                new WorkOrderRequestSubmitted($workOrder, $duplicates),
            ));
    }

    /**
     * Telusuri atasan langsung melalui `positions.parent_position_id` (maks 3 tingkat).
     *
     * @return Collection<int, User>
     */
    private function supervisorsFromPositionHierarchy(Employee $employee, string $tenantId): Collection
    {
        $positionId = $employee->position_id;
        $visited = [];
        $supervisors = collect();

        for ($depth = 0; $depth < 3 && $positionId !== null; $depth++) {
            if (in_array($positionId, $visited, true)) {
                break;
            }
            $visited[] = $positionId;

            $position = Position::withoutGlobalScope('tenant')
                ->where('tenant_id', $tenantId)
                ->find($positionId);

            if ($position === null || $position->parent_position_id === null) {
                break;
            }

            $parentId = $position->parent_position_id;

            // Cari karyawan yang menduduki jabatan induk di cabang yg sama,
            // utamakan divisi/departemen yang selaras.
            $holders = Employee::withoutGlobalScope('tenant')
                ->with('user')
                ->where('tenant_id', $tenantId)
                ->where('position_id', $parentId)
                ->whereNull('banned_at')
                ->get();

            $sameDivision = $employee->division_id !== null
                ? $holders->where('division_id', $employee->division_id)
                : collect();

            $sameDepartment = $employee->department_id !== null
                ? $holders->where('department_id', $employee->department_id)
                : collect();

            $matched = match (true) {
                $sameDivision->isNotEmpty() => $sameDivision,
                $sameDepartment->isNotEmpty() => $sameDepartment,
                default => $holders,
            };

            $users = $matched->map(fn (Employee $emp) => $emp->user)->filter();

            if ($users->isNotEmpty()) {
                $supervisors = $supervisors->merge($users);
            }

            $positionId = $parentId;
        }

        return $supervisors;
    }

    private function assertRequester(User $user, WorkOrder $workOrder): void
    {
        if ($workOrder->requester_user_id !== $user->getKey()) {
            abort(403, 'Hanya pemohon yang dapat melakukan aksi ini.');
        }
    }

    /**
     * @return Collection<int, User>
     */
    private function usersById(?int $userId): Collection
    {
        if ($userId === null) {
            return collect();
        }

        return User::query()->whereKey($userId)->get();
    }

    /**
     * @return Collection<int, User>
     */
    private function userForEmployeeId(?string $employeeId): Collection
    {
        if ($employeeId === null) {
            return collect();
        }

        $user = Employee::withoutGlobalScope('tenant')
            ->with('user')
            ->find($employeeId)
            ?->user;

        return $user !== null ? collect([$user]) : collect();
    }

    /**
     * @return Collection<int, User>
     */
    private function usersWithRoleInDepartment(Department $department, string $role): Collection
    {
        return User::query()
            ->whereHas('roles', fn ($query) => $query->where('name', $role))
            ->whereHas('employee', fn ($query) => $query
                ->withoutGlobalScope('tenant')
                ->where('tenant_id', $department->tenant_id)
                ->where('department_id', $department->getKey())
                ->whereNull('banned_at'))
            ->get();
    }
}
