import { Head, Link, router, usePage } from '@inertiajs/react';
import {
    ArrowLeft,
    ArrowRight,
    ArrowUpRight,
    Building2,
    LoaderCircle,
    RefreshCw,
    Search,
    SearchX,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { index, show, sync } from '@/routes/tenants';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
    DensityToggle,
    RegisterCard,
    RegisterFooter,
    RegisterToolbar,
    type RegisterDensity,
} from '@/components/enterprise/register-card';
import { EmptyState } from '@/components/enterprise/empty-state';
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
import type { InertiaConfig } from '@inertiajs/core';

type Branch = {
    id: string;
    optigate_company_id: number | null;
    code: string;
    name: string;
    is_active: boolean;
    deactivated_at: string | null;
};

type Paginator = {
    data: Branch[];
    current_page: number;
    last_page: number;
    total: number;
    from: number | null;
    to: number | null;
    prev_page_url: string | null;
    next_page_url: string | null;
};

type Filters = {
    search: string;
    status: string;
};

type PageProps = {
    tenants: Paginator;
    filters: Filters;
    errors?: Record<string, string>;
};

type FlashProps = InertiaConfig['sharedPageProps'] & {
    flash?: { success?: string | null; error?: string | null };
};

const STATUS_OPTIONS = [
    { value: 'all', label: 'Semua' },
    { value: 'active', label: 'Aktif' },
    { value: 'inactive', label: 'Nonaktif' },
] as const;

function RegisterStatusTag({ active }: { active: boolean }) {
    return (
        <span
            className={cn(
                'inline-flex items-center rounded px-2 py-0.5 text-[10.5px] font-semibold tracking-wider uppercase',
                active
                    ? 'bg-success-subtle text-success'
                    : 'bg-surface-sunken text-ink-subtle',
            )}
        >
            {active ? 'Aktif' : 'Nonaktif'}
        </span>
    );
}

function SyncButton() {
    const [syncing, setSyncing] = useState(false);
    const { tenants, auth } = usePage<PageProps & InertiaConfig['sharedPageProps']>().props;

    const runSync = useCallback(() => {
        if (syncing) return;
        setSyncing(true);
        router.post(
            sync(),
            {},
            {
                preserveScroll: true,
                onFinish: () => setSyncing(false),
            },
        );
    }, [syncing]);

    if (!(auth?.isSuperAdmin || auth?.can?.['tenant.update'])) {
        return null;
    }

    return (
        <Button
            size="sm"
            onClick={runSync}
            disabled={syncing || tenants.total === 0}
        >
            {syncing ? (
                <LoaderCircle aria-hidden className="animate-spin" />
            ) : (
                <RefreshCw aria-hidden />
            )}
            Sinkronkan Optigate
        </Button>
    );
}

