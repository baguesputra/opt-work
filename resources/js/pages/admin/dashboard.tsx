import { Head, Link, router } from '@inertiajs/react';
import {
    Building2,
    CheckCircle2,
    ChevronRight,
    ClipboardList,
    Clock,
    LayoutGrid,
    RefreshCw,
    Search,
    ShieldCheck,
    Table2,
    TriangleAlert,
    Users,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
    TenantSelector,
    type AdminTenantItem,
    type TenantViewMode,
} from '@/components/admin/TenantSelector';
import { CategoryBadge, type WoCategory } from '@/components/category-badge';
import {
    RegisterCard,
    RegisterToolbar,
} from '@/components/enterprise/register-card';
import { StatusBadge, type WoStatus } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table';
import { cn } from '@/lib/utils';
import tenantsRoutes from '@/routes/tenants';
import { show as showWorkOrder } from '@/routes/work-orders';

type AdminSummary = {
    total_tenants: number;
    active_tenants: number;
    inactive_tenants: number;
    total_divisions: number;
    total_departments: number;
    total_positions: number;
    total_employees: number;
    total_work_orders: number;
    open_work_orders: number;
    closed_work_orders: number;
    urgent_work_orders: number;
    overdue_work_orders: number;
    on_hold_work_orders: number;
    pending_verify_work_orders: number;
    completion_rate: number;
};

type WatchlistItem = {
    id: string;
    nomor_wo: string;
    title: string;
    category: WoCategory;
    status: WoStatus;
    deadline_date: string | null;
    is_overdue: boolean;
    is_escalated: boolean;
    tenant_code: string;
    tenant_name: string;
    target_department_name: string | null;
};

interface AdminDashboardProps {
    meta?: {
        date_label: string;
        time_label: string;
        scope_label: string;
    };
    summary?: AdminSummary;
    tenants: AdminTenantItem[];
    priorityWatchlist?: WatchlistItem[];
    canManageTenants: boolean;
}

type StatusFilter = 'all' | 'active' | 'inactive';

const formatDateId = (value: string | null | undefined): string =>
    value
        ? new Date(value).toLocaleDateString('id-ID', {
              day: 'numeric',
              month: 'short',
              year: 'numeric',
          })
        : '—';

function computeFallbackSummary(tenants: AdminTenantItem[]): AdminSummary {
    const totalTenants = tenants.length;
    const activeTenants = tenants.filter((t) => t.is_active).length;
    const totalWorkOrders = tenants.reduce(
        (acc, t) => acc + t.stats.work_orders,
        0,
    );
    const openWorkOrders = tenants.reduce(
        (acc, t) => acc + t.stats.open_work_orders,
        0,
    );
    const closedWorkOrders = tenants.reduce(
        (acc, t) =>
            acc +
            (t.stats.closed_work_orders ??
                Math.max(0, t.stats.work_orders - t.stats.open_work_orders)),
        0,
    );

    return {
        total_tenants: totalTenants,
        active_tenants: activeTenants,
        inactive_tenants: totalTenants - activeTenants,
        total_divisions: tenants.reduce((acc, t) => acc + t.stats.divisions, 0),
        total_departments: tenants.reduce(
            (acc, t) => acc + t.stats.departments,
            0,
        ),
        total_positions: tenants.reduce((acc, t) => acc + t.stats.positions, 0),
        total_employees: tenants.reduce((acc, t) => acc + t.stats.employees, 0),
        total_work_orders: totalWorkOrders,
        open_work_orders: openWorkOrders,
        closed_work_orders: closedWorkOrders,
        urgent_work_orders: tenants.reduce(
            (acc, t) => acc + (t.stats.urgent_work_orders ?? 0),
            0,
        ),
        overdue_work_orders: tenants.reduce(
            (acc, t) => acc + (t.stats.overdue_work_orders ?? 0),
            0,
        ),
        on_hold_work_orders: tenants.reduce(
            (acc, t) => acc + (t.stats.on_hold_work_orders ?? 0),
            0,
        ),
        pending_verify_work_orders: tenants.reduce(
            (acc, t) => acc + (t.stats.pending_verify_work_orders ?? 0),
            0,
        ),
        completion_rate:
            totalWorkOrders > 0
                ? Math.round((closedWorkOrders / totalWorkOrders) * 100)
                : 100,
    };
}

