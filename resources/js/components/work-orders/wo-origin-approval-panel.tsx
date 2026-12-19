import { router, useForm } from '@inertiajs/react';
import {
    Check,
    GitMerge,
    Plus,
    ShieldCheck,
    SlidersHorizontal,
    Trash2,
    TriangleAlert,
    X,
} from 'lucide-react';
import { useState } from 'react';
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
    Sheet,
    SheetContent,
    SheetDescription,
    SheetFooter,
    SheetHeader,
    SheetTitle,
} from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';
import {
    ConsolidateWorkOrderForm,
    type MergeCandidate,
} from '@/components/work-orders/consolidate-work-order-form';
import {
    WorkOrderTargetPicker,
    type TargetBranchOption,
} from '@/components/work-orders/work-order-target-fields';
import type { ShowPageProps } from '@/components/work-orders/wo-types';
import { useRequiredTenant } from '@/lib/tenant';
import {
    approve as approveRequestAction,
    reject as rejectRequestAction,
} from '@/routes/work-orders/request';

type AdditionalTargetDraft = {
    key: string;
    target_tenant_id: string;
    target_department_id: string;
    target_division_id: string;
    notes: string;
};

/**
 * Contextual Action Ribbon Persetujuan Atasan (1A):
 * Aksi 1-klik "Setujui & Teruskan" & "Tolak" tampil horizontal penuh (12/12),
 * sementara "Koreksi Tujuan / Auto-Split" dibuka di Slide-Over Sheet lega.
 */
