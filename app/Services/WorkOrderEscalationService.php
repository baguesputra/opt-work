<?php

namespace App\Services;

use App\Models\Department;
use App\Models\Employee;
use App\Models\Tenant;
use App\Models\User;
use App\Models\WoEscalationLog;
use App\Models\WoEscalationRule;
use App\Models\WorkOrder;
use App\Models\WorkOrderEvent;
use App\Notifications\WorkOrderDeadlineEscalated;
use App\WorkOrderStatus;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Log;

class WorkOrderEscalationService
{
    public const ESCALATION_H3_DAYS = 3;

    public const ESCALATION_H5_DAYS = 5;

    public const ESCALATION_H6_DAYS = 6;

    /**
     * Status aktif yang dihitung untuk eskalasi keterlambatan.
     * WorkOrderStatus::OnHold sengaja dikecualikan agar SLA dibekukan saat tertahan kendala.
     *
     * @var list<string>
     */
    public const ACTIVE_STATUSES = [
        WorkOrderStatus::Assigned->value,
        WorkOrderStatus::InProgress->value,
        WorkOrderStatus::PendingVerify->value,
        WorkOrderStatus::Revision->value,
    ];

    /**
     * Jalankan pemeriksaan eskalasi untuk seluruh cabang.
     *
     * @return array{overdue_count: int, sent_count: int}
     */
    public function processAll(): array
    {
        $overdueWOs = $this->overdueWorkOrdersQuery()->get();
        $sentCount = 0;

        foreach ($overdueWOs as $workOrder) {
            $sentCount += $this->processWorkOrder($workOrder);
        }

        return [
            'overdue_count' => $overdueWOs->count(),
            'sent_count' => $sentCount,
        ];
    }

    /**
     * Simulasi dry-run untuk 1 cabang tanpa mengirim notifikasi atau menulis log.
     *
     * @return list<array<string, mixed>>
     */
    public function simulateForTenant(Tenant $tenant): array
    {
        $tenantId = $tenant->getKey();
        $today = Carbon::today()->startOfDay();

        $overdueWOs = $this->overdueWorkOrdersQuery()
            ->where(function ($q) use ($tenantId): void {
                $q->where('target_tenant_id', $tenantId)
                    ->orWhere(function ($inner) use ($tenantId): void {
                        $inner->whereNull('target_tenant_id')
                            ->where('tenant_id', $tenantId);
                    });
            })
            ->orderBy('deadline_date')
            ->get();

        $dynamicRules = WoEscalationRule::withoutGlobalScope('tenant')
            ->where('tenant_id', $tenantId)
            ->ordered()
            ->with(['employees.user', 'employees.department', 'employees.position'])
            ->get();

        $hasAnyRules = $dynamicRules->isNotEmpty();
        $activeRules = $dynamicRules->where('is_active', true)->values();

        $results = [];

        foreach ($overdueWOs as $workOrder) {
            $department = $this->resolveDepartment($workOrder);
            if (! $department && $workOrder->target_division_id === null) {
                continue;
            }

            $daysLate = (int) $workOrder->deadline_date->startOfDay()->diffInDays($today);
            $dueTiers = [];

            if ($daysLate >= self::ESCALATION_H3_DAYS && $workOrder->escalation_h3_sent_at === null) {
                $recipients = $this->resolveStructuralRecipients($workOrder, $department, 'h3');
                $dueTiers[] = [
                    'level' => 'H+3',
                    'label' => 'Team Leader (Otomatis)',
                    'source' => 'structural',
                    'used_fallback' => false,
                    'recipients' => $this->formatUsersPreview($recipients),
                    'skipped_inactive' => [],
                ];
            }

            if ($daysLate >= self::ESCALATION_H5_DAYS && $workOrder->escalation_h5_sent_at === null) {
                $recipients = $this->resolveStructuralRecipients($workOrder, $department, 'h5');
                $dueTiers[] = [
                    'level' => 'H+5',
                    'label' => 'HOD (Otomatis)',
                    'source' => 'structural',
                    'used_fallback' => false,
                    'recipients' => $this->formatUsersPreview($recipients),
                    'skipped_inactive' => [],
                ];
            }

            if ($hasAnyRules) {
                $extendCycle = (int) $workOrder->extend_count;

                foreach ($activeRules as $rule) {
                    if ($daysLate < $rule->days_overdue) {
                        continue;
                    }

                    $alreadySent = WoEscalationLog::withoutGlobalScope('tenant')
                        ->where('work_order_id', $workOrder->getKey())
                        ->where('wo_escalation_rule_id', $rule->getKey())
                        ->where('extend_cycle', $extendCycle)
                        ->exists();

                    if ($alreadySent) {
                        continue;
                    }

                    $resolved = $this->resolveDynamicRuleRecipients($workOrder, $department, $rule);

                    $dueTiers[] = [
                        'level' => 'H+'.$rule->days_overdue,
                        'label' => $rule->label,
                        'source' => 'dynamic',
                        'used_fallback' => $resolved['used_fallback'],
                        'recipients' => $this->formatUsersPreview($resolved['recipients']),
                        'skipped_inactive' => $resolved['skipped_inactive'],
                    ];
                }
            } elseif ($daysLate >= self::ESCALATION_H6_DAYS && $workOrder->escalation_h6_sent_at === null) {
                $recipients = $this->resolveStructuralRecipients($workOrder, $department, 'h6');
                $dueTiers[] = [
                    'level' => 'H+6',
                    'label' => 'DGM/GM (Fallback Legacy)',
                    'source' => 'legacy',
                    'used_fallback' => true,
                    'recipients' => $this->formatUsersPreview($recipients),
                    'skipped_inactive' => [],
                ];
            }

            if ($dueTiers === []) {
                continue;
            }

            $results[] = [
                'work_order_id' => $workOrder->getKey(),
                'nomor_wo' => $workOrder->nomor_wo,
                'title' => $workOrder->title,
                'target_unit_label' => $workOrder->targetUnitLabel(),
                'deadline_date' => $workOrder->deadline_date?->toDateString(),
                'days_late' => $daysLate,
                'due_tiers' => $dueTiers,
            ];
        }

        return $results;
    }

