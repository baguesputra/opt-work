import { Head, Link, router, usePage } from '@inertiajs/react';
import type { InertiaConfig } from '@inertiajs/core';
import {
    CheckCircle2,
    ClipboardList,
    Plus,
    RefreshCw,
    ShieldCheck,
    Users,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
    ExecutiveSummaryPanel,
    type ActionAlertsData,
    type DashboardComposition,
    type DepartmentSummaryItem,
} from '@/components/dashboard/executive-summary-panel';
import {
    WorkOrderCalendar,
    type DashboardCalendarData,
} from '@/components/dashboard/work-order-calendar';
import {
    OperationalTrendChart,
    type OperationalTrendData,
} from '@/components/dashboard-charts';
import { useRequiredTenant } from '@/lib/tenant';
import { cn } from '@/lib/utils';
import { dashboard } from '@/routes';
import { index as dailyWorkIndex } from '@/routes/daily-work';
import {
    create as workOrdersCreate,
    index as workOrdersIndex,
} from '@/routes/work-orders';

type DashboardProps = {
    meta: {
        date_label: string;
        time_label: string;
        scope_label: string;
    };
    kpis: {
        activeOrders: {
            total: number;
            accident: number;
            owner: number;
            normal: number;
            onHold?: number;
            deltaVsYesterday: number;
        };
        dailyWork: {
            completionRate: number;
            done: number;
            inProgress: number;
            pending: number;
            submitted?: number;
            excused?: number;
            total: number;
            source: 'daily_works' | 'templates';
        };
        workforce: {
            activeAssigned: number;
            totalEmployees: number;
            standbyEmployees: number;
            activeDepartments: number;
            utilizationRate: number;
        };
        sla: {
            complianceRate: number;
            avgResolutionHours: number | null;
            targetRate: number;
            deltaVsTarget: number;
            escalatedCount: number;
        };
    };
    calendar: DashboardCalendarData;
    departmentSummary: DepartmentSummaryItem[];
    composition: DashboardComposition;
    actionAlerts: ActionAlertsData;
    operationalTrend: OperationalTrendData;
};

