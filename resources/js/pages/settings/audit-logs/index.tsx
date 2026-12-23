import { Head, router } from '@inertiajs/react';
import {
    ChevronLeft,
    ChevronRight,
    Eye,
    FileClock,
    FilterX,
    Search,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { DatePicker } from '@/components/ui/date-picker';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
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
import { cn } from '@/lib/utils';

type AuditEventRow = {
    id: string;
    action: string;
    actor_name: string | null;
    actor_email: string | null;
    tenant_code: string | null;
    tenant_name: string | null;
    subject_type: string;
    subject_id: string;
    ip_address: string | null;
    user_agent: string | null;
    before: Record<string, unknown> | null;
    after: Record<string, unknown> | null;
    context: Record<string, unknown> | null;
    created_at: string | null;
};

type TenantOption = {
    id: string;
    code: string;
    name: string;
};

type Props = {
    events: {
        data: AuditEventRow[];
        current_page: number;
        last_page: number;
        total: number;
    };
    actions: string[];
    tenants: TenantOption[];
    isSuperAdmin: boolean;
    filters: {
        search?: string;
        action?: string | null;
        tenant_id?: string | null;
        from?: string | null;
        to?: string | null;
    };
};

function formatDateTime(iso: string | null): string {
    if (!iso) return '—';
    return new Date(iso).toLocaleString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
    });
}

function JsonPanel({
    title,
    data,
    tone = 'neutral',
}: {
    title: string;
    data: Record<string, unknown> | null;
    tone?: 'neutral' | 'before' | 'after';
}) {
    if (!data || Object.keys(data).length === 0) {
        return null;
    }

    const toneClass =
        tone === 'before'
            ? 'border-amber-200 bg-amber-50/50 dark:border-amber-500/30 dark:bg-amber-950/25'
            : tone === 'after'
              ? 'border-emerald-200 bg-emerald-50/50 dark:border-emerald-500/30 dark:bg-emerald-950/25'
              : 'border-border bg-surface-raised';

    return (
        <div className={cn('rounded-lg border p-3', toneClass)}>
            <p className="mb-1.5 text-[11px] font-semibold tracking-wider text-ink-subtle uppercase">
                {title}
            </p>
            <pre className="max-h-60 overflow-auto font-mono text-[11px] whitespace-pre-wrap text-ink">
                {JSON.stringify(data, null, 2)}
            </pre>
        </div>
    );
}

