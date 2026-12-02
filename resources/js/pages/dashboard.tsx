import { Head, Link, router, usePage } from '@inertiajs/react';
import type { InertiaConfig } from '@inertiajs/core';
import {
    AlertTriangle,
    ArrowRight,
    ArrowUpRight,
    CalendarClock,
    CheckCircle2,
    ChevronLeft,
    ChevronRight,
    ClipboardCheck,
    ClipboardList,
    Clock,
    FileClock,
    FilterX,
    ListChecks,
    MapPin,
    Plus,
    RefreshCw,
    Search,
    ShieldAlert,
    ShieldCheck,
    Users,
    Wrench,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
    WeeklyOperationalTrendChart,
    WorkOrderDistributionChart,
    type DistributionRow,
    type WeeklyTrendPoint,
} from '@/components/dashboard-charts';
import { Button } from '@/components/ui/button';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { useRequiredTenant } from '@/lib/tenant';
import { cn } from '@/lib/utils';
import { dashboard } from '@/routes';
import { index as dailyWorkIndex } from '@/routes/daily-work';
import {
    approvals as workOrdersApprovals,
    assignPage as workOrdersAssignPage,
    create as workOrdersCreate,
    hodReview as workOrdersHodReview,
    index as workOrdersIndex,
    my as workOrdersMy,
    show as workOrdersShow,
    submitResults as workOrdersSubmitResults,
    timeline as workOrdersTimeline,
    verifyPage as workOrdersVerifyPage,
} from '@/routes/work-orders';

type QueueTab = 'all' | 'urgent' | 'in_progress' | 'pending' | 'completed';

type QueueItem = {
    id: string;
    nomor_wo: string;
    title: string;
    location: string | null;
    category: 'accident' | 'owner' | 'normal';
    category_label: string;
    status: string;
    status_label: string;
    progress: number;
    department: { id: string; name: string } | null;
    assignees: { names: string[]; count: number };
    deadline_date: string | null;
    scheduled_date: string | null;
    sla_state:
        | 'on_track'
        | 'due_soon'
        | 'overdue'
        | 'escalated'
        | 'scheduled'
        | 'completed'
        | 'none';
    sla_label: string;
    can_review: boolean;
    can_assign: boolean;
    can_verify: boolean;
    can_submit: boolean;
};

type QueuePaginator = {
    data: QueueItem[];
    current_page: number;
    last_page: number;
    from: number | null;
    to: number | null;
    total: number;
};

type FeedItem = {
    id: string;
    time: string;
    date: string;
    nomor_wo: string;
    work_order_id: string;
    actor: string;
    summary: string;
    tone: 'danger' | 'warning' | 'info' | 'success' | 'neutral';
};

type DepartmentLoadItem = {
    id: string;
    name: string;
    code: string;
    active_wo: number;
    urgent_wo: number;
    assigned_count: number;
    total_employees: number;
    availability_label: string;
    status: 'busy' | 'normal' | 'available';
};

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
            deltaVsYesterday: number;
        };
        dailyWork: {
            completionRate: number;
            done: number;
            inProgress: number;
            pending: number;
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
    queue: {
        filters: {
            tab: QueueTab;
            search: string;
            department_id: string;
            category: string;
        };
        counts: Record<QueueTab, number>;
        items: QueuePaginator;
        departments: { id: string; name: string }[];
    };
    liveFeed: FeedItem[];
    departmentLoad: DepartmentLoadItem[];
    weeklyTrend: WeeklyTrendPoint[];
    distribution: {
        byDepartment: DistributionRow[];
        byCategory: DistributionRow[];
    };
};

const CATEGORY_PILL: Record<
    QueueItem['category'],
    { label: string; className: string }
> = {
    accident: {
        label: 'Kritis · Kecelakaan',
        className: 'bg-[#FEE2E2] text-[#991B1B] ring-1 ring-inset ring-red-200 dark:bg-red-500/20 dark:text-red-300 dark:ring-red-500/30',
    },
    owner: {
        label: 'Tinggi · Owner',
        className: 'bg-[#FEF3C7] text-[#92400E] ring-1 ring-inset ring-amber-200 dark:bg-amber-500/20 dark:text-amber-300 dark:ring-amber-500/30',
    },
    normal: {
        label: 'Normal',
        className: 'bg-[#DBEAFE] text-[#1E40AF] ring-1 ring-inset ring-blue-200 dark:bg-blue-500/20 dark:text-blue-300 dark:ring-blue-500/30',
    },
};

const SLA_STYLES: Record<
    QueueItem['sla_state'],
    { text: string; icon: typeof Clock }
> = {
    escalated: { text: 'text-[#991B1B] font-semibold dark:text-red-400', icon: ShieldAlert },
    overdue: { text: 'text-[#DC2626] font-semibold dark:text-red-400', icon: AlertTriangle },
    due_soon: { text: 'text-[#B45309] font-semibold dark:text-amber-400', icon: Clock },
    on_track: { text: 'text-[#047857] font-medium dark:text-emerald-400', icon: CheckCircle2 },
    scheduled: { text: 'text-[#1D4ED8] font-medium dark:text-blue-400', icon: CalendarClock },
    completed: { text: 'text-[#065F46] font-medium dark:text-emerald-400', icon: CheckCircle2 },
    none: { text: 'text-ink-subtle', icon: Clock },
};

const FEED_DOT: Record<FeedItem['tone'], string> = {
    danger: 'bg-[#EF4444] ring-red-100 dark:ring-red-500/25',
    warning: 'bg-[#F59E0B] ring-amber-100 dark:ring-amber-500/25',
    info: 'bg-[#2563EB] ring-blue-100 dark:ring-blue-500/25',
    success: 'bg-[#10B981] ring-emerald-100 dark:ring-emerald-500/25',
    neutral: 'bg-[#64748B] ring-slate-100 dark:ring-slate-700',
};