export default function Dashboard({
    meta,
    kpis,
    calendar,
    departmentSummary,
    composition,
    actionAlerts,
    operationalTrend,
}: DashboardProps) {
    const tenant = useRequiredTenant('dashboard');
    const { auth } = usePage<InertiaConfig['sharedPageProps']>().props;

    const [selectedDepartment, setSelectedDepartment] = useState<{
        id: string;
        name: string;
    } | null>(null);
    const [refreshing, setRefreshing] = useState(false);
    const [trendLoading, setTrendLoading] = useState(false);

    const canReadDailyWork = Boolean(auth?.can?.['daily-work.read']);

    useEffect(() => {
        const isTrendVisit = (ev: { detail?: { visit?: { only?: string[] } } }) =>
            Boolean(ev.detail?.visit?.only?.includes('operationalTrend'));

        const offs = [
            router.on('start', (ev) => {
                if (isTrendVisit(ev)) setTrendLoading(true);
            }),
            router.on('finish', (ev) => {
                if (isTrendVisit(ev)) setTrendLoading(false);
            }),
        ];

        return () => offs.forEach((off) => off());
    }, []);

    const handleRefresh = () => {
        if (refreshing) return;
        setRefreshing(true);
        router.reload({
            only: [
                'meta',
                'kpis',
                'calendar',
                'departmentSummary',
                'composition',
                'actionAlerts',
                'operationalTrend',
            ],
            onFinish: () => setRefreshing(false),
        });
    };

    const handleChangeTrendDays = (days: 7 | 14 | 30) => {
        if (days === operationalTrend.days) return;

        const params: Record<string, string | number> = {};
        if (typeof window !== 'undefined') {
            const month = new URLSearchParams(window.location.search).get(
                'month',
            );
            if (month) params.month = month;
        }
        if (days !== 7) {
            params.trend_days = days;
        }

        router.get(dashboard({ tenant }), params, {
            preserveState: true,
            preserveScroll: true,
            replace: true,
            only: ['operationalTrend'],
        });
    };

    const dailyTotal = Math.max(1, kpis.dailyWork.total);
    const donePct =
        kpis.dailyWork.total > 0
            ? (kpis.dailyWork.done / dailyTotal) * 100
            : 0;
    const inProgPct =
        kpis.dailyWork.total > 0
            ? (kpis.dailyWork.inProgress / dailyTotal) * 100
            : 0;
    const pendingPct =
        kpis.dailyWork.total > 0 ? Math.max(0, 100 - donePct - inProgPct) : 100;

    return (
        <>
            <Head title="Dashboard Operasional" />

            <div className="space-y-5">
                {/* ── 1. EXECUTIVE HEADER + SINGLE ARCHITECTURAL KPI STRIP ── */}
                <div className="space-y-4">
                    <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                        <div>
                            <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                                <span className="text-[11px] font-semibold tracking-[0.06em] text-brand uppercase">
                                    {meta.scope_label}
                                </span>
                                <span
                                    aria-hidden="true"
                                    className="size-1 rounded-full bg-border-strong"
                                />
                                <span>{meta.date_label}</span>
                                <span
                                    aria-hidden="true"
                                    className="size-1 rounded-full bg-border-strong"
                                />
                                <span className="inline-flex items-center gap-1.5 font-mono text-[11px] tabular-nums">
                                    <span
                                        aria-hidden="true"
                                        className={cn(
                                            'size-1.5 rounded-full',
                                            refreshing
                                                ? 'animate-pulse bg-warning'
                                                : 'bg-success',
                                        )}
                                    />
                                    {meta.time_label}
                                </span>
                            </div>
                            <h1 className="mt-1 text-xl font-bold tracking-[-0.02em] text-ink sm:text-[1.375rem]">
                                Dashboard Operasional
                            </h1>
                        </div>

                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                onClick={handleRefresh}
                                disabled={refreshing}
                                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium text-ink shadow-card transition-colors hover:border-border-strong hover:bg-surface-raised disabled:opacity-50"
                            >
                                <RefreshCw
                                    aria-hidden="true"
                                    className={cn(
                                        'size-3.5',
                                        refreshing && 'animate-spin',
                                    )}
                                />
                                <span>
                                    {refreshing ? 'Memuat…' : 'Segarkan'}
                                </span>
                            </button>

                            <Link
                                href={workOrdersCreate({ tenant })}
                                className="inline-flex h-8 items-center gap-1.5 rounded-md bg-brand px-3 text-xs font-semibold text-white transition-colors hover:bg-brand-hover md:hidden"
                            >
                                <Plus className="size-3.5" aria-hidden="true" />
                                Buat WO
                            </Link>
                        </div>
                    </header>

                    {/* Procore Flat Hairline-Divided 4-Column Corporate KPI Bar */}
                    <section
                        aria-label="Indikator kinerja operasional utama"
                        className="grid grid-cols-1 gap-px overflow-hidden rounded-lg border border-border bg-border shadow-card sm:grid-cols-2 xl:grid-cols-4"
                    >
                        {/* Cell 1: Active Work Orders */}
                        <Link
                            href={workOrdersIndex({ tenant })}
                            className="group flex flex-col justify-between bg-card px-4 py-3.5 transition-colors hover:bg-surface-raised sm:px-5 sm:py-4"
                        >
                            <div className="flex items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.05em] text-ink-muted uppercase">
                                    <ClipboardList
                                        strokeWidth={1.75}
                                        className="size-3.5 text-ink-subtle"
                                        aria-hidden="true"
                                    />
                                    Work Order Aktif
                                </span>
                                <span
                                    className={cn(
                                        'inline-flex items-center rounded px-1.5 py-0.5 text-[10.5px] font-semibold tracking-wide uppercase tabular-nums',
                                        kpis.activeOrders.deltaVsYesterday > 0
                                            ? 'bg-success-subtle text-success'
                                            : 'bg-surface-sunken text-ink-muted',
                                    )}
                                >
                                    {kpis.activeOrders.deltaVsYesterday > 0
                                        ? `+${kpis.activeOrders.deltaVsYesterday}`
                                        : kpis.activeOrders
                                              .deltaVsYesterday}{' '}
                                    vs kemarin
                                </span>
                            </div>

                            <div className="mt-3">
                                <p className="font-sans text-[26px] leading-none font-bold tracking-[-0.025em] text-ink tabular-nums group-hover:text-brand">
                                    {kpis.activeOrders.total}
                                </p>
                                <p className="mt-2 text-xs text-ink-muted">
                                    {kpis.activeOrders.accident} Urgent ·{' '}
                                    {kpis.activeOrders.owner} Prioritas Owner ·{' '}
                                    {kpis.activeOrders.normal} Normal
                                    {(kpis.activeOrders.onHold ?? 0) > 0
                                        ? ` · ${kpis.activeOrders.onHold} Tertunda`
                                        : ''}
                                </p>
                            </div>
                        </Link>

                        {/* Cell 2: SLA Compliance */}
                        <div className="flex flex-col justify-between bg-card px-4 py-3.5 sm:px-5 sm:py-4">
                            <div className="flex items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.05em] text-ink-muted uppercase">
                                    <ShieldCheck
                                        strokeWidth={1.75}
                                        className="size-3.5 text-ink-subtle"
                                        aria-hidden="true"
                                    />
                                    Kepatuhan SLA
                                </span>
                                <span
                                    className={cn(
                                        'inline-flex items-center rounded px-1.5 py-0.5 text-[10.5px] font-semibold tracking-wide uppercase tabular-nums',
                                        kpis.sla.deltaVsTarget >= 0
                                            ? 'bg-success-subtle text-success'
                                            : 'bg-danger-subtle text-danger',
                                    )}
                                >
                                    {kpis.sla.deltaVsTarget >= 0
                                        ? `+${kpis.sla.deltaVsTarget}%`
                                        : `${kpis.sla.deltaVsTarget}%`}{' '}
                                    vs target
                                </span>
                            </div>

                            <div className="mt-3">
                                <div className="flex items-baseline justify-between gap-2">
                                    <p className="font-sans text-[26px] leading-none font-bold tracking-[-0.025em] text-ink tabular-nums">
                                        {kpis.sla.complianceRate.toFixed(1)}%
                                    </p>
                                    {kpis.sla.escalatedCount > 0 && (
                                        <span className="text-[11px] font-semibold text-danger">
                                            {kpis.sla.escalatedCount} eskalasi
                                        </span>
                                    )}
                                </div>
                                <p className="mt-2 text-xs text-ink-muted">
                                    Rata-rata selesai:{' '}
                                    {kpis.sla.avgResolutionHours !== null
                                        ? `${kpis.sla.avgResolutionHours} jam`
                                        : '—'}
                                </p>
                            </div>
                        </div>

                        {/* Cell 3: Daily Work Progress */}
                        <div className="flex flex-col justify-between bg-card px-4 py-3.5 sm:px-5 sm:py-4">
                            <div className="flex items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.05em] text-ink-muted uppercase">
                                    <CheckCircle2
                                        strokeWidth={1.75}
                                        className="size-3.5 text-ink-subtle"
                                        aria-hidden="true"
                                    />
                                    Progres Daily Work
                                </span>
                                {canReadDailyWork && (
                                    <Link
                                        href={dailyWorkIndex({ tenant })}
                                        className="text-xs font-semibold text-brand hover:underline"
                                    >
                                        Buka Log
                                    </Link>
                                )}
                            </div>

                            <div className="mt-3">
                                <p className="font-sans text-[26px] leading-none font-bold tracking-[-0.025em] text-ink tabular-nums">
                                    {kpis.dailyWork.completionRate}%
                                </p>
                                <div className="mt-2.5 flex h-1.5 w-full overflow-hidden rounded-[2px] bg-surface-sunken">
                                    {donePct > 0 && (
                                        <div
                                            className="h-full bg-success"
                                            style={{ width: `${donePct}%` }}
                                        />
                                    )}
                                    {inProgPct > 0 && (
                                        <div
                                            className="h-full bg-brand"
                                            style={{ width: `${inProgPct}%` }}
                                        />
                                    )}
                                    {pendingPct > 0 && (
                                        <div
                                            className="h-full bg-border"
                                            style={{ width: `${pendingPct}%` }}
                                        />
                                    )}
                                </div>
                                <p className="mt-2 text-xs text-ink-muted">
                                    {kpis.dailyWork.source === 'daily_works'
                                        ? `${kpis.dailyWork.done}/${kpis.dailyWork.total} terverifikasi hari ini`
                                        : `${kpis.dailyWork.total} tugas rutin terjadwal`}
                                    {(kpis.dailyWork.submitted ?? 0) > 0 && (
                                        <span className="ml-1 font-medium text-warning">
                                            ({kpis.dailyWork.submitted} menunggu verifikasi)
                                        </span>
                                    )}
                                </p>
                            </div>
                        </div>

                        {/* Cell 4: Workforce Capacity */}
                        <div className="flex flex-col justify-between bg-card px-4 py-3.5 sm:px-5 sm:py-4">
                            <div className="flex items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.05em] text-ink-muted uppercase">
                                    <Users
                                        strokeWidth={1.75}
                                        className="size-3.5 text-ink-subtle"
                                        aria-hidden="true"
                                    />
                                    Kapasitas Pelaksana
                                </span>
                                <span className="inline-flex items-center rounded bg-success-subtle px-1.5 py-0.5 text-[10.5px] font-semibold tracking-wide text-success uppercase tabular-nums">
                                    {kpis.workforce.utilizationRate}% Utilisasi
                                </span>
                            </div>

                            <div className="mt-3">
                                <p className="font-sans text-[26px] leading-none font-bold tracking-[-0.025em] text-ink tabular-nums">
                                    {kpis.workforce.activeAssigned}
                                    <span className="ml-1.5 text-sm font-normal text-ink-subtle">
                                        / {kpis.workforce.totalEmployees} Aktif
                                    </span>
                                </p>
                                <p className="mt-2 text-xs text-ink-muted">
                                    {kpis.workforce.standbyEmployees} standby ·{' '}
                                    {kpis.workforce.activeDepartments}{' '}
                                    departemen bergerak
                                </p>
                            </div>
                        </div>
                    </section>
                </div>

                {/* ── 2. CALENDAR (8/12) + EXECUTIVE SUMMARY & DEPARTMENTS (4/12) ── */}
                <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
                    <div className="xl:col-span-8">
                        <WorkOrderCalendar
                            tenant={tenant}
                            calendar={calendar}
                            departmentFilter={selectedDepartment}
                            onClearDepartmentFilter={() =>
                                setSelectedDepartment(null)
                            }
                        />
                    </div>

                    <div className="xl:col-span-4">
                        <ExecutiveSummaryPanel
                            tenant={tenant}
                            actionAlerts={actionAlerts}
                            departmentSummary={departmentSummary}
                            composition={composition}
                            selectedDepartmentId={selectedDepartment?.id ?? null}
                            onToggleDepartment={setSelectedDepartment}
                        />
                    </div>
                </div>

                {/* ── 3. FULL-WIDTH OPERATIONAL TREND (DEFAULT 7H, SWITCHABLE 14H / 30H) ── */}
                <OperationalTrendChart
                    trend={operationalTrend}
                    onChangeDays={handleChangeTrendDays}
                    loading={trendLoading}
                />
            </div>
        </>
    );
}
