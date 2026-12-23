<?php

namespace App\Http\Controllers\Settings;

use App\Http\Controllers\Controller;
use App\Models\AuditEvent;
use App\Models\Employee;
use App\Models\Tenant;
use App\Models\WoEscalationLog;
use App\Models\WoEscalationRule;
use App\Services\TenantAccess;
use App\Services\WorkOrderEscalationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Pengaturan Sistem — Eskalasi Keterlambatan SLA per Unit Bisnis/Cabang.
 *
 * Jenjang struktural H+3 (Team Leader) & H+5 (HOD) tetap berjalan otomatis;
 * halaman ini mengatur jenjang lanjutan dinamis (default H+7, H+10, H+12)
 * dengan penerima dari data karyawan aktif lintas cabang (termasuk HQ/Direksi).
 */
class EscalationController extends Controller
{
    public function __construct(
        protected TenantAccess $tenantAccess,
        protected WorkOrderEscalationService $escalationService,
    ) {}

    public function index(Request $request): Response
    {
        Gate::authorize('escalation.read');

        $user = $request->user();
        $operableTenants = $this->tenantAccess->operableTenants($user);
        $selectedTenant = $this->resolveSelectedTenant($request, $operableTenants);

        WoEscalationRule::ensureDefaultsForTenant($selectedTenant);

        $rules = WoEscalationRule::withoutGlobalScope('tenant')
            ->where('tenant_id', $selectedTenant->getKey())
            ->ordered()
            ->with([
                'employees' => fn ($q) => $q->withoutGlobalScope('tenant')
                    ->with(['tenant:id,code,name', 'department:id,nama_department', 'position:id,nama_position', 'user:id,employee_id,email'])
                    ->orderBy('nama_employee'),
            ])
            ->get()
            ->map(function (WoEscalationRule $rule): array {
                $employees = $rule->employees->map(function (Employee $emp): array {
                    $health = match (true) {
                        ! $emp->is_active => 'resigned',
                        $emp->banned_at !== null => 'banned',
                        $emp->user === null => 'no_account',
                        blank($emp->number) => 'no_wa',
                        default => 'ok',
                    };

                    return [
                        'id' => $emp->getKey(),
                        'nama_employee' => $emp->nama_employee,
                        'nik_employee' => $emp->nik_employee,
                        'photo_url' => $emp->photo_url,
                        'tenant_id' => $emp->tenant_id,
                        'tenant_code' => $emp->tenant?->code,
                        'tenant_name' => $emp->tenant?->name,
                        'department_name' => $emp->department?->nama_department,
                        'position_name' => $emp->position?->nama_position,
                        'has_user' => $emp->user !== null,
                        'has_phone' => filled($emp->number),
                        'is_active' => (bool) $emp->is_active,
                        'health_status' => $health,
                    ];
                })->values()->all();

                return [
                    'id' => $rule->getKey(),
                    'tenant_id' => $rule->tenant_id,
                    'days_overdue' => $rule->days_overdue,
                    'label' => $rule->label,
                    'include_target_hod' => (bool) $rule->include_target_hod,
                    'is_active' => (bool) $rule->is_active,
                    'sort_order' => $rule->sort_order,
                    'employees' => $employees,
                ];
            })
            ->values();

        $selectedTenantId = $selectedTenant->getKey();

        $employeeOptions = Employee::withoutGlobalScope('tenant')
            ->where('is_active', true)
            ->whereNull('banned_at')
            ->whereHas('tenant', fn ($q) => $q->where('is_active', true))
            ->with(['tenant:id,code,name', 'department:id,nama_department', 'position:id,nama_position', 'user:id,employee_id,email'])
            ->get()
            ->sortBy(function (Employee $emp) use ($selectedTenantId): string {
                $branchRank = match (true) {
                    $emp->tenant_id === $selectedTenantId => '0',
                    strtolower((string) ($emp->tenant?->code ?? '')) === 'hq' => '1',
                    default => '2',
                };

                return $branchRank.'|'.strtolower((string) ($emp->tenant?->code ?? '')).'|'.strtolower($emp->nama_employee);
            })
            ->map(fn (Employee $emp): array => [
                'id' => $emp->getKey(),
                'nama_employee' => $emp->nama_employee,
                'nik_employee' => $emp->nik_employee,
                'photo_url' => $emp->photo_url,
                'tenant_id' => $emp->tenant_id,
                'tenant_code' => $emp->tenant?->code,
                'tenant_name' => $emp->tenant?->name,
                'department_name' => $emp->department?->nama_department,
                'position_name' => $emp->position?->nama_position,
                'has_user' => $emp->user !== null,
                'has_phone' => filled($emp->number),
            ])
            ->values();

        $branches = Tenant::query()
            ->where('is_active', true)
            ->orderByRaw("CASE WHEN LOWER(code) = 'hq' THEN 0 ELSE 1 END")
            ->orderBy('name')
            ->get(['id', 'code', 'name', 'is_active'])
            ->map(fn (Tenant $t): array => [
                'id' => $t->getKey(),
                'code' => $t->code,
                'name' => $t->name,
                'is_active' => (bool) $t->is_active,
            ])
            ->values();

        $recentLogs = WoEscalationLog::withoutGlobalScope('tenant')
            ->where('tenant_id', $selectedTenant->getKey())
            ->with(['workOrder:id,nomor_wo,title'])
            ->latest('sent_at')
            ->limit(15)
            ->get()
            ->map(fn (WoEscalationLog $log): array => [
                'id' => $log->getKey(),
                'work_order_id' => $log->work_order_id,
                'nomor_wo' => $log->workOrder?->nomor_wo ?? '—',
                'title' => $log->workOrder?->title ?? 'Work Order telah dihapus',
                'days_overdue_snapshot' => $log->days_overdue_snapshot,
                'rule_label_snapshot' => $log->rule_label_snapshot,
                'recipients_snapshot' => $log->recipients_snapshot ?? [],
                'used_fallback' => (bool) $log->used_fallback,
                'sent_at' => $log->sent_at?->toIso8601String(),
            ])
            ->values();

        return Inertia::render('settings/escalation/index', [
            'selectedTenant' => [
                'id' => $selectedTenant->getKey(),
                'code' => $selectedTenant->code,
                'name' => $selectedTenant->name,
            ],
            'operableTenants' => $operableTenants->map(fn (Tenant $t): array => [
                'id' => $t->getKey(),
                'code' => $t->code,
                'name' => $t->name,
                'is_active' => (bool) $t->is_active,
            ])->values(),
            'branches' => $branches,
            'rules' => $rules,
            'employeeOptions' => $employeeOptions,
            'recentLogs' => $recentLogs,
        ]);
    }

