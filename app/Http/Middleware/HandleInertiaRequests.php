<?php

namespace App\Http\Middleware;

use App\ExtendRequestStatus;
use App\Models\DailyWork;
use App\Models\Department;
use App\Models\Employee;
use App\Models\ExtendRequest;
use App\Models\Tenant;
use App\Models\WorkOrder;
use App\Models\WorkOrderHold;
use App\Services\DailyWorkService;
use App\Services\StructuralAuthorityResolver;
use App\Services\WorkOrderRequestService;
use App\WorkOrderStatus;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Inertia\Middleware;

class HandleInertiaRequests extends Middleware
{
    /**
     * The root template that's loaded on the first page visit.
     *
     * @see https://inertiajs.com/server-side-setup#root-template
     *
     * @var string
     */
    protected $rootView = 'app';

    /**
     * Determines the current asset version.
     *
     * @see https://inertiajs.com/asset-versioning
     */
    public function version(Request $request): ?string
    {
        return parent::version($request);
    }

    /**
     * Define the props that are shared by default.
     *
     * @see https://inertiajs.com/shared-data
     *
     * @return array<string, mixed>
     */
    public function share(Request $request): array
    {
        $user = $request->user();

        $currentTenant = null;
        $availableTenants = [];

        try {
            $activeTenant = Tenant::current();

            $isSuperAdmin = $user?->isSuperAdmin() ?? false;

            if ($activeTenant) {
                $currentTenant = $activeTenant->only(['id', 'name']);
                $query = $user
                    ? ($isSuperAdmin
                        ? Tenant::latest()->get()
                        : $this->getUserTenants($user))
                    : collect();
                $availableTenants = $query->map(fn (Tenant $t) => $this->mapTenant($t));
            } elseif ($user) {
                $query = $isSuperAdmin ? Tenant::latest()->get() : $this->getUserTenants($user);
                $availableTenants = $query->map(fn (Tenant $t) => $this->mapTenant($t));
            }
        } catch (\Throwable $e) {
            Log::warning('HandleInertiaRequests: '.$e->getMessage());
        }

        $isSuperAdmin = $user?->isSuperAdmin() ?? false;

        $isImpersonating = $isSuperAdmin
            && $request->session()->get('is_impersonating', false)
            && $request->session()->get('impersonated_at');

        $userPhotoUrl = $user ? $this->resolveUserPhotoUrl($user) : null;

        return [
            ...parent::share($request),
            'name' => config('app.name'),
            'auth' => [
                'user' => $user
                    ? array_merge($user->toArray(), [
                        'avatar' => $userPhotoUrl,
                        'photo_url' => $userPhotoUrl,
                        'roles' => $user->getRoleNames()->toArray(),
                    ])
                    : null,
                'isSuperAdmin' => $isSuperAdmin,
                // Ability flags computed through the Gate (never the raw
                // permission list): a super admin holds zero DB permissions
                // by design, so flags must survive the bypass (ADR-0004).
                'can' => [
                    'dashboard.read' => (bool) ($user?->can('dashboard.read')),
                    'role.read' => (bool) ($user?->can('role.read')),
                    'role.create' => (bool) ($user?->can('role.create')),
                    'role.update' => (bool) ($user?->can('role.update')),
                    'role.delete' => (bool) ($user?->can('role.delete')),
                    'permission.read' => (bool) ($user?->can('permission.read')),
                    'permission.create' => (bool) ($user?->can('permission.create')),
                    'permission.update' => (bool) ($user?->can('permission.update')),
                    'permission.delete' => (bool) ($user?->can('permission.delete')),
                    'akun.read' => (bool) ($user?->can('akun.read')),
                    'akun.update' => (bool) ($user?->can('akun.update')),
                    // Gateway WhatsApp per tenant (ADR-0009 amendmen).
                    'whatsapp.read' => (bool) ($user?->can('whatsapp.read')),
                    'whatsapp.update' => (bool) ($user?->can('whatsapp.update')),
                    // Sinkronisasi OptiGate & pengaturan jadwal.
                    'gate.read' => (bool) ($user?->can('gate.read')),
                    'gate.update' => (bool) ($user?->can('gate.update')),
                    // Audit Log sistem.
                    'audit.read' => (bool) ($user?->can('audit.read')),
                    // Organisasi & Master Data.
                    'department.read' => (bool) ($user?->can('department.read')),
                    'department.update' => (bool) ($user?->can('department.update')),
                    'division.read' => (bool) ($user?->can('division.read')),
                    'division.update' => (bool) ($user?->can('division.update')),
                    'position.read' => (bool) ($user?->can('position.read')),
                    'position.update' => (bool) ($user?->can('position.update')),
                    'employee.read' => (bool) ($user?->can('employee.read')),
                    'employee.update' => (bool) ($user?->can('employee.update')),
                    'tenant.read' => (bool) ($user?->can('tenant.read')),
                    'tenant.update' => (bool) ($user?->can('tenant.update')),
                    'work-type.read' => (bool) ($user?->can('work-type.read')),
                    'work-type.create' => (bool) ($user?->can('work-type.create')),
                    'work-type.update' => (bool) ($user?->can('work-type.update')),
                    'work-type.delete' => (bool) ($user?->can('work-type.delete')),
                    'location.read' => (bool) ($user?->can('location.read')),
                    'location.create' => (bool) ($user?->can('location.create')),
                    'location.update' => (bool) ($user?->can('location.update')),
                    'location.delete' => (bool) ($user?->can('location.delete')),
                    // Eskalasi keterlambatan SLA per cabang.
                    'escalation.read' => (bool) ($user?->can('escalation.read')),
                    'escalation.update' => (bool) ($user?->can('escalation.update')),
                    // Work Order & Work Planning.
                    'work-order.read' => (bool) ($user?->can('work-order.read')),
                    'work-order.create' => (bool) ($user?->can('work-order.create')),
                    'work-order.update' => (bool) ($user?->can('work-order.update')),
                    'work-order.delete' => (bool) ($user?->can('work-order.delete')),
                    // WO slice 1: HOD review/assign actions on the show page.
                    'work-order.review' => (bool) ($user?->can('work-order.review')),
                    'work-order.assign' => (bool) ($user?->can('work-order.assign')),
                    // WO slice 2: pelaksana submit hasil + HOD verify (FR-1.7/1.8).
                    'work-order.submit' => (bool) ($user?->can('work-order.submit')),
                    'work-order.verify' => (bool) ($user?->can('work-order.verify')),
                    // WO slice 3: extend deadline WO telat (FR-2.3–2.5).
                    'work-order.extend' => (bool) ($user?->can('work-order.extend')),
                    'work-order.extend-approve' => (bool) ($user?->can('work-order.extend-approve')),
                    // ADR-0011: gerbang approval lintas-department — inbox
                    // approver department pengaju.
                    'work-order.approve-request' => (bool) ($user?->can('work-order.approve-request')),
                    // FR-3.3: finalisasi analitik post-mortem pada WO selesai.
                    'work-order.finalize' => (bool) ($user?->can('work-order.finalize')),
                    // FR-2.4 Work Planning.
                    'work-planning.read' => (bool) ($user?->can('work-planning.read')),
                    'work-planning.update' => (bool) ($user?->can('work-planning.update')),
                    'work-planning.approve' => (bool) ($user?->can('work-planning.approve')),
                    // FR-5.x Daily Work — daftar harian + kelola template/adhoc (HOD).
                    'daily-work.read' => (bool) ($user?->can('daily-work.read')),
                    'daily-work.update' => (bool) ($user?->can('daily-work.update')),
                    'daily-work.create' => (bool) ($user?->can('daily-work.create')),
                    'daily-work.delete' => (bool) ($user?->can('daily-work.delete')),
                    'daily-work.verify' => (bool) ($user?->can('daily-work.verify')),
                ],
            ],
            'tenant' => $currentTenant,
            // The route identifier for {tenant} URLs — the code slug, not the
            // ULID. Null in central contexts (admin panel, pre-tenant pages).
            'activeTenant' => $activeTenant?->code,
            // Current route identity, so the tenant switcher can rebuild the
            // same page for another tenant server-side (models reduced to
            // their route keys).
            'route' => [
                'name' => $request->route()?->getName(),
                'params' => collect($request->route()?->parameters() ?? [])
                    ->map(fn ($value) => $value instanceof Model
                        ? $value->getRouteKey()
                        : $value)
                    ->all(),
            ],
            'availableTenants' => $availableTenants,
            'tenants' => $availableTenants,
            'impersonation' => [
                'active' => $isImpersonating,
                'home_tenant_id' => $user?->tenant_id,
                'impersonated_at' => $request->session()->get('impersonated_at'),
            ],
            'sidebarOpen' => ! $request->hasCookie('sidebar_state') || $request->cookie('sidebar_state') === 'true',
            'flash' => [
                'success' => fn (): ?string => $request->session()->get('success'),
                'error' => fn (): ?string => $request->session()->get('error'),
            ],
            'unreadNotificationsCount' => fn (): int => $user?->unreadNotifications()->count() ?? 0,
            'notifications' => fn (): array => $this->resolveRecentNotifications($user, $activeTenant ?? null),
            'navCounts' => fn (): array => $this->resolveNavCounts($user, $activeTenant ?? null),
        ];
    }

