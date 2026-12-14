import { Link } from '@inertiajs/react';
import {
    AlertTriangle,
    ArrowUpRight,
    Building2,
    CheckCircle2,
    Clock,
    FileCheck2,
    Hourglass,
    PieChart,
    Users,
} from 'lucide-react';
import { useState } from 'react';
import { cn } from '@/lib/utils';
import {
    approvals as workOrdersApprovals,
    extendApprovals as workOrdersExtendApprovals,
    index as workOrdersIndex,
} from '@/routes/work-orders';

export type DepartmentSummaryItem = {
    id: string;
    name: string;
    code: string;
    active_wo: number;
    pending_wo: number;
    in_progress_wo: number;
    closed_wo: number;
    total_wo: number;
    urgent_wo: number;
    assigned_count: number;
    total_employees: number;
    availability_label: string;
    status: 'busy' | 'normal' | 'available';
    share_pct: number;
};

export type CompositionSlice = {
    key: string;
    label: string;
    count: number;
    percentage: number;
};

export type DashboardComposition = {
    total: number;
    byStatus: CompositionSlice[];
    byCategory: CompositionSlice[];
};

export type ActionAlertsData = {
    escalatedOrOverdue: number;
    onHold?: number;
    pendingApprovals: number;
    pendingVerify: number;
    pendingExtends: number;
};

const DEPT_STATUS_BADGE: Record<DepartmentSummaryItem['status'], string> = {
    busy: 'bg-danger-subtle text-danger',
    available: 'bg-success-subtle text-success',
    normal: 'bg-surface-sunken text-ink-muted',
};

const STATUS_DONUT_COLORS: Record<string, { stroke: string; dot: string }> = {
    completed: { stroke: 'var(--chart-3)', dot: 'bg-success' },
    in_progress: { stroke: 'var(--chart-4)', dot: 'bg-info' },
    on_hold: { stroke: '#d97706', dot: 'bg-amber-500' },
    pending: { stroke: 'var(--chart-2)', dot: 'bg-brand' },
    overdue: { stroke: 'var(--chart-5)', dot: 'bg-danger' },
};

const CATEGORY_DONUT_COLORS: Record<string, { stroke: string; dot: string }> = {
    accident: { stroke: 'var(--chart-5)', dot: 'bg-danger' },
    owner: { stroke: 'var(--chart-2)', dot: 'bg-brand' },
    normal: { stroke: 'var(--chart-1)', dot: 'bg-primary' },
};

type Props = {
    tenant: string;
    actionAlerts: ActionAlertsData;
    departmentSummary: DepartmentSummaryItem[];
    composition: DashboardComposition;
    selectedDepartmentId: string | null;
    onToggleDepartment: (dept: { id: string; name: string } | null) => void;
};