export function WoOriginApprovalPanel({
    workOrder,
    targetBranches,
    duplicateCandidates,
}: {
    workOrder: ShowPageProps['workOrder'];
    targetBranches: TargetBranchOption[];
    duplicateCandidates: MergeCandidate[];
}) {
    const tenant = useRequiredTenant('work-orders.request.approve');
    const [rejectOpen, setRejectOpen] = useState(false);
    const [mergeOpen, setMergeOpen] = useState(false);
    const [targetSheetOpen, setTargetSheetOpen] = useState(false);

    const initialBranchId =
        workOrder.target_tenant_id ?? targetBranches[0]?.id ?? '';
    const initialDeptId = workOrder.target_department_id ?? '';
    const initialDivId = workOrder.target_division_id ?? '';

    const [primaryTarget, setPrimaryTarget] = useState({
        target_tenant_id: initialBranchId,
        target_department_id: initialDeptId,
        target_division_id: initialDivId,
    });
    const [adjustmentNotes, setAdjustmentNotes] = useState('');
    const [additionalTargets, setAdditionalTargets] = useState<
        AdditionalTargetDraft[]
    >([]);
    const [approving, setApproving] = useState(false);
    const [approveErrors, setApproveErrors] = useState<Record<string, string>>(
        {},
    );

    const rejectForm = useForm<{ reason: string }>({ reason: '' });

    const targetModified =
        primaryTarget.target_tenant_id !== initialBranchId ||
        (primaryTarget.target_department_id || null) !==
            (initialDeptId || null) ||
        (primaryTarget.target_division_id || null) !== (initialDivId || null);

    const addExtraUnit = () => {
        if (additionalTargets.length >= 5) return;
        const branch =
            targetBranches.find(
                (b) => b.id === primaryTarget.target_tenant_id,
            ) ?? targetBranches[0];
        if (!branch) return;

        const firstOtherDept = branch.departments.find(
            (d) =>
                d.id !== primaryTarget.target_department_id &&
                !additionalTargets.some((t) => t.target_department_id === d.id),
        );
        const fallbackDept = firstOtherDept ?? branch.departments[0];

        setAdditionalTargets((prev) => [
            ...prev,
            {
                key: `${Date.now()}-${prev.length}`,
                target_tenant_id: branch.id,
                target_department_id: fallbackDept?.id ?? '',
                target_division_id: fallbackDept
                    ? ''
                    : (branch.standalone_divisions[0]?.id ?? ''),
                notes: '',
            },
        ]);
    };

    const submitApproveDirect = () => {
        setApproving(true);
        setApproveErrors({});

        router.post(
            approveRequestAction({ tenant, workOrder: workOrder.id }).url,
            {} as never,
            {
                preserveScroll: true,
                onError: (errors) => setApproveErrors(errors),
                onFinish: () => setApproving(false),
            },
        );
    };

    const submitApproveWithTargets = () => {
        setApproving(true);
        setApproveErrors({});

        const payload: Record<string, unknown> = {};
        if (targetModified) {
            payload.target_tenant_id = primaryTarget.target_tenant_id;
            payload.target_department_id =
                primaryTarget.target_department_id || null;
            payload.target_division_id =
                primaryTarget.target_division_id || null;
            if (adjustmentNotes.trim() !== '') {
                payload.adjustment_notes = adjustmentNotes.trim();
            }
        }
        if (additionalTargets.length > 0) {
            payload.additional_targets = additionalTargets.map((item) => ({
                target_tenant_id: item.target_tenant_id,
                target_department_id: item.target_department_id || null,
                target_division_id: item.target_division_id || null,
                notes: item.notes.trim() !== '' ? item.notes.trim() : null,
            }));
        }

        router.post(
            approveRequestAction({ tenant, workOrder: workOrder.id }).url,
            payload as never,
            {
                preserveScroll: true,
                onSuccess: () => setTargetSheetOpen(false),
                onError: (errors) => setApproveErrors(errors),
                onFinish: () => setApproving(false),
            },
        );
    };

    const targetLabel =
        workOrder.target_unit_label ??
        workOrder.target_department?.nama_department ??
        'unit tujuan';

    return (
        <>
            <section
                aria-label="Persetujuan Atasan"
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-info/30 bg-card px-4 py-2.5 shadow-card"
            >
                <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-info-subtle text-info">
                        <ShieldCheck aria-hidden="true" className="size-4" />
                    </span>
                    <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                            <h2 className="text-[13px] font-semibold text-ink">
                                Persetujuan Atasan
                            </h2>
                            {duplicateCandidates.length > 0 && (
                                <button
                                    type="button"
                                    onClick={() => setMergeOpen(true)}
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-sm border border-warning/35 bg-warning-subtle px-1.5 py-0.5 text-[10.5px] font-semibold text-warning-ink transition-colors hover:bg-warning/20"
                                >
                                    <TriangleAlert
                                        aria-hidden="true"
                                        className="size-3"
                                    />
                                    {duplicateCandidates.length} WO serupa
                                </button>
                            )}
                            {(targetModified || additionalTargets.length > 0) && (
                                <span className="rounded-sm border border-brand/25 bg-brand-soft px-1.5 py-0.5 text-[10.5px] font-semibold text-brand-deep dark:text-brand-strong">
                                    Draf:{' '}
                                    {[
                                        targetModified ? 'Tujuan diubah' : null,
                                        additionalTargets.length > 0
                                            ? `+${additionalTargets.length} unit`
                                            : null,
                                    ]
                                        .filter(Boolean)
                                        .join(' · ')}
                                </span>
                            )}
                        </div>
                        <p className="truncate text-xs text-ink-muted">
                            Otorisasi sebelum diteruskan ke {targetLabel}.
                        </p>
                    </div>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    <Button
                        type="button"
                        size="sm"
                        className="h-8 text-xs"
                        disabled={approving}
                        onClick={submitApproveDirect}
                    >
                        <Check className="size-3.5" aria-hidden="true" />
                        {approving ? 'Memproses…' : 'Setujui & Teruskan'}
                    </Button>
                    {targetBranches.length > 0 && (
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-8 text-xs"
                            disabled={approving}
                            onClick={() => setTargetSheetOpen(true)}
                        >
                            <SlidersHorizontal
                                className="size-3.5"
                                aria-hidden="true"
                            />
                            Ubah Tujuan / Split
                        </Button>
                    )}
                    <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-8 text-xs"
                        disabled={approving}
                        onClick={() => setMergeOpen(true)}
                    >
                        <GitMerge className="size-3.5" aria-hidden="true" />
                        Gabung Duplikat
                        {duplicateCandidates.length > 0 && (
                            <span className="rounded-full bg-warning-subtle px-1.5 py-0.5 font-mono text-[10px] leading-none font-semibold text-warning-ink">
                                {duplicateCandidates.length}
                            </span>
                        )}
                    </Button>
                    <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-8 border-danger/35 text-xs text-danger hover:bg-danger-subtle"
                        disabled={approving}
                        onClick={() => setRejectOpen(true)}
                    >
                        <X className="size-3.5" aria-hidden="true" />
                        Tolak
                    </Button>
                </div>
            </section>

            {/* Slide-Over Sheet: Koreksi Tujuan & Auto-Split */}
            {targetBranches.length > 0 && (
                <Sheet open={targetSheetOpen} onOpenChange={setTargetSheetOpen}>
                    <SheetContent
                        side="right"
                        className="w-full gap-0 p-0 sm:max-w-lg"
                    >
                        <SheetHeader className="border-b border-border px-5 py-4 pr-11">
                            <SheetTitle className="flex items-center gap-2 text-sm">
                                <SlidersHorizontal
                                    className="size-4 text-brand"
                                    aria-hidden="true"
                                />
                                Koreksi Tujuan &amp; Tambah Unit (Auto-Split)
                            </SheetTitle>
                            <SheetDescription className="text-xs">
                                Sesuaikan unit tujuan utama atau tambahkan unit
                                lain agar WO otomatis terpecah (split) saat
                                disetujui.
                            </SheetDescription>
                        </SheetHeader>

                        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
                            <div className="space-y-2.5">
                                <p className="text-[11px] font-semibold tracking-wider text-ink-subtle uppercase">
                                    Unit Tujuan Utama
                                </p>
                                <WorkOrderTargetPicker
                                    branches={targetBranches}
                                    activeTenantId={workOrder.tenant?.id ?? null}
                                    targetTenantId={
                                        primaryTarget.target_tenant_id
                                    }
                                    targetDepartmentId={
                                        primaryTarget.target_department_id
                                    }
                                    targetDivisionId={
                                        primaryTarget.target_division_id
                                    }
                                    onChange={(next) => setPrimaryTarget(next)}
                                    errors={{
                                        target_tenant_id:
                                            approveErrors.target_tenant_id,
                                        target_department_id:
                                            approveErrors.target_department_id,
                                        target_division_id:
                                            approveErrors.target_division_id,
                                    }}
                                    idPrefix="approve-primary"
                                    compact
                                />
                                {targetModified && (
                                    <Input
                                        placeholder="Catatan alasan penyesuaian tujuan (opsional)..."
                                        value={adjustmentNotes}
                                        onChange={(e) =>
                                            setAdjustmentNotes(e.target.value)
                                        }
                                        className="h-9 text-xs"
                                    />
                                )}
                            </div>

                            <div className="space-y-2.5 border-t border-border pt-4">
                                <div className="flex items-center justify-between gap-2">
                                    <p className="text-[11px] font-semibold tracking-wider text-ink-subtle uppercase">
                                        Unit Tambahan (Auto-Split WO Terkait)
                                    </p>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        className="h-7 px-2.5 text-xs"
                                        disabled={additionalTargets.length >= 5}
                                        onClick={addExtraUnit}
                                    >
                                        <Plus
                                            className="size-3.5"
                                            aria-hidden="true"
                                        />
                                        Tambah Unit
                                    </Button>
                                </div>

                                {additionalTargets.length === 0 ? (
                                    <p className="rounded-lg border border-dashed border-border bg-surface-raised/40 px-3 py-3 text-xs text-ink-muted">
                                        Belum ada unit tambahan. Klik{' '}
                                        <strong>Tambah Unit</strong> jika
                                        permintaan ini melibatkan lebih dari 1
                                        divisi/cabang.
                                    </p>
                                ) : (
                                    additionalTargets.map((extra, idx) => (
                                        <div
                                            key={extra.key}
                                            className="space-y-2.5 rounded-lg border border-border bg-surface-raised/40 p-3"
                                        >
                                            <div className="flex items-center justify-between">
                                                <span className="text-xs font-semibold text-ink">
                                                    Unit Tambahan #{idx + 1}
                                                </span>
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        setAdditionalTargets(
                                                            (prev) =>
                                                                prev.filter(
                                                                    (t) =>
                                                                        t.key !==
                                                                        extra.key,
                                                                ),
                                                        )
                                                    }
                                                    aria-label="Hapus unit tambahan"
                                                    className="cursor-pointer rounded p-1 text-ink-subtle hover:bg-danger-subtle hover:text-danger"
                                                >
                                                    <Trash2 className="size-3.5" />
                                                </button>
                                            </div>
                                            <WorkOrderTargetPicker
                                                branches={targetBranches}
                                                activeTenantId={
                                                    workOrder.tenant?.id ?? null
                                                }
                                                targetTenantId={
                                                    extra.target_tenant_id
                                                }
                                                targetDepartmentId={
                                                    extra.target_department_id
                                                }
                                                targetDivisionId={
                                                    extra.target_division_id
                                                }
                                                onChange={(next) =>
                                                    setAdditionalTargets((prev) =>
                                                        prev.map((t) =>
                                                            t.key === extra.key
                                                                ? { ...t, ...next }
                                                                : t,
                                                        ),
                                                    )
                                                }
                                                idPrefix={`approve-extra-${idx}`}
                                                compact
                                            />
                                            <Input
                                                placeholder="Instruksi khusus untuk unit ini (opsional)..."
                                                value={extra.notes}
                                                onChange={(e) => {
                                                    const val = e.target.value;
                                                    setAdditionalTargets((prev) =>
                                                        prev.map((t) =>
                                                            t.key === extra.key
                                                                ? {
                                                                      ...t,
                                                                      notes: val,
                                                                  }
                                                                : t,
                                                        ),
                                                    );
                                                }}
                                                className="h-8 text-xs"
                                            />
                                        </div>
                                    ))
                                )}

                                {approveErrors.additional_targets && (
                                    <p className="text-xs text-danger">
                                        {approveErrors.additional_targets}
                                    </p>
                                )}
                            </div>
                        </div>

                        <SheetFooter className="flex-row justify-end gap-2 border-t border-border bg-surface-raised/40 px-5 py-3">
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={() => setTargetSheetOpen(false)}
                            >
                                Batal
                            </Button>
                            <Button
                                type="button"
                                size="sm"
                                disabled={approving}
                                onClick={submitApproveWithTargets}
                            >
                                <Check className="size-3.5" aria-hidden="true" />
                                {approving
                                    ? 'Memproses…'
                                    : additionalTargets.length > 0
                                      ? `Setujui (${additionalTargets.length + 1} Unit)`
                                      : targetModified
                                        ? 'Setujui & Ubah Tujuan'
                                        : 'Setujui & Teruskan'}
                            </Button>
                        </SheetFooter>
                    </SheetContent>
                </Sheet>
            )}

            <Dialog open={rejectOpen} onOpenChange={setRejectOpen}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Tolak permintaan</DialogTitle>
                        <DialogDescription>
                            Alasan wajib diisi — pemohon menerima penjelasan
                            ini dan dapat merevisi lalu mengajukan ulang.
                        </DialogDescription>
                    </DialogHeader>
                    <form
                        className="space-y-4"
                        onSubmit={(event) => {
                            event.preventDefault();
                            rejectForm.post(
                                rejectRequestAction({
                                    tenant,
                                    workOrder: workOrder.id,
                                }).url,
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
                            <Label htmlFor="request-reject-reason">
                                Alasan penolakan
                            </Label>
                            <Textarea
                                id="request-reject-reason"
                                rows={3}
                                required
                                value={rejectForm.data.reason}
                                onChange={(event) =>
                                    rejectForm.setData(
                                        'reason',
                                        event.target.value,
                                    )
                                }
                                aria-invalid={Boolean(rejectForm.errors.reason)}
                            />
                            {rejectForm.errors.reason && (
                                <p className="text-xs text-danger">
                                    {rejectForm.errors.reason}
                                </p>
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
                                Tolak Permintaan
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            <Dialog open={mergeOpen} onOpenChange={setMergeOpen}>
                <DialogContent className="sm:max-w-lg">
                    <DialogHeader>
                        <DialogTitle>
                            Konsolidasi Duplikat ke WO Induk
                        </DialogTitle>
                        <DialogDescription>
                            Gabungkan permintaan ganda ini ke WO Induk aktif.
                            Pemohon otomatis menjadi Co-Requester dan mendapat
                            notifikasi penyelesaian WO induk.
                        </DialogDescription>
                    </DialogHeader>
                    <ConsolidateWorkOrderForm
                        workOrderId={workOrder.id}
                        initialCandidates={duplicateCandidates}
                    />
                </DialogContent>
            </Dialog>
        </>
    );
}