    /**
     * Resolve recent database notifications for the global navbar popover.
     *
     * @return list<array{
     *     id: string,
     *     type: string,
     *     title: string,
     *     message: string,
     *     nomor_wo: string|null,
     *     url: string|null,
     *     read_at: string|null,
     *     created_at: string,
     *     created_at_iso: string|null
     * }>
     */
    private function resolveRecentNotifications($user, ?Tenant $activeTenant): array
    {
        if (! $user) {
            return [];
        }

        try {
            $items = $user->notifications()
                ->orderByDesc('created_at')
                ->limit(20)
                ->get();

            if ($items->isEmpty()) {
                return [];
            }

            $woIds = $items
                ->map(fn ($item) => is_array($item->data) ? ($item->data['work_order_id'] ?? null) : null)
                ->filter(fn ($id) => filled($id))
                ->map(fn ($id) => (string) $id)
                ->unique()
                ->values();

            $woTenantCodes = [];
            if ($woIds->isNotEmpty()) {
                $wos = WorkOrder::withoutGlobalScope('tenant')
                    ->whereIn('id', $woIds)
                    ->get(['id', 'tenant_id', 'target_tenant_id', 'released_at']);

                $allTenantIds = $wos->pluck('tenant_id')
                    ->merge($wos->pluck('target_tenant_id'))
                    ->filter()
                    ->unique();

                $tenantCodesById = $allTenantIds->isNotEmpty()
                    ? Tenant::query()
                        ->whereIn('id', $allTenantIds)
                        ->pluck('code', 'id')
                    : collect();

                $userHomeTenantId = $user->resolvedHomeTenantId();

                foreach ($wos as $wo) {
                    // Pilih slug tenant yang aman bagi penerima (menghindari 403
                    // pada WO lintas Unit Bisnis).
                    $chosenTenantId = null;

                    if ($activeTenant !== null && (
                        $wo->tenant_id === $activeTenant->getKey()
                        || ($wo->target_tenant_id === $activeTenant->getKey() && $wo->released_at !== null)
                    )) {
                        $chosenTenantId = $activeTenant->getKey();
                    } elseif ($userHomeTenantId !== null && $userHomeTenantId === $wo->target_tenant_id && $wo->released_at !== null) {
                        $chosenTenantId = $wo->target_tenant_id;
                    } elseif ($userHomeTenantId !== null && $userHomeTenantId === $wo->tenant_id) {
                        $chosenTenantId = $wo->tenant_id;
                    } else {
                        $chosenTenantId = $wo->tenant_id;
                    }

                    $code = $tenantCodesById->get($chosenTenantId);
                    if (filled($code)) {
                        $woTenantCodes[(string) $wo->getKey()] = (string) $code;
                    }
                }
            }

            $fallbackTenantCode = $activeTenant?->code;
            if (! filled($fallbackTenantCode) && filled($user->tenant_id)) {
                $resolved = Tenant::query()->whereKey($user->tenant_id)->value('code');
                $fallbackTenantCode = filled($resolved) ? (string) $resolved : null;
            }

            return $items->map(function ($n) use ($fallbackTenantCode, $woTenantCodes): array {
                $data = is_array($n->data) ? $n->data : [];
                $type = (string) ($data['type'] ?? $n->type ?? 'system');

                return [
                    'id' => (string) $n->id,
                    'type' => $type,
                    'title' => $this->resolveNotificationTitle($data, $type),
                    'message' => (string) ($data['message'] ?? ''),
                    'nomor_wo' => isset($data['nomor_wo']) && $data['nomor_wo'] !== '' ? (string) $data['nomor_wo'] : null,
                    'url' => $this->resolveNotificationUrl($data, $type, $fallbackTenantCode, $woTenantCodes),
                    'read_at' => $n->read_at?->toIso8601String(),
                    'created_at' => $n->created_at?->locale('id')->diffForHumans() ?? '',
                    'created_at_iso' => $n->created_at?->toIso8601String(),
                ];
            })->values()->all();
        } catch (\Throwable $e) {
            Log::warning('HandleInertiaRequests::resolveRecentNotifications: '.$e->getMessage());

            return [];
        }
    }

