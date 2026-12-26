import type { InertiaConfig } from '@inertiajs/core';
import { Head, Link, router, useForm } from '@inertiajs/react';
import {
    AlertCircle,
    ArrowUpRight,
    Check,
    CheckCircle2,
    Clock,
    PauseCircle,
    Search,
    X,
} from 'lucide-react';
import { useState } from 'react';
import { CategoryBadge } from '@/components/category-badge';
import { Button } from '@/components/ui/button';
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
import { Textarea } from '@/components/ui/textarea';
import { ApprovalTabsHeader } from '@/components/work-orders/approval-tabs-header';
import { useRequiredTenant } from '@/lib/tenant';
import { cn } from '@/lib/utils';
import { show as showWorkOrder } from '@/routes/work-orders';

type HoldApprovalItem = {
    id: string;
    work_order_id: string;
    nomor_wo: string;
    work_order_title: string;
    work_order_category: 'normal' | 'accident' | 'owner';
    target_unit_label: string | null;
    category: string;
    category_label: string;
    reason: string;
    material_name: string | null;
    material_qty: string | null;
    pr_po_number: string | null;
    vendor_name: string | null;
    eta_date: string | null;
    notified_department_name: string | null;
    blocking_nomor_wo: string | null;
    has_prerequisite_payload: boolean;
    prerequisite_title: string | null;
    created_by_name: string | null;
    created_at: string | null;
};

type PageProps = InertiaConfig['sharedPageProps'] & {
    flash?: { success?: string | null; error?: string | null };
    holds: HoldApprovalItem[];
    summary: {
        total: number;
        waitingMaterial: number;
        waitingOtherDept: number;
        waitingVendor: number;
    };
    filters: {
        search: string;
        category: string;
    };
};

const CATEGORY_FILTERS: { key: string; label: string }[] = [
    { key: '', label: 'Semua' },
    { key: 'waiting_material', label: 'Barang / Purchasing' },
    { key: 'waiting_other_dept', label: 'Dept Lain' },
    { key: 'waiting_vendor', label: 'Vendor' },
    { key: 'waiting_access_other', label: 'Akses / Lainnya' },
];