export function ExecutiveSummaryPanel({
    tenant,
    actionAlerts,
    departmentSummary,
    composition,
    selectedDepartmentId,
    onToggleDepartment,
}: Props) {
    const [tab, setTab] = useState<'departments' | 'composition'>('departments');
    const [compMode, setCompMode] = useState<'status' | 'category'>('status');
    const [hoveredSlice, setHoveredSlice] = useState<string | null>(null);

    const alerts = [
        {
            key: 'escalated',
            count: actionAlerts.escalatedOrOverdue,
            label: 'WO Telat / Eskalasi SLA',
            href: workOrdersIndex({ tenant }),
            icon: AlertTriangle,
            badgeCls: 'bg-red-100 text-red-700 dark:bg-red-950/80 dark:text-red-300',
        },
        {
            key: 'on_hold',
            count: actionAlerts.onHold ?? 0,
            label: 'WO Tertunda (Kendala)',
            href: workOrdersIndex({ tenant }, { query: { status: 'on_hold' } }),
            icon: AlertTriangle,
            badgeCls: 'bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300',
        },
        {
            key: 'approvals',
            count: actionAlerts.pendingApprovals,
            label: 'Menunggu Approval Dept',
            href: workOrdersApprovals({ tenant }),
            icon: Clock,
            badgeCls:
                'bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300',
        },
        {
            key: 'verify',
            count: actionAlerts.pendingVerify,
            label: 'Menunggu Verifikasi HOD',
            href: workOrdersIndex({ tenant }),
            icon: FileCheck2,
            badgeCls:
                'bg-sky-100 text-sky-700 dark:bg-sky-950/80 dark:text-sky-300',
        },
        {
            key: 'extends',
            count: actionAlerts.pendingExtends,
            label: 'Pengajuan Extend Tenggat',
            href: workOrdersExtendApprovals({ tenant }),
            icon: Hourglass,
            badgeCls:
                'bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300',
        },
    ].filter((a) => a.count > 0);

    const maxDeptTotal = Math.max(
        1,
        ...departmentSummary.map((d) => d.total_wo),
    );

    const slices =
        compMode === 'status' ? composition.byStatus : composition.byCategory;
    const colorMap =
        compMode === 'status' ? STATUS_DONUT_COLORS : CATEGORY_DONUT_COLORS;

    // SVG Donut Geometry
    const radius = 56;
    const circumference = 2 * Math.PI * radius;
    const activeTotal = Math.max(1, slices.reduce((sum, s) => sum + s.count, 0));

    let runningLength = 0;
    const donutSegments = slices.map((slice) => {
        const segLen = (slice.count / activeTotal) * circumference;
        const offset = -runningLength;
        runningLength += segLen;

        return {
            ...slice,
            segLen,
            offset,
            colors: colorMap[slice.key] ?? {
                stroke: 'var(--ink-subtle)',
                dot: 'bg-ink-subtle',
            },
        };
    });

    const focusedSlice = hoveredSlice
        ? slices.find((s) => s.key === hoveredSlice) ?? null
        : null;

    return (
        <aside
            aria-label="Ringkasan eksekutif dan departemen"
            className="flex flex-col overflow-hidden rounded-xl border border-border bg-card shadow-card"
        >
            {/* 1. Exception Strip — Perlu Tindakan */}
            <div className="border-b border-border/80 bg-surface-raised/50 p-4">
                <div className="flex items-center justify-between gap-2">
                    <h2 className="text-xs font-semibold tracking-wide text-ink uppercase">
                        Perlu Tindakan
                    </h2>
                    {alerts.length > 0 && (
                        <span className="rounded-full bg-danger/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-danger tabular-nums">
                            {alerts.reduce((acc, item) => acc + item.count, 0)} item
                        </span>
                    )}
                </div>

                {alerts.length === 0 ? (
                    <div className="mt-2.5 flex items-center gap-2 rounded-lg border border-emerald-200/80 bg-emerald-50/70 px-3 py-2 text-xs font-medium text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300">
                        <CheckCircle2
                            className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                            aria-hidden="true"
                        />
                        <span>Seluruh SLA & persetujuan terkendali</span>
                    </div>
                ) : (
                    <div className="mt-2.5 space-y-1.5">
                        {alerts.map((alert) => {
                            const Icon = alert.icon;
                            return (
                                <Link
                                    key={alert.key}
                                    href={alert.href}
                                    className="group flex items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2 text-xs transition-colors hover:border-border-strong hover:bg-surface-raised"
                                >
                                    <span className="flex min-w-0 items-center gap-2">
                                        <Icon
                                            className="size-3.5 shrink-0 text-ink-muted group-hover:text-ink"
                                            aria-hidden="true"
                                        />
                                        <span className="truncate font-medium text-ink">
                                            {alert.label}
                                        </span>
                                    </span>
                                    <span className="flex shrink-0 items-center gap-1.5">
                                        <span
                                            className={cn(
                                                'rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums',
                                                alert.badgeCls,
                                            )}
                                        >
                                            {alert.count}
                                        </span>
                                        <ArrowUpRight
                                            className="size-3.5 text-ink-subtle group-hover:text-brand"
                                            aria-hidden="true"
                                        />
                                    </span>
                                </Link>
                            );
                        })}
                    </div>
                )}
            </div>

            {/* 2. Segmented Switcher: Departemen | Komposisi */}
            <div className="border-b border-border/70 px-4 py-3">
                <div
                    role="tablist"
                    aria-label="Ringkasan eksekutif"
                    className="grid grid-cols-2 gap-1 rounded-lg border border-border bg-surface-sunken/80 p-0.5"
                >
                    <button
                        type="button"
                        role="tab"
                        aria-selected={tab === 'departments'}
                        onClick={() => setTab('departments')}
                        className={cn(
                            'inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs transition-all',
                            tab === 'departments'
                                ? 'bg-card font-semibold text-ink shadow-2xs'
                                : 'font-medium text-ink-muted hover:text-ink',
                        )}
                    >
                        <Building2 className="size-3.5" aria-hidden="true" />
                        <span>Departemen</span>
                    </button>

                    <button
                        type="button"
                        role="tab"
                        aria-selected={tab === 'composition'}
                        onClick={() => setTab('composition')}
                        className={cn(
                            'inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs transition-all',
                            tab === 'composition'
                                ? 'bg-card font-semibold text-ink shadow-2xs'
                                : 'font-medium text-ink-muted hover:text-ink',
                        )}
                    >
                        <PieChart className="size-3.5" aria-hidden="true" />
                        <span>Komposisi</span>
                    </button>
                </div>
            </div>

            {/* 3. Tab Body */}
            <div className="flex flex-1 flex-col p-4">
                {tab === 'departments' ? (
                    departmentSummary.length === 0 ? (
                        <div className="flex flex-1 flex-col items-center justify-center py-8 text-center">
                            <Building2
                                className="size-7 text-ink-subtle"
                                aria-hidden="true"
                            />
                            <p className="mt-2 text-xs font-medium text-ink-muted">
                                Belum ada data departemen aktif.
                            </p>
                        </div>
                    ) : (
                        <div className="flex flex-1 flex-col justify-between gap-3">
                            <div className="space-y-2">
                                {departmentSummary.map((dept) => {
                                    const selected =
                                        selectedDepartmentId === dept.id;
                                    const closedWidth =
                                        (dept.closed_wo / maxDeptTotal) * 100;
                                    const activeNonUrgent = Math.max(
                                        0,
                                        dept.active_wo - dept.urgent_wo,
                                    );
                                    const activeWidth =
                                        (activeNonUrgent / maxDeptTotal) * 100;
                                    const urgentWidth =
                                        (dept.urgent_wo / maxDeptTotal) * 100;

                                    return (
                                        <button
                                            key={dept.id}
                                            type="button"
                                            onClick={() =>
                                                onToggleDepartment(
                                                    selected
                                                        ? null
                                                        : {
                                                              id: dept.id,
                                                              name: dept.name,
                                                          },
                                                )
                                            }
                                            className={cn(
                                                'w-full cursor-pointer rounded-lg border px-3 py-2.5 text-left transition-all',
                                                selected
                                                    ? 'border-brand/40 bg-brand-soft/45 ring-1 ring-brand/20'
                                                    : 'border-border/80 bg-card hover:border-border-strong hover:bg-surface-raised/60',
                                            )}
                                        >
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="truncate text-xs font-semibold text-ink">
                                                    {dept.name}
                                                </span>
                                                <span
                                                    className={cn(
                                                        'shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap',
                                                        DEPT_STATUS_BADGE[
                                                            dept.status
                                                        ],
                                                    )}
                                                >
                                                    {dept.availability_label}
                                                </span>
                                            </div>

                                            {/* Stacked workload bar: Urgent + Active + Closed */}
                                            <div className="mt-2 flex h-1.5 w-full overflow-hidden rounded-full bg-surface-sunken">
                                                {urgentWidth > 0 && (
                                                    <div
                                                        className="h-full bg-danger"
                                                        style={{
                                                            width: `${urgentWidth}%`,
                                                        }}
                                                    />
                                                )}
                                                {activeWidth > 0 && (
                                                    <div
                                                        className="h-full bg-info"
                                                        style={{
                                                            width: `${activeWidth}%`,
                                                        }}
                                                    />
                                                )}
                                                {closedWidth > 0 && (
                                                    <div
                                                        className="h-full bg-success"
                                                        style={{
                                                            width: `${closedWidth}%`,
                                                        }}
                                                    />
                                                )}
                                            </div>

                                            <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-ink-muted tabular-nums">
                                                <span>
                                                    {dept.active_wo} aktif ·{' '}
                                                    {dept.closed_wo} selesai
                                                </span>
                                                <span className="inline-flex items-center gap-1">
                                                    <Users
                                                        className="size-3 text-ink-subtle"
                                                        aria-hidden="true"
                                                    />
                                                    {dept.assigned_count}/
                                                    {dept.total_employees}
                                                </span>
                                            </div>
                                        </button>
                                    );
                                })}
                            </div>

                            <div className="flex items-center justify-between border-t border-border/60 pt-2.5 text-[11px] text-ink-subtle">
                                <span>Klik departemen untuk filter kalender</span>
                                <span className="flex items-center gap-2">
                                    <span className="inline-flex items-center gap-1">
                                        <span className="size-1.5 rounded-full bg-info" />
                                        Aktif
                                    </span>
                                    <span className="inline-flex items-center gap-1">
                                        <span className="size-1.5 rounded-full bg-success" />
                                        Selesai
                                    </span>
                                </span>
                            </div>
                        </div>
                    )
                ) : (
                    <div className="flex flex-1 flex-col justify-between gap-4">
                        <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-medium text-ink-muted">
                                Rincian Seluruh WO
                            </span>
                            <div className="inline-flex rounded-md border border-border bg-surface-sunken/70 p-0.5 text-[11px]">
                                <button
                                    type="button"
                                    onClick={() => setCompMode('status')}
                                    className={cn(
                                        'cursor-pointer rounded px-2 py-0.5 transition-colors',
                                        compMode === 'status'
                                            ? 'bg-card font-semibold text-ink shadow-2xs'
                                            : 'text-ink-muted hover:text-ink',
                                    )}
                                >
                                    Status
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setCompMode('category')}
                                    className={cn(
                                        'cursor-pointer rounded px-2 py-0.5 transition-colors',
                                        compMode === 'category'
                                            ? 'bg-card font-semibold text-ink shadow-2xs'
                                            : 'text-ink-muted hover:text-ink',
                                    )}
                                >
                                    Tipe Prioritas
                                </button>
                            </div>
                        </div>

                        {/* Interactive SVG Donut Chart */}
                        <div className="flex items-center justify-center py-2">
                            <div className="relative flex size-40 items-center justify-center">
                                <svg
                                    viewBox="0 0 148 148"
                                    className="size-full -rotate-90"
                                    role="img"
                                    aria-label="Komposisi Work Order"
                                >
                                    <circle
                                        cx="74"
                                        cy="74"
                                        r={radius}
                                        fill="none"
                                        stroke="currentColor"
                                        className="text-border/60"
                                        strokeWidth={16}
                                    />
                                    {composition.total > 0 &&
                                        donutSegments.map((seg) =>
                                            seg.count > 0 ? (
                                                <circle
                                                    key={seg.key}
                                                    cx="74"
                                                    cy="74"
                                                    r={radius}
                                                    fill="none"
                                                    stroke={seg.colors.stroke}
                                                    strokeWidth={
                                                        hoveredSlice === seg.key
                                                            ? 20
                                                            : 16
                                                    }
                                                    strokeDasharray={`${seg.segLen} ${circumference - seg.segLen}`}
                                                    strokeDashoffset={seg.offset}
                                                    className="cursor-pointer transition-all duration-150"
                                                    onMouseEnter={() =>
                                                        setHoveredSlice(seg.key)
                                                    }
                                                    onMouseLeave={() =>
                                                        setHoveredSlice(null)
                                                    }
                                                />
                                            ) : null,
                                        )}
                                </svg>
                                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                                    <span className="font-sans text-2xl font-bold tracking-[-0.025em] text-ink tabular-nums">
                                        {focusedSlice
                                            ? focusedSlice.count
                                            : composition.total}
                                    </span>
                                    <span className="max-w-[92px] truncate text-[11px] font-medium text-ink-muted">
                                        {focusedSlice
                                            ? focusedSlice.label
                                            : 'Total WO'}
                                    </span>
                                </div>
                            </div>
                        </div>

                        {/* Legend Breakdown */}
                        <div className="space-y-2 border-t border-border/60 pt-3">
                            {donutSegments.map((seg) => (
                                <div
                                    key={seg.key}
                                    onMouseEnter={() => setHoveredSlice(seg.key)}
                                    onMouseLeave={() => setHoveredSlice(null)}
                                    className={cn(
                                        'flex items-center justify-between gap-2 rounded-md px-2 py-1 text-xs transition-colors',
                                        hoveredSlice === seg.key &&
                                            'bg-surface-raised',
                                    )}
                                >
                                    <span className="flex items-center gap-2 text-ink">
                                        <span
                                            aria-hidden="true"
                                            className={cn(
                                                'size-2.5 rounded-full',
                                                seg.colors.dot,
                                            )}
                                        />
                                        <span className="font-medium">
                                            {seg.label}
                                        </span>
                                    </span>
                                    <span className="font-mono text-ink-muted tabular-nums">
                                        <strong className="font-semibold text-ink">
                                            {seg.count}
                                        </strong>{' '}
                                        ({seg.percentage}%)
                                    </span>
                                </div>
                            ))}
                        </div>
                    </div>
                )}
            </div>
        </aside>
    );
}