    /**
     * @param  array<string, mixed>  $data
     */
    private function resolveNotificationTitle(array $data, string $type): string
    {
        if (isset($data['title']) && trim((string) $data['title']) !== '') {
            return trim((string) $data['title']);
        }

        return match ($type) {
            'work_order.created' => 'Work Order Baru',
            'work_order.assigned' => 'Penugasan Work Order',
            'work_order.leader_assigned' => 'Pantauan Leader Pengawas',
            'work_order.shift_handover' => 'Estafet Shift Work Order',
            'work_order.reviewed' => 'Review Work Order',
            'work_order.submitted' => 'Hasil WO Diserahkan',
            'work_order.verified' => 'Work Order Terverifikasi',
            'work_order.rejected' => 'Work Order Ditolak',
            'work_order.cancelled' => 'Work Order Dibatalkan',
            'work_order.consolidated' => 'Permintaan WO Dikonsolidasikan',
            'work_order.rerouted' => 'Work Order Dialihkan',
            'work_order.placed_on_hold' => 'Work Order Tertunda (Kendala)',
            'work_order.hold_requested' => 'Pengajuan Kendala WO (Approval GM)',
            'work_order.hold_rejected' => 'Pengajuan Kendala WO Ditolak',
            'work_order.resumed_from_hold' => 'Work Order Dilanjutkan',
            'work_order.prerequisite_completed' => 'WO Prasyarat Selesai',
            'work_order.escalated' => 'Eskalasi Deadline WO',
            'work_order.request_submitted' => 'Pengajuan Approval WO',
            'work_order.request_approved' => 'Approval WO Disetujui',
            'work_order.request_rejected' => 'Approval WO Ditolak',
            'work_order.extend_requested', 'work_planning.extend_requested' => 'Pengajuan Extend WO',
            'work_order.extend_approved' => 'Extend WO Disetujui',
            'work_order.extend_rejected' => 'Extend WO Ditolak',
            'work_planning.extend_decided' => 'Keputusan Extend Jadwal',
            'daily_work.assigned' => 'Tugas Harian Baru',
            'daily_work.rejected' => 'Tugas Harian Perlu Revisi',
            'daily_work.verified' => 'Tugas Harian Disetujui',
            default => 'Notifikasi',
        };
    }

