import { Head, router, useForm, usePage } from '@inertiajs/react';
import type { InertiaConfig } from '@inertiajs/core';
import { Pencil, Plus, Trash2, Wrench } from 'lucide-react';
import { useState } from 'react';
import WorkTypeController from '@/actions/App/Http/Controllers/Settings/WorkTypeController';
import { EmptyState } from '@/components/enterprise/empty-state';
import {
    RegisterCard,
    RegisterToolbar,
} from '@/components/enterprise/register-card';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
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
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table';
import { cn } from '@/lib/utils';

type WorkTypeRow = {
    id: string;
    code: string;
    name: string;
    description: string | null;
    sort_order: number;
    is_other: boolean;
    is_active: boolean;
    work_orders_count: number;
};

type PageProps = InertiaConfig['sharedPageProps'] & {
    workTypes: WorkTypeRow[];
    flash?: { success?: string | null; error?: string | null };
};

export default function WorkTypesSettings({ workTypes }: PageProps) {
    const page = usePage<PageProps>();
    const { auth, flash } = page.props;
    const canCreate = Boolean(auth?.can?.['work-type.create']);
    const canUpdate = Boolean(auth?.can?.['work-type.update']);
    const canDelete = Boolean(auth?.can?.['work-type.delete']);

    const [dialogOpen, setDialogOpen] = useState(false);
    const [editing, setEditing] = useState<WorkTypeRow | null>(null);
    const [deleteTarget, setDeleteTarget] = useState<WorkTypeRow | null>(null);

    const form = useForm<{
        name: string;
        code: string;
        description: string;
        sort_order: number;
        is_other: boolean;
        is_active: boolean;
    }>({
        name: '',
        code: '',
        description: '',
        sort_order: 70,
        is_other: false,
        is_active: true,
    });

    const openCreate = () => {
        setEditing(null);
        form.setData({
            name: '',
            code: '',
            description: '',
            sort_order:
                (workTypes.reduce(
                    (max, row) => Math.max(max, row.sort_order),
                    0,
                ) || 0) + 10,
            is_other: false,
            is_active: true,
        });
        form.clearErrors();
        setDialogOpen(true);
    };

    const openEdit = (row: WorkTypeRow) => {
        setEditing(row);
        form.setData({
            name: row.name,
            code: row.code,
            description: row.description ?? '',
            sort_order: row.sort_order,
            is_other: row.is_other,
            is_active: row.is_active,
        });
        form.clearErrors();
        setDialogOpen(true);
    };

    const submitForm = (event: React.FormEvent) => {
        event.preventDefault();

        if (editing) {
            form.patch(WorkTypeController.update({ workType: editing.id }).url, {
                preserveScroll: true,
                onSuccess: () => setDialogOpen(false),
            });
        } else {
            form.post(WorkTypeController.store().url, {
                preserveScroll: true,
                onSuccess: () => setDialogOpen(false),
            });
        }
    };

    const toggleActive = (row: WorkTypeRow) => {
        router.patch(
            WorkTypeController.update({ workType: row.id }).url,
            {
                name: row.name,
                code: row.code,
                description: row.description ?? '',
                sort_order: row.sort_order,
                is_other: row.is_other,
                is_active: !row.is_active,
            },
            { preserveScroll: true },
        );
    };

    const confirmDelete = () => {
        if (!deleteTarget) return;
        router.delete(
            WorkTypeController.destroy({ workType: deleteTarget.id }).url,
            {
                preserveScroll: true,
                onSuccess: () => setDeleteTarget(null),
            },
        );
    };

    return (
        <>
            <Head title="Master Jenis Pekerjaan" />

            <div className="space-y-4">
                {flash?.success && (
                    <Alert className="border-success/30 bg-success-subtle text-success">
                        <AlertDescription>{flash.success}</AlertDescription>
                    </Alert>
                )}
                {flash?.error && (
                    <Alert className="border-danger/30 bg-danger-subtle text-danger">
                        <AlertDescription>{flash.error}</AlertDescription>
                    </Alert>
                )}

                <RegisterCard>
                    <RegisterToolbar>
                        <div className="min-w-0">
                            <h2 className="text-sm font-semibold text-ink">
                                Master Jenis Pekerjaan Work Order
                            </h2>
                            <p className="text-xs text-ink-muted">
                                Daftar global yang tampil pada form pengajuan
                                Work Order di seluruh Unit Bisnis.
                            </p>
                        </div>

                        {canCreate && (
                            <Button
                                type="button"
                                size="sm"
                                onClick={openCreate}
                            >
                                <Plus className="mr-1.5 size-4" />
                                Tambah Jenis Pekerjaan
                            </Button>
                        )}
                    </RegisterToolbar>

                    {workTypes.length === 0 ? (
                        <EmptyState
                            icon={Wrench}
                            title="Belum ada jenis pekerjaan"
                            description="Tambahkan master jenis pekerjaan agar pembuat Work Order dapat memilih kategori pekerjaan dengan seragam."
                        />
                    ) : (
                        <div className="overflow-x-auto">
                            <Table>
                                <TableHeader>
                                    <TableRow className="bg-surface-raised/60 hover:bg-surface-raised/60">
                                        <TableHead className="w-16 text-center">
                                            Urutan
                                        </TableHead>
                                        <TableHead>Jenis Pekerjaan</TableHead>
                                        <TableHead className="hidden md:table-cell">
                                            Keterangan
                                        </TableHead>
                                        <TableHead>Mode Input</TableHead>
                                        <TableHead className="text-center">
                                            Dipakai WO
                                        </TableHead>
                                        <TableHead>Status</TableHead>
                                        {(canUpdate || canDelete) && (
                                            <TableHead className="text-right">
                                                Aksi
                                            </TableHead>
                                        )}
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {workTypes.map((row) => (
                                        <TableRow
                                            key={row.id}
                                            className={cn(
                                                !row.is_active && 'opacity-65',
                                            )}
                                        >
                                            <TableCell className="text-center font-mono text-xs text-ink-muted tabular-nums">
                                                {row.sort_order}
                                            </TableCell>
                                            <TableCell>
                                                <div className="font-medium text-ink">
                                                    {row.name}
                                                </div>
                                                <div className="font-mono text-[11px] text-ink-subtle">
                                                    {row.code}
                                                </div>
                                            </TableCell>
                                            <TableCell className="hidden max-w-xs text-xs text-ink-muted md:table-cell">
                                                {row.description || '—'}
                                            </TableCell>
                                            <TableCell>
                                                {row.is_other ? (
                                                    <Badge
                                                        variant="outline"
                                                        className="border-warning/30 bg-warning-subtle text-[11px] text-warning"
                                                    >
                                                        Teks Bebas (Lain-lain)
                                                    </Badge>
                                                ) : (
                                                    <span className="text-xs text-ink-muted">
                                                        Pilihan Standar
                                                    </span>
                                                )}
                                            </TableCell>
                                            <TableCell className="text-center font-mono text-xs tabular-nums">
                                                {row.work_orders_count}
                                            </TableCell>
                                            <TableCell>
                                                <button
                                                    type="button"
                                                    disabled={!canUpdate}
                                                    onClick={() =>
                                                        toggleActive(row)
                                                    }
                                                    className={cn(
                                                        'inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors',
                                                        canUpdate &&
                                                            'cursor-pointer hover:opacity-80',
                                                        row.is_active
                                                            ? 'border-success/30 bg-success-subtle text-success'
                                                            : 'border-border bg-surface-sunken text-ink-muted',
                                                    )}
                                                >
                                                    {row.is_active
                                                        ? 'Aktif'
                                                        : 'Nonaktif'}
                                                </button>
                                            </TableCell>
                                            {(canUpdate || canDelete) && (
                                                <TableCell className="text-right">
                                                    <div className="inline-flex items-center justify-end gap-1">
                                                        {canUpdate && (
                                                            <Button
                                                                type="button"
                                                                size="icon"
                                                                variant="ghost"
                                                                aria-label={`Ubah ${row.name}`}
                                                                onClick={() =>
                                                                    openEdit(
                                                                        row,
                                                                    )
                                                                }
                                                            >
                                                                <Pencil className="size-3.5" />
                                                            </Button>
                                                        )}
                                                        {canDelete && (
                                                            <Button
                                                                type="button"
                                                                size="icon"
                                                                variant="ghost"
                                                                aria-label={`Hapus ${row.name}`}
                                                                disabled={
                                                                    row.work_orders_count >
                                                                    0
                                                                }
                                                                title={
                                                                    row.work_orders_count >
                                                                    0
                                                                        ? 'Sudah digunakan pada WO — nonaktifkan saja.'
                                                                        : 'Hapus jenis pekerjaan'
                                                                }
                                                                onClick={() =>
                                                                    setDeleteTarget(
                                                                        row,
                                                                    )
                                                                }
                                                                className="text-danger hover:text-danger"
                                                            >
                                                                <Trash2 className="size-3.5" />
                                                            </Button>
                                                        )}
                                                    </div>
                                                </TableCell>
                                            )}
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </div>
                    )}
                </RegisterCard>
            </div>

            {/* Tambah / Edit Dialog */}
            <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>
                            {editing
                                ? `Ubah — ${editing.name}`
                                : 'Tambah Jenis Pekerjaan'}
                        </DialogTitle>
                        <DialogDescription>
                            Perubahan langsung berlaku di formulir Work Order
                            seluruh Unit Bisnis.
                        </DialogDescription>
                    </DialogHeader>

                    <form onSubmit={submitForm} className="space-y-4">
                        <div className="space-y-1.5">
                            <Label htmlFor="wt-name">
                                Nama Jenis Pekerjaan{' '}
                                <span className="text-danger">*</span>
                            </Label>
                            <Input
                                id="wt-name"
                                required
                                placeholder="mis. Sipil / Plumbing"
                                value={form.data.name}
                                onChange={(e) =>
                                    form.setData('name', e.target.value)
                                }
                                aria-invalid={Boolean(form.errors.name)}
                            />
                            {form.errors.name && (
                                <p className="text-xs text-danger">
                                    {form.errors.name}
                                </p>
                            )}
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <div className="space-y-1.5">
                                <Label htmlFor="wt-code">Kode (opsional)</Label>
                                <Input
                                    id="wt-code"
                                    placeholder="otomatis_dari_nama"
                                    value={form.data.code}
                                    onChange={(e) =>
                                        form.setData('code', e.target.value)
                                    }
                                    aria-invalid={Boolean(form.errors.code)}
                                    className="font-mono text-xs"
                                />
                                {form.errors.code && (
                                    <p className="text-xs text-danger">
                                        {form.errors.code}
                                    </p>
                                )}
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="wt-order">Urutan Tampil</Label>
                                <Input
                                    id="wt-order"
                                    type="number"
                                    min={0}
                                    max={9999}
                                    value={form.data.sort_order}
                                    onChange={(e) =>
                                        form.setData(
                                            'sort_order',
                                            Number(e.target.value) || 0,
                                        )
                                    }
                                />
                            </div>
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="wt-desc">
                                Keterangan (opsional)
                            </Label>
                            <Input
                                id="wt-desc"
                                placeholder="Penjelasan singkat lingkup pekerjaan"
                                value={form.data.description}
                                onChange={(e) =>
                                    form.setData('description', e.target.value)
                                }
                            />
                        </div>

                        <div className="space-y-2.5 rounded-lg border border-border bg-surface-raised/60 p-3">
                            <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-ink">
                                <Checkbox
                                    checked={form.data.is_other}
                                    onCheckedChange={(val) =>
                                        form.setData('is_other', Boolean(val))
                                    }
                                />
                                Memunculkan input teks bebas saat dipilih
                                (mode "Lain-lain")
                            </label>
                            <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-ink">
                                <Checkbox
                                    checked={form.data.is_active}
                                    onCheckedChange={(val) =>
                                        form.setData('is_active', Boolean(val))
                                    }
                                />
                                Aktif dan tampil di formulir pengajuan WO
                            </label>
                        </div>

                        <DialogFooter>
                            <Button
                                type="button"
                                variant="secondary"
                                onClick={() => setDialogOpen(false)}
                            >
                                Batal
                            </Button>
                            <Button type="submit" disabled={form.processing}>
                                {editing ? 'Simpan Perubahan' : 'Tambahkan'}
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            {/* Konfirmasi Hapus */}
            <Dialog
                open={deleteTarget !== null}
                onOpenChange={(open) => !open && setDeleteTarget(null)}
            >
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Hapus Jenis Pekerjaan?</DialogTitle>
                        <DialogDescription>
                            Jenis pekerjaan{' '}
                            <span className="font-semibold text-ink">
                                {deleteTarget?.name}
                            </span>{' '}
                            akan dihapus permanen.
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                        <Button
                            type="button"
                            variant="secondary"
                            onClick={() => setDeleteTarget(null)}
                        >
                            Batal
                        </Button>
                        <Button
                            type="button"
                            variant="destructive"
                            onClick={confirmDelete}
                        >
                            Hapus
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}
