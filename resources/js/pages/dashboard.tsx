import { Head, Link, router, usePage } from '@inertiajs/react';
import type { InertiaConfig } from '@inertiajs/core';
import {
    AlertTriangle,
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
    Plus,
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
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table';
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
        label: 'Kritis',
        className: 'bg-[#FEE2E2] text-[#991B1B] dark:bg-red-500/20 dark:text-red-300',
    },
    owner: {
        label: 'Tinggi',
        className: 'bg-[#FEF3C7] text-[#92400E] dark:bg-amber-500/20 dark:text-amber-300',
    },
    normal: {
        label: 'Normal',
        className: 'bg-[#EFF6FF] text-[#1E40AF] dark:bg-blue-500/20 dark:text-blue-300',
    },
};

function statusPillClass(status: string): string {
    switch (status) {
        case 'assigned':
            return 'bg-blue-50 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300';
        case 'scheduled':
        case 'hod_approved':
            return 'bg-sky-50 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300';
        case 'pending_verify':
            return 'bg-amber-50 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300';
        case 'closed':
            return 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300';
        case 'revision':
        case 'rejected_by_dept':
            return 'bg-red-50 text-red-700 dark:bg-red-500/20 dark:text-red-300';
        default:
            return 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300';
    }
}

const SLA_STYLES: Record<
    QueueItem['sla_state'],
    { text: string; icon: typeof Clock }
> = {
    escalated: { text: 'text-[#B91C1C] font-medium dark:text-red-400', icon: ShieldAlert },
    overdue: { text: 'text-[#B91C1C] font-medium dark:text-red-400', icon: AlertTriangle },
    due_soon: { text: 'text-[#B45309] font-normal dark:text-amber-400', icon: Clock },
    on_track: { text: 'text-[#047857] font-normal dark:text-emerald-400', icon: CheckCircle2 },
    scheduled: { text: 'text-[#1D4ED8] font-normal dark:text-blue-400', icon: CalendarClock },
    completed: { text: 'text-[#047857] font-normal dark:text-emerald-400', icon: CheckCircle2 },
    none: { text: 'text-ink-subtle font-normal', icon: Clock },
};

