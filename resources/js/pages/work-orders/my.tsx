import { Head, Link, router, useForm } from '@inertiajs/react';
import type { InertiaConfig } from '@inertiajs/core';
import {
    AlertCircle,
    ArrowUpRight,
    Briefcase,
    CalendarDays,
    Camera,
    CheckCircle2,
    ChevronLeft,
    ChevronRight,
    ClipboardList,
    Clock,
    MapPin,
    MessageSquarePlus,
    PauseCircle,
    Play,
    Radio,
    RefreshCw,
    Search,
    Send,
    ShieldCheck,
    TriangleAlert,
    UserCheck,
    UserPlus,
    Users,
    X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { CategoryBadge } from '@/components/category-badge';
import { LiveTimer, type TimerState } from '@/components/live-timer';
import { StatusBadge, type WoStatus } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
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
import { Textarea } from '@/components/ui/textarea';
import {
    PlaceHoldDialog,
    type PurchasingDeptOption,
} from '@/components/work-orders/hold-blocker-panel';
import { ShiftLogDialog } from '@/components/work-orders/shift-work-log-section';
import { SubmitResultDialog } from '@/components/work-orders/wo-execution-panel';
import type { TargetBranchOption } from '@/components/work-orders/work-order-target-fields';
import { useRequiredTenant } from '@/lib/tenant';
import { cn } from '@/lib/utils';
import {
    claimPool,
    index as workOrdersIndex,
    my as myWorkOrders,
    show as showWorkOrder,
} from '@/routes/work-orders';
import { resume as resumeHoldRoute } from '@/routes/work-orders/holds';
import workTime from '@/routes/work-orders/work-time';
import type { DeadlineState } from '@/types/deadline';

type Assignment = {
    id: string;
    tenant_id?: string | null;
    target_tenant_id?: string | null;
    nomor_wo: string;
    title: string;
    description: string;
    category: 'normal' | 'accident' | 'owner';
    status: WoStatus;
    location: string | null;
    assignment_notes: string | null;
    deadline_date: string | null;
    deadline_state: DeadlineState;
    deadline_label: string;
    target_department: string | null;
    target_unit_label?: string | null;
    is_cross_branch?: boolean;
    origin_tenant_code?: string | null;
    origin_tenant_name?: string | null;
    work_type_label?: string | null;
    assigner_name: string | null;
    attachments_count: number;
    progress_percent?: number;
    active_hold?: {
        category_label: string;
        reason: string;
        eta_date: string | null;
    } | null;
    time_log: { state: TimerState; elapsed_seconds: number } | null;
};

type SummaryStats = {
    total: number;
    assigned: number;
    inProgress: number;
    onHold: number;
    revision: number;
    dueSoonOrLate: number;
};

type PaginatedData = {
    data: Assignment[];
    current_page: number;
    last_page: number;
};

type PoolWorkOrder = {
    id: string;
    nomor_wo: string;
    title: string;
    description: string;
    category: 'normal' | 'accident' | 'owner';
    status: WoStatus;
    location: string | null;
    assignment_notes: string | null;
    hod_notes: string | null;
    deadline_date: string | null;
    deadline_state: DeadlineState;
    deadline_label: string;
    target_unit_label: string;
    target_position_name: string | null;
    matches_position: boolean;
    is_cross_branch: boolean;
    origin_tenant_code: string | null;
    work_type_label: string | null;
    pic_leader_name: string | null;
    progress_percent: number;
    personnel_count: number | null;
    awaiting_shift_handover: boolean;
    handover_next_shift: string | null;
    handover_notes: string | null;
    handover_from_name: string | null;
    is_unclaimed: boolean;
    pool_action: 'claim' | 'join' | 'take_handover';
    active_workers: string[];
};

type PoolSummary = {
    total: number;
    handover: number;
    unclaimed: number;
    matchedSpecialty: number;
    activeJoinable: number;
};

type PageProps = InertiaConfig['sharedPageProps'] & {
    flash?: { success?: string | null; error?: string | null };
    assignments: PaginatedData;
    summary?: SummaryStats;
    pool_work_orders?: PoolWorkOrder[];
    pool_summary?: PoolSummary;
    my_position_name?: string | null;
    unit_uses_team_pool?: boolean;
    filters?: {
        view?: 'mine' | 'pool';
        pool_filter?: 'all' | 'handover' | 'unclaimed' | 'matched' | 'active';
        search?: string;
        status?: string;
    };
    purchasing_departments?: PurchasingDeptOption[];
    targetBranches?: TargetBranchOption[];
};

const POOL_FILTER_TABS: {
    key: NonNullable<NonNullable<PageProps['filters']>['pool_filter']>;
    label: string;
}[] = [
    { key: 'all', label: 'Semua' },
    { key: 'handover', label: 'Perlu Estafet' },
    { key: 'unclaimed', label: 'Belum Diambil' },
    { key: 'matched', label: 'Sesuai Keahlian' },
    { key: 'active', label: 'Bisa Gabung' },
];

const SHIFT_LABEL: Record<string, string> = {
    pagi: 'Shift Pagi',
    siang: 'Shift Siang',
    malam: 'Shift Malam',
    non_shift: 'Non-Shift',
};

const STATUS_TABS: { key: string; label: string }[] = [
    { key: 'all', label: 'Semua' },
    { key: 'new', label: 'Baru' },
    { key: 'in_progress', label: 'Dikerjakan' },
    { key: 'on_hold', label: 'Tertunda' },
    { key: 'revision', label: 'Revisi' },
];

const DEADLINE_DOT: Record<DeadlineState, string> = {
    on_track: 'bg-success',
    due_soon: 'bg-warning',
    overdue: 'bg-danger',
    escalated: 'bg-escalation',
};

const DEADLINE_TEXT: Record<DeadlineState, string> = {
    on_track: 'text-ink-muted',
    due_soon: 'text-warning-ink font-medium',
    overdue: 'text-danger font-semibold',
    escalated: 'text-escalation font-semibold',
};

const formatDate = (value: string): string =>
    new Date(value).toLocaleDateString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
    });

function Pagination({
    currentPage,
    lastPage,
    onPageChange,
}: {
    currentPage: number;
    lastPage: number;
    onPageChange: (page: number) => void;
}) {
    if (lastPage <= 1) return null;

    const pages = Array.from({ length: lastPage }, (_, i) => i + 1);

    return (
        <nav
            className="flex items-center justify-between gap-2 border-t border-border bg-surface-raised/40 px-4 py-2.5"
            aria-label="Halaman Tugasan Saya"
        >
            <p className="text-[11.5px] text-ink-subtle tabular-nums">
                Halaman <strong className="text-ink">{currentPage}</strong> dari{' '}
                <strong className="text-ink">{lastPage}</strong>
            </p>
            <div className="flex items-center gap-1">
                <Button
                    variant="outline"
                    size="sm"
                    className="h-7 w-7 p-0"
                    disabled={currentPage === 1}
                    onClick={() => onPageChange(currentPage - 1)}
                    aria-label="Halaman sebelumnya"
                >
                    <ChevronLeft aria-hidden className="size-3.5" />
                </Button>
                {pages.map((page) => (
                    <Button
                        key={page}
                        variant={page === currentPage ? 'default' : 'outline'}
                        size="sm"
                        className="h-7 min-w-7 px-2 text-xs tabular-nums"
                        onClick={() => {
                            if (page !== currentPage) onPageChange(page);
                        }}
                        aria-label={`Halaman ${page}`}
                        aria-current={page === currentPage ? 'page' : undefined}
                    >
                        {page}
                    </Button>
                ))}
                <Button
                    variant="outline"
                    size="sm"
                    className="h-7 w-7 p-0"
                    disabled={currentPage === lastPage}
                    onClick={() => onPageChange(currentPage + 1)}
                    aria-label="Halaman selanjutnya"
                >
                    <ChevronRight aria-hidden className="size-3.5" />
                </Button>
            </div>
        </nav>
    );
}

