import { Head, Link, router, useForm } from '@inertiajs/react';
import type { InertiaConfig } from '@inertiajs/core';
import {
    AlertCircle,
    Briefcase,
    Building2,
    CalendarDays,
    Camera,
    CheckCircle2,
    ChevronLeft,
    ChevronRight,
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
import React, { useState } from 'react';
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

const POOL_FILTER_TABS: { key: NonNullable<PageProps['filters']>['pool_filter']; label: string }[] = [
    { key: 'all', label: 'Semua Papan Unit' },
    { key: 'handover', label: 'Perlu Estafet' },
    { key: 'unclaimed', label: 'Belum Diambil' },
    { key: 'matched', label: 'Sesuai Keahlian' },
    { key: 'active', label: 'Bisa Gabung Bantu' },
];

const SHIFT_LABEL: Record<string, string> = {
    pagi: 'Shift Pagi',
    siang: 'Shift Siang',
    malam: 'Shift Malam',
    non_shift: 'Non-Shift',
};

const STATUS_TABS: { key: string; label: string }[] = [
    { key: 'all', label: 'Semua' },
    { key: 'new', label: 'Baru Ditugaskan' },
    { key: 'in_progress', label: 'Sedang Dikerjakan' },
    { key: 'on_hold', label: 'Tertunda' },
    { key: 'revision', label: 'Perlu Revisi' },
];

const formatDate = (value: string): string =>
    new Date(value).toLocaleDateString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
    });

function DeadlineRail({
    state,
    label,
}: {
    state: DeadlineState;
    label: string;
}) {
    const colors: Record<DeadlineState, string> = {
        on_track: 'bg-success',
        due_soon: 'bg-warning',
        overdue: 'bg-danger',
        escalated: 'bg-escalation',
    };

    return (
        <div
            className={cn(
                'absolute inset-y-4 left-0 w-1 rounded-r-full',
                colors[state],
            )}
            aria-label={label}
            title={label}
        />
    );
}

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
            className="flex items-center justify-center gap-1"
            aria-label="Halaman Tugasan Saya"
        >
            <Button
                variant="outline"
                size="sm"
                disabled={currentPage === 1}
                onClick={() => onPageChange(currentPage - 1)}
                aria-label="Halaman sebelumnya"
            >
                <ChevronLeft aria-hidden className="size-4" />
            </Button>

            <div className="flex items-center gap-1" role="group" aria-label="Nomor halaman">
                {pages.map((page) => (
                    <Button
                        key={page}
                        variant={page === currentPage ? 'default' : 'outline'}
                        size="sm"
                        onClick={() => {
                            if (page !== currentPage) onPageChange(page);
                        }}
                        aria-label={`Halaman ${page}`}
                        aria-current={page === currentPage ? 'page' : undefined}
                    >
                        {page}
                    </Button>
                ))}
            </div>

            <Button
                variant="outline"
                size="sm"
                disabled={currentPage === lastPage}
                onClick={() => onPageChange(currentPage + 1)}
                aria-label="Halaman selanjutnya"
            >
                <ChevronRight aria-hidden className="size-4" />
            </Button>
        </nav>
    );
}

