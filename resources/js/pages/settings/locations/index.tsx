import type { InertiaConfig } from '@inertiajs/core';
import { Head, router, useForm } from '@inertiajs/react';
import {
    AlertCircle,
    Building2,
    CheckCircle2,
    CornerDownRight,
    MapPin,
    Pencil,
    Plus,
    Sparkles,
    Trash2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { ConfirmDialog } from '@/components/confirm-dialog';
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
import SettingsLayout from '@/layouts/settings/layout';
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
    building: 'border-indigo-200 bg-indigo-50 text-indigo-800 dark:border-indigo-500/30 dark:bg-indigo-950/50 dark:text-indigo-200',
    zone: 'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-500/30 dark:bg-sky-950/50 dark:text-sky-200',
    floor: 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-950/50 dark:text-emerald-200',
    area: 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-950/50 dark:text-amber-200',
    room: 'border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-600/40 dark:bg-slate-900 dark:text-slate-300',
};

export default function LocationsSettingsPage(props: PageProps) {
    const canCreate = Boolean(props.auth?.can?.['location.create']) || Boolean(props.auth?.isSuperAdmin);
    const canUpdate = Boolean(props.auth?.can?.['location.update']) || Boolean(props.auth?.isSuperAdmin);
    const canDelete = Boolean(props.auth?.can?.['location.delete']) || Boolean(props.auth?.isSuperAdmin);

    const [dialogOpen, setDialogOpen] = useState(false);
    const [editing, setEditing] = useState<LocationRow | null>(null);
    const [deleting, setDeleting] = useState<LocationRow | null>(null);
    const [seeding, setSeeding] = useState(false);

    const form = useForm<{
        tenant_id: string;
        parent_id: string;
        code: string;
        name: string;
        type: string;
        description: string;
        sort_order: string;
        is_active: boolean;
    }>({
        tenant_id: props.selectedTenant.id,
        parent_id: '',
        code: '',
        name: '',
        type: 'floor',
        description: '',
        sort_order: '',
        is_active: true,
    });

    const openCreate = (parent?: LocationRow) => {
        setEditing(null);
        form.clearErrors();
        form.setData({
            tenant_id: props.selectedTenant.id,
            parent_id: parent?.id ?? '',
            code: '',
            name: '',
            type: parent ? (parent.type === 'building' ? 'floor' : 'area') : 'building',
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
            type: row.type,
            description: row.description ?? '',
            sort_order: String(row.sort_order),
            is_active: row.is_active,
        });
        setDialogOpen(true);
    };

    const parentOptions = useMemo(() => {
        if (!editing) return props.locations;
        return props.locations.filter((loc) => loc.id !== editing.id);
    }, [props.locations, editing]);

    const handleSubmit = (event: React.FormEvent) => {
        event.preventDefault();
        form.transform((data) => ({
            ...data,
            parent_id: data.parent_id || null,
            code: data.code.trim() || null,
            description: data.description.trim() || null,
            sort_order: data.sort_order.trim() !== '' ? Number(data.sort_order) : undefined,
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

    return (
        <SettingsLayout>
            <Head title="Master Lokasi — Pengaturan" />

            <div className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                        <h2 className="text-base font-semibold text-ink">
                            Master Lokasi &amp; Penempatan
                        </h2>
                        <p className="mt-0.5 text-xs text-ink-muted">
                            Struktur hierarkis gedung, lantai, parkir, dan titik area untuk{' '}
                            <strong className="text-ink">{props.selectedTenant.name}</strong>.
                            Cabang tanpa master lokasi akan otomatis fallback ke input teks bebas.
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

                        {canCreate && (
                            <>
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="h-8 text-xs"
                                    disabled={seeding}
                                    onClick={handleSeedDefaults}
                                >
                                    <Sparkles className="size-3.5" aria-hidden="true" />
                                    {seeding ? 'Memuat…' : 'Muat Template Standar Mall'}
                                </Button>
                                <Button
                                    type="button"
                                    size="sm"
                                    className="h-8 text-xs"
                                    onClick={() => openCreate()}
                                >
                                    <Plus className="size-3.5" aria-hidden="true" />
                                    Tambah Lokasi
                                </Button>
                            </>
                        )}
                    </div>
                </div>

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
                        Gedung / Zona Utama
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

                {props.flash?.success && (
                    <div
                        role="status"
                        className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-success-subtle px-3.5 py-2.5 text-xs font-medium text-success"
                    >
                        <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
                        <span>{props.flash.success}</span>
                    </div>
                )}

                {props.flash?.error && (
                    <div
                        role="alert"
                        className="flex items-start gap-2 rounded-lg border border-red-200 bg-danger-subtle px-3.5 py-2.5 text-xs font-medium text-danger"
                    >
                        <AlertCircle className="mt-0.5 size-4 shrink-0" />
                        <span>{props.flash.error}</span>
                    </div>
                )}

                {/* Dense Indented Tree Table */}
                <div className="overflow-hidden rounded-xl border border-border bg-card shadow-card">
                    <Table>
                        <TableHeader>
                            <TableRow className="bg-surface-raised/70 hover:bg-surface-raised/70">
                                <TableHead className="text-[11px] font-semibold uppercase">
                                    Nama Lokasi / Hierarki
                                </TableHead>
                                <TableHead className="w-[120px] text-[11px] font-semibold uppercase">
                                    Tipe
                                </TableHead>
                                <TableHead className="w-[100px] text-[11px] font-semibold uppercase">
                                    Kode
                                </TableHead>
                                <TableHead className="w-[90px] text-center text-[11px] font-semibold uppercase">
                                    WO
                                </TableHead>
                                <TableHead className="w-[90px] text-center text-[11px] font-semibold uppercase">
                                    Status
                                </TableHead>
                                {(canCreate || canUpdate || canDelete) && (
                                    <TableHead className="w-[170px] text-right text-[11px] font-semibold uppercase">
                                        Aksi
                                    </TableHead>
                                )}
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {props.locations.length === 0 ? (
                                <TableRow>
                                    <TableCell
                                        colSpan={canCreate || canUpdate || canDelete ? 6 : 5}
                                        className="py-12 text-center"
                                    >
                                        <MapPin
                                            className="mx-auto size-8 text-ink-subtle/60"
                                            aria-hidden="true"
                                        />
                                        <p className="mt-2 text-sm font-medium text-ink">
                                            Belum ada master lokasi pada cabang ini
                                        </p>
                                        <p className="mt-0.5 text-xs text-ink-muted">
                                            Klik <strong>Muat Template Standar Mall</strong> untuk membuat
                                            DM1, DM2 (GF–P4, Mezanine, Rooftop), dan Area Parkir secara otomatis.
                                        </p>
                                    </TableCell>
                                </TableRow>
                            ) : (
                                props.locations.map((row) => (
                                    <TableRow
                                        key={row.id}
                                        className={cn(
                                            'hover:bg-surface-raised/40',
                                            !row.is_active && 'opacity-60',
                                        )}
                                    >
                                        <TableCell className="py-2">
                                            <div
                                                className="flex items-center gap-1.5"
                                                style={{
                                                    paddingLeft: `${Math.min(row.depth, 4) * 20}px`,
                                                }}
                                            >
                                                {row.depth > 0 ? (
                                                    <CornerDownRight
                                                        className="size-3.5 shrink-0 text-ink-subtle"
                                                        aria-hidden="true"
                                                    />
                                                ) : (
                                                    <Building2
                                                        className="size-3.5 shrink-0 text-brand"
                                                        aria-hidden="true"
                                                    />
                                                )}
                                                <div className="min-w-0">
                                                    <p
                                                        className={cn(
                                                            'truncate text-xs',
                                                            row.depth === 0
                                                                ? 'font-semibold text-ink'
                                                                : 'font-medium text-ink',
                                                        )}
                                                    >
                                                        {row.name}
                                                    </p>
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
                                        </TableCell>
                                        {(canCreate || canUpdate || canDelete) && (
                                            <TableCell className="py-2 text-right whitespace-nowrap">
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
                                ))
                            )}
                        </TableBody>
                    </Table>
                </div>
            </div>

            <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>
                            {editing ? `Edit Lokasi: ${editing.name}` : 'Tambah Lokasi Baru'}
                        </DialogTitle>
                        <DialogDescription>
                            Atur hierarki lokasi fisik untuk memudahkan pelaporan &amp; filter Work Order.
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
                                    form.setData('parent_id', v === '__root__' ? '' : v)
                                }
                            >
                                <SelectTrigger id="loc-parent" className="h-8 text-xs">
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
                                <p className="text-xs text-danger">{form.errors.parent_id}</p>
                            )}
                        </div>

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div className="space-y-1">
                                <Label htmlFor="loc-name" className="text-xs">
                                    Nama Lokasi <span className="text-danger">*</span>
                                </Label>
                                <Input
                                    id="loc-name"
                                    required
                                    maxLength={120}
                                    placeholder="mis. P2, Parkir Timur, Rooftop DM1"
                                    value={form.data.name}
                                    onChange={(e) => form.setData('name', e.target.value)}
                                    className="h-8 text-xs"
                                />
                                {form.errors.name && (
                                    <p className="text-xs text-danger">{form.errors.name}</p>
                                )}
                            </div>
                            <div className="space-y-1">
                                <Label htmlFor="loc-type" className="text-xs">
                                    Tipe Lokasi <span className="text-danger">*</span>
                                </Label>
                                <Select
                                    value={form.data.type}
                                    onValueChange={(v) => form.setData('type', v)}
                                >
                                    <SelectTrigger id="loc-type" className="h-8 text-xs">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {props.typeOptions.map((opt) => (
                                            <SelectItem key={opt.value} value={opt.value}>
                                                {opt.label}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div className="space-y-1">
                                <Label htmlFor="loc-code" className="text-xs">
                                    Kode (opsional)
                                </Label>
                                <Input
                                    id="loc-code"
                                    maxLength={40}
                                    placeholder="mis. DM1-P2"
                                    value={form.data.code}
                                    onChange={(e) => form.setData('code', e.target.value)}
                                    className="h-8 font-mono text-xs"
                                />
                            </div>
                            <div className="space-y-1">
                                <Label htmlFor="loc-sort" className="text-xs">
                                    Urutan Tampil
                                </Label>
                                <Input
                                    id="loc-sort"
                                    type="number"
                                    min={0}
                                    placeholder="Otomatis"
                                    value={form.data.sort_order}
                                    onChange={(e) => form.setData('sort_order', e.target.value)}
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
                                onChange={(e) => form.setData('description', e.target.value)}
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
                            <span>Lokasi aktif dan dapat dipilih pada Work Order</span>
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
                                {editing ? 'Simpan Perubahan' : 'Tambah Lokasi'}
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
        </SettingsLayout>
    );
}