const DEPT_STATUS_BADGE: Record<DepartmentLoadItem['status'], string> = {
    busy: 'bg-[#FEE2E2] text-[#991B1B] dark:bg-red-500/20 dark:text-red-300',
    available: 'bg-[#D1FAE5] text-[#065F46] dark:bg-emerald-500/20 dark:text-emerald-300',
    normal: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
};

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
    const { auth } = usePage<InertiaConfig['sharedPageProps']>().props;

    const [searchTerm, setSearchTerm] = useState(queue.filters.search);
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
        { key: 'all', label: 'Semua', count: queue.counts.all },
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
                {/* ── 1. OPERATIONS OVERVIEW CARD + 4 MINIMAL KPI CARDS ── */}
                <section className="rounded-xl border border-border bg-card p-5 shadow-card">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                            <h1 className="text-[15px] font-semibold text-ink">
                                Ringkasan Operasional
                            </h1>
                            <p className="mt-0.5 text-xs font-normal text-ink-muted">
                                Ringkasan Operasional · {meta.date_label}
                            </p>
                        </div>

                        <Link
                            href={workOrdersCreate({ tenant })}
                            className="inline-flex h-8.5 items-center gap-1.5 rounded-lg bg-[#1E3A8A] px-3 text-xs font-medium text-white transition-colors hover:bg-[#1D4ED8] md:hidden"
                        >
                            <Plus className="size-3.5" aria-hidden="true" />
                            Buat WO
                        </Link>
                    </div>

                    <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                        {/* KPI 1: Total Active Work Orders */}
                        <div
                            role="button"
                            tabIndex={0}
                            onClick={() => visitQueue({ tab: 'all', page: 1 }, true)}
                            onKeyDown={(e) =>
                                e.key === 'Enter' && visitQueue({ tab: 'all', page: 1 }, true)
                            }
                            className="flex cursor-pointer flex-col justify-between rounded-xl border border-border/85 bg-card p-4 transition-[border-color] duration-150 hover:border-border-strong"
                        >
                            <div className="flex items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted">
                                    <ClipboardList
                                        strokeWidth={1.75}
                                        className="size-4 text-slate-400"
                                        aria-hidden="true"
                                    />
                                    Total Work Order Aktif
                                </span>
                                <span
                                    className={cn(
                                        'inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums',
                                        kpis.activeOrders.deltaVsYesterday > 0
                                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                                            : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
                                    )}
                                >
                                    {kpis.activeOrders.deltaVsYesterday > 0
                                        ? `+${kpis.activeOrders.deltaVsYesterday}`
                                        : kpis.activeOrders.deltaVsYesterday}{' '}
                                    vs kemarin
                                </span>
                            </div>

                            <div className="mt-3">
                                <p className="text-[26px] leading-tight font-semibold tracking-tight text-ink tabular-nums">
                                    {kpis.activeOrders.total}
                                </p>
                                <p className="mt-1 text-xs font-normal text-ink-muted">
                                    {kpis.activeOrders.accident} Kritis · {kpis.activeOrders.owner}{' '}
                                    Owner · {kpis.activeOrders.normal} Normal
                                </p>
                            </div>

                            <div className="mt-3">
                                <Link
                                    href={workOrdersIndex({ tenant })}
                                    onClick={(e) => e.stopPropagation()}
                                    className="text-xs font-medium text-[#1D4ED8] hover:underline dark:text-brand-strong"
                                >
                                    Lihat Semua
                                </Link>
                            </div>
                        </div>

                        {/* KPI 2: Daily Work Progress */}
                        <div className="flex flex-col justify-between rounded-xl border border-border/85 bg-card p-4 transition-[border-color] duration-150 hover:border-border-strong">
                            <div className="flex items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted">
                                    <CheckCircle2
                                        strokeWidth={1.75}
                                        className="size-4 text-slate-400"
                                        aria-hidden="true"
                                    />
                                    Progres Daily Work
                                </span>
                                {canReadDailyWork && (
                                    <Link
                                        href={dailyWorkIndex({ tenant })}
                                        className="text-xs font-medium text-[#1D4ED8] hover:underline dark:text-brand-strong"
                                    >
                                        Buka Log
                                    </Link>
                                )}
                            </div>

                            <div className="mt-3">
                                <p className="text-[26px] leading-tight font-semibold tracking-tight text-ink tabular-nums">
                                    {kpis.dailyWork.completionRate}%
                                </p>
                                <p className="mt-1 text-xs font-normal text-ink-muted">
                                    {kpis.dailyWork.source === 'daily_works'
                                        ? `${kpis.dailyWork.done} dari ${kpis.dailyWork.total} tugas harian selesai`
                                        : `${kpis.dailyWork.total} tugas rutin terjadwal hari ini`}
                                </p>
                            </div>

                            <div className="mt-3 space-y-2">
                                <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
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
                                            className="h-full bg-slate-200 dark:bg-slate-700"
                                            style={{ width: `${pendingPct}%` }}
                                        />
                                    )}
                                </div>
                                <div className="flex items-center gap-3 text-[11px] font-normal text-ink-muted">
                                    <span className="inline-flex items-center gap-1">
                                        <span className="size-1.5 rounded-full bg-[#10B981]" />
                                        Selesai
                                    </span>
                                    <span className="inline-flex items-center gap-1">
                                        <span className="size-1.5 rounded-full bg-[#2563EB]" />
                                        Proses
                                    </span>
                                    <span className="inline-flex items-center gap-1">
                                        <span className="size-1.5 rounded-full bg-slate-300 dark:bg-slate-600" />
                                        Belum
                                    </span>
                                </div>
                            </div>
                        </div>

                        {/* KPI 3: Active Assignees */}
                        <div
                            role="button"
                            tabIndex={0}
                            onClick={() => visitQueue({ tab: 'in_progress', page: 1 }, true)}
                            onKeyDown={(e) =>
                                e.key === 'Enter' &&
                                visitQueue({ tab: 'in_progress', page: 1 }, true)
                            }
                            className="flex cursor-pointer flex-col justify-between rounded-xl border border-border/85 bg-card p-4 transition-[border-color] duration-150 hover:border-border-strong"
                        >
                            <div className="flex items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted">
                                    <Users
                                        strokeWidth={1.75}
                                        className="size-4 text-slate-400"
                                        aria-hidden="true"
                                    />
                                    Pelaksana Aktif
                                </span>
                                <span className="inline-flex items-center rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 tabular-nums dark:bg-emerald-500/20 dark:text-emerald-300">
                                    {kpis.workforce.utilizationRate}% Utilisasi
                                </span>
                            </div>

                            <div className="mt-3">
                                <p className="text-[26px] leading-tight font-semibold tracking-tight text-ink tabular-nums">
                                    {kpis.workforce.activeAssigned}{' '}
                                    <span className="text-base font-medium text-ink-muted">
                                        / {kpis.workforce.totalEmployees} Aktif
                                    </span>
                                </p>
                                <p className="mt-1 text-xs font-normal text-ink-muted">
                                    {kpis.workforce.standbyEmployees} tersedia,{' '}
                                    {kpis.workforce.activeDepartments} departemen bergerak
                                </p>
                            </div>
                        </div>

                        {/* KPI 4: SLA Compliance */}
                        <div className="flex flex-col justify-between rounded-xl border border-border/85 bg-card p-4 transition-[border-color] duration-150 hover:border-border-strong">
                            <div className="flex items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted">
                                    <ShieldCheck
                                        strokeWidth={1.75}
                                        className="size-4 text-slate-400"
                                        aria-hidden="true"
                                    />
                                    Kepatuhan SLA
                                </span>
                                <span
                                    className={cn(
                                        'inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums',
                                        kpis.sla.deltaVsTarget >= 0
                                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                                            : 'bg-red-50 text-red-700 dark:bg-red-500/20 dark:text-red-300',
                                    )}
                                >
                                    {kpis.sla.deltaVsTarget >= 0
                                        ? `+${kpis.sla.deltaVsTarget}%`
                                        : `${kpis.sla.deltaVsTarget}%`}{' '}
                                    vs target
                                </span>
                            </div>

                            <div className="mt-3">
                                <p className="text-[26px] leading-tight font-semibold tracking-tight text-ink tabular-nums">
                                    {kpis.sla.complianceRate.toFixed(1)}%
                                </p>
                                <p className="mt-1 text-xs font-normal text-ink-muted">
                                    Rata-rata selesai:{' '}
                                    {kpis.sla.avgResolutionHours !== null
                                        ? `${kpis.sla.avgResolutionHours} jam`
                                        : '—'}
                                </p>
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
                        <div className="p-5 pb-4">
                            <h2 className="text-[15px] font-semibold text-ink">
                                Antrian Work Order & Tugas
                            </h2>

                            {/* Single-strip Segmented Tabs + Inline Filters */}
                            <div className="mt-3.5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                                <div className="inline-flex items-center overflow-x-auto rounded-lg border border-border bg-card p-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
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
                                                    'shrink-0 cursor-pointer rounded-md px-2.5 py-1 text-xs whitespace-nowrap transition-colors duration-100',
                                                    active
                                                        ? 'bg-brand-soft font-medium text-[#1E40AF] dark:text-brand-strong'
                                                        : 'font-normal text-ink-muted hover:text-ink',
                                                )}
                                            >
                                                {tab.label} ({tab.count})
                                            </button>
                                        );
                                    })}
                                </div>

                                <div className="flex flex-wrap items-center gap-2">
                                    <div className="relative min-w-[160px] flex-1 sm:flex-initial">
                                        <Search
                                            className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-slate-400"
                                            aria-hidden="true"
                                        />
                                        <input
                                            type="search"
                                            value={searchTerm}
                                            onChange={(e) => setSearchTerm(e.target.value)}
                                            placeholder="Cari..."
                                            className="h-8 w-full rounded-lg border border-border bg-card pr-2.5 pl-8 text-xs text-ink placeholder:text-ink-subtle focus:border-brand focus:ring-2 focus:ring-brand/15 focus:outline-none sm:w-40"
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
                                        <SelectTrigger size="sm" className="w-[140px] text-xs">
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
                                        <SelectTrigger size="sm" className="w-[128px] text-xs">
                                            <SelectValue placeholder="Prioritas" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="__all__">Semua Prioritas</SelectItem>
                                            <SelectItem value="accident">Kritis</SelectItem>
                                            <SelectItem value="owner">Tinggi</SelectItem>
                                            <SelectItem value="normal">Normal</SelectItem>
                                        </SelectContent>
                                    </Select>

                                    {hasActiveFilters && (
                                        <button
                                            type="button"
                                            onClick={resetFilters}
                                            title="Reset semua filter"
                                            className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-border bg-card px-2.5 text-xs font-normal text-ink-muted hover:border-border-strong hover:bg-slate-50 hover:text-ink"
                                        >
                                            <FilterX className="size-3.5" aria-hidden="true" />
                                            Reset
                                        </button>
                                    )}
                                </div>
                            </div>
                        </div>

                        {/* Calm Enterprise Table */}
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead className="pl-5">No. WO</TableHead>
                                    <TableHead>Prioritas</TableHead>
                                    <TableHead>Deskripsi</TableHead>
                                    <TableHead>Pelaksana</TableHead>
                                    <TableHead>Progres</TableHead>
                                    <TableHead>SLA</TableHead>
                                    <TableHead className="pr-5 text-right">
                                        Aksi Cepat
                                    </TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {queue.items.data.length === 0 ? (
                                    <TableRow className="hover:bg-transparent">
                                        <TableCell colSpan={7} className="px-5 py-12 text-center">
                                            <ClipboardList className="mx-auto size-8 text-slate-300" />
                                            <p className="mt-2 text-sm font-medium text-ink">
                                                Tidak ada Work Order pada filter ini
                                            </p>
                                            <p className="mt-1 text-xs text-ink-muted">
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
                                        </TableCell>
                                    </TableRow>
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

                                        const metaTitle = [
                                            wo.title,
                                            wo.department?.name,
                                            wo.location,
                                        ]
                                            .filter(Boolean)
                                            .join(' · ');

                                        return (
                                            <TableRow key={wo.id}>
                                                {/* WO # */}
                                                <TableCell className="pl-5 whitespace-nowrap">
                                                    <Link
                                                        href={workOrdersShow({
                                                            tenant,
                                                            workOrder: wo.id,
                                                        })}
                                                        className="font-mono text-xs font-medium text-ink hover:text-brand"
                                                    >
                                                        {wo.nomor_wo}
                                                    </Link>
                                                </TableCell>

                                                {/* Category / Priority (borderless soft pastel pill) */}
                                                <TableCell className="whitespace-nowrap">
                                                    <span
                                                        className={cn(
                                                            'inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap',
                                                            cat.className,
                                                        )}
                                                    >
                                                        {cat.label}
                                                    </span>
                                                </TableCell>

                                                {/* Single-line clean Description */}
                                                <TableCell className="max-w-[270px]">
                                                    <Link
                                                        href={workOrdersShow({
                                                            tenant,
                                                            workOrder: wo.id,
                                                        })}
                                                        title={metaTitle}
                                                        className="block truncate text-[13px] font-normal text-ink hover:text-brand"
                                                    >
                                                        {wo.title}
                                                    </Link>
                                                </TableCell>

                                                {/* Assigned to */}
                                                <TableCell className="whitespace-nowrap text-[13px] font-normal text-ink-muted">
                                                    {wo.assignees.count > 0 ? (
                                                        <span>
                                                            {wo.assignees.names[0] ?? 'Pelaksana'}
                                                            {wo.assignees.count > 1
                                                                ? ` (${wo.assignees.count})`
                                                                : ''}
                                                        </span>
                                                    ) : (
                                                        <span className="text-ink-subtle">
                                                            Belum ditugaskan
                                                        </span>
                                                    )}
                                                </TableCell>

                                                {/* Progress: bar ONLY for in_progress; soft pastel pill for all other states */}
                                                <TableCell className="whitespace-nowrap">
                                                    {wo.status === 'in_progress' ? (
                                                        <div className="w-28">
                                                            <span className="inline-block rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-[#1E40AF] dark:bg-blue-500/20 dark:text-blue-300">
                                                                Dikerjakan ({wo.progress}%)
                                                            </span>
                                                            <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                                                                <div
                                                                    className="h-full rounded-full bg-[#2563EB]"
                                                                    style={{
                                                                        width: `${wo.progress}%`,
                                                                    }}
                                                                />
                                                            </div>
                                                        </div>
                                                    ) : (
                                                        <span
                                                            className={cn(
                                                                'inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap',
                                                                statusPillClass(wo.status),
                                                            )}
                                                        >
                                                            {wo.status_label}
                                                        </span>
                                                    )}
                                                </TableCell>

                                                {/* SLA Timer */}
                                                <TableCell className="whitespace-nowrap">
                                                    <span
                                                        className={cn(
                                                            'inline-flex items-center gap-1.5 text-xs',
                                                            sla.text,
                                                        )}
                                                    >
                                                        <SlaIcon
                                                            strokeWidth={1.75}
                                                            className="size-3.5 shrink-0"
                                                            aria-hidden="true"
                                                        />
                                                        {wo.sla_label}
                                                    </span>
                                                </TableCell>

                                                {/* Neutral Quick Actions */}
                                                <TableCell className="pr-5 text-right whitespace-nowrap">
                                                    <div className="inline-flex items-center justify-end gap-1.5">
                                                        {primaryAction && (
                                                            <Link
                                                                href={primaryAction.href}
                                                                className="inline-flex h-7 items-center rounded-md border border-border bg-card px-2.5 text-xs font-normal text-ink-muted transition-colors duration-100 hover:border-border-strong hover:bg-slate-50 hover:text-ink dark:hover:bg-slate-800/60"
                                                            >
                                                                {primaryAction.label}
                                                            </Link>
                                                        )}
                                                        <Link
                                                            href={workOrdersShow({
                                                                tenant,
                                                                workOrder: wo.id,
                                                            })}
                                                            className="inline-flex h-7 items-center rounded-md border border-border bg-card px-2.5 text-xs font-normal text-ink-muted transition-colors duration-100 hover:border-border-strong hover:bg-slate-50 hover:text-ink dark:hover:bg-slate-800/60"
                                                        >
                                                            Detail
                                                        </Link>
                                                    </div>
                                                </TableCell>
                                            </TableRow>
                                        );
                                    })
                                )}
                            </TableBody>
                        </Table>

                        {/* Pagination Footer */}
                        <div className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-border/70 px-5 py-3 text-xs text-ink-muted">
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
                                        className="inline-flex size-7 cursor-pointer items-center justify-center rounded-md border border-border bg-card text-ink-muted hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                                    >
                                        <ChevronLeft className="size-3.5" />
                                    </button>
                                    {pageNumbers.map((pageNum) => (
                                        <button
                                            key={pageNum}
                                            type="button"
                                            onClick={() => visitQueue({ page: pageNum })}
                                            className={cn(
                                                'inline-flex h-7 min-w-7 cursor-pointer items-center justify-center rounded-md border px-2 font-mono text-xs tabular-nums transition-colors',
                                                pageNum === queue.items.current_page
                                                    ? 'border-brand bg-brand-soft font-medium text-[#1E40AF] dark:text-brand-strong'
                                                    : 'border-border bg-card font-normal text-ink-muted hover:bg-slate-50',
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
                                        className="inline-flex size-7 cursor-pointer items-center justify-center rounded-md border border-border bg-card text-ink-muted hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                                    >
                                        <ChevronRight className="size-3.5" />
                                    </button>
                                </div>
                            )}
                        </div>
                    </section>

                    {/* RIGHT PANEL (~32%): Calm Live Feed + Plain Department Rows + Monochrome Quick Links */}
                    <aside className="flex flex-col xl:col-span-4">
                        <div className="flex flex-1 flex-col rounded-xl border border-border bg-card p-5 shadow-card">
                            <h2 className="text-[15px] font-semibold text-ink">
                                Aktivitas Langsung & Status Departemen
                            </h2>

                            {/* Subsection 1: Live Activity Feed */}
                            <div className="mt-4">
                                <h3 className="text-xs font-medium text-ink">
                                    Jejak Aktivitas Terbaru
                                </h3>

                                {liveFeed.length === 0 ? (
                                    <p className="mt-3 text-xs text-ink-subtle">
                                        Belum ada aktivitas terbaru pada Work Order cabang ini.
                                    </p>
                                ) : (
                                    <ol className="relative mt-3 space-y-3 border-l border-slate-200/80 pl-4 dark:border-slate-800">
                                        {liveFeed.map((event) => (
                                            <li key={event.id} className="relative text-xs leading-relaxed">
                                                <span
                                                    aria-hidden="true"
                                                    className="absolute top-1.5 -left-[20.5px] size-1.5 rounded-full bg-slate-300 dark:bg-slate-600"
                                                />
                                                <p className="text-ink-muted">
                                                    <span className="font-mono font-medium text-ink tabular-nums">
                                                        {event.date === 'Hari ini'
                                                            ? event.time
                                                            : `${event.date} ${event.time}`}
                                                    </span>{' '}
                                                    <Link
                                                        href={workOrdersShow({
                                                            tenant,
                                                            workOrder: event.work_order_id,
                                                        })}
                                                        className="font-medium text-ink hover:text-brand"
                                                    >
                                                        {event.nomor_wo}
                                                    </Link>{' '}
                                                    <span>{event.summary}</span>
                                                </p>
                                            </li>
                                        ))}
                                    </ol>
                                )}
                            </div>

                            {/* Subsection 2: Department Availability Board (plain rows, zero nested borders) */}
                            <div className="mt-5 border-t border-border/70 pt-4">
                                <h3 className="text-xs font-medium text-ink">
                                    Kesiapan Departemen
                                </h3>

                                {departmentLoad.length === 0 ? (
                                    <p className="mt-3 text-xs text-ink-subtle">
                                        Belum ada data departemen aktif.
                                    </p>
                                ) : (
                                    <div className="mt-2.5 space-y-1">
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
                                                        '-mx-2 flex w-[calc(100%+1rem)] cursor-pointer items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors duration-100',
                                                        selected
                                                            ? 'bg-brand-soft/60 text-ink'
                                                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/40',
                                                    )}
                                                >
                                                    <span className="flex min-w-0 items-center gap-2">
                                                        <Users
                                                            strokeWidth={1.75}
                                                            className="size-3.5 shrink-0 text-slate-400"
                                                            aria-hidden="true"
                                                        />
                                                        <span className="truncate font-normal text-ink">
                                                            {dept.name}:{' '}
                                                            <span className="text-ink-muted tabular-nums">
                                                                {dept.assigned_count}/
                                                                {dept.total_employees} bertugas
                                                            </span>
                                                        </span>
                                                    </span>
                                                    <span
                                                        className={cn(
                                                            'shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap',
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

                            {/* Subsection 3: Quick Links (monochrome slate icons, no trailing arrows) */}
                            <div className="mt-5 border-t border-border/70 pt-4">
                                <h3 className="text-xs font-medium text-ink">
                                    Pintasan Cepat
                                </h3>
                                <div className="mt-2 space-y-0.5">
                                    <Link
                                        href={workOrdersTimeline({ tenant })}
                                        className="-mx-2 flex items-center gap-2.5 rounded-md px-2 py-1.5 text-[13px] font-normal text-ink-muted transition-colors duration-100 hover:bg-slate-50 hover:text-ink dark:hover:bg-slate-800/40"
                                    >
                                        <CalendarClock
                                            strokeWidth={1.75}
                                            className="size-4 shrink-0 text-slate-400"
                                        />
                                        <span>Lihat Jadwal WO (Timeline)</span>
                                    </Link>

                                    {canReadDailyWork && (
                                        <Link
                                            href={dailyWorkIndex({ tenant })}
                                            className="-mx-2 flex items-center gap-2.5 rounded-md px-2 py-1.5 text-[13px] font-normal text-ink-muted transition-colors duration-100 hover:bg-slate-50 hover:text-ink dark:hover:bg-slate-800/40"
                                        >
                                            <ListChecks
                                                strokeWidth={1.75}
                                                className="size-4 shrink-0 text-slate-400"
                                            />
                                            <span>Catat Daily Work Hari Ini</span>
                                        </Link>
                                    )}

                                    {canApproveRequests ? (
                                        <Link
                                            href={workOrdersApprovals({ tenant })}
                                            className="-mx-2 flex items-center gap-2.5 rounded-md px-2 py-1.5 text-[13px] font-normal text-ink-muted transition-colors duration-100 hover:bg-slate-50 hover:text-ink dark:hover:bg-slate-800/40"
                                        >
                                            <FileClock
                                                strokeWidth={1.75}
                                                className="size-4 shrink-0 text-slate-400"
                                            />
                                            <span>Buka Approval Permintaan</span>
                                        </Link>
                                    ) : hasEmployeeLink ? (
                                        <Link
                                            href={workOrdersMy({ tenant })}
                                            className="-mx-2 flex items-center gap-2.5 rounded-md px-2 py-1.5 text-[13px] font-normal text-ink-muted transition-colors duration-100 hover:bg-slate-50 hover:text-ink dark:hover:bg-slate-800/40"
                                        >
                                            <Wrench
                                                strokeWidth={1.75}
                                                className="size-4 shrink-0 text-slate-400"
                                            />
                                            <span>Buka Tugasan Saya</span>
                                        </Link>
                                    ) : null}

                                    <button
                                        type="button"
                                        onClick={() =>
                                            visitQueue({ tab: 'urgent', page: 1 }, true)
                                        }
                                        className="-mx-2 flex w-[calc(100%+1rem)] cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-[13px] font-normal text-ink-muted transition-colors duration-100 hover:bg-slate-50 hover:text-ink dark:hover:bg-slate-800/40"
                                    >
                                        <ClipboardCheck
                                            strokeWidth={1.75}
                                            className="size-4 shrink-0 text-slate-400"
                                        />
                                        <span>Tinjau Antrian Urgent & SLA</span>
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
