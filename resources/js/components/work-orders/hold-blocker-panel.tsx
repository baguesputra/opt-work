import { Link, router, useForm } from '@inertiajs/react';
import {
    AlertTriangle,
    Building2,
    Check,
    ChevronDown,
    ChevronUp,
    Clock,
    ExternalLink,
    PauseCircle,
    Play,
    ShoppingBag,
    TimerOff,
    Truck,
    X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { StatusBadge, type WoStatus } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { DatePicker } from '@/components/ui/date-picker';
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
import { Textarea } from '@/components/ui/textarea';
import {
    WorkOrderTargetPicker,
    type TargetBranchOption,
} from '@/components/work-orders/work-order-target-fields';
import { formatMinutesCompact } from '@/components/work-orders/shift-work-log-section';
import { cn } from '@/lib/utils';
import {
    blockingCandidates as fetchBlockingCandidates,
    show as showWorkOrder,
} from '@/routes/work-orders';
import {
    resume as resumeHoldRoute,
    store as storeHoldRoute,
} from '@/routes/work-orders/holds';

export type HoldView = {
    id: string;
    category: 'waiting_material' | 'waiting_other_dept' | 'waiting_vendor' | 'waiting_access_other' | string;
    category_label: string;
    approval_status?: 'pending_gm' | 'approved' | 'rejected' | string;
    approved_by_name?: string | null;
    decided_at?: string | null;
    decision_notes?: string | null;
    has_prerequisite_payload?: boolean;
    prerequisite_title?: string | null;
    reason: string;
    material_name: string | null;
    material_qty: string | null;
    pr_po_number: string | null;
    vendor_name: string | null;
    notified_department_name: string | null;
    blocking_work_order: {
        id: string;
        nomor_wo: string;
        title: string;
        status: WoStatus;
        target_unit_label: string | null;
        target_tenant_name: string | null;
    } | null;
    eta_date: string | null;
    started_at: string | null;
    resolved_at: string | null;
    duration_minutes: number;
    sla_business_days_shifted: number;
    resolution_notes: string | null;
    created_by_name: string | null;
    resolved_by_name: string | null;
};

export type PurchasingDeptOption = {
    id: string;
    nama_department: string;
    is_purchasing: boolean;
};

type CandidateItem = {
    id: string;
    nomor_wo: string;
    title: string;
    status: WoStatus;
    target_unit_label: string | null;
};

export function PendingHoldBanner({
    hold,
    workOrderId,
    tenant,
    canDecide,
    canCancel,
}: {
    hold: HoldView;
    workOrderId: string;
    tenant: string;
    canDecide: boolean;
    canCancel: boolean;
}) {
    const [approveOpen, setApproveOpen] = useState(false);
    const [rejectOpen, setRejectOpen] = useState(false);
    const [cancelling, setCancelling] = useState(false);

    const approveForm = useForm({ decision_notes: '' });
    const rejectForm = useForm({ reason: '' });

    return (
        <>
            <section
                role="status"
                className="space-y-3 rounded-xl border border-orange-300 bg-orange-50/90 p-4 shadow-card dark:border-orange-500/40 dark:bg-orange-950/30 sm:p-5"
            >
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                        <Clock
                            aria-hidden="true"
                            className="mt-0.5 size-5 shrink-0 text-orange-700 dark:text-orange-300"
                        />
                        <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-semibold text-orange-950 dark:text-orange-100">
                                    Menunggu Persetujuan GM — Kendala {hold.category_label}
                                </span>
                                <span className="inline-flex items-center gap-1 rounded border border-orange-300 bg-card px-2 py-0.5 text-[11px] font-semibold text-orange-800 dark:border-orange-500/40 dark:text-orange-200">
                                    SLA Tetap Berjalan
                                </span>
                                {hold.eta_date && (
                                    <span className="rounded bg-card px-2 py-0.5 font-mono text-[11px] text-ink-muted tabular-nums">
                                        ETA{' '}
                                        {new Date(hold.eta_date).toLocaleDateString('id-ID', {
                                            day: '2-digit',
                                            month: 'short',
                                            year: 'numeric',
                                        })}
                                    </span>
                                )}
                            </div>
                            <p className="text-xs leading-relaxed text-orange-900/90 dark:text-orange-100/90">
                                {hold.reason}
                            </p>
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-ink-muted">
                                {hold.material_name && (
                                    <span>
                                        Barang:{' '}
                                        <strong className="text-ink">
                                            {hold.material_name}
                                            {hold.material_qty ? ` (${hold.material_qty})` : ''}
                                        </strong>
                                    </span>
                                )}
                                {hold.pr_po_number && (
                                    <span>
                                        PR/PO:{' '}
                                        <strong className="font-mono text-ink">
                                            {hold.pr_po_number}
                                        </strong>
                                    </span>
                                )}
                                {hold.vendor_name && (
                                    <span>
                                        Vendor: <strong className="text-ink">{hold.vendor_name}</strong>
                                    </span>
                                )}
                                {hold.has_prerequisite_payload && hold.prerequisite_title && (
                                    <span>
                                        WO Prasyarat (ditunda):{' '}
                                        <strong className="text-ink">{hold.prerequisite_title}</strong>
                                    </span>
                                )}
                                {hold.created_by_name && (
                                    <span>Diajukan oleh {hold.created_by_name}</span>
                                )}
                            </div>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        {canDecide && (
                            <>
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    onClick={() => setRejectOpen(true)}
                                    className="border-danger/40 text-danger hover:bg-danger-subtle"
                                >
                                    <X aria-hidden="true" className="size-3.5" />
                                    Tolak Kendala
                                </Button>
                                <Button
                                    type="button"
                                    size="sm"
                                    onClick={() => setApproveOpen(true)}
                                    className="bg-emerald-700 text-white hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
                                >
                                    <Check aria-hidden="true" className="size-3.5" />
                                    Setujui Kendala
                                </Button>
                            </>
                        )}
                        {canCancel && !canDecide && (
                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={cancelling}
                                onClick={() => {
                                    setCancelling(true);
                                    router.delete(
                                        `/${tenant}/work-orders/${workOrderId}/holds/${hold.id}`,
                                        {
                                            preserveScroll: true,
                                            onFinish: () => setCancelling(false),
                                        },
                                    );
                                }}
                            >
                                Batalkan Pengajuan
                            </Button>
                        )}
                    </div>
                </div>
            </section>

            <Dialog open={approveOpen} onOpenChange={setApproveOpen}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Setujui Kendala Work Order</DialogTitle>
                        <DialogDescription>
                            Setelah disetujui, status WO berubah menjadi Tertunda, jam SLA
                            dibekukan, dan notifikasi Purchasing / WO prasyarat (bila ada)
                            langsung dikirim.
                        </DialogDescription>
                    </DialogHeader>
                    <form
                        className="space-y-3.5"
                        onSubmit={(e) => {
                            e.preventDefault();
                            approveForm.post(
                                `/${tenant}/work-orders/${workOrderId}/holds/${hold.id}/approve`,
                                {
                                    preserveScroll: true,
                                    onSuccess: () => {
                                        approveForm.reset();
                                        setApproveOpen(false);
                                    },
                                },
                            );
                        }}
                    >
                        <div className="space-y-1.5">
                            <Label htmlFor="approve-hold-notes" className="text-xs">
                                Catatan GM (opsional)
                            </Label>
                            <Textarea
                                id="approve-hold-notes"
                                rows={3}
                                placeholder="Catatan arahan atau tindak lanjut untuk tim..."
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
                                onClick={() => setApproveOpen(false)}
                            >
                                Batal
                            </Button>
                            <Button
                                type="submit"
                                disabled={approveForm.processing}
                                className="bg-emerald-700 text-white hover:bg-emerald-800"
                            >
                                Setujui &amp; Jeda SLA
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            <Dialog open={rejectOpen} onOpenChange={setRejectOpen}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Tolak Pengajuan Kendala</DialogTitle>
                        <DialogDescription>
                            WO akan tetap aktif dan jam SLA terus berjalan. Alasan wajib
                            diisi untuk informasi tim pelaksana.
                        </DialogDescription>
                    </DialogHeader>
                    <form
                        className="space-y-3.5"
                        onSubmit={(e) => {
                            e.preventDefault();
                            rejectForm.post(
                                `/${tenant}/work-orders/${workOrderId}/holds/${hold.id}/reject`,
                                {
                                    preserveScroll: true,
                                    onSuccess: () => {
                                        rejectForm.reset();
                                        setRejectOpen(false);
                                    },
                                },
                            );
                        }}
                    >
                        <div className="space-y-1.5">
                            <Label htmlFor="reject-hold-reason" className="text-xs">
                                Alasan Penolakan
                            </Label>
                            <Textarea
                                id="reject-hold-reason"
                                rows={3}
                                required
                                placeholder="Contoh: Gunakan stok cadangan gudang sementara menunggu pembelian."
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
                                onClick={() => setRejectOpen(false)}
                            >
                                Batal
                            </Button>
                            <Button
                                type="submit"
                                variant="destructive"
                                disabled={rejectForm.processing}
                            >
                                Tolak Pengajuan
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>
        </>
    );
}

export function ActiveHoldBanner({
    hold,
    workOrderId,
    tenant,
    canResume,
}: {
    hold: HoldView;
    workOrderId: string;
    tenant: string;
    canResume: boolean;
}) {
    const [resumeOpen, setResumeOpen] = useState(false);
    const resumeForm = useForm({
        resolution_notes: '',
    });

    const elapsedLabel = hold.started_at
        ? (() => {
              const mins = Math.max(
                  1,
                  Math.round(
                      (Date.now() - new Date(hold.started_at).getTime()) / 60_000,
                  ),
              );
              const days = Math.floor(mins / 1440);
              if (days >= 1) return `${days} hari`;
              return formatMinutesCompact(mins);
          })()
        : null;

    return (
        <>
            <section
                role="status"
                className="space-y-3 rounded-xl border border-amber-300 bg-amber-50/80 p-4 shadow-card dark:border-amber-500/40 dark:bg-amber-950/30 sm:p-5"
            >
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                        <PauseCircle
                            aria-hidden="true"
                            className="mt-0.5 size-5 shrink-0 text-amber-700 dark:text-amber-300"
                        />
                        <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-semibold text-amber-950 dark:text-amber-100">
                                    Work Order Tertunda — {hold.category_label}
                                </span>
                                <span className="inline-flex items-center gap-1 rounded border border-amber-300 bg-card px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:border-amber-500/40 dark:text-amber-200">
                                    Jam SLA Dijeda
                                    {elapsedLabel ? ` · ${elapsedLabel}` : ''}
                                </span>
                                {hold.eta_date && (
                                    <span className="rounded bg-card px-2 py-0.5 font-mono text-[11px] text-ink-muted tabular-nums">
                                        ETA{' '}
                                        {new Date(hold.eta_date).toLocaleDateString(
                                            'id-ID',
                                            { day: '2-digit', month: 'short', year: 'numeric' },
                                        )}
                                    </span>
                                )}
                            </div>
                            <p className="text-xs leading-relaxed text-amber-900/90 dark:text-amber-100/90">
                                {hold.reason}
                            </p>
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-ink-muted">
                                {hold.material_name && (
                                    <span>
                                        Barang:{' '}
                                        <strong className="text-ink">
                                            {hold.material_name}
                                            {hold.material_qty
                                                ? ` (${hold.material_qty})`
                                                : ''}
                                        </strong>
                                    </span>
                                )}
                                {hold.pr_po_number && (
                                    <span>
                                        PR/PO:{' '}
                                        <strong className="font-mono text-ink">
                                            {hold.pr_po_number}
                                        </strong>
                                    </span>
                                )}
                                {hold.notified_department_name && (
                                    <span>
                                        Dikoordinasikan ke:{' '}
                                        <strong className="text-ink">
                                            {hold.notified_department_name}
                                        </strong>
                                    </span>
                                )}
                                {hold.vendor_name && (
                                    <span>
                                        Vendor:{' '}
                                        <strong className="text-ink">
                                            {hold.vendor_name}
                                        </strong>
                                    </span>
                                )}
                                {hold.created_by_name && (
                                    <span>Dilaporkan oleh {hold.created_by_name}</span>
                                )}
                            </div>
                        </div>
                    </div>

                    {canResume && (
                        <Button
                            type="button"
                            size="sm"
                            onClick={() => setResumeOpen(true)}
                            className="shrink-0 bg-amber-700 text-white hover:bg-amber-800 dark:bg-amber-600 dark:hover:bg-amber-500"
                        >
                            <Play aria-hidden="true" className="size-3.5" />
                            Lanjutkan Pengerjaan
                        </Button>
                    )}
                </div>

                {hold.blocking_work_order && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300/70 bg-card px-3 py-2 text-xs">
                        <div className="min-w-0">
                            <span className="text-[11px] font-semibold tracking-wide text-ink-subtle uppercase">
                                Menunggu WO Prasyarat:
                            </span>
                            <div className="mt-0.5 flex flex-wrap items-center gap-2">
                                <span className="font-mono font-semibold text-brand-deep dark:text-brand-strong">
                                    {hold.blocking_work_order.nomor_wo}
                                </span>
                                <span className="truncate font-medium text-ink">
                                    {hold.blocking_work_order.title}
                                </span>
                                {hold.blocking_work_order.target_unit_label && (
                                    <span className="text-ink-muted">
                                        ({hold.blocking_work_order.target_unit_label})
                                    </span>
                                )}
                            </div>
                        </div>
                        <div className="flex items-center gap-2">
                            <StatusBadge
                                status={hold.blocking_work_order.status}
                                compact
                            />
                            <Button asChild size="sm" variant="outline" className="h-7 px-2 text-xs">
                                <Link
                                    href={showWorkOrder({
                                        tenant,
                                        workOrder: hold.blocking_work_order.id,
                                    })}
                                >
                                    Lihat
                                    <ExternalLink className="size-3" aria-hidden="true" />
                                </Link>
                            </Button>
                        </div>
                    </div>
                )}
            </section>

            <Dialog open={resumeOpen} onOpenChange={setResumeOpen}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Lanjutkan Pengerjaan Work Order</DialogTitle>
                        <DialogDescription>
                            Kendala akan ditandai teratasi, jam SLA aktif kembali, dan
                            deadline otomatis digeser sesuai jumlah hari kerja selama WO
                            tertunda.
                        </DialogDescription>
                    </DialogHeader>
                    <form
                        className="space-y-3.5"
                        onSubmit={(e) => {
                            e.preventDefault();
                            resumeForm.post(
                                resumeHoldRoute.url({
                                    tenant,
                                    workOrder: workOrderId,
                                }),
                                {
                                    preserveScroll: true,
                                    onSuccess: () => {
                                        resumeForm.reset();
                                        setResumeOpen(false);
                                    },
                                },
                            );
                        }}
                    >
                        <div className="space-y-1.5">
                            <Label htmlFor="resume-notes" className="text-xs">
                                Catatan Penyelesaian Kendala (opsional)
                            </Label>
                            <Textarea
                                id="resume-notes"
                                rows={3}
                                placeholder="Contoh: Barang bearing 6205 sudah diterima dari gudang Purchasing."
                                value={resumeForm.data.resolution_notes}
                                onChange={(e) =>
                                    resumeForm.setData('resolution_notes', e.target.value)
                                }
                                className="text-xs"
                            />
                        </div>
                        <DialogFooter>
                            <Button
                                type="button"
                                variant="secondary"
                                onClick={() => setResumeOpen(false)}
                            >
                                Batal
                            </Button>
                            <Button type="submit" disabled={resumeForm.processing}>
                                Konfirmasi &amp; Lanjutkan
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>
        </>
    );
}

