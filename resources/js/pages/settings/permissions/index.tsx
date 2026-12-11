import { Head, Link, router, useForm, usePage } from '@inertiajs/react';
import type { InertiaConfig } from '@inertiajs/core';
import {
    ChevronLeft,
    ChevronRight,
    LayoutGrid,
    List,
    LoaderCircle,
    MoreHorizontal,
    Pencil,
    Plus,
    Search,
    SearchX,
    Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AccessControlHeader } from '@/components/settings/access-control-header';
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
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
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
import {
    MACRO_CATEGORIES,
    getGroupMeta,
    getPermissionMeta,
    getRoleMeta,
    type MacroCategoryKey,
} from '@/lib/rbac-meta';
import { cn } from '@/lib/utils';
import { destroy, index, store, update } from '@/routes/permissions';

type PermissionRow = {
    id: number;
    name: string;
    roles_count?: number;
    roles?: { id: number; name: string }[] | string[];
};

type AllPermissionItem = {
    id: number;
    name: string;
    roles_count: number;
    roles: string[];
};

type Paginator = {
    data: PermissionRow[];
    current_page: number;
    last_page: number;
    total: number;
    from: number | null;
    to: number | null;
    prev_page_url: string | null;
    next_page_url: string | null;
};

type GroupCount = { name: string; count: number };

type PermissionStats = {
    total: number;
    groups: number;
    used: number;
    unused: number;
};

type PageProps = {
    permissions: Paginator;
    allPermissions: AllPermissionItem[];
    filters: { search: string; group: string; sort: string };
    groups: GroupCount[];
    stats: PermissionStats;
    errors?: Record<string, string>;
};

type FlashProps = InertiaConfig['sharedPageProps'] & {
    flash?: { success?: string | null; error?: string | null };
};

const BASE_ACTIONS = [
    { value: 'read', label: 'Lihat' },
    { value: 'create', label: 'Buat' },
    { value: 'update', label: 'Ubah' },
    { value: 'delete', label: 'Hapus' },
] as const;

function resourceName(name: string): string {
    const idx = name.lastIndexOf('.');
    return idx === -1 ? name : name.slice(0, idx);
}

function roleNamesOf(row: PermissionRow | AllPermissionItem): string[] {
    if (!row.roles) return [];
    return row.roles.map((r) => (typeof r === 'string' ? r : r.name));
}