    public function store(Request $request): RedirectResponse
    {
        Gate::authorize('escalation.update');

        $user = $request->user();
        $operableTenants = $this->tenantAccess->operableTenants($user);
        $tenant = $this->resolveSelectedTenant($request, $operableTenants);

        $validated = $request->validate([
            'days_overdue' => [
                'required',
                'integer',
                'min:1',
                'max:365',
                Rule::unique('wo_escalation_rules', 'days_overdue')->where(
                    fn ($q) => $q->where('tenant_id', $tenant->getKey()),
                ),
            ],
            'label' => ['required', 'string', 'max:120'],
            'include_target_hod' => ['nullable', 'boolean'],
            'is_active' => ['nullable', 'boolean'],
            'employee_ids' => ['nullable', 'array'],
            'employee_ids.*' => ['string', Rule::exists('employees', 'id')],
        ], [
            'days_overdue.unique' => 'Jenjang hari keterlambatan tersebut sudah ada untuk cabang ini.',
        ]);

        $rule = DB::transaction(function () use ($request, $tenant, $validated): WoEscalationRule {
            $maxSort = (int) WoEscalationRule::withoutGlobalScope('tenant')
                ->where('tenant_id', $tenant->getKey())
                ->max('sort_order');

            $rule = WoEscalationRule::withoutGlobalScope('tenant')->create([
                'tenant_id' => $tenant->getKey(),
                'days_overdue' => (int) $validated['days_overdue'],
                'label' => trim($validated['label']),
                'include_target_hod' => (bool) ($validated['include_target_hod'] ?? false),
                'is_active' => (bool) ($validated['is_active'] ?? true),
                'sort_order' => $maxSort + 10,
            ]);

            $employeeIds = $validated['employee_ids'] ?? [];
            $rule->employees()->sync($employeeIds);

            AuditEvent::record(
                $rule,
                $request->user(),
                'escalation.rule.create',
                null,
                [
                    'days_overdue' => $rule->days_overdue,
                    'label' => $rule->label,
                    'include_target_hod' => (bool) $rule->include_target_hod,
                    'is_active' => (bool) $rule->is_active,
                    'employee_ids' => array_values($employeeIds),
                ],
            );

            return $rule;
        });

        return back()->with('success', "Jenjang eskalasi H+{$rule->days_overdue} (\"{$rule->label}\") berhasil ditambahkan.");
    }

