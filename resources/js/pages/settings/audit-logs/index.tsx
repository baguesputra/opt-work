import { Head, router } from '@inertiajs/react';
import {
    ChevronLeft,
    ChevronRight,
    Code2,
    Download,
    Eye,
    FileClock,
    FilterX,
    Search,
    ShieldAlert,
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

type Severity = 'critical' | 'warning' | 'info';

type AuditEventRow = {
    id: string;
    action: string;
    action_label: string;
    category: string;
    category_label: string;
    severity: Severity;
    severity_label: string;
    actor_name: string | null;
    actor_email: string | null;
    tenant_code: string | null;
    tenant_name: string | null;
    subject_type: string;
    subject_id: string;
    ip_address: string | null;
    user_agent: string | null;
    user_agent_short: string | null;
    before: Record<string, unknown> | null;
    after: Record<string, unknown> | null;
    context: Record<string, unknown> | null;
    created_at: string | null;
};

type Option = { value: string; label: string };
type TenantOption = { id: string; code: string; name: string };
type Anomaly = {
    type: 'ip' | 'email';
    identifier: string;
    count: number;
    last_seen_at: string | null;
};

type Props = {
    events: {
        data: AuditEventRow[];
        current_page: number;
        last_page: number;
        total: number;
    };
    actions: string[];
    categories: Option[];
    severities: Option[];
    stats: {
        total: number;
        securityAlerts24h: number;
        accessChanges: number;
        exportsAndDeletes: number;
    };
    anomalies: Anomaly[];
    tenants: TenantOption[];
    isSuperAdmin: boolean;
    filters: {
        search?: string;
        action?: string | null;
        category?: string | null;
        severity?: string | null;
        tenant_id?: string | null;
        from?: string | null;
        to?: string | null;
    };
};

const SEVERITY_BADGE: Record<Severity, string> = {
    critical:
        'border-danger/35 bg-danger-subtle text-danger',
    warning:
        'border-amber-300/80 bg-warning-subtle text-warning-ink dark:border-amber-500/40',
    info: 'border-border bg-surface-raised text-ink-muted',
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

function formatDiffValue(val: unknown): string {
    if (val === null || val === undefined) return '—';
    if (typeof val === 'boolean') return val ? 'Ya' : 'Tidak';
    if (Array.isArray(val)) return `${val.length} item`;
    if (typeof val === 'object') return JSON.stringify(val);
    return String(val);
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
            <pre className="max-h-56 overflow-auto font-mono text-[11px] whitespace-pre-wrap text-ink">
                {JSON.stringify(data, null, 2)}
            </pre>
        </div>
    );
}

export default function AuditLogs({
    events,
    actions,
    categories,
    severities,
    stats,
    anomalies,
    tenants,
    isSuperAdmin,
    filters,
}: Props) {
    const [search, setSearch] = useState(filters.search ?? '');
    const [selectedEvent, setSelectedEvent] = useState<AuditEventRow | null>(
        null,
    );
    const [showRawJson, setShowRawJson] = useState(false);
    const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const buildParams = (
        overrides: Partial<Props['filters']> & { page?: number } = {},
    ): Record<string, string> => {
        const merged = { ...filters, ...overrides };
        const params: Record<string, string> = {};

        if (merged.search?.trim()) params.search = merged.search.trim();
        if (merged.action) params.action = merged.action;
        if (merged.category) params.category = merged.category;
        if (merged.severity) params.severity = merged.severity;
        if (isSuperAdmin && merged.tenant_id) {
            params.tenant_id = merged.tenant_id;
        }
        if (merged.from) params.from = merged.from;
        if (merged.to) params.to = merged.to;
        if (overrides.page && overrides.page > 1) {
            params.page = String(overrides.page);
        }

        return params;
    };

    const navigate = (next: Partial<Props['filters']> & { page?: number }) => {
        router.get('/settings/audit-logs', buildParams(next), {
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
            filters.category ||
            filters.severity ||
            filters.from ||
            filters.to ||
            (isSuperAdmin && filters.tenant_id && filters.tenant_id !== 'all'),
    );

    const exportQs = new URLSearchParams(buildParams()).toString();
    const exportUrl = `/settings/audit-logs/export${exportQs ? `?${exportQs}` : ''}`;

    const diffRows = (() => {
        if (!selectedEvent) return [];
        const before = selectedEvent.before ?? {};
        const after = selectedEvent.after ?? {};
        const keys = Array.from(
            new Set([...Object.keys(before), ...Object.keys(after)]),
        );
        return keys
            .map((key) => {
                const b = before[key];
                const a = after[key];
                const changed = JSON.stringify(b) !== JSON.stringify(a);
                const isArrayDiff = Array.isArray(b) || Array.isArray(a);
                const beforeArr = Array.isArray(b) ? b.map(String) : [];
                const afterArr = Array.isArray(a) ? a.map(String) : [];
                const added = isArrayDiff
                    ? afterArr.filter((v) => !beforeArr.includes(v))
                    : [];
                const removed = isArrayDiff
                    ? beforeArr.filter((v) => !afterArr.includes(v))
                    : [];
                return { key, before: b, after: a, changed, isArrayDiff, added, removed };
            })
            .filter((row) => row.changed || (!selectedEvent.before && selectedEvent.after));
    })();

    const openDetail = (row: AuditEventRow) => {
        setShowRawJson(false);
        setSelectedEvent(row);
    };

    return (
        <>
            <Head title="Log Audit Keamanan" />

            <div className="space-y-4">
                {/* Pilar 4 — Anomaly Alert Banner */}
                {anomalies.length > 0 && (
                    <div
                        role="alert"
                        className="rounded-xl border border-danger/35 bg-danger-subtle p-3.5 text-xs text-danger shadow-2xs"
                    >
                        <div className="flex items-start gap-2.5">
                            <ShieldAlert
                                className="mt-0.5 size-4 shrink-0"
                                aria-hidden="true"
                            />
                            <div className="min-w-0 flex-1 space-y-1.5">
                                <p className="font-semibold">
                                    Deteksi Anomali Keamanan (15 Menit Terakhir)
                                </p>
                                <div className="flex flex-wrap gap-2">
                                    {anomalies.map((item) => (
                                        <div
                                            key={`${item.type}-${item.identifier}`}
                                            className="inline-flex items-center gap-2 rounded-lg border border-danger/30 bg-card/85 px-2.5 py-1 text-[11.5px] text-ink"
                                        >
                                            <span>
                                                {item.type === 'ip'
                                                    ? 'IP'
                                                    : 'Akun'}{' '}
                                                <strong className="font-mono">
                                                    {item.identifier}
                                                </strong>{' '}
                                                —{' '}
                                                <strong className="text-danger tabular-nums">
                                                    {item.count}x
                                                </strong>{' '}
                                                ditolak/gagal
                                            </span>
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant="outline"
                                                className="h-6 px-2 text-[10.5px]"
                                                onClick={() => {
                                                    setSearch(item.identifier);
                                                    navigate({
                                                        search: item.identifier,
                                                        severity: 'critical',
                                                        page: 1,
                                                    });
                                                }}
                                            >
                                                Selidiki
                                            </Button>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {/* Main Unified Enterprise Card */}
                <div className="overflow-hidden rounded-xl border border-border bg-card shadow-card">
                    {/* Header + Clickable Security KPI Strip */}
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
                        <div className="flex items-center gap-2.5">
                            <div className="flex size-8 items-center justify-center rounded-lg border border-primary/20 bg-primary/8 text-primary">
                                <FileClock
                                    aria-hidden="true"
                                    className="size-4"
                                />
                            </div>
                            <div>
                                <h2 className="text-sm font-semibold text-ink">
                                    Log Audit &amp; Keamanan
                                </h2>
                                <p className="text-xs text-ink-muted">
                                    Append-only · sensor rahasia otomatis ·{' '}
                                    {events.total} catatan sesuai filter
                                </p>
                            </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                            <button
                                type="button"
                                onClick={() =>
                                    navigate({
                                        category: null,
                                        severity: null,
                                        action: null,
                                        page: 1,
                                    })
                                }
                                className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-border bg-surface-raised px-2.5 py-1 text-ink-muted hover:border-border-strong hover:text-ink"
                            >
                                <span>Total</span>
                                <strong className="font-mono text-ink tabular-nums">
                                    {stats.total}
                                </strong>
                            </button>
                            <button
                                type="button"
                                onClick={() =>
                                    navigate({
                                        severity: 'critical',
                                        category: null,
                                        page: 1,
                                    })
                                }
                                className={cn(
                                    'inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1 font-medium',
                                    stats.securityAlerts24h > 0
                                        ? 'border-danger/35 bg-danger-subtle text-danger'
                                        : 'border-border bg-surface-raised text-ink-muted hover:text-ink',
                                )}
                            >
                                <span>Gagal / 403 (24j)</span>
                                <strong className="font-mono tabular-nums">
                                    {stats.securityAlerts24h}
                                </strong>
                            </button>
                            <button
                                type="button"
                                onClick={() =>
                                    navigate({
                                        category: 'rbac',
                                        severity: null,
                                        page: 1,
                                    })
                                }
                                className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-border bg-surface-raised px-2.5 py-1 text-ink-muted hover:border-border-strong hover:text-ink"
                            >
                                <span>Hak Akses</span>
                                <strong className="font-mono text-ink tabular-nums">
                                    {stats.accessChanges}
                                </strong>
                            </button>
                            <button
                                type="button"
                                onClick={() =>
                                    navigate({
                                        category: 'data',
                                        severity: null,
                                        page: 1,
                                    })
                                }
                                className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-amber-200 bg-warning-subtle/70 px-2.5 py-1 text-warning-ink hover:border-amber-400"
                            >
                                <span>Ekspor &amp; Hapus</span>
                                <strong className="font-mono tabular-nums">
                                    {stats.exportsAndDeletes}
                                </strong>
                            </button>
                        </div>
                    </div>

                    {/* Filter Toolbar */}
                    <div className="flex flex-wrap items-center gap-2 border-b border-border bg-surface-raised/40 px-4 py-2.5">
                        <div className="relative min-w-[200px] flex-1 sm:max-w-[240px]">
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

                        <Select
                            value={filters.category ?? '__all__'}
                            onValueChange={(value) =>
                                navigate({
                                    category:
                                        value === '__all__' ? null : value,
                                    page: 1,
                                })
                            }
                        >
                            <SelectTrigger className="h-8 w-[160px] bg-card text-xs">
                                <SelectValue placeholder="Kategori" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="__all__">
                                    Semua kategori
                                </SelectItem>
                                {categories.map((cat) => (
                                    <SelectItem
                                        key={cat.value}
                                        value={cat.value}
                                    >
                                        {cat.label}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>

                        <Select
                            value={filters.severity ?? '__all__'}
                            onValueChange={(value) =>
                                navigate({
                                    severity:
                                        value === '__all__' ? null : value,
                                    page: 1,
                                })
                            }
                        >
                            <SelectTrigger className="h-8 w-[130px] bg-card text-xs">
                                <SelectValue placeholder="Level" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="__all__">
                                    Semua level
                                </SelectItem>
                                {severities.map((sev) => (
                                    <SelectItem
                                        key={sev.value}
                                        value={sev.value}
                                    >
                                        {sev.label}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>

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
                                <SelectTrigger className="h-8 w-[170px] bg-card text-xs">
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
                                <SelectTrigger className="h-8 w-[150px] bg-card text-xs">
                                    <SelectValue placeholder="Cabang" />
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

                        <div className="w-[125px]">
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
                        <div className="w-[125px]">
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

                        <Button
                            asChild
                            variant="outline"
                            size="sm"
                            className="ml-auto h-8 bg-card px-2.5 text-xs"
                        >
                            <a href={exportUrl} download>
                                <Download
                                    className="size-3.5"
                                    aria-hidden="true"
                                />
                                Export CSV
                            </a>
                        </Button>
                    </div>

                    {/* Dense Table */}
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
                                        <TableHead className="w-[148px]">
                                            Waktu
                                        </TableHead>
                                        <TableHead className="w-[95px]">
                                            Level
                                        </TableHead>
                                        <TableHead className="min-w-[180px]">
                                            Aktor &amp; IP
                                        </TableHead>
                                        <TableHead className="min-w-[220px]">
                                            Aksi
                                        </TableHead>
                                        <TableHead className="min-w-[140px]">
                                            Objek
                                        </TableHead>
                                        <TableHead className="w-[90px]">
                                            Cabang
                                        </TableHead>
                                        <TableHead className="w-[64px] text-right">
                                            Detail
                                        </TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {events.data.map((row) => (
                                        <TableRow
                                            key={row.id}
                                            onClick={() => openDetail(row)}
                                            className={cn(
                                                'cursor-pointer text-xs hover:bg-surface-raised/50',
                                                row.severity === 'critical' &&
                                                    'bg-danger-subtle/20',
                                            )}
                                        >
                                            <TableCell className="whitespace-nowrap font-mono text-[11px] text-ink-muted tabular-nums">
                                                {formatDateTime(row.created_at)}
                                            </TableCell>
                                            <TableCell className="whitespace-nowrap">
                                                <span
                                                    className={cn(
                                                        'inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold',
                                                        SEVERITY_BADGE[
                                                            row.severity
                                                        ],
                                                    )}
                                                >
                                                    {row.severity_label}
                                                </span>
                                            </TableCell>
                                            <TableCell>
                                                <p className="font-medium text-ink">
                                                    {row.actor_name ?? 'Sistem'}
                                                </p>
                                                <p className="truncate text-[11px] text-ink-subtle">
                                                    {row.actor_email ?? '—'}
                                                    {row.ip_address
                                                        ? ` · ${row.ip_address}`
                                                        : ''}
                                                </p>
                                            </TableCell>
                                            <TableCell>
                                                <p className="font-medium text-ink">
                                                    {row.action_label}
                                                </p>
                                                <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10.5px] text-ink-subtle">
                                                    <span className="font-mono">
                                                        {row.action}
                                                    </span>
                                                    <span>·</span>
                                                    <span>
                                                        {row.category_label}
                                                    </span>
                                                </p>
                                            </TableCell>
                                            <TableCell>
                                                <p className="font-medium text-ink">
                                                    {row.subject_type}
                                                </p>
                                                <p className="max-w-[160px] truncate font-mono text-[10.5px] text-ink-subtle">
                                                    {row.subject_id}
                                                </p>
                                            </TableCell>
                                            <TableCell className="whitespace-nowrap font-mono text-[11px] text-ink-muted uppercase">
                                                {row.tenant_code ?? '—'}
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
                                                        openDetail(row);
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

            {/* Investigation Dialog */}
            <Dialog
                open={selectedEvent !== null}
                onOpenChange={(open) => {
                    if (!open) setSelectedEvent(null);
                }}
            >
                <DialogContent className="max-h-[88vh] max-w-2xl overflow-y-auto">
                    <DialogHeader>
                        <div className="flex flex-wrap items-center gap-2">
                            {selectedEvent && (
                                <span
                                    className={cn(
                                        'inline-flex items-center rounded-full border px-2 py-0.5 text-[10.5px] font-semibold',
                                        SEVERITY_BADGE[selectedEvent.severity],
                                    )}
                                >
                                    {selectedEvent.severity_label}
                                </span>
                            )}
                            <DialogTitle className="text-base">
                                {selectedEvent?.action_label}
                            </DialogTitle>
                        </div>
                        <DialogDescription className="font-mono text-[11.5px]">
                            {selectedEvent
                                ? `${selectedEvent.action} · ${formatDateTime(selectedEvent.created_at)}`
                                : ''}
                        </DialogDescription>
                    </DialogHeader>

                    {selectedEvent && (
                        <div className="space-y-3.5 text-xs">
                            <dl className="grid grid-cols-2 gap-2.5 rounded-lg border border-border bg-surface-raised p-3 sm:grid-cols-3">
                                <div>
                                    <dt className="text-[10.5px] font-semibold text-ink-subtle uppercase">
                                        Aktor
                                    </dt>
                                    <dd className="mt-0.5 font-medium text-ink">
                                        {selectedEvent.actor_name ?? 'Sistem'}
                                    </dd>
                                    <dd className="truncate text-[11px] text-ink-subtle">
                                        {selectedEvent.actor_email ?? '—'}
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-[10.5px] font-semibold text-ink-subtle uppercase">
                                        Kategori
                                    </dt>
                                    <dd className="mt-0.5 font-medium text-ink">
                                        {selectedEvent.category_label}
                                    </dd>
                                    <dd className="font-mono text-[11px] text-ink-subtle uppercase">
                                        Cabang:{' '}
                                        {selectedEvent.tenant_code ?? '—'}
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-[10.5px] font-semibold text-ink-subtle uppercase">
                                        Jaringan / Perangkat
                                    </dt>
                                    <dd className="mt-0.5 font-mono text-ink">
                                        {selectedEvent.ip_address ?? '—'}
                                    </dd>
                                    <dd
                                        className="truncate text-[11px] text-ink-subtle"
                                        title={
                                            selectedEvent.user_agent ??
                                            undefined
                                        }
                                    >
                                        {selectedEvent.user_agent_short ?? '—'}
                                    </dd>
                                </div>
                                <div className="col-span-2 sm:col-span-3">
                                    <dt className="text-[10.5px] font-semibold text-ink-subtle uppercase">
                                        Objek Target
                                    </dt>
                                    <dd className="mt-0.5 font-mono text-[11px] break-all text-ink">
                                        {selectedEvent.subject_type} ·{' '}
                                        {selectedEvent.subject_id}
                                    </dd>
                                </div>
                            </dl>

                            {/* Visual Field-by-Field Diff Table */}
                            {diffRows.length > 0 && (
                                <div className="overflow-hidden rounded-lg border border-border">
                                    <div className="border-b border-border bg-surface-raised/60 px-3 py-1.5 text-[11px] font-semibold text-ink-muted uppercase">
                                        Perubahan Atribut
                                    </div>
                                    <Table>
                                        <TableHeader>
                                            <TableRow className="hover:bg-transparent">
                                                <TableHead className="w-[150px] text-[11px]">
                                                    Atribut
                                                </TableHead>
                                                <TableHead className="text-[11px]">
                                                    Sebelum
                                                </TableHead>
                                                <TableHead className="text-[11px]">
                                                    Sesudah
                                                </TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {diffRows.map((row) => (
                                                <TableRow
                                                    key={row.key}
                                                    className="align-top text-[11.5px]"
                                                >
                                                    <TableCell className="font-mono font-semibold text-ink">
                                                        {row.key}
                                                    </TableCell>
                                                    {row.isArrayDiff ? (
                                                        <TableCell
                                                            colSpan={2}
                                                            className="space-y-1.5"
                                                        >
                                                            {row.added.length >
                                                                0 && (
                                                                <div className="flex flex-wrap gap-1">
                                                                    {row.added.map(
                                                                        (v) => (
                                                                            <span
                                                                                key={`+${v}`}
                                                                                className="rounded border border-emerald-200 bg-success-subtle px-1.5 py-0.5 font-mono text-[10.5px] text-success-ink"
                                                                            >
                                                                                +{' '}
                                                                                {
                                                                                    v
                                                                                }
                                                                            </span>
                                                                        ),
                                                                    )}
                                                                </div>
                                                            )}
                                                            {row.removed
                                                                .length > 0 && (
                                                                <div className="flex flex-wrap gap-1">
                                                                    {row.removed.map(
                                                                        (v) => (
                                                                            <span
                                                                                key={`-${v}`}
                                                                                className="rounded border border-danger/30 bg-danger-subtle px-1.5 py-0.5 font-mono text-[10.5px] text-danger"
                                                                            >
                                                                                -{' '}
                                                                                {
                                                                                    v
                                                                                }
                                                                            </span>
                                                                        ),
                                                                    )}
                                                                </div>
                                                            )}
                                                            {row.added
                                                                .length === 0 &&
                                                                row.removed
                                                                    .length ===
                                                                    0 && (
                                                                    <span className="text-ink-subtle">
                                                                        {formatDiffValue(
                                                                            row.after,
                                                                        )}
                                                                    </span>
                                                                )}
                                                        </TableCell>
                                                    ) : (
                                                        <>
                                                            <TableCell className="font-mono break-all text-ink-muted">
                                                                {formatDiffValue(
                                                                    row.before,
                                                                )}
                                                            </TableCell>
                                                            <TableCell className="font-mono font-medium break-all text-ink">
                                                                {formatDiffValue(
                                                                    row.after,
                                                                )}
                                                            </TableCell>
                                                        </>
                                                    )}
                                                </TableRow>
                                            ))}
                                        </TableBody>
                                    </Table>
                                </div>
                            )}

                            <JsonPanel
                                title="Konteks Tambahan"
                                data={selectedEvent.context}
                            />

                            {(selectedEvent.before || selectedEvent.after) && (
                                <div className="space-y-2">
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        className="h-7 text-[11px]"
                                        onClick={() =>
                                            setShowRawJson((v) => !v)
                                        }
                                    >
                                        <Code2
                                            className="size-3.5"
                                            aria-hidden="true"
                                        />
                                        {showRawJson
                                            ? 'Sembunyikan JSON Mentah'
                                            : 'Lihat JSON Mentah'}
                                    </Button>
                                    {showRawJson && (
                                        <div className="grid gap-3 md:grid-cols-2">
                                            <JsonPanel
                                                title="Before (JSON)"
                                                data={selectedEvent.before}
                                                tone="before"
                                            />
                                            <JsonPanel
                                                title="After (JSON)"
                                                data={selectedEvent.after}
                                                tone="after"
                                            />
                                        </div>
                                    )}
                                </div>
                            )}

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
