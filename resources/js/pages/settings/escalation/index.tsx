import { Head, router, useForm, usePage } from '@inertiajs/react';
import type { InertiaConfig } from '@inertiajs/core';
import {
    AlarmClock,
    AlertTriangle,
    ArrowRight,
    Building2,
    CheckCircle2,
    Copy,
    LoaderCircle,
    Pencil,
    Play,
    Plus,
    Search,
    ShieldAlert,
    Trash2,
    UserCheck,
    X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { EmployeeAvatar } from '@/components/employees/employee-display';
import { EmptyState } from '@/components/enterprise/empty-state';
import {
    RegisterCard,
    RegisterToolbar,
} from '@/components/enterprise/register-card';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table';
import { cn } from '@/lib/utils';

type EmployeeHealth = 'ok' | 'resigned' | 'banned' | 'no_account' | 'no_wa';

type RuleEmployee = {
    id: string;
    nama_employee: string;
    nik_employee: string | null;
    photo_url: string | null;
    tenant_id: string;
    tenant_code: string | null;
    tenant_name: string | null;
    department_name: string | null;
    position_name: string | null;
    has_user: boolean;
    has_phone: boolean;
    is_active: boolean;
    health_status: EmployeeHealth;
};

type EmployeeOption = {
    id: string;
    nama_employee: string;
    nik_employee: string | null;
    photo_url: string | null;
    tenant_id: string;
    tenant_code: string | null;
    tenant_name: string | null;
    department_name: string | null;
    position_name: string | null;
    has_user: boolean;
    has_phone: boolean;
};

type EscalationRule = {
    id: string;
    tenant_id: string;
    days_overdue: number;
    label: string;
    include_target_hod: boolean;
    is_active: boolean;
    sort_order: number;
    employees: RuleEmployee[];
};

type BranchOption = {
    id: string;
    code: string | null;
    name: string;
    is_active: boolean;
};

type EscalationLogItem = {
    id: string;
    work_order_id: string;
    nomor_wo: string;
    title: string;
    days_overdue_snapshot: number;
    rule_label_snapshot: string;
    recipients_snapshot: Array<{
        user_id?: number;
        name?: string;
        email?: string;
    }>;
    used_fallback: boolean;
    sent_at: string | null;
};

type SimulationTier = {
    level: string;
    label: string;
    source: 'structural' | 'dynamic' | 'legacy';
    used_fallback: boolean;
    recipients: Array<{ id: number; name: string; email: string }>;
    skipped_inactive: string[];
};

type SimulationItem = {
    work_order_id: string;
    nomor_wo: string;
    title: string;
    target_unit_label: string;
    deadline_date: string | null;
    days_late: number;
    due_tiers: SimulationTier[];
};

type PageProps = InertiaConfig['sharedPageProps'] & {
    selectedTenant: { id: string; code: string | null; name: string };
    operableTenants: BranchOption[];
    branches: BranchOption[];
    rules: EscalationRule[];
    employeeOptions: EmployeeOption[];
    recentLogs: EscalationLogItem[];
    flash?: { success?: string | null; error?: string | null };
};

const PRESET_DAYS = [7, 10, 12, 14];

const formatDateTimeId = (value: string | null | undefined): string =>
    value
        ? new Date(value).toLocaleString('id-ID', {
              day: 'numeric',
              month: 'short',
              year: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
          })
        : '—';

const HEALTH_BADGE: Record<
    Exclude<EmployeeHealth, 'ok'>,
    { label: string; cls: string }
> = {
    resigned: {
        label: 'Resign / Nonaktif',
        cls: 'border-danger/30 bg-danger-subtle text-danger',
    },
    banned: {
        label: 'Diblokir',
        cls: 'border-danger/30 bg-danger-subtle text-danger',
    },
    no_account: {
        label: 'Tanpa Akun',
        cls: 'border-warning/35 bg-warning-subtle text-warning-ink',
    },
    no_wa: {
        label: 'Tanpa WA',
        cls: 'border-warning/30 bg-warning-subtle text-warning-ink',
    },
};

export default function EscalationSettings({
    selectedTenant,
    operableTenants,
    branches,
    rules,
    employeeOptions,
    recentLogs,
}: PageProps) {
    const { auth, flash } = usePage<PageProps>().props;
    const canUpdate = Boolean(auth?.can?.['escalation.update']);
    const isSuperAdmin = Boolean(auth?.isSuperAdmin);

    const [ruleDialogOpen, setRuleDialogOpen] = useState(false);
    const [editingRule, setEditingRule] = useState<EscalationRule | null>(null);
    const [deleteTarget, setDeleteTarget] = useState<EscalationRule | null>(
        null,
    );
    const [copyDialogOpen, setCopyDialogOpen] = useState(false);
    const [copyTargets, setCopyTargets] = useState<string[]>([]);
    const [copyProcessing, setCopyProcessing] = useState(false);

    const [simOpen, setSimOpen] = useState(false);
    const [simLoading, setSimLoading] = useState(false);
    const [simError, setSimError] = useState<string | null>(null);
    const [simItems, setSimItems] = useState<SimulationItem[]>([]);

    const [empSearch, setEmpSearch] = useState('');
    const [empBranchFilter, setEmpBranchFilter] = useState<string>('all');

    const form = useForm<{
        tenant_id: string;
        days_overdue: number;
        label: string;
        include_target_hod: boolean;
        is_active: boolean;
        employee_ids: string[];
    }>({
        tenant_id: selectedTenant.id,
        days_overdue: 7,
        label: '',
        include_target_hod: false,
        is_active: true,
        employee_ids: [],
    });

    const employeeById = useMemo(() => {
        const map = new Map<string, EmployeeOption | RuleEmployee>();
        for (const emp of employeeOptions) map.set(emp.id, emp);
        for (const rule of rules) {
            for (const emp of rule.employees) {
                if (!map.has(emp.id)) map.set(emp.id, emp);
            }
        }
        return map;
    }, [employeeOptions, rules]);

    const filteredEmployees = useMemo(() => {
        const q = empSearch.trim().toLowerCase();

        return employeeOptions.filter((emp) => {
            if (
                empBranchFilter !== 'all' &&
                emp.tenant_id !== empBranchFilter
            ) {
                return false;
            }
            if (!q) return true;
            return (
                emp.nama_employee.toLowerCase().includes(q) ||
                (emp.nik_employee ?? '').toLowerCase().includes(q) ||
                (emp.position_name ?? '').toLowerCase().includes(q) ||
                (emp.department_name ?? '').toLowerCase().includes(q) ||
                (emp.tenant_code ?? '').toLowerCase().includes(q)
            );
        });
    }, [employeeOptions, empSearch, empBranchFilter]);

    const healthIssues = useMemo(() => {
        const issues: Array<{
            rule: EscalationRule;
            reason: string;
            severity: 'danger' | 'warning';
        }> = [];

        for (const rule of rules) {
            if (!rule.is_active) continue;

            const resignedOrBanned = rule.employees.filter(
                (e) =>
                    e.health_status === 'resigned' ||
                    e.health_status === 'banned',
            );
            const noAccount = rule.employees.filter(
                (e) => e.health_status === 'no_account',
            );
            const noWa = rule.employees.filter(
                (e) => e.health_status === 'no_wa',
            );

            if (resignedOrBanned.length > 0) {
                issues.push({
                    rule,
                    severity: 'danger',
                    reason: `${resignedOrBanned.map((e) => e.nama_employee).join(', ')} sudah resign/nonaktif`,
                });
            } else if (noAccount.length > 0) {
                issues.push({
                    rule,
                    severity: 'warning',
                    reason: `${noAccount.map((e) => e.nama_employee).join(', ')} belum memiliki akun login`,
                });
            } else if (noWa.length > 0) {
                issues.push({
                    rule,
                    severity: 'warning',
                    reason: `${noWa.map((e) => e.nama_employee).join(', ')} belum memiliki nomor WhatsApp`,
                });
            }

            if (rule.employees.length === 0 && !rule.include_target_hod) {
                issues.push({
                    rule,
                    severity: 'warning',
                    reason: 'Belum ada karyawan penerima — akan fallback ke GM/DGM/HOD',
                });
            }
        }

        return issues;
    }, [rules]);

    const openCreate = () => {
        setEditingRule(null);
        setEmpSearch('');
        setEmpBranchFilter('all');
        const nextDay =
            rules.length > 0
                ? Math.max(...rules.map((r) => r.days_overdue)) + 2
                : 7;
        form.setData({
            tenant_id: selectedTenant.id,
            days_overdue: nextDay,
            label: `Eskalasi Tahap ${rules.length + 1} (H+${nextDay})`,
            include_target_hod: false,
            is_active: true,
            employee_ids: [],
        });
        form.clearErrors();
        setRuleDialogOpen(true);
    };

    const openEdit = (rule: EscalationRule) => {
        setEditingRule(rule);
        setEmpSearch('');
        setEmpBranchFilter('all');
        form.setData({
            tenant_id: rule.tenant_id,
            days_overdue: rule.days_overdue,
            label: rule.label,
            include_target_hod: rule.include_target_hod,
            is_active: rule.is_active,
            employee_ids: rule.employees.map((e) => e.id),
        });
        form.clearErrors();
        setRuleDialogOpen(true);
    };

    const toggleEmployee = (id: string, checked: boolean) => {
        const next = checked
            ? Array.from(new Set([...form.data.employee_ids, id]))
            : form.data.employee_ids.filter((existing) => existing !== id);
        form.setData('employee_ids', next);
    };

    const submitRule = (event: React.FormEvent) => {
        event.preventDefault();

        if (editingRule) {
            form.patch(`/settings/escalation/rules/${editingRule.id}`, {
                preserveScroll: true,
                onSuccess: () => setRuleDialogOpen(false),
            });
        } else {
            form.post('/settings/escalation/rules', {
                preserveScroll: true,
                onSuccess: () => setRuleDialogOpen(false),
            });
        }
    };

    const confirmDelete = () => {
        if (!deleteTarget) return;
        router.delete(`/settings/escalation/rules/${deleteTarget.id}`, {
            preserveScroll: true,
            onSuccess: () => setDeleteTarget(null),
        });
    };

    const handleChangeTenant = (tenantId: string) => {
        router.get(
            '/settings/escalation',
            { tenant_id: tenantId },
            { preserveScroll: true, replace: true },
        );
    };

    const handleCopySubmit = () => {
        if (copyTargets.length === 0 || copyProcessing) return;
        setCopyProcessing(true);
        router.post(
            '/settings/escalation/copy',
            {
                source_tenant_id: selectedTenant.id,
                target_tenant_ids: copyTargets,
            },
            {
                preserveScroll: true,
                onSuccess: () => {
                    setCopyDialogOpen(false);
                    setCopyTargets([]);
                },
                onFinish: () => setCopyProcessing(false),
            },
        );
    };

    const openSimulation = async () => {
        setSimOpen(true);
        setSimLoading(true);
        setSimError(null);

        try {
            const response = await fetch(
                `/settings/escalation/simulate?tenant_id=${encodeURIComponent(selectedTenant.id)}`,
                {
                    headers: { Accept: 'application/json' },
                    credentials: 'same-origin',
                },
            );
            if (!response.ok) {
                throw new Error('Gagal memuat simulasi eskalasi.');
            }
            const data = (await response.json()) as {
                items?: SimulationItem[];
            };
            setSimItems(data.items ?? []);
        } catch (err) {
            setSimError(
                err instanceof Error ? err.message : 'Terjadi kesalahan.',
            );
        } finally {
            setSimLoading(false);
        }
    };

    const otherBranches = operableTenants.filter(
        (t) => t.id !== selectedTenant.id,
    );

    return (
        <>
            <Head title="Eskalasi Keterlambatan SLA" />

            <div className="space-y-4">
                {flash?.success && (
                    <Alert className="border-success/30 bg-success-subtle text-success">
                        <CheckCircle2 className="size-4" aria-hidden="true" />
                        <AlertDescription className="text-xs font-medium">
                            {flash.success}
                        </AlertDescription>
                    </Alert>
                )}

                {flash?.error && (
                    <Alert className="border-danger/30 bg-danger-subtle text-danger">
                        <AlertTriangle className="size-4" aria-hidden="true" />
                        <AlertDescription className="text-xs font-medium">
                            {flash.error}
                        </AlertDescription>
                    </Alert>
                )}

                {/* Health Alert Banner */}
                {healthIssues.length > 0 && (
                    <section
                        role="alert"
                        className="rounded-lg border border-warning/40 bg-warning-subtle/50 px-4 py-3 text-xs"
                    >
                        <div className="flex items-start gap-2.5">
                            <ShieldAlert
                                className="mt-0.5 size-4 shrink-0 text-warning-ink"
                                aria-hidden="true"
                            />
                            <div className="min-w-0 flex-1 space-y-1.5">
                                <p className="font-semibold text-warning-ink">
                                    Perhatian: {healthIssues.length} jenjang
                                    memerlukan peninjauan penerima
                                </p>
                                <ul className="space-y-1 text-ink">
                                    {healthIssues.map((issue, idx) => (
                                        <li
                                            key={`${issue.rule.id}-${idx}`}
                                            className="flex flex-wrap items-center justify-between gap-2"
                                        >
                                            <span>
                                                <strong className="font-mono">
                                                    H+{issue.rule.days_overdue}
                                                </strong>{' '}
                                                ({issue.rule.label}):{' '}
                                                {issue.reason}
                                            </span>
                                            {canUpdate && (
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    className="h-6 bg-card px-2 text-[11px]"
                                                    onClick={() =>
                                                        openEdit(issue.rule)
                                                    }
                                                >
                                                    Perbaiki
                                                </Button>
                                            )}
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        </div>
                    </section>
                )}

                {/* Visual Escalation Timeline Strip */}
                <section
                    aria-label="Alur eskalasi keterlambatan"
                    className="rounded-lg border border-border bg-card p-4 shadow-card"
                >
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                            <AlarmClock
                                className="size-4 text-brand"
                                aria-hidden="true"
                            />
                            <h2 className="text-sm font-semibold text-ink">
                                Alur Eskalasi Otomatis —{' '}
                                <span className="text-brand-deep dark:text-brand-strong">
                                    {selectedTenant.name}
                                </span>
                            </h2>
                        </div>
                        <span className="text-[11px] text-ink-subtle">
                            Evaluasi harian 09:00 WITA · Hari kalender lewat
                            deadline (status Tertunda/On Hold dijeda)
                        </span>
                    </div>

                    <div className="flex flex-wrap items-stretch gap-2">
                        {/* Structural H+3 */}
                        <div className="flex min-w-[155px] flex-1 flex-col justify-between rounded-md border border-border bg-surface-raised/60 px-3 py-2.5">
                            <div className="flex items-center justify-between gap-1.5">
                                <span className="font-mono text-xs font-bold text-ink">
                                    H+3
                                </span>
                                <span className="rounded bg-surface-sunken px-1.5 py-0.5 text-[10px] font-semibold text-ink-muted">
                                    Otomatis
                                </span>
                            </div>
                            <p className="mt-1.5 text-xs font-medium text-ink">
                                Team Leader
                            </p>
                            <p className="text-[10.5px] text-ink-subtle">
                                Fallback ke HOD unit tujuan
                            </p>
                        </div>

                        <ArrowRight
                            className="hidden size-4 shrink-0 self-center text-border-strong sm:block"
                            aria-hidden="true"
                        />

                        {/* Structural H+5 */}
                        <div className="flex min-w-[155px] flex-1 flex-col justify-between rounded-md border border-border bg-surface-raised/60 px-3 py-2.5">
                            <div className="flex items-center justify-between gap-1.5">
                                <span className="font-mono text-xs font-bold text-ink">
                                    H+5
                                </span>
                                <span className="rounded bg-surface-sunken px-1.5 py-0.5 text-[10px] font-semibold text-ink-muted">
                                    Otomatis
                                </span>
                            </div>
                            <p className="mt-1.5 text-xs font-medium text-ink">
                                HOD / Atasan Unit
                            </p>
                            <p className="text-[10.5px] text-ink-subtle">
                                Struktural unit tujuan
                            </p>
                        </div>

                        {rules.map((rule) => {
                            const hasDanger = rule.employees.some(
                                (e) =>
                                    e.health_status === 'resigned' ||
                                    e.health_status === 'banned',
                            );
                            const isEmpty =
                                rule.employees.length === 0 &&
                                !rule.include_target_hod;

                            return (
                                <div
                                    key={rule.id}
                                    className="flex items-center gap-2"
                                >
                                    <ArrowRight
                                        className="hidden size-4 shrink-0 text-border-strong sm:block"
                                        aria-hidden="true"
                                    />
                                    <button
                                        type="button"
                                        onClick={() =>
                                            canUpdate && openEdit(rule)
                                        }
                                        className={cn(
                                            'flex h-full min-w-[170px] flex-col justify-between rounded-md border px-3 py-2.5 text-left transition-colors',
                                            canUpdate && 'cursor-pointer',
                                            !rule.is_active
                                                ? 'border-dashed border-border bg-surface-raised/30 opacity-60'
                                                : hasDanger
                                                  ? 'border-danger/40 bg-danger-subtle/30 hover:border-danger/60'
                                                  : isEmpty
                                                    ? 'border-warning/40 bg-warning-subtle/30 hover:border-warning/60'
                                                    : 'border-brand/30 bg-brand-soft/35 hover:border-brand/60',
                                        )}
                                    >
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="font-mono text-xs font-bold text-brand-deep dark:text-brand-strong">
                                                H+{rule.days_overdue}
                                            </span>
                                            {!rule.is_active ? (
                                                <span className="rounded bg-surface-sunken px-1.5 py-0.5 text-[10px] font-semibold text-ink-subtle">
                                                    Nonaktif
                                                </span>
                                            ) : hasDanger ? (
                                                <AlertTriangle
                                                    className="size-3.5 text-danger"
                                                    aria-hidden="true"
                                                />
                                            ) : (
                                                <span className="rounded bg-card/80 px-1.5 py-0.5 text-[10px] font-semibold text-brand-deep dark:text-brand-strong">
                                                    Kustom
                                                </span>
                                            )}
                                        </div>
                                        <p className="mt-1.5 truncate text-xs font-semibold text-ink">
                                            {rule.label}
                                        </p>
                                        <p className="mt-0.5 truncate text-[10.5px] text-ink-muted">
                                            {rule.employees.length > 0
                                                ? `${rule.employees.length} karyawan${rule.include_target_hod ? ' + HOD' : ''}`
                                                : rule.include_target_hod
                                                  ? 'HOD unit tujuan'
                                                  : 'Belum dipilih'}
                                        </p>
                                    </button>
                                </div>
                            );
                        })}
                    </div>
                </section>

                {/* Register Card: Rules Table */}
                <RegisterCard>
                    <RegisterToolbar>
                        <div className="flex flex-wrap items-center gap-2.5">
                            {(isSuperAdmin || operableTenants.length > 1) && (
                                <div className="flex items-center gap-2">
                                    <Building2
                                        className="size-4 text-ink-subtle"
                                        aria-hidden="true"
                                    />
                                    <select
                                        aria-label="Pilih Unit Bisnis"
                                        value={selectedTenant.id}
                                        onChange={(e) =>
                                            handleChangeTenant(e.target.value)
                                        }
                                        className="h-8 rounded-md border border-border bg-card px-2.5 text-xs font-medium text-ink"
                                    >
                                        {operableTenants.map((t) => (
                                            <option key={t.id} value={t.id}>
                                                {t.code
                                                    ? `${t.code.toUpperCase()} — `
                                                    : ''}
                                                {t.name}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            )}
                            <span className="text-xs text-ink-muted tabular-nums">
                                {rules.length} jenjang kustom
                            </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-8 bg-card text-xs"
                                onClick={() => void openSimulation()}
                            >
                                <Play className="size-3.5" aria-hidden="true" />
                                Simulasi Hari Ini
                            </Button>

                            {canUpdate && otherBranches.length > 0 && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="h-8 bg-card text-xs"
                                    onClick={() => {
                                        setCopyTargets([]);
                                        setCopyDialogOpen(true);
                                    }}
                                >
                                    <Copy
                                        className="size-3.5"
                                        aria-hidden="true"
                                    />
                                    Salin ke Cabang Lain
                                </Button>
                            )}

                            {canUpdate && (
                                <Button
                                    type="button"
                                    size="sm"
                                    className="h-8 text-xs"
                                    onClick={openCreate}
                                >
                                    <Plus
                                        className="size-3.5"
                                        aria-hidden="true"
                                    />
                                    Tambah Jenjang
                                </Button>
                            )}
                        </div>
                    </RegisterToolbar>

                    {rules.length === 0 ? (
                        <EmptyState
                            icon={AlarmClock}
                            title="Belum ada jenjang eskalasi kustom"
                            description="Tambahkan jenjang hari melewati deadline (mis. H+7, H+10, H+12) untuk memilih karyawan penerima notifikasi."
                            action={
                                canUpdate ? (
                                    <Button size="sm" onClick={openCreate}>
                                        <Plus
                                            className="size-3.5"
                                            aria-hidden="true"
                                        />
                                        Tambah Jenjang
                                    </Button>
                                ) : undefined
                            }
                        />
                    ) : (
                        <div className="overflow-x-auto">
                            <Table>
                                <TableHeader>
                                    <TableRow className="bg-surface-raised/50 hover:bg-surface-raised/50">
                                        <TableHead className="w-[95px]">
                                            Jenjang
                                        </TableHead>
                                        <TableHead className="min-w-[200px]">
                                            Nama Tahap
                                        </TableHead>
                                        <TableHead className="min-w-[300px]">
                                            Penerima Notifikasi
                                        </TableHead>
                                        <TableHead className="w-[110px]">
                                            Status
                                        </TableHead>
                                        {canUpdate && (
                                            <TableHead className="w-[110px] text-right">
                                                Aksi
                                            </TableHead>
                                        )}
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {rules.map((rule) => (
                                        <TableRow
                                            key={rule.id}
                                            className={cn(
                                                !rule.is_active && 'opacity-65',
                                            )}
                                        >
                                            <TableCell>
                                                <span className="inline-flex items-center rounded border border-brand/25 bg-brand-soft px-2 py-0.5 font-mono text-xs font-bold text-brand-deep dark:text-brand-strong">
                                                    H+{rule.days_overdue}
                                                </span>
                                            </TableCell>
                                            <TableCell>
                                                <p className="text-xs font-semibold text-ink">
                                                    {rule.label}
                                                </p>
                                                <p className="text-[11px] text-ink-subtle">
                                                    {rule.days_overdue} hari
                                                    kalender setelah deadline
                                                </p>
                                            </TableCell>
                                            <TableCell>
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                    {rule.include_target_hod && (
                                                        <span className="inline-flex items-center gap-1 rounded border border-info/25 bg-info-subtle px-2 py-0.5 text-[11px] font-semibold text-info">
                                                            <UserCheck
                                                                className="size-3"
                                                                aria-hidden="true"
                                                            />
                                                            HOD Unit Tujuan
                                                        </span>
                                                    )}

                                                    {rule.employees.map(
                                                        (emp) => (
                                                            <span
                                                                key={emp.id}
                                                                className={cn(
                                                                    'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px]',
                                                                    emp.health_status ===
                                                                        'ok'
                                                                        ? 'border-border bg-surface-raised text-ink'
                                                                        : HEALTH_BADGE[
                                                                              emp
                                                                                  .health_status
                                                                          ].cls,
                                                                )}
                                                            >
                                                                <span className="font-medium">
                                                                    {
                                                                        emp.nama_employee
                                                                    }
                                                                </span>
                                                                {emp.tenant_code && (
                                                                    <span className="font-mono text-[10px] uppercase opacity-75">
                                                                        {
                                                                            emp.tenant_code
                                                                        }
                                                                    </span>
                                                                )}
                                                                {emp.health_status !==
                                                                    'ok' && (
                                                                    <span className="text-[10px] font-semibold">
                                                                        ·{' '}
                                                                        {
                                                                            HEALTH_BADGE[
                                                                                emp
                                                                                    .health_status
                                                                            ]
                                                                                .label
                                                                        }
                                                                    </span>
                                                                )}
                                                            </span>
                                                        ),
                                                    )}

                                                    {rule.employees.length ===
                                                        0 &&
                                                        !rule.include_target_hod && (
                                                            <span className="text-xs text-warning-ink italic">
                                                                Belum ada
                                                                penerima
                                                                (fallback ke
                                                                GM/DGM/HOD)
                                                            </span>
                                                        )}
                                                </div>
                                            </TableCell>
                                            <TableCell>
                                                <span
                                                    className={cn(
                                                        'inline-flex items-center rounded px-2 py-0.5 text-[10.5px] font-semibold tracking-wider uppercase',
                                                        rule.is_active
                                                            ? 'bg-success-subtle text-success'
                                                            : 'bg-surface-sunken text-ink-subtle',
                                                    )}
                                                >
                                                    {rule.is_active
                                                        ? 'Aktif'
                                                        : 'Nonaktif'}
                                                </span>
                                            </TableCell>
                                            {canUpdate && (
                                                <TableCell className="text-right">
                                                    <div className="inline-flex items-center gap-1">
                                                        <Button
                                                            type="button"
                                                            variant="ghost"
                                                            size="sm"
                                                            className="h-7 px-2"
                                                            aria-label={`Ubah ${rule.label}`}
                                                            onClick={() =>
                                                                openEdit(rule)
                                                            }
                                                        >
                                                            <Pencil className="size-3.5" />
                                                        </Button>
                                                        <Button
                                                            type="button"
                                                            variant="ghost"
                                                            size="sm"
                                                            className="h-7 px-2 text-danger hover:bg-danger-subtle hover:text-danger"
                                                            aria-label={`Hapus ${rule.label}`}
                                                            onClick={() =>
                                                                setDeleteTarget(
                                                                    rule,
                                                                )
                                                            }
                                                        >
                                                            <Trash2 className="size-3.5" />
                                                        </Button>
                                                    </div>
                                                </TableCell>
                                            )}
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </div>
                    )}
                </RegisterCard>

                {/* Recent Escalation Logs */}
                <RegisterCard>
                    <div className="flex items-center justify-between border-b border-border bg-surface-raised px-4 py-2.5">
                        <div>
                            <h2 className="text-sm font-semibold text-ink">
                                Riwayat Eskalasi Terkirim
                            </h2>
                            <p className="text-[11px] text-ink-muted">
                                15 pengiriman eskalasi dinamis terakhir pada{' '}
                                {selectedTenant.name}.
                            </p>
                        </div>
                        <span className="font-mono text-[11px] text-ink-subtle tabular-nums">
                            {recentLogs.length} log
                        </span>
                    </div>

                    {recentLogs.length === 0 ? (
                        <p className="px-4 py-5 text-center text-xs text-ink-muted">
                            Belum ada riwayat pengiriman eskalasi dinamis pada
                            cabang ini.
                        </p>
                    ) : (
                        <div className="overflow-x-auto">
                            <Table>
                                <TableHeader>
                                    <TableRow className="bg-surface-raised/40 hover:bg-surface-raised/40">
                                        <TableHead className="w-[150px]">
                                            Waktu
                                        </TableHead>
                                        <TableHead className="min-w-[200px]">
                                            Work Order
                                        </TableHead>
                                        <TableHead className="w-[160px]">
                                            Jenjang
                                        </TableHead>
                                        <TableHead className="min-w-[220px]">
                                            Penerima
                                        </TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {recentLogs.map((log) => (
                                        <TableRow key={log.id}>
                                            <TableCell className="text-[11px] whitespace-nowrap text-ink-muted tabular-nums">
                                                {formatDateTimeId(log.sent_at)}
                                            </TableCell>
                                            <TableCell>
                                                <p className="font-mono text-xs font-semibold text-ink">
                                                    {log.nomor_wo}
                                                </p>
                                                <p className="truncate text-[11px] text-ink-muted">
                                                    {log.title}
                                                </p>
                                            </TableCell>
                                            <TableCell>
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                    <span className="rounded bg-surface-sunken px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-ink">
                                                        H+
                                                        {
                                                            log.days_overdue_snapshot
                                                        }
                                                    </span>
                                                    <span className="truncate text-[11px] text-ink-muted">
                                                        {
                                                            log.rule_label_snapshot
                                                        }
                                                    </span>
                                                    {log.used_fallback && (
                                                        <span className="rounded bg-warning-subtle px-1.5 py-0.5 text-[10px] font-semibold text-warning-ink">
                                                            Fallback
                                                        </span>
                                                    )}
                                                </div>
                                            </TableCell>
                                            <TableCell className="text-xs text-ink-muted">
                                                {log.recipients_snapshot
                                                    .map(
                                                        (r) =>
                                                            r.name ||
                                                            r.email ||
                                                            '—',
                                                    )
                                                    .join(', ') || '—'}
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </div>
                    )}
                </RegisterCard>
            </div>

            {/* Create / Edit Rule Dialog */}
            <Dialog open={ruleDialogOpen} onOpenChange={setRuleDialogOpen}>
                <DialogContent className="flex max-h-[90vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl">
                    <DialogHeader className="border-b border-border px-5 py-4 pr-11">
                        <DialogTitle className="text-sm font-semibold">
                            {editingRule
                                ? `Edit Jenjang Eskalasi H+${editingRule.days_overdue}`
                                : 'Tambah Jenjang Eskalasi Baru'}
                        </DialogTitle>
                        <DialogDescription className="text-xs">
                            Pilih hari keterlambatan dan karyawan penerima dari
                            cabang mana saja (termasuk HQ/Direksi).
                        </DialogDescription>
                    </DialogHeader>

                    <form
                        onSubmit={submitRule}
                        className="flex flex-1 flex-col overflow-hidden"
                    >
                        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
                            <div className="grid gap-3.5 sm:grid-cols-3">
                                <div className="space-y-1.5">
                                    <Label
                                        htmlFor="esc_days_overdue"
                                        className="text-xs"
                                    >
                                        Hari Lewat Deadline (H+){' '}
                                        <span className="text-danger">*</span>
                                    </Label>
                                    <Input
                                        id="esc_days_overdue"
                                        type="number"
                                        min={1}
                                        max={365}
                                        required
                                        value={form.data.days_overdue}
                                        onChange={(e) =>
                                            form.setData(
                                                'days_overdue',
                                                Number(e.target.value) || 1,
                                            )
                                        }
                                        className="font-mono"
                                    />
                                    <div className="flex flex-wrap gap-1 pt-0.5">
                                        {PRESET_DAYS.map((d) => (
                                            <button
                                                key={d}
                                                type="button"
                                                onClick={() =>
                                                    form.setData(
                                                        'days_overdue',
                                                        d,
                                                    )
                                                }
                                                className={cn(
                                                    'cursor-pointer rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold transition-colors',
                                                    form.data.days_overdue === d
                                                        ? 'border-brand bg-brand-soft text-brand-deep dark:text-brand-strong'
                                                        : 'border-border bg-surface-raised text-ink-muted hover:text-ink',
                                                )}
                                            >
                                                H+{d}
                                            </button>
                                        ))}
                                    </div>
                                    {form.errors.days_overdue && (
                                        <p className="text-xs text-danger">
                                            {form.errors.days_overdue}
                                        </p>
                                    )}
                                </div>

                                <div className="space-y-1.5 sm:col-span-2">
                                    <Label
                                        htmlFor="esc_label"
                                        className="text-xs"
                                    >
                                        Label Tahap{' '}
                                        <span className="text-danger">*</span>
                                    </Label>
                                    <Input
                                        id="esc_label"
                                        required
                                        placeholder="Contoh: Manager Cabang / Direktur"
                                        value={form.data.label}
                                        onChange={(e) =>
                                            form.setData(
                                                'label',
                                                e.target.value,
                                            )
                                        }
                                    />
                                    {form.errors.label && (
                                        <p className="text-xs text-danger">
                                            {form.errors.label}
                                        </p>
                                    )}
                                </div>
                            </div>

                            {/* Selected Recipients Chips */}
                            <div className="space-y-1.5">
                                <Label className="text-xs">
                                    Karyawan Terpilih (
                                    {form.data.employee_ids.length})
                                </Label>
                                {form.data.employee_ids.length === 0 ? (
                                    <p className="rounded-md border border-dashed border-border bg-surface-raised/40 px-3 py-2 text-xs text-ink-muted">
                                        Belum ada karyawan dipilih. Cari &amp;
                                        centang nama di bawah.
                                    </p>
                                ) : (
                                    <div className="flex flex-wrap gap-1.5">
                                        {form.data.employee_ids.map((id) => {
                                            const emp = employeeById.get(id);
                                            const health =
                                                emp && 'health_status' in emp
                                                    ? emp.health_status
                                                    : 'ok';
                                            return (
                                                <span
                                                    key={id}
                                                    className={cn(
                                                        'inline-flex items-center gap-1.5 rounded-full border py-0.5 pr-1 pl-2.5 text-xs',
                                                        health === 'ok'
                                                            ? 'border-brand/30 bg-brand-soft/60 text-ink'
                                                            : HEALTH_BADGE[
                                                                  health
                                                              ].cls,
                                                    )}
                                                >
                                                    <span className="font-medium">
                                                        {emp?.nama_employee ??
                                                            id}
                                                    </span>
                                                    {emp?.tenant_code && (
                                                        <span className="font-mono text-[10px] uppercase opacity-75">
                                                            {emp.tenant_code}
                                                        </span>
                                                    )}
                                                    {health !== 'ok' && (
                                                        <span className="text-[10px] font-semibold">
                                                            ({HEALTH_BADGE[health].label})
                                                        </span>
                                                    )}
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            toggleEmployee(
                                                                id,
                                                                false,
                                                            )
                                                        }
                                                        aria-label={`Hapus ${emp?.nama_employee ?? id}`}
                                                        className="cursor-pointer rounded-full p-0.5 hover:bg-black/10"
                                                    >
                                                        <X className="size-3" />
                                                    </button>
                                                </span>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>

                            {/* Searchable Multi-Employee Picker */}
                            <div className="space-y-2">
                                <div className="flex flex-col gap-2 sm:flex-row">
                                    <div className="relative flex-1">
                                        <Search
                                            aria-hidden="true"
                                            className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-ink-subtle"
                                        />
                                        <Input
                                            type="search"
                                            placeholder="Cari nama, NIK, jabatan, dept, atau cabang (HQ/DMB)…"
                                            value={empSearch}
                                            onChange={(e) =>
                                                setEmpSearch(e.target.value)
                                            }
                                            className="h-8 pl-8 text-xs"
                                        />
                                    </div>
                                    <select
                                        aria-label="Filter cabang karyawan"
                                        value={empBranchFilter}
                                        onChange={(e) =>
                                            setEmpBranchFilter(e.target.value)
                                        }
                                        className="h-8 rounded-md border border-border bg-card px-2.5 text-xs text-ink"
                                    >
                                        <option value="all">
                                            Semua Cabang
                                        </option>
                                        {branches.map((b) => (
                                            <option key={b.id} value={b.id}>
                                                {b.code
                                                    ? `${b.code.toUpperCase()} — `
                                                    : ''}
                                                {b.name}
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                <div className="max-h-56 space-y-1 overflow-y-auto rounded-lg border border-border p-1.5">
                                    {filteredEmployees.length === 0 ? (
                                        <p className="py-5 text-center text-xs text-ink-muted">
                                            Tidak ada karyawan aktif yang cocok.
                                        </p>
                                    ) : (
                                        filteredEmployees.map((emp) => {
                                            const checked =
                                                form.data.employee_ids.includes(
                                                    emp.id,
                                                );
                                            return (
                                                <label
                                                    key={emp.id}
                                                    htmlFor={`esc-emp-${emp.id}`}
                                                    className={cn(
                                                        'flex cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-1.5 transition-colors',
                                                        checked
                                                            ? 'bg-brand-soft/60'
                                                            : 'hover:bg-surface-raised',
                                                    )}
                                                >
                                                    <Checkbox
                                                        id={`esc-emp-${emp.id}`}
                                                        checked={checked}
                                                        onCheckedChange={(v) =>
                                                            toggleEmployee(
                                                                emp.id,
                                                                v === true,
                                                            )
                                                        }
                                                    />
                                                    <EmployeeAvatar
                                                        src={emp.photo_url}
                                                        name={emp.nama_employee}
                                                        size="size-6"
                                                        textClass="text-[10px]"
                                                    />
                                                    <div className="min-w-0 flex-1">
                                                        <div className="flex flex-wrap items-center gap-1.5">
                                                            <span className="truncate text-xs font-medium text-ink">
                                                                {
                                                                    emp.nama_employee
                                                                }
                                                            </span>
                                                            {emp.tenant_code && (
                                                                <span className="shrink-0 rounded border border-border bg-surface-raised px-1 py-0.5 font-mono text-[9.5px] font-semibold text-ink-muted uppercase">
                                                                    {
                                                                        emp.tenant_code
                                                                    }
                                                                </span>
                                                            )}
                                                        </div>
                                                        <p className="truncate text-[10.5px] text-ink-subtle">
                                                            {[
                                                                emp.position_name,
                                                                emp.department_name,
                                                                emp.nik_employee,
                                                            ]
                                                                .filter(Boolean)
                                                                .join(' · ') ||
                                                                '—'}
                                                        </p>
                                                    </div>
                                                    <div className="flex shrink-0 items-center gap-1">
                                                        {!emp.has_user && (
                                                            <span className="rounded bg-warning-subtle px-1.5 py-0.5 text-[9.5px] font-semibold text-warning-ink">
                                                                Tanpa Akun
                                                            </span>
                                                        )}
                                                        {!emp.has_phone && (
                                                            <span className="rounded bg-surface-sunken px-1.5 py-0.5 text-[9.5px] font-semibold text-ink-subtle">
                                                                Tanpa WA
                                                            </span>
                                                        )}
                                                    </div>
                                                </label>
                                            );
                                        })
                                    )}
                                </div>
                            </div>

                            <div className="space-y-2.5 border-t border-border pt-3">
                                <label className="flex cursor-pointer items-center gap-2.5 text-xs text-ink">
                                    <Checkbox
                                        checked={form.data.include_target_hod}
                                        onCheckedChange={(v) =>
                                            form.setData(
                                                'include_target_hod',
                                                v === true,
                                            )
                                        }
                                    />
                                    <span>
                                        Sertakan{' '}
                                        <strong>
                                            HOD / Atasan departemen tujuan
                                        </strong>{' '}
                                        secara otomatis
                                    </span>
                                </label>

                                <label className="flex cursor-pointer items-center gap-2.5 text-xs text-ink">
                                    <Checkbox
                                        checked={form.data.is_active}
                                        onCheckedChange={(v) =>
                                            form.setData(
                                                'is_active',
                                                v === true,
                                            )
                                        }
                                    />
                                    <span>Jenjang aktif</span>
                                </label>
                            </div>
                        </div>

                        <DialogFooter className="border-t border-border bg-surface-raised/40 px-5 py-3">
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={() => setRuleDialogOpen(false)}
                            >
                                Batal
                            </Button>
                            <Button
                                type="submit"
                                size="sm"
                                disabled={form.processing}
                            >
                                {form.processing
                                    ? 'Menyimpan…'
                                    : editingRule
                                      ? 'Simpan Perubahan'
                                      : 'Tambah Jenjang'}
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            {/* Delete Confirm Dialog */}
            <Dialog
                open={deleteTarget !== null}
                onOpenChange={(open) => !open && setDeleteTarget(null)}
            >
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle className="text-sm font-semibold">
                            Hapus jenjang eskalasi?
                        </DialogTitle>
                        <DialogDescription className="text-xs">
                            Jenjang{' '}
                            <strong>
                                H+{deleteTarget?.days_overdue} (
                                {deleteTarget?.label})
                            </strong>{' '}
                            akan dihapus dari {selectedTenant.name}. Histori log
                            lama tetap tersimpan.
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => setDeleteTarget(null)}
                        >
                            Batal
                        </Button>
                        <Button
                            type="button"
                            variant="destructive"
                            size="sm"
                            onClick={confirmDelete}
                        >
                            Hapus Jenjang
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Copy Rules Dialog */}
            <Dialog open={copyDialogOpen} onOpenChange={setCopyDialogOpen}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle className="text-sm font-semibold">
                            Salin Aturan ke Cabang Lain
                        </DialogTitle>
                        <DialogDescription className="text-xs">
                            Menyalin seluruh jenjang &amp; penerima dari{' '}
                            <strong>{selectedTenant.name}</strong>. Aturan yang
                            sudah ada di cabang tujuan akan diganti.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-2 py-2">
                        {otherBranches.map((branch) => {
                            const checked = copyTargets.includes(branch.id);
                            return (
                                <label
                                    key={branch.id}
                                    className="flex cursor-pointer items-center gap-2.5 rounded-md border border-border px-3 py-2 text-xs hover:bg-surface-raised"
                                >
                                    <Checkbox
                                        checked={checked}
                                        onCheckedChange={(v) =>
                                            setCopyTargets((prev) =>
                                                v === true
                                                    ? [...prev, branch.id]
                                                    : prev.filter(
                                                          (id) =>
                                                              id !== branch.id,
                                                      ),
                                            )
                                        }
                                    />
                                    {branch.code && (
                                        <span className="rounded bg-surface-raised px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase">
                                            {branch.code}
                                        </span>
                                    )}
                                    <span className="font-medium text-ink">
                                        {branch.name}
                                    </span>
                                </label>
                            );
                        })}
                    </div>

                    <DialogFooter>
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => setCopyDialogOpen(false)}
                        >
                            Batal
                        </Button>
                        <Button
                            type="button"
                            size="sm"
                            disabled={
                                copyTargets.length === 0 || copyProcessing
                            }
                            onClick={handleCopySubmit}
                        >
                            {copyProcessing
                                ? 'Menyalin…'
                                : `Salin ke ${copyTargets.length} Cabang`}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Dry-Run Simulation Dialog */}
            <Dialog open={simOpen} onOpenChange={setSimOpen}>
                <DialogContent className="flex max-h-[85vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl">
                    <DialogHeader className="border-b border-border px-5 py-4 pr-11">
                        <DialogTitle className="flex items-center gap-2 text-sm font-semibold">
                            <Play className="size-4 text-brand" />
                            Simulasi Eskalasi Hari Ini (Dry-Run)
                        </DialogTitle>
                        <DialogDescription className="text-xs">
                            Menampilkan Work Order terlambat pada{' '}
                            <strong>{selectedTenant.name}</strong> dan penerima
                            yang akan menerima notifikasi jika cron dijalankan
                            sekarang. Tidak ada pesan yang dikirim.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="flex-1 overflow-y-auto px-5 py-4">
                        {simLoading ? (
                            <div className="flex items-center justify-center gap-2 py-10 text-xs text-ink-muted">
                                <LoaderCircle className="size-4 animate-spin text-brand" />
                                Menghitung simulasi eskalasi…
                            </div>
                        ) : simError ? (
                            <Alert className="border-danger/30 bg-danger-subtle text-danger">
                                <AlertTriangle className="size-4" />
                                <AlertDescription className="text-xs">
                                    {simError}
                                </AlertDescription>
                            </Alert>
                        ) : simItems.length === 0 ? (
                            <div className="flex flex-col items-center justify-center py-10 text-center">
                                <CheckCircle2 className="mb-2 size-8 text-success" />
                                <p className="text-sm font-semibold text-ink">
                                    Tidak ada eskalasi tertunda hari ini
                                </p>
                                <p className="mt-1 text-xs text-ink-muted">
                                    Seluruh WO pada {selectedTenant.name} masih
                                    dalam batas waktu, berstatus Tertunda, atau
                                    sudah dieskalasi.
                                </p>
                            </div>
                        ) : (
                            <div className="space-y-3">
                                {simItems.map((item) => (
                                    <div
                                        key={item.work_order_id}
                                        className="rounded-lg border border-border bg-surface-raised/40 p-3 text-xs"
                                    >
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <div>
                                                <span className="font-mono font-semibold text-brand-deep dark:text-brand-strong">
                                                    {item.nomor_wo}
                                                </span>
                                                <span className="mx-1.5 text-ink-subtle">
                                                    ·
                                                </span>
                                                <span className="font-medium text-ink">
                                                    {item.title}
                                                </span>
                                            </div>
                                            <span className="rounded bg-danger-subtle px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-danger tabular-nums">
                                                Telat {item.days_late} hari
                                            </span>
                                        </div>
                                        <div className="mt-2 space-y-1.5 border-t border-border/70 pt-2">
                                            {item.due_tiers.map((tier, idx) => (
                                                <div
                                                    key={`${item.work_order_id}-${tier.level}-${idx}`}
                                                    className="flex flex-wrap items-start justify-between gap-2"
                                                >
                                                    <div className="flex items-center gap-1.5">
                                                        <span className="rounded bg-card px-1.5 py-0.5 font-mono text-[10px] font-bold text-ink ring-1 ring-border">
                                                            {tier.level}
                                                        </span>
                                                        <span className="text-ink-muted">
                                                            {tier.label}
                                                        </span>
                                                        {tier.used_fallback && (
                                                            <span className="rounded bg-warning-subtle px-1.5 py-0.5 text-[10px] font-semibold text-warning-ink">
                                                                Fallback
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div className="text-right">
                                                        <span className="font-medium text-ink">
                                                            {tier.recipients
                                                                .map(
                                                                    (r) =>
                                                                        r.name,
                                                                )
                                                                .join(', ') ||
                                                                'Tidak ada penerima'}
                                                        </span>
                                                        {tier.skipped_inactive
                                                            .length > 0 && (
                                                            <p className="text-[10.5px] text-danger">
                                                                Dilewati:{' '}
                                                                {tier.skipped_inactive.join(
                                                                    ', ',
                                                                )}
                                                            </p>
                                                        )}
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>

                    <DialogFooter className="border-t border-border bg-surface-raised/40 px-5 py-3">
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => setSimOpen(false)}
                        >
                            Tutup
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}