    public function update(Request $request, string $rule): RedirectResponse
    {
        Gate::authorize('escalation.update');

        $model = WoEscalationRule::withoutGlobalScope('tenant')->findOrFail($rule);
        $this->authorizeTenantAccess($request, $model->tenant_id);

        $validated = $request->validate([
            'days_overdue' => [
                'required',
                'integer',
                'min:1',
                'max:365',
                Rule::unique('wo_escalation_rules', 'days_overdue')
                    ->where(fn ($q) => $q->where('tenant_id', $model->tenant_id))
                    ->ignore($model->getKey()),
            ],
            'label' => ['required', 'string', 'max:120'],
            'include_target_hod' => ['nullable', 'boolean'],
            'is_active' => ['nullable', 'boolean'],
            'employee_ids' => ['nullable', 'array'],
            'employee_ids.*' => ['string', Rule::exists('employees', 'id')],
        ], [
            'days_overdue.unique' => 'Jenjang hari keterlambatan tersebut sudah ada untuk cabang ini.',
        ]);

        DB::transaction(function () use ($request, $model, $validated): void {
            $beforeEmployeeIds = $model->employees()->withoutGlobalScope('tenant')->pluck('employees.id')->sort()->values()->all();
            $before = [
                'days_overdue' => $model->days_overdue,
                'label' => $model->label,
                'include_target_hod' => (bool) $model->include_target_hod,
                'is_active' => (bool) $model->is_active,
                'employee_ids' => $beforeEmployeeIds,
            ];

            $model->update([
                'days_overdue' => (int) $validated['days_overdue'],
                'label' => trim($validated['label']),
                'include_target_hod' => array_key_exists('include_target_hod', $validated)
                    ? (bool) $validated['include_target_hod']
                    : $model->include_target_hod,
                'is_active' => array_key_exists('is_active', $validated)
                    ? (bool) $validated['is_active']
                    : $model->is_active,
            ]);

            if (array_key_exists('employee_ids', $validated)) {
                $model->employees()->sync($validated['employee_ids'] ?? []);
                $afterEmployeeIds = collect($validated['employee_ids'] ?? [])->sort()->values()->all();
            } else {
                $afterEmployeeIds = $beforeEmployeeIds;
            }

            AuditEvent::record(
                $model,
                $request->user(),
                'escalation.rule.update',
                $before,
                [
                    'days_overdue' => $model->days_overdue,
                    'label' => $model->label,
                    'include_target_hod' => (bool) $model->include_target_hod,
                    'is_active' => (bool) $model->is_active,
                    'employee_ids' => $afterEmployeeIds,
                ],
            );
        });

        return back()->with('success', "Jenjang eskalasi H+{$model->days_overdue} (\"{$model->label}\") diperbarui.");
    }

    public function destroy(Request $request, string $rule): RedirectResponse
    {
        Gate::authorize('escalation.update');

        $model = WoEscalationRule::withoutGlobalScope('tenant')->findOrFail($rule);
        $this->authorizeTenantAccess($request, $model->tenant_id);

        $label = "H+{$model->days_overdue} ({$model->label})";
        DB::transaction(function () use ($request, $model): void {
            AuditEvent::record(
                $model,
                $request->user(),
                'escalation.rule.delete',
                [
                    'days_overdue' => $model->days_overdue,
                    'label' => $model->label,
                    'is_active' => (bool) $model->is_active,
                ],
                null,
            );
            $model->delete();
        });

        return back()->with('success', "Jenjang eskalasi {$label} dihapus.");
    }