function AssignmentCard({
    assignment,
    tenant,
    onOpenShift,
    onOpenHold,
    onOpenSubmit,
    onOpenResumeHold,
}: {
    assignment: Assignment;
    tenant: string;
    onOpenShift: (wo: Assignment, mode: 'shift_done' | 'progress_update') => void;
    onOpenHold: (wo: Assignment) => void;
    onOpenSubmit: (wo: Assignment) => void;
    onOpenResumeHold: (wo: Assignment) => void;
}) {
    const [pendingAction, setPendingAction] = useState<string | null>(null);

    const isHeld = assignment.status === 'on_hold';
    const state = assignment.time_log?.state ?? 'not_started';
    const canAccept = !isHeld && (assignment.time_log === null || state === 'not_started');
    const canStart = !isHeld && state === 'accepted';
    const canPause = !isHeld && state === 'running';
    const canResume = !isHeld && state === 'paused';
    const isRunningOrPaused = state === 'running' || state === 'paused';
    const canSubmit = ['assigned', 'in_progress', 'revision'].includes(assignment.status);
    const progress = Math.min(100, Math.max(0, assignment.progress_percent ?? 0));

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

    return (
        <article className="relative overflow-hidden rounded-xl border border-border bg-card p-4 pl-5 shadow-card transition-colors hover:border-border-strong sm:p-5 sm:pl-6">
            <DeadlineRail
                state={assignment.deadline_state}
                label={assignment.deadline_label}
            />

            <div className="space-y-3">
                {/* Top Header Row */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center rounded-sm border border-border bg-surface-raised px-2 py-0.5 font-mono text-xs font-semibold text-ink">
                            {assignment.nomor_wo}
                        </span>
                        <CategoryBadge category={assignment.category} />
                        <StatusBadge status={assignment.status} compact />
                        {assignment.is_cross_branch && assignment.origin_tenant_code && (
                            <span className="inline-flex items-center rounded-sm border border-brand/25 bg-brand-soft px-2 py-0.5 font-mono text-[10px] font-semibold text-brand-deep uppercase dark:text-brand-strong">
                                Dari {assignment.origin_tenant_code}
                            </span>
                        )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        {assignment.time_log !== null && !isHeld && (
                            <LiveTimer
                                elapsedSeconds={assignment.time_log.elapsed_seconds}
                                state={assignment.time_log.state}
                            />
                        )}
                        <span className="rounded-sm border border-brand/25 bg-brand-soft px-2 py-0.5 font-mono text-[11px] font-bold text-brand-deep tabular-nums dark:text-brand-strong">
                            {progress}%
                        </span>
                    </div>
                </div>

                {/* Title + Description */}
                <div>
                    <Link
                        href={showWorkOrder({ tenant, workOrder: assignment.id })}
                        className="text-sm font-bold leading-snug text-ink hover:text-brand focus-visible:ring-2 focus-visible:ring-brand focus-visible:outline-none sm:text-base"
                    >
                        {assignment.title}
                    </Link>
                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-ink-muted">
                        {assignment.description}
                    </p>
                </div>

                {/* Progress Strip */}
                {progress > 0 && (
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-sunken">
                        <div
                            className="h-full rounded-full bg-brand transition-[width]"
                            style={{ width: `${progress}%` }}
                        />
                    </div>
                )}

                {/* Active Hold Callout */}
                {assignment.active_hold && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300/80 bg-amber-50/75 px-3 py-2 text-xs text-amber-950 dark:border-amber-500/40 dark:bg-amber-950/30 dark:text-amber-100">
                        <div className="min-w-0 space-y-0.5">
                            <p className="font-semibold">
                                <PauseCircle className="mr-1 inline size-3.5" aria-hidden="true" />
                                Tertunda — {assignment.active_hold.category_label}
                            </p>
                            <p className="truncate text-[11px] text-amber-900/90 dark:text-amber-200/90">
                                {assignment.active_hold.reason}
                                {assignment.active_hold.eta_date
                                    ? ` · ETA ${formatDate(assignment.active_hold.eta_date)}`
                                    : ''}
                            </p>
                        </div>
                        <Button
                            type="button"
                            size="sm"
                            onClick={() => onOpenResumeHold(assignment)}
                            className="h-8 shrink-0 bg-amber-700 text-xs text-white hover:bg-amber-800"
                        >
                            <Play className="size-3" aria-hidden="true" />
                            Lanjutkan WO
                        </Button>
                    </div>
                )}

                {/* Dense Meta Grid */}
                <dl className="grid grid-cols-1 gap-x-4 gap-y-1.5 text-xs text-ink-subtle sm:grid-cols-2 lg:grid-cols-4">
                    <div className="flex items-center gap-1.5 truncate">
                        <UserCheck aria-hidden="true" className="size-3.5 shrink-0" />
                        <span className="truncate">
                            Dari:{' '}
                            <strong className="font-medium text-ink">
                                {assignment.assigner_name ?? '—'}
                            </strong>
                        </span>
                    </div>
                    <div className="flex items-center gap-1.5 truncate">
                        <Building2 aria-hidden="true" className="size-3.5 shrink-0" />
                        <span className="truncate">
                            {assignment.target_unit_label ?? assignment.target_department ?? '—'}
                            {assignment.work_type_label ? ` · ${assignment.work_type_label}` : ''}
                        </span>
                    </div>
                    {assignment.location && (
                        <div className="flex items-center gap-1.5 truncate">
                            <MapPin aria-hidden="true" className="size-3.5 shrink-0" />
                            <span className="truncate font-medium text-ink-muted">
                                {assignment.location}
                            </span>
                        </div>
                    )}
                    {assignment.deadline_date && (
                        <div className="flex items-center gap-1.5">
                            <CalendarDays aria-hidden="true" className="size-3.5 shrink-0" />
                            <span className="truncate tabular-nums">
                                {formatDate(assignment.deadline_date)} ·{' '}
                                <strong className="font-semibold text-ink">
                                    {assignment.deadline_label}
                                </strong>
                            </span>
                        </div>
                    )}
                </dl>

                {assignment.assignment_notes && (
                    <p className="rounded-md border border-border/70 bg-surface-raised/60 px-2.5 py-1.5 text-[11px] text-ink-muted">
                        <span className="font-semibold text-ink">Catatan Penugasan:</span>{' '}
                        {assignment.assignment_notes}
                    </p>
                )}

                {/* Inline Quick Actions */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                    <div className="flex flex-wrap items-center gap-2">
                        {canAccept && (
                            <Button
                                size="sm"
                                className="h-9"
                                disabled={pendingAction !== null}
                                onClick={() => triggerTime('accept')}
                            >
                                Terima Penugasan
                            </Button>
                        )}
                        {canStart && (
                            <Button
                                size="sm"
                                className="h-9"
                                disabled={pendingAction !== null}
                                onClick={() => triggerTime('start')}
                            >
                                <Play className="size-3.5" aria-hidden="true" />
                                Mulai Bekerja
                            </Button>
                        )}
                        {canPause && (
                            <Button
                                size="sm"
                                variant="outline"
                                className="h-9"
                                disabled={pendingAction !== null}
                                onClick={() => triggerTime('pause')}
                            >
                                Jeda
                            </Button>
                        )}
                        {canResume && (
                            <Button
                                size="sm"
                                className="h-9"
                                disabled={pendingAction !== null}
                                onClick={() => triggerTime('resume')}
                            >
                                <Play className="size-3.5" aria-hidden="true" />
                                Lanjutkan Timer
                            </Button>
                        )}

                        {!isHeld && (
                            <Button
                                type="button"
                                size="sm"
                                variant={isRunningOrPaused ? 'secondary' : 'outline'}
                                className="h-9"
                                onClick={() =>
                                    onOpenShift(
                                        assignment,
                                        isRunningOrPaused ? 'shift_done' : 'progress_update',
                                    )
                                }
                            >
                                <MessageSquarePlus className="size-3.5" aria-hidden="true" />
                                {isRunningOrPaused ? 'Selesai Shift' : 'Catat Progres'}
                            </Button>
                        )}

                        {!isHeld && canSubmit && (
                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-9 border-amber-300 text-amber-800 hover:bg-amber-50 dark:border-amber-500/40 dark:text-amber-200"
                                onClick={() => onOpenHold(assignment)}
                            >
                                <TriangleAlert className="size-3.5" aria-hidden="true" />
                                Kendala
                            </Button>
                        )}

                        {!isHeld && canSubmit && (
                            <Button
                                type="button"
                                size="sm"
                                className="h-9 bg-emerald-700 text-white hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
                                onClick={() => onOpenSubmit(assignment)}
                            >
                                <Send className="size-3.5" aria-hidden="true" />
                                Serahkan Hasil
                            </Button>
                        )}
                    </div>

                    <div className="flex items-center gap-2">
                        {assignment.attachments_count > 0 && (
                            <span className="inline-flex items-center gap-1 text-[11px] text-ink-subtle tabular-nums">
                                <Camera aria-hidden="true" className="size-3.5" />
                                {assignment.attachments_count}
                            </span>
                        )}
                        <Button size="sm" variant="ghost" className="h-9 text-xs" asChild>
                            <Link href={showWorkOrder({ tenant, workOrder: assignment.id })}>
                                Buka Detail
                                <ChevronRight className="size-3.5" aria-hidden="true" />
                            </Link>
                        </Button>
                    </div>
                </div>
            </div>
        </article>
    );
}

function PoolWorkOrderCard({
    item,
    tenant,
}: {
    item: PoolWorkOrder;
    tenant: string;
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

    return (
        <article
            className={cn(
                'relative overflow-hidden rounded-xl border bg-card p-4 pl-5 shadow-card transition-colors sm:p-5 sm:pl-6',
                item.matches_position
                    ? 'border-brand/40 hover:border-brand'
                    : 'border-border hover:border-border-strong',
            )}
        >
            <DeadlineRail
                state={item.deadline_state}
                label={item.deadline_label}
            />

            <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center rounded-sm border border-border bg-surface-raised px-2 py-0.5 font-mono text-xs font-semibold text-ink">
                            {item.nomor_wo}
                        </span>
                        <CategoryBadge category={item.category} />
                        <StatusBadge status={item.status} compact />
                        {isHandover ? (
                            <span className="inline-flex items-center gap-1 rounded-sm border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-800 dark:border-indigo-500/35 dark:bg-indigo-950/60 dark:text-indigo-200">
                                <RefreshCw className="size-2.5" aria-hidden="true" />
                                Perlu Estafet
                                {item.handover_next_shift
                                    ? ` → ${SHIFT_LABEL[item.handover_next_shift] ?? item.handover_next_shift}`
                                    : ''}
                            </span>
                        ) : item.is_unclaimed ? (
                            <span className="inline-flex items-center gap-1 rounded-sm border border-brand/25 bg-brand-soft px-2 py-0.5 text-[10px] font-semibold text-brand-deep dark:text-brand-strong">
                                <Radio className="size-2.5" aria-hidden="true" />
                                Open Pool · Belum Diambil
                            </span>
                        ) : (
                            <span className="inline-flex items-center gap-1 rounded-sm border border-info/30 bg-info-subtle px-2 py-0.5 text-[10px] font-semibold text-info">
                                <Users className="size-2.5" aria-hidden="true" />
                                Aktif Tim
                            </span>
                        )}
                        {item.matches_position && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-success-subtle px-2 py-0.5 text-[10px] font-semibold text-success">
                                Sesuai Keahlian
                            </span>
                        )}
                        {item.is_cross_branch && item.origin_tenant_code && (
                            <span className="inline-flex items-center rounded-sm border border-brand/25 bg-brand-soft px-2 py-0.5 font-mono text-[10px] font-semibold text-brand-deep uppercase dark:text-brand-strong">
                                Dari {item.origin_tenant_code}
                            </span>
                        )}
                    </div>

                    {item.progress_percent > 0 && (
                        <span className="rounded-sm border border-brand/25 bg-brand-soft px-2 py-0.5 font-mono text-[11px] font-bold text-brand-deep tabular-nums dark:text-brand-strong">
                            {item.progress_percent}%
                        </span>
                    )}
                </div>

                <div>
                    <Link
                        href={showWorkOrder({ tenant, workOrder: item.id })}
                        className="text-sm font-bold leading-snug text-ink hover:text-brand focus-visible:ring-2 focus-visible:ring-brand focus-visible:outline-none sm:text-base"
                    >
                        {item.title}
                    </Link>
                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-ink-muted">
                        {item.description}
                    </p>
                </div>

                {isHandover && (item.handover_from_name || item.handover_notes) && (
                    <div className="rounded-lg border border-indigo-200/80 bg-indigo-50/75 px-3 py-2 text-xs text-indigo-950 dark:border-indigo-500/35 dark:bg-indigo-950/35 dark:text-indigo-100">
                        <p className="font-semibold">
                            Estafet dari {item.handover_from_name ?? 'shift sebelumnya'}
                            {item.handover_next_shift
                                ? ` · Target ${SHIFT_LABEL[item.handover_next_shift] ?? item.handover_next_shift}`
                                : ''}
                        </p>
                        {item.handover_notes && (
                            <p className="mt-0.5 text-[11px] opacity-90">
                                &ldquo;{item.handover_notes}&rdquo;
                            </p>
                        )}
                    </div>
                )}

                {item.active_workers.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-ink-muted">
                        <span className="font-medium text-ink-subtle">Sedang ditangani:</span>
                        {item.active_workers.map((name) => (
                            <span
                                key={name}
                                className="rounded-full border border-border bg-surface-raised px-2 py-0.5 font-medium text-ink"
                            >
                                {name}
                            </span>
                        ))}
                    </div>
                )}

                <dl className="grid grid-cols-1 gap-x-4 gap-y-1.5 text-xs text-ink-subtle sm:grid-cols-2 lg:grid-cols-4">
                    <div className="flex items-center gap-1.5 truncate">
                        <Building2 aria-hidden="true" className="size-3.5 shrink-0" />
                        <span className="truncate">
                            {item.target_unit_label}
                            {item.work_type_label ? ` · ${item.work_type_label}` : ''}
                        </span>
                    </div>
                    {item.target_position_name && (
                        <div className="flex items-center gap-1.5 truncate">
                            <Briefcase aria-hidden="true" className="size-3.5 shrink-0" />
                            <span className="truncate font-medium text-ink">
                                Keahlian: {item.target_position_name}
                            </span>
                        </div>
                    )}
                    {item.location && (
                        <div className="flex items-center gap-1.5 truncate">
                            <MapPin aria-hidden="true" className="size-3.5 shrink-0" />
                            <span className="truncate font-medium text-ink-muted">
                                {item.location}
                            </span>
                        </div>
                    )}
                    {item.deadline_date && (
                        <div className="flex items-center gap-1.5">
                            <CalendarDays aria-hidden="true" className="size-3.5 shrink-0" />
                            <span className="truncate tabular-nums">
                                {formatDate(item.deadline_date)} ·{' '}
                                <strong className="font-semibold text-ink">
                                    {item.deadline_label}
                                </strong>
                            </span>
                        </div>
                    )}
                    {item.pic_leader_name && (
                        <div className="flex items-center gap-1.5 truncate">
                            <ShieldCheck aria-hidden="true" className="size-3.5 shrink-0" />
                            <span className="truncate">
                                Leader:{' '}
                                <strong className="font-medium text-ink">
                                    {item.pic_leader_name}
                                </strong>
                            </span>
                        </div>
                    )}
                </dl>

                {(item.assignment_notes || item.hod_notes) && (
                    <p className="rounded-md border border-border/70 bg-surface-raised/60 px-2.5 py-1.5 text-[11px] text-ink-muted">
                        <span className="font-semibold text-ink">Arahan Kerja:</span>{' '}
                        {item.assignment_notes || item.hod_notes}
                    </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                    <div className="flex flex-wrap items-center gap-2">
                        <Button
                            type="button"
                            size="sm"
                            disabled={claiming}
                            variant={isJoin ? 'outline' : 'default'}
                            onClick={handleClaim}
                            className={cn(
                                'h-9',
                                isHandover &&
                                    'bg-indigo-700 text-white hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500',
                                isJoin &&
                                    'border-brand/40 text-brand-deep hover:bg-brand-soft/60 dark:text-brand-strong',
                            )}
                        >
                            {isJoin ? (
                                <UserPlus className="size-3.5" aria-hidden="true" />
                            ) : (
                                <Play className="size-3.5" aria-hidden="true" />
                            )}
                            {claiming
                                ? 'Memproses…'
                                : isHandover
                                  ? 'Ambil Estafet & Mulai'
                                  : isJoin
                                    ? 'Gabung Bantu & Mulai'
                                    : 'Ambil & Kerjakan'}
                        </Button>
                        <span className="text-[11px] text-ink-subtle">
                            1-klik otomatis menerima tugas &amp; menjalankan timer kerja
                        </span>
                    </div>

                    <Button size="sm" variant="ghost" className="h-9 text-xs" asChild>
                        <Link href={showWorkOrder({ tenant, workOrder: item.id })}>
                            Buka Detail
                            <ChevronRight className="size-3.5" aria-hidden="true" />
                        </Link>
                    </Button>
                </div>
            </div>
        </article>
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

    const kpis = [
        { label: 'Total Tugas Aktif', value: stats.total, tone: 'text-ink' },
        { label: 'Sedang Dikerjakan', value: stats.inProgress, tone: 'text-brand-deep dark:text-brand-strong' },
        { label: 'Tertunda / Kendala', value: stats.onHold, tone: 'text-warning-ink' },
        {
            label: 'Jatuh Tempo ≤ 1 Hari',
            value: stats.dueSoonOrLate,
            tone: stats.dueSoonOrLate > 0 ? 'text-danger' : 'text-ink-muted',
        },
    ];

    return (
        <>
            <Head title="Tugasan Saya" />

            <div className="mx-auto w-full max-w-[1280px] space-y-3">
                {/* Flash Banners */}
                {flash?.success && (
                    <div
                        role="status"
                        className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-success-subtle px-4 py-2.5 text-xs font-medium text-success"
                    >
                        <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
                        <span>{flash.success}</span>
                    </div>
                )}
                {flash?.error && (
                    <div
                        role="alert"
                        className="flex items-center gap-2 rounded-lg border border-red-200 bg-danger-subtle px-4 py-2.5 text-xs font-medium text-danger"
                    >
                        <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
                        <span>{flash.error}</span>
                    </div>
                )}

                {/* Top View Switcher: Tugas Saya vs Papan Unit (Open Pool) */}
                {showPoolTab && (
                    <section className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-3 py-2 shadow-card">
                        <div
                            className="flex flex-wrap items-center gap-1.5"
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
                                    'inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors',
                                    activeView === 'mine'
                                        ? 'bg-brand text-brand-foreground shadow-2xs'
                                        : 'text-ink-muted hover:bg-surface-raised hover:text-ink',
                                )}
                            >
                                <UserCheck className="size-3.5" aria-hidden="true" />
                                <span>Tugas Saya</span>
                                <span
                                    className={cn(
                                        'rounded-full px-1.5 py-0.5 font-mono text-[10px] tabular-nums',
                                        activeView === 'mine'
                                            ? 'bg-white/20 text-white'
                                            : 'bg-surface-sunken text-ink-muted',
                                    )}
                                >
                                    {stats.total}
                                </span>
                            </button>

                            <button
                                type="button"
                                role="tab"
                                aria-selected={activeView === 'pool'}
                                onClick={() =>
                                    navigateWith({ view: 'pool', page: 1 })
                                }
                                className={cn(
                                    'inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors',
                                    activeView === 'pool'
                                        ? 'bg-brand text-brand-foreground shadow-2xs'
                                        : 'text-ink-muted hover:bg-surface-raised hover:text-ink',
                                )}
                            >
                                <Radio className="size-3.5" aria-hidden="true" />
                                <span>Papan Unit (Open Pool)</span>
                                <span
                                    className={cn(
                                        'rounded-full px-1.5 py-0.5 font-mono text-[10px] tabular-nums',
                                        activeView === 'pool'
                                            ? 'bg-white/20 text-white'
                                            : poolStats.handover + poolStats.unclaimed > 0
                                              ? 'bg-brand-soft text-brand-deep dark:text-brand-strong'
                                              : 'bg-surface-sunken text-ink-muted',
                                    )}
                                >
                                    {poolStats.total}
                                </span>
                            </button>
                        </div>

                        {my_position_name && (
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-raised px-2.5 py-1 text-[11px] font-medium text-ink-muted">
                                <Briefcase className="size-3 text-brand" aria-hidden="true" />
                                Jabatan Anda:{' '}
                                <strong className="text-ink">{my_position_name}</strong>
                            </span>
                        )}
                    </section>
                )}

                {activeView === 'mine' ? (
                    <>
                        {/* Slim 1-Row Horizontal KPI Strip */}
                        <section className="grid grid-cols-2 divide-x divide-y divide-border overflow-hidden rounded-lg border border-border bg-card shadow-card sm:grid-cols-4 sm:divide-y-0">
                            {kpis.map((item) => (
                                <div
                                    key={item.label}
                                    className="flex items-center justify-between gap-2 px-3.5 py-2"
                                >
                                    <p className="truncate text-[11.5px] font-medium text-ink-muted">
                                        {item.label}
                                    </p>
                                    <p
                                        className={cn(
                                            'shrink-0 font-mono text-base font-bold tabular-nums',
                                            item.tone,
                                        )}
                                    >
                                        {item.value}
                                    </p>
                                </div>
                            ))}
                        </section>

                        {/* Filter Toolbar: Status Tabs + Search */}
                        <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-3 shadow-card">
                            <div
                                className="flex flex-wrap items-center gap-1"
                                role="tablist"
                                aria-label="Filter Status Tugasan"
                            >
                                {STATUS_TABS.map((tab) => {
                                    const countMap: Record<string, number> = {
                                        all: stats.total,
                                        new: stats.assigned,
                                        in_progress: stats.inProgress,
                                        on_hold: stats.onHold,
                                        revision: stats.revision,
                                    };
                                    const isActive = activeStatus === tab.key;
                                    return (
                                        <button
                                            key={tab.key}
                                            type="button"
                                            role="tab"
                                            aria-selected={isActive}
                                            onClick={() =>
                                                navigateWith({ status: tab.key, page: 1 })
                                            }
                                            className={cn(
                                                'inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors',
                                                isActive
                                                    ? 'bg-brand text-brand-foreground shadow-2xs'
                                                    : 'text-ink-muted hover:bg-surface-raised hover:text-ink',
                                            )}
                                        >
                                            <span>{tab.label}</span>
                                            <span
                                                className={cn(
                                                    'rounded-full px-1.5 py-0.5 font-mono text-[10px] tabular-nums',
                                                    isActive
                                                        ? 'bg-white/20 text-white'
                                                        : 'bg-surface-sunken text-ink-muted',
                                                )}
                                            >
                                                {countMap[tab.key] ?? 0}
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>

                            <form
                                className="flex w-full items-center gap-1.5 sm:w-72"
                                onSubmit={(e) => {
                                    e.preventDefault();
                                    navigateWith({ search: searchDraft, page: 1 });
                                }}
                            >
                                <div className="relative flex-1">
                                    <Search
                                        className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-ink-subtle"
                                        aria-hidden="true"
                                    />
                                    <Input
                                        value={searchDraft}
                                        onChange={(e) => setSearchDraft(e.target.value)}
                                        placeholder="Cari nomor, judul, lokasi..."
                                        className="h-8 pl-8 text-xs"
                                    />
                                </div>
                                {filters?.search && (
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        className="h-8 px-2"
                                        onClick={() => {
                                            setSearchDraft('');
                                            navigateWith({ search: '', page: 1 });
                                        }}
                                        aria-label="Reset pencarian"
                                    >
                                        <X className="size-3.5" />
                                    </Button>
                                )}
                                <Button
                                    type="submit"
                                    size="sm"
                                    variant="outline"
                                    className="h-8 text-xs"
                                >
                                    Cari
                                </Button>
                            </form>
                        </section>

                        {/* Assignment List */}
                        {assignments.data.length === 0 ? (
                            <div className="rounded-xl border border-dashed border-border bg-card p-10 text-center">
                                <Clock
                                    className="mx-auto size-8 text-ink-subtle"
                                    aria-hidden="true"
                                />
                                <p className="mt-2 text-sm font-medium text-ink">
                                    Tidak ada penugasan yang sesuai filter.
                                </p>
                                <p className="mt-0.5 text-xs text-ink-muted">
                                    Penugasan baru dari HOD/Leader, atau WO yang Anda ambil dari Papan Unit, akan muncul di sini.
                                </p>
                            </div>
                        ) : (
                            <>
                                <div className="space-y-3">
                                    {assignments.data.map((assignment) => (
                                        <AssignmentCard
                                            key={assignment.id}
                                            assignment={assignment}
                                            tenant={tenant}
                                            onOpenShift={(wo, mode) =>
                                                setShiftDialog({ wo, mode })
                                            }
                                            onOpenHold={(wo) => setHoldTarget(wo)}
                                            onOpenSubmit={(wo) => setSubmitTarget(wo)}
                                            onOpenResumeHold={(wo) => {
                                                resumeForm.reset();
                                                setResumeTarget(wo);
                                            }}
                                        />
                                    ))}
                                </div>

                                <Pagination
                                    currentPage={assignments.current_page}
                                    lastPage={assignments.last_page}
                                    onPageChange={(page) => navigateWith({ page })}
                                />
                            </>
                        )}
                    </>
                ) : (
                    <>
                        {/* Pool Filter Toolbar */}
                        <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-3 shadow-card">
                            <div
                                className="flex flex-wrap items-center gap-1"
                                role="tablist"
                                aria-label="Filter Papan Unit"
                            >
                                {POOL_FILTER_TABS.map((tab) => {
                                    const countMap: Record<string, number> = {
                                        all: poolStats.total,
                                        handover: poolStats.handover,
                                        unclaimed: poolStats.unclaimed,
                                        matched: poolStats.matchedSpecialty,
                                        active: poolStats.activeJoinable,
                                    };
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
                                                'inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors',
                                                isActive
                                                    ? 'bg-brand text-brand-foreground shadow-2xs'
                                                    : 'text-ink-muted hover:bg-surface-raised hover:text-ink',
                                            )}
                                        >
                                            <span>{tab.label}</span>
                                            <span
                                                className={cn(
                                                    'rounded-full px-1.5 py-0.5 font-mono text-[10px] tabular-nums',
                                                    isActive
                                                        ? 'bg-white/20 text-white'
                                                        : 'bg-surface-sunken text-ink-muted',
                                                )}
                                            >
                                                {countMap[key] ?? 0}
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>

                            <form
                                className="flex w-full items-center gap-1.5 sm:w-72"
                                onSubmit={(e) => {
                                    e.preventDefault();
                                    navigateWith({
                                        view: 'pool',
                                        search: searchDraft,
                                    });
                                }}
                            >
                                <div className="relative flex-1">
                                    <Search
                                        className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-ink-subtle"
                                        aria-hidden="true"
                                    />
                                    <Input
                                        value={searchDraft}
                                        onChange={(e) => setSearchDraft(e.target.value)}
                                        placeholder="Cari WO, lokasi, keahlian..."
                                        className="h-8 pl-8 text-xs"
                                    />
                                </div>
                                {filters?.search && (
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        className="h-8 px-2"
                                        onClick={() => {
                                            setSearchDraft('');
                                            navigateWith({ view: 'pool', search: '' });
                                        }}
                                        aria-label="Reset pencarian"
                                    >
                                        <X className="size-3.5" />
                                    </Button>
                                )}
                                <Button
                                    type="submit"
                                    size="sm"
                                    variant="outline"
                                    className="h-8 text-xs"
                                >
                                    Cari
                                </Button>
                            </form>
                        </section>

                        {pool_work_orders.length === 0 ? (
                            <div className="rounded-xl border border-dashed border-border bg-card p-10 text-center">
                                <Radio
                                    className="mx-auto size-8 text-ink-subtle"
                                    aria-hidden="true"
                                />
                                <p className="mt-2 text-sm font-medium text-ink">
                                    Papan Unit saat ini kosong.
                                </p>
                                <p className="mt-0.5 text-xs text-ink-muted">
                                    Tidak ada Work Order terbuka atau estafet shift yang menunggu diambil di unit Anda.
                                </p>
                            </div>
                        ) : (
                            <div className="space-y-3">
                                {pool_work_orders.map((item) => (
                                    <PoolWorkOrderCard
                                        key={item.id}
                                        item={item}
                                        tenant={tenant}
                                    />
                                ))}
                            </div>
                        )}
                    </>
                )}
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
                            Kendala akan ditandai teratasi, jam SLA aktif kembali, dan deadline
                            otomatis menyesuaikan lama hari kerja selama WO tertunda.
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
                            <Label htmlFor="my-resume-notes" className="text-xs">
                                Catatan Penyelesaian Kendala (opsional)
                            </Label>
                            <Textarea
                                id="my-resume-notes"
                                rows={3}
                                placeholder="Contoh: Barang sudah diterima dan siap dipasang."
                                value={resumeForm.data.resolution_notes}
                                onChange={(e) =>
                                    resumeForm.setData('resolution_notes', e.target.value)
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
                            <Button type="submit" disabled={resumeForm.processing}>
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
