import type { InertiaConfig } from '@inertiajs/core';
import { Head, router, useForm } from '@inertiajs/react';
import {
    Building2,
    ChevronDown,
    ChevronRight,
    ChevronsDownUp,
    ChevronsUpDown,
    CornerDownRight,
    MapPin,
    Pencil,
    Plus,
    Search,
    Sparkles,
    Trash2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { EmptyState } from '@/components/enterprise/empty-state';
import {
    RegisterCard,
    RegisterToolbar,
} from '@/components/enterprise/register-card';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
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
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';

type LocationRow = {
    id: string;
    tenant_id: string;
    parent_id: string | null;
    code: string | null;
    name: string;
    type: string;
    type_label: string;
    description: string | null;
    sort_order: number;
    is_active: boolean;
    depth: number;
    full_path: string;
    work_orders_count: number;
    children_count: number;
};

type TenantRef = {
    id: string;
    code: string;
    name: string;
};

type TypeOption = {
    value: string;
    label: string;
};

type PageProps = InertiaConfig['sharedPageProps'] & {
    flash?: { success?: string | null; error?: string | null };
    selectedTenant: TenantRef;
    operableTenants: TenantRef[];
    locations: LocationRow[];
    typeOptions: TypeOption[];
    stats: {
        total: number;
        active: number;
        roots: number;
        linkedWos: number;
    };
};

const TYPE_BADGE_CLASSES: Record<string, string> = {
    building:
        'border-indigo-200 bg-indigo-50 text-indigo-800 dark:border-indigo-500/30 dark:bg-indigo-950/50 dark:text-indigo-200',
    zone: 'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-500/30 dark:bg-sky-950/50 dark:text-sky-200',
    floor: 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-950/50 dark:text-emerald-200',
    area: 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-950/50 dark:text-amber-200',
    room: 'border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-600/40 dark:bg-slate-900 dark:text-slate-300',
};

function parseBatchNames(raw: string): string[] {
    return raw
        .split(/[\r\n,]+/)
        .map((s) => s.trim())
        .filter((s) => s.length > 0);
}

/**
 * Halaman Master Lokasi & Penempatan per cabang.
 * Catatan: layout `[AppLayout, SettingsLayout]` otomatis dibungkus oleh `resources/js/app.tsx`.
 */
export default function LocationsSettingsPage(props: PageProps) {
    const canCreate =
        Boolean(props.auth?.can?.['location.create']) ||
        Boolean(props.auth?.isSuperAdmin);
    const canUpdate =
        Boolean(props.auth?.can?.['location.update']) ||
        Boolean(props.auth?.isSuperAdmin);
    const canDelete =
        Boolean(props.auth?.can?.['location.delete']) ||
        Boolean(props.auth?.isSuperAdmin);

    const [search, setSearch] = useState('');
    const [typeFilter, setTypeFilter] = useState('__all__');
    const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
    const [collapsedIds, setCollapsedIds] = useState<Set<string>>(() => new Set());

    const [dialogOpen, setDialogOpen] = useState(false);
    const [editing, setEditing] = useState<LocationRow | null>(null);
    const [deleting, setDeleting] = useState<LocationRow | null>(null);
    const [seeding, setSeeding] = useState(false);
    const [togglingId, setTogglingId] = useState<string | null>(null);

    const form = useForm<{
        tenant_id: string;
        parent_id: string;
        code: string;
        name: string;
        batch_mode: boolean;
        batch_names: string;
        type: string;
        description: string;
        sort_order: string;
        is_active: boolean;
    }>({
        tenant_id: props.selectedTenant.id,
        parent_id: '',
        code: '',
        name: '',
        batch_mode: false,
        batch_names: '',
        type: 'floor',
        description: '',
        sort_order: '',
        is_active: true,
    });

    const hasActiveFilter =
        search.trim() !== '' ||
        typeFilter !== '__all__' ||
        statusFilter !== 'all';

    const byId = useMemo(() => {
        const map = new Map<string, LocationRow>();
        for (const loc of props.locations) {
            map.set(loc.id, loc);
        }
        return map;
    }, [props.locations]);

    const collapsibleIds = useMemo(
        () =>
            props.locations
                .filter((loc) => loc.children_count > 0)
                .map((loc) => loc.id),
        [props.locations],
    );

    const allCollapsed =
        collapsibleIds.length > 0 &&
        collapsibleIds.every((id) => collapsedIds.has(id));

    const toggleCollapse = (id: string) => {
        setCollapsedIds((prev) => {
            const next = new Set(prev);
            if (next.has(id)) {
                next.delete(id);
            } else {
                next.add(id);
            }
            return next;
        });
    };

    const toggleCollapseAll = () => {
        if (allCollapsed) {
            setCollapsedIds(new Set());
        } else {
            setCollapsedIds(new Set(collapsibleIds));
        }
    };

    const visibleRows = useMemo(() => {
        if (hasActiveFilter) {
            const needle = search.trim().toLowerCase();
            const matchedIds = new Set<string>();

            for (const loc of props.locations) {
                const matchSearch =
                    needle === '' ||
                    loc.name.toLowerCase().includes(needle) ||
                    loc.full_path.toLowerCase().includes(needle) ||
                    (loc.code ?? '').toLowerCase().includes(needle) ||
                    (loc.description ?? '').toLowerCase().includes(needle);
                const matchType =
                    typeFilter === '__all__' || loc.type === typeFilter;
                const matchStatus =
                    statusFilter === 'all' ||
                    (statusFilter === 'active' ? loc.is_active : !loc.is_active);

                if (matchSearch && matchType && matchStatus) {
                    matchedIds.add(loc.id);
                    // Sertakan seluruh leluhur agar konteks hierarki tetap utuh
                    let parentId = loc.parent_id;
                    const seen = new Set<string>([loc.id]);
                    while (parentId && !seen.has(parentId)) {
                        seen.add(parentId);
                        matchedIds.add(parentId);
                        parentId = byId.get(parentId)?.parent_id ?? null;
                    }
                }
            }

            return props.locations.filter((loc) => matchedIds.has(loc.id));
        }

        // Hormati status expand/collapse saat tidak ada filter aktif
        return props.locations.filter((loc) => {
            let parentId = loc.parent_id;
            const seen = new Set<string>([loc.id]);
            while (parentId && !seen.has(parentId)) {
                if (collapsedIds.has(parentId)) {
                    return false;
                }
                seen.add(parentId);
                parentId = byId.get(parentId)?.parent_id ?? null;
            }
            return true;
        });
    }, [props.locations, byId, hasActiveFilter, search, typeFilter, statusFilter, collapsedIds]);

    // Anti-turunan pada dropdown Lokasi Induk saat Edit
    const editingBlockedIds = useMemo(() => {
        if (!editing) return new Set<string>();
        const blocked = new Set<string>([editing.id]);
        const childrenByParent = new Map<string, string[]>();
        for (const loc of props.locations) {
            if (loc.parent_id) {
                const list = childrenByParent.get(loc.parent_id) ?? [];
                list.push(loc.id);
                childrenByParent.set(loc.parent_id, list);
            }
        }
        const queue = [editing.id];
        while (queue.length > 0) {
            const current = queue.shift()!;
            for (const childId of childrenByParent.get(current) ?? []) {
                if (!blocked.has(childId)) {
                    blocked.add(childId);
                    queue.push(childId);
                }
            }
        }
        return blocked;
    }, [props.locations, editing]);

    const parentOptions = useMemo(
        () => props.locations.filter((loc) => !editingBlockedIds.has(loc.id)),
        [props.locations, editingBlockedIds],
    );

    const parsedBatchNames = useMemo(
        () => parseBatchNames(form.data.batch_names),
        [form.data.batch_names],
    );

    const openCreate = (parent?: LocationRow) => {
        setEditing(null);
        form.clearErrors();
        form.setData({
            tenant_id: props.selectedTenant.id,
            parent_id: parent?.id ?? '',
            code: '',
            name: '',
            batch_mode: false,
            batch_names: '',
            type: parent
                ? parent.type === 'building'
                    ? 'floor'
                    : 'area'
                : 'building',
            description: '',
            sort_order: '',
            is_active: true,
        });
        setDialogOpen(true);
    };

    const openEdit = (row: LocationRow) => {
        setEditing(row);
        form.clearErrors();
        form.setData({
            tenant_id: props.selectedTenant.id,
            parent_id: row.parent_id ?? '',
            code: row.code ?? '',
            name: row.name,
            batch_mode: false,
            batch_names: '',
            type: row.type,
            description: row.description ?? '',
            sort_order: String(row.sort_order),
            is_active: row.is_active,
        });
        setDialogOpen(true);
    };

    const handleSubmit = (event: React.FormEvent) => {
        event.preventDefault();
        form.transform((data) => ({
            ...data,
            parent_id: data.parent_id || null,
            code: data.batch_mode ? null : data.code.trim() || null,
            name: data.batch_mode ? null : data.name.trim(),
            description: data.description.trim() || null,
            sort_order:
                data.sort_order.trim() !== '' ? Number(data.sort_order) : undefined,
        }));

        if (editing) {
            form.patch(`/settings/locations/${editing.id}`, {
                preserveScroll: true,
                onSuccess: () => setDialogOpen(false),
            });
        } else {
            form.post('/settings/locations', {
                preserveScroll: true,
                onSuccess: () => setDialogOpen(false),
            });
        }
    };

    const handleToggleActive = (row: LocationRow) => {
        if (!canUpdate || togglingId === row.id) return;
        setTogglingId(row.id);
        router.patch(
            `/settings/locations/${row.id}`,
            {
                parent_id: row.parent_id,
                code: row.code,
                name: row.name,
                type: row.type,
                description: row.description,
                sort_order: row.sort_order,
                is_active: !row.is_active,
            },
            {
                preserveScroll: true,
                onFinish: () => setTogglingId(null),
            },
        );
    };

    const handleSeedDefaults = () => {
        setSeeding(true);
        router.post(
            '/settings/locations/seed-defaults',
            { tenant_id: props.selectedTenant.id },
            {
                preserveScroll: true,
                onFinish: () => setSeeding(false),
            },
        );
    };

    const handleSwitchTenant = (tenantId: string) => {
        router.get(
            '/settings/locations',
            { tenant_id: tenantId },
            { preserveState: false, preserveScroll: true },
        );
    };

    const hasActions = canCreate || canUpdate || canDelete;

    return (
        <>
            <Head title="Master Lokasi — Pengaturan" />

            <div className="space-y-4">
                {props.flash?.success && (
                    <Alert className="border-success/30 bg-success-subtle text-success">
                        <AlertDescription>{props.flash.success}</AlertDescription>
                    </Alert>
                )}

                {props.flash?.error && (
                    <Alert className="border-danger/30 bg-danger-subtle text-danger">
                        <AlertDescription>{props.flash.error}</AlertDescription>
                    </Alert>
                )}

                {/* Inline Stats Strip */}
                <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-ink-muted">
                        Total Lokasi
                        <strong className="font-mono text-ink tabular-nums">
                            {props.stats.total}
                        </strong>
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-ink-muted">
                        Aktif
                        <strong className="font-mono text-success tabular-nums">
                            {props.stats.active}
                        </strong>
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-ink-muted">
                        Gedung / Zona
                        <strong className="font-mono text-ink tabular-nums">
                            {props.stats.roots}
                        </strong>
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-ink-muted">
                        WO Tertaut
                        <strong className="font-mono text-ink tabular-nums">
                            {props.stats.linkedWos}
                        </strong>
                    </span>
                </div>

                <RegisterCard>
                    <RegisterToolbar className="flex-col items-stretch gap-3 lg:flex-row lg:items-center lg:justify-between">
                        <div className="min-w-0">
                            <h2 className="text-sm font-semibold text-ink">
                                Master Lokasi &amp; Penempatan
                            </h2>
                            <p className="text-xs text-ink-muted">
                                Struktur hierarkis gedung, lantai, parkir, dan
                                titik area untuk{' '}
                                <strong className="text-ink">
                                    {props.selectedTenant.name}
                                </strong>
                                .
                            </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                            {props.operableTenants.length > 1 && (
                                <Select
                                    value={props.selectedTenant.id}
                                    onValueChange={handleSwitchTenant}
                                >
                                    <SelectTrigger className="h-8 w-[190px] bg-card text-xs">
                                        <Building2 className="mr-1 size-3.5 text-ink-subtle" />
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {props.operableTenants.map((t) => (
                                            <SelectItem key={t.id} value={t.id}>
                                                {t.name} ({t.code.toUpperCase()})
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            )}

                            {canCreate && props.locations.length > 0 && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="h-8 text-xs"
                                    disabled={seeding}
                                    onClick={handleSeedDefaults}
                                >
                                    <Sparkles
                                        className="size-3.5"
                                        aria-hidden="true"
                                    />
                                    {seeding ? 'Memuat…' : 'Template Mall'}
                                </Button>
                            )}

                            {canCreate && (
                                <Button
                                    type="button"
                                    size="sm"
                                    className="h-8 text-xs"
                                    onClick={() => openCreate()}
                                >
                                    <Plus
                                        className="size-3.5"
                                        aria-hidden="true"
                                    />
                                    Tambah Lokasi
                                </Button>
                            )}
                        </div>
                    </RegisterToolbar>

                    {/* Filter & Tree Controls Strip */}
                    {props.locations.length > 0 && (
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface-raised/40 px-4 py-2.5 sm:px-5">
                            <div className="flex flex-1 flex-wrap items-center gap-2">
                                <div className="relative w-full sm:w-[230px]">
                                    <Search
                                        aria-hidden="true"
                                        className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-ink-subtle"
                                    />
                                    <Input
                                        type="search"
                                        value={search}
                                        onChange={(e) => setSearch(e.target.value)}
                                        placeholder="Cari nama, kode, atau jalur..."
                                        aria-label="Cari lokasi"
                                        className="h-8 bg-card pl-8 text-xs"
                                    />
                                </div>

                                <Select
                                    value={typeFilter}
                                    onValueChange={setTypeFilter}
                                >
                                    <SelectTrigger className="h-8 w-[136px] bg-card text-xs">
                                        <SelectValue placeholder="Tipe" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="__all__">
                                            Semua tipe
                                        </SelectItem>
                                        {props.typeOptions.map((opt) => (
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
                                    value={statusFilter}
                                    onValueChange={(v) =>
                                        setStatusFilter(
                                            v as 'all' | 'active' | 'inactive',
                                        )
                                    }
                                >
                                    <SelectTrigger className="h-8 w-[132px] bg-card text-xs">
                                        <SelectValue placeholder="Status" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="all">
                                            Semua status
                                        </SelectItem>
                                        <SelectItem value="active">
                                            Aktif saja
                                        </SelectItem>
                                        <SelectItem value="inactive">
                                            Nonaktif saja
                                        </SelectItem>
                                    </SelectContent>
                                </Select>

                                {hasActiveFilter && (
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        className="h-8 px-2 text-xs text-ink-muted hover:text-ink"
                                        onClick={() => {
                                            setSearch('');
                                            setTypeFilter('__all__');
                                            setStatusFilter('all');
                                        }}
                                    >
                                        Reset
                                    </Button>
                                )}
                            </div>

                            {collapsibleIds.length > 0 && !hasActiveFilter && (
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    className="h-8 px-2.5 text-xs text-ink-muted hover:text-ink"
                                    onClick={toggleCollapseAll}
                                >
                                    {allCollapsed ? (
                                        <>
                                            <ChevronsUpDown className="size-3.5" />
                                            Buka Semua
                                        </>
                                    ) : (
                                        <>
                                            <ChevronsDownUp className="size-3.5" />
                                            Lipat Semua
                                        </>
                                    )}
                                </Button>
                            )}
                        </div>
                    )}

                    {props.locations.length === 0 ? (
                        <div className="py-6">
                            <EmptyState
                                icon={MapPin}
                                title="Belum ada master lokasi pada cabang ini"
                                description="Muat struktur standar mall (DM1, DM2 GF–P4/Mezanine/Rooftop, dan Area Parkir) dalam 1 klik atau tambah lokasi secara manual."
                                action={
                                    canCreate ? (
                                        <div className="flex flex-wrap justify-center gap-2">
                                            <Button
                                                type="button"
                                                size="sm"
                                                disabled={seeding}
                                                onClick={handleSeedDefaults}
                                            >
                                                <Sparkles
                                                    className="size-3.5"
                                                    aria-hidden="true"
                                                />
                                                {seeding
                                                    ? 'Memuat…'
                                                    : 'Muat Template Standar Mall'}
                                            </Button>
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                onClick={() => openCreate()}
                                            >
                                                <Plus className="size-3.5" />
                                                Tambah Manual
                                            </Button>
                                        </div>
                                    ) : undefined
                                }
                            />
                        </div>
                    ) : visibleRows.length === 0 ? (
                        <div className="px-6 py-10 text-center">
                            <p className="text-sm font-medium text-ink">
                                Tidak ada lokasi yang cocok dengan filter.
                            </p>
                            <p className="mt-1 text-xs text-ink-muted">
                                Coba ubah kata kunci pencarian atau reset filter.
                            </p>
                        </div>
                    ) : (
                        <div className="overflow-x-auto">
                            <Table>
                                <TableHeader>
                                    <TableRow className="bg-surface-raised/70 hover:bg-surface-raised/70">
                                        <TableHead className="pl-5 text-[11px] font-semibold uppercase">
                                            Nama Lokasi / Hierarki
                                        </TableHead>
                                        <TableHead className="w-[120px] text-[11px] font-semibold uppercase">
                                            Tipe
                                        </TableHead>
                                        <TableHead className="w-[110px] text-[11px] font-semibold uppercase">
                                            Kode
                                        </TableHead>
                                        <TableHead className="w-[80px] text-center text-[11px] font-semibold uppercase">
                                            WO
                                        </TableHead>
                                        <TableHead className="w-[100px] text-center text-[11px] font-semibold uppercase">
                                            Status
                                        </TableHead>
                                        {hasActions && (
                                            <TableHead className="w-[160px] pr-5 text-right text-[11px] font-semibold uppercase">
                                                Aksi
                                            </TableHead>
                                        )}
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {visibleRows.map((row) => {
                                        const isRoot = row.depth === 0;
                                        const isCollapsed = collapsedIds.has(row.id);
                                        const hasChildren = row.children_count > 0;

                                        return (
                                            <TableRow
                                                key={row.id}
                                                className={cn(
                                                    isRoot
                                                        ? 'bg-surface-raised/45 hover:bg-surface-raised/70'
                                                        : 'hover:bg-surface-raised/35',
                                                    !row.is_active && 'opacity-65',
                                                )}
                                            >
                                                <TableCell className="py-2 pl-5">
                                                    <div
                                                        className="flex items-center gap-1.5"
                                                        style={{
                                                            paddingLeft: `${Math.min(row.depth, 4) * 20}px`,
                                                        }}
                                                    >
                                                        {hasChildren && !hasActiveFilter ? (
                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    toggleCollapse(row.id)
                                                                }
                                                                aria-label={
                                                                    isCollapsed
                                                                        ? `Buka ${row.name}`
                                                                        : `Lipat ${row.name}`
                                                                }
                                                                className="inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded text-ink-muted hover:bg-surface-sunken hover:text-ink"
                                                            >
                                                                {isCollapsed ? (
                                                                    <ChevronRight className="size-3.5" />
                                                                ) : (
                                                                    <ChevronDown className="size-3.5" />
                                                                )}
                                                            </button>
                                                        ) : row.depth > 0 ? (
                                                            <CornerDownRight
                                                                className="size-3.5 shrink-0 text-ink-subtle"
                                                                aria-hidden="true"
                                                            />
                                                        ) : (
                                                            <span className="inline-flex size-5 shrink-0 items-center justify-center">
                                                                <Building2
                                                                    className="size-3.5 text-brand"
                                                                    aria-hidden="true"
                                                                />
                                                            </span>
                                                        )}

                                                        {isRoot && hasChildren && !hasActiveFilter && (
                                                            <Building2
                                                                className="size-3.5 shrink-0 text-brand"
                                                                aria-hidden="true"
                                                            />
                                                        )}

                                                        <div className="min-w-0">
                                                            <div className="flex flex-wrap items-center gap-1.5">
                                                                <span
                                                                    className={cn(
                                                                        'truncate text-xs',
                                                                        isRoot
                                                                            ? 'font-semibold text-ink'
                                                                            : 'font-medium text-ink',
                                                                    )}
                                                                >
                                                                    {row.name}
                                                                </span>
                                                                {hasChildren && (
                                                                    <span className="rounded bg-surface-sunken px-1.5 py-0.5 font-mono text-[10px] font-medium text-ink-muted tabular-nums">
                                                                        {row.children_count} sub
                                                                    </span>
                                                                )}
                                                            </div>
                                                            {row.description && (
                                                                <p className="truncate text-[11px] text-ink-subtle">
                                                                    {row.description}
                                                                </p>
                                                            )}
                                                        </div>
                                                    </div>
                                                </TableCell>
                                                <TableCell className="py-2">
                                                    <span
                                                        className={cn(
                                                            'inline-flex rounded border px-1.5 py-0.5 text-[10px] font-semibold',
                                                            TYPE_BADGE_CLASSES[row.type] ??
                                                                TYPE_BADGE_CLASSES.room,
                                                        )}
                                                    >
                                                        {row.type_label}
                                                    </span>
                                                </TableCell>
                                                <TableCell className="py-2 font-mono text-[11px] text-ink-muted">
                                                    {row.code ?? '—'}
                                                </TableCell>
                                                <TableCell className="py-2 text-center font-mono text-xs text-ink-muted tabular-nums">
                                                    {row.work_orders_count}
                                                </TableCell>
                                                <TableCell className="py-2 text-center">
                                                    {canUpdate ? (
                                                        <button
                                                            type="button"
                                                            disabled={togglingId === row.id}
                                                            onClick={() => handleToggleActive(row)}
                                                            title={
                                                                row.is_active
                                                                    ? 'Klik untuk menonaktifkan'
                                                                    : 'Klik untuk mengaktifkan'
                                                            }
                                                            className={cn(
                                                                'inline-flex cursor-pointer rounded-full px-2.5 py-0.5 text-[10px] font-semibold transition-opacity hover:opacity-80 disabled:opacity-50',
                                                                row.is_active
                                                                    ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:ring-emerald-500/30'
                                                                    : 'bg-slate-100 text-slate-600 ring-1 ring-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-600/40',
                                                            )}
                                                        >
                                                            {row.is_active ? 'Aktif' : 'Nonaktif'}
                                                        </button>
                                                    ) : (
                                                        <span
                                                            className={cn(
                                                                'inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold',
                                                                row.is_active
                                                                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                                                                    : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
                                                            )}
                                                        >
                                                            {row.is_active ? 'Aktif' : 'Nonaktif'}
                                                        </span>
                                                    )}
                                                </TableCell>
                                                {hasActions && (
                                                    <TableCell className="py-2 pr-5 text-right whitespace-nowrap">
                                                        <div className="inline-flex items-center gap-1">
                                                            {canCreate && row.depth < 3 && (
                                                                <Button
                                                                    type="button"
                                                                    variant="ghost"
                                                                    size="sm"
                                                                    className="h-7 px-2 text-[11px] text-brand hover:text-brand"
                                                                    onClick={() => openCreate(row)}
                                                                >
                                                                    <Plus className="size-3" />
                                                                    Sub
                                                                </Button>
                                                            )}
                                                            {canUpdate && (
                                                                <Button
                                                                    type="button"
                                                                    variant="ghost"
                                                                    size="sm"
                                                                    aria-label={`Edit ${row.name}`}
                                                                    className="h-7 w-7 p-0"
                                                                    onClick={() => openEdit(row)}
                                                                >
                                                                    <Pencil className="size-3.5" />
                                                                </Button>
                                                            )}
                                                            {canDelete && (
                                                                <Button
                                                                    type="button"
                                                                    variant="ghost"
                                                                    size="sm"
                                                                    aria-label={`Hapus ${row.name}`}
                                                                    disabled={
                                                                        row.work_orders_count > 0 ||
                                                                        row.children_count > 0
                                                                    }
                                                                    title={
                                                                        row.work_orders_count > 0
                                                                            ? 'Lokasi sudah digunakan pada Work Order'
                                                                            : row.children_count > 0
                                                                              ? 'Hapus sub-lokasi terlebih dahulu'
                                                                              : 'Hapus lokasi'
                                                                    }
                                                                    className="h-7 w-7 p-0 text-danger hover:bg-danger-subtle hover:text-danger disabled:opacity-35"
                                                                    onClick={() => setDeleting(row)}
                                                                >
                                                                    <Trash2 className="size-3.5" />
                                                                </Button>
                                                            )}
                                                        </div>
                                                    </TableCell>
                                                )}
                                            </TableRow>
                                        );
                                    })}
                                </TableBody>
                            </Table>
                        </div>
                    )}
                </RegisterCard>
            </div>

            <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>
                            {editing
                                ? `Edit Lokasi: ${editing.name}`
                                : 'Tambah Lokasi Baru'}
                        </DialogTitle>
                        <DialogDescription>
                            Atur hierarki lokasi fisik untuk memudahkan
                            pelaporan &amp; filter Work Order.
                        </DialogDescription>
                    </DialogHeader>

                    <form className="space-y-3" onSubmit={handleSubmit}>
                        <div className="space-y-1">
                            <Label htmlFor="loc-parent" className="text-xs">
                                Lokasi Induk (opsional)
                            </Label>
                            <Select
                                value={form.data.parent_id || '__root__'}
                                onValueChange={(v) =>
                                    form.setData(
                                        'parent_id',
                                        v === '__root__' ? '' : v,
                                    )
                                }
                            >
                                <SelectTrigger
                                    id="loc-parent"
                                    className="h-8 text-xs"
                                >
                                    <SelectValue placeholder="Jadikan gedung / zona utama" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="__root__">
                                        — Tidak ada (Level Utama) —
                                    </SelectItem>
                                    {parentOptions.map((loc) => (
                                        <SelectItem key={loc.id} value={loc.id}>
                                            {loc.full_path}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            {form.errors.parent_id && (
                                <p className="text-xs text-danger">
                                    {form.errors.parent_id}
                                </p>
                            )}
                        </div>

                        {!editing && (
                            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-border bg-surface-raised/60 px-3 py-2 text-xs font-medium text-ink">
                                <Checkbox
                                    checked={form.data.batch_mode}
                                    onCheckedChange={(checked) => {
                                        form.clearErrors('name', 'batch_names');
                                        form.setData(
                                            'batch_mode',
                                            Boolean(checked),
                                        );
                                    }}
                                />
                                <span>
                                    Tambah beberapa lokasi sekaligus (dipisah
                                    koma / baris baru)
                                </span>
                            </label>
                        )}

                        {form.data.batch_mode && !editing ? (
                            <div className="space-y-1.5">
                                <div className="flex items-center justify-between gap-2">
                                    <Label
                                        htmlFor="loc-batch-names"
                                        className="text-xs"
                                    >
                                        Daftar Nama Lokasi{' '}
                                        <span className="text-danger">*</span>
                                    </Label>
                                    {parsedBatchNames.length > 0 && (
                                        <span className="rounded bg-brand-soft px-1.5 py-0.5 font-mono text-[10px] font-semibold text-brand-deep dark:text-brand-strong">
                                            {parsedBatchNames.length} lokasi
                                            akan dibuat
                                        </span>
                                    )}
                                </div>
                                <Textarea
                                    id="loc-batch-names"
                                    required
                                    rows={4}
                                    placeholder={'P1, P2, P3, P4\natau satu lokasi per baris'}
                                    value={form.data.batch_names}
                                    onChange={(e) =>
                                        form.setData(
                                            'batch_names',
                                            e.target.value,
                                        )
                                    }
                                    className="text-xs"
                                />
                                {form.errors.batch_names && (
                                    <p className="text-xs text-danger">
                                        {form.errors.batch_names}
                                    </p>
                                )}
                            </div>
                        ) : (
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                <div className="space-y-1">
                                    <Label
                                        htmlFor="loc-name"
                                        className="text-xs"
                                    >
                                        Nama Lokasi{' '}
                                        <span className="text-danger">*</span>
                                    </Label>
                                    <Input
                                        id="loc-name"
                                        required
                                        maxLength={120}
                                        placeholder="mis. P2, Parkir Timur, Rooftop DM1"
                                        value={form.data.name}
                                        onChange={(e) =>
                                            form.setData('name', e.target.value)
                                        }
                                        className="h-8 text-xs"
                                    />
                                    {form.errors.name && (
                                        <p className="text-xs text-danger">
                                            {form.errors.name}
                                        </p>
                                    )}
                                </div>
                                <div className="space-y-1">
                                    <Label
                                        htmlFor="loc-code"
                                        className="text-xs"
                                    >
                                        Kode (opsional)
                                    </Label>
                                    <Input
                                        id="loc-code"
                                        maxLength={40}
                                        placeholder="mis. DM1-P2"
                                        value={form.data.code}
                                        onChange={(e) =>
                                            form.setData('code', e.target.value)
                                        }
                                        className="h-8 font-mono text-xs"
                                    />
                                </div>
                            </div>
                        )}

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div className="space-y-1">
                                <Label htmlFor="loc-type" className="text-xs">
                                    Tipe Lokasi{' '}
                                    <span className="text-danger">*</span>
                                </Label>
                                <Select
                                    value={form.data.type}
                                    onValueChange={(v) =>
                                        form.setData('type', v)
                                    }
                                >
                                    <SelectTrigger
                                        id="loc-type"
                                        className="h-8 text-xs"
                                    >
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {props.typeOptions.map((opt) => (
                                            <SelectItem
                                                key={opt.value}
                                                value={opt.value}
                                            >
                                                {opt.label}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-1">
                                <Label htmlFor="loc-sort" className="text-xs">
                                    {form.data.batch_mode && !editing
                                        ? 'Urutan Awal'
                                        : 'Urutan Tampil'}
                                </Label>
                                <Input
                                    id="loc-sort"
                                    type="number"
                                    min={0}
                                    placeholder="Otomatis (+10)"
                                    value={form.data.sort_order}
                                    onChange={(e) =>
                                        form.setData(
                                            'sort_order',
                                            e.target.value,
                                        )
                                    }
                                    className="h-8 font-mono text-xs"
                                />
                            </div>
                        </div>

                        <div className="space-y-1">
                            <Label htmlFor="loc-desc" className="text-xs">
                                Catatan Singkat (opsional)
                            </Label>
                            <Textarea
                                id="loc-desc"
                                rows={2}
                                maxLength={255}
                                value={form.data.description}
                                onChange={(e) =>
                                    form.setData('description', e.target.value)
                                }
                                className="text-xs"
                            />
                        </div>

                        <label className="flex cursor-pointer items-center gap-2 pt-1 text-xs font-medium text-ink">
                            <Checkbox
                                checked={form.data.is_active}
                                onCheckedChange={(checked) =>
                                    form.setData('is_active', Boolean(checked))
                                }
                            />
                            <span>
                                Lokasi aktif dan dapat dipilih pada Work Order
                            </span>
                        </label>

                        <DialogFooter>
                            <Button
                                type="button"
                                variant="secondary"
                                onClick={() => setDialogOpen(false)}
                            >
                                Batal
                            </Button>
                            <Button type="submit" disabled={form.processing}>
                                {editing
                                    ? 'Simpan Perubahan'
                                    : form.data.batch_mode &&
                                        parsedBatchNames.length > 0
                                      ? `Tambah ${parsedBatchNames.length} Lokasi`
                                      : 'Tambah Lokasi'}
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            <ConfirmDialog
                open={deleting !== null}
                onOpenChange={(open) => {
                    if (!open) setDeleting(null);
                }}
                title="Hapus Lokasi?"
                description={`Lokasi "${deleting?.full_path ?? ''}" akan dihapus dari master penempatan.`}
                confirmLabel="Hapus"
                danger
                onConfirm={() => {
                    if (!deleting) return;
                    router.delete(`/settings/locations/${deleting.id}`, {
                        preserveScroll: true,
                        onFinish: () => setDeleting(null),
                    });
                }}
            />
        </>
    );
}