    private function processWorkOrder(WorkOrder $workOrder): int
    {
        $department = $this->resolveDepartment($workOrder);

        if (! $department && $workOrder->target_division_id === null) {
            Log::error('Escalation: unit tujuan tidak ditemukan', ['work_order_id' => $workOrder->id]);

            return 0;
        }

        $daysLate = (int) $workOrder->deadline_date->startOfDay()->diffInDays(
            Carbon::today()->startOfDay(),
        );

        $sent = 0;

        // Structural tier H+3: Team Leader → fallback HOD
        if ($daysLate >= self::ESCALATION_H3_DAYS && $workOrder->escalation_h3_sent_at === null) {
            if ($this->sendStructuralEscalation($workOrder, $department, 'h3', $daysLate)) {
                $sent++;
            }
        }

        // Structural tier H+5: HOD
        if ($daysLate >= self::ESCALATION_H5_DAYS && $workOrder->escalation_h5_sent_at === null) {
            if ($this->sendStructuralEscalation($workOrder, $department, 'h5', $daysLate)) {
                $sent++;
            }
        }

        $executingTenantId = $workOrder->target_tenant_id ?: $workOrder->tenant_id;

        $hasDynamicRules = WoEscalationRule::withoutGlobalScope('tenant')
            ->where('tenant_id', $executingTenantId)
            ->exists();

        if ($hasDynamicRules) {
            $activeRules = WoEscalationRule::withoutGlobalScope('tenant')
                ->where('tenant_id', $executingTenantId)
                ->where('is_active', true)
                ->ordered()
                ->with(['employees.user'])
                ->get();

            $extendCycle = (int) $workOrder->extend_count;

            foreach ($activeRules as $rule) {
                if ($daysLate < $rule->days_overdue) {
                    continue;
                }

                $alreadySent = WoEscalationLog::withoutGlobalScope('tenant')
                    ->where('work_order_id', $workOrder->getKey())
                    ->where('wo_escalation_rule_id', $rule->getKey())
                    ->where('extend_cycle', $extendCycle)
                    ->exists();

                if ($alreadySent) {
                    continue;
                }

                if ($this->sendDynamicEscalation($workOrder, $department, $rule, $daysLate, $extendCycle)) {
                    $sent++;
                }
            }
        } elseif ($daysLate >= self::ESCALATION_H6_DAYS && $workOrder->escalation_h6_sent_at === null) {
            // Backward-compatible legacy H+6 fallback when a tenant has zero dynamic rules.
            if ($this->sendStructuralEscalation($workOrder, $department, 'h6', $daysLate)) {
                $sent++;
            }
        }

        return $sent;
    }

    private function sendStructuralEscalation(
        WorkOrder $workOrder,
        ?Department $department,
        string $level,
        int $daysLate,
    ): bool {
        $recipients = $this->resolveStructuralRecipients($workOrder, $department, $level);

        if ($recipients->isEmpty()) {
            Log::critical('Escalation: tidak ada penerima yang bisa diberitahu', [
                'work_order_id' => $workOrder->id,
                'level' => $level,
                'department_id' => $department?->id,
                'division_id' => $workOrder->target_division_id,
            ]);

            return false;
        }

        foreach ($recipients as $recipient) {
            $recipient->notify(new WorkOrderDeadlineEscalated($workOrder, $level));
        }

        match ($level) {
            'h3' => $workOrder->update(['escalation_h3_sent_at' => now()]),
            'h5' => $workOrder->update(['escalation_h5_sent_at' => now()]),
            'h6' => $workOrder->update(['escalation_h6_sent_at' => now()]),
        };

        $workOrder->update(['is_escalated' => true]);

        Log::info('Escalation sent', [
            'work_order_id' => $workOrder->id,
            'level' => $level,
            'days_late' => $daysLate,
            'recipients' => $recipients->pluck('id')->toArray(),
        ]);

        return true;
    }