export default function AdminDashboard({
    meta,
    summary: summaryProp,
    tenants,
    priorityWatchlist = [],
    canManageTenants,
}: AdminDashboardProps) {
    const [searchQuery, setSearchQuery] = useState('');
    const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
    const [viewMode, setViewMode] = useState<TenantViewMode>('cards');
    const [refreshing, setRefreshing] = useState(false);

    const summary = useMemo(
        () => summaryProp ?? computeFallbackSummary(tenants),
        [summaryProp, tenants],
    );

    const filteredTenants = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();

        return tenants.filter((tenant) => {
            if (statusFilter === 'active' && !tenant.is_active) return false;
            if (statusFilter === 'inactive' && tenant.is_active) return false;
            if (!q) return true;

            return (
                tenant.name.toLowerCase().includes(q) ||
                (tenant.code ?? '').toLowerCase().includes(q)
            );
        });
    }, [tenants, searchQuery, statusFilter]);

    const hasActiveFilters =
        searchQuery.trim() !== '' || statusFilter !== 'all';

    const handleRefresh = () => {
        if (refreshing) return;
        setRefreshing(true);
        router.reload({
            only: ['meta', 'summary', 'tenants', 'priorityWatchlist'],
            onFinish: () => setRefreshing(false),
        });
    };

    const resetFilters = () => {
        setSearchQuery('');
        setStatusFilter('all');
    };

    const statusOptions: Array<{
        value: StatusFilter;
        label: string;
        count: number;
    }> = [
        { value: 'all', label: 'Semua', count: summary.total_tenants },
        { value: 'active', label: 'Aktif', count: summary.active_tenants },
        {
            value: 'inactive',
            label: 'Nonaktif',
            count: summary.inactive_tenants,
        },
    ];

    return (
        <>
            <Head title="Dashboard Lintas Unit Bisnis" />

            <div className="space-y-5">
                {/* ── 1. EXECUTIVE HEADER + 4-COLUMN HAIRLINE KPI BAR ── */}
                <div className="space-y-4">
                    <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                        <div>
                            <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                                <span className="text-[11px] font-semibold tracking-[0.06em] text-brand uppercase">
                                    {meta?.scope_label ??
                                        'Panel Eksekutif Lintas Cabang'}
                                </span>
                                {meta?.date_label && (
                                    <>
                                        <span
                                            aria-hidden="true"
                                            className="size-1 rounded-full bg-border-strong"
                                        />
                                        <span>{meta.date_label}</span>
                                    </>
                                )}
                                {meta?.time_label && (
                                    <>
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
                                    </>
                                )}
                            </div>
                            <h1 className="mt-1 text-xl font-bold tracking-[-0.02em] text-ink sm:text-[1.375rem]">
                                Dashboard Lintas Unit Bisnis
                            </h1>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={handleRefresh}
                                disabled={refreshing}
                                className="h-8 bg-card text-xs shadow-card"
                            >
                                <RefreshCw
                                    aria-hidden="true"
                                    className={cn(
                                        'size-3.5',
                                        refreshing && 'animate-spin',
                                    )}
                                />
                                {refreshing ? 'Memuat…' : 'Segarkan'}
                            </Button>

                            {canManageTenants && (
                                <Button
                                    asChild
                                    variant="outline"
                                    size="sm"
                                    className="h-8 bg-card text-xs shadow-card"
                                >
                                    <Link href={tenantsRoutes.index()}>
                                        <Building2
                                            aria-hidden="true"
                                            className="size-3.5"
                                        />
                                        Kelola Unit Bisnis
                                    </Link>
                                </Button>
                            )}
                        </div>
                    </header>

                    {/* Procore Flat Hairline-Divided 4-Column Corporate KPI Bar */}
                    <section
                        aria-label="Ringkasan indikator lintas unit bisnis"
                        className="grid grid-cols-1 gap-px overflow-hidden rounded-lg border border-border bg-border shadow-card sm:grid-cols-2 xl:grid-cols-4"
                    >
                        {/* Cell 1: Active Branches */}
                        <div className="flex flex-col justify-between bg-card px-4 py-3.5 sm:px-5 sm:py-4">
                            <div className="flex items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.05em] text-ink-muted uppercase">
                                    <Building2
                                        strokeWidth={1.75}
                                        className="size-3.5 text-ink-subtle"
                                        aria-hidden="true"
                                    />
                                    Unit Bisnis Aktif
                                </span>
                                <span
                                    className={cn(
                                        'inline-flex items-center rounded px-1.5 py-0.5 text-[10.5px] font-semibold tracking-wide uppercase tabular-nums',
                                        summary.inactive_tenants === 0
                                            ? 'bg-success-subtle text-success'
                                            : 'bg-surface-sunken text-ink-muted',
                                    )}
                                >
                                    {summary.inactive_tenants === 0
                                        ? 'Semua aktif'
                                        : `${summary.inactive_tenants} nonaktif`}
                                </span>
                            </div>
                            <div className="mt-3">
                                <p className="font-sans text-[26px] leading-none font-bold tracking-[-0.025em] text-ink tabular-nums">
                                    {summary.active_tenants}
                                    <span className="ml-1 text-base font-medium text-ink-subtle">
                                        / {summary.total_tenants}
                                    </span>
                                </p>
                                <p className="mt-2 text-xs text-ink-muted tabular-nums">
                                    {summary.total_departments} departemen ·{' '}
                                    {summary.total_divisions} divisi
                                </p>
                            </div>
                        </div>

                        {/* Cell 2: Open Work Orders */}
                        <div className="flex flex-col justify-between bg-card px-4 py-3.5 sm:px-5 sm:py-4">
                            <div className="flex items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.05em] text-ink-muted uppercase">
                                    <ClipboardList
                                        strokeWidth={1.75}
                                        className="size-3.5 text-ink-subtle"
                                        aria-hidden="true"
                                    />
                                    Work Order Aktif
                                </span>
                                {summary.urgent_work_orders > 0 ? (
                                    <span className="inline-flex items-center rounded bg-warning-subtle px-1.5 py-0.5 text-[10.5px] font-semibold tracking-wide text-warning-ink uppercase tabular-nums">
                                        {summary.urgent_work_orders} urgent
                                    </span>
                                ) : (
                                    <span className="inline-flex items-center rounded bg-surface-sunken px-1.5 py-0.5 text-[10.5px] font-semibold tracking-wide text-ink-muted uppercase">
                                        Terkendali
                                    </span>
                                )}
                            </div>
                            <div className="mt-3">
                                <div className="flex items-baseline justify-between gap-2">
                                    <p className="font-sans text-[26px] leading-none font-bold tracking-[-0.025em] text-ink tabular-nums">
                                        {summary.open_work_orders}
                                    </p>
                                    {summary.overdue_work_orders > 0 && (
                                        <span className="text-[11px] font-semibold text-danger tabular-nums">
                                            {summary.overdue_work_orders}{' '}
                                            overdue
                                        </span>
                                    )}
                                </div>
                                <p className="mt-2 text-xs text-ink-muted tabular-nums">
                                    {summary.on_hold_work_orders} tertunda ·{' '}
                                    {summary.pending_verify_work_orders}{' '}
                                    verifikasi
                                </p>
                            </div>
                        </div>

                        {/* Cell 3: Completion Rate */}
                        <div className="flex flex-col justify-between bg-card px-4 py-3.5 sm:px-5 sm:py-4">
                            <div className="flex items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.05em] text-ink-muted uppercase">
                                    <ShieldCheck
                                        strokeWidth={1.75}
                                        className="size-3.5 text-ink-subtle"
                                        aria-hidden="true"
                                    />
                                    Tingkat Penyelesaian
                                </span>
                                <span className="inline-flex items-center rounded bg-surface-sunken px-1.5 py-0.5 text-[10.5px] font-semibold tracking-wide text-ink-muted uppercase tabular-nums">
                                    {summary.total_work_orders} WO
                                </span>
                            </div>
                            <div className="mt-3">
                                <p className="font-sans text-[26px] leading-none font-bold tracking-[-0.025em] text-ink tabular-nums">
                                    {summary.completion_rate}%
                                </p>
                                <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-[2px] bg-surface-sunken">
                                    <div
                                        className="h-full rounded-[2px] bg-brand transition-[width] duration-300"
                                        style={{
                                            width: `${Math.min(100, Math.max(0, summary.completion_rate))}%`,
                                        }}
                                    />
                                </div>
                                <p className="mt-1.5 text-xs text-ink-muted tabular-nums">
                                    {summary.closed_work_orders} selesai dari{' '}
                                    {summary.total_work_orders} WO valid
                                </p>
                            </div>
                        </div>

                        {/* Cell 4: Workforce */}
                        <div className="flex flex-col justify-between bg-card px-4 py-3.5 sm:px-5 sm:py-4">
                            <div className="flex items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.05em] text-ink-muted uppercase">
                                    <Users
                                        strokeWidth={1.75}
                                        className="size-3.5 text-ink-subtle"
                                        aria-hidden="true"
                                    />
                                    SDM Aktif
                                </span>
                                <span className="inline-flex items-center rounded bg-surface-sunken px-1.5 py-0.5 text-[10.5px] font-semibold tracking-wide text-ink-muted uppercase tabular-nums">
                                    {summary.total_positions} jabatan
                                </span>
                            </div>
                            <div className="mt-3">
                                <p className="font-sans text-[26px] leading-none font-bold tracking-[-0.025em] text-ink tabular-nums">
                                    {summary.total_employees}
                                </p>
                                <p className="mt-2 text-xs text-ink-muted tabular-nums">
                                    Tersebar di {summary.active_tenants} unit
                                    bisnis aktif
                                </p>
                            </div>
                        </div>
                    </section>
                </div>

                {/* ── 2. UNIFIED REGISTER CARD: UNIT BISNIS (CARDS / TABLE) ── */}
                <section aria-label="Daftar unit bisnis">
                    <RegisterCard loading={refreshing}>
                        <RegisterToolbar>
                            <div className="flex flex-wrap items-center gap-2.5">
                                <div
                                    role="tablist"
                                    aria-label="Filter status unit bisnis"
                                    className="inline-flex items-center gap-0.5 rounded-md border border-border bg-card p-0.5"
                                >
                                    {statusOptions.map((option) => {
                                        const active =
                                            statusFilter === option.value;
                                        return (
                                            <button
                                                key={option.value}
                                                type="button"
                                                role="tab"
                                                aria-selected={active}
                                                onClick={() =>
                                                    setStatusFilter(
                                                        option.value,
                                                    )
                                                }
                                                className={cn(
                                                    'inline-flex cursor-pointer items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium transition-colors',
                                                    active
                                                        ? 'bg-brand-soft font-semibold text-brand-deep dark:text-brand-strong'
                                                        : 'text-ink-muted hover:text-ink',
                                                )}
                                            >
                                                <span>{option.label}</span>
                                                <span
                                                    className={cn(
                                                        'rounded-full px-1.5 py-0.5 font-mono text-[10px] leading-none tabular-nums',
                                                        active
                                                            ? 'bg-brand/15 text-brand-deep dark:text-brand-strong'
                                                            : 'bg-surface-sunken text-ink-subtle',
                                                    )}
                                                >
                                                    {option.count}
                                                </span>
                                            </button>
                                        );
                                    })}
                                </div>

                                <div className="relative w-full sm:w-64">
                                    <Search
                                        aria-hidden="true"
                                        className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-ink-subtle"
                                    />
                                    <Input
                                        type="search"
                                        placeholder="Cari nama atau kode cabang…"
                                        value={searchQuery}
                                        onChange={(e) =>
                                            setSearchQuery(e.target.value)
                                        }
                                        className="h-8 bg-card pl-8 text-xs"
                                    />
                                </div>
                            </div>

                            <div className="flex items-center justify-between gap-2 sm:justify-end">
                                <span className="text-[11px] text-ink-subtle tabular-nums">
                                    Menampilkan {filteredTenants.length} dari{' '}
                                    {tenants.length} unit
                                </span>

                                <div
                                    role="group"
                                    aria-label="Mode tampilan unit bisnis"
                                    className="inline-flex items-center gap-0.5 rounded-md border border-border bg-card p-0.5"
                                >
                                    <button
                                        type="button"
                                        aria-pressed={viewMode === 'cards'}
                                        onClick={() => setViewMode('cards')}
                                        className={cn(
                                            'inline-flex cursor-pointer items-center gap-1 rounded px-2 py-1 text-xs font-medium transition-colors',
                                            viewMode === 'cards'
                                                ? 'bg-surface-raised font-semibold text-ink shadow-2xs'
                                                : 'text-ink-muted hover:text-ink',
                                        )}
                                    >
                                        <LayoutGrid
                                            className="size-3.5"
                                            aria-hidden="true"
                                        />
                                        <span className="hidden sm:inline">
                                            Kartu
                                        </span>
                                    </button>
                                    <button
                                        type="button"
                                        aria-pressed={viewMode === 'table'}
                                        onClick={() => setViewMode('table')}
                                        className={cn(
                                            'inline-flex cursor-pointer items-center gap-1 rounded px-2 py-1 text-xs font-medium transition-colors',
                                            viewMode === 'table'
                                                ? 'bg-surface-raised font-semibold text-ink shadow-2xs'
                                                : 'text-ink-muted hover:text-ink',
                                        )}
                                    >
                                        <Table2
                                            className="size-3.5"
                                            aria-hidden="true"
                                        />
                                        <span className="hidden sm:inline">
                                            Tabel
                                        </span>
                                    </button>
                                </div>
                            </div>
                        </RegisterToolbar>

                        <div
                            className={cn(
                                viewMode === 'cards' &&
                                    filteredTenants.length > 0 &&
                                    'p-4',
                            )}
                        >
                            <TenantSelector
                                tenants={filteredTenants}
                                viewMode={viewMode}
                                hasActiveFilters={hasActiveFilters}
                                onResetFilters={resetFilters}
                            />
                        </div>
                    </RegisterCard>
                </section>

                {/* ── 3. CROSS-TENANT PRIORITY WATCHLIST ── */}
                <section aria-label="Perlu perhatian lintas cabang">
                    <RegisterCard>
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface-raised px-4 py-2.5">
                            <div className="flex items-center gap-2">
                                {priorityWatchlist.length > 0 ? (
                                    <TriangleAlert
                                        aria-hidden="true"
                                        className="size-4 shrink-0 text-warning"
                                    />
                                ) : (
                                    <CheckCircle2
                                        aria-hidden="true"
                                        className="size-4 shrink-0 text-success"
                                    />
                                )}
                                <div>
                                    <h2 className="text-sm font-semibold text-ink">
                                        Perlu Perhatian Lintas Cabang
                                    </h2>
                                    <p className="text-[11px] text-ink-muted">
                                        Work Order eskalasi, lewat batas,
                                        urgent, atau tertunda dari seluruh unit
                                        bisnis.
                                    </p>
                                </div>
                            </div>
                            <span
                                className={cn(
                                    'inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold tabular-nums',
                                    priorityWatchlist.length > 0
                                        ? 'bg-warning-subtle text-warning-ink'
                                        : 'bg-success-subtle text-success',
                                )}
                            >
                                {priorityWatchlist.length > 0
                                    ? `${priorityWatchlist.length} tiket prioritas`
                                    : 'Semua Terkendali'}
                            </span>
                        </div>

                        {priorityWatchlist.length === 0 ? (
                            <div className="flex items-center gap-2.5 px-4 py-4 text-xs text-ink-muted">
                                <CheckCircle2
                                    aria-hidden="true"
                                    className="size-4 shrink-0 text-success"
                                />
                                <span>
                                    Tidak ada Work Order eskalasi, lewat batas,
                                    urgent, atau tertunda di seluruh unit
                                    bisnis.
                                </span>
                            </div>
                        ) : (
                            <div className="overflow-x-auto">
                                <Table>
                                    <TableHeader>
                                        <TableRow className="bg-surface-raised/50 hover:bg-surface-raised/50">
                                            <TableHead className="w-[90px]">
                                                Cabang
                                            </TableHead>
                                            <TableHead className="min-w-[260px]">
                                                Work Order
                                            </TableHead>
                                            <TableHead className="w-[155px]">
                                                Prioritas
                                            </TableHead>
                                            <TableHead className="w-[175px]">
                                                Status
                                            </TableHead>
                                            <TableHead className="w-[160px]">
                                                Deadline
                                            </TableHead>
                                            <TableHead className="w-[36px]" />
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {priorityWatchlist.map((item) => {
                                            const href = showWorkOrder.url({
                                                tenant: item.tenant_code,
                                                workOrder: item.id,
                                            });
                                            return (
                                                <TableRow
                                                    key={`${item.tenant_code}-${item.id}`}
                                                    onClick={(event) => {
                                                        const el =
                                                            event.target instanceof
                                                            HTMLElement
                                                                ? event.target
                                                                : null;
                                                        if (
                                                            el?.closest(
                                                                'a, button',
                                                            )
                                                        ) {
                                                            return;
                                                        }
                                                        router.visit(href);
                                                    }}
                                                    className="cursor-pointer transition-colors hover:bg-surface-raised/60"
                                                >
                                                    <TableCell>
                                                        <span className="inline-flex items-center rounded border border-border bg-surface-raised px-2 py-0.5 font-mono text-[10.5px] font-semibold tracking-wider text-ink uppercase">
                                                            {item.tenant_code}
                                                        </span>
                                                    </TableCell>
                                                    <TableCell>
                                                        <Link
                                                            href={href}
                                                            className="block min-w-0 space-y-0.5"
                                                        >
                                                            <div className="flex items-center gap-2">
                                                                <span className="font-mono text-xs font-semibold text-brand-deep dark:text-brand-strong">
                                                                    {
                                                                        item.nomor_wo
                                                                    }
                                                                </span>
                                                                {item.target_department_name && (
                                                                    <span className="truncate text-[11px] text-ink-subtle">
                                                                        ·{' '}
                                                                        {
                                                                            item.target_department_name
                                                                        }
                                                                    </span>
                                                                )}
                                                            </div>
                                                            <p className="truncate text-xs font-medium text-ink">
                                                                {item.title}
                                                            </p>
                                                        </Link>
                                                    </TableCell>
                                                    <TableCell>
                                                        <CategoryBadge
                                                            category={
                                                                item.category
                                                            }
                                                        />
                                                    </TableCell>
                                                    <TableCell>
                                                        <StatusBadge
                                                            status={item.status}
                                                            compact
                                                        />
                                                    </TableCell>
                                                    <TableCell>
                                                        <div className="flex flex-col items-start gap-0.5">
                                                            <span className="text-xs text-ink tabular-nums">
                                                                {formatDateId(
                                                                    item.deadline_date,
                                                                )}
                                                            </span>
                                                            {(item.is_escalated ||
                                                                item.is_overdue) && (
                                                                <span className="inline-flex items-center gap-1 rounded bg-danger-subtle px-1.5 py-0.5 text-[10px] font-semibold text-danger">
                                                                    <Clock
                                                                        className="size-2.5"
                                                                        aria-hidden="true"
                                                                    />
                                                                    {item.is_escalated
                                                                        ? 'Eskalasi'
                                                                        : 'Lewat Batas'}
                                                                </span>
                                                            )}
                                                        </div>
                                                    </TableCell>
                                                    <TableCell className="text-right">
                                                        <ChevronRight
                                                            className="size-4 text-ink-subtle"
                                                            aria-hidden="true"
                                                        />
                                                    </TableCell>
                                                </TableRow>
                                            );
                                        })}
                                    </TableBody>
                                </Table>
                            </div>
                        )}
                    </RegisterCard>
                </section>
            </div>
        </>
    );
}