    public function copyToTenants(Request $request): RedirectResponse
    {
        Gate::authorize('escalation.update');

        $user = $request->user();
        $operableTenants = $this->tenantAccess->operableTenants($user);
        $operableIds = $operableTenants->pluck('id')->all();

        $validated = $request->validate([
            'source_tenant_id' => ['required', 'string', Rule::exists('tenants', 'id')],
            'target_tenant_ids' => ['required', 'array', 'min:1'],
            'target_tenant_ids.*' => ['string', Rule::exists('tenants', 'id')],
        ]);

        if (! $user->isSuperAdmin()) {
            abort_unless(in_array($validated['source_tenant_id'], $operableIds, true), 403);
            foreach ($validated['target_tenant_ids'] as $targetId) {
                abort_unless(in_array($targetId, $operableIds, true), 403);
            }
        }

        $targetIds = collect($validated['target_tenant_ids'])
            ->reject(fn (string $id) => $id === $validated['source_tenant_id'])
            ->unique()
            ->values();

        if ($targetIds->isEmpty()) {
            return back()->with('error', 'Pilih minimal 1 cabang tujuan yang berbeda dari cabang sumber.');
        }

        $sourceRules = WoEscalationRule::withoutGlobalScope('tenant')
            ->where('tenant_id', $validated['source_tenant_id'])
            ->ordered()
            ->with(['employees' => fn ($q) => $q->withoutGlobalScope('tenant')->select('employees.id')])
            ->get();

        DB::transaction(function () use ($user, $validated, $sourceRules, $targetIds): void {
            foreach ($targetIds as $targetTenantId) {
                WoEscalationRule::withoutGlobalScope('tenant')
                    ->where('tenant_id', $targetTenantId)
                    ->delete();

                foreach ($sourceRules as $sourceRule) {
                    $cloned = WoEscalationRule::withoutGlobalScope('tenant')->create([
                        'tenant_id' => $targetTenantId,
                        'days_overdue' => $sourceRule->days_overdue,
                        'label' => $sourceRule->label,
                        'include_target_hod' => $sourceRule->include_target_hod,
                        'is_active' => $sourceRule->is_active,
                        'sort_order' => $sourceRule->sort_order,
                    ]);

                    $cloned->employees()->sync($sourceRule->employees->pluck('id')->all());
                }
            }

            AuditEvent::recordSystem(
                subjectType: 'escalation_rule',
                subjectId: $validated['source_tenant_id'],
                actor: $user,
                action: 'escalation.rule.copy',
                context: [
                    'source_tenant_id' => $validated['source_tenant_id'],
                    'target_tenant_ids' => $targetIds->all(),
                    'rules_count' => $sourceRules->count(),
                ],
                tenantId: $validated['source_tenant_id'],
            );
        });

        return back()->with('success', "Aturan eskalasi berhasil disalin ke {$targetIds->count()} cabang tujuan.");
    }

    public function simulate(Request $request): JsonResponse
    {
        Gate::authorize('escalation.read');

        $user = $request->user();
        $operableTenants = $this->tenantAccess->operableTenants($user);
        $selectedTenant = $this->resolveSelectedTenant($request, $operableTenants);

        $preview = $this->escalationService->simulateForTenant($selectedTenant);

        return response()->json([
            'tenant' => [
                'id' => $selectedTenant->getKey(),
                'code' => $selectedTenant->code,
                'name' => $selectedTenant->name,
            ],
            'items' => $preview,
        ]);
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
                abort(403, 'Anda tidak memiliki akses ke pengaturan cabang ini.');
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
        abort_unless(in_array($tenantId, $operableIds, true), 403, 'Anda tidak memiliki akses ke pengaturan cabang ini.');
    }
}
