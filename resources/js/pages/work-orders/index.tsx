import { Head, Link, router, usePage } from '@inertiajs/react';
import type { InertiaConfig } from '@inertiajs/core';
import {
    Calendar,
    CalendarClock,
    ChevronLeft,
    ChevronRight,
    ClipboardList,
    Database,
    Download,
    FilterX,
    Hourglass,
    Inbox,
    Lock,
    MapPin,
    PauseCircle,
    Plus,
    RefreshCw,
    Search,
    UserCheck,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { CategoryBadge } from '@/components/category-badge';
import {
    IncidentTypeBadge,
    type IncidentType,
} from '@/components/incident-type-badge';
import { StatusBadge, type WoStatus } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
import { DatePicker } from '@/components/ui/date-picker';
import {
    RegisterCard,
    RegisterToolbar,
} from '@/components/enterprise/register-card';
import { Input } from '@/components/ui/input';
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
import { create, index, show } from '@/routes/work-orders';

type DeadlineState = 'on_track' | 'due_soon' | 'overdue' | 'escalated';

type WorkDataSummary = {
    id: string;
    no_kerja: string;
    tgl_mulai_aktual: string | null;
    tgl_selesai_aktual: string | null;
    jam_pengerjaan: string | null;
    active_man_hours?: string | null;
    on_hold_hours?: string | null;
    net_lead_hours?: string | null;
    finalized_at: string | null;
    pic_lead_name: string | null;
    pekerja: string[];
};

type WorkOrder = {
    id: string;
    nomor_wo: string;
    title: string;
    description: string;
    location?: string | null;
    location_id?: string | null;
    location_detail?: string | null;
    category: 'normal' | 'accident' | 'owner';
    incident_type?: IncidentType;
    loss_impact_type?: string | null;
    estimated_loss_amount?: number | null;
    loss_impact_notes?: string | null;
    status: WoStatus;
    scheduled_date: string | null;
    deadline_date: string | null;
    created_at: string;
    updated_at?: string | null;
    is_cross_branch?: boolean;
    work_type_label?: string | null;
    parent_work_order_id?: string | null;
    merged_into_work_order_id?: string | null;
    merged_requests_count?: number;
    child_work_orders_count?: number;
    progress_percent?: number;
    total_hold_minutes?: number;
    awaiting_shift_handover?: boolean;
    handover_next_shift?: string | null;
    dispatch_mode?: 'specific' | 'team_pool';
    is_unclaimed_pool?: boolean;
    target_position_name?: string | null;
    pic_leader_name?: string | null;
    has_banned_assignee?: boolean;
    banned_assignees_count?: number;
    active_hold?: {
        id: string;
        category: string;
        category_label: string;
        reason: string;
        material_name: string | null;
        eta_date: string | null;
        started_at: string | null;
        notified_department_name: string | null;
        blocking_nomor_wo: string | null;
    } | null;
    origin_tenant?: { id: string; code: string; name: string } | null;
    target_tenant?: { id: string; code: string; name: string } | null;
    requester: { id: string; name: string } | null;
    target_department: { id: string; nama_department: string | null } | null;
    target_division?: { id: string; nama_division: string | null } | null;
    target_unit_label?: string | null;
    deadline_state: DeadlineState;
    deadline_label: string;
    work_data?: WorkDataSummary | null;
};

type PaginatedData = {
    data: WorkOrder[];
    current_page: number;
    last_page: number;
    total?: number;
    from?: number | null;
    to?: number | null;
};

type Filters = {
    search?: string;
    direction?: 'all' | 'internal' | 'outgoing' | 'incoming' | null;
    department_id?: string | null;
    location_id?: string | null;
    status?: string | null;
    category?: string | null;
    incident_type?: string | null;
    from?: string | null;
    to?: string | null;
    post_mortem?: 'pending' | 'finalized' | null;
    handover?: 'pending' | null;
};

type DepartmentOption = { id: string; nama_department: string | null };
type LocationFilterOption = {
    id: string;
    name: string;
    full_path: string;
    type: string;
    parent_id: string | null;
    depth?: number;
    root_name?: string;
};

type WorkOrderTab = 'all' | 'mine' | 'unit' | 'on_hold' | 'archive';

type PageProps = InertiaConfig['sharedPageProps'] & {
    workOrders: PaginatedData;
    tab?: WorkOrderTab;
    filters?: Filters;
    departments?: DepartmentOption[];
    locations?: LocationFilterOption[];
    tabCounts?: {
        all: number;
        mine?: number;
        unit?: number;
        archive: number;
        onHold?: number;
        pendingPostMortem: number;
        pendingReceipt?: number;
        handover?: number;
    };
    allStats?: {
        total: number;
        completed: number;
        inProgress: number;
        onHold: number;
        pending: number;
    };
    archiveStats?: {
        totalClosed: number;
        finalizedCount: number;
        pendingCount: number;
        avgHours: number | null;
    };
};

const formatDateId = (value: string | null | undefined): string =>
    value
        ? new Date(value).toLocaleDateString('id-ID', {
              day: 'numeric',
              month: 'short',
              year: 'numeric',
          })
        : '—';

/** Escalation chip rendered on overdue/escalated rows. */
function EscalationChip({ state }: { state: DeadlineState }) {
    const chipByState: Record<
        DeadlineState,
        { label: string; className: string } | null
    > = {
        on_track: null,
        due_soon: {
            label: 'H+3',
            className:
                'bg-warning-subtle text-warning border-amber-200 dark:border-amber-500/30',
        },
        overdue: {
            label: 'H+5',
            className:
                'bg-danger-subtle text-danger border-red-200 dark:border-red-500/30',
        },
        escalated: {
            label: 'H+6 · Eskalasi',
            className:
                'bg-danger-subtle text-danger border-red-300 dark:border-red-500/40',
        },
    };

    const chip = chipByState[state];
    if (!chip) return null;

    return (
        <span
            className={cn(
                'inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap',
                chip.className,
            )}
        >
            {chip.label}
        </span>
    );
}

/** Primary action of this page, rendered in the shell's heading band. */
function WorkOrderActions() {
    const tenant = useRequiredTenant('work-orders.create');
    const { auth } = usePage<InertiaConfig['sharedPageProps']>().props;

    if (!auth?.can?.['work-order.create']) {
        return null;
    }

    return (
        <Button asChild size="default" className="h-9.5">
            <Link href={create({ tenant })}>
                <Plus aria-hidden className="size-4" />
                Buat Work Order
            </Link>
        </Button>
    );
}

WorkOrders.layout = {
    breadcrumbs: [{ title: 'Work Order' }],
    title: 'Work Order',
    description:
        'Pengajuan, pemantauan pengerjaan aktif, serta arsip & analitik post-mortem',
    actions: WorkOrderActions,
};

function DeadlineRail({
    state,
    label,
}: {
    state: DeadlineState;
    label: string;
}) {
    const colors: Record<DeadlineState, string> = {
        on_track: 'bg-emerald-500',
        due_soon: 'bg-amber-500',
        overdue: 'bg-red-500',
        escalated: 'bg-red-700',
    };

    return (
        <div
            className={cn('absolute inset-y-0 left-0 w-1', colors[state])}
            aria-label={label}
            title={label}
        />
    );
}

function WorkOrderMobileCard({
    workOrder,
    tenant,
    archiveMode = false,
}: {
    workOrder: WorkOrder;
    tenant: string;
    archiveMode?: boolean;
}) {
    const isEscalated =
        workOrder.deadline_state === 'overdue' ||
        workOrder.deadline_state === 'escalated';
    const isFinalized = Boolean(workOrder.work_data?.finalized_at);
    const targetUrl = archiveMode
        ? `${show({ tenant, workOrder: workOrder.id }).url}#post-mortem`
        : show({ tenant, workOrder: workOrder.id }).url;

    return (
        <Link
            href={targetUrl}
            className="relative block overflow-hidden rounded-xl border border-border bg-card p-4 pl-5 shadow-card transition-[border-color,background-color] duration-150 hover:border-border-strong hover:bg-slate-50/40 focus-visible:ring-2 focus-visible:ring-brand focus-visible:outline-none"
        >
            <DeadlineRail
                state={archiveMode ? 'on_track' : workOrder.deadline_state}
                label={workOrder.deadline_label}
            />

            <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-semibold text-brand-deep dark:text-brand-strong">
                    {workOrder.nomor_wo}
                </span>
                {archiveMode ? (
                    <span
                        className={cn(
                            'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold',
                            isFinalized
                                ? 'border-success/30 bg-success-subtle text-success-ink'
                                : 'border-warning/30 bg-warning-subtle text-warning-ink',
                        )}
                    >
                        {isFinalized ? (
                            <>
                                <Lock aria-hidden className="size-2.5" />
                                Post-Mortem Terkunci
                            </>
                        ) : (
                            <>
                                <Hourglass aria-hidden className="size-2.5" />
                                Menunggu Analitik
                            </>
                        )}
                    </span>
                ) : (
                    <EscalationChip state={workOrder.deadline_state} />
                )}
            </div>

            <h3 className="mt-1.5 truncate text-sm font-semibold text-ink">
                {workOrder.title}
            </h3>

            <p className="mt-1 line-clamp-2 text-xs text-ink-muted">
                {workOrder.description}
            </p>

            {workOrder.location && (
                <p className="mt-1.5 inline-flex max-w-full items-center gap-1 rounded bg-surface-raised px-1.5 py-0.5 text-[11px] font-medium text-ink-muted">
                    <MapPin className="size-3 shrink-0 text-brand" aria-hidden />
                    <span className="truncate">{workOrder.location}</span>
                </p>
            )}

            <div className="mt-3 flex flex-wrap items-center gap-1.5">
                <CategoryBadge category={workOrder.category} />
                <IncidentTypeBadge type={workOrder.incident_type} />
                <StatusBadge status={workOrder.status} compact />
                {workOrder.has_banned_assignee && (
                    <span className="inline-flex items-center rounded-sm border border-danger/30 bg-danger-subtle px-1.5 py-0.5 text-[10px] font-semibold text-danger">
                        Pelaksana Nonaktif
                    </span>
                )}
                {workOrder.is_unclaimed_pool && (
                    <span className="inline-flex items-center rounded-sm border border-brand/25 bg-brand-soft px-1.5 py-0.5 text-[10px] font-semibold text-brand-deep dark:text-brand-strong">
                        Open Pool
                    </span>
                )}
                {workOrder.awaiting_shift_handover && (
                    <span className="inline-flex items-center gap-1 rounded-sm border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-800 dark:border-indigo-500/35 dark:bg-indigo-950/60 dark:text-indigo-200">
                        <RefreshCw aria-hidden className="size-2.5" />
                        Estafet
                        {workOrder.handover_next_shift
                            ? ` → ${workOrder.handover_next_shift}`
                            : ''}
                    </span>
                )}
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2.5 text-xs text-ink-muted">
                <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                    <Calendar aria-hidden className="size-3.5 text-ink-subtle" />
                    {archiveMode
                        ? formatDateId(workOrder.work_data?.tgl_selesai_aktual)
                        : formatDateId(workOrder.deadline_date)}
                </span>
                <span
                    className={cn(
                        'font-medium',
                        !archiveMode && isEscalated
                            ? 'text-danger'
                            : 'text-ink-subtle',
                    )}
                >
                    {archiveMode
                        ? `${workOrder.work_data?.jam_pengerjaan ?? '—'} jam`
                        : workOrder.deadline_label}
                </span>
            </div>
        </Link>
    );
}

const STATUS_OPTIONS: { value: string; label: string }[] = [
    { value: '__all__', label: 'Semua status' },
    { value: 'draft', label: 'Draf' },
    { value: 'pending_dept_approval', label: 'Persetujuan Atasan' },
    { value: 'rejected_by_dept', label: 'Ditolak Atasan' },
    { value: 'waiting_hod', label: 'Penerimaan Unit' },
    { value: 'hod_approved', label: 'Diterima Unit' },
    { value: 'scheduled', label: 'Terjadwal' },
    { value: 'assigned', label: 'Ditugaskan' },
    { value: 'in_progress', label: 'Dalam Pengerjaan' },
    { value: 'on_hold', label: 'Tertunda (Kendala)' },
    { value: 'pending_verify', label: 'Verifikasi Hasil' },
    { value: 'revision', label: 'Revisi' },
    { value: 'closed', label: 'Selesai' },
    { value: 'merged', label: 'Digabung ke WO Induk' },
    { value: 'cancelled', label: 'Dibatalkan' },
];

const DIRECTION_OPTIONS: { value: string; label: string }[] = [
    { value: 'all', label: 'Semua arah' },
    { value: 'internal', label: 'Internal cabang' },
    { value: 'outgoing', label: 'Keluar ke cabang lain' },
    { value: 'incoming', label: 'Masuk dari cabang lain' },
];

const CATEGORY_OPTIONS: { value: string; label: string }[] = [
    { value: '__all__', label: 'Semua tipe prioritas' },
    { value: 'normal', label: 'Normal' },
    { value: 'owner', label: 'Prioritas Owner' },
    { value: 'accident', label: 'Urgent' },
];

const INCIDENT_OPTIONS: { value: string; label: string }[] = [
    { value: '__all__', label: 'Semua klasifikasi' },
    { value: 'operational', label: 'Operasional' },
    { value: 'incident', label: 'Insiden (Tanpa Kerugian)' },
    { value: 'accident', label: 'Accident (Ada Kerugian)' },
];

export default function WorkOrders({
    workOrders,
    tab = 'all',
    filters = {},
    departments = [],
    locations = [],
    tabCounts,
    allStats,
    archiveStats,
    auth,
}: PageProps) {
    const tenant = useRequiredTenant('work-orders.index');
    const isArchiveTab = tab === 'archive';
    const canFinalize = Boolean(auth?.can?.['work-order.finalize']);

    const [search, setSearch] = useState(filters.search ?? '');
    const isInitialMount = useRef(true);

    const data = workOrders.data;

    useEffect(() => {
        setSearch(filters.search ?? '');
    }, [filters.search, tab]);

    const buildQuery = (overrides: Record<string, string | null | undefined>) => {
        const merged: Record<string, string | null | undefined> = {
            tab: tab !== 'all' ? tab : undefined,
            search: filters.search || undefined,
            direction:
                filters.direction && filters.direction !== 'all'
                    ? filters.direction
                    : undefined,
            department_id: filters.department_id || undefined,
            location_id: filters.location_id || undefined,
            status: isArchiveTab ? undefined : filters.status || undefined,
            category: isArchiveTab ? undefined : filters.category || undefined,
            incident_type: isArchiveTab
                ? undefined
                : filters.incident_type || undefined,
            from: isArchiveTab ? filters.from || undefined : undefined,
            to: isArchiveTab ? filters.to || undefined : undefined,
            post_mortem: isArchiveTab
                ? filters.post_mortem || undefined
                : undefined,
            handover: isArchiveTab ? undefined : filters.handover || undefined,
            ...overrides,
        };

        const cleaned: Record<string, string> = {};
        for (const [key, value] of Object.entries(merged)) {
            if (value !== null && value !== undefined && value !== '') {
                cleaned[key] = value;
            }
        }
        return cleaned;
    };

    const navigateWithQuery = (
        overrides: Record<string, string | null | undefined>,
        replace = false,
    ) => {
        router.get(index({ tenant }), buildQuery(overrides), {
            preserveState: true,
            preserveScroll: true,
            replace,
        });
    };

    useEffect(() => {
        if (isInitialMount.current) {
            isInitialMount.current = false;
            return;
        }
        const trimmed = search.trim();
        if (trimmed === (filters.search ?? '').trim()) {
            return;
        }
        const timer = window.setTimeout(() => {
            navigateWithQuery({ search: trimmed || null, page: null }, true);
        }, 320);

        return () => window.clearTimeout(timer);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [search, tenant, isArchiveTab]);

    const switchTab = (nextTab: WorkOrderTab) => {
        if (nextTab === tab) return;
        router.get(
            index({ tenant }),
            nextTab === 'all' ? {} : { tab: nextTab },
            { preserveState: false, preserveScroll: true },
        );
    };

    const statsAll = {
        total: allStats?.total ?? tabCounts?.all ?? workOrders.total ?? data.length,
        completed:
            allStats?.completed ??
            tabCounts?.archive ??
            data.filter((w) => w.status === 'closed').length,
        inProgress:
            allStats?.inProgress ??
            data.filter((w) => w.status === 'in_progress').length,
        pending:
            allStats?.pending ??
            data.filter(
                (w) =>
                    w.status !== 'closed' &&
                    w.status !== 'cancelled' &&
                    w.status !== 'revision' &&
                    w.status !== 'in_progress',
            ).length,
    };

    const hasActiveFilters = Boolean(
        (search && search.trim() !== '') ||
            filters.department_id ||
            filters.location_id ||
            filters.status ||
            filters.category ||
            filters.incident_type ||
            filters.from ||
            filters.to ||
            filters.post_mortem ||
            filters.handover,
    );

    const resetFilters = () => {
        setSearch('');
        router.get(
            index({ tenant }),
            tab === 'all' ? {} : { tab },
            { preserveState: true, preserveScroll: true, replace: true },
        );
    };

    const exportParams = new URLSearchParams();
    if (tab !== 'all') exportParams.set('tab', tab);
    if (filters.direction && filters.direction !== 'all') {
        exportParams.set('direction', filters.direction);
    }
    if (filters.search) exportParams.set('search', filters.search);
    if (filters.department_id) {
        exportParams.set('department_id', filters.department_id);
    }
    if (filters.location_id) {
        exportParams.set('location_id', filters.location_id);
    }
    if (filters.status) exportParams.set('status', filters.status);
    if (filters.category) exportParams.set('category', filters.category);
    if (filters.incident_type) {
        exportParams.set('incident_type', filters.incident_type);
    }
    if (filters.from) exportParams.set('from', filters.from);
    if (filters.to) exportParams.set('to', filters.to);
    if (filters.post_mortem) {
        exportParams.set('post_mortem', filters.post_mortem);
    }
    if (filters.handover) exportParams.set('handover', filters.handover);
    const exportQuery = exportParams.toString();
    const exportUrl = `/${tenant}/work-orders/export${exportQuery ? `?${exportQuery}` : ''}`;

    const goToPage = (page: number) => {
        navigateWithQuery({ page: String(page) });
    };

    const pages = Array.from(
        { length: workOrders.last_page },
        (_, i) => i + 1,
    );

    return (
        <>
            <Head
                title={
                    isArchiveTab
                        ? 'Arsip & Analitik — Work Order'
                        : 'Work Order'
                }
            />

            <div className="space-y-3">
                {/* Role-Aware Procore Underline Tab Bar + Inline Operational Metrics */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border">
                    <nav
                        aria-label="Tampilan Work Order"
                        className="flex flex-wrap items-center gap-0.5"
                    >
                        <button
                            type="button"
                            onClick={() => switchTab('all')}
                            aria-current={tab === 'all' ? 'page' : undefined}
                            className={cn(
                                'relative inline-flex cursor-pointer items-center gap-1.5 px-3 py-2 text-xs transition-colors',
                                tab === 'all'
                                    ? 'font-semibold text-ink'
                                    : 'font-medium text-ink-muted hover:text-ink',
                            )}
                        >
                            <ClipboardList aria-hidden className="size-3.5" />
                            <span>Semua WO</span>
                            {typeof tabCounts?.all === 'number' && (
                                <span className="rounded bg-surface-sunken px-1.5 py-0.5 font-mono text-[10px] font-semibold text-ink tabular-nums">
                                    {tabCounts.all}
                                </span>
                            )}
                            {tab === 'all' && (
                                <span
                                    aria-hidden="true"
                                    className="absolute inset-x-0 -bottom-px h-[2.5px] bg-brand"
                                />
                            )}
                        </button>

                        {(tabCounts?.mine ?? 0) > 0 && (
                            <button
                                type="button"
                                onClick={() => switchTab('mine')}
                                aria-current={tab === 'mine' ? 'page' : undefined}
                                className={cn(
                                    'relative inline-flex cursor-pointer items-center gap-1.5 px-3 py-2 text-xs transition-colors',
                                    tab === 'mine'
                                        ? 'font-semibold text-ink'
                                        : 'font-medium text-ink-muted hover:text-ink',
                                )}
                            >
                                <UserCheck aria-hidden className="size-3.5" />
                                <span>Pengajuan Saya</span>
                                <span className="rounded bg-surface-sunken px-1.5 py-0.5 font-mono text-[10px] font-semibold text-ink tabular-nums">
                                    {tabCounts?.mine}
                                </span>
                                {tab === 'mine' && (
                                    <span
                                        aria-hidden="true"
                                        className="absolute inset-x-0 -bottom-px h-[2.5px] bg-brand"
                                    />
                                )}
                            </button>
                        )}

                        {(tabCounts?.unit ?? 0) > 0 && (
                            <button
                                type="button"
                                onClick={() => switchTab('unit')}
                                aria-current={tab === 'unit' ? 'page' : undefined}
                                className={cn(
                                    'relative inline-flex cursor-pointer items-center gap-1.5 px-3 py-2 text-xs transition-colors',
                                    tab === 'unit'
                                        ? 'font-semibold text-ink'
                                        : 'font-medium text-ink-muted hover:text-ink',
                                )}
                            >
                                <Inbox aria-hidden className="size-3.5 text-brand" />
                                <span>Masuk Unit Saya</span>
                                <span className="rounded-full bg-brand-soft px-1.5 py-0.5 font-mono text-[10px] font-semibold text-brand-deep tabular-nums dark:text-brand-strong">
                                    {tabCounts?.unit}
                                </span>
                                {tab === 'unit' && (
                                    <span
                                        aria-hidden="true"
                                        className="absolute inset-x-0 -bottom-px h-[2.5px] bg-brand"
                                    />
                                )}
                            </button>
                        )}

                        {(tabCounts?.onHold ?? 0) > 0 && (
                            <button
                                type="button"
                                onClick={() => switchTab('on_hold')}
                                aria-current={tab === 'on_hold' ? 'page' : undefined}
                                className={cn(
                                    'relative inline-flex cursor-pointer items-center gap-1.5 px-3 py-2 text-xs transition-colors',
                                    tab === 'on_hold'
                                        ? 'font-semibold text-ink'
                                        : 'font-medium text-ink-muted hover:text-ink',
                                )}
                            >
                                <PauseCircle aria-hidden className="size-3.5 text-amber-600" />
                                <span>Tertunda</span>
                                <span className="rounded-full bg-amber-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-900 tabular-nums dark:bg-amber-950/70 dark:text-amber-200">
                                    {tabCounts?.onHold}
                                </span>
                                {tab === 'on_hold' && (
                                    <span
                                        aria-hidden="true"
                                        className="absolute inset-x-0 -bottom-px h-[2.5px] bg-amber-600"
                                    />
                                )}
                            </button>
                        )}

                        <button
                            type="button"
                            onClick={() => switchTab('archive')}
                            aria-current={isArchiveTab ? 'page' : undefined}
                            className={cn(
                                'relative inline-flex cursor-pointer items-center gap-1.5 px-3 py-2 text-xs transition-colors',
                                isArchiveTab
                                    ? 'font-semibold text-ink'
                                    : 'font-medium text-ink-muted hover:text-ink',
                            )}
                        >
                            <Database aria-hidden className="size-3.5" />
                            <span>Arsip &amp; Post-Mortem</span>
                            {typeof tabCounts?.archive === 'number' && (
                                <span className="rounded bg-surface-sunken px-1.5 py-0.5 font-mono text-[10px] font-semibold text-ink tabular-nums">
                                    {tabCounts.archive}
                                </span>
                            )}
                            {(tabCounts?.pendingPostMortem ?? 0) > 0 && (
                                <span
                                    title="Menunggu pengisian analitik post-mortem"
                                    className="rounded border border-warning/30 bg-warning-subtle px-1.5 py-0.5 font-mono text-[10px] font-semibold text-warning-ink tabular-nums"
                                >
                                    {tabCounts?.pendingPostMortem} pending
                                </span>
                            )}
                            {isArchiveTab && (
                                <span
                                    aria-hidden="true"
                                    className="absolute inset-x-0 -bottom-px h-[2.5px] bg-brand"
                                />
                            )}
                        </button>
                    </nav>

                    {/* Compact Inline Metrics (replaces tall 4-card KPI block) */}
                    <div className="hidden items-center gap-1.5 pb-1.5 text-[11.5px] lg:flex">
                        {isArchiveTab ? (
                            <>
                                {archiveStats?.avgHours !== null &&
                                    archiveStats?.avgHours !== undefined && (
                                        <span className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2.5 py-0.5 text-ink-muted">
                                            Rata-rata
                                            <strong className="font-mono text-ink tabular-nums">
                                                {archiveStats.avgHours}j
                                            </strong>
                                        </span>
                                    )}
                                <span className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2.5 py-0.5 text-ink-muted">
                                    Post-Mortem
                                    <strong className="font-mono text-ink tabular-nums">
                                        {archiveStats?.finalizedCount ?? 0}/
                                        {archiveStats?.totalClosed ?? 0}
                                    </strong>
                                </span>
                                {(archiveStats?.pendingCount ?? 0) > 0 && (
                                    <button
                                        type="button"
                                        onClick={() =>
                                            navigateWithQuery({
                                                post_mortem:
                                                    filters.post_mortem === 'pending'
                                                        ? null
                                                        : 'pending',
                                                page: null,
                                            })
                                        }
                                        className={cn(
                                            'inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-0.5 font-medium transition-colors',
                                            filters.post_mortem === 'pending'
                                                ? 'border-warning bg-warning-subtle text-warning-ink'
                                                : 'border-amber-200 bg-card text-warning-ink hover:bg-warning-subtle/60',
                                        )}
                                    >
                                        <strong className="font-mono tabular-nums">
                                            {archiveStats?.pendingCount}
                                        </strong>
                                        belum final
                                    </button>
                                )}
                            </>
                        ) : (
                            <>
                                {(tabCounts?.handover ?? 0) > 0 && (
                                    <button
                                        type="button"
                                        onClick={() =>
                                            navigateWithQuery({
                                                handover:
                                                    filters.handover ===
                                                    'pending'
                                                        ? null
                                                        : 'pending',
                                                page: null,
                                            })
                                        }
                                        className={cn(
                                            'inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-0.5 font-medium transition-colors',
                                            filters.handover === 'pending'
                                                ? 'border-indigo-400 bg-indigo-50 text-indigo-800 dark:border-indigo-500/50 dark:bg-indigo-950/60 dark:text-indigo-200'
                                                : 'border-indigo-200 bg-card text-indigo-700 hover:bg-indigo-50/70 dark:border-indigo-500/30 dark:text-indigo-300',
                                        )}
                                    >
                                        <RefreshCw
                                            aria-hidden
                                            className="size-3"
                                        />
                                        <span>Perlu Estafet</span>
                                        <strong className="font-mono tabular-nums">
                                            {tabCounts?.handover}
                                        </strong>
                                    </button>
                                )}
                                <button
                                    type="button"
                                    onClick={() =>
                                        navigateWithQuery({
                                            status:
                                                filters.status === 'in_progress'
                                                    ? null
                                                    : 'in_progress',
                                            page: null,
                                        })
                                    }
                                    className={cn(
                                        'inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-0.5 font-medium transition-colors',
                                        filters.status === 'in_progress'
                                            ? 'border-info bg-info-subtle text-info'
                                            : 'border-border bg-card text-ink-muted hover:text-ink',
                                    )}
                                >
                                    <span>Dikerjakan</span>
                                    <strong className="font-mono text-ink tabular-nums">
                                        {statsAll.inProgress}
                                    </strong>
                                </button>
                                <span className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2.5 py-0.5 text-ink-muted">
                                    <span>Antrean</span>
                                    <strong className="font-mono text-ink tabular-nums">
                                        {statsAll.pending}
                                    </strong>
                                </span>
                                <button
                                    type="button"
                                    onClick={() => switchTab('archive')}
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-border bg-card px-2.5 py-0.5 font-medium text-ink-muted transition-colors hover:border-border-strong hover:text-ink"
                                >
                                    <span>Selesai</span>
                                    <strong className="font-mono text-success tabular-nums">
                                        {statsAll.completed}
                                    </strong>
                                </button>
                            </>
                        )}
                    </div>
                </div>

                {/* Unified RegisterCard (Filter Toolbar + Data Table in 1 card) */}
                <RegisterCard>
                    <RegisterToolbar className="flex-col items-stretch gap-2 lg:flex-row lg:items-center lg:justify-between">
                        <div className="relative w-full lg:w-[220px] xl:w-[250px]">
                            <Search
                                aria-hidden
                                className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-ink-subtle"
                            />
                            <Input
                                type="search"
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                placeholder={
                                    isArchiveTab
                                        ? 'Cari nomor WO atau judul arsip...'
                                        : 'Cari nomor WO atau judul...'
                                }
                                aria-label="Cari Work Order"
                                className="h-8 bg-card pl-8 text-[13px]"
                            />
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                            {departments.length > 0 && (
                                <Select
                                    value={filters.department_id ?? '__all__'}
                                    onValueChange={(value) =>
                                        navigateWithQuery({
                                            department_id:
                                                value === '__all__' ? null : value,
                                            page: null,
                                        })
                                    }
                                >
                                    <SelectTrigger className="h-8 w-[138px] bg-card text-xs">
                                        <SelectValue placeholder="Departemen" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="__all__">
                                            Semua departemen
                                        </SelectItem>
                                        {departments.map((dept) => (
                                            <SelectItem key={dept.id} value={dept.id}>
                                                {dept.nama_department ?? '—'}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            )}

                            {locations.length > 0 && (
                                <Select
                                    value={filters.location_id ?? '__all__'}
                                    onValueChange={(value) =>
                                        navigateWithQuery({
                                            location_id:
                                                value === '__all__' ? null : value,
                                            page: null,
                                        })
                                    }
                                >
                                    <SelectTrigger className="h-8 w-[144px] bg-card text-xs">
                                        <SelectValue placeholder="Lokasi" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="__all__">
                                            Semua lokasi
                                        </SelectItem>
                                        {locations.map((loc) => (
                                            <SelectItem key={loc.id} value={loc.id}>
                                                {(loc.depth ?? 0) > 0
                                                    ? `└ ${loc.full_path}`
                                                    : loc.full_path}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            )}

                            {isArchiveTab ? (
                                <>
                                    <Select
                                        value={filters.post_mortem ?? '__all__'}
                                        onValueChange={(value) =>
                                            navigateWithQuery({
                                                post_mortem:
                                                    value === '__all__' ? null : value,
                                                page: null,
                                            })
                                        }
                                    >
                                        <SelectTrigger className="h-8 w-[144px] bg-card text-xs">
                                            <SelectValue placeholder="Status Analitik" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="__all__">
                                                Semua status analitik
                                            </SelectItem>
                                            <SelectItem value="pending">
                                                Menunggu analitik
                                            </SelectItem>
                                            <SelectItem value="finalized">
                                                Terkunci (Final)
                                            </SelectItem>
                                        </SelectContent>
                                    </Select>

                                    <div className="w-[132px]">
                                        <DatePicker
                                            aria-label="Tanggal selesai dari"
                                            placeholder="Dari tanggal"
                                            value={filters.from ?? ''}
                                            onChange={(nextDate) =>
                                                navigateWithQuery({
                                                    from: nextDate || null,
                                                    page: null,
                                                })
                                            }
                                            clearable
                                            align="end"
                                            className="h-8 bg-card text-xs"
                                        />
                                    </div>

                                    <div className="w-[132px]">
                                        <DatePicker
                                            aria-label="Tanggal selesai sampai"
                                            placeholder="Sampai tanggal"
                                            value={filters.to ?? ''}
                                            onChange={(nextDate) =>
                                                navigateWithQuery({
                                                    to: nextDate || null,
                                                    page: null,
                                                })
                                            }
                                            clearable
                                            align="end"
                                            className="h-8 bg-card text-xs"
                                        />
                                    </div>
                                </>
                            ) : (
                                <>
                                    <Select
                                        value={filters.status ?? '__all__'}
                                        onValueChange={(value) =>
                                            navigateWithQuery({
                                                status:
                                                    value === '__all__' ? null : value,
                                                page: null,
                                            })
                                        }
                                    >
                                        <SelectTrigger className="h-8 w-[136px] bg-card text-xs">
                                            <SelectValue placeholder="Status" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {STATUS_OPTIONS.map((opt) => (
                                                <SelectItem
                                                    key={opt.value}
                                                    value={opt.value}
                                                >
                                                    {opt.label}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>

                                    <Select
                                        value={filters.direction ?? 'all'}
                                        onValueChange={(value) =>
                                            navigateWithQuery({
                                                direction:
                                                    value === 'all' ? null : value,
                                                page: null,
                                            })
                                        }
                                    >
                                        <SelectTrigger className="h-8 w-[130px] bg-card text-xs">
                                            <SelectValue placeholder="Arah WO" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {DIRECTION_OPTIONS.map((opt) => (
                                                <SelectItem
                                                    key={opt.value}
                                                    value={opt.value}
                                                >
                                                    {opt.label}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>

                                    <Select
                                        value={filters.category ?? '__all__'}
                                        onValueChange={(value) =>
                                            navigateWithQuery({
                                                category:
                                                    value === '__all__' ? null : value,
                                                page: null,
                                            })
                                        }
                                    >
                                        <SelectTrigger className="h-8 w-[136px] bg-card text-xs">
                                            <SelectValue placeholder="Tipe Prioritas" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {CATEGORY_OPTIONS.map((opt) => (
                                                <SelectItem
                                                    key={opt.value}
                                                    value={opt.value}
                                                >
                                                    {opt.label}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>

                                    <Select
                                        value={
                                            filters.incident_type ?? '__all__'
                                        }
                                        onValueChange={(value) =>
                                            navigateWithQuery({
                                                incident_type:
                                                    value === '__all__'
                                                        ? null
                                                        : value,
                                                page: null,
                                            })
                                        }
                                    >
                                        <SelectTrigger className="h-8 w-[148px] bg-card text-xs">
                                            <SelectValue placeholder="Klasifikasi" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {INCIDENT_OPTIONS.map((opt) => (
                                                <SelectItem
                                                    key={opt.value}
                                                    value={opt.value}
                                                >
                                                    {opt.label}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </>
                            )}

                            {hasActiveFilters && (
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    onClick={resetFilters}
                                    className="h-8 px-2 text-xs text-ink-muted hover:text-ink"
                                >
                                    <FilterX className="size-3.5" />
                                    Reset
                                </Button>
                            )}

                            <Button
                                asChild
                                variant="outline"
                                size="sm"
                                className="h-8 bg-card px-2.5 text-xs"
                            >
                                <a href={exportUrl} download>
                                    <Download aria-hidden className="size-3.5" />
                                    Export CSV
                                </a>
                            </Button>
                        </div>
                    </RegisterToolbar>

                    {data.length === 0 ? (
                        <div className="px-6 py-12 text-center">
                            {isArchiveTab ? (
                                <Database className="mx-auto size-9 text-ink-subtle/60" />
                            ) : (
                                <ClipboardList className="mx-auto size-9 text-ink-subtle/60" />
                            )}
                            <p className="mt-3 text-sm font-semibold text-ink">
                                {hasActiveFilters
                                    ? 'Tidak ada data yang cocok dengan filter.'
                                    : isArchiveTab
                                      ? 'Belum ada arsip Work Order selesai.'
                                      : 'Belum ada Work Order.'}
                            </p>
                            <p className="mt-1 text-xs text-ink-subtle">
                                {hasActiveFilters
                                    ? 'Coba ubah kata kunci pencarian atau reset filter aktif.'
                                    : isArchiveTab
                                      ? 'Arsip otomatis terbentuk setiap kali Work Order diverifikasi selesai oleh HOD.'
                                      : 'Ajukan Work Order baru untuk memulai pencatatan pekerjaan.'}
                            </p>
                            <div className="mt-4 flex justify-center gap-2">
                                {hasActiveFilters && (
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={resetFilters}
                                    >
                                        Reset Filter
                                    </Button>
                                )}
                                {!isArchiveTab && <WorkOrderActions />}
                            </div>
                        </div>
                    ) : (
                        <>
                            {/* Mobile View (< md) */}
                            <div className="space-y-2.5 p-3 md:hidden">
                                {data.map((workOrder) => (
                                    <WorkOrderMobileCard
                                        key={workOrder.id}
                                        workOrder={workOrder}
                                        tenant={tenant}
                                        archiveMode={isArchiveTab}
                                    />
                                ))}
                            </div>

                            {/* Desktop View (>= md) — locked compact table */}
                            <div className="hidden md:block">
                            {isArchiveTab ? (
                                <Table>
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead className="pl-5">
                                                No. WO
                                            </TableHead>
                                            <TableHead>
                                                Pekerjaan &amp; Deskripsi
                                            </TableHead>
                                            <TableHead>
                                                Departemen &amp; Pelaksana
                                            </TableHead>
                                            <TableHead>
                                                Selesai &amp; Durasi
                                            </TableHead>
                                            <TableHead>Post-Mortem</TableHead>
                                            <TableHead className="w-8 pr-4 text-right">
                                                <span className="sr-only">Detail</span>
                                            </TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {data.map((wo) => {
                                            const wd = wo.work_data;
                                            const isFinalized = Boolean(
                                                wd?.finalized_at,
                                            );
                                            const pekerjaList =
                                                wd?.pekerja ?? [];
                                            const detailUrl = `${show({ tenant, workOrder: wo.id }).url}#post-mortem`;

                                            return (
                                                <TableRow
                                                    key={wo.id}
                                                    href={detailUrl}
                                                >
                                                    <TableCell className="pl-5 whitespace-nowrap">
                                                        <Link
                                                            href={detailUrl}
                                                            className="font-mono text-xs font-semibold text-brand-deep hover:text-brand hover:underline dark:text-brand-strong"
                                                        >
                                                            {wo.nomor_wo}
                                                        </Link>
                                                    </TableCell>

                                                    <TableCell className="max-w-[300px]">
                                                        <Link
                                                            href={detailUrl}
                                                            className="block truncate font-semibold text-ink hover:text-brand"
                                                            title={wo.title}
                                                        >
                                                            {wo.title}
                                                        </Link>
                                                        <p className="mt-0.5 truncate text-xs text-ink-subtle">
                                                            {wo.description}
                                                        </p>
                                                        {wo.location && (
                                                            <p
                                                                className="mt-1 inline-flex max-w-full items-center gap-1 rounded bg-surface-raised px-1.5 py-0.5 text-[10.5px] font-medium text-ink-muted"
                                                                title={wo.location}
                                                            >
                                                                <MapPin
                                                                    className="size-2.5 shrink-0 text-brand"
                                                                    aria-hidden
                                                                />
                                                                <span className="truncate">
                                                                    {wo.location}
                                                                </span>
                                                            </p>
                                                        )}
                                                    </TableCell>

                                                    <TableCell className="max-w-[240px]">
                                                        <p className="truncate text-xs font-medium text-ink">
                                                            {wo
                                                                .target_department
                                                                ?.nama_department ??
                                                                '—'}
                                                        </p>
                                                        <p className="mt-0.5 truncate text-[11px] text-ink-subtle">
                                                            {pekerjaList.length >
                                                            0
                                                                ? pekerjaList.join(
                                                                      ', ',
                                                                  )
                                                                : (wo.requester
                                                                      ?.name ??
                                                                  '—')}
                                                        </p>
                                                    </TableCell>

                                                    <TableCell className="whitespace-nowrap">
                                                        <div className="flex flex-col gap-0.5 text-xs">
                                                            <span className="inline-flex items-center gap-1 font-medium text-ink tabular-nums">
                                                                <CalendarClock
                                                                    aria-hidden
                                                                    className="size-3.5 text-ink-subtle"
                                                                />
                                                                {formatDateId(
                                                                    wd?.tgl_selesai_aktual,
                                                                )}
                                                            </span>
                                                            <span className="font-mono text-[11px] text-ink-subtle tabular-nums">
                                                                {wd?.active_man_hours &&
                                                                Number(wd.active_man_hours) > 0
                                                                    ? `${wd.active_man_hours}j efektif`
                                                                    : `${wd?.jam_pengerjaan ?? '—'} jam pengerjaan`}
                                                                {wd?.on_hold_hours &&
                                                                Number(wd.on_hold_hours) > 0
                                                                    ? ` · tunda ${wd.on_hold_hours}j`
                                                                    : ''}
                                                            </span>
                                                        </div>
                                                    </TableCell>

                                                    <TableCell className="whitespace-nowrap">
                                                        <span
                                                            className={cn(
                                                                'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold',
                                                                isFinalized
                                                                    ? 'border-success/30 bg-success-subtle text-success-ink'
                                                                    : 'border-warning/30 bg-warning-subtle text-warning-ink',
                                                            )}
                                                        >
                                                            {isFinalized ? (
                                                                <>
                                                                    <Lock
                                                                        aria-hidden
                                                                        className="size-3"
                                                                    />
                                                                    Terkunci
                                                                </>
                                                            ) : (
                                                                <>
                                                                    <Hourglass
                                                                        aria-hidden
                                                                        className="size-3"
                                                                    />
                                                                    Menunggu
                                                                    analitik
                                                                </>
                                                            )}
                                                        </span>
                                                    </TableCell>

                                                    <TableCell className="pr-4 text-right whitespace-nowrap">
                                                        {!isFinalized &&
                                                        canFinalize ? (
                                                            <Button
                                                                asChild
                                                                variant="default"
                                                                size="sm"
                                                                className="h-7 px-2.5 text-xs"
                                                            >
                                                                <Link
                                                                    href={detailUrl}
                                                                >
                                                                    Isi Post-Mortem
                                                                </Link>
                                                            </Button>
                                                        ) : (
                                                            <ChevronRight
                                                                aria-hidden="true"
                                                                className="ml-auto size-4 text-ink-subtle/60 transition-transform group-hover/row:translate-x-0.5 group-hover/row:text-brand"
                                                            />
                                                        )}
                                                    </TableCell>
                                                </TableRow>
                                            );
                                        })}
                                    </TableBody>
                                </Table>
                            ) : (
                                <Table>
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead className="pl-5">
                                                No. WO
                                            </TableHead>
                                            <TableHead>Tipe Prioritas</TableHead>
                                            <TableHead>
                                                Pekerjaan &amp; Keterangan
                                            </TableHead>
                                            <TableHead>
                                                Unit Tujuan &amp; Pemohon
                                            </TableHead>
                                            <TableHead>Status</TableHead>
                                            <TableHead>
                                                Tenggat / SLA
                                            </TableHead>
                                            <TableHead className="w-8 pr-4 text-right">
                                                <span className="sr-only">Detail</span>
                                            </TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {data.map((wo) => {
                                            const isEscalated =
                                                wo.deadline_state ===
                                                    'overdue' ||
                                                wo.deadline_state ===
                                                    'escalated';
                                            const detailUrl = show({
                                                tenant,
                                                workOrder: wo.id,
                                            }).url;

                                            return (
                                                <TableRow
                                                    key={wo.id}
                                                    href={detailUrl}
                                                >
                                                    <TableCell className="pl-5 whitespace-nowrap">
                                                        <Link
                                                            href={detailUrl}
                                                            className="font-mono text-xs font-semibold text-brand-deep hover:text-brand hover:underline dark:text-brand-strong"
                                                        >
                                                            {wo.nomor_wo}
                                                        </Link>
                                                    </TableCell>

                                                    <TableCell className="whitespace-nowrap">
                                                        <div className="flex flex-wrap items-center gap-1.5">
                                                            <CategoryBadge
                                                                category={
                                                                    wo.category
                                                                }
                                                            />
                                                            <IncidentTypeBadge
                                                                type={
                                                                    wo.incident_type
                                                                }
                                                            />
                                                        </div>
                                                    </TableCell>

                                                    <TableCell className="max-w-[380px]">
                                                        <Link
                                                            href={detailUrl}
                                                            className="block truncate font-semibold text-ink hover:text-brand"
                                                            title={wo.title}
                                                        >
                                                            {wo.title}
                                                        </Link>
                                                        <p className="mt-0.5 truncate text-xs text-ink-subtle">
                                                            {wo.description}
                                                        </p>
                                                        {wo.location && (
                                                            <p
                                                                className="mt-1 inline-flex max-w-full items-center gap-1 rounded bg-surface-raised px-1.5 py-0.5 text-[10.5px] font-medium text-ink-muted"
                                                                title={wo.location}
                                                            >
                                                                <MapPin
                                                                    className="size-2.5 shrink-0 text-brand"
                                                                    aria-hidden
                                                                />
                                                                <span className="truncate">
                                                                    {wo.location}
                                                                </span>
                                                            </p>
                                                        )}
                                                    </TableCell>

                                                    <TableCell className="max-w-[240px]">
                                                        <div className="flex items-center gap-1.5">
                                                            <p className="truncate text-xs font-medium text-ink">
                                                                {wo.target_unit_label ??
                                                                    wo
                                                                        .target_department
                                                                        ?.nama_department ??
                                                                    '—'}
                                                            </p>
                                                            {wo.is_cross_branch &&
                                                                wo.origin_tenant &&
                                                                wo.target_tenant && (
                                                                    <span className="shrink-0 rounded border border-brand/25 bg-brand-soft px-1 py-0.5 font-mono text-[9px] font-semibold text-brand-deep uppercase dark:text-brand-strong">
                                                                        {
                                                                            wo
                                                                                .origin_tenant
                                                                                .code
                                                                        }
                                                                        →
                                                                        {
                                                                            wo
                                                                                .target_tenant
                                                                                .code
                                                                        }
                                                                    </span>
                                                                )}
                                                        </div>
                                                        <p className="mt-0.5 truncate text-[11px] text-ink-subtle">
                                                            Pemohon:{' '}
                                                            {wo.requester
                                                                ?.name ?? '—'}
                                                        </p>
                                                    </TableCell>

                                                    <TableCell className="whitespace-nowrap">
                                                        <div className="flex flex-wrap items-center gap-1">
                                                            <StatusBadge
                                                                status={wo.status}
                                                                compact
                                                            />
                                                            {wo.has_banned_assignee && (
                                                                <span
                                                                    title={`${wo.banned_assignees_count ?? 1} pelaksana sudah nonaktif/diblokir di OptiGate`}
                                                                    className="rounded border border-danger/30 bg-danger-subtle px-1.5 py-0.5 text-[10px] font-semibold text-danger"
                                                                >
                                                                    Pelaksana Nonaktif
                                                                </span>
                                                            )}
                                                            {wo.is_unclaimed_pool && (
                                                                <span
                                                                    title={
                                                                        wo.target_position_name
                                                                            ? `Terbuka di Papan Unit (${wo.target_position_name})`
                                                                            : 'Terbuka di Papan Unit — belum diambil teknisi'
                                                                    }
                                                                    className="rounded border border-brand/25 bg-brand-soft px-1.5 py-0.5 text-[10px] font-semibold text-brand-deep dark:text-brand-strong"
                                                                >
                                                                    Open Pool
                                                                </span>
                                                            )}
                                                            {(wo.progress_percent ?? 0) > 0 &&
                                                                wo.status !== 'closed' && (
                                                                    <span className="rounded border border-border bg-surface-raised px-1.5 py-0.5 font-mono text-[10px] font-semibold text-ink-muted tabular-nums">
                                                                        {wo.progress_percent}%
                                                                    </span>
                                                                )}
                                                            {wo.awaiting_shift_handover && (
                                                                <span className="inline-flex items-center gap-1 rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-800 dark:border-indigo-500/35 dark:bg-indigo-950/60 dark:text-indigo-200">
                                                                    <RefreshCw
                                                                        aria-hidden
                                                                        className="size-2.5"
                                                                    />
                                                                    Estafet
                                                                    {wo.handover_next_shift
                                                                        ? ` → ${wo.handover_next_shift}`
                                                                        : ''}
                                                                </span>
                                                            )}
                                                            {(wo.merged_requests_count ?? 0) > 0 && (
                                                                <span className="rounded border border-info/30 bg-info-subtle px-1.5 py-0.5 text-[10px] font-semibold text-info">
                                                                    Konsolidasi · {(wo.merged_requests_count ?? 0) + 1}
                                                                </span>
                                                            )}
                                                            {((wo.child_work_orders_count ?? 0) > 0 || wo.parent_work_order_id) && (
                                                                <span className="rounded border border-brand/25 bg-brand-soft px-1.5 py-0.5 text-[10px] font-semibold text-brand-deep dark:text-brand-strong">
                                                                    Multi-Unit
                                                                </span>
                                                            )}
                                                        </div>
                                                    </TableCell>

                                                    <TableCell className="whitespace-nowrap">
                                                        <div className="flex flex-col gap-0.5">
                                                            <div className="flex items-center gap-1.5">
                                                                <span
                                                                    className={cn(
                                                                        'text-xs font-medium',
                                                                        isEscalated
                                                                            ? 'text-danger'
                                                                            : 'text-ink',
                                                                    )}
                                                                >
                                                                    {
                                                                        wo.deadline_label
                                                                    }
                                                                </span>
                                                                <EscalationChip
                                                                    state={
                                                                        wo.deadline_state
                                                                    }
                                                                />
                                                            </div>
                                                            <span className="font-mono text-[11px] text-ink-subtle tabular-nums">
                                                                {formatDateId(
                                                                    wo.deadline_date,
                                                                )}
                                                            </span>
                                                        </div>
                                                    </TableCell>

                                                    <TableCell className="w-8 pr-4 text-right whitespace-nowrap">
                                                        <ChevronRight
                                                            aria-hidden="true"
                                                            className="ml-auto size-4 text-ink-subtle/60 transition-transform group-hover/row:translate-x-0.5 group-hover/row:text-brand"
                                                        />
                                                    </TableCell>
                                                </TableRow>
                                            );
                                        })}
                                    </TableBody>
                                </Table>
                            )}

                            {workOrders.last_page > 1 && (
                                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-slate-50/50 px-4 py-2.5 text-xs text-ink-subtle dark:bg-slate-900/30">
                                    <span>
                                        Menampilkan {workOrders.from ?? 1}–
                                        {workOrders.to ?? data.length} dari{' '}
                                        {workOrders.total ?? data.length} Work
                                        Order · Halaman {workOrders.current_page}{' '}
                                        dari {workOrders.last_page}
                                    </span>

                                    <nav
                                        className="flex items-center gap-1"
                                        aria-label="Halaman Work Order"
                                    >
                                        <Button
                                            variant="outline"
                                            size="sm"
                                            className="h-7.5 w-7.5 p-0"
                                            disabled={
                                                workOrders.current_page === 1
                                            }
                                            onClick={() =>
                                                goToPage(
                                                    workOrders.current_page - 1,
                                                )
                                            }
                                            aria-label="Halaman sebelumnya"
                                        >
                                            <ChevronLeft className="size-3.5" />
                                        </Button>
                                        {pages.map((page) => (
                                            <Button
                                                key={page}
                                                variant={
                                                    page ===
                                                    workOrders.current_page
                                                        ? 'default'
                                                        : 'outline'
                                                }
                                                size="sm"
                                                className="h-7.5 min-w-7.5 px-2 font-mono text-xs tabular-nums"
                                                onClick={() => {
                                                    if (
                                                        page !==
                                                        workOrders.current_page
                                                    ) {
                                                        goToPage(page);
                                                    }
                                                }}
                                            >
                                                {page}
                                            </Button>
                                        ))}
                                        <Button
                                            variant="outline"
                                            size="sm"
                                            className="h-7.5 w-7.5 p-0"
                                            disabled={
                                                workOrders.current_page ===
                                                workOrders.last_page
                                            }
                                            onClick={() =>
                                                goToPage(
                                                    workOrders.current_page + 1,
                                                )
                                            }
                                            aria-label="Halaman selanjutnya"
                                        >
                                            <ChevronRight className="size-3.5" />
                                        </Button>
                                    </nav>
                                </div>
                            )}
                            </div>
                        </>
                    )}
                </RegisterCard>

                {/* Mobile Pagination */}
                {data.length > 0 && workOrders.last_page > 1 && (
                    <div className="flex items-center justify-between md:hidden">
                        <Button
                            variant="outline"
                            size="sm"
                            disabled={workOrders.current_page === 1}
                            onClick={() =>
                                goToPage(workOrders.current_page - 1)
                            }
                        >
                            <ChevronLeft className="size-4" />
                            Sebelumnya
                        </Button>
                        <span className="font-mono text-xs text-ink-muted tabular-nums">
                            {workOrders.current_page} / {workOrders.last_page}
                        </span>
                        <Button
                            variant="outline"
                            size="sm"
                            disabled={
                                workOrders.current_page === workOrders.last_page
                            }
                            onClick={() =>
                                goToPage(workOrders.current_page + 1)
                            }
                        >
                            Selanjutnya
                            <ChevronRight className="size-4" />
                        </Button>
                    </div>
                )}
            </div>
        </>
    );
}