    private function sendDynamicEscalation(
        WorkOrder $workOrder,
        ?Department $department,
        WoEscalationRule $rule,
        int $daysLate,
        int $extendCycle,
    ): bool {
        $resolved = $this->resolveDynamicRuleRecipients($workOrder, $department, $rule);
        $recipients = $resolved['recipients'];
        $usedFallback = $resolved['used_fallback'];

        if ($recipients->isEmpty()) {
            Log::critical('Escalation dynamic: tidak ada penerima yang bisa diberitahu', [
                'work_order_id' => $workOrder->id,
                'rule_id' => $rule->getKey(),
                'days_overdue' => $rule->days_overdue,
            ]);

            return false;
        }

        $levelKey = 'h'.$rule->days_overdue;

        foreach ($recipients as $recipient) {
            $recipient->notify(new WorkOrderDeadlineEscalated(
                $workOrder,
                $levelKey,
                $rule->label,
                $daysLate,
            ));
        }

        $snapshot = $recipients->map(fn (User $u): array => [
            'user_id' => $u->getKey(),
            'name' => $u->name,
            'email' => $u->email,
        ])->values()->all();

        $executingTenantId = $workOrder->target_tenant_id ?: $workOrder->tenant_id;

        $log = new WoEscalationLog([
            'work_order_id' => $workOrder->getKey(),
            'wo_escalation_rule_id' => $rule->getKey(),
            'days_overdue_snapshot' => $rule->days_overdue,
            'rule_label_snapshot' => $rule->label,
            'extend_cycle' => $extendCycle,
            'recipients_snapshot' => $snapshot,
            'used_fallback' => $usedFallback,
            'sent_at' => now(),
        ]);
        $log->forceFill(['tenant_id' => $executingTenantId]);
        $log->save();

        $workOrder->update(['is_escalated' => true]);

        WorkOrderEvent::record(
            $workOrder,
            null,
            'escalated',
            $workOrder->status->value,
            $workOrder->status->value,
            [
                'level' => 'H+'.$rule->days_overdue,
                'label' => $rule->label,
                'days_late' => $daysLate,
                'recipients_count' => $recipients->count(),
                'used_fallback' => $usedFallback,
            ],
        );

        Log::info('Dynamic escalation sent', [
            'work_order_id' => $workOrder->id,
            'rule_id' => $rule->getKey(),
            'days_overdue' => $rule->days_overdue,
            'used_fallback' => $usedFallback,
            'recipients' => $recipients->pluck('id')->toArray(),
        ]);

        return true;
    }

    /**
     * @return array{recipients: Collection<int, User>, used_fallback: bool, skipped_inactive: list<string>}
     */
    private function resolveDynamicRuleRecipients(
        WorkOrder $workOrder,
        ?Department $department,
        WoEscalationRule $rule,
    ): array {
        $recipients = collect();
        $skippedInactive = [];

        foreach ($rule->employees as $employee) {
            if (! $employee instanceof Employee) {
                continue;
            }

            if (! $employee->is_active || $employee->banned_at !== null) {
                $skippedInactive[] = $employee->nama_employee.' ('.(! $employee->is_active ? 'Nonaktif/Resign' : 'Diblokir').')';

                continue;
            }

            $user = $employee->user ?? User::withoutGlobalScope('tenant')
                ->where('employee_id', $employee->getKey())
                ->first();

            if (! $user) {
                $skippedInactive[] = $employee->nama_employee.' (Tanpa akun login)';

                continue;
            }

            $recipients->push($user);
        }

        if ($rule->include_target_hod) {
            $hodRecipients = $department === null
                ? app(HodNotificationResolver::class)->resolveForWorkOrder($workOrder)
                : $this->getHodFallbackRecipients($department);

            $recipients = $recipients->merge($hodRecipients);
        }

        $recipients = $recipients->unique('id')->values();
        $usedFallback = false;

        if ($recipients->isEmpty()) {
            $recipients = $this->getManagementOrFallbackRecipients($workOrder, $department)->unique('id')->values();
            $usedFallback = true;

            Log::warning('Dynamic escalation rule has no active recipients; falling back to GM/DGM/HOD chain', [
                'work_order_id' => $workOrder->getKey(),
                'rule_id' => $rule->getKey(),
                'days_overdue' => $rule->days_overdue,
                'skipped_inactive' => $skippedInactive,
            ]);
        }

        return [
            'recipients' => $recipients,
            'used_fallback' => $usedFallback,
            'skipped_inactive' => $skippedInactive,
        ];
    }