export function PlaceHoldDialog({
    open,
    onOpenChange,
    workOrderId,
    workOrderTitle,
    tenant,
    activeTenantId,
    purchasingDepartments,
    targetBranches,
    fromMy = false,
}: {
    open: boolean;
    onOpenChange: (next: boolean) => void;
    workOrderId: string;
    workOrderTitle: string;
    tenant: string;
    activeTenantId: string | null;
    purchasingDepartments: PurchasingDeptOption[];
    targetBranches: TargetBranchOption[];
    fromMy?: boolean;
}) {
    const defaultPurchasing =
        purchasingDepartments.find((d) => d.is_purchasing)?.id ?? '';

    const form = useForm<{
        category: 'waiting_material' | 'waiting_other_dept' | 'waiting_vendor' | 'waiting_access_other';
        reason: string;
        material_name: string;
        material_qty: string;
        pr_po_number: string;
        vendor_name: string;
        eta_date: string;
        notify_purchasing: boolean;
        notified_department_id: string;
        blocking_work_order_id: string;
        create_prerequisite_wo: boolean;
        prereq_target_tenant_id: string;
        prereq_target_department_id: string;
        prereq_target_division_id: string;
        prereq_title: string;
        prereq_description: string;
        from_my?: boolean;
    }>({
        category: 'waiting_material',
        reason: '',
        material_name: '',
        material_qty: '',
        pr_po_number: '',
        vendor_name: '',
        eta_date: '',
        notify_purchasing: Boolean(defaultPurchasing),
        notified_department_id: defaultPurchasing,
        blocking_work_order_id: '',
        create_prerequisite_wo: false,
        prereq_target_tenant_id: activeTenantId ?? targetBranches[0]?.id ?? '',
        prereq_target_department_id: '',
        prereq_target_division_id: '',
        prereq_title: `Prasyarat: ${workOrderTitle}`,
        prereq_description: '',
    });

    const [candidates, setCandidates] = useState<CandidateItem[]>([]);
    const [loadingCandidates, setLoadingCandidates] = useState(false);

    useEffect(() => {
        if (!open || form.data.category !== 'waiting_other_dept') {
            return;
        }
        let cancelled = false;
        setLoadingCandidates(true);
        fetch(fetchBlockingCandidates.url({ tenant, workOrder: workOrderId }), {
            headers: { Accept: 'application/json' },
        })
            .then((res) => (res.ok ? res.json() : { candidates: [] }))
            .then((payload) => {
                if (!cancelled) {
                    setCandidates(payload.candidates ?? []);
                }
            })
            .catch(() => {
                if (!cancelled) setCandidates([]);
            })
            .finally(() => {
                if (!cancelled) setLoadingCandidates(false);
            });
        return () => {
            cancelled = true;
        };
    }, [open, form.data.category, tenant, workOrderId]);

    const handleSubmit = (event: React.FormEvent) => {
        event.preventDefault();
        form.transform((data) => ({
            ...data,
            ...(fromMy ? { from_my: true } : {}),
        }));
        form.post(storeHoldRoute.url({ tenant, workOrder: workOrderId }), {
            preserveScroll: true,
            onSuccess: () => {
                form.reset('reason', 'material_name', 'material_qty', 'pr_po_number', 'vendor_name', 'eta_date');
                onOpenChange(false);
            },
        });
    };

    const categories: {
        value: typeof form.data.category;
        label: string;
        icon: typeof ShoppingBag;
    }[] = [
        { value: 'waiting_material', label: 'Barang / Purchasing', icon: ShoppingBag },
        { value: 'waiting_other_dept', label: 'Dept Lain (Prasyarat)', icon: Building2 },
        { value: 'waiting_vendor', label: 'Vendor / Pihak Ketiga', icon: Truck },
        { value: 'waiting_access_other', label: 'Akses / Lainnya', icon: TimerOff },
    ];

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
                        <AlertTriangle className="size-4 text-warning" aria-hidden="true" />
                        Input Kendala &amp; Tunda WO (On-Hold)
                    </DialogTitle>
                    <DialogDescription>
                        Pengajuan kendala dari staf/HOD akan dikirim ke{' '}
                        <strong>General Manager / Deputy GM cabang</strong> untuk
                        persetujuan. WO tetap aktif dan jam SLA tetap berjalan hingga
                        kendala disetujui (pengajuan langsung oleh GM otomatis aktif).
                    </DialogDescription>
                </DialogHeader>

                <form className="space-y-3.5" onSubmit={handleSubmit}>
                    {/* 4 Category Cards */}
                    <div className="space-y-1.5">
                        <Label className="text-xs">Kategori Kendala</Label>
                        <div className="grid grid-cols-2 gap-2">
                            {categories.map((cat) => {
                                const Icon = cat.icon;
                                const active = form.data.category === cat.value;
                                return (
                                    <button
                                        key={cat.value}
                                        type="button"
                                        onClick={() => form.setData('category', cat.value)}
                                        className={cn(
                                            'flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors',
                                            active
                                                ? 'border-brand bg-brand-soft font-semibold text-brand-deep dark:text-brand-strong'
                                                : 'border-border bg-card text-ink-muted hover:bg-surface-raised',
                                        )}
                                    >
                                        <Icon className="size-3.5 shrink-0" aria-hidden="true" />
                                        <span className="truncate">{cat.label}</span>
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    {form.data.category === 'waiting_material' && (
                        <div className="space-y-2.5 rounded-lg border border-border bg-surface-raised/60 p-3">
                            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                                <div className="space-y-1 sm:col-span-2">
                                    <Label htmlFor="hold-material-name" className="text-xs">
                                        Nama Barang / Sparepart
                                    </Label>
                                    <Input
                                        id="hold-material-name"
                                        required
                                        placeholder="Contoh: Bearing SKF 6205"
                                        value={form.data.material_name}
                                        onChange={(e) =>
                                            form.setData('material_name', e.target.value)
                                        }
                                        className="h-8 text-xs"
                                    />
                                    {form.errors.material_name && (
                                        <p className="text-xs text-danger">
                                            {form.errors.material_name}
                                        </p>
                                    )}
                                </div>
                                <div className="space-y-1">
                                    <Label htmlFor="hold-material-qty" className="text-xs">
                                        Qty / Satuan
                                    </Label>
                                    <Input
                                        id="hold-material-qty"
                                        placeholder="2 pcs"
                                        value={form.data.material_qty}
                                        onChange={(e) =>
                                            form.setData('material_qty', e.target.value)
                                        }
                                        className="h-8 text-xs"
                                    />
                                </div>
                            </div>

                            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                                <div className="space-y-1">
                                    <Label htmlFor="hold-pr-po" className="text-xs">
                                        No. PR / PO (opsional)
                                    </Label>
                                    <Input
                                        id="hold-pr-po"
                                        placeholder="PR-2026-0142"
                                        value={form.data.pr_po_number}
                                        onChange={(e) =>
                                            form.setData('pr_po_number', e.target.value)
                                        }
                                        className="h-8 text-xs font-mono"
                                    />
                                </div>
                                <div className="space-y-1">
                                    <Label className="text-xs">Estimasi Tiba / ETA</Label>
                                    <DatePicker
                                        value={form.data.eta_date}
                                        onChange={(d) => form.setData('eta_date', d ?? '')}
                                        placeholder="Pilih ETA"
                                        clearable
                                        className="h-8 text-xs"
                                    />
                                </div>
                            </div>

                            {purchasingDepartments.length > 0 && (
                                <div className="space-y-2 border-t border-border/70 pt-2">
                                    <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-ink">
                                        <Checkbox
                                            checked={form.data.notify_purchasing}
                                            onCheckedChange={(checked) =>
                                                form.setData(
                                                    'notify_purchasing',
                                                    Boolean(checked),
                                                )
                                            }
                                        />
                                        <span>Kirim notifikasi &amp; akses ke Dept Purchasing</span>
                                    </label>
                                    {form.data.notify_purchasing && (
                                        <Select
                                            value={form.data.notified_department_id || '__none__'}
                                            onValueChange={(val) =>
                                                form.setData(
                                                    'notified_department_id',
                                                    val === '__none__' ? '' : val,
                                                )
                                            }
                                        >
                                            <SelectTrigger className="h-8 text-xs">
                                                <SelectValue placeholder="Pilih departemen..." />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {purchasingDepartments.map((dept) => (
                                                    <SelectItem key={dept.id} value={dept.id}>
                                                        {dept.nama_department}
                                                        {dept.is_purchasing ? ' (Purchasing)' : ''}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    )}
                                </div>
                            )}
                        </div>
                    )}

                    {form.data.category === 'waiting_other_dept' && (
                        <div className="space-y-2.5 rounded-lg border border-border bg-surface-raised/60 p-3">
                            <div className="grid grid-cols-2 gap-1.5 rounded-md border border-border bg-card p-1">
                                <button
                                    type="button"
                                    onClick={() => form.setData('create_prerequisite_wo', false)}
                                    className={cn(
                                        'cursor-pointer rounded px-2 py-1 text-xs font-medium',
                                        !form.data.create_prerequisite_wo
                                            ? 'bg-brand-soft font-semibold text-brand-deep dark:text-brand-strong'
                                            : 'text-ink-muted hover:text-ink',
                                    )}
                                >
                                    Tautkan WO Aktif
                                </button>
                                <button
                                    type="button"
                                    onClick={() => form.setData('create_prerequisite_wo', true)}
                                    className={cn(
                                        'cursor-pointer rounded px-2 py-1 text-xs font-medium',
                                        form.data.create_prerequisite_wo
                                            ? 'bg-brand-soft font-semibold text-brand-deep dark:text-brand-strong'
                                            : 'text-ink-muted hover:text-ink',
                                    )}
                                >
                                    Buat WO Prasyarat Baru
                                </button>
                            </div>

                            {!form.data.create_prerequisite_wo ? (
                                <div className="space-y-1">
                                    <Label className="text-xs">
                                        Pilih WO Dept Lain yang Ditunggu (opsional)
                                    </Label>
                                    <Select
                                        value={form.data.blocking_work_order_id || '__none__'}
                                        onValueChange={(val) =>
                                            form.setData(
                                                'blocking_work_order_id',
                                                val === '__none__' ? '' : val,
                                            )
                                        }
                                    >
                                        <SelectTrigger className="h-8 text-xs">
                                            <SelectValue
                                                placeholder={
                                                    loadingCandidates
                                                        ? 'Memuat daftar WO...'
                                                        : 'Pilih WO prasyarat...'
                                                }
                                            />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="__none__">
                                                — Tidak menautkan WO spesifik —
                                            </SelectItem>
                                            {candidates.map((item) => (
                                                <SelectItem key={item.id} value={item.id}>
                                                    {item.nomor_wo} · {item.title}
                                                    {item.target_unit_label
                                                        ? ` (${item.target_unit_label})`
                                                        : ''}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </div>
                            ) : (
                                <div className="space-y-2">
                                    <WorkOrderTargetPicker
                                        branches={targetBranches}
                                        activeTenantId={activeTenantId}
                                        targetTenantId={form.data.prereq_target_tenant_id}
                                        targetDepartmentId={form.data.prereq_target_department_id}
                                        targetDivisionId={form.data.prereq_target_division_id}
                                        onChange={(next) =>
                                            form.setData({
                                                ...form.data,
                                                prereq_target_tenant_id: next.target_tenant_id,
                                                prereq_target_department_id: next.target_department_id,
                                                prereq_target_division_id: next.target_division_id,
                                            })
                                        }
                                        errors={{
                                            target_department_id: form.errors.prereq_target_department_id,
                                        }}
                                        idPrefix="prereq-target"
                                        compact
                                    />
                                    <div className="space-y-1">
                                        <Label htmlFor="prereq-title" className="text-xs">
                                            Judul WO Prasyarat
                                        </Label>
                                        <Input
                                            id="prereq-title"
                                            value={form.data.prereq_title}
                                            onChange={(e) =>
                                                form.setData('prereq_title', e.target.value)
                                            }
                                            className="h-8 text-xs"
                                        />
                                        {form.errors.prereq_title && (
                                            <p className="text-xs text-danger">
                                                {form.errors.prereq_title}
                                            </p>
                                        )}
                                    </div>
                                </div>
                            )}

                            <div className="space-y-1">
                                <Label className="text-xs">Estimasi Selesai / ETA (opsional)</Label>
                                <DatePicker
                                    value={form.data.eta_date}
                                    onChange={(d) => form.setData('eta_date', d ?? '')}
                                    placeholder="Pilih ETA"
                                    clearable
                                    className="h-8 text-xs"
                                />
                            </div>
                        </div>
                    )}

                    {(form.data.category === 'waiting_vendor' ||
                        form.data.category === 'waiting_access_other') && (
                        <div className="grid grid-cols-1 gap-2.5 rounded-lg border border-border bg-surface-raised/60 p-3 sm:grid-cols-2">
                            {form.data.category === 'waiting_vendor' && (
                                <div className="space-y-1">
                                    <Label htmlFor="hold-vendor" className="text-xs">
                                        Nama Vendor (opsional)
                                    </Label>
                                    <Input
                                        id="hold-vendor"
                                        placeholder="PT. Kontraktor AC"
                                        value={form.data.vendor_name}
                                        onChange={(e) =>
                                            form.setData('vendor_name', e.target.value)
                                        }
                                        className="h-8 text-xs"
                                    />
                                </div>
                            )}
                            <div className="space-y-1">
                                <Label className="text-xs">Estimasi / ETA (opsional)</Label>
                                <DatePicker
                                    value={form.data.eta_date}
                                    onChange={(d) => form.setData('eta_date', d ?? '')}
                                    placeholder="Pilih ETA"
                                    clearable
                                    className="h-8 text-xs"
                                />
                            </div>
                        </div>
                    )}

                    <div className="space-y-1.5">
                        <Label htmlFor="hold-reason" className="text-xs">
                            Penjelasan Kendala
                        </Label>
                        <Textarea
                            id="hold-reason"
                            rows={3}
                            required
                            placeholder="Jelaskan secara ringkas kendala di lapangan..."
                            value={form.data.reason}
                            onChange={(e) => form.setData('reason', e.target.value)}
                            className="text-xs"
                        />
                        {form.errors.reason && (
                            <p className="text-xs text-danger">{form.errors.reason}</p>
                        )}
                    </div>

                    <DialogFooter>
                        <Button
                            type="button"
                            variant="secondary"
                            onClick={() => onOpenChange(false)}
                        >
                            Batal
                        </Button>
                        <Button
                            type="submit"
                            disabled={form.processing}
                            className="bg-amber-700 text-white hover:bg-amber-800"
                        >
                            Ajukan Kendala
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

export function HoldHistoryStrip({
    holds,
    embedded = false,
}: {
    holds: HoldView[];
    embedded?: boolean;
}) {
    const [open, setOpen] = useState(Boolean(embedded));
    if (holds.length === 0) return null;

    const totalMinutes = holds.reduce((acc, h) => acc + h.duration_minutes, 0);

    const listBody = (
        <ul
            className={cn(
                'space-y-2',
                !embedded && 'mt-3 border-t border-border pt-3',
            )}
        >
            {holds.map((hold) => (
                <li
                    key={hold.id}
                    className="rounded-lg border border-border/80 bg-surface-raised/50 px-3 py-2 text-xs"
                >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-ink">
                                {hold.category_label}
                            </span>
                            {hold.approval_status === 'rejected' && (
                                <span className="rounded bg-danger-subtle px-1.5 py-0.5 text-[10px] font-semibold text-danger">
                                    Ditolak GM
                                </span>
                            )}
                        </div>
                        <span className="font-mono text-[11px] text-ink-muted tabular-nums">
                            {hold.approval_status === 'rejected'
                                ? hold.decided_at
                                    ? new Date(hold.decided_at).toLocaleDateString('id-ID', {
                                          day: '2-digit',
                                          month: 'short',
                                      })
                                    : 'Ditolak'
                                : formatMinutesCompact(hold.duration_minutes)}
                            {hold.sla_business_days_shifted > 0
                                ? ` · SLA +${hold.sla_business_days_shifted} HK`
                                : ''}
                        </span>
                    </div>
                    <p className="mt-0.5 text-ink-muted">{hold.reason}</p>
                    {hold.approval_status === 'rejected' && hold.decision_notes && (
                        <p className="mt-0.5 text-[11px] text-danger">
                            Ditolak ({hold.approved_by_name ?? 'GM'}): {hold.decision_notes}
                        </p>
                    )}
                    {hold.resolution_notes && (
                        <p className="mt-0.5 text-[11px] text-success-ink">
                            Teratasi ({hold.resolved_by_name ?? 'Tim'}):{' '}
                            {hold.resolution_notes}
                        </p>
                    )}
                </li>
            ))}
        </ul>
    );

    if (embedded) {
        return (
            <div className="space-y-2">
                <p className="text-[11px] font-medium text-ink-subtle tabular-nums">
                    {holds.length} kendala terselesaikan · Total tertunda{' '}
                    {formatMinutesCompact(totalMinutes)}
                </p>
                {listBody}
            </div>
        );
    }

    return (
        <section className="rounded-xl border border-border bg-card p-4 shadow-card sm:p-5">
            <button
                type="button"
                onClick={() => setOpen((prev) => !prev)}
                className="flex w-full cursor-pointer items-center justify-between gap-2 text-left"
            >
                <div className="flex items-center gap-2">
                    <PauseCircle className="size-4 text-ink-muted" aria-hidden="true" />
                    <span className="text-xs font-semibold text-ink">
                        Riwayat Kendala Terselesaikan ({holds.length})
                    </span>
                    <span className="font-mono text-[11px] text-ink-subtle tabular-nums">
                        Total tertunda {formatMinutesCompact(totalMinutes)}
                    </span>
                </div>
                {open ? (
                    <ChevronUp className="size-4 text-ink-subtle" />
                ) : (
                    <ChevronDown className="size-4 text-ink-subtle" />
                )}
            </button>

            {open && listBody}
        </section>
    );
}