function AssignmentQuickActions({
    assignment,
    tenant,
    onOpenShift,
    onOpenHold,
    onOpenSubmit,
    onOpenResumeHold,
    compact = false,
}: {
    assignment: Assignment;
    tenant: string;
    onOpenShift: (wo: Assignment, mode: 'shift_done' | 'progress_update') => void;
    onOpenHold: (wo: Assignment) => void;
    onOpenSubmit: (wo: Assignment) => void;
    onOpenResumeHold: (wo: Assignment) => void;
    compact?: boolean;
}) {
    const [pendingAction, setPendingAction] = useState<string | null>(null);

    const isHeld = assignment.status === 'on_hold';
    const state = assignment.time_log?.state ?? 'not_started';
    const canAccept =
        !isHeld && (assignment.time_log === null || state === 'not_started');
    const canStart = !isHeld && state === 'accepted';
    const canPause = !isHeld && state === 'running';
    const canResume = !isHeld && state === 'paused';
    const isRunningOrPaused = state === 'running' || state === 'paused';
    const canSubmit = ['assigned', 'in_progress', 'revision'].includes(
        assignment.status,
    );

    const triggerTime = (action: 'accept' | 'start' | 'pause' | 'resume') => {
        setPendingAction(action);
        router.post(
            workTime[action]({ tenant, workOrder: assignment.id }).url,
            { from_my: true },
            {
                preserveScroll: true,
                onFinish: () => setPendingAction(null),
            },
        );
    };

    const btnSize = compact ? 'h-7 px-2 text-[11px]' : 'h-8 px-2.5 text-xs';

    return (
        <div
            className="flex flex-wrap items-center justify-end gap-1"
            onClick={(e) => e.stopPropagation()}
        >
            {isHeld && assignment.active_hold && (
                <Button
                    type="button"
                    size="sm"
                    onClick={() => onOpenResumeHold(assignment)}
                    className={cn(
                        btnSize,
                        'bg-amber-700 text-white hover:bg-amber-800',
                    )}
                >
                    <Play className="size-3" aria-hidden="true" />
                    Lanjutkan
                </Button>
            )}

            {canAccept && (
                <Button
                    size="sm"
                    className={btnSize}
                    disabled={pendingAction !== null}
                    onClick={() => triggerTime('accept')}
                >
                    Terima
                </Button>
            )}
            {canStart && (
                <Button
                    size="sm"
                    className={btnSize}
                    disabled={pendingAction !== null}
                    onClick={() => triggerTime('start')}
                >
                    <Play className="size-3" aria-hidden="true" />
                    Mulai
                </Button>
            )}
            {canPause && (
                <Button
                    size="sm"
                    variant="outline"
                    className={btnSize}
                    disabled={pendingAction !== null}
                    onClick={() => triggerTime('pause')}
                >
                    Jeda
                </Button>
            )}
            {canResume && (
                <Button
                    size="sm"
                    className={btnSize}
                    disabled={pendingAction !== null}
                    onClick={() => triggerTime('resume')}
                >
                    <Play className="size-3" aria-hidden="true" />
                    Lanjut
                </Button>
            )}

            {!isHeld && (
                <Button
                    type="button"
                    size="sm"
                    variant={isRunningOrPaused ? 'secondary' : 'outline'}
                    className={btnSize}
                    title={
                        isRunningOrPaused
                            ? 'Catat Selesai Shift / Estafet'
                            : 'Catat Progres Pekerjaan'
                    }
                    onClick={() =>
                        onOpenShift(
                            assignment,
                            isRunningOrPaused
                                ? 'shift_done'
                                : 'progress_update',
                        )
                    }
                >
                    <MessageSquarePlus className="size-3" aria-hidden="true" />
                    {isRunningOrPaused ? 'Shift' : 'Progres'}
                </Button>
            )}

            {!isHeld && canSubmit && (
                <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    title="Laporkan Kendala / Tunda WO"
                    className={cn(
                        btnSize,
                        'border-amber-300 text-amber-800 hover:bg-amber-50 dark:border-amber-500/40 dark:text-amber-200',
                    )}
                    onClick={() => onOpenHold(assignment)}
                >
                    <TriangleAlert className="size-3" aria-hidden="true" />
                    Kendala
                </Button>
            )}

            {!isHeld && canSubmit && (
                <Button
                    type="button"
                    size="sm"
                    title="Serahkan Hasil Pekerjaan"
                    className={cn(
                        btnSize,
                        'bg-emerald-700 text-white hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500',
                    )}
                    onClick={() => onOpenSubmit(assignment)}
                >
                    <Send className="size-3" aria-hidden="true" />
                    Serahkan
                </Button>
            )}

            <Button
                size="sm"
                variant="ghost"
                className={cn(compact ? 'h-7 w-7 p-0' : 'h-8 px-2 text-xs')}
                title="Buka detail Work Order"
                aria-label={`Buka detail ${assignment.nomor_wo}`}
                asChild
            >
                <Link
                    href={showWorkOrder({ tenant, workOrder: assignment.id })}
                >
                    <ArrowUpRight className="size-3.5" aria-hidden="true" />
                </Link>
            </Button>
        </div>
    );
}

function PoolClaimButton({
    item,
    tenant,
    compact = false,
}: {
    item: PoolWorkOrder;
    tenant: string;
    compact?: boolean;
}) {
    const [claiming, setClaiming] = useState(false);
    const isHandover = item.pool_action === 'take_handover';
    const isJoin = item.pool_action === 'join';

    const handleClaim = () => {
        if (claiming) return;
        setClaiming(true);
        router.post(
            claimPool({ tenant, workOrder: item.id }).url,
            { mode: item.pool_action, from_my: true },
            {
                preserveScroll: true,
                onFinish: () => setClaiming(false),
            },
        );
    };

    const btnSize = compact ? 'h-7 px-2.5 text-[11px]' : 'h-8 px-3 text-xs';

    return (
        <div
            className="flex items-center justify-end gap-1"
            onClick={(e) => e.stopPropagation()}
        >
            <Button
                type="button"
                size="sm"
                disabled={claiming}
                variant={isJoin ? 'outline' : 'default'}
                onClick={handleClaim}
                className={cn(
                    btnSize,
                    isHandover &&
                        'bg-indigo-700 text-white hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500',
                    isJoin &&
                        'border-brand/40 text-brand-deep hover:bg-brand-soft/60 dark:text-brand-strong',
                )}
            >
                {isJoin ? (
                    <UserPlus className="size-3" aria-hidden="true" />
                ) : (
                    <Play className="size-3" aria-hidden="true" />
                )}
                {claiming
                    ? 'Memproses…'
                    : isHandover
                      ? 'Ambil Estafet'
                      : isJoin
                        ? 'Gabung Bantu'
                        : 'Ambil & Mulai'}
            </Button>

            <Button
                size="sm"
                variant="ghost"
                className={cn(compact ? 'h-7 w-7 p-0' : 'h-8 w-8 p-0')}
                title="Buka detail Work Order"
                aria-label={`Buka detail ${item.nomor_wo}`}
                asChild
            >
                <Link href={showWorkOrder({ tenant, workOrder: item.id })}>
                    <ArrowUpRight className="size-3.5" aria-hidden="true" />
                </Link>
            </Button>
        </div>
    );
}