    /**
     * @param  array<string, mixed>  $data
     * @param  array<string, string>  $woTenantCodes
     */
    private function resolveNotificationUrl(
        array $data,
        string $type,
        ?string $fallbackTenantCode,
        array $woTenantCodes,
    ): ?string {
        if (isset($data['url']) && is_string($data['url']) && trim($data['url']) !== '') {
            return trim($data['url']);
        }

        if (isset($data['work_order_id']) && filled($data['work_order_id'])) {
            $woId = (string) $data['work_order_id'];
            $tenantCode = $woTenantCodes[$woId] ?? $fallbackTenantCode;

            if (filled($tenantCode)) {
                return route('work-orders.show', ['tenant' => $tenantCode, 'workOrder' => $woId], false);
            }
        }

        if (str_starts_with($type, 'daily_work.') || isset($data['daily_work_id'])) {
            if (filled($fallbackTenantCode)) {
                $params = ['tenant' => $fallbackTenantCode];
                if (isset($data['work_date']) && filled($data['work_date'])) {
                    $params['date'] = (string) $data['work_date'];
                }

                return route('daily-work.index', $params, false);
            }
        }

        return null;
    }

    /**
     * Lightweight badge counters for the Enterprise Top Navbar (tenant-scoped).
     *
     * @return array{openWorkOrders: int, pendingApprovals: int, pendingExtends: int, pendingDailyVerifications: int}
     */
    private function resolveNavCounts($user, ?Tenant $activeTenant): array
    {
        if (! $user || ! $activeTenant) {
            return [
                'openWorkOrders' => 0,
                'pendingApprovals' => 0,
                'canApproveRequests' => false,
                'pendingExtends' => 0,
                'pendingHoldApprovals' => 0,
                'canDecideHolds' => false,
                'pendingDailyVerifications' => 0,
                'myAssignments' => 0,
                'poolAvailable' => 0,
                'pendingUnitActions' => 0,
                'hasUnitInbox' => false,
            ];
        }

        try {
            $hasOversight = $user->isSuperAdmin()
                || $user->hasAnyRole(['admin_tenant', 'general_manager', 'deputy_general_manager', 'viewer']);

            $requestService = app(WorkOrderRequestService::class);
            $approvableWoIds = $requestService->originApprovableWorkOrderIds($user);

            $woQuery = WorkOrder::query()
                ->whereNotIn('status', [
                    WorkOrderStatus::Closed->value,
                    WorkOrderStatus::Merged->value,
                    WorkOrderStatus::Cancelled->value,
                ]);

            $handled = $requestService->handledUnitIds($user);

            if (! $hasOversight) {
                $woQuery->visibleFor($user, $handled['departments'], $handled['divisions'], $approvableWoIds);
            }

            $openWorkOrders = $woQuery->count();

            $employeeId = (string) ($user->employee_id ?? '');
            $myAssignmentsCount = $employeeId === ''
                ? 0
                : WorkOrder::query()
                    ->whereIn('status', [
                        WorkOrderStatus::Assigned->value,
                        WorkOrderStatus::InProgress->value,
                        WorkOrderStatus::OnHold->value,
                        WorkOrderStatus::Revision->value,
                    ])
                    ->whereJsonContains('assigned_employees', $employeeId)
                    ->count();

            $poolAvailableCount = 0;
            if ($employeeId !== '') {
                $actorEmployee = Employee::withoutGlobalScope('tenant')
                    ->find($employeeId, ['id', 'tenant_id', 'department_id', 'division_id', 'banned_at']);

                if ($actorEmployee !== null
                    && ! $actorEmployee->isBanned()
                    && ($actorEmployee->department_id !== null || $actorEmployee->division_id !== null)) {
                    $poolAvailableCount = WorkOrder::query()
                        ->where('dispatch_mode', 'team_pool')
                        ->whereNotNull('released_at')
                        ->where('target_tenant_id', $actorEmployee->tenant_id)
                        ->whereIn('status', [
                            WorkOrderStatus::Assigned->value,
                            WorkOrderStatus::InProgress->value,
                            WorkOrderStatus::Revision->value,
                        ])
                        ->where(function (Builder $unitQ) use ($actorEmployee): void {
                            if ($actorEmployee->department_id !== null) {
                                $unitQ->where('target_department_id', $actorEmployee->department_id);
                            }
                            if ($actorEmployee->division_id !== null) {
                                $method = $actorEmployee->department_id !== null ? 'orWhere' : 'where';
                                $unitQ->{$method}(function (Builder $divOnlyQ) use ($actorEmployee): void {
                                    $divOnlyQ->whereNull('target_department_id')
                                        ->where('target_division_id', $actorEmployee->division_id);
                                });
                            }
                        })
                        ->get(['id', 'assigned_employees', 'awaiting_shift_handover'])
                        ->filter(function (WorkOrder $wo) use ($employeeId): bool {
                            $assigned = $wo->assigned_employees ?? [];
                            if (in_array($employeeId, $assigned, true)) {
                                return false;
                            }

                            return $assigned === [] || (bool) $wo->awaiting_shift_handover;
                        })
                        ->count();
                }
            }

            $hasUnitInbox = $hasOversight
                || $handled['departments']->isNotEmpty()
                || $handled['divisions']->isNotEmpty();

            $canVerify = $user->can('work-order.verify') || $user->isSuperAdmin();
            $pendingUnitActions = 0;

            if ($hasUnitInbox) {
                $pendingUnitActions = WorkOrder::query()
                    ->whereIn('status', [
                        WorkOrderStatus::WaitingHod->value,
                        WorkOrderStatus::PendingVerify->value,
                    ])
                    ->get([
                        'id',
                        'tenant_id',
                        'target_tenant_id',
                        'target_department_id',
                        'target_division_id',
                        'released_at',
                        'requester_user_id',
                        'status',
                    ])
                    ->filter(function (WorkOrder $wo) use ($user, $requestService, $canVerify): bool {
                        if ($wo->status === WorkOrderStatus::WaitingHod) {
                            return $requestService->isTargetHandler($user, $wo);
                        }

                        if ($wo->status === WorkOrderStatus::PendingVerify) {
                            return $canVerify && (
                                $user->isSuperAdmin()
                                || $user->hasAnyRole(['admin_tenant', 'general_manager', 'deputy_general_manager'])
                                || $requestService->isTargetHandler($user, $wo)
                            );
                        }

                        return false;
                    })
                    ->count();
            }

            $canApproveRequests = $user->can('work-order.approve-request')
                || $user->isSuperAdmin()
                || $approvableWoIds->isNotEmpty()
                || app(StructuralAuthorityResolver::class)->isStructuralOriginApprover($user);

            $pendingApprovals = $canApproveRequests
                ? $approvableWoIds->count()
                : 0;

            $canDecideExtends = $user->can('work-order.extend-approve')
                || $user->can('work-planning.approve');

            $pendingExtends = $canDecideExtends
                ? ExtendRequest::query()
                    ->whereIn('status', array_map(
                        fn (ExtendRequestStatus $s) => $s->value,
                        ExtendRequestStatus::pendingStates(),
                    ))
                    ->count()
                : 0;

            $canDecideHolds = $user->isSuperAdmin()
                || $user->hasAnyRole(['general_manager', 'deputy_general_manager']);

            $pendingHoldApprovals = $canDecideHolds
                ? WorkOrderHold::withoutGlobalScope('tenant')
                    ->where('tenant_id', $activeTenant->getKey())
                    ->where('approval_status', WorkOrderHold::APPROVAL_PENDING)
                    ->whereNull('resolved_at')
                    ->count()
                : 0;

            $pendingDailyVerifications = $user->can('daily-work.verify')
                ? DailyWork::query()
                    ->where('status', DailyWork::STATUS_SUBMITTED)
                    ->whereIn('employee_id', app(DailyWorkService::class)->managedEmployeeQuery($user)->select('id'))
                    ->count()
                : 0;

            return [
                'openWorkOrders' => $openWorkOrders,
                'pendingApprovals' => $pendingApprovals,
                'canApproveRequests' => $canApproveRequests,
                'pendingExtends' => $pendingExtends,
                'pendingHoldApprovals' => $pendingHoldApprovals,
                'canDecideHolds' => $canDecideHolds,
                'pendingDailyVerifications' => $pendingDailyVerifications,
                'myAssignments' => $myAssignmentsCount,
                'poolAvailable' => $poolAvailableCount,
                'pendingUnitActions' => $pendingUnitActions,
                'hasUnitInbox' => $hasUnitInbox,
            ];
        } catch (\Throwable $e) {
            Log::warning('HandleInertiaRequests::resolveNavCounts: '.$e->getMessage());

            return [
                'openWorkOrders' => 0,
                'pendingApprovals' => 0,
                'canApproveRequests' => false,
                'pendingExtends' => 0,
                'pendingHoldApprovals' => 0,
                'canDecideHolds' => false,
                'pendingDailyVerifications' => 0,
                'myAssignments' => 0,
                'poolAvailable' => 0,
                'pendingUnitActions' => 0,
                'hasUnitInbox' => false,
            ];
        }
    }

