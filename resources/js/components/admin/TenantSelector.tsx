import {
    AlertTriangle,
    ArrowRight,
    Building2,
    CheckCircle2,
    ChevronRight,
    ClipboardList,
    Clock,
    PauseCircle,
    SearchX,
} from 'lucide-react';
import { EmptyState } from '@/components/enterprise/empty-state';
import { Button } from '@/components/ui/button';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table';
import { switchTenant } from '@/lib/tenant';
import { cn } from '@/lib/utils';

export type TenantStats = {
    divisions: number;
    departments: number;
    positions: number;
    employees: number;
    work_orders: number;
    open_work_orders: number;
    closed_work_orders?: number;
    urgent_work_orders?: number;
    overdue_work_orders?: number;
    on_hold_work_orders?: number;
    pending_verify_work_orders?: number;
    completion_rate?: number;
};

export type AdminTenantItem = {
    id: string;
    name: string;
    code?: string | null;
    is_active: boolean;
    stats: TenantStats;
};

export type TenantViewMode = 'cards' | 'table';

interface TenantSelectorProps {
    tenants: AdminTenantItem[];
    viewMode?: TenantViewMode;
    hasActiveFilters?: boolean;
    onResetFilters?: () => void;
    onSelect?: (tenantCode: string) => void;
    className?: string;
}

function StatusTag({ active }: { active: boolean }) {
    return (
        <span
            className={cn(
                'inline-flex shrink-0 items-center gap-1 rounded px-2 py-0.5 text-[10.5px] font-semibold tracking-wider uppercase',
                active
                    ? 'bg-success-subtle text-success'
                    : 'bg-surface-sunken text-ink-subtle',
            )}
        >
            {active ? (
                <CheckCircle2 className="size-3" aria-hidden="true" />
            ) : (
                <AlertTriangle className="size-3" aria-hidden="true" />
            )}
            {active ? 'Aktif' : 'Nonaktif'}
        </span>
    );
}

function computeDerived(tenant: AdminTenantItem) {
    const total = tenant.stats.work_orders;
    const open = tenant.stats.open_work_orders;
    const closed =
        tenant.stats.closed_work_orders ?? Math.max(0, total - open);
    const completionRate =
        tenant.stats.completion_rate ??
        (total > 0 ? Math.round((closed / total) * 100) : 100);
    const urgent = tenant.stats.urgent_work_orders ?? 0;
    const overdue = tenant.stats.overdue_work_orders ?? 0;
    const onHold = tenant.stats.on_hold_work_orders ?? 0;
    const pendingVerify = tenant.stats.pending_verify_work_orders ?? 0;

    return {
        total,
        open,
        closed,
        completionRate,
        urgent,
        overdue,
        onHold,
        pendingVerify,
    };
}

function shouldIgnoreRowClick(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    if (target.closest('a, button, input, select, textarea, [role="menuitem"]')) {
        return true;
    }
    const selection = window.getSelection?.();
    return Boolean(selection && selection.toString().trim().length > 0);
}

