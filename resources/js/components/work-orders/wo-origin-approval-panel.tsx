import { router, useForm } from '@inertiajs/react';
import {
    ChevronDown,
    ChevronUp,
    GitMerge,
    Plus,
    ShieldCheck,
    Trash2,
    TriangleAlert,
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
 * Panel Persetujuan Atasan Pengirim yang dirampingkan (2A):
 * Keputusan langsung Setujui / Tolak di bagian atas, opsi Ubah Tujuan / Auto-Split
 * terlipat rapi, dan Gabung Double WO tersedia lewat modal terfokus.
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
    const [showTargetOptions, setShowTargetOptions] = useState(false);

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

    const submitApprove = () => {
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
                onError: (errors) => setApproveErrors(errors),
                onFinish: () => setApproving(false),
            },
        );
    };

    return (
        <>
            <section className="space-y-3.5 rounded-xl border border-border bg-card p-4 shadow-card sm:p-5">
                <div className="flex items-center gap-2 border-b border-border pb-3">
                    <ShieldCheck aria-hidden="true" className="size-4 text-info" />
                    <div>
                        <h2 className="text-sm font-semibold text-ink">
                            Persetujuan Atasan
                        </h2>
                        <p className="text-[11px] text-ink-muted">
                            Otorisasi permintaan sebelum diteruskan ke unit
                            tujuan.
                        </p>
                    </div>
                </div>

                {duplicateCandidates.length > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-warning-ink">
                        <div className="flex items-start gap-1.5">
                            <TriangleAlert
                                aria-hidden="true"
                                className="mt-0.5 size-3.5 shrink-0"
                            />
                            <span>
                                Ditemukan{' '}
                                <strong>
                                    {duplicateCandidates.length} WO aktif serupa
                                </strong>{' '}
                                (
                                <span className="font-mono font-semibold">
                                    {duplicateCandidates
                                        .slice(0, 3)
                                        .map((c) => c.nomor_wo)
                                        .join(', ')}
                                </span>
                                ).
                            </span>
                        </div>
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setMergeOpen(true)}
                            className="h-7 bg-card px-2 text-[11px]"
                        >
                            Gabung Sekarang
                        </Button>
                    </div>
                )}

                <div className="grid grid-cols-2 gap-2">
                    <Button disabled={approving} onClick={submitApprove}>
                        {approving
                            ? 'Memproses…'
                            : additionalTargets.length > 0
                              ? `Setujui (${additionalTargets.length + 1} Unit)`
                              : targetModified
                                ? 'Setujui & Ubah Tujuan'
                                : 'Setujui & Teruskan'}
                    </Button>
                    <Button
                        type="button"
                        variant="destructive"
                        disabled={approving}
                        onClick={() => setRejectOpen(true)}
                    >
                        Tolak
                    </Button>
                </div>

                {targetBranches.length > 0 && (
                    <div className="rounded-lg border border-border bg-surface-raised/50">
                        <button
                            type="button"
                            onClick={() =>
                                setShowTargetOptions((prev) => !prev)
                            }
                            className="flex w-full cursor-pointer items-center justify-between gap-2 px-3 py-2 text-left text-xs font-medium text-ink hover:bg-surface-raised"
                        >
                            <span>
                                Koreksi Tujuan / Tambah Unit (Auto-Split)
                                {(targetModified ||
                                    additionalTargets.length > 0) && (
                                    <span className="ml-1.5 rounded bg-brand-soft px-1.5 py-0.5 text-[10px] font-semibold text-brand-deep dark:text-brand-strong">
                                        {[
                                            targetModified
                                                ? 'Tujuan diubah'
                                                : null,
                                            additionalTargets.length > 0
                                                ? `+${additionalTargets.length} unit`
                                                : null,
                                        ]
                                            .filter(Boolean)
                                            .join(' · ')}
                                    </span>
                                )}
                            </span>
                            {showTargetOptions ? (
                                <ChevronUp className="size-3.5 text-ink-subtle" />
                            ) : (
                                <ChevronDown className="size-3.5 text-ink-subtle" />
                            )}
                        </button>

                        {showTargetOptions && (
                            <div className="space-y-3 border-t border-border p-3">
                                <div className="space-y-2">
                                    <p className="text-[11px] font-semibold text-ink-muted">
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
                                        onChange={(next) =>
                                            setPrimaryTarget(next)
                                        }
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
                                            className="h-8 text-xs"
                                        />
                                    )}
                                </div>

                                <div className="space-y-2 border-t border-border/80 pt-3">
                                    <div className="flex items-center justify-between gap-2">
                                        <p className="text-[11px] font-semibold text-ink-muted">
                                            Unit Tambahan (Auto-Split WO Terkait)
                                        </p>
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            className="h-7 px-2 text-[11px]"
                                            disabled={additionalTargets.length >= 5}
                                            onClick={addExtraUnit}
                                        >
                                            <Plus
                                                className="size-3"
                                                aria-hidden="true"
                                            />
                                            Tambah Unit
                                        </Button>
                                    </div>

                                    {additionalTargets.map((extra, idx) => (
                                        <div
                                            key={extra.key}
                                            className="space-y-2 rounded-lg border border-border bg-card p-2.5"
                                        >
                                            <div className="flex items-center justify-between">
                                                <span className="text-[11px] font-semibold text-ink">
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
                                                                ? { ...t, notes: val }
                                                                : t,
                                                        ),
                                                    );
                                                }}
                                                className="h-8 text-xs"
                                            />
                                        </div>
                                    ))}

                                    {approveErrors.additional_targets && (
                                        <p className="text-xs text-danger">
                                            {approveErrors.additional_targets}
                                        </p>
                                    )}
                                </div>
                            </div>
                        )}
                    </div>
                )}

                <div className="border-t border-border pt-2.5">
                    <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setMergeOpen(true)}
                        className="w-full text-xs"
                    >
                        <GitMerge className="size-3.5" aria-hidden="true" />
                        Gabung ke WO Induk (Double WO)
                    </Button>
                </div>
            </section>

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