    /**
     * Get tenants accessible to the user via the authoritative TenantAccess service.
     */
    private function getUserTenants($user)
    {
        return app(\App\Services\TenantAccess::class)->operableTenants($user);
    }

    private function mapTenant(Tenant $tenant): array
    {
        return [
            'id' => $tenant->id,
            'name' => $tenant->name,
            'code' => $tenant->code,
            'is_active' => (bool) $tenant->is_active,
        ];
    }

    private function resolveUserPhotoUrl($user): ?string
    {
        try {
            if ($user->employee_id) {
                $photo = Employee::withoutGlobalScope('tenant')
                    ->whereKey($user->employee_id)
                    ->value('photo_url');
                if (filled($photo)) {
                    return (string) $photo;
                }
            }

            if (filled($user->optigate_user_id)) {
                $photo = Employee::withoutGlobalScope('tenant')
                    ->where('optigate_user_id', $user->optigate_user_id)
                    ->whereNotNull('photo_url')
                    ->value('photo_url');
                if (filled($photo)) {
                    return (string) $photo;
                }
            }

            if (filled($user->email)) {
                $photo = Employee::withoutGlobalScope('tenant')
                    ->whereRaw('LOWER(email) = LOWER(?)', [$user->email])
                    ->whereNotNull('photo_url')
                    ->value('photo_url');
                if (filled($photo)) {
                    return (string) $photo;
                }
            }
        } catch (\Throwable) {
            return null;
        }

        return null;
    }
}