export default function Tenants({ tenants, filters, errors }: PageProps) {
    const { flash } = usePage<FlashProps>().props;

    const [searchTerm, setSearchTerm] = useState(filters.search);
    const [applied, setApplied] = useState<Filters>(filters);
    const [navigating, setNavigating] = useState(false);
    const [density, setDensity] = useState<RegisterDensity>('normal');
    const skipFirstQuery = useRef(true);

    useEffect(() => {
        const timer = setTimeout(() => {
            setApplied((current) =>
                current.search === searchTerm
                    ? current
                    : { ...current, search: searchTerm },
            );
        }, 300);

        return () => clearTimeout(timer);
    }, [searchTerm]);

    useEffect(() => {
        if (skipFirstQuery.current) {
            skipFirstQuery.current = false;
            return;
        }

        router.get(
            index(),
            { search: applied.search, status: applied.status },
            {
                preserveState: true,
                replace: true,
                onStart: () => setNavigating(true),
                onFinish: () => setNavigating(false),
            },
        );
    }, [applied]);

    useEffect(() => {
        setSearchTerm(filters.search);
        setApplied(filters);
    }, [tenants.current_page]);

    const clearFilters = () => {
        setSearchTerm('');
        setApplied({ search: '', status: 'all' });
    };

    const hasActiveFilters = applied.search !== '' || applied.status !== 'all';

    return (
        <>
            <Head title="Unit Bisnis" />

            <div className="space-y-5">
                {flash?.success && (
                    <Alert
                        role="status"
                        className="rounded-lg border-success/25 bg-success-subtle text-success"
                    >
                        <AlertDescription>{flash.success}</AlertDescription>
                    </Alert>
                )}

                {flash?.error && (
                    <Alert
                        role="alert"
                        className="rounded-lg border-danger/25 bg-danger-subtle text-danger"
                    >
                        <AlertDescription>{flash.error}</AlertDescription>
                    </Alert>
                )}

                {errors?.tenant_id && (
                    <Alert
                        role="alert"
                        className="rounded-lg border-danger/25 bg-danger-subtle text-danger"
                    >
                        <AlertDescription>{errors.tenant_id}</AlertDescription>
                    </Alert>
                )}

                {/* Procore Corporate Register (Reusable RegisterCard + DensityToggle) */}
                <RegisterCard loading={navigating} density={density}>
                    <RegisterToolbar>
                        <div className="group relative w-full max-w-xs">
                            <Search
                                aria-hidden
                                className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-ink-subtle transition-colors group-focus-within:text-brand"
                            />
                            <label className="sr-only" htmlFor="tenant-search">
                                Cari nama atau kode unit bisnis
                            </label>
                            <Input
                                id="tenant-search"
                                type="search"
                                placeholder="Cari nama atau kode..."
                                value={searchTerm}
                                onChange={(event) =>
                                    setSearchTerm(event.target.value)
                                }
                                className="h-8 bg-card pl-8 text-[13px]"
                            />
                        </div>

                        <div className="flex flex-wrap items-center gap-2.5">
                            <span className="hidden text-xs font-medium text-ink-subtle tabular-nums sm:inline">
                                {tenants.total} unit terdaftar
                            </span>

                            <div
                                role="group"
                                aria-label="Filter status"
                                className="inline-flex h-8 w-fit items-center rounded-md border border-border bg-card p-0.5"
                            >
                                {STATUS_OPTIONS.map((option) => {
                                    const isActive =
                                        applied.status === option.value;

                                    return (
                                        <button
                                            key={option.value}
                                            type="button"
                                            aria-pressed={isActive}
                                            onClick={() =>
                                                setApplied((current) => ({
                                                    ...current,
                                                    status: option.value,
                                                }))
                                            }
                                            className={cn(
                                                'h-full cursor-pointer rounded px-2.5 text-xs transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/25',
                                                isActive
                                                    ? 'bg-primary font-medium text-primary-foreground'
                                                    : 'text-ink-muted hover:text-ink',
                                            )}
                                        >
                                            {option.label}
                                        </button>
                                    );
                                })}
                            </div>

                            <DensityToggle
                                value={density}
                                onChange={setDensity}
                            />
                        </div>
                    </RegisterToolbar>

                    {tenants.data.length === 0 ? (
                        hasActiveFilters ? (
                            <EmptyState
                                icon={SearchX}
                                title="Hasil tidak ditemukan"
                                description="Coba kata kunci lain atau reset filter untuk melihat semua unit bisnis."
                                action={
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        onClick={clearFilters}
                                    >
                                        Reset Filter
                                    </Button>
                                }
                            />
                        ) : (
                            <EmptyState
                                icon={Building2}
                                title="Belum ada unit bisnis"
                                description="Unit bisnis disinkronkan dari Optigate. Jalankan sinkronisasi untuk menarik data perusahaan pertama kali."
                            />
                        )
                    ) : (
                        <>
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead className="w-12 text-[11px] font-semibold tracking-[0.05em] uppercase">
                                            #
                                        </TableHead>
                                        <TableHead className="w-[110px] text-[11px] font-semibold tracking-[0.05em] uppercase">
                                            Kode
                                        </TableHead>
                                        <TableHead className="text-[11px] font-semibold tracking-[0.05em] uppercase">
                                            Nama Unit Bisnis
                                        </TableHead>
                                        <TableHead className="w-[140px] text-[11px] font-semibold tracking-[0.05em] uppercase">
                                            ID Optigate
                                        </TableHead>
                                        <TableHead className="w-[120px] text-[11px] font-semibold tracking-[0.05em] uppercase">
                                            Status
                                        </TableHead>
                                        <TableHead className="w-[150px] text-[11px] font-semibold tracking-[0.05em] uppercase">
                                            Diarsipkan
                                        </TableHead>
                                        <TableHead className="w-[110px] text-right text-[11px] font-semibold tracking-[0.05em] uppercase">
                                            Aksi
                                        </TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {tenants.data.map((branch, idx) => (
                                        <TableRow
                                            key={branch.id}
                                            className={cn(
                                                !branch.is_active && 'opacity-70',
                                            )}
                                        >
                                            <TableCell className="font-mono text-xs text-ink-subtle">
                                                {(tenants.from ?? 1) + idx}
                                            </TableCell>
                                            <TableCell className="font-mono text-xs font-semibold text-ink uppercase">
                                                {branch.code}
                                            </TableCell>
                                            <TableCell>
                                                <Link
                                                    href={show(branch.code)}
                                                    className="font-medium text-ink underline-offset-4 hover:text-brand hover:underline"
                                                >
                                                    {branch.name}
                                                </Link>
                                            </TableCell>
                                            <TableCell className="font-mono text-xs text-ink-muted">
                                                {branch.optigate_company_id
                                                    ? `#${branch.optigate_company_id}`
                                                    : '—'}
                                            </TableCell>
                                            <TableCell>
                                                <RegisterStatusTag
                                                    active={branch.is_active}
                                                />
                                            </TableCell>
                                            <TableCell className="font-mono text-xs text-ink-subtle">
                                                {branch.deactivated_at ?? '—'}
                                            </TableCell>
                                            <TableCell className="text-right">
                                                <Button
                                                    asChild
                                                    variant="outline"
                                                    size="sm"
                                                    className="h-7 px-2.5 text-xs"
                                                >
                                                    <Link
                                                        href={show(branch.code)}
                                                    >
                                                        {branch.is_active
                                                            ? 'Kelola'
                                                            : 'Detail'}
                                                        <ArrowUpRight
                                                            aria-hidden
                                                            className="size-3"
                                                        />
                                                    </Link>
                                                </Button>
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>

                            <RegisterFooter>
                                <p className="text-xs text-ink-muted">
                                    {tenants.from != null && tenants.to != null
                                        ? `Menampilkan ${tenants.from}–${tenants.to} dari ${tenants.total} unit bisnis`
                                        : `${tenants.total} unit bisnis`}
                                </p>
                                <div className="flex items-center gap-2">
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        disabled={!tenants.prev_page_url}
                                        onClick={() =>
                                            router.get(
                                                tenants.prev_page_url ?? index(),
                                                undefined,
                                                { preserveScroll: true },
                                            )
                                        }
                                    >
                                        <ArrowLeft aria-hidden />
                                        Sebelumnya
                                    </Button>
                                    <span className="px-1 font-mono text-xs font-medium text-ink-muted tabular-nums">
                                        {tenants.current_page} / {tenants.last_page}
                                    </span>
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        disabled={!tenants.next_page_url}
                                        onClick={() =>
                                            router.get(
                                                tenants.next_page_url ?? index(),
                                                undefined,
                                                { preserveScroll: true },
                                            )
                                        }
                                    >
                                        Selanjutnya
                                        <ArrowRight aria-hidden />
                                    </Button>
                                </div>
                            </RegisterFooter>
                        </>
                    )}
                </RegisterCard>
            </div>
        </>
    );
}

Tenants.layout = {
    breadcrumbs: [{ title: 'Unit Bisnis' }],
    title: 'Unit Bisnis',
    description:
        'Semua cabang perusahaan, tersinkron dari Optigate — pilih unit untuk melihat detail dan penggunaan datanya.',
    actions: SyncButton,
};

SyncButton.displayName = 'SyncButton';