function ProgressBar({ percent }: { percent: number }) {
    const value = Math.min(100, Math.max(0, percent));
    return (
        <div className="flex items-center gap-2">
            <div className="h-1.5 w-16 overflow-hidden rounded-full bg-surface-sunken">
                <div
                    className={cn(
                        'h-full rounded-full transition-[width]',
                        value >= 100 ? 'bg-success' : 'bg-brand',
                    )}
                    style={{ width: `${value}%` }}
                />
            </div>
            <span className="font-mono text-[11px] font-semibold text-ink tabular-nums">
                {value}%
            </span>
        </div>
    );
}

export default function MyAssignments({
    assignments,
    summary,
    pool_work_orders = [],
    pool_summary,
    my_position_name = null,
    unit_uses_team_pool = false,
    filters,
    flash,
    purchasing_departments = [],
    targetBranches = [],
}: PageProps) {
    const tenant = useRequiredTenant('work-orders.my');
    const activeView = filters?.view ?? 'mine';
    const activePoolFilter = filters?.pool_filter ?? 'all';
    const activeStatus = filters?.status ?? 'all';
    const [searchDraft, setSearchDraft] = useState(filters?.search ?? '');
    const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const poolStats: PoolSummary = pool_summary ?? {
        total: pool_work_orders.length,
        handover: 0,
        unclaimed: 0,
        matchedSpecialty: 0,
        activeJoinable: 0,
    };

    const showPoolTab =
        poolStats.total > 0 || unit_uses_team_pool || activeView === 'pool';

    const [shiftDialog, setShiftDialog] = useState<{
        wo: Assignment;
        mode: 'shift_done' | 'progress_update';
    } | null>(null);
    const [holdTarget, setHoldTarget] = useState<Assignment | null>(null);
    const [submitTarget, setSubmitTarget] = useState<Assignment | null>(null);
    const [resumeTarget, setResumeTarget] = useState<Assignment | null>(null);

    const resumeForm = useForm({
        resolution_notes: '',
        from_my: true,
    });

    const stats: SummaryStats = summary ?? {
        total: assignments.data.length,
        assigned: 0,
        inProgress: 0,
        onHold: 0,
        revision: 0,
        dueSoonOrLate: 0,
    };

    const navigateWith = (next: {
        view?: 'mine' | 'pool';
        pool_filter?: string;
        status?: string;
        search?: string;
        page?: number;
    }) => {
        const viewVal = next.view ?? activeView;
        const poolFilterVal = next.pool_filter ?? activePoolFilter;
        const statusVal = next.status ?? activeStatus;
        const searchVal = (next.search ?? searchDraft).trim();
        router.get(
            myWorkOrders.url({ tenant }),
            {
                view: viewVal,
                ...(viewVal === 'pool' && poolFilterVal && poolFilterVal !== 'all'
                    ? { pool_filter: poolFilterVal }
                    : {}),
                ...(viewVal === 'mine' && statusVal && statusVal !== 'all'
                    ? { status: statusVal }
                    : {}),
                ...(searchVal ? { search: searchVal } : {}),
                ...(viewVal === 'mine' && next.page && next.page > 1
                    ? { page: String(next.page) }
                    : {}),
            },
            { preserveState: true, preserveScroll: true },
        );
    };

    useEffect(() => {
        return () => {
            if (debounceRef.current) clearTimeout(debounceRef.current);
        };
    }, []);

    const handleSearchChange = (value: string) => {
        setSearchDraft(value);
        if (debounceRef.current) clearTimeout(debounceRef.current);
        debounceRef.current = setTimeout(() => {
            navigateWith({ search: value, page: 1 });
        }, 350);
    };

    const hasActiveFilters = Boolean(
        filters?.search ||
            (activeView === 'mine' && activeStatus !== 'all') ||
            (activeView === 'pool' && activePoolFilter !== 'all'),
    );

    const statusCountMap: Record<string, number> = {
        all: stats.total,
        new: stats.assigned,
        in_progress: stats.inProgress,
        on_hold: stats.onHold,
        revision: stats.revision,
    };

    const poolCountMap: Record<string, number> = {
        all: poolStats.total,
        handover: poolStats.handover,
        unclaimed: poolStats.unclaimed,
        matched: poolStats.matchedSpecialty,
        active: poolStats.activeJoinable,
    };

    return (
        <>
            <Head title="Tugasan Saya" />

            <div className="mx-auto w-full max-w-[1440px] space-y-3">
                {/* Compact Header */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2.5">
                        <h1 className="text-lg font-bold tracking-tight text-ink">
                            Tugasan Saya
                        </h1>
                        {my_position_name && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2.5 py-0.5 text-[11px] font-medium text-ink-muted shadow-2xs">
                                <Briefcase
                                    className="size-3 text-brand"
                                    aria-hidden="true"
                                />
                                {my_position_name}
                            </span>
                        )}
                    </div>
                    <Button variant="outline" size="sm" className="h-8 text-xs" asChild>
                        <Link href={workOrdersIndex({ tenant })}>
                            <ClipboardList className="size-3.5" aria-hidden="true" />
                            Daftar Work Order
                        </Link>
                    </Button>
                </div>

                {/* Flash Banners */}
                {flash?.success && (
                    <div
                        role="status"
                        className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-success-subtle px-3.5 py-2 text-xs font-medium text-success"
                    >
                        <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
                        <span>{flash.success}</span>
                    </div>
                )}
                {flash?.error && (
                    <div
                        role="alert"
                        className="flex items-center gap-2 rounded-lg border border-red-200 bg-danger-subtle px-3.5 py-2 text-xs font-medium text-danger"
                    >
                        <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
                        <span>{flash.error}</span>
                    </div>
                )}

                {/* Unified Enterprise Card */}
                <section className="overflow-hidden rounded-xl border border-border bg-card shadow-card">
                    {/* Row 1: View Switcher + Inline KPI Summary Pills */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3.5 py-2.5">
                        <div
                            className="flex flex-wrap items-center gap-1"
                            role="tablist"
                            aria-label="Tampilan Papan Kerja"
                        >
                            <button
                                type="button"
                                role="tab"
                                aria-selected={activeView === 'mine'}
                                onClick={() =>
                                    navigateWith({ view: 'mine', page: 1 })
                                }
                                className={cn(
                                    'inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors',
                                    activeView === 'mine'
                                        ? 'bg-brand text-brand-foreground shadow-2xs'
                                        : 'text-ink-muted hover:bg-surface-raised hover:text-ink',
                                )}
                            >
                                <UserCheck className="size-3.5" aria-hidden="true" />
                                <span>Tugas Saya</span>
                                <span
                                    className={cn(
                                        'rounded-full px-1.5 py-0.5 font-mono text-[10px] leading-none tabular-nums',
                                        activeView === 'mine'
                                            ? 'bg-white/20 text-white'
                                            : 'bg-surface-sunken text-ink-muted',
                                    )}
                                >
                                    {stats.total}
                                </span>
                            </button>

                            {showPoolTab && (
                                <button
                                    type="button"
                                    role="tab"
                                    aria-selected={activeView === 'pool'}
                                    onClick={() =>
                                        navigateWith({ view: 'pool', page: 1 })
                                    }
                                    className={cn(
                                        'inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors',
                                        activeView === 'pool'
                                            ? 'bg-brand text-brand-foreground shadow-2xs'
                                            : 'text-ink-muted hover:bg-surface-raised hover:text-ink',
                                    )}
                                >
                                    <Radio className="size-3.5" aria-hidden="true" />
                                    <span>Papan Unit</span>
                                    <span
                                        className={cn(
                                            'rounded-full px-1.5 py-0.5 font-mono text-[10px] leading-none tabular-nums',
                                            activeView === 'pool'
                                                ? 'bg-white/20 text-white'
                                                : poolStats.handover +
                                                      poolStats.unclaimed >
                                                    0
                                                  ? 'bg-brand-soft text-brand-deep dark:text-brand-strong'
                                                  : 'bg-surface-sunken text-ink-muted',
                                        )}
                                    >
                                        {poolStats.total}
                                    </span>
                                    {poolStats.handover > 0 &&
                                        activeView !== 'pool' && (
                                            <span className="inline-flex items-center gap-0.5 rounded-full bg-indigo-100 px-1.5 py-0.5 font-mono text-[10px] leading-none font-semibold text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200">
                                                {poolStats.handover} estafet
                                            </span>
                                        )}
                                </button>
                            )}
                        </div>

                        {/* Inline KPI Chips */}
                        {activeView === 'mine' ? (
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                                <button
                                    type="button"
                                    onClick={() =>
                                        navigateWith({ status: 'new', page: 1 })
                                    }
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-border bg-surface-raised px-2 py-1 text-ink-muted hover:border-border-strong hover:text-ink"
                                >
                                    Baru{' '}
                                    <strong className="font-mono text-ink tabular-nums">
                                        {stats.assigned}
                                    </strong>
                                </button>
                                <button
                                    type="button"
                                    onClick={() =>
                                        navigateWith({
                                            status: 'in_progress',
                                            page: 1,
                                        })
                                    }
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-brand/25 bg-brand-soft/60 px-2 py-1 text-brand-deep hover:border-brand/50 dark:text-brand-strong"
                                >
                                    Dikerjakan{' '}
                                    <strong className="font-mono tabular-nums">
                                        {stats.inProgress}
                                    </strong>
                                </button>
                                <button
                                    type="button"
                                    onClick={() =>
                                        navigateWith({
                                            status: 'on_hold',
                                            page: 1,
                                        })
                                    }
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-warning/30 bg-warning-subtle/70 px-2 py-1 text-warning-ink hover:border-warning/60"
                                >
                                    Tertunda{' '}
                                    <strong className="font-mono tabular-nums">
                                        {stats.onHold}
                                    </strong>
                                </button>
                                <button
                                    type="button"
                                    onClick={() =>
                                        navigateWith({
                                            status: 'revision',
                                            page: 1,
                                        })
                                    }
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-border bg-surface-raised px-2 py-1 text-ink-muted hover:border-border-strong hover:text-ink"
                                >
                                    Revisi{' '}
                                    <strong className="font-mono text-ink tabular-nums">
                                        {stats.revision}
                                    </strong>
                                </button>
                                <span
                                    className={cn(
                                        'inline-flex items-center gap-1 rounded-md border px-2 py-1 font-medium',
                                        stats.dueSoonOrLate > 0
                                            ? 'border-danger/30 bg-danger-subtle text-danger'
                                            : 'border-border bg-surface-raised text-ink-muted',
                                    )}
                                >
                                    Jatuh Tempo{' '}
                                    <strong className="font-mono tabular-nums">
                                        {stats.dueSoonOrLate}
                                    </strong>
                                </span>
                            </div>
                        ) : (
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                                <button
                                    type="button"
                                    onClick={() =>
                                        navigateWith({
                                            view: 'pool',
                                            pool_filter: 'handover',
                                        })
                                    }
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-1 text-indigo-800 hover:border-indigo-400 dark:border-indigo-500/35 dark:bg-indigo-950/50 dark:text-indigo-200"
                                >
                                    Perlu Estafet{' '}
                                    <strong className="font-mono tabular-nums">
                                        {poolStats.handover}
                                    </strong>
                                </button>
                                <button
                                    type="button"
                                    onClick={() =>
                                        navigateWith({
                                            view: 'pool',
                                            pool_filter: 'unclaimed',
                                        })
                                    }
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-brand/25 bg-brand-soft/60 px-2 py-1 text-brand-deep dark:text-brand-strong"
                                >
                                    Belum Diambil{' '}
                                    <strong className="font-mono tabular-nums">
                                        {poolStats.unclaimed}
                                    </strong>
                                </button>
                                <button
                                    type="button"
                                    onClick={() =>
                                        navigateWith({
                                            view: 'pool',
                                            pool_filter: 'matched',
                                        })
                                    }
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-emerald-200 bg-success-subtle px-2 py-1 text-success"
                                >
                                    Sesuai Keahlian{' '}
                                    <strong className="font-mono tabular-nums">
                                        {poolStats.matchedSpecialty}
                                    </strong>
                                </button>
                                <button
                                    type="button"
                                    onClick={() =>
                                        navigateWith({
                                            view: 'pool',
                                            pool_filter: 'active',
                                        })
                                    }
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-border bg-surface-raised px-2 py-1 text-ink-muted"
                                >
                                    Bisa Gabung{' '}
                                    <strong className="font-mono text-ink tabular-nums">
                                        {poolStats.activeJoinable}
                                    </strong>
                                </button>
                            </div>
                        )}
                    </div>

                    {/* Row 2: Integrated Filter & Search Toolbar */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface-raised/40 px-3.5 py-2">
                        <div
                            className="flex flex-wrap items-center gap-1"
                            role="tablist"
                            aria-label={
                                activeView === 'mine'
                                    ? 'Filter Status Tugasan'
                                    : 'Filter Papan Unit'
                            }
                        >
                            {activeView === 'mine'
                                ? STATUS_TABS.map((tab) => {
                                      const isActive = activeStatus === tab.key;
                                      return (
                                          <button
                                              key={tab.key}
                                              type="button"
                                              role="tab"
                                              aria-selected={isActive}
                                              onClick={() =>
                                                  navigateWith({
                                                      status: tab.key,
                                                      page: 1,
                                                  })
                                              }
                                              className={cn(
                                                  'inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors',
                                                  isActive
                                                      ? 'bg-card text-ink shadow-2xs ring-1 ring-border'
                                                      : 'text-ink-muted hover:bg-card/60 hover:text-ink',
                                              )}
                                          >
                                              <span>{tab.label}</span>
                                              <span className="font-mono text-[10px] text-ink-subtle tabular-nums">
                                                  {statusCountMap[tab.key] ?? 0}
                                              </span>
                                          </button>
                                      );
                                  })
                                : POOL_FILTER_TABS.map((tab) => {
                                      const key = tab.key ?? 'all';
                                      const isActive = activePoolFilter === key;
                                      return (
                                          <button
                                              key={key}
                                              type="button"
                                              role="tab"
                                              aria-selected={isActive}
                                              onClick={() =>
                                                  navigateWith({
                                                      view: 'pool',
                                                      pool_filter: key,
                                                  })
                                              }
                                              className={cn(
                                                  'inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors',
                                                  isActive
                                                      ? 'bg-card text-ink shadow-2xs ring-1 ring-border'
                                                      : 'text-ink-muted hover:bg-card/60 hover:text-ink',
                                              )}
                                          >
                                              <span>{tab.label}</span>
                                              <span className="font-mono text-[10px] text-ink-subtle tabular-nums">
                                                  {poolCountMap[key] ?? 0}
                                              </span>
                                          </button>
                                      );
                                  })}
                        </div>

                        <div className="flex w-full items-center gap-1.5 sm:w-72">
                            <div className="relative flex-1">
                                <Search
                                    className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-ink-subtle"
                                    aria-hidden="true"
                                />
                                <Input
                                    value={searchDraft}
                                    onChange={(e) =>
                                        handleSearchChange(e.target.value)
                                    }
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                            e.preventDefault();
                                            if (debounceRef.current)
                                                clearTimeout(
                                                    debounceRef.current,
                                                );
                                            navigateWith({
                                                search: searchDraft,
                                                page: 1,
                                            });
                                        }
                                    }}
                                    placeholder={
                                        activeView === 'mine'
                                            ? 'Cari nomor, judul, lokasi…'
                                            : 'Cari WO, lokasi, keahlian…'
                                    }
                                    className="h-8 bg-card pl-8 text-xs"
                                />
                            </div>
                            {hasActiveFilters && (
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    className="h-8 px-2 text-xs text-ink-muted"
                                    onClick={() => {
                                        if (debounceRef.current)
                                            clearTimeout(debounceRef.current);
                                        setSearchDraft('');
                                        navigateWith({
                                            status: 'all',
                                            pool_filter: 'all',
                                            search: '',
                                            page: 1,
                                        });
                                    }}
                                    aria-label="Reset filter"
                                >
                                    <X className="size-3.5" />
                                </Button>
                            )}
                        </div>
                    </div>

                    {/* Content */}
                    {activeView === 'mine' ? (
                        assignments.data.length === 0 ? (
                            <div className="p-10 text-center">
                                <Clock
                                    className="mx-auto size-8 text-ink-subtle"
                                    aria-hidden="true"
                                />
                                <p className="mt-2 text-sm font-medium text-ink">
                                    Tidak ada penugasan yang sesuai filter.
                                </p>
                                <p className="mt-0.5 text-xs text-ink-muted">
                                    Penugasan baru dari HOD/Leader, atau WO yang
                                    Anda ambil dari Papan Unit, akan muncul di
                                    sini.
                                </p>
                            </div>
                        ) : (
                            <>
                                {/* Desktop Dense Table */}
                                <div className="hidden overflow-x-auto lg:block">
                                    <Table>
                                        <TableHeader>
                                            <TableRow className="bg-surface-raised/60 hover:bg-surface-raised/60">
                                                <TableHead className="min-w-[300px] text-[11px] font-semibold uppercase tracking-wide">
                                                    WO &amp; Pekerjaan
                                                </TableHead>
                                                <TableHead className="w-[170px] text-[11px] font-semibold uppercase tracking-wide">
                                                    Prioritas &amp; Status
                                                </TableHead>
                                                <TableHead className="w-[170px] text-[11px] font-semibold uppercase tracking-wide">
                                                    Progres &amp; Timer
                                                </TableHead>
                                                <TableHead className="w-[140px] text-[11px] font-semibold uppercase tracking-wide">
                                                    Deadline
                                                </TableHead>
                                                <TableHead className="w-[290px] text-right text-[11px] font-semibold uppercase tracking-wide">
                                                    Aksi Cepat
                                                </TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {assignments.data.map(
                                                (assignment) => {
                                                    const isHeld =
                                                        assignment.status ===
                                                        'on_hold';
                                                    return (
                                                        <TableRow
                                                            key={assignment.id}
                                                            onClick={() =>
                                                                router.visit(
                                                                    showWorkOrder(
                                                                        {
                                                                            tenant,
                                                                            workOrder:
                                                                                assignment.id,
                                                                        },
                                                                    ),
                                                                )
                                                            }
                                                            className="cursor-pointer align-top transition-colors hover:bg-surface-raised/50"
                                                        >
                                                            <TableCell className="py-2.5">
                                                                <div className="flex items-start gap-2.5">
                                                                    <span
                                                                        className={cn(
                                                                            'mt-1.5 size-2 shrink-0 rounded-full',
                                                                            DEADLINE_DOT[
                                                                                assignment
                                                                                    .deadline_state
                                                                            ],
                                                                        )}
                                                                        title={
                                                                            assignment.deadline_label
                                                                        }
                                                                    />
                                                                    <div className="min-w-0 flex-1 space-y-1">
                                                                        <div className="flex flex-wrap items-center gap-1.5">
                                                                            <span className="rounded-sm border border-border bg-surface-raised px-1.5 py-0.5 font-mono text-[11px] font-semibold text-ink">
                                                                                {
                                                                                    assignment.nomor_wo
                                                                                }
                                                                            </span>
                                                                            {assignment.is_cross_branch &&
                                                                                assignment.origin_tenant_code && (
                                                                                    <span className="rounded-sm border border-brand/25 bg-brand-soft px-1.5 py-0.5 font-mono text-[10px] font-semibold text-brand-deep uppercase dark:text-brand-strong">
                                                                                        Dari{' '}
                                                                                        {
                                                                                            assignment.origin_tenant_code
                                                                                        }
                                                                                    </span>
                                                                                )}
                                                                            {assignment.attachments_count >
                                                                                0 && (
                                                                                <span className="inline-flex items-center gap-0.5 text-[10px] text-ink-subtle tabular-nums">
                                                                                    <Camera className="size-3" />
                                                                                    {
                                                                                        assignment.attachments_count
                                                                                    }
                                                                                </span>
                                                                            )}
                                                                        </div>
                                                                        <Link
                                                                            href={showWorkOrder(
                                                                                {
                                                                                    tenant,
                                                                                    workOrder:
                                                                                        assignment.id,
                                                                                },
                                                                            )}
                                                                            onClick={(
                                                                                e,
                                                                            ) =>
                                                                                e.stopPropagation()
                                                                            }
                                                                            className="block truncate text-[13px] font-semibold text-ink hover:text-brand"
                                                                        >
                                                                            {
                                                                                assignment.title
                                                                            }
                                                                        </Link>
                                                                        <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-ink-subtle">
                                                                            {assignment.location && (
                                                                                <span className="inline-flex items-center gap-1 truncate text-ink-muted">
                                                                                    <MapPin className="size-3 shrink-0" />
                                                                                    {
                                                                                        assignment.location
                                                                                    }
                                                                                </span>
                                                                            )}
                                                                            <span>
                                                                                {assignment.target_unit_label ??
                                                                                    assignment.target_department ??
                                                                                    '—'}
                                                                            </span>
                                                                            {assignment.assigner_name && (
                                                                                <span>
                                                                                    ·
                                                                                    Dari{' '}
                                                                                    {
                                                                                        assignment.assigner_name
                                                                                    }
                                                                                </span>
                                                                            )}
                                                                        </p>
                                                                        {assignment.active_hold && (
                                                                            <p className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-amber-300/80 bg-amber-50/80 px-2 py-0.5 text-[11px] text-amber-950 dark:border-amber-500/40 dark:bg-amber-950/35 dark:text-amber-100">
                                                                                <PauseCircle className="size-3 shrink-0" />
                                                                                <span className="truncate">
                                                                                    <strong>
                                                                                        {
                                                                                            assignment
                                                                                                .active_hold
                                                                                                .category_label
                                                                                        }
                                                                                        :
                                                                                    </strong>{' '}
                                                                                    {
                                                                                        assignment
                                                                                            .active_hold
                                                                                            .reason
                                                                                    }
                                                                                    {assignment
                                                                                        .active_hold
                                                                                        .eta_date
                                                                                        ? ` · ETA ${formatDate(assignment.active_hold.eta_date)}`
                                                                                        : ''}
                                                                                </span>
                                                                            </p>
                                                                        )}
                                                                        {assignment.assignment_notes &&
                                                                            !assignment.active_hold && (
                                                                                <p className="truncate text-[11px] text-ink-muted">
                                                                                    <span className="font-medium text-ink">
                                                                                        Catatan:
                                                                                    </span>{' '}
                                                                                    {
                                                                                        assignment.assignment_notes
                                                                                    }
                                                                                </p>
                                                                            )}
                                                                    </div>
                                                                </div>
                                                            </TableCell>
                                                            <TableCell className="py-2.5">
                                                                <div className="flex flex-col items-start gap-1">
                                                                    <CategoryBadge
                                                                        category={
                                                                            assignment.category
                                                                        }
                                                                    />
                                                                    <StatusBadge
                                                                        status={
                                                                            assignment.status
                                                                        }
                                                                        compact
                                                                    />
                                                                </div>
                                                            </TableCell>
                                                            <TableCell className="py-2.5">
                                                                <div className="space-y-1.5">
                                                                    <ProgressBar
                                                                        percent={
                                                                            assignment.progress_percent ??
                                                                            0
                                                                        }
                                                                    />
                                                                    {assignment.time_log !==
                                                                        null &&
                                                                    !isHeld ? (
                                                                        <LiveTimer
                                                                            elapsedSeconds={
                                                                                assignment
                                                                                    .time_log
                                                                                    .elapsed_seconds
                                                                            }
                                                                            state={
                                                                                assignment
                                                                                    .time_log
                                                                                    .state
                                                                            }
                                                                        />
                                                                    ) : isHeld ? (
                                                                        <span className="inline-flex items-center gap-1 text-[11px] text-amber-800 dark:text-amber-200">
                                                                            <PauseCircle className="size-3" />
                                                                            SLA
                                                                            dijeda
                                                                        </span>
                                                                    ) : (
                                                                        <span className="text-[11px] text-ink-subtle">
                                                                            Belum
                                                                            dimulai
                                                                        </span>
                                                                    )}
                                                                </div>
                                                            </TableCell>
                                                            <TableCell className="py-2.5">
                                                                {assignment.deadline_date ? (
                                                                    <div className="space-y-0.5 text-[11.5px]">
                                                                        <p className="font-medium text-ink tabular-nums">
                                                                            {formatDate(
                                                                                assignment.deadline_date,
                                                                            )}
                                                                        </p>
                                                                        <p
                                                                            className={
                                                                                DEADLINE_TEXT[
                                                                                    assignment
                                                                                        .deadline_state
                                                                                ]
                                                                            }
                                                                        >
                                                                            {
                                                                                assignment.deadline_label
                                                                            }
                                                                        </p>
                                                                    </div>
                                                                ) : (
                                                                    <span className="text-xs text-ink-subtle">
                                                                        —
                                                                    </span>
                                                                )}
                                                            </TableCell>
                                                            <TableCell className="py-2.5 text-right">
                                                                <AssignmentQuickActions
                                                                    assignment={
                                                                        assignment
                                                                    }
                                                                    tenant={
                                                                        tenant
                                                                    }
                                                                    onOpenShift={(
                                                                        wo,
                                                                        mode,
                                                                    ) =>
                                                                        setShiftDialog(
                                                                            {
                                                                                wo,
                                                                                mode,
                                                                            },
                                                                        )
                                                                    }
                                                                    onOpenHold={(
                                                                        wo,
                                                                    ) =>
                                                                        setHoldTarget(
                                                                            wo,
                                                                        )
                                                                    }
                                                                    onOpenSubmit={(
                                                                        wo,
                                                                    ) =>
                                                                        setSubmitTarget(
                                                                            wo,
                                                                        )
                                                                    }
                                                                    onOpenResumeHold={(
                                                                        wo,
                                                                    ) => {
                                                                        resumeForm.reset();
                                                                        setResumeTarget(
                                                                            wo,
                                                                        );
                                                                    }}
                                                                    compact
                                                                />
                                                            </TableCell>
                                                        </TableRow>
                                                    );
                                                },
                                            )}
                                        </TableBody>
                                    </Table>
                                </div>

                                {/* Mobile Compact List */}
                                <div className="divide-y divide-border lg:hidden">
                                    {assignments.data.map((assignment) => {
                                        const isHeld =
                                            assignment.status === 'on_hold';
                                        return (
                                            <article
                                                key={assignment.id}
                                                className="space-y-2 p-3.5"
                                            >
                                                <div className="flex flex-wrap items-center justify-between gap-1.5">
                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                        <span
                                                            className={cn(
                                                                'size-2 rounded-full',
                                                                DEADLINE_DOT[
                                                                    assignment
                                                                        .deadline_state
                                                                ],
                                                            )}
                                                        />
                                                        <span className="rounded-sm border border-border bg-surface-raised px-1.5 py-0.5 font-mono text-[11px] font-semibold text-ink">
                                                            {
                                                                assignment.nomor_wo
                                                            }
                                                        </span>
                                                        <CategoryBadge
                                                            category={
                                                                assignment.category
                                                            }
                                                        />
                                                        <StatusBadge
                                                            status={
                                                                assignment.status
                                                            }
                                                            compact
                                                        />
                                                    </div>
                                                    {assignment.time_log !==
                                                        null &&
                                                        !isHeld && (
                                                            <LiveTimer
                                                                elapsedSeconds={
                                                                    assignment
                                                                        .time_log
                                                                        .elapsed_seconds
                                                                }
                                                                state={
                                                                    assignment
                                                                        .time_log
                                                                        .state
                                                                }
                                                            />
                                                        )}
                                                </div>
                                                <Link
                                                    href={showWorkOrder({
                                                        tenant,
                                                        workOrder:
                                                            assignment.id,
                                                    })}
                                                    className="block text-sm font-semibold leading-snug text-ink hover:text-brand"
                                                >
                                                    {assignment.title}
                                                </Link>
                                                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-subtle">
                                                    <span className="truncate">
                                                        {assignment.location ??
                                                            assignment.target_unit_label ??
                                                            '—'}
                                                        {assignment.deadline_date
                                                            ? ` · ${formatDate(assignment.deadline_date)}`
                                                            : ''}
                                                    </span>
                                                    <ProgressBar
                                                        percent={
                                                            assignment.progress_percent ??
                                                            0
                                                        }
                                                    />
                                                </div>
                                                {assignment.active_hold && (
                                                    <p className="rounded-md border border-amber-300/80 bg-amber-50/80 px-2.5 py-1 text-[11px] text-amber-950 dark:border-amber-500/40 dark:bg-amber-950/35 dark:text-amber-100">
                                                        <PauseCircle className="mr-1 inline size-3" />
                                                        {
                                                            assignment
                                                                .active_hold
                                                                .category_label
                                                        }
                                                        :{' '}
                                                        {
                                                            assignment
                                                                .active_hold
                                                                .reason
                                                        }
                                                    </p>
                                                )}
                                                <div className="flex justify-start pt-1">
                                                    <AssignmentQuickActions
                                                        assignment={assignment}
                                                        tenant={tenant}
                                                        onOpenShift={(
                                                            wo,
                                                            mode,
                                                        ) =>
                                                            setShiftDialog({
                                                                wo,
                                                                mode,
                                                            })
                                                        }
                                                        onOpenHold={(wo) =>
                                                            setHoldTarget(wo)
                                                        }
                                                        onOpenSubmit={(wo) =>
                                                            setSubmitTarget(wo)
                                                        }
                                                        onOpenResumeHold={(
                                                            wo,
                                                        ) => {
                                                            resumeForm.reset();
                                                            setResumeTarget(wo);
                                                        }}
                                                    />
                                                </div>
                                            </article>
                                        );
                                    })}
                                </div>

                                <Pagination
                                    currentPage={assignments.current_page}
                                    lastPage={assignments.last_page}
                                    onPageChange={(page) =>
                                        navigateWith({ page })
                                    }
                                />
                            </>
                        )
                    ) : pool_work_orders.length === 0 ? (
                        <div className="p-10 text-center">
                            <Radio
                                className="mx-auto size-8 text-ink-subtle"
                                aria-hidden="true"
                            />
                            <p className="mt-2 text-sm font-medium text-ink">
                                Papan Unit saat ini kosong.
                            </p>
                            <p className="mt-0.5 text-xs text-ink-muted">
                                Tidak ada Work Order terbuka atau estafet shift
                                yang menunggu diambil di unit Anda.
                            </p>
                        </div>
                    ) : (
                        <>
                            {/* Desktop Pool Dense Table */}
                            <div className="hidden overflow-x-auto lg:block">
                                <Table>
                                    <TableHeader>
                                        <TableRow className="bg-surface-raised/60 hover:bg-surface-raised/60">
                                            <TableHead className="min-w-[320px] text-[11px] font-semibold uppercase tracking-wide">
                                                WO &amp; Pekerjaan
                                            </TableHead>
                                            <TableHead className="w-[190px] text-[11px] font-semibold uppercase tracking-wide">
                                                Prioritas &amp; Tipe
                                            </TableHead>
                                            <TableHead className="w-[170px] text-[11px] font-semibold uppercase tracking-wide">
                                                Keahlian &amp; Progres
                                            </TableHead>
                                            <TableHead className="w-[140px] text-[11px] font-semibold uppercase tracking-wide">
                                                Deadline
                                            </TableHead>
                                            <TableHead className="w-[190px] text-right text-[11px] font-semibold uppercase tracking-wide">
                                                Aksi
                                            </TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {pool_work_orders.map((item) => {
                                            const isHandover =
                                                item.pool_action ===
                                                'take_handover';
                                            return (
                                                <TableRow
                                                    key={item.id}
                                                    onClick={() =>
                                                        router.visit(
                                                            showWorkOrder({
                                                                tenant,
                                                                workOrder:
                                                                    item.id,
                                                            }),
                                                        )
                                                    }
                                                    className={cn(
                                                        'cursor-pointer align-top transition-colors hover:bg-surface-raised/50',
                                                        item.matches_position &&
                                                            'bg-brand-soft/15',
                                                    )}
                                                >
                                                    <TableCell className="py-2.5">
                                                        <div className="flex items-start gap-2.5">
                                                            <span
                                                                className={cn(
                                                                    'mt-1.5 size-2 shrink-0 rounded-full',
                                                                    DEADLINE_DOT[
                                                                        item
                                                                            .deadline_state
                                                                    ],
                                                                )}
                                                                title={
                                                                    item.deadline_label
                                                                }
                                                            />
                                                            <div className="min-w-0 flex-1 space-y-1">
                                                                <div className="flex flex-wrap items-center gap-1.5">
                                                                    <span className="rounded-sm border border-border bg-surface-raised px-1.5 py-0.5 font-mono text-[11px] font-semibold text-ink">
                                                                        {
                                                                            item.nomor_wo
                                                                        }
                                                                    </span>
                                                                    {item.is_cross_branch &&
                                                                        item.origin_tenant_code && (
                                                                            <span className="rounded-sm border border-brand/25 bg-brand-soft px-1.5 py-0.5 font-mono text-[10px] font-semibold text-brand-deep uppercase dark:text-brand-strong">
                                                                                Dari{' '}
                                                                                {
                                                                                    item.origin_tenant_code
                                                                                }
                                                                            </span>
                                                                        )}
                                                                </div>
                                                                <Link
                                                                    href={showWorkOrder(
                                                                        {
                                                                            tenant,
                                                                            workOrder:
                                                                                item.id,
                                                                        },
                                                                    )}
                                                                    onClick={(
                                                                        e,
                                                                    ) =>
                                                                        e.stopPropagation()
                                                                    }
                                                                    className="block truncate text-[13px] font-semibold text-ink hover:text-brand"
                                                                >
                                                                    {item.title}
                                                                </Link>
                                                                <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-ink-subtle">
                                                                    {item.location && (
                                                                        <span className="inline-flex items-center gap-1 text-ink-muted">
                                                                            <MapPin className="size-3 shrink-0" />
                                                                            {
                                                                                item.location
                                                                            }
                                                                        </span>
                                                                    )}
                                                                    <span>
                                                                        {
                                                                            item.target_unit_label
                                                                        }
                                                                    </span>
                                                                    {item.pic_leader_name && (
                                                                        <span className="inline-flex items-center gap-1">
                                                                            <ShieldCheck className="size-3 shrink-0" />
                                                                            {
                                                                                item.pic_leader_name
                                                                            }
                                                                        </span>
                                                                    )}
                                                                </p>
                                                                {isHandover &&
                                                                    (item.handover_from_name ||
                                                                        item.handover_notes) && (
                                                                        <p className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-indigo-200 bg-indigo-50/80 px-2 py-0.5 text-[11px] text-indigo-950 dark:border-indigo-500/35 dark:bg-indigo-950/40 dark:text-indigo-100">
                                                                            <RefreshCw className="size-3 shrink-0" />
                                                                            <span className="truncate">
                                                                                Estafet{' '}
                                                                                {item.handover_from_name ??
                                                                                    'shift lalu'}
                                                                                {item.handover_next_shift
                                                                                    ? ` → ${SHIFT_LABEL[item.handover_next_shift] ?? item.handover_next_shift}`
                                                                                    : ''}
                                                                                {item.handover_notes
                                                                                    ? `: "${item.handover_notes}"`
                                                                                    : ''}
                                                                            </span>
                                                                        </p>
                                                                    )}
                                                                {item
                                                                    .active_workers
                                                                    .length >
                                                                    0 && (
                                                                    <div className="flex flex-wrap items-center gap-1 text-[10.5px] text-ink-subtle">
                                                                        <Users className="size-3 shrink-0" />
                                                                        {item.active_workers.map(
                                                                            (
                                                                                name,
                                                                            ) => (
                                                                                <span
                                                                                    key={
                                                                                        name
                                                                                    }
                                                                                    className="rounded-full border border-border bg-surface-raised px-1.5 py-0.5 font-medium text-ink"
                                                                                >
                                                                                    {
                                                                                        name
                                                                                    }
                                                                                </span>
                                                                            ),
                                                                        )}
                                                                    </div>
                                                                )}
                                                            </div>
                                                        </div>
                                                    </TableCell>
                                                    <TableCell className="py-2.5">
                                                        <div className="flex flex-col items-start gap-1">
                                                            <CategoryBadge
                                                                category={
                                                                    item.category
                                                                }
                                                            />
                                                            {isHandover ? (
                                                                <span className="inline-flex items-center gap-1 rounded-sm border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-800 dark:border-indigo-500/35 dark:bg-indigo-950/60 dark:text-indigo-200">
                                                                    <RefreshCw className="size-2.5" />
                                                                    Perlu
                                                                    Estafet
                                                                </span>
                                                            ) : item.is_unclaimed ? (
                                                                <span className="inline-flex items-center gap-1 rounded-sm border border-brand/25 bg-brand-soft px-1.5 py-0.5 text-[10px] font-semibold text-brand-deep dark:text-brand-strong">
                                                                    <Radio className="size-2.5" />
                                                                    Open Pool
                                                                </span>
                                                            ) : (
                                                                <span className="inline-flex items-center gap-1 rounded-sm border border-info/30 bg-info-subtle px-1.5 py-0.5 text-[10px] font-semibold text-info">
                                                                    <Users className="size-2.5" />
                                                                    Aktif Tim
                                                                </span>
                                                            )}
                                                            {item.matches_position && (
                                                                <span className="inline-flex items-center rounded-full border border-emerald-200 bg-success-subtle px-1.5 py-0.5 text-[10px] font-semibold text-success">
                                                                    Sesuai
                                                                    Keahlian
                                                                </span>
                                                            )}
                                                        </div>
                                                    </TableCell>
                                                    <TableCell className="py-2.5">
                                                        <div className="space-y-1.5">
                                                            <p className="truncate text-[11.5px] font-medium text-ink">
                                                                {item.target_position_name ??
                                                                    'Umum'}
                                                            </p>
                                                            <ProgressBar
                                                                percent={
                                                                    item.progress_percent ??
                                                                    0
                                                                }
                                                            />
                                                        </div>
                                                    </TableCell>
                                                    <TableCell className="py-2.5">
                                                        {item.deadline_date ? (
                                                            <div className="space-y-0.5 text-[11.5px]">
                                                                <p className="font-medium text-ink tabular-nums">
                                                                    {formatDate(
                                                                        item.deadline_date,
                                                                    )}
                                                                </p>
                                                                <p
                                                                    className={
                                                                        DEADLINE_TEXT[
                                                                            item
                                                                                .deadline_state
                                                                        ]
                                                                    }
                                                                >
                                                                    {
                                                                        item.deadline_label
                                                                    }
                                                                </p>
                                                            </div>
                                                        ) : (
                                                            <span className="text-xs text-ink-subtle">
                                                                —
                                                            </span>
                                                        )}
                                                    </TableCell>
                                                    <TableCell className="py-2.5 text-right">
                                                        <PoolClaimButton
                                                            item={item}
                                                            tenant={tenant}
                                                            compact
                                                        />
                                                    </TableCell>
                                                </TableRow>
                                            );
                                        })}
                                    </TableBody>
                                </Table>
                            </div>

                            {/* Mobile Pool Compact List */}
                            <div className="divide-y divide-border lg:hidden">
                                {pool_work_orders.map((item) => {
                                    const isHandover =
                                        item.pool_action === 'take_handover';
                                    return (
                                        <article
                                            key={item.id}
                                            className="space-y-2 p-3.5"
                                        >
                                            <div className="flex flex-wrap items-center gap-1.5">
                                                <span
                                                    className={cn(
                                                        'size-2 rounded-full',
                                                        DEADLINE_DOT[
                                                            item.deadline_state
                                                        ],
                                                    )}
                                                />
                                                <span className="rounded-sm border border-border bg-surface-raised px-1.5 py-0.5 font-mono text-[11px] font-semibold text-ink">
                                                    {item.nomor_wo}
                                                </span>
                                                <CategoryBadge
                                                    category={item.category}
                                                />
                                                {isHandover ? (
                                                    <span className="inline-flex items-center gap-1 rounded-sm border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-800">
                                                        Estafet
                                                    </span>
                                                ) : item.is_unclaimed ? (
                                                    <span className="rounded-sm border border-brand/25 bg-brand-soft px-1.5 py-0.5 text-[10px] font-semibold text-brand-deep">
                                                        Open Pool
                                                    </span>
                                                ) : (
                                                    <span className="rounded-sm border border-info/30 bg-info-subtle px-1.5 py-0.5 text-[10px] font-semibold text-info">
                                                        Aktif Tim
                                                    </span>
                                                )}
                                                {item.matches_position && (
                                                    <span className="rounded-full border border-emerald-200 bg-success-subtle px-1.5 py-0.5 text-[10px] font-semibold text-success">
                                                        Sesuai
                                                    </span>
                                                )}
                                            </div>
                                            <Link
                                                href={showWorkOrder({
                                                    tenant,
                                                    workOrder: item.id,
                                                })}
                                                className="block text-sm font-semibold leading-snug text-ink hover:text-brand"
                                            >
                                                {item.title}
                                            </Link>
                                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-subtle">
                                                <span className="inline-flex items-center gap-1">
                                                    <CalendarDays className="size-3" />
                                                    {item.deadline_date
                                                        ? formatDate(
                                                              item.deadline_date,
                                                          )
                                                        : '—'}{' '}
                                                    ·{' '}
                                                    {item.target_position_name ??
                                                        'Umum'}
                                                </span>
                                                <ProgressBar
                                                    percent={
                                                        item.progress_percent ??
                                                        0
                                                    }
                                                />
                                            </div>
                                            {isHandover &&
                                                item.handover_notes && (
                                                    <p className="rounded-md border border-indigo-200 bg-indigo-50/80 px-2.5 py-1 text-[11px] text-indigo-950">
                                                        &ldquo;
                                                        {item.handover_notes}
                                                        &rdquo;
                                                    </p>
                                                )}
                                            <div className="flex justify-end pt-1">
                                                <PoolClaimButton
                                                    item={item}
                                                    tenant={tenant}
                                                />
                                            </div>
                                        </article>
                                    );
                                })}
                            </div>
                        </>
                    )}
                </section>
            </div>

            {shiftDialog && (
                <ShiftLogDialog
                    key={`shift-${shiftDialog.wo.id}-${shiftDialog.mode}`}
                    open
                    onOpenChange={(next) => {
                        if (!next) setShiftDialog(null);
                    }}
                    workOrderId={shiftDialog.wo.id}
                    tenant={tenant}
                    mode={shiftDialog.mode}
                    currentProgress={shiftDialog.wo.progress_percent ?? 0}
                    fromMy
                />
            )}

            {holdTarget && (
                <PlaceHoldDialog
                    key={`hold-${holdTarget.id}`}
                    open
                    onOpenChange={(next) => {
                        if (!next) setHoldTarget(null);
                    }}
                    workOrderId={holdTarget.id}
                    workOrderTitle={holdTarget.title}
                    tenant={tenant}
                    activeTenantId={holdTarget.tenant_id ?? null}
                    purchasingDepartments={purchasing_departments}
                    targetBranches={targetBranches}
                    fromMy
                />
            )}

            {submitTarget && (
                <SubmitResultDialog
                    key={`submit-${submitTarget.id}`}
                    open
                    onOpenChange={(next) => {
                        if (!next) setSubmitTarget(null);
                    }}
                    workOrderId={submitTarget.id}
                    nomorWo={submitTarget.nomor_wo}
                    tenant={tenant}
                    fromMy
                />
            )}

            <Dialog
                open={resumeTarget !== null}
                onOpenChange={(next) => {
                    if (!next) {
                        resumeForm.reset();
                        setResumeTarget(null);
                    }
                }}
            >
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>
                            Lanjutkan Pengerjaan {resumeTarget?.nomor_wo}
                        </DialogTitle>
                        <DialogDescription>
                            Kendala akan ditandai teratasi, jam SLA aktif
                            kembali, dan deadline otomatis menyesuaikan lama
                            hari kerja selama WO tertunda.
                        </DialogDescription>
                    </DialogHeader>
                    <form
                        className="space-y-3.5"
                        onSubmit={(e) => {
                            e.preventDefault();
                            if (!resumeTarget) return;
                            resumeForm.post(
                                resumeHoldRoute.url({
                                    tenant,
                                    workOrder: resumeTarget.id,
                                }),
                                {
                                    preserveScroll: true,
                                    onSuccess: () => {
                                        resumeForm.reset();
                                        setResumeTarget(null);
                                    },
                                },
                            );
                        }}
                    >
                        <div className="space-y-1.5">
                            <Label
                                htmlFor="my-resume-notes"
                                className="text-xs"
                            >
                                Catatan Penyelesaian Kendala (opsional)
                            </Label>
                            <Textarea
                                id="my-resume-notes"
                                rows={3}
                                placeholder="Contoh: Barang sudah diterima dan siap dipasang."
                                value={resumeForm.data.resolution_notes}
                                onChange={(e) =>
                                    resumeForm.setData(
                                        'resolution_notes',
                                        e.target.value,
                                    )
                                }
                                className="text-xs"
                            />
                        </div>
                        <DialogFooter>
                            <Button
                                type="button"
                                variant="secondary"
                                onClick={() => setResumeTarget(null)}
                            >
                                Batal
                            </Button>
                            <Button
                                type="submit"
                                disabled={resumeForm.processing}
                            >
                                Konfirmasi &amp; Lanjutkan
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>
        </>
    );
}

MyAssignments.layout = {
    breadcrumbs: [{ title: 'Work Order' }, { title: 'Tugasan Saya' }],
    title: 'Tugasan Saya',
    description:
        'Work Order yang ditugaskan kepada Anda — catat shift, laporkan kendala, dan serahkan hasil langsung dari satu daftar',
};