const DEPT_STATUS_BADGE: Record<DepartmentLoadItem['status'], string> = {
    busy: 'bg-[#FEE2E2] text-[#991B1B] ring-1 ring-inset ring-red-200 dark:bg-red-500/20 dark:text-red-300 dark:ring-red-500/30',
    available: 'bg-[#D1FAE5] text-[#065F46] ring-1 ring-inset ring-emerald-200 dark:bg-emerald-500/20 dark:text-emerald-300 dark:ring-emerald-500/30',
    normal: 'bg-[#DBEAFE] text-[#1E40AF] ring-1 ring-inset ring-blue-200 dark:bg-blue-500/20 dark:text-blue-300 dark:ring-blue-500/30',
};

function progressBarTone(status: string): string {
    if (status === 'closed') return 'bg-[#10B981]';
    if (status === 'revision' || status === 'rejected_by_dept') return 'bg-[#EF4444]';
    if (status === 'in_progress' || status === 'pending_verify') return 'bg-[#2563EB]';
    if (status === 'waiting_hod' || status === 'pending_dept_approval') return 'bg-[#F59E0B]';
    return 'bg-[#3B82F6]';
}

export default function Dashboard({
    meta,
    kpis,
    queue,
    liveFeed,
    departmentLoad,
    weeklyTrend,
    distribution,
}: DashboardProps) {
    const tenant = useRequiredTenant('dashboard');
    const { auth, tenant: tenantObj } =
        usePage<InertiaConfig['sharedPageProps']>().props;

    const [searchTerm, setSearchTerm] = useState(queue.filters.search);
    const [reloading, setReloading] = useState(false);
    const queueRef = useRef<HTMLElement>(null);
    const isInitialMount = useRef(true);

    const canReadDailyWork = Boolean(auth?.can?.['daily-work.read']);
    const canApproveRequests = Boolean(auth?.can?.['work-order.approve-request']);
    const hasEmployeeLink = auth?.user?.employee_id != null;

    const visitQueue = useCallback(
        (
            overrides: Partial<{
                tab: QueueTab;
                search: string;
                department_id: string;
                category: string;
                page: number;
            }>,
            scrollToQueue = false,
        ) => {
            const next = {
                tab: overrides.tab ?? queue.filters.tab,
                search: overrides.search ?? searchTerm,
                department_id:
                    overrides.department_id !== undefined
                        ? overrides.department_id
                        : queue.filters.department_id,
                category:
                    overrides.category !== undefined
                        ? overrides.category
                        : queue.filters.category,
                page: overrides.page ?? 1,
            };

            const params: Record<string, string | number> = {};
            if (next.tab && next.tab !== 'all') params.tab = next.tab;
            if (next.search.trim() !== '') params.search = next.search.trim();
            if (next.department_id !== '') params.department_id = next.department_id;
            if (next.category !== '') params.category = next.category;
            if (next.page > 1) params.page = next.page;

            router.get(dashboard({ tenant }), params, {
                preserveState: true,
                preserveScroll: !scrollToQueue,
                replace: true,
                only: ['queue'],
                onFinish: () => {
                    if (scrollToQueue) {
                        queueRef.current?.scrollIntoView({
                            behavior: 'smooth',
                            block: 'start',
                        });
                    }
                },
            });
        },
        [queue.filters, searchTerm, tenant],
    );

    // Debounced live search on queue table
    useEffect(() => {
        if (isInitialMount.current) {
            isInitialMount.current = false;
            return;
        }
        const timer = window.setTimeout(() => {
            if (searchTerm !== queue.filters.search) {
                visitQueue({ search: searchTerm, page: 1 });
            }
        }, 320);

        return () => window.clearTimeout(timer);
    }, [searchTerm, queue.filters.search, visitQueue]);

    const handleRefreshAll = () => {
        setReloading(true);
        router.reload({
            onFinish: () => setReloading(false),
        });
    };

    const hasActiveFilters =
        queue.filters.tab !== 'all' ||
        queue.filters.search !== '' ||
        queue.filters.department_id !== '' ||
        queue.filters.category !== '';

    const resetFilters = () => {
        setSearchTerm('');
        visitQueue({
            tab: 'all',
            search: '',
            department_id: '',
            category: '',
            page: 1,
        });
    };

    const dailyTotal = Math.max(1, kpis.dailyWork.total);
    const donePct = kpis.dailyWork.total > 0 ? (kpis.dailyWork.done / dailyTotal) * 100 : 0;
    const inProgPct =
        kpis.dailyWork.total > 0 ? (kpis.dailyWork.inProgress / dailyTotal) * 100 : 0;
    const pendingPct =
        kpis.dailyWork.total > 0 ? Math.max(0, 100 - donePct - inProgPct) : 100;

    const tabs: { key: QueueTab; label: string; count: number }[] = [
        { key: 'all', label: 'Semua Aktif', count: queue.counts.all },
        { key: 'urgent', label: 'Urgent', count: queue.counts.urgent },
        { key: 'in_progress', label: 'Dikerjakan', count: queue.counts.in_progress },
        { key: 'pending', label: 'Menunggu', count: queue.counts.pending },
        { key: 'completed', label: 'Selesai', count: queue.counts.completed },
    ];

    const pageNumbers = (() => {
        const last = queue.items.last_page;
        const curr = queue.items.current_page;
        if (last <= 5) {
            return Array.from({ length: last }, (_, i) => i + 1);
        }
        const start = Math.max(1, Math.min(curr - 1, last - 3));
        return [start, start + 1, start + 2, start + 3].filter((p) => p <= last);
    })();

    return (
        <>
            <Head title="Dashboard Operasional" />

            <div className="space-y-5">
                {/* ── 1. HERO / OPERATIONAL OVERVIEW & 4 KPI CARDS ── */}
                <section className="rounded-xl border border-border bg-card p-5 shadow-card">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                            <div className="flex flex-wrap items-center gap-2.5">
                                <h1 className="text-lg font-bold tracking-tight text-ink sm:text-xl">
                                    Ringkasan Operasional
                                </h1>
                                <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-2.5 py-0.5 text-[11px] font-semibold text-brand-deep dark:text-brand-strong">
                                    <span className="size-1.5 rounded-full bg-brand" />
                                    {tenantObj?.name ?? tenant} · {meta.scope_label}
                                </span>
                            </div>
                            <p className="mt-1 text-xs text-ink-subtle">
                                Pemantauan Work Order & Daily Work · {meta.date_label} ·{' '}
                                <span className="font-mono font-medium text-ink-muted">
                                    {meta.time_label}
                                </span>
                            </p>
                        </div>

                        <div className="flex items-center gap-2">
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={handleRefreshAll}
                                className="h-8.5 gap-1.5 text-xs"
                            >
                                <RefreshCw
                                    className={cn('size-3.5', reloading && 'animate-spin')}
                                    aria-hidden="true"
                                />
                                Muat Ulang
                            </Button>
                            <Link
                                href={workOrdersCreate({ tenant })}
                                className="inline-flex h-8.5 items-center gap-1.5 rounded-lg bg-[#1E3A8A] px-3 text-xs font-semibold text-white shadow-xs hover:bg-[#1D4ED8] md:hidden"
                            >
                                <Plus className="size-3.5" aria-hidden="true" />
                                Buat WO
                            </Link>
                        </div>
                    </div>

                    {/* 4 Clickable Quick-Filter KPI Cards */}
                    <div className="mt-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
                        {/* KPI 1: Total Active Work Orders */}
                        <div
                            role="button"
                            tabIndex={0}
                            onClick={() => visitQueue({ tab: 'all', page: 1 }, true)}
                            onKeyDown={(e) =>
                                e.key === 'Enter' && visitQueue({ tab: 'all', page: 1 }, true)
                            }
                            className="group flex cursor-pointer flex-col justify-between rounded-xl border border-border bg-surface-raised/60 p-4 transition-all hover:border-brand/40 hover:bg-card hover:shadow-raised"
                        >
                            <div className="flex items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted">
                                    <ClipboardList className="size-4 text-brand" aria-hidden="true" />
                                    Total Work Order Aktif
                                </span>
                                <span
                                    className={cn(
                                        'inline-flex items-center rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums',
                                        kpis.activeOrders.deltaVsYesterday > 0
                                            ? 'bg-info-subtle text-info'
                                            : kpis.activeOrders.deltaVsYesterday < 0
                                              ? 'bg-success-subtle text-success'
                                              : 'bg-surface-sunken text-ink-muted',
                                    )}
                                >
                                    {kpis.activeOrders.deltaVsYesterday > 0
                                        ? `+${kpis.activeOrders.deltaVsYesterday}`
                                        : kpis.activeOrders.deltaVsYesterday}{' '}
                                    vs kemarin
                                </span>
                            </div>

                            <div className="mt-3">
                                <p className="text-3xl font-bold tracking-tight text-ink tabular-nums">
                                    {kpis.activeOrders.total}
                                </p>
                                <p className="mt-1 text-xs text-ink-muted">
                                    <span className="font-semibold text-[#991B1B] dark:text-red-400">
                                        {kpis.activeOrders.accident} Kritis
                                    </span>{' '}
                                    ·{' '}
                                    <span className="font-semibold text-[#92400E] dark:text-amber-400">
                                        {kpis.activeOrders.owner} Owner
                                    </span>{' '}
                                    · {kpis.activeOrders.normal} Normal
                                </p>
                            </div>

                            <div className="mt-3 flex items-center justify-between border-t border-border/70 pt-2.5 text-xs">
                                <Link
                                    href={workOrdersIndex({ tenant })}
                                    onClick={(e) => e.stopPropagation()}
                                    className="inline-flex items-center gap-1 font-semibold text-brand hover:text-brand-hover"
                                >
                                    Lihat Semua
                                    <ArrowUpRight className="size-3.5" aria-hidden="true" />
                                </Link>
                                {kpis.activeOrders.accident + kpis.activeOrders.owner > 0 && (
                                    <button
                                        type="button"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            visitQueue({ tab: 'urgent', page: 1 }, true);
                                        }}
                                        className="cursor-pointer font-semibold text-[#991B1B] hover:underline dark:text-red-400"
                                    >
                                        Filter Urgent →
                                    </button>
                                )}
                            </div>
                        </div>

                        {/* KPI 2: Daily Work Progress */}
                        <div className="flex flex-col justify-between rounded-xl border border-border bg-surface-raised/60 p-4 transition-all hover:border-brand/40 hover:bg-card hover:shadow-raised">
                            <div className="flex items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted">
                                    <CheckCircle2 className="size-4 text-[#2563EB]" aria-hidden="true" />
                                    Progres Daily Work
                                </span>
                                {canReadDailyWork && (
                                    <Link
                                        href={dailyWorkIndex({ tenant })}
                                        className="text-xs font-semibold text-brand hover:text-brand-hover"
                                    >
                                        Buka Log
                                    </Link>
                                )}
                            </div>

                            <div className="mt-3">
                                <p className="text-3xl font-bold tracking-tight text-ink tabular-nums">
                                    {kpis.dailyWork.completionRate}%
                                </p>
                                <p className="mt-1 text-xs text-ink-muted">
                                    {kpis.dailyWork.source === 'daily_works'
                                        ? `${kpis.dailyWork.done} dari ${kpis.dailyWork.total} tugas harian selesai`
                                        : `${kpis.dailyWork.total} tugas rutin terjadwal hari ini`}
                                </p>
                            </div>

                            <div className="mt-3 space-y-2">
                                <div className="flex h-2 w-full overflow-hidden rounded-full bg-surface-sunken">
                                    {donePct > 0 && (
                                        <div
                                            className="h-full bg-[#10B981]"
                                            style={{ width: `${donePct}%` }}
                                        />
                                    )}
                                    {inProgPct > 0 && (
                                        <div
                                            className="h-full bg-[#2563EB]"
                                            style={{ width: `${inProgPct}%` }}
                                        />
                                    )}
                                    {pendingPct > 0 && (
                                        <div
                                            className="h-full bg-slate-300 dark:bg-slate-600"
                                            style={{ width: `${pendingPct}%` }}
                                        />
                                    )}
                                </div>
                                <div className="flex items-center gap-3 text-[11px] text-ink-subtle">
                                    <span className="inline-flex items-center gap-1">
                                        <span className="size-2 rounded-full bg-[#10B981]" />
                                        Selesai ({kpis.dailyWork.done})
                                    </span>
                                    <span className="inline-flex items-center gap-1">
                                        <span className="size-2 rounded-full bg-[#2563EB]" />
                                        Proses ({kpis.dailyWork.inProgress})
                                    </span>
                                    <span className="inline-flex items-center gap-1">
                                        <span className="size-2 rounded-full bg-slate-300 dark:bg-slate-600" />
                                        Belum ({kpis.dailyWork.pending})
                                    </span>
                                </div>
                            </div>
                        </div>

                        {/* KPI 3: Workforce / Active Assignees */}
                        <div
                            role="button"
                            tabIndex={0}
                            onClick={() => visitQueue({ tab: 'in_progress', page: 1 }, true)}
                            onKeyDown={(e) =>
                                e.key === 'Enter' &&
                                visitQueue({ tab: 'in_progress', page: 1 }, true)
                            }
                            className="flex cursor-pointer flex-col justify-between rounded-xl border border-border bg-surface-raised/60 p-4 transition-all hover:border-brand/40 hover:bg-card hover:shadow-raised"
                        >
                            <div className="flex items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted">
                                    <Users className="size-4 text-[#1E3A8A] dark:text-[#60A5FA]" aria-hidden="true" />
                                    Pelaksana Ditugaskan
                                </span>
                                <span className="inline-flex items-center rounded-full bg-success-subtle px-2 py-0.5 font-mono text-[11px] font-semibold text-success tabular-nums">
                                    {kpis.workforce.utilizationRate}% Utilisasi
                                </span>
                            </div>

                            <div className="mt-3">
                                <p className="text-3xl font-bold tracking-tight text-ink tabular-nums">
                                    {kpis.workforce.activeAssigned}{' '}
                                    <span className="text-lg font-semibold text-ink-subtle">
                                        / {kpis.workforce.totalEmployees} Aktif
                                    </span>
                                </p>
                                <p className="mt-1 text-xs text-ink-muted">
                                    {kpis.workforce.standbyEmployees} tersedia ·{' '}
                                    {kpis.workforce.activeDepartments} departemen bergerak
                                </p>
                            </div>

                            <div className="mt-3 border-t border-border/70 pt-2.5 text-xs text-ink-subtle">
                                Klik untuk melihat antrian yang sedang dikerjakan
                            </div>
                        </div>

                        {/* KPI 4: SLA Compliance */}
                        <div className="flex flex-col justify-between rounded-xl border border-border bg-surface-raised/60 p-4 transition-all hover:border-brand/40 hover:bg-card hover:shadow-raised">
                            <div className="flex items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted">
                                    <ShieldCheck className="size-4 text-[#10B981]" aria-hidden="true" />
                                    Kepatuhan SLA
                                </span>
                                <span
                                    className={cn(
                                        'inline-flex items-center rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums',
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
                                <p className="text-3xl font-bold tracking-tight text-ink tabular-nums">
                                    {kpis.sla.complianceRate.toFixed(1)}%
                                </p>
                                <p className="mt-1 text-xs text-ink-muted">
                                    Rata-rata selesai:{' '}
                                    <span className="font-mono font-semibold text-ink">
                                        {kpis.sla.avgResolutionHours !== null
                                            ? `${kpis.sla.avgResolutionHours} jam`
                                            : '—'}
                                    </span>
                                </p>
                            </div>

                            <div className="mt-3 flex items-center justify-between border-t border-border/70 pt-2.5 text-xs">
                                <span className="text-ink-subtle">
                                    Target: {kpis.sla.targetRate}%
                                </span>
                                {kpis.sla.escalatedCount > 0 ? (
                                    <span className="font-semibold text-[#991B1B] dark:text-red-400">
                                        {kpis.sla.escalatedCount} melewati SLA
                                    </span>
                                ) : (
                                    <span className="font-semibold text-success">
                                        0 keterlambatan aktif
                                    </span>
                                )}
                            </div>
                        </div>
                    </div>
                </section>

                {/* ── 2. MIDDLE WORKSPACE: SPLIT 68% WORK QUEUE / 32% LIVE FEED & DISPATCH ── */}
                <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
                    {/* LEFT PANEL (~68%): Work Orders & Tasks Queue */}
                    <section
                        ref={queueRef}
                        className="flex flex-col rounded-xl border border-border bg-card shadow-card xl:col-span-8"
                    >
                        <div className="border-b border-border p-5 pb-4">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                                <div>
                                    <h2 className="text-base font-bold text-ink">
                                        Antrian Work Order & Tugas Aktif
                                    </h2>
                                    <p className="mt-0.5 text-xs text-ink-subtle">
                                        Diurutkan berdasarkan urgensi kategori dan kedekatan tenggat SLA.
                                    </p>
                                </div>

                                <Link
                                    href={workOrdersIndex({ tenant })}
                                    className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:text-brand-hover"
                                >
                                    Buka Daftar Lengkap
                                    <ArrowUpRight className="size-3.5" aria-hidden="true" />
                                </Link>
                            </div>

                            {/* Filter & Control Bar */}
                            <div className="mt-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                                {/* Segmented Status Tabs */}
                                <div className="flex items-center gap-1 overflow-x-auto rounded-lg border border-border bg-surface-sunken p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                                    {tabs.map((tab) => {
                                        const active = queue.filters.tab === tab.key;
                                        return (
                                            <button
                                                key={tab.key}
                                                type="button"
                                                onClick={() =>
                                                    visitQueue({ tab: tab.key, page: 1 })
                                                }
                                                className={cn(
                                                    'inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors',
                                                    active
                                                        ? 'bg-card font-semibold text-brand-deep shadow-2xs dark:text-brand-strong'
                                                        : 'text-ink-muted hover:text-ink',
                                                )}
                                            >
                                                <span>{tab.label}</span>
                                                <span
                                                    className={cn(
                                                        'rounded-full px-1.5 py-0.2 font-mono text-[10px] font-semibold tabular-nums',
                                                        active
                                                            ? 'bg-brand-soft text-brand-deep dark:text-brand-strong'
                                                            : 'bg-card/70 text-ink-subtle',
                                                    )}
                                                >
                                                    {tab.count}
                                                </span>
                                            </button>
                                        );
                                    })}
                                </div>

                                {/* Search + Department + Category Filters */}
                                <div className="flex flex-wrap items-center gap-2">
                                    <div className="relative min-w-[170px] flex-1 sm:flex-initial">
                                        <Search
                                            className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-ink-subtle"
                                            aria-hidden="true"
                                        />
                                        <input
                                            type="search"
                                            value={searchTerm}
                                            onChange={(e) => setSearchTerm(e.target.value)}
                                            placeholder="Cari WO#, judul..."
                                            className="h-8.5 w-full rounded-lg border border-border bg-surface-raised pr-2.5 pl-8 text-xs text-ink placeholder:text-ink-subtle focus:border-brand focus:bg-card focus:ring-2 focus:ring-brand/25 focus:outline-none sm:w-44"
                                        />
                                    </div>

                                    <Select
                                        value={queue.filters.department_id || '__all__'}
                                        onValueChange={(val) =>
                                            visitQueue({
                                                department_id: val === '__all__' ? '' : val,
                                                page: 1,
                                            })
                                        }
                                    >
                                        <SelectTrigger className="h-8.5 w-[145px] rounded-lg border-border bg-card text-xs">
                                            <SelectValue placeholder="Departemen" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="__all__">Semua Departemen</SelectItem>
                                            {queue.departments.map((dept) => (
                                                <SelectItem key={dept.id} value={dept.id}>
                                                    {dept.name}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>

                                    <Select
                                        value={queue.filters.category || '__all__'}
                                        onValueChange={(val) =>
                                            visitQueue({
                                                category: val === '__all__' ? '' : val,
                                                page: 1,
                                            })
                                        }
                                    >
                                        <SelectTrigger className="h-8.5 w-[132px] rounded-lg border-border bg-card text-xs">
                                            <SelectValue placeholder="Prioritas" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="__all__">Semua Prioritas</SelectItem>
                                            <SelectItem value="accident">Kritis · Kecelakaan</SelectItem>
                                            <SelectItem value="owner">Tinggi · Owner</SelectItem>
                                            <SelectItem value="normal">Normal</SelectItem>
                                        </SelectContent>
                                    </Select>

                                    {hasActiveFilters && (
                                        <button
                                            type="button"
                                            onClick={resetFilters}
                                            title="Reset semua filter"
                                            className="inline-flex h-8.5 cursor-pointer items-center gap-1 rounded-lg border border-border bg-card px-2.5 text-xs font-medium text-ink-muted hover:bg-surface-sunken hover:text-ink"
                                        >
                                            <FilterX className="size-3.5" aria-hidden="true" />
                                            Reset
                                        </button>
                                    )}
                                </div>
                            </div>
                        </div>

                        {/* Data-Dense Table */}
                        <div className="overflow-x-auto">
                            <table className="w-full border-collapse text-left text-xs">
                                <thead>
                                    <tr className="border-b border-border bg-surface-raised/80 text-[11px] font-semibold tracking-wide text-ink-subtle uppercase">
                                        <th className="py-3 pr-3 pl-5 whitespace-nowrap">No. WO</th>
                                        <th className="px-3 py-3 whitespace-nowrap">Prioritas</th>
                                        <th className="px-3 py-3">Deskripsi & Lokasi</th>
                                        <th className="px-3 py-3 whitespace-nowrap">Pelaksana</th>
                                        <th className="px-3 py-3 whitespace-nowrap">Progres</th>
                                        <th className="px-3 py-3 whitespace-nowrap">SLA / Tenggat</th>
                                        <th className="py-3 pr-5 pl-3 text-right whitespace-nowrap">
                                            Aksi Cepat
                                        </th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-border/80">
                                    {queue.items.data.length === 0 ? (
                                        <tr>
                                            <td colSpan={7} className="px-5 py-12 text-center">
                                                <ClipboardList className="mx-auto size-8 text-ink-subtle/60" />
                                                <p className="mt-2 text-sm font-semibold text-ink">
                                                    Tidak ada Work Order pada filter ini
                                                </p>
                                                <p className="mt-1 text-xs text-ink-subtle">
                                                    Coba ubah tab status, kata kunci pencarian, atau buat Work Order baru.
                                                </p>
                                                <div className="mt-3 flex items-center justify-center gap-2">
                                                    {hasActiveFilters && (
                                                        <Button
                                                            type="button"
                                                            variant="outline"
                                                            size="sm"
                                                            onClick={resetFilters}
                                                            className="h-8 text-xs"
                                                        >
                                                            Reset Filter
                                                        </Button>
                                                    )}
                                                    <Button asChild size="sm" className="h-8 text-xs">
                                                        <Link href={workOrdersCreate({ tenant })}>
                                                            <Plus className="size-3.5" />
                                                            Buat Work Order
                                                        </Link>
                                                    </Button>
                                                </div>
                                            </td>
                                        </tr>
                                    ) : (
                                        queue.items.data.map((wo) => {
                                            const cat = CATEGORY_PILL[wo.category];
                                            const sla = SLA_STYLES[wo.sla_state];
                                            const SlaIcon = sla.icon;

                                            const primaryAction = wo.can_review
                                                ? {
                                                      label: 'Review',
                                                      href: workOrdersHodReview({
                                                          tenant,
                                                          work_order: wo.id,
                                                      }),
                                                  }
                                                : wo.can_assign
                                                  ? {
                                                        label: 'Tugaskan',
                                                        href: workOrdersAssignPage({
                                                            tenant,
                                                            work_order: wo.id,
                                                        }),
                                                    }
                                                  : wo.can_verify
                                                    ? {
                                                          label: 'Verifikasi',
                                                          href: workOrdersVerifyPage({
                                                              tenant,
                                                              work_order: wo.id,
                                                          }),
                                                      }
                                                    : wo.can_submit
                                                      ? {
                                                            label: 'Kerjakan',
                                                            href: workOrdersSubmitResults({
                                                                tenant,
                                                                work_order: wo.id,
                                                            }),
                                                        }
                                                      : null;

                                            return (
                                                <tr
                                                    key={wo.id}
                                                    className="transition-colors hover:bg-surface-raised/80"
                                                >
                                                    {/* WO # */}
                                                    <td className="py-3.5 pr-3 pl-5 align-middle whitespace-nowrap">
                                                        <Link
                                                            href={workOrdersShow({
                                                                tenant,
                                                                workOrder: wo.id,
                                                            })}
                                                            className="font-mono text-xs font-semibold text-brand-deep hover:text-brand hover:underline dark:text-brand-strong"
                                                        >
                                                            {wo.nomor_wo}
                                                        </Link>
                                                    </td>

                                                    {/* Category / Priority */}
                                                    <td className="px-3 py-3.5 align-middle whitespace-nowrap">
                                                        <span
                                                            className={cn(
                                                                'inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap',
                                                                cat.className,
                                                            )}
                                                        >
                                                            {cat.label}
                                                        </span>
                                                    </td>

                                                    {/* Description + Location/Dept */}
                                                    <td className="max-w-[260px] px-3 py-3.5 align-middle">
                                                        <Link
                                                            href={workOrdersShow({
                                                                tenant,
                                                                workOrder: wo.id,
                                                            })}
                                                            className="block truncate font-semibold text-ink hover:text-brand"
                                                            title={wo.title}
                                                        >
                                                            {wo.title}
                                                        </Link>
                                                        <p className="mt-0.5 flex items-center gap-1.5 truncate text-[11px] text-ink-subtle">
                                                            {wo.department && (
                                                                <span className="truncate font-medium text-ink-muted">
                                                                    {wo.department.name}
                                                                </span>
                                                            )}
                                                            {wo.department && wo.location && (
                                                                <span>·</span>
                                                            )}
                                                            {wo.location && (
                                                                <span className="inline-flex items-center gap-0.5 truncate">
                                                                    <MapPin className="size-3 shrink-0" />
                                                                    {wo.location}
                                                                </span>
                                                            )}
                                                        </p>
                                                    </td>

                                                    {/* Assigned to */}
                                                    <td className="px-3 py-3.5 align-middle whitespace-nowrap">
                                                        {wo.assignees.count > 0 ? (
                                                            <div className="flex items-center gap-1.5">
                                                                <span className="max-w-[125px] truncate font-medium text-ink">
                                                                    {wo.assignees.names[0] ??
                                                                        `${wo.assignees.count} Pelaksana`}
                                                                </span>
                                                                {wo.assignees.count > 1 && (
                                                                    <span className="rounded bg-surface-sunken px-1.5 py-0.5 font-mono text-[10px] font-semibold text-ink-muted">
                                                                        +{wo.assignees.count - 1}
                                                                    </span>
                                                                )}
                                                            </div>
                                                        ) : (
                                                            <span className="text-ink-subtle italic">
                                                                Belum ditugaskan
                                                            </span>
                                                        )}
                                                    </td>

                                                    {/* Status & Progress Bar */}
                                                    <td className="min-w-[138px] px-3 py-3.5 align-middle">
                                                        <div className="flex items-center justify-between gap-2 text-[11px]">
                                                            <span className="truncate font-medium text-ink">
                                                                {wo.status_label}
                                                            </span>
                                                            <span className="font-mono text-[10px] font-semibold text-ink-subtle tabular-nums">
                                                                {wo.progress}%
                                                            </span>
                                                        </div>
                                                        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-surface-sunken">
                                                            <div
                                                                className={cn(
                                                                    'h-full rounded-full transition-all',
                                                                    progressBarTone(wo.status),
                                                                )}
                                                                style={{ width: `${wo.progress}%` }}
                                                            />
                                                        </div>
                                                    </td>

                                                    {/* SLA Timer */}
                                                    <td className="px-3 py-3.5 align-middle whitespace-nowrap">
                                                        <span
                                                            className={cn(
                                                                'inline-flex items-center gap-1.5 text-xs',
                                                                sla.text,
                                                            )}
                                                        >
                                                            <SlaIcon
                                                                className="size-3.5 shrink-0"
                                                                aria-hidden="true"
                                                            />
                                                            {wo.sla_label}
                                                        </span>
                                                    </td>

                                                    {/* Quick Actions */}
                                                    <td className="py-3.5 pr-5 pl-3 text-right align-middle whitespace-nowrap">
                                                        <div className="inline-flex items-center justify-end gap-1.5">
                                                            {primaryAction && (
                                                                <Link
                                                                    href={primaryAction.href}
                                                                    className="inline-flex h-7 items-center rounded-md border border-brand/30 bg-brand-soft px-2.5 text-[11px] font-semibold text-brand-deep transition-colors hover:bg-brand hover:text-white dark:text-brand-strong"
                                                                >
                                                                    {primaryAction.label}
                                                                </Link>
                                                            )}
                                                            <Link
                                                                href={workOrdersShow({
                                                                    tenant,
                                                                    workOrder: wo.id,
                                                                })}
                                                                className="inline-flex h-7 items-center rounded-md border border-border bg-card px-2.5 text-[11px] font-medium text-ink transition-colors hover:border-border-strong hover:bg-surface-sunken"
                                                            >
                                                                Detail
                                                            </Link>
                                                        </div>
                                                    </td>
                                                </tr>
                                            );
                                        })
                                    )}
                                </tbody>
                            </table>
                        </div>

                        {/* Pagination Footer */}
                        <div className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-3 text-xs text-ink-subtle">
                            <span>
                                {queue.items.total > 0
                                    ? `Menampilkan ${queue.items.from}–${queue.items.to} dari ${queue.items.total} Work Order · Halaman ${queue.items.current_page} dari ${queue.items.last_page}`
                                    : 'Menampilkan 0 Work Order'}
                            </span>

                            {queue.items.last_page > 1 && (
                                <div className="flex items-center gap-1">
                                    <button
                                        type="button"
                                        disabled={queue.items.current_page <= 1}
                                        onClick={() =>
                                            visitQueue({
                                                page: queue.items.current_page - 1,
                                            })
                                        }
                                        aria-label="Halaman sebelumnya"
                                        className="inline-flex size-7.5 cursor-pointer items-center justify-center rounded-md border border-border bg-card text-ink-muted hover:bg-surface-sunken disabled:cursor-not-allowed disabled:opacity-40"
                                    >
                                        <ChevronLeft className="size-3.5" />
                                    </button>
                                    {pageNumbers.map((pageNum) => (
                                        <button
                                            key={pageNum}
                                            type="button"
                                            onClick={() => visitQueue({ page: pageNum })}
                                            className={cn(
                                                'inline-flex h-7.5 min-w-7.5 cursor-pointer items-center justify-center rounded-md border px-2 font-mono text-xs font-semibold tabular-nums transition-colors',
                                                pageNum === queue.items.current_page
                                                    ? 'border-brand bg-brand text-white'
                                                    : 'border-border bg-card text-ink-muted hover:bg-surface-sunken',
                                            )}
                                        >
                                            {pageNum}
                                        </button>
                                    ))}
                                    <button
                                        type="button"
                                        disabled={
                                            queue.items.current_page >= queue.items.last_page
                                        }
                                        onClick={() =>
                                            visitQueue({
                                                page: queue.items.current_page + 1,
                                            })
                                        }
                                        aria-label="Halaman berikutnya"
                                        className="inline-flex size-7.5 cursor-pointer items-center justify-center rounded-md border border-border bg-card text-ink-muted hover:bg-surface-sunken disabled:cursor-not-allowed disabled:opacity-40"
                                    >
                                        <ChevronRight className="size-3.5" />
                                    </button>
                                </div>
                            )}
                        </div>
                    </section>

                    {/* RIGHT PANEL (~32%): Live Activity Feed + Department Dispatch + Quick Links */}
                    <aside className="flex flex-col gap-5 xl:col-span-4">
                        <div className="flex flex-1 flex-col rounded-xl border border-border bg-card p-5 shadow-card">
                            <h2 className="text-base font-bold text-ink">
                                Aktivitas Langsung & Status Departemen
                            </h2>

                            {/* Card 1: Live Activity Feed */}
                            <div className="mt-4">
                                <div className="flex items-center justify-between">
                                    <h3 className="text-xs font-semibold tracking-wide text-ink-muted uppercase">
                                        Jejak Eksekusi Terbaru
                                    </h3>
                                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                                        <span className="size-1.5 rounded-full bg-emerald-500" />
                                        Langsung
                                    </span>
                                </div>

                                {liveFeed.length === 0 ? (
                                    <p className="mt-3 rounded-lg border border-dashed border-border p-3 text-xs text-ink-subtle">
                                        Belum ada aktivitas terbaru pada Work Order cabang ini.
                                    </p>
                                ) : (
                                    <ol className="relative mt-3 space-y-3 border-l border-border pl-4">
                                        {liveFeed.map((event) => (
                                            <li key={event.id} className="relative text-xs">
                                                <span
                                                    aria-hidden="true"
                                                    className={cn(
                                                        'absolute top-1 -left-[21px] size-2.5 rounded-full ring-4',
                                                        FEED_DOT[event.tone],
                                                    )}
                                                />
                                                <div className="flex items-center justify-between gap-2">
                                                    <Link
                                                        href={workOrdersShow({
                                                            tenant,
                                                            workOrder: event.work_order_id,
                                                        })}
                                                        className="font-mono text-[11px] font-semibold text-brand-deep hover:text-brand hover:underline dark:text-brand-strong"
                                                    >
                                                        {event.nomor_wo}
                                                    </Link>
                                                    <span className="shrink-0 font-mono text-[11px] text-ink-subtle tabular-nums">
                                                        {event.date === 'Hari ini'
                                                            ? event.time
                                                            : `${event.date}, ${event.time}`}
                                                    </span>
                                                </div>
                                                <p className="mt-0.5 leading-snug text-ink-muted">
                                                    {event.summary}
                                                </p>
                                            </li>
                                        ))}
                                    </ol>
                                )}
                            </div>

                            {/* Card 2: Department Availability & Dispatch Board */}
                            <div className="mt-5 border-t border-border pt-4">
                                <div className="flex items-center justify-between">
                                    <h3 className="text-xs font-semibold tracking-wide text-ink-muted uppercase">
                                        Beban & Kesiapan Departemen
                                    </h3>
                                    <span className="text-[11px] text-ink-subtle">
                                        Klik untuk filter
                                    </span>
                                </div>

                                {departmentLoad.length === 0 ? (
                                    <p className="mt-3 text-xs text-ink-subtle">
                                        Belum ada data departemen aktif.
                                    </p>
                                ) : (
                                    <div className="mt-2.5 space-y-2">
                                        {departmentLoad.map((dept) => {
                                            const selected =
                                                queue.filters.department_id === dept.id;
                                            return (
                                                <button
                                                    key={dept.id}
                                                    type="button"
                                                    onClick={() =>
                                                        visitQueue(
                                                            {
                                                                department_id: selected
                                                                    ? ''
                                                                    : dept.id,
                                                                page: 1,
                                                            },
                                                            true,
                                                        )
                                                    }
                                                    className={cn(
                                                        'flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs transition-colors',
                                                        selected
                                                            ? 'border-brand bg-brand-soft'
                                                            : 'border-border/80 bg-surface-raised/60 hover:border-border-strong hover:bg-surface-sunken/70',
                                                    )}
                                                >
                                                    <div className="flex min-w-0 items-center gap-2">
                                                        <Users
                                                            className="size-3.5 shrink-0 text-ink-subtle"
                                                            aria-hidden="true"
                                                        />
                                                        <div className="min-w-0">
                                                            <p className="truncate font-semibold text-ink">
                                                                {dept.name}
                                                            </p>
                                                            <p className="font-mono text-[11px] text-ink-subtle tabular-nums">
                                                                {dept.assigned_count}/
                                                                {dept.total_employees} bertugas ·{' '}
                                                                {dept.active_wo} WO
                                                            </p>
                                                        </div>
                                                    </div>
                                                    <span
                                                        className={cn(
                                                            'shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap',
                                                            DEPT_STATUS_BADGE[dept.status],
                                                        )}
                                                    >
                                                        {dept.availability_label}
                                                    </span>
                                                </button>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>

                            {/* Card 3: Quick Links & Useful Shortcuts */}
                            <div className="mt-5 border-t border-border pt-4">
                                <h3 className="text-xs font-semibold tracking-wide text-ink-muted uppercase">
                                    Pintasan Cepat
                                </h3>
                                <div className="mt-2.5 space-y-1">
                                    <Link
                                        href={workOrdersTimeline({ tenant })}
                                        className="group flex items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium text-ink-muted transition-colors hover:bg-surface-sunken hover:text-ink"
                                    >
                                        <span className="inline-flex items-center gap-2">
                                            <CalendarClock className="size-4 text-brand" />
                                            Lihat Jadwal WO (Timeline)
                                        </span>
                                        <ArrowRight className="size-3.5 text-ink-subtle transition-transform group-hover:translate-x-0.5" />
                                    </Link>

                                    {canReadDailyWork && (
                                        <Link
                                            href={dailyWorkIndex({ tenant })}
                                            className="group flex items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium text-ink-muted transition-colors hover:bg-surface-sunken hover:text-ink"
                                        >
                                            <span className="inline-flex items-center gap-2">
                                                <ListChecks className="size-4 text-[#10B981]" />
                                                Catat Daily Work Hari Ini
                                            </span>
                                            <ArrowRight className="size-3.5 text-ink-subtle transition-transform group-hover:translate-x-0.5" />
                                        </Link>
                                    )}

                                    {canApproveRequests ? (
                                        <Link
                                            href={workOrdersApprovals({ tenant })}
                                            className="group flex items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium text-ink-muted transition-colors hover:bg-surface-sunken hover:text-ink"
                                        >
                                            <span className="inline-flex items-center gap-2">
                                                <FileClock className="size-4 text-[#F59E0B]" />
                                                Buka Approval Permintaan
                                            </span>
                                            <ArrowRight className="size-3.5 text-ink-subtle transition-transform group-hover:translate-x-0.5" />
                                        </Link>
                                    ) : hasEmployeeLink ? (
                                        <Link
                                            href={workOrdersMy({ tenant })}
                                            className="group flex items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium text-ink-muted transition-colors hover:bg-surface-sunken hover:text-ink"
                                        >
                                            <span className="inline-flex items-center gap-2">
                                                <Wrench className="size-4 text-[#2563EB]" />
                                                Buka Tugasan Saya
                                            </span>
                                            <ArrowRight className="size-3.5 text-ink-subtle transition-transform group-hover:translate-x-0.5" />
                                        </Link>
                                    ) : null}

                                    <button
                                        type="button"
                                        onClick={() =>
                                            visitQueue({ tab: 'urgent', page: 1 }, true)
                                        }
                                        className="group flex w-full cursor-pointer items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs font-medium text-ink-muted transition-colors hover:bg-surface-sunken hover:text-ink"
                                    >
                                        <span className="inline-flex items-center gap-2">
                                            <ClipboardCheck className="size-4 text-[#EF4444]" />
                                            Tinjau Antrian Urgent & SLA
                                        </span>
                                        <ArrowRight className="size-3.5 text-ink-subtle transition-transform group-hover:translate-x-0.5" />
                                    </button>
                                </div>
                            </div>
                        </div>
                    </aside>
                </div>

                {/* ── 3. BOTTOM ANALYTICS ROW (60% WEEKLY TREND / 40% DISTRIBUTION) ── */}
                <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                    <div className="lg:col-span-7">
                        <WeeklyOperationalTrendChart data={weeklyTrend} />
                    </div>
                    <div className="lg:col-span-5">
                        <WorkOrderDistributionChart
                            byDepartment={distribution.byDepartment}
                            byCategory={distribution.byCategory}
                            onSelectDepartment={(deptId) =>
                                visitQueue({ department_id: deptId, page: 1 }, true)
                            }
                        />
                    </div>
                </div>
            </div>
        </>
    );
}