    /**
     * @return Collection<int, User>
     */
    private function resolveStructuralRecipients(
        WorkOrder $workOrder,
        ?Department $department,
        string $level,
    ): Collection {
        if ($department === null) {
            if ($level === 'h6') {
                return $this->getManagementOrFallbackRecipients($workOrder, null);
            }

            return app(HodNotificationResolver::class)->resolveForWorkOrder($workOrder);
        }

        if ($level === 'h3') {
            return $this->getTeamLeaderOrFallback($department);
        }

        if ($level === 'h6') {
            return $this->getManagementOrFallbackRecipients($workOrder, $department);
        }

        return $this->getHodFallbackRecipients($department);
    }

    /**
     * @return Collection<int, User>
     */
    private function getManagementOrFallbackRecipients(WorkOrder $workOrder, ?Department $department): Collection
    {
        $executingTenantId = $workOrder->target_tenant_id ?: $workOrder->tenant_id;

        $management = User::withoutGlobalScope('tenant')
            ->where('tenant_id', $executingTenantId)
            ->whereHas('roles', fn ($q) => $q->whereIn('name', ['general_manager', 'deputy_general_manager']))
            ->get();

        if (! $management->isEmpty()) {
            return $management;
        }

        if ($department === null) {
            return app(HodNotificationResolver::class)->resolveForWorkOrder($workOrder);
        }

        return $this->getHodFallbackRecipients($department);
    }

    /**
     * @return Collection<int, User>
     */
    private function getTeamLeaderOrFallback(Department $department): Collection
    {
        $teamLeaders = User::withoutGlobalScope('tenant')
            ->whereHas('employee', function ($q) use ($department): void {
                $q->withoutGlobalScope('tenant')->where('department_id', $department->getKey());
            })
            ->whereHas('roles', fn ($q) => $q->where('name', 'team_leader'))
            ->get();

        if (! $teamLeaders->isEmpty()) {
            return $teamLeaders;
        }

        return $this->getHodFallbackRecipients($department);
    }

    /**
     * @return Collection<int, User>
     */
    private function getHodFallbackRecipients(Department $department): Collection
    {
        $recipients = collect();

        if ($department->hod_user_id) {
            $user = User::withoutGlobalScope('tenant')->find($department->hod_user_id);
            if ($user) {
                $recipients->push($user);
            }
        }

        if ($recipients->isEmpty() && $department->manager_user_id) {
            $user = User::withoutGlobalScope('tenant')->find($department->manager_user_id);
            if ($user) {
                $recipients->push($user);
            }
        }

        if ($recipients->isEmpty()) {
            $recipients = User::withoutGlobalScope('tenant')
                ->whereHas('employee', function ($q) use ($department): void {
                    $q->withoutGlobalScope('tenant')->where('department_id', $department->getKey());
                })
                ->whereHas('roles', fn ($q) => $q->where('name', 'hod'))
                ->get();
        }

        if ($recipients->isEmpty()) {
            $recipients = User::withoutGlobalScope('tenant')
                ->where('is_super_admin', true)
                ->where('tenant_id', $department->tenant_id)
                ->get();

            Log::critical('Escalation HOD fallback: tidak ada penerima yang cocok, mengirim ke super admin', [
                'department_id' => $department->id,
                'tenant_id' => $department->tenant_id,
            ]);
        }

        return $recipients->unique('id')->values();
    }

    private function resolveDepartment(WorkOrder $workOrder): ?Department
    {
        return $workOrder->targetDepartment
            ?? ($workOrder->target_department_id
                ? Department::withoutGlobalScope('tenant')->find($workOrder->target_department_id)
                : null);
    }

    private function overdueWorkOrdersQuery()
    {
        return WorkOrder::withoutGlobalScope('tenant')
            ->with(['targetDepartment', 'targetDivision', 'targetTenant'])
            ->where('deadline_date', '<', now())
            ->whereIn('status', self::ACTIVE_STATUSES)
            ->whereNotNull('assigned_at')
            ->whereNotNull('deadline_date');
    }

    /**
     * @param  Collection<int, User>  $users
     * @return list<array{id: int, name: string, email: string}>
     */
    private function formatUsersPreview(Collection $users): array
    {
        return $users->map(fn (User $u): array => [
            'id' => $u->getKey(),
            'name' => $u->name,
            'email' => $u->email,
        ])->values()->all();
    }
}