export function TenantSelector({
    tenants,
    viewMode = 'cards',
    hasActiveFilters = false,
    onResetFilters,
    onSelect,
    className,
}: TenantSelectorProps) {
    const handleEnterTenant = (
        code: string | null | undefined,
        targetRouteName: 'dashboard' | 'work-orders.index' = 'dashboard',
    ) => {
        if (!code) return;
        if (onSelect && targetRouteName === 'dashboard') {
            onSelect(code);
            return;
        }
        switchTenant(code, { name: targetRouteName, params: {} });
    };

    if (!tenants.length) {
        return (
            <EmptyState
                icon={hasActiveFilters ? SearchX : Building2}
                title={
                    hasActiveFilters
                        ? 'Tidak ada unit bisnis yang cocok'
                        : 'Belum Ada Unit Bisnis'
                }
                description={
                    hasActiveFilters
                        ? 'Ubah kata kunci pencarian atau filter status untuk melihat unit bisnis lainnya.'
                        : 'Sinkronkan unit bisnis dari Optigate terlebih dahulu untuk mulai memantau operasional cabang.'
                }
                action={
                    hasActiveFilters && onResetFilters ? (
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={onResetFilters}
                        >
                            Reset Filter
                        </Button>
                    ) : undefined
                }
            />
        );
    }

    if (viewMode === 'table') {
        return (
            <div className={cn('overflow-x-auto', className)}>
                <Table>
                    <TableHeader>
                        <TableRow className="bg-surface-raised/60 hover:bg-surface-raised/60">
                            <TableHead className="min-w-[240px]">
                                Unit Bisnis
                            </TableHead>
                            <TableHead className="w-[110px]">Status</TableHead>
                            <TableHead className="min-w-[160px]">
                                WO Aktif
                            </TableHead>
                            <TableHead className="min-w-[170px]">
                                Penyelesaian
                            </TableHead>
                            <TableHead className="min-w-[170px]">
                                SDM &amp; Organisasi
                            </TableHead>
                            <TableHead className="w-[240px] text-right">
                                Aksi
                            </TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {tenants.map((tenant) => {
                            const metrics = computeDerived(tenant);
                            const canEnter = Boolean(
                                tenant.is_active && tenant.code,
                            );

                            return (
                                <TableRow
                                    key={tenant.id}
                                    onClick={(event) => {
                                        if (
                                            !canEnter ||
                                            shouldIgnoreRowClick(event.target)
                                        ) {
                                            return;
                                        }
                                        handleEnterTenant(
                                            tenant.code,
                                            'dashboard',
                                        );
                                    }}
                                    className={cn(
                                        'transition-colors',
                                        canEnter &&
                                            'cursor-pointer hover:bg-surface-raised/60',
                                        !tenant.is_active && 'opacity-70',
                                    )}
                                >
                                    <TableCell>
                                        <div className="flex items-center gap-2.5">
                                            {tenant.code && (
                                                <span className="inline-flex shrink-0 items-center rounded border border-border bg-surface-raised px-2 py-0.5 font-mono text-[11px] font-semibold tracking-wide text-ink uppercase">
                                                    {tenant.code}
                                                </span>
                                            )}
                                            <div className="min-w-0">
                                                <p className="truncate font-semibold text-ink">
                                                    {tenant.name}
                                                </p>
                                                <p className="text-[11px] text-ink-subtle tabular-nums">
                                                    {tenant.stats.divisions}{' '}
                                                    divisi ·{' '}
                                                    {tenant.stats.positions}{' '}
                                                    jabatan
                                                </p>
                                            </div>
                                        </div>
                                    </TableCell>

                                    <TableCell>
                                        <StatusTag active={tenant.is_active} />
                                    </TableCell>

                                    <TableCell>
                                        <div className="flex flex-wrap items-center gap-1.5">
                                            <span className="font-mono text-sm font-bold text-ink tabular-nums">
                                                {metrics.open}
                                            </span>
                                            {metrics.overdue > 0 && (
                                                <span className="inline-flex items-center gap-1 rounded bg-danger-subtle px-1.5 py-0.5 text-[10px] font-semibold text-danger tabular-nums">
                                                    <Clock
                                                        className="size-2.5"
                                                        aria-hidden="true"
                                                    />
                                                    {metrics.overdue} overdue
                                                </span>
                                            )}
                                            {metrics.urgent > 0 && (
                                                <span className="inline-flex items-center rounded bg-warning-subtle px-1.5 py-0.5 text-[10px] font-semibold text-warning-ink tabular-nums">
                                                    {metrics.urgent} urgent
                                                </span>
                                            )}
                                            {metrics.onHold > 0 && (
                                                <span className="inline-flex items-center gap-1 rounded bg-surface-sunken px-1.5 py-0.5 text-[10px] font-semibold text-ink-muted tabular-nums">
                                                    <PauseCircle
                                                        className="size-2.5"
                                                        aria-hidden="true"
                                                    />
                                                    {metrics.onHold} tunda
                                                </span>
                                            )}
                                        </div>
                                    </TableCell>

                                    <TableCell>
                                        <div className="space-y-1">
                                            <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums">
                                                <span className="font-semibold text-ink">
                                                    {metrics.completionRate}%
                                                </span>
                                                <span className="text-ink-subtle">
                                                    {metrics.closed}/
                                                    {metrics.total} WO
                                                </span>
                                            </div>
                                            <div className="h-1.5 w-full overflow-hidden rounded-[2px] bg-surface-sunken">
                                                <div
                                                    className="h-full rounded-[2px] bg-brand transition-[width] duration-300"
                                                    style={{
                                                        width: `${Math.min(100, Math.max(0, metrics.completionRate))}%`,
                                                    }}
                                                />
                                            </div>
                                        </div>
                                    </TableCell>

                                    <TableCell className="text-xs text-ink-muted tabular-nums">
                                        <span className="font-semibold text-ink">
                                            {tenant.stats.employees}
                                        </span>{' '}
                                        karyawan ·{' '}
                                        <span className="font-semibold text-ink">
                                            {tenant.stats.departments}
                                        </span>{' '}
                                        dept
                                    </TableCell>

                                    <TableCell className="text-right">
                                        <div className="inline-flex items-center justify-end gap-1.5">
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                disabled={!canEnter}
                                                onClick={() =>
                                                    handleEnterTenant(
                                                        tenant.code,
                                                        'work-orders.index',
                                                    )
                                                }
                                                className="h-7 px-2.5 text-xs"
                                            >
                                                <ClipboardList
                                                    className="size-3.5"
                                                    aria-hidden="true"
                                                />
                                                WO
                                            </Button>
                                            <Button
                                                type="button"
                                                size="sm"
                                                disabled={!canEnter}
                                                aria-label={`Masuk ke ${tenant.name}`}
                                                onClick={() =>
                                                    handleEnterTenant(
                                                        tenant.code,
                                                        'dashboard',
                                                    )
                                                }
                                                className="h-7 px-2.5 text-xs"
                                            >
                                                Masuk
                                                <ArrowRight
                                                    className="size-3"
                                                    aria-hidden="true"
                                                />
                                            </Button>
                                            <ChevronRight
                                                className={cn(
                                                    'size-4 text-ink-subtle',
                                                    !canEnter && 'opacity-30',
                                                )}
                                                aria-hidden="true"
                                            />
                                        </div>
                                    </TableCell>
                                </TableRow>
                            );
                        })}
                    </TableBody>
                </Table>
            </div>
        );
    }

    return (
        <div
            className={cn(
                'grid grid-cols-1 gap-3.5 md:grid-cols-2',
                tenants.length > 4 && 'xl:grid-cols-3',
                className,
            )}
        >
            {tenants.map((tenant) => {
                const metrics = computeDerived(tenant);
                const canEnter = Boolean(tenant.is_active && tenant.code);

                return (
                    <article
                        key={tenant.id}
                        onClick={(event) => {
                            if (
                                !canEnter ||
                                shouldIgnoreRowClick(event.target)
                            ) {
                                return;
                            }
                            handleEnterTenant(tenant.code, 'dashboard');
                        }}
                        className={cn(
                            'group flex flex-col justify-between overflow-hidden rounded-lg border border-border bg-card p-4 shadow-card transition-colors duration-150',
                            canEnter &&
                                'cursor-pointer hover:border-brand/45 hover:bg-surface-raised/25',
                            !tenant.is_active &&
                                'bg-surface-raised/60 opacity-75',
                        )}
                    >
                        <div className="space-y-3.5">
                            {/* Card Header */}
                            <div className="flex items-start justify-between gap-2.5">
                                <div className="min-w-0 space-y-1">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        {tenant.code && (
                                            <span className="inline-flex items-center rounded border border-border bg-surface-raised px-1.5 py-0.5 font-mono text-[10.5px] font-semibold tracking-wider text-ink uppercase">
                                                {tenant.code}
                                            </span>
                                        )}
                                        <StatusTag active={tenant.is_active} />
                                    </div>
                                    <h3
                                        className={cn(
                                            'truncate text-[15px] font-bold tracking-[-0.01em] text-ink',
                                            canEnter &&
                                                'transition-colors group-hover:text-brand',
                                        )}
                                    >
                                        {tenant.name}
                                    </h3>
                                </div>

                                {metrics.overdue > 0 ? (
                                    <span className="inline-flex shrink-0 items-center gap-1 rounded border border-danger/25 bg-danger-subtle px-2 py-0.5 text-[10.5px] font-semibold text-danger tabular-nums">
                                        <Clock
                                            className="size-3"
                                            aria-hidden="true"
                                        />
                                        {metrics.overdue} Overdue
                                    </span>
                                ) : metrics.onHold > 0 ? (
                                    <span className="inline-flex shrink-0 items-center gap-1 rounded border border-warning/25 bg-warning-subtle px-2 py-0.5 text-[10.5px] font-semibold text-warning-ink tabular-nums">
                                        <PauseCircle
                                            className="size-3"
                                            aria-hidden="true"
                                        />
                                        {metrics.onHold} Tertunda
                                    </span>
                                ) : null}
                            </div>

                            {/* Completion Progress */}
                            <div className="space-y-1.5">
                                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                    <span className="font-medium text-ink-muted">
                                        Penyelesaian WO
                                    </span>
                                    <span className="font-mono font-semibold text-ink tabular-nums">
                                        {metrics.completionRate}%
                                        <span className="ml-1.5 font-sans text-[11px] font-normal text-ink-subtle">
                                            ({metrics.closed}/{metrics.total})
                                        </span>
                                    </span>
                                </div>
                                <div className="h-1.5 w-full overflow-hidden rounded-[2px] bg-surface-sunken">
                                    <div
                                        className="h-full rounded-[2px] bg-brand transition-[width] duration-300"
                                        style={{
                                            width: `${Math.min(100, Math.max(0, metrics.completionRate))}%`,
                                        }}
                                    />
                                </div>
                                {(metrics.urgent > 0 ||
                                    metrics.pendingVerify > 0) && (
                                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                        {metrics.urgent > 0 && (
                                            <span className="inline-flex items-center rounded bg-warning-subtle px-1.5 py-0.5 text-[10.5px] font-semibold text-warning-ink tabular-nums">
                                                {metrics.urgent} Urgent
                                            </span>
                                        )}
                                        {metrics.pendingVerify > 0 && (
                                            <span className="inline-flex items-center rounded bg-info-subtle px-1.5 py-0.5 text-[10.5px] font-semibold text-info tabular-nums">
                                                {metrics.pendingVerify}{' '}
                                                Verifikasi
                                            </span>
                                        )}
                                    </div>
                                )}
                            </div>

                            {/* 4-Column Hairline Mini-Metrics Strip */}
                            <dl className="grid grid-cols-4 divide-x divide-border/70 overflow-hidden rounded-lg border border-border/70 bg-surface-raised/50">
                                <div className="px-2.5 py-2">
                                    <dt className="truncate text-[10px] font-medium tracking-wider text-ink-subtle uppercase">
                                        WO Aktif
                                    </dt>
                                    <dd className="mt-0.5 font-mono text-sm font-bold text-ink tabular-nums">
                                        {metrics.open}
                                    </dd>
                                </div>
                                <div className="px-2.5 py-2">
                                    <dt className="truncate text-[10px] font-medium tracking-wider text-ink-subtle uppercase">
                                        Selesai
                                    </dt>
                                    <dd className="mt-0.5 font-mono text-sm font-bold text-ink tabular-nums">
                                        {metrics.closed}
                                    </dd>
                                </div>
                                <div className="px-2.5 py-2">
                                    <dt className="truncate text-[10px] font-medium tracking-wider text-ink-subtle uppercase">
                                        Karyawan
                                    </dt>
                                    <dd className="mt-0.5 font-mono text-sm font-bold text-ink tabular-nums">
                                        {tenant.stats.employees}
                                    </dd>
                                </div>
                                <div className="px-2.5 py-2">
                                    <dt className="truncate text-[10px] font-medium tracking-wider text-ink-subtle uppercase">
                                        Dept
                                    </dt>
                                    <dd className="mt-0.5 font-mono text-sm font-bold text-ink tabular-nums">
                                        {tenant.stats.departments}
                                    </dd>
                                </div>
                            </dl>
                        </div>

                        {/* Card Footer */}
                        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3">
                            <span className="text-[11px] text-ink-subtle tabular-nums">
                                {tenant.stats.divisions} divisi ·{' '}
                                {tenant.stats.positions} jabatan
                            </span>

                            <div className="flex items-center gap-1.5">
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    disabled={!canEnter}
                                    onClick={() =>
                                        handleEnterTenant(
                                            tenant.code,
                                            'work-orders.index',
                                        )
                                    }
                                    className="h-8 px-2.5 text-xs"
                                >
                                    <ClipboardList
                                        className="size-3.5"
                                        aria-hidden="true"
                                    />
                                    Work Orders
                                </Button>
                                <Button
                                    type="button"
                                    size="sm"
                                    disabled={!canEnter}
                                    aria-label={`Masuk ke ${tenant.name}`}
                                    onClick={() =>
                                        handleEnterTenant(
                                            tenant.code,
                                            'dashboard',
                                        )
                                    }
                                    className="h-8 px-3 text-xs"
                                >
                                    Masuk Dashboard
                                    <ArrowRight
                                        className="size-3.5"
                                        aria-hidden="true"
                                    />
                                </Button>
                            </div>
                        </div>
                    </article>
                );
            })}
        </div>
    );
}