export default function HoldApprovalsPage(props: PageProps) {
    const tenant = useRequiredTenant('work-orders.hold-approvals');
    const [search, setSearch] = useState(props.filters.search ?? '');
    const [approving, setApproving] = useState<HoldApprovalItem | null>(null);
    const [rejecting, setRejecting] = useState<HoldApprovalItem | null>(null);

    const approveForm = useForm({ decision_notes: '' });
    const rejectForm = useForm({ reason: '' });

    const applyFilter = (nextSearch: string, nextCategory: string) => {
        router.get(
            `/${tenant}/work-orders/hold-approvals`,
            {
                ...(nextSearch.trim() !== '' ? { search: nextSearch.trim() } : {}),
                ...(nextCategory !== '' ? { category: nextCategory } : {}),
            },
            { preserveState: true, preserveScroll: true, replace: true },
        );
    };

    return (
        <>
            <Head title="Persetujuan Kendala WO" />

            <div className="space-y-4">
                <ApprovalTabsHeader
                    activeTab="holds"
                    meta={
                        <>
                            <span>
                                Total:{' '}
                                <strong className="font-mono text-ink tabular-nums">
                                    {props.summary.total}
                                </strong>
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                                Material:{' '}
                                <strong className="font-mono text-amber-700 tabular-nums dark:text-amber-300">
                                    {props.summary.waitingMaterial}
                                </strong>
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                                Dept Lain:{' '}
                                <strong className="font-mono text-info tabular-nums">
                                    {props.summary.waitingOtherDept}
                                </strong>
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                                Vendor:{' '}
                                <strong className="font-mono text-ink tabular-nums">
                                    {props.summary.waitingVendor}
                                </strong>
                            </span>
                        </>
                    }
                />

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

                {/* Filter Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-border bg-card p-3 shadow-card">
                    <form
                        className="flex flex-1 items-center gap-2 sm:max-w-sm"
                        onSubmit={(e) => {
                            e.preventDefault();
                            applyFilter(search, props.filters.category);
                        }}
                    >
                        <div className="relative flex-1">
                            <Search
                                className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-ink-subtle"
                                aria-hidden="true"
                            />
                            <Input
                                type="search"
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                placeholder="Cari nomor WO, judul, alasan, atau pengaju..."
                                className="h-8 pl-8 text-xs"
                            />
                        </div>
                        <Button type="submit" size="sm" variant="outline" className="h-8 text-xs">
                            Cari
                        </Button>
                    </form>

                    <div className="flex flex-wrap items-center gap-1">
                        {CATEGORY_FILTERS.map((cat) => {
                            const active = props.filters.category === cat.key;
                            return (
                                <button
                                    key={cat.key || 'all'}
                                    type="button"
                                    onClick={() => applyFilter(search, cat.key)}
                                    className={cn(
                                        'cursor-pointer rounded-md border px-2.5 py-1 text-xs font-medium transition-colors',
                                        active
                                            ? 'border-brand bg-brand-soft font-semibold text-brand-deep dark:text-brand-strong'
                                            : 'border-border bg-card text-ink-muted hover:bg-surface-raised hover:text-ink',
                                    )}
                                >
                                    {cat.label}
                                </button>
                            );
                        })}
                    </div>
                </div>

                {/* Dense Enterprise Table */}
                <div className="overflow-hidden rounded-xl border border-border bg-card shadow-card">
                    <Table>
                        <TableHeader>
                            <TableRow className="bg-surface-raised/70 hover:bg-surface-raised/70">
                                <TableHead className="text-[11px] font-semibold uppercase">
                                    Work Order
                                </TableHead>
                                <TableHead className="text-[11px] font-semibold uppercase">
                                    Kendala &amp; Detail
                                </TableHead>
                                <TableHead className="text-[11px] font-semibold uppercase">
                                    Pengaju
                                </TableHead>
                                <TableHead className="text-[11px] font-semibold uppercase">
                                    ETA
                                </TableHead>
                                <TableHead className="text-right text-[11px] font-semibold uppercase">
                                    Keputusan GM
                                </TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {props.holds.length === 0 ? (
                                <TableRow>
                                    <TableCell colSpan={5} className="py-12 text-center">
                                        <PauseCircle
                                            className="mx-auto size-8 text-ink-subtle/60"
                                            aria-hidden="true"
                                        />
                                        <p className="mt-2 text-sm font-medium text-ink">
                                            Tidak ada pengajuan kendala yang menunggu
                                        </p>
                                        <p className="mt-0.5 text-xs text-ink-muted">
                                            Semua pengajuan On-Hold telah diputuskan.
                                        </p>
                                    </TableCell>
                                </TableRow>
                            ) : (
                                props.holds.map((item) => (
                                    <TableRow key={item.id} className="align-top hover:bg-surface-raised/40">
                                        <TableCell className="min-w-[220px] py-2.5">
                                            <div className="flex flex-wrap items-center gap-1.5">
                                                <Link
                                                    href={showWorkOrder({
                                                        tenant,
                                                        workOrder: item.work_order_id,
                                                    })}
                                                    className="inline-flex items-center gap-0.5 font-mono text-xs font-semibold text-brand-deep hover:underline dark:text-brand-strong"
                                                >
                                                    {item.nomor_wo}
                                                    <ArrowUpRight className="size-3" />
                                                </Link>
                                                <CategoryBadge
                                                    category={item.work_order_category}
                                                />
                                            </div>
                                            <p className="mt-0.5 text-xs font-medium text-ink">
                                                {item.work_order_title}
                                            </p>
                                            {item.target_unit_label && (
                                                <p className="text-[11px] text-ink-subtle">
                                                    {item.target_unit_label}
                                                </p>
                                            )}
                                        </TableCell>

                                        <TableCell className="max-w-[360px] py-2.5">
                                            <span className="inline-flex items-center gap-1 rounded border border-orange-300 bg-orange-50 px-1.5 py-0.5 text-[10px] font-semibold text-orange-800 dark:border-orange-500/40 dark:bg-orange-950/40 dark:text-orange-200">
                                                <Clock className="size-2.5" />
                                                {item.category_label}
                                            </span>
                                            <p className="mt-1 text-xs leading-snug text-ink">
                                                {item.reason}
                                            </p>
                                            <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-ink-muted">
                                                {item.material_name && (
                                                    <span>
                                                        Barang: <strong className="text-ink">{item.material_name}</strong>
                                                        {item.material_qty ? ` (${item.material_qty})` : ''}
                                                    </span>
                                                )}
                                                {item.pr_po_number && (
                                                    <span className="font-mono">PR/PO: {item.pr_po_number}</span>
                                                )}
                                                {item.vendor_name && <span>Vendor: {item.vendor_name}</span>}
                                                {item.blocking_nomor_wo && (
                                                    <span className="font-mono">Menunggu: {item.blocking_nomor_wo}</span>
                                                )}
                                                {item.has_prerequisite_payload && item.prerequisite_title && (
                                                    <span>WO Prasyarat: {item.prerequisite_title}</span>
                                                )}
                                            </div>
                                        </TableCell>

                                        <TableCell className="py-2.5 whitespace-nowrap">
                                            <p className="text-xs font-medium text-ink">
                                                {item.created_by_name ?? '—'}
                                            </p>
                                            {item.created_at && (
                                                <p className="text-[11px] text-ink-subtle tabular-nums">
                                                    {new Date(item.created_at).toLocaleDateString('id-ID', {
                                                        day: '2-digit',
                                                        month: 'short',
                                                        year: 'numeric',
                                                    })}
                                                </p>
                                            )}
                                        </TableCell>

                                        <TableCell className="py-2.5 whitespace-nowrap font-mono text-xs text-ink-muted tabular-nums">
                                            {item.eta_date
                                                ? new Date(item.eta_date).toLocaleDateString('id-ID', {
                                                      day: '2-digit',
                                                      month: 'short',
                                                      year: 'numeric',
                                                  })
                                                : '—'}
                                        </TableCell>

                                        <TableCell className="py-2.5 text-right whitespace-nowrap">
                                            <div className="inline-flex items-center gap-1.5">
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    variant="outline"
                                                    className="h-7 border-danger/40 px-2.5 text-xs text-danger hover:bg-danger-subtle"
                                                    onClick={() => {
                                                        rejectForm.reset();
                                                        setRejecting(item);
                                                    }}
                                                >
                                                    <X className="size-3.5" />
                                                    Tolak
                                                </Button>
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    className="h-7 bg-emerald-700 px-2.5 text-xs text-white hover:bg-emerald-800"
                                                    onClick={() => {
                                                        approveForm.reset();
                                                        setApproving(item);
                                                    }}
                                                >
                                                    <Check className="size-3.5" />
                                                    Setujui
                                                </Button>
                                            </div>
                                        </TableCell>
                                    </TableRow>
                                ))
                            )}
                        </TableBody>
                    </Table>
                </div>
            </div>

            <Dialog
                open={approving !== null}
                onOpenChange={(open) => {
                    if (!open) setApproving(null);
                }}
            >
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>
                            Setujui Kendala {approving?.nomor_wo}
                        </DialogTitle>
                        <DialogDescription>
                            WO akan masuk status Tertunda dan jam SLA dibekukan. Notifikasi
                            Purchasing maupun pembuatan WO prasyarat (jika ada) otomatis
                            dijalankan sekarang.
                        </DialogDescription>
                    </DialogHeader>
                    <form
                        className="space-y-3.5"
                        onSubmit={(e) => {
                            e.preventDefault();
                            if (!approving) return;
                            approveForm.post(
                                `/${tenant}/work-orders/${approving.work_order_id}/holds/${approving.id}/approve`,
                                {
                                    preserveScroll: true,
                                    onSuccess: () => {
                                        approveForm.reset();
                                        setApproving(null);
                                    },
                                },
                            );
                        }}
                    >
                        <div className="space-y-1.5">
                            <Label htmlFor="inbox-approve-notes" className="text-xs">
                                Catatan GM (opsional)
                            </Label>
                            <Textarea
                                id="inbox-approve-notes"
                                rows={3}
                                placeholder="Arahan atau catatan persetujuan..."
                                value={approveForm.data.decision_notes}
                                onChange={(e) =>
                                    approveForm.setData('decision_notes', e.target.value)
                                }
                                className="text-xs"
                            />
                        </div>
                        <DialogFooter>
                            <Button
                                type="button"
                                variant="secondary"
                                onClick={() => setApproving(null)}
                            >
                                Batal
                            </Button>
                            <Button
                                type="submit"
                                disabled={approveForm.processing}
                                className="bg-emerald-700 text-white hover:bg-emerald-800"
                            >
                                Konfirmasi Setujui
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            <Dialog
                open={rejecting !== null}
                onOpenChange={(open) => {
                    if (!open) setRejecting(null);
                }}
            >
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>
                            Tolak Kendala {rejecting?.nomor_wo}
                        </DialogTitle>
                        <DialogDescription>
                            Alasan wajib diisi. WO tetap aktif dan jam SLA terus berjalan.
                        </DialogDescription>
                    </DialogHeader>
                    <form
                        className="space-y-3.5"
                        onSubmit={(e) => {
                            e.preventDefault();
                            if (!rejecting) return;
                            rejectForm.post(
                                `/${tenant}/work-orders/${rejecting.work_order_id}/holds/${rejecting.id}/reject`,
                                {
                                    preserveScroll: true,
                                    onSuccess: () => {
                                        rejectForm.reset();
                                        setRejecting(null);
                                    },
                                },
                            );
                        }}
                    >
                        <div className="space-y-1.5">
                            <Label htmlFor="inbox-reject-reason" className="text-xs">
                                Alasan Penolakan
                            </Label>
                            <Textarea
                                id="inbox-reject-reason"
                                rows={3}
                                required
                                placeholder="Tuliskan alasan penolakan kendala..."
                                value={rejectForm.data.reason}
                                onChange={(e) => rejectForm.setData('reason', e.target.value)}
                                className="text-xs"
                            />
                            {rejectForm.errors.reason && (
                                <p className="text-xs text-danger">{rejectForm.errors.reason}</p>
                            )}
                        </div>
                        <DialogFooter>
                            <Button
                                type="button"
                                variant="secondary"
                                onClick={() => setRejecting(null)}
                            >
                                Batal
                            </Button>
                            <Button
                                type="submit"
                                variant="destructive"
                                disabled={rejectForm.processing}
                            >
                                Tolak Kendala
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>
        </>
    );
}