export default function AuditLogs({
    events,
    actions,
    tenants,
    isSuperAdmin,
    filters,
}: Props) {
    const [search, setSearch] = useState(filters.search ?? '');
    const [selectedEvent, setSelectedEvent] = useState<AuditEventRow | null>(
        null,
    );
    const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const navigate = (next: Partial<Props['filters']> & { page?: number }) => {
        const params: Record<string, string> = {};
        const merged = { ...filters, ...next };

        if (merged.search?.trim()) params.search = merged.search.trim();
        if (merged.action) params.action = merged.action;
        if (isSuperAdmin && merged.tenant_id) {
            params.tenant_id = merged.tenant_id;
        }
        if (merged.from) params.from = merged.from;
        if (merged.to) params.to = merged.to;
        if (next.page && next.page > 1) params.page = String(next.page);

        router.get('/settings/audit-logs', params, {
            preserveState: true,
            preserveScroll: true,
        });
    };

    useEffect(() => {
        return () => {
            if (debounceRef.current) clearTimeout(debounceRef.current);
        };
    }, []);

    const handleSearchChange = (value: string) => {
        setSearch(value);
        if (debounceRef.current) clearTimeout(debounceRef.current);
        debounceRef.current = setTimeout(() => {
            navigate({ search: value, page: 1 });
        }, 350);
    };

    const hasFilters = Boolean(
        filters.search ||
            filters.action ||
            filters.from ||
            filters.to ||
            (isSuperAdmin && filters.tenant_id && filters.tenant_id !== 'all'),
    );

    const changedKeys = (() => {
        if (!selectedEvent?.before || !selectedEvent?.after) return [];
        const keys = new Set([
            ...Object.keys(selectedEvent.before),
            ...Object.keys(selectedEvent.after),
        ]);
        return Array.from(keys).filter(
            (k) =>
                JSON.stringify(selectedEvent.before?.[k]) !==
                JSON.stringify(selectedEvent.after?.[k]),
        );
    })();

    return (
        <>
            <Head title="Log Audit" />

            <div className="space-y-4">
                <div className="overflow-hidden rounded-xl border border-border bg-card shadow-card">
                    {/* Header */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
                        <div className="flex items-center gap-2.5">
                            <div className="flex size-8 items-center justify-center rounded-lg border border-primary/20 bg-primary/8 text-primary">
                                <FileClock
                                    aria-hidden="true"
                                    className="size-4"
                                />
                            </div>
                            <div>
                                <h2 className="text-sm font-semibold text-ink">
                                    Log Audit Sistem
                                </h2>
                                <p className="text-xs text-ink-muted">
                                    Jejak aktivitas sensitif (append-only)
                                    {events.total > 0
                                        ? ` · ${events.total} catatan`
                                        : ''}
                                </p>
                            </div>
                        </div>
                    </div>

                    {/* Filter Toolbar */}
                    <div className="flex flex-wrap items-center gap-2 border-b border-border bg-surface-raised/40 px-4 py-2.5">
                        <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
                            <Search
                                aria-hidden="true"
                                className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-ink-subtle"
                            />
                            <Input
                                value={search}
                                onChange={(e) =>
                                    handleSearchChange(e.target.value)
                                }
                                placeholder="Cari email, aksi, objek, IP…"
                                className="h-8 bg-card pl-8 text-xs"
                            />
                        </div>

                        {actions.length > 0 && (
                            <Select
                                value={filters.action ?? '__all__'}
                                onValueChange={(value) =>
                                    navigate({
                                        action:
                                            value === '__all__' ? null : value,
                                        page: 1,
                                    })
                                }
                            >
                                <SelectTrigger className="h-8 w-[180px] bg-card text-xs">
                                    <SelectValue placeholder="Semua aksi" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="__all__">
                                        Semua aksi
                                    </SelectItem>
                                    {actions.map((act) => (
                                        <SelectItem key={act} value={act}>
                                            {act}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        )}

                        {isSuperAdmin && tenants.length > 0 && (
                            <Select
                                value={filters.tenant_id ?? 'all'}
                                onValueChange={(value) =>
                                    navigate({ tenant_id: value, page: 1 })
                                }
                            >
                                <SelectTrigger className="h-8 w-[165px] bg-card text-xs">
                                    <SelectValue placeholder="Semua cabang" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">
                                        Semua cabang
                                    </SelectItem>
                                    {tenants.map((t) => (
                                        <SelectItem key={t.id} value={t.id}>
                                            {t.name} ({t.code})
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        )}

                        <div className="w-[132px]">
                            <DatePicker
                                aria-label="Dari tanggal"
                                placeholder="Dari"
                                value={filters.from ?? ''}
                                onChange={(v) =>
                                    navigate({ from: v || null, page: 1 })
                                }
                                clearable
                                className="h-8 bg-card text-xs"
                            />
                        </div>
                        <div className="w-[132px]">
                            <DatePicker
                                aria-label="Sampai tanggal"
                                placeholder="Sampai"
                                value={filters.to ?? ''}
                                onChange={(v) =>
                                    navigate({ to: v || null, page: 1 })
                                }
                                clearable
                                align="end"
                                className="h-8 bg-card text-xs"
                            />
                        </div>

                        {hasFilters && (
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="h-8 px-2 text-xs text-ink-muted"
                                onClick={() => {
                                    setSearch('');
                                    router.get(
                                        '/settings/audit-logs',
                                        isSuperAdmin
                                            ? { tenant_id: 'all' }
                                            : {},
                                        { preserveState: true },
                                    );
                                }}
                            >
                                <FilterX className="size-3.5" />
                                Reset
                            </Button>
                        )}
                    </div>

                    {/* Table */}
                    {events.data.length === 0 ? (
                        <div className="px-6 py-12 text-center">
                            <FileClock className="mx-auto size-8 text-ink-subtle/60" />
                            <p className="mt-2 text-sm font-medium text-ink">
                                Belum ada catatan log audit yang cocok.
                            </p>
                        </div>
                    ) : (
                        <div className="overflow-x-auto">
                            <Table>
                                <TableHeader>
                                    <TableRow className="bg-surface-raised/60 hover:bg-surface-raised/60">
                                        <TableHead className="w-[160px]">
                                            Waktu
                                        </TableHead>
                                        <TableHead className="min-w-[180px]">
                                            Aktor
                                        </TableHead>
                                        <TableHead className="min-w-[160px]">
                                            Aksi
                                        </TableHead>
                                        <TableHead className="min-w-[160px]">
                                            Objek
                                        </TableHead>
                                        <TableHead className="w-[110px]">
                                            Cabang
                                        </TableHead>
                                        <TableHead className="w-[120px]">
                                            IP
                                        </TableHead>
                                        <TableHead className="w-[80px] text-right">
                                            Detail
                                        </TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {events.data.map((row) => (
                                        <TableRow
                                            key={row.id}
                                            onClick={() =>
                                                setSelectedEvent(row)
                                            }
                                            className="cursor-pointer text-xs hover:bg-surface-raised/50"
                                        >
                                            <TableCell className="whitespace-nowrap font-mono text-[11px] text-ink-muted tabular-nums">
                                                {formatDateTime(row.created_at)}
                                            </TableCell>
                                            <TableCell>
                                                <p className="font-medium text-ink">
                                                    {row.actor_name ?? 'Sistem'}
                                                </p>
                                                <p className="truncate text-[11px] text-ink-subtle">
                                                    {row.actor_email ?? '—'}
                                                </p>
                                            </TableCell>
                                            <TableCell>
                                                <span className="inline-flex rounded-sm border border-border bg-surface-raised px-1.5 py-0.5 font-mono text-[11px] font-semibold text-ink">
                                                    {row.action}
                                                </span>
                                            </TableCell>
                                            <TableCell>
                                                <p className="font-medium text-ink">
                                                    {row.subject_type}
                                                </p>
                                                <p className="max-w-[180px] truncate font-mono text-[10.5px] text-ink-subtle">
                                                    {row.subject_id}
                                                </p>
                                            </TableCell>
                                            <TableCell className="whitespace-nowrap font-mono text-[11px] text-ink-muted uppercase">
                                                {row.tenant_code ?? '—'}
                                            </TableCell>
                                            <TableCell className="whitespace-nowrap font-mono text-[11px] text-ink-subtle tabular-nums">
                                                {row.ip_address ?? '—'}
                                            </TableCell>
                                            <TableCell className="text-right">
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="sm"
                                                    className="h-7 w-7 p-0"
                                                    aria-label={`Lihat detail log ${row.action}`}
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        setSelectedEvent(row);
                                                    }}
                                                >
                                                    <Eye className="size-3.5" />
                                                </Button>
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </div>
                    )}

                    {/* Pagination */}
                    {events.last_page > 1 && (
                        <div className="flex items-center justify-between border-t border-border bg-surface-raised/40 px-4 py-2.5">
                            <p className="text-[11.5px] text-ink-subtle tabular-nums">
                                Halaman{' '}
                                <strong className="text-ink">
                                    {events.current_page}
                                </strong>{' '}
                                dari{' '}
                                <strong className="text-ink">
                                    {events.last_page}
                                </strong>
                            </p>
                            <div className="flex items-center gap-1">
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="h-7 w-7 p-0"
                                    disabled={events.current_page === 1}
                                    onClick={() =>
                                        navigate({
                                            page: events.current_page - 1,
                                        })
                                    }
                                    aria-label="Halaman sebelumnya"
                                >
                                    <ChevronLeft className="size-3.5" />
                                </Button>
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="h-7 w-7 p-0"
                                    disabled={
                                        events.current_page === events.last_page
                                    }
                                    onClick={() =>
                                        navigate({
                                            page: events.current_page + 1,
                                        })
                                    }
                                    aria-label="Halaman selanjutnya"
                                >
                                    <ChevronRight className="size-3.5" />
                                </Button>
                            </div>
                        </div>
                    )}
                </div>
            </div>

            <Dialog
                open={selectedEvent !== null}
                onOpenChange={(open) => {
                    if (!open) setSelectedEvent(null);
                }}
            >
                <DialogContent className="max-w-2xl">
                    <DialogHeader>
                        <DialogTitle className="font-mono text-base">
                            {selectedEvent?.action}
                        </DialogTitle>
                        <DialogDescription>
                            {selectedEvent
                                ? `${formatDateTime(selectedEvent.created_at)} · ${selectedEvent.actor_email ?? 'Sistem'}`
                                : ''}
                        </DialogDescription>
                    </DialogHeader>

                    {selectedEvent && (
                        <div className="space-y-3 text-xs">
                            <dl className="grid grid-cols-2 gap-2.5 rounded-lg border border-border bg-surface-raised p-3 sm:grid-cols-3">
                                <div>
                                    <dt className="text-[10.5px] font-semibold text-ink-subtle uppercase">
                                        Aktor
                                    </dt>
                                    <dd className="mt-0.5 font-medium text-ink">
                                        {selectedEvent.actor_name ?? 'Sistem'}
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-[10.5px] font-semibold text-ink-subtle uppercase">
                                        Objek
                                    </dt>
                                    <dd className="mt-0.5 font-mono text-ink">
                                        {selectedEvent.subject_type}
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-[10.5px] font-semibold text-ink-subtle uppercase">
                                        Cabang
                                    </dt>
                                    <dd className="mt-0.5 font-mono text-ink uppercase">
                                        {selectedEvent.tenant_code ?? '—'}
                                    </dd>
                                </div>
                                <div className="col-span-2">
                                    <dt className="text-[10.5px] font-semibold text-ink-subtle uppercase">
                                        ID Objek
                                    </dt>
                                    <dd className="mt-0.5 font-mono text-[11px] break-all text-ink">
                                        {selectedEvent.subject_id}
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-[10.5px] font-semibold text-ink-subtle uppercase">
                                        Alamat IP
                                    </dt>
                                    <dd className="mt-0.5 font-mono text-ink">
                                        {selectedEvent.ip_address ?? '—'}
                                    </dd>
                                </div>
                            </dl>

                            {changedKeys.length > 0 && (
                                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                                    <span className="font-semibold text-ink-muted">
                                        Atribut berubah:
                                    </span>
                                    {changedKeys.map((key) => (
                                        <span
                                            key={key}
                                            className="rounded border border-brand/25 bg-brand-soft px-1.5 py-0.5 font-mono text-brand-deep dark:text-brand-strong"
                                        >
                                            {key}
                                        </span>
                                    ))}
                                </div>
                            )}

                            <div className="grid gap-3 md:grid-cols-2">
                                <JsonPanel
                                    title="Sebelum (Before)"
                                    data={selectedEvent.before}
                                    tone="before"
                                />
                                <JsonPanel
                                    title="Sesudah (After)"
                                    data={selectedEvent.after}
                                    tone="after"
                                />
                            </div>

                            <JsonPanel
                                title="Konteks Tambahan"
                                data={selectedEvent.context}
                            />

                            {!selectedEvent.before &&
                                !selectedEvent.after &&
                                !selectedEvent.context && (
                                    <p className="text-center text-xs text-ink-subtle">
                                        Tidak ada snapshot before/after pada
                                        catatan ini.
                                    </p>
                                )}
                        </div>
                    )}
                </DialogContent>
            </Dialog>
        </>
    );
}

AuditLogs.layout = {
    breadcrumbs: [
        { title: 'Pengaturan', href: '/settings' },
        { title: 'Log Audit', href: '/settings/audit-logs' },
    ],
};
