import { Head, Link, router } from '@inertiajs/react';
import {
    Calendar,
    CheckCircle2,
    ChevronLeft,
    ChevronRight,
    ClipboardList,
    Clock,
    FilterX,
    Hammer,
    Plus,
    Search,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CategoryBadge } from '@/components/category-badge';
import { StatusBadge, type WoStatus } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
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

type WorkOrder = {
    id: string;
    nomor_wo: string;
    title: string;
    description: string;
    category: 'normal' | 'accident' | 'owner';
    status: WoStatus;
    requested_schedule_date: string | null;
    scheduled_date: string | null;
    deadline_date: string | null;
    created_at: string;
    requester: { id: string; name: string } | null;
    target_department: { id: string; nama_department: string | null } | null;
    deadline_state: DeadlineState;
    deadline_label: string;
};

type PaginatedData = {
    data: WorkOrder[];
    current_page: number;
    last_page: number;
    total?: number;
    from?: number | null;
    to?: number | null;
};

type PageProps = {
    workOrders: PaginatedData;
};

/** Escalation chip rendered on overdue/escalated rows. */
function EscalationChip({ state }: { state: DeadlineState }) {
    const chipByState: Record<
        DeadlineState,
        { label: string; className: string } | null
    > = {
        on_track: null,
        due_soon: {
            label: 'H+3',
            className: 'bg-warning-subtle text-warning border-amber-200 dark:border-amber-500/30',
        },
        overdue: {
            label: 'H+5',
            className: 'bg-danger-subtle text-danger border-red-200 dark:border-red-500/30',
        },
        escalated: {
            label: 'H+6 · Eskalasi',
            className: 'bg-danger-subtle text-danger border-red-300 dark:border-red-500/40',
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
        'Work Order yang Anda buat dan yang ditujukan ke department Anda',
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

function StatCard({
    label,
    value,
    icon,
    iconWrap,
}: {
    label: string;
    value: number;
    icon: React.ReactNode;
    iconWrap: string;
}) {
    return (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3.5 shadow-card">
            <div className="min-w-0">
                <p className="text-[11px] font-semibold tracking-wide text-ink-subtle uppercase">
                    {label}
                </p>
                <p className="mt-1 text-2xl leading-none font-bold tracking-tight text-ink tabular-nums">
                    {value}
                </p>
            </div>
            <div
                className={cn(
                    'flex size-9 shrink-0 items-center justify-center rounded-lg',
                    iconWrap,
                )}
            >
                {icon}
            </div>
        </div>
    );
}

function WorkOrderMobileCard({
    workOrder,
    tenant,
}: {
    workOrder: WorkOrder;
    tenant: string;
}) {
    const isEscalated =
        workOrder.deadline_state === 'overdue' ||
        workOrder.deadline_state === 'escalated';

    return (
        <Link
            href={show({ tenant, workOrder: workOrder.id })}
            className="relative block overflow-hidden rounded-xl border border-border bg-card p-4 pl-5 shadow-card transition-[border-color,background-color] duration-150 hover:border-border-strong hover:bg-slate-50/40 focus-visible:ring-2 focus-visible:ring-brand focus-visible:outline-none"
        >
            <DeadlineRail
                state={workOrder.deadline_state}
                label={workOrder.deadline_label}
            />

            <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-semibold text-brand-deep dark:text-brand-strong">
                    {workOrder.nomor_wo}
                </span>
                <EscalationChip state={workOrder.deadline_state} />
            </div>

            <h3 className="mt-1.5 truncate text-sm font-semibold text-ink">
                {workOrder.title}
            </h3>

            <p className="mt-1 line-clamp-2 text-xs text-ink-muted">
                {workOrder.description}
            </p>

            <div className="mt-3 flex flex-wrap items-center gap-1.5">
                <CategoryBadge category={workOrder.category} />
                <StatusBadge status={workOrder.status} compact />
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2.5 text-xs text-ink-muted">
                <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                    <Calendar aria-hidden className="size-3.5 text-ink-subtle" />
                    {workOrder.deadline_date
                        ? new Date(workOrder.deadline_date).toLocaleDateString(
                              'id-ID',
                              {
                                  day: 'numeric',
                                  month: 'short',
                                  year: 'numeric',
                              },
                          )
                        : '—'}
                </span>
                <span
                    className={cn(
                        'font-medium',
                        isEscalated ? 'text-danger' : 'text-ink-subtle',
                    )}
                >
                    {workOrder.deadline_label}
                </span>
            </div>
        </Link>
    );
}

const STATUS_OPTIONS: { value: string; label: string }[] = [
    { value: '__all__', label: 'Semua status' },
    { value: 'draft', label: 'Draf' },
    { value: 'pending_dept_approval', label: 'Menunggu Dept' },
    { value: 'rejected_by_dept', label: 'Ditolak Dept' },
    { value: 'waiting_hod', label: 'Menunggu HOD' },
    { value: 'hod_approved', label: 'Disetujui HOD' },
    { value: 'scheduled', label: 'Terjadwal' },
    { value: 'assigned', label: 'Ditugaskan' },
    { value: 'in_progress', label: 'Dikerjakan' },
    { value: 'pending_verify', label: 'Verifikasi' },
    { value: 'revision', label: 'Revisi' },
    { value: 'closed', label: 'Selesai' },
    { value: 'cancelled', label: 'Dibatalkan' },
];

const CATEGORY_OPTIONS: { value: string; label: string }[] = [
    { value: '__all__', label: 'Semua kategori' },
    { value: 'normal', label: 'Normal' },
    { value: 'accident', label: 'Urgent · Kecelakaan' },
    { value: 'owner', label: 'Urgent · Owner' },
];

export default function WorkOrders({ workOrders }: PageProps) {
    const tenant = useRequiredTenant('work-orders.index');
    const initialSearch =
        typeof window !== 'undefined'
            ? (new URLSearchParams(window.location.search).get('search') ?? '')
            : '';

    const [search, setSearch] = useState(initialSearch);
    const [statusFilter, setStatusFilter] = useState('__all__');
    const [categoryFilter, setCategoryFilter] = useState('__all__');
    const [departmentFilter, setDepartmentFilter] = useState('__all__');
    const isInitialMount = useRef(true);

    const data = workOrders.data;

    // Server-side search sync (matches WorkOrderController::index `search` validation)
    useEffect(() => {
        if (isInitialMount.current) {
            isInitialMount.current = false;
            return;
        }
        const timer = window.setTimeout(() => {
            const params: Record<string, string> = {};
            if (search.trim() !== '') {
                params.search = search.trim();
            }
            router.get(index({ tenant }), params, {
                preserveState: true,
                preserveScroll: true,
                replace: true,
            });
        }, 320);

        return () => window.clearTimeout(timer);
    }, [search, tenant]);

    const departmentOptions = useMemo(() => {
        const names = data
            .map((w) => w.target_department?.nama_department)
            .filter((v): v is string => Boolean(v));
        return Array.from(new Set(names)).sort((a, b) => a.localeCompare(b));
    }, [data]);

    const filteredRows = useMemo(() => {
        return data.filter((w) => {
            if (statusFilter !== '__all__' && w.status !== statusFilter) {
                return false;
            }
            if (categoryFilter !== '__all__' && w.category !== categoryFilter) {
                return false;
            }
            if (
                departmentFilter !== '__all__' &&
                w.target_department?.nama_department !== departmentFilter
            ) {
                return false;
            }
            return true;
        });
    }, [data, statusFilter, categoryFilter, departmentFilter]);

    const stats = useMemo(
        () => ({
            total: workOrders.total ?? data.length,
            completed: data.filter((w) => w.status === 'closed').length,
            inProgress: data.filter((w) => w.status === 'in_progress').length,
            pending: data.filter(
                (w) =>
                    w.status !== 'closed' &&
                    w.status !== 'cancelled' &&
                    w.status !== 'revision' &&
                    w.status !== 'in_progress',
            ).length,
        }),
        [data, workOrders.total],
    );

    const hasActiveFilters =
        search.trim() !== '' ||
        statusFilter !== '__all__' ||
        categoryFilter !== '__all__' ||
        departmentFilter !== '__all__';

    const resetFilters = () => {
        setSearch('');
        setStatusFilter('__all__');
        setCategoryFilter('__all__');
        setDepartmentFilter('__all__');
        if (initialSearch !== '' || search.trim() !== '') {
            router.get(
                index({ tenant }),
                {},
                { preserveState: true, preserveScroll: true, replace: true },
            );
        }
    };

    const goToPage = (page: number) => {
        const params: Record<string, string> = { page: String(page) };
        if (search.trim() !== '') {
            params.search = search.trim();
        }
        router.get(index({ tenant }), params, { preserveScroll: true });
    };

    const pages = Array.from(
        { length: workOrders.last_page },
        (_, i) => i + 1,
    );

    return (
        <>
            <Head title="Work Order" />

            <div className="space-y-5">
                {/* Summary KPI Strip */}
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <StatCard
                        label="Total Work Order"
                        value={stats.total}
                        icon={<ClipboardList className="size-4.5 text-brand" />}
                        iconWrap="bg-brand-soft"
                    />
                    <StatCard
                        label="Selesai (Halaman Ini)"
                        value={stats.completed}
                        icon={<CheckCircle2 className="size-4.5 text-success" />}
                        iconWrap="bg-success-subtle"
                    />
                    <StatCard
                        label="Dikerjakan"
                        value={stats.inProgress}
                        icon={<Hammer className="size-4.5 text-info" />}
                        iconWrap="bg-info-subtle"
                    />
                    <StatCard
                        label="Menunggu / Antrian"
                        value={stats.pending}
                        icon={<Clock className="size-4.5 text-warning" />}
                        iconWrap="bg-warning-subtle"
                    />
                </div>

                {/* Inline Filter Toolbar */}
                <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 shadow-card lg:flex-row lg:items-center lg:justify-between">
                    <div className="relative w-full lg:max-w-sm">
                        <Search
                            aria-hidden
                            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-subtle"
                        />
                        <Input
                            type="search"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Cari nomor WO atau judul pekerjaan..."
                            aria-label="Cari Work Order"
                            className="h-9 pl-9"
                        />
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                        <Select
                            value={statusFilter}
                            onValueChange={setStatusFilter}
                        >
                            <SelectTrigger className="h-9 w-[160px] text-xs">
                                <SelectValue placeholder="Status" />
                            </SelectTrigger>
                            <SelectContent>
                                {STATUS_OPTIONS.map((opt) => (
                                    <SelectItem key={opt.value} value={opt.value}>
                                        {opt.label}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>

                        <Select
                            value={categoryFilter}
                            onValueChange={setCategoryFilter}
                        >
                            <SelectTrigger className="h-9 w-[165px] text-xs">
                                <SelectValue placeholder="Kategori" />
                            </SelectTrigger>
                            <SelectContent>
                                {CATEGORY_OPTIONS.map((opt) => (
                                    <SelectItem key={opt.value} value={opt.value}>
                                        {opt.label}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>

                        {departmentOptions.length > 0 && (
                            <Select
                                value={departmentFilter}
                                onValueChange={setDepartmentFilter}
                            >
                                <SelectTrigger className="h-9 w-[165px] text-xs">
                                    <SelectValue placeholder="Departemen" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="__all__">
                                        Semua departemen
                                    </SelectItem>
                                    {departmentOptions.map((deptName) => (
                                        <SelectItem key={deptName} value={deptName}>
                                            {deptName}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        )}

                        {hasActiveFilters && (
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={resetFilters}
                                className="h-9 text-xs text-ink-muted hover:text-ink"
                            >
                                <FilterX className="size-3.5" />
                                Reset
                            </Button>
                        )}
                    </div>
                </div>

                {/* Empty / Mobile Cards / Desktop Enterprise Data Table */}
                {filteredRows.length === 0 ? (
                    <div className="rounded-xl border border-border bg-card px-6 py-14 text-center shadow-card">
                        <ClipboardList className="mx-auto size-9 text-ink-subtle/60" />
                        <p className="mt-3 text-sm font-semibold text-ink">
                            {hasActiveFilters
                                ? 'Tidak ada Work Order yang cocok dengan filter.'
                                : 'Belum ada Work Order.'}
                        </p>
                        <p className="mt-1 text-xs text-ink-subtle">
                            {hasActiveFilters
                                ? 'Coba ubah kata kunci pencarian atau reset filter aktif.'
                                : 'Ajukan Work Order baru untuk memulai pencatatan pekerjaan.'}
                        </p>
                        <div className="mt-5 flex justify-center gap-2">
                            {hasActiveFilters && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={resetFilters}
                                >
                                    Reset Filter
                                </Button>
                            )}
                            <WorkOrderActions />
                        </div>
                    </div>
                ) : (
                    <>
                        {/* Mobile View (< md) */}
                        <div className="space-y-3 md:hidden">
                            {filteredRows.map((workOrder) => (
                                <WorkOrderMobileCard
                                    key={workOrder.id}
                                    workOrder={workOrder}
                                    tenant={tenant}
                                />
                            ))}
                        </div>

                        {/* Desktop View (>= md): Unified Enterprise Data Table */}
                        <div className="hidden overflow-hidden rounded-xl border border-border bg-card shadow-card md:block">
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead className="pl-5">No. WO</TableHead>
                                        <TableHead>Kategori</TableHead>
                                        <TableHead>Pekerjaan & Deskripsi</TableHead>
                                        <TableHead>Departemen & Pemohon</TableHead>
                                        <TableHead>Status</TableHead>
                                        <TableHead>Tenggat / SLA</TableHead>
                                        <TableHead className="pr-5 text-right">
                                            Aksi
                                        </TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {filteredRows.map((wo) => {
                                        const isEscalated =
                                            wo.deadline_state === 'overdue' ||
                                            wo.deadline_state === 'escalated';

                                        return (
                                            <TableRow key={wo.id}>
                                                <TableCell className="pl-5 whitespace-nowrap">
                                                    <Link
                                                        href={show({
                                                            tenant,
                                                            workOrder: wo.id,
                                                        })}
                                                        className="font-mono text-xs font-semibold text-brand-deep hover:text-brand hover:underline dark:text-brand-strong"
                                                    >
                                                        {wo.nomor_wo}
                                                    </Link>
                                                </TableCell>

                                                <TableCell className="whitespace-nowrap">
                                                    <CategoryBadge category={wo.category} />
                                                </TableCell>

                                                <TableCell className="max-w-[300px]">
                                                    <Link
                                                        href={show({
                                                            tenant,
                                                            workOrder: wo.id,
                                                        })}
                                                        className="block truncate font-semibold text-ink hover:text-brand"
                                                        title={wo.title}
                                                    >
                                                        {wo.title}
                                                    </Link>
                                                    <p className="mt-0.5 truncate text-xs text-ink-subtle">
                                                        {wo.description}
                                                    </p>
                                                </TableCell>

                                                <TableCell className="max-w-[200px]">
                                                    <p className="truncate text-xs font-medium text-ink">
                                                        {wo.target_department
                                                            ?.nama_department ?? '—'}
                                                    </p>
                                                    <p className="mt-0.5 truncate text-[11px] text-ink-subtle">
                                                        Pemohon:{' '}
                                                        {wo.requester?.name ?? '—'}
                                                    </p>
                                                </TableCell>

                                                <TableCell className="whitespace-nowrap">
                                                    <StatusBadge
                                                        status={wo.status}
                                                        compact
                                                    />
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
                                                                {wo.deadline_label}
                                                            </span>
                                                            <EscalationChip
                                                                state={
                                                                    wo.deadline_state
                                                                }
                                                            />
                                                        </div>
                                                        <span className="font-mono text-[11px] text-ink-subtle tabular-nums">
                                                            {wo.deadline_date
                                                                ? new Date(
                                                                      wo.deadline_date,
                                                                  ).toLocaleDateString(
                                                                      'id-ID',
                                                                      {
                                                                          day: 'numeric',
                                                                          month: 'short',
                                                                          year: 'numeric',
                                                                      },
                                                                  )
                                                                : '—'}
                                                        </span>
                                                    </div>
                                                </TableCell>

                                                <TableCell className="pr-5 text-right whitespace-nowrap">
                                                    <Button
                                                        asChild
                                                        variant="outline"
                                                        size="sm"
                                                        className="h-7.5 px-2.5 text-xs"
                                                    >
                                                        <Link
                                                            href={show({
                                                                tenant,
                                                                workOrder: wo.id,
                                                            })}
                                                        >
                                                            Detail
                                                        </Link>
                                                    </Button>
                                                </TableCell>
                                            </TableRow>
                                        );
                                    })}
                                </TableBody>
                            </Table>

                            {workOrders.last_page > 1 && (
                                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-slate-50/50 px-5 py-3 text-xs text-ink-subtle dark:bg-slate-900/30">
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

                        {/* Mobile Pagination */}
                        {workOrders.last_page > 1 && (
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
                                    {workOrders.current_page} /{' '}
                                    {workOrders.last_page}
                                </span>
                                <Button
                                    variant="outline"
                                    size="sm"
                                    disabled={
                                        workOrders.current_page ===
                                        workOrders.last_page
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
                    </>
                )}
            </div>
        </>
    );
}