function CreatePermissionAction() {
    const { auth } = usePage<FlashProps>().props;
    const [open, setOpen] = useState(false);
    const form = useForm<{ resource: string; actions: string[] }>({
        resource: '',
        actions: ['read'],
    });

    if (!auth?.can?.['permission.create']) {
        return null;
    }

    const toggleAction = (action: string, checked: boolean) => {
        const current = form.data.actions;
        form.setData(
            'actions',
            checked
                ? [...new Set([...current, action])]
                : current.filter((item) => item !== action),
        );
    };

    const submit = (event: React.FormEvent) => {
        event.preventDefault();
        form.post(store.url(), {
            preserveScroll: true,
            onSuccess: () => {
                setOpen(false);
                form.reset();
            },
        });
    };

    const cleanedResource = form.data.resource.trim().toLowerCase();

    return (
        <Dialog
            open={open}
            onOpenChange={(value) => {
                setOpen(value);
                if (!value) {
                    form.reset();
                    form.clearErrors();
                }
            }}
        >
            <Button onClick={() => setOpen(true)}>
                <Plus aria-hidden className="size-4" />
                Tambah Izin
            </Button>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>Tambah Definisi Izin</DialogTitle>
                    <DialogDescription>
                        Buat satu grup resource beserta tindakan CRUD sekaligus
                        dalam satu transaksi.
                    </DialogDescription>
                </DialogHeader>
                <form onSubmit={submit} className="space-y-4">
                    <div className="space-y-2">
                        <Label htmlFor="create-permission-resource">
                            Nama grup resource
                        </Label>
                        <Input
                            id="create-permission-resource"
                            value={form.data.resource}
                            onChange={(event) =>
                                form.setData('resource', event.target.value)
                            }
                            placeholder="mis. work-asset atau asset.location"
                            autoComplete="off"
                            autoFocus
                            className="font-mono text-sm"
                            aria-invalid={Boolean(form.errors.resource)}
                        />
                        {form.errors.resource && (
                            <p className="text-xs text-danger">
                                {form.errors.resource}
                            </p>
                        )}
                        <p className="text-xs text-ink-muted">
                            Huruf kecil, boleh gunakan tanda hubung{' '}
                            <span className="font-mono">-</span> atau titik{' '}
                            <span className="font-mono">.</span>.
                        </p>
                    </div>

                    <fieldset className="space-y-2">
                        <legend className="text-sm font-medium text-ink">
                            Tindakan
                        </legend>
                        <div className="grid grid-cols-2 gap-x-4 gap-y-1.5">
                            {BASE_ACTIONS.map((action) => (
                                <label
                                    key={action.value}
                                    htmlFor={`action-${action.value}`}
                                    className="flex min-h-9 cursor-pointer items-center gap-2.5 rounded-md border border-border/70 px-2.5 hover:bg-surface-sunken/50"
                                >
                                    <Checkbox
                                        id={`action-${action.value}`}
                                        checked={form.data.actions.includes(
                                            action.value,
                                        )}
                                        onCheckedChange={(checked) =>
                                            toggleAction(
                                                action.value,
                                                checked === true,
                                            )
                                        }
                                    />
                                    <span className="text-sm text-ink">
                                        {action.label}{' '}
                                        <span className="font-mono text-[11px] text-ink-subtle">
                                            .{action.value}
                                        </span>
                                    </span>
                                </label>
                            ))}
                        </div>
                        {form.errors.actions && (
                            <p className="text-xs text-danger">
                                {form.errors.actions}
                            </p>
                        )}
                    </fieldset>

                    {cleanedResource !== '' &&
                        form.data.actions.length > 0 && (
                            <div className="rounded-lg border border-border bg-surface-raised/60 p-3">
                                <p className="text-[11px] font-medium text-ink-muted">
                                    Pratinjau izin yang akan dibuat:
                                </p>
                                <div className="mt-1.5 flex flex-wrap gap-1.5">
                                    {form.data.actions.map((action) => (
                                        <span
                                            key={action}
                                            className="rounded-md border border-brand/25 bg-brand-soft px-2 py-0.5 font-mono text-[11px] font-medium text-brand-deep dark:text-brand-strong"
                                        >
                                            {cleanedResource}.{action}
                                        </span>
                                    ))}
                                </div>
                            </div>
                        )}

                    <DialogFooter>
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setOpen(false)}
                        >
                            Batal
                        </Button>
                        <Button type="submit" disabled={form.processing}>
                            {form.processing && (
                                <LoaderCircle
                                    aria-hidden
                                    className="size-4 animate-spin"
                                />
                            )}
                            Buat Izin
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

function RenameDialog({
    permission,
    onClose,
}: {
    permission: PermissionRow;
    onClose: () => void;
}) {
    const form = useForm({ name: permission.name });

    const submit = (event: React.FormEvent) => {
        event.preventDefault();
        form.patch(update.url({ permission: permission.id }), {
            preserveScroll: true,
            onSuccess: onClose,
        });
    };

    return (
        <Dialog open onOpenChange={(value) => !value && onClose()}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>Ubah Identifier Izin</DialogTitle>
                    <DialogDescription>
                        Identifier izin dipakai di kode sebagai gate — ubah
                        dengan hati-hati.
                    </DialogDescription>
                </DialogHeader>
                <form onSubmit={submit} className="space-y-4">
                    <div className="space-y-2">
                        <Label htmlFor="rename-permission-name">
                            Nama izin
                        </Label>
                        <Input
                            id="rename-permission-name"
                            value={form.data.name}
                            onChange={(event) =>
                                form.setData('name', event.target.value)
                            }
                            placeholder="resource.tindakan"
                            autoComplete="off"
                            autoFocus
                            className="font-mono text-sm"
                            aria-invalid={Boolean(form.errors.name)}
                        />
                        {form.errors.name && (
                            <p className="text-xs text-danger">
                                {form.errors.name}
                            </p>
                        )}
                        <p className="text-xs text-ink-muted">
                            Format{' '}
                            <span className="font-mono">resource.tindakan</span>
                            , contoh:{' '}
                            <span className="font-mono">division.read</span>.
                        </p>
                    </div>
                    <DialogFooter>
                        <Button
                            type="button"
                            variant="outline"
                            onClick={onClose}
                        >
                            Batal
                        </Button>
                        <Button type="submit" disabled={form.processing}>
                            {form.processing && (
                                <LoaderCircle
                                    aria-hidden
                                    className="size-4 animate-spin"
                                />
                            )}
                            Simpan
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

function DeleteDialog({
    permission,
    onClose,
}: {
    permission: PermissionRow;
    onClose: () => void;
}) {
    const [deleting, setDeleting] = useState(false);

    const confirmDelete = () => {
        if (deleting) return;
        setDeleting(true);
        router.delete(destroy({ permission: permission.id }), {
            preserveScroll: true,
            onFinish: () => setDeleting(false),
            onSuccess: onClose,
        });
    };

    return (
        <Dialog open onOpenChange={(value) => !value && onClose()}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>Hapus Izin?</DialogTitle>
                    <DialogDescription>
                        Izin{' '}
                        <span className="font-mono font-semibold text-ink">
                            {permission.name}
                        </span>{' '}
                        akan dihapus permanen. Izin yang masih dipakai oleh
                        peran akan ditolak sistem.
                    </DialogDescription>
                </DialogHeader>
                <DialogFooter>
                    <Button variant="outline" onClick={onClose}>
                        Batal
                    </Button>
                    <Button
                        variant="destructive"
                        onClick={confirmDelete}
                        disabled={deleting}
                    >
                        {deleting && (
                            <LoaderCircle
                                aria-hidden
                                className="size-4 animate-spin"
                            />
                        )}
                        Hapus
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

function RoleUsageBadges({ roles }: { roles: string[] }) {
    if (roles.length === 0) {
        return (
            <span className="text-xs text-ink-subtle italic">
                Belum dipakai peran
            </span>
        );
    }

    const sorted = [...roles].sort(
        (a, b) => getRoleMeta(a).rank - getRoleMeta(b).rank,
    );

    return (
        <div className="flex flex-wrap items-center gap-1">
            {sorted.slice(0, 4).map((roleName) => (
                <span
                    key={roleName}
                    className="inline-flex items-center rounded-md border border-border bg-surface-raised px-2 py-0.5 text-[11px] font-medium text-ink"
                >
                    {getRoleMeta(roleName).label}
                </span>
            ))}
            {sorted.length > 4 && (
                <span className="inline-flex items-center rounded-md bg-surface-sunken px-1.5 py-0.5 text-[11px] font-medium text-ink-muted">
                    +{sorted.length - 4} peran
                </span>
            )}
        </div>
    );
}

function PermissionRowActions({
    permission,
    canUpdate,
    canDelete,
    onRename,
    onDelete,
}: {
    permission: PermissionRow;
    canUpdate: boolean;
    canDelete: boolean;
    onRename: () => void;
    onDelete: () => void;
}) {
    if (!canUpdate && !canDelete) return null;

    return (
        <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
                <Button
                    variant="ghost"
                    size="icon"
                    className="size-8"
                    aria-label={`Aksi untuk ${permission.name}`}
                >
                    <MoreHorizontal aria-hidden className="size-4" />
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
                {canUpdate && (
                    <DropdownMenuItem onSelect={onRename}>
                        <Pencil aria-hidden className="size-4" />
                        Ubah nama
                    </DropdownMenuItem>
                )}
                {canUpdate && canDelete && <DropdownMenuSeparator />}
                {canDelete && (
                    <DropdownMenuItem variant="destructive" onSelect={onDelete}>
                        <Trash2 aria-hidden className="size-4" />
                        Hapus izin
                    </DropdownMenuItem>
                )}
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

export default function Permissions({
    permissions,
    allPermissions = [],
    filters,
    groups,
    stats,
    errors,
}: PageProps) {
    const { flash, auth } = usePage<FlashProps>().props;
    const canUpdatePermissions = Boolean(auth?.can?.['permission.update']);
    const canDeletePermissions = Boolean(auth?.can?.['permission.delete']);

    const [viewMode, setViewMode] = useState<'grouped' | 'table'>('grouped');
    const [searchTerm, setSearchTerm] = useState(filters.search);
    const [groupTerm, setGroupTerm] = useState(filters.group);
    const [appliedSearch, setAppliedSearch] = useState(filters.search);
    const [appliedGroup, setAppliedGroup] = useState(filters.group);
    const [navigating, setNavigating] = useState(false);
    const skipFirstQuery = useRef(true);

    const [renameTarget, setRenameTarget] = useState<PermissionRow | null>(
        null,
    );
    const [deleteTarget, setDeleteTarget] = useState<PermissionRow | null>(
        null,
    );

    useEffect(() => {
        const timer = setTimeout(() => {
            if (appliedSearch !== searchTerm) {
                setAppliedSearch(searchTerm);
            }
        }, 300);

        return () => clearTimeout(timer);
    }, [searchTerm, appliedSearch]);

    useEffect(() => {
        if (skipFirstQuery.current) {
            skipFirstQuery.current = false;
            return;
        }

        router.get(
            index(),
            { search: appliedSearch, group: appliedGroup },
            {
                preserveState: true,
                replace: true,
                onStart: () => setNavigating(true),
                onFinish: () => setNavigating(false),
            },
        );
    }, [appliedSearch, appliedGroup]);

    useEffect(() => {
        setSearchTerm(filters.search);
        setAppliedSearch(filters.search);
        setGroupTerm(filters.group);
        setAppliedGroup(filters.group);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [permissions.current_page]);

    const hasFilter = appliedSearch !== '' || appliedGroup !== '';
    const clearFilters = () => {
        setSearchTerm('');
        setGroupTerm('');
        setAppliedSearch('');
        setAppliedGroup('');
    };

    const groupedCatalogue = useMemo(() => {
        const source =
            allPermissions.length > 0
                ? allPermissions
                : permissions.data.map((p) => ({
                      id: p.id,
                      name: p.name,
                      roles_count: p.roles_count ?? 0,
                      roles: roleNamesOf(p),
                  }));

        const byResource = new Map<string, AllPermissionItem[]>();

        for (const item of source) {
            const res = resourceName(item.name);
            const list = byResource.get(res) ?? [];
            list.push(item);
            byResource.set(res, list);
        }

        const buckets: Record<
            MacroCategoryKey,
            { resource: string; items: AllPermissionItem[] }[]
        > = {
            operasional: [],
            organisasi: [],
            sistem: [],
        };

        for (const [resource, items] of byResource.entries()) {
            const meta = getGroupMeta(resource);
            buckets[meta.macro].push({ resource, items });
        }

        for (const key of Object.keys(buckets) as MacroCategoryKey[]) {
            buckets[key].sort(
                (a, b) =>
                    getGroupMeta(a.resource).order -
                        getGroupMeta(b.resource).order ||
                    a.resource.localeCompare(b.resource),
            );
        }

        return (Object.keys(MACRO_CATEGORIES) as MacroCategoryKey[])
            .sort(
                (a, b) =>
                    MACRO_CATEGORIES[a].order - MACRO_CATEGORIES[b].order,
            )
            .map((key) => ({
                key,
                meta: MACRO_CATEGORIES[key],
                modules: buckets[key],
            }))
            .filter((section) => section.modules.length > 0);
    }, [allPermissions, permissions.data]);

    return (
        <>
            <Head title="Katalog Izin — Peran & Izin" />

            <div className="space-y-5">
                <AccessControlHeader
                    activeTab="permissions"
                    action={<CreatePermissionAction />}
                />

                {flash?.success && (
                    <Alert role="status">
                        <AlertDescription>{flash.success}</AlertDescription>
                    </Alert>
                )}

                {flash?.error && (
                    <Alert variant="destructive" role="alert">
                        <AlertDescription>{flash.error}</AlertDescription>
                    </Alert>
                )}

                {errors?.permission && (
                    <Alert variant="destructive" role="alert">
                        <AlertDescription>{errors.permission}</AlertDescription>
                    </Alert>
                )}

                {/* 4-Cell Stat Strip */}
                <section
                    aria-label="Ringkasan katalog izin"
                    className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border shadow-card sm:grid-cols-4"
                >
                    <div className="bg-card px-4 py-3.5">
                        <p className="text-[11px] font-semibold tracking-[0.05em] text-ink-muted uppercase">
                            Total Izin
                        </p>
                        <p className="mt-1.5 font-sans text-[24px] leading-none font-bold tracking-[-0.02em] text-ink tabular-nums">
                            {stats?.total ?? permissions.total}
                        </p>
                    </div>
                    <div className="bg-card px-4 py-3.5">
                        <p className="text-[11px] font-semibold tracking-[0.05em] text-ink-muted uppercase">
                            Grup Modul
                        </p>
                        <p className="mt-1.5 font-sans text-[24px] leading-none font-bold tracking-[-0.02em] text-ink tabular-nums">
                            {stats?.groups ?? groups.length}
                        </p>
                    </div>
                    <div className="bg-card px-4 py-3.5">
                        <p className="text-[11px] font-semibold tracking-[0.05em] text-ink-muted uppercase">
                            Dipakai Peran
                        </p>
                        <p className="mt-1.5 font-sans text-[24px] leading-none font-bold tracking-[-0.02em] text-success tabular-nums">
                            {stats?.used ?? 0}
                        </p>
                    </div>
                    <div className="bg-card px-4 py-3.5">
                        <p className="text-[11px] font-semibold tracking-[0.05em] text-ink-muted uppercase">
                            Belum Terpakai
                        </p>
                        <p className="mt-1.5 font-sans text-[24px] leading-none font-bold tracking-[-0.02em] text-ink-muted tabular-nums">
                            {stats?.unused ?? 0}
                        </p>
                    </div>
                </section>

                {/* Toolbar */}
                <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-3.5 shadow-card sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex flex-1 flex-col gap-2.5 sm:flex-row sm:items-center">
                        <div className="relative w-full sm:max-w-xs">
                            <Search
                                aria-hidden
                                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-subtle"
                            />
                            <Input
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                                placeholder="Cari kode izin..."
                                className="h-9 pl-9 text-sm"
                                aria-label="Cari izin"
                            />
                        </div>

                        <Select
                            value={groupTerm || 'all'}
                            onValueChange={(value) => {
                                const next = value === 'all' ? '' : value;
                                setGroupTerm(next);
                                setAppliedGroup(next);
                            }}
                        >
                            <SelectTrigger className="h-9 w-full text-sm sm:w-60">
                                <SelectValue placeholder="Semua modul" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="all">
                                    Semua modul ({stats?.total ?? permissions.total})
                                </SelectItem>
                                {groups.map((grp) => (
                                    <SelectItem key={grp.name} value={grp.name}>
                                        {getGroupMeta(grp.name).label} (
                                        {grp.count})
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>

                        {hasFilter && (
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={clearFilters}
                                className="h-9 text-xs"
                            >
                                Reset
                            </Button>
                        )}
                    </div>

                    <div
                        className="inline-flex items-center rounded-lg border border-border bg-surface-sunken p-0.5"
                        role="group"
                        aria-label="Mode tampilan izin"
                    >
                        <button
                            type="button"
                            onClick={() => setViewMode('grouped')}
                            className={cn(
                                'inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors',
                                viewMode === 'grouped'
                                    ? 'bg-card text-ink shadow-xs'
                                    : 'text-ink-muted hover:text-ink',
                            )}
                        >
                            <LayoutGrid aria-hidden className="size-3.5" />
                            Per Modul
                        </button>
                        <button
                            type="button"
                            onClick={() => setViewMode('table')}
                            className={cn(
                                'inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors',
                                viewMode === 'table'
                                    ? 'bg-card text-ink shadow-xs'
                                    : 'text-ink-muted hover:text-ink',
                            )}
                        >
                            <List aria-hidden className="size-3.5" />
                            Tabel
                        </button>
                    </div>
                </div>

                {/* Content */}
                {viewMode === 'grouped' ? (
                    groupedCatalogue.length === 0 ? (
                        <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-border bg-card px-6 py-16 text-center shadow-card">
                            <SearchX
                                aria-hidden
                                className="size-8 text-ink-subtle"
                            />
                            <p className="text-sm font-semibold text-ink">
                                Tidak ada izin yang cocok.
                            </p>
                            {hasFilter && (
                                <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={clearFilters}
                                >
                                    Bersihkan filter
                                </Button>
                            )}
                        </div>
                    ) : (
                        <div
                            className={cn(
                                'space-y-6 transition-opacity',
                                navigating && 'opacity-60',
                            )}
                        >
                            {groupedCatalogue.map((section) => (
                                <div key={section.key} className="space-y-3">
                                    <div className="flex items-baseline justify-between px-1">
                                        <div>
                                            <h3 className="text-xs font-bold tracking-wider text-ink-muted uppercase">
                                                {section.meta.label}
                                            </h3>
                                            <p className="text-xs text-ink-subtle">
                                                {section.meta.description}
                                            </p>
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                                        {section.modules.map((mod) => {
                                            const gMeta = getGroupMeta(
                                                mod.resource,
                                            );
                                            const GIcon = gMeta.icon;

                                            return (
                                                <section
                                                    key={mod.resource}
                                                    className="overflow-hidden rounded-xl border border-border bg-card shadow-card"
                                                >
                                                    <div className="flex items-center justify-between gap-3 border-b border-border bg-surface-raised/60 px-4 py-3">
                                                        <div className="flex min-w-0 items-center gap-2.5">
                                                            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-border bg-card text-brand">
                                                                <GIcon
                                                                    aria-hidden
                                                                    className="size-4"
                                                                />
                                                            </span>
                                                            <div className="min-w-0">
                                                                <div className="flex items-center gap-2">
                                                                    <h4 className="truncate text-sm font-semibold text-ink">
                                                                        {
                                                                            gMeta.label
                                                                        }
                                                                    </h4>
                                                                    <span className="rounded bg-surface-sunken px-1.5 py-0.5 font-mono text-[10px] text-ink-muted">
                                                                        {
                                                                            mod.resource
                                                                        }
                                                                    </span>
                                                                </div>
                                                                <p className="truncate text-xs text-ink-muted">
                                                                    {
                                                                        gMeta.description
                                                                    }
                                                                </p>
                                                            </div>
                                                        </div>
                                                        <span className="shrink-0 rounded-full bg-surface-sunken px-2 py-0.5 font-mono text-[11px] font-semibold text-ink-muted tabular-nums">
                                                            {mod.items.length}
                                                        </span>
                                                    </div>

                                                    <div className="divide-y divide-border/60">
                                                        {mod.items.map(
                                                            (perm) => {
                                                                const pMeta =
                                                                    getPermissionMeta(
                                                                        perm.name,
                                                                    );

                                                                return (
                                                                    <div
                                                                        key={
                                                                            perm.id
                                                                        }
                                                                        className="flex items-start justify-between gap-3 px-4 py-3"
                                                                    >
                                                                        <div className="min-w-0 flex-1 space-y-1">
                                                                            <div className="flex flex-wrap items-center gap-1.5">
                                                                                <span className="text-xs font-semibold text-ink">
                                                                                    {
                                                                                        pMeta.label
                                                                                    }
                                                                                </span>
                                                                                <span className="rounded bg-surface-sunken px-1.5 py-0.5 font-mono text-[10px] text-ink-muted">
                                                                                    {
                                                                                        perm.name
                                                                                    }
                                                                                </span>
                                                                            </div>
                                                                            <p className="text-[11px] leading-snug text-ink-muted">
                                                                                {
                                                                                    pMeta.description
                                                                                }
                                                                            </p>
                                                                            <div className="pt-1">
                                                                                <RoleUsageBadges
                                                                                    roles={
                                                                                        perm.roles
                                                                                    }
                                                                                />
                                                                            </div>
                                                                        </div>

                                                                        <PermissionRowActions
                                                                            permission={
                                                                                perm
                                                                            }
                                                                            canUpdate={
                                                                                canUpdatePermissions
                                                                            }
                                                                            canDelete={
                                                                                canDeletePermissions
                                                                            }
                                                                            onRename={() =>
                                                                                setRenameTarget(
                                                                                    perm,
                                                                                )
                                                                            }
                                                                            onDelete={() =>
                                                                                setDeleteTarget(
                                                                                    perm,
                                                                                )
                                                                            }
                                                                        />
                                                                    </div>
                                                                );
                                                            },
                                                        )}
                                                    </div>
                                                </section>
                                            );
                                        })}
                                    </div>
                                </div>
                            ))}
                        </div>
                    )
                ) : (
                    <section className="overflow-hidden rounded-xl border border-border bg-card shadow-card">
                        {permissions.data.length === 0 ? (
                            <div className="flex flex-col items-center justify-center gap-2 px-6 py-16 text-center">
                                <SearchX
                                    aria-hidden
                                    className="size-8 text-ink-subtle"
                                />
                                <p className="text-sm font-semibold text-ink">
                                    Tidak ada izin yang cocok.
                                </p>
                                {hasFilter && (
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        onClick={clearFilters}
                                    >
                                        Bersihkan filter
                                    </Button>
                                )}
                            </div>
                        ) : (
                            <div
                                className={cn(
                                    'overflow-x-auto transition-opacity',
                                    navigating && 'opacity-60',
                                )}
                            >
                                <Table>
                                    <TableHeader>
                                        <TableRow className="bg-surface-raised/60">
                                            <TableHead className="min-w-[260px]">
                                                Izin & Deskripsi
                                            </TableHead>
                                            <TableHead className="w-[180px]">
                                                Grup Modul
                                            </TableHead>
                                            <TableHead className="min-w-[240px]">
                                                Dipakai Oleh Peran
                                            </TableHead>
                                            <TableHead className="w-[80px] text-right">
                                                Aksi
                                            </TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {permissions.data.map((perm) => {
                                            const res = resourceName(perm.name);
                                            const gMeta = getGroupMeta(res);
                                            const pMeta = getPermissionMeta(
                                                perm.name,
                                            );

                                            return (
                                                <TableRow key={perm.id}>
                                                    <TableCell className="py-3 align-top">
                                                        <div className="flex flex-wrap items-center gap-1.5">
                                                            <span className="text-sm font-medium text-ink">
                                                                {pMeta.label}
                                                            </span>
                                                            <span className="rounded bg-surface-sunken px-1.5 py-0.5 font-mono text-[11px] text-ink-muted">
                                                                {perm.name}
                                                            </span>
                                                        </div>
                                                        <p className="mt-1 text-xs text-ink-muted">
                                                            {pMeta.description}
                                                        </p>
                                                    </TableCell>
                                                    <TableCell className="py-3 align-top">
                                                        <span className="inline-flex items-center rounded-md border border-border bg-surface-raised px-2 py-0.5 text-xs font-medium text-ink">
                                                            {gMeta.label}
                                                        </span>
                                                    </TableCell>
                                                    <TableCell className="py-3 align-top">
                                                        <RoleUsageBadges
                                                            roles={roleNamesOf(
                                                                perm,
                                                            )}
                                                        />
                                                    </TableCell>
                                                    <TableCell className="py-3 text-right align-top">
                                                        <PermissionRowActions
                                                            permission={perm}
                                                            canUpdate={
                                                                canUpdatePermissions
                                                            }
                                                            canDelete={
                                                                canDeletePermissions
                                                            }
                                                            onRename={() =>
                                                                setRenameTarget(
                                                                    perm,
                                                                )
                                                            }
                                                            onDelete={() =>
                                                                setDeleteTarget(
                                                                    perm,
                                                                )
                                                            }
                                                        />
                                                    </TableCell>
                                                </TableRow>
                                            );
                                        })}
                                    </TableBody>
                                </Table>
                            </div>
                        )}

                        {permissions.last_page > 1 && (
                            <div className="flex items-center justify-between border-t border-border px-4 py-3">
                                <p className="text-xs text-ink-muted tabular-nums">
                                    Menampilkan {permissions.from ?? 0}–
                                    {permissions.to ?? 0} dari{' '}
                                    {permissions.total} izin
                                </p>
                                <div className="flex items-center gap-1">
                                    {permissions.prev_page_url ? (
                                        <Button
                                            variant="outline"
                                            size="icon"
                                            className="size-8"
                                            asChild
                                        >
                                            <Link
                                                href={permissions.prev_page_url}
                                                preserveScroll
                                                aria-label="Halaman sebelumnya"
                                            >
                                                <ChevronLeft
                                                    aria-hidden
                                                    className="size-4"
                                                />
                                            </Link>
                                        </Button>
                                    ) : (
                                        <Button
                                            variant="outline"
                                            size="icon"
                                            className="size-8"
                                            disabled
                                            aria-label="Halaman sebelumnya"
                                        >
                                            <ChevronLeft
                                                aria-hidden
                                                className="size-4"
                                            />
                                        </Button>
                                    )}
                                    {permissions.next_page_url ? (
                                        <Button
                                            variant="outline"
                                            size="icon"
                                            className="size-8"
                                            asChild
                                        >
                                            <Link
                                                href={permissions.next_page_url}
                                                preserveScroll
                                                aria-label="Halaman berikutnya"
                                            >
                                                <ChevronRight
                                                    aria-hidden
                                                    className="size-4"
                                                />
                                            </Link>
                                        </Button>
                                    ) : (
                                        <Button
                                            variant="outline"
                                            size="icon"
                                            className="size-8"
                                            disabled
                                            aria-label="Halaman berikutnya"
                                        >
                                            <ChevronRight
                                                aria-hidden
                                                className="size-4"
                                            />
                                        </Button>
                                    )}
                                </div>
                            </div>
                        )}
                    </section>
                )}
            </div>

            {renameTarget && (
                <RenameDialog
                    permission={renameTarget}
                    onClose={() => setRenameTarget(null)}
                />
            )}

            {deleteTarget && (
                <DeleteDialog
                    permission={deleteTarget}
                    onClose={() => setDeleteTarget(null)}
                />
            )}
        </>
    );
}

Permissions.layout = {
    breadcrumbs: [
        { title: 'Pengaturan', href: '/settings' },
        { title: 'Peran & Izin' },
    ],
};
