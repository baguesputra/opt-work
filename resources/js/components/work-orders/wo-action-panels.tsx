import { useForm, router } from '@inertiajs/react';
import {
    CalendarClock,
    CheckCircle2,
    CircleCheck,
    Hourglass,
    Info,
    MessageSquarePlus,
    Play,
    Radio,
    RefreshCw,
    RotateCcw,
    Send,
    ShieldCheck,
    TriangleAlert,
    UserPlus,
    Users,
} from 'lucide-react';
import { useState } from 'react';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { statusLabel } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import type {
    EmployeeOption,
    ExtendRequestView,
    WorkOrderDetail,
} from '@/components/work-orders/wo-types';
import { useRequiredTenant } from '@/lib/tenant';
import { cn } from '@/lib/utils';
import { claimPool, reject, verifySubmit } from '@/routes/work-orders';
import {
    approve as approveExtendRequest,
    reject as rejectExtendRequest,
    store as storeExtendRequest,
} from '@/routes/work-orders/extend-requests';
import { formatDateTime } from '@/components/work-orders/wo-types';

/**
 * Contextual Action Ribbon Kontrol Eksekusi Unit untuk Admin/HOD/Pimpinan unit tujuan (non-pelaksana).
 */
export function UnitExecutionControlPanel({
    canManageTeam,
    canLogWork,
    canPlaceHold,
    canSubmitFinal,
    canRequestExtend,
    onOpenManageTeam,
    onOpenQuickLog,
    onOpenPlaceHold,
    onOpenSubmitFinal,
    onOpenExtendRequest,
}: {
    canManageTeam: boolean;
    canLogWork: boolean;
    canPlaceHold: boolean;
    canSubmitFinal: boolean;
    canRequestExtend: boolean;
    onOpenManageTeam: () => void;
    onOpenQuickLog: () => void;
    onOpenPlaceHold: () => void;
    onOpenSubmitFinal: () => void;
    onOpenExtendRequest: () => void;
}) {
    return (
        <section
            aria-label="Kontrol Eksekusi Unit"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand/25 bg-card px-4 py-2.5 shadow-card"
        >
            <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand">
                    <Users aria-hidden="true" className="size-4" />
                </span>
                <div className="min-w-0">
                    <h2 className="text-[13px] font-semibold text-ink">
                        Kontrol Eksekusi Unit
                    </h2>
                    <p className="truncate text-xs text-ink-muted">
                        Kelola tim shift, progres lapangan, kendala, atau
                        penyerahan hasil.
                    </p>
                </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                {canManageTeam && (
                    <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-8 text-xs"
                        onClick={onOpenManageTeam}
                    >
                        <Users className="size-3.5" aria-hidden="true" />
                        Kelola Tim / Shift
                    </Button>
                )}
                {canLogWork && (
                    <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-8 text-xs"
                        onClick={onOpenQuickLog}
                    >
                        <MessageSquarePlus className="size-3.5" aria-hidden="true" />
                        Catat Progres
                    </Button>
                )}
                {canPlaceHold && (
                    <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-8 border-amber-300 text-xs text-amber-800 hover:bg-amber-50 dark:border-amber-500/40 dark:text-amber-200"
                        onClick={onOpenPlaceHold}
                    >
                        <TriangleAlert className="size-3.5" aria-hidden="true" />
                        Kendala / Tunda
                    </Button>
                )}
                {canRequestExtend && (
                    <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-8 text-xs"
                        onClick={onOpenExtendRequest}
                    >
                        <CalendarClock className="size-3.5" aria-hidden="true" />
                        Ajukan Extend
                    </Button>
                )}
                {canSubmitFinal && (
                    <Button
                        type="button"
                        size="sm"
                        onClick={onOpenSubmitFinal}
                        className="h-8 bg-emerald-700 text-xs text-white hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
                    >
                        <Send className="size-3.5" aria-hidden="true" />
                        Serahkan Hasil Final
                    </Button>
                )}
            </div>
        </section>
    );
}

/**
 * FR-1.8: Contextual Action Ribbon verifikasi hasil submit — tombol aksi horizontal bersih,
 * form catatan revisi dibuka lewat dialog terfokus.
 */
export function VerifyPanel({ workOrderId }: { workOrderId: string }) {
    const tenant = useRequiredTenant('work-orders.verify-submit');

    const approveForm = useForm({});
    const rejectForm = useForm<{ revision_notes: string }>({
        revision_notes: '',
    });
    const [approveOpen, setApproveOpen] = useState(false);
    const [rejectOpen, setRejectOpen] = useState(false);

    return (
        <>
            <section
                aria-label="Verifikasi Hasil Pekerjaan"
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning/40 bg-warning-subtle/30 px-4 py-2.5 shadow-card"
            >
                <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-warning/15 text-warning-ink">
                        <ShieldCheck aria-hidden="true" className="size-4" />
                    </span>
                    <div className="min-w-0">
                        <h2 className="text-[13px] font-semibold text-ink">
                            Verifikasi Hasil Pekerjaan
                        </h2>
                        <p className="truncate text-xs text-ink-muted">
                            Setujui untuk menutup WO atau kembalikan ke
                            pelaksana untuk revisi.
                        </p>
                    </div>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    <Button
                        type="button"
                        size="sm"
                        className="h-8 text-xs"
                        disabled={approveForm.processing || rejectForm.processing}
                        onClick={() => setApproveOpen(true)}
                    >
                        <CircleCheck className="size-3.5" aria-hidden="true" />
                        Setujui &amp; Tutup WO
                    </Button>
                    <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={approveForm.processing || rejectForm.processing}
                        onClick={() => setRejectOpen(true)}
                        className="h-8 border-danger/35 bg-card text-xs text-danger hover:bg-danger-subtle"
                    >
                        <RotateCcw className="size-3.5" aria-hidden="true" />
                        Kembalikan Revisi
                    </Button>
                </div>
            </section>

            <ConfirmDialog
                open={approveOpen}
                onOpenChange={setApproveOpen}
                title="Tutup Work Order?"
                description="Tindakan ini akan menutup WO secara permanen dan tidak dapat dibatalkan."
                confirmLabel="Ya, tutup WO"
                cancelLabel="Batal"
                onConfirm={() =>
                    approveForm.post(
                        verifySubmit({ tenant, workOrder: workOrderId }).url,
                        { preserveScroll: true },
                    )
                }
                processing={approveForm.processing}
            />

            <Dialog
                open={rejectOpen}
                onOpenChange={(next) => {
                    setRejectOpen(next);
                    if (!next) rejectForm.clearErrors();
                }}
            >
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Kembalikan untuk Revisi</DialogTitle>
                        <DialogDescription>
                            Tuliskan bagian pekerjaan yang masih perlu diperbaiki
                            oleh tim pelaksana.
                        </DialogDescription>
                    </DialogHeader>
                    <form
                        className="space-y-4"
                        onSubmit={(event) => {
                            event.preventDefault();
                            rejectForm.post(
                                reject({ tenant, workOrder: workOrderId }).url,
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
                            <Label htmlFor="revision_notes" className="text-xs">
                                Catatan Revisi (wajib){' '}
                                <span className="text-danger">*</span>
                            </Label>
                            <Textarea
                                id="revision_notes"
                                rows={3}
                                required
                                placeholder="Jelaskan bagian yang perlu diperbaiki..."
                                value={rejectForm.data.revision_notes}
                                onChange={(event) =>
                                    rejectForm.setData(
                                        'revision_notes',
                                        event.target.value,
                                    )
                                }
                                aria-invalid={Boolean(
                                    rejectForm.errors.revision_notes,
                                )}
                            />
                            {rejectForm.errors.revision_notes && (
                                <p className="text-xs text-danger">
                                    {rejectForm.errors.revision_notes}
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
                                <RotateCcw className="size-3.5" aria-hidden="true" />
                                {rejectForm.processing
                                    ? 'Mengirim…'
                                    : 'Kirim Revisi'}
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>
        </>
    );
}

/**
 * FR-2.3: Dialog pengajuan extend deadline WO telat — maks 3 hari per request, maks 3× per WO.
 */
export function ExtendRequestDialog({
    open,
    onOpenChange,
    workOrderId,
}: {
    open: boolean;
    onOpenChange: (next: boolean) => void;
    workOrderId: string;
}) {
    const tenant = useRequiredTenant('work-orders.extend-requests.store');
    const form = useForm<{ days: number; reason: string }>({
        days: 1,
        reason: '',
    });

    return (
        <Dialog
            open={open}
            onOpenChange={(next) => {
                onOpenChange(next);
                if (!next) form.clearErrors();
            }}
        >
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
                        <CalendarClock
                            aria-hidden="true"
                            className="size-4 text-warning"
                        />
                        Ajukan Extend Deadline
                    </DialogTitle>
                    <DialogDescription>
                        Maksimal 3 hari kerja per pengajuan (hingga 3× per Work
                        Order).
                    </DialogDescription>
                </DialogHeader>

                <form
                    className="space-y-4"
                    onSubmit={(event) => {
                        event.preventDefault();
                        form.post(
                            storeExtendRequest({
                                tenant,
                                workOrder: workOrderId,
                            }).url,
                            {
                                preserveScroll: true,
                                onSuccess: () => {
                                    form.reset();
                                    onOpenChange(false);
                                },
                            },
                        );
                    }}
                >
                    <fieldset className="space-y-1.5">
                        <legend className="text-xs font-medium text-ink">
                            Tambahan hari kerja
                        </legend>
                        <div className="grid grid-cols-3 gap-2">
                            {[1, 2, 3].map((value) => (
                                <button
                                    key={value}
                                    type="button"
                                    onClick={() => form.setData('days', value)}
                                    className={cn(
                                        'cursor-pointer rounded-lg border py-2 text-xs font-semibold transition-colors',
                                        form.data.days === value
                                            ? 'border-brand bg-brand-soft text-brand'
                                            : 'border-border bg-card text-ink-muted hover:bg-surface-raised',
                                    )}
                                >
                                    +{value} Hari
                                </button>
                            ))}
                        </div>
                        {form.errors.days && (
                            <p className="text-xs text-danger">
                                {form.errors.days}
                            </p>
                        )}
                    </fieldset>

                    <div className="space-y-1.5">
                        <Label htmlFor="extend_reason" className="text-xs">
                            Alasan (wajib) <span className="text-danger">*</span>
                        </Label>
                        <Textarea
                            id="extend_reason"
                            rows={3}
                            required
                            placeholder="Jelaskan kendala atau kebutuhan perpanjangan deadline..."
                            value={form.data.reason}
                            onChange={(event) =>
                                form.setData('reason', event.target.value)
                            }
                            aria-invalid={Boolean(form.errors.reason)}
                        />
                        {form.errors.reason && (
                            <p className="text-xs text-danger">
                                {form.errors.reason}
                            </p>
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
                        <Button type="submit" disabled={form.processing}>
                            {form.processing ? 'Mengajukan…' : 'Ajukan Extend'}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

/**
 * Trigger ribbon kompak untuk mengajukan extend ketika user berada di tampilan
 * di mana UnitExecutionControlPanel / MyExecutionPanel tidak aktif.
 */
export function ExtendRequestTriggerCard({
    onOpen,
}: {
    onOpen: () => void;
}) {
    return (
        <section
            aria-label="Perpanjangan Deadline"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-2.5 shadow-card"
        >
            <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-warning-subtle text-warning-ink">
                    <CalendarClock aria-hidden="true" className="size-4" />
                </span>
                <div className="min-w-0">
                    <h2 className="text-[13px] font-semibold text-ink">
                        Perpanjangan Deadline
                    </h2>
                    <p className="truncate text-xs text-ink-muted">
                        Ajukan tambahan maksimal 3 hari kerja.
                    </p>
                </div>
            </div>
            <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 shrink-0 text-xs"
                onClick={onOpen}
            >
                Ajukan Extend
            </Button>
        </section>
    );
}

/**
 * FR-2.3: Ribbon status pengajuan extend yang masih berjalan,
 * dengan aksi Setujui & Tolak melalui dialog agar halaman tetap ringkas.
 */
export function ExtendStatusPanel({
    workOrderId,
    pendingRequest,
    canDecide,
}: {
    workOrderId: string;
    pendingRequest: ExtendRequestView;
    canDecide: boolean;
}) {
    const tenant = useRequiredTenant('work-orders.extend-requests.approve');

    const approveForm = useForm({});
    const rejectForm = useForm<{ reason: string }>({
        reason: '',
    });
    const [approveOpen, setApproveOpen] = useState(false);
    const [rejectOpen, setRejectOpen] = useState(false);

    const stageLabel =
        pendingRequest.status === 'pending_team_leader'
            ? 'Menunggu persetujuan Team Leader'
            : 'Menunggu persetujuan HOD';

    return (
        <>
            <section
                aria-label="Pengajuan Extend Deadline"
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning/35 bg-card px-4 py-2.5 shadow-card"
            >
                <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-warning-subtle text-warning-ink">
                        <Hourglass aria-hidden="true" className="size-4" />
                    </span>
                    <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                            <h2 className="text-[13px] font-semibold text-ink">
                                Pengajuan Extend +{pendingRequest.days} Hari Kerja
                            </h2>
                            <span className="rounded-sm border border-warning/30 bg-warning-subtle px-1.5 py-0.5 text-[10.5px] font-semibold text-warning-ink">
                                {stageLabel}
                            </span>
                        </div>
                        <p className="truncate text-xs text-ink-muted">
                            {pendingRequest.requester_name ?? '—'} ·{' '}
                            {formatDateTime(pendingRequest.created_at)}
                            {pendingRequest.reason
                                ? ` · "${pendingRequest.reason}"`
                                : ''}
                        </p>
                    </div>
                </div>

                {canDecide && (
                    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                        <Button
                            type="button"
                            size="sm"
                            className="h-8 text-xs"
                            disabled={
                                approveForm.processing || rejectForm.processing
                            }
                            onClick={() => setApproveOpen(true)}
                        >
                            Setujui Extend
                        </Button>
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={
                                approveForm.processing || rejectForm.processing
                            }
                            onClick={() => setRejectOpen(true)}
                            className="h-8 border-danger/35 text-xs text-danger hover:bg-danger-subtle"
                        >
                            Tolak Extend
                        </Button>
                    </div>
                )}
            </section>

            <ConfirmDialog
                open={approveOpen}
                onOpenChange={setApproveOpen}
                title="Setujui Extend Deadline?"
                description={`Ini akan menambah ${pendingRequest.days} hari kerja ke deadline WO.`}
                confirmLabel="Ya, setujui"
                cancelLabel="Batal"
                onConfirm={() =>
                    approveForm.post(
                        approveExtendRequest({
                            tenant,
                            workOrder: workOrderId,
                            extendRequest: pendingRequest.id,
                        }).url,
                        { preserveScroll: true },
                    )
                }
                processing={approveForm.processing}
            />

            <Dialog
                open={rejectOpen}
                onOpenChange={(next) => {
                    setRejectOpen(next);
                    if (!next) rejectForm.clearErrors();
                }}
            >
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Tolak Pengajuan Extend</DialogTitle>
                        <DialogDescription>
                            Berikan alasan penolakan agar unit terkait mendapat
                            catatan yang jelas.
                        </DialogDescription>
                    </DialogHeader>
                    <form
                        className="space-y-4"
                        onSubmit={(event) => {
                            event.preventDefault();
                            rejectForm.post(
                                rejectExtendRequest({
                                    tenant,
                                    workOrder: workOrderId,
                                    extendRequest: pendingRequest.id,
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
                            <Label
                                htmlFor="extend_reject_reason"
                                className="text-xs"
                            >
                                Alasan Penolakan (wajib){' '}
                                <span className="text-danger">*</span>
                            </Label>
                            <Textarea
                                id="extend_reject_reason"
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
                                {rejectForm.processing
                                    ? 'Menolak…'
                                    : 'Tolak Extend'}
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>
        </>
    );
}

/**
 * Callout status ringkas untuk observer/pemohon atau status terminal (closed/merged/cancelled).
 * Tidak mengulang metadata karena Detail & Properti Tiket selalu tampil persis di bawahnya.
 */
export function StatusCalloutCard({
    workOrder,
    assignees,
}: {
    workOrder: WorkOrderDetail;
    assignees: EmployeeOption[];
}) {
    const guidance = (() => {
        switch (workOrder.status) {
            case 'pending_dept_approval':
                return {
                    title: 'Menunggu Persetujuan Atasan Asal',
                    body: 'Pengajuan sedang menunggu persetujuan atasan divisi atau HOD pengaju sebelum diteruskan ke unit tujuan.',
                    tone: 'border-amber-200 bg-warning-subtle/60 text-warning-ink dark:border-amber-500/30',
                };
            case 'rejected_by_dept':
                return {
                    title: 'Ditolak Atasan / HOD Asal',
                    body: 'Pengajuan dikembalikan ke pemohon untuk diperbaiki dan diajukan ulang atau dibatalkan.',
                    tone: 'border-red-200 bg-danger-subtle/60 text-danger dark:border-red-500/30',
                };
            case 'waiting_hod':
                return {
                    title: 'Menunggu Penerimaan Unit Tujuan',
                    body: `Menunggu Admin atau Atasan/HOD ${workOrder.target_unit_label ?? workOrder.target_department?.nama_department ?? 'unit tujuan'} menerima & mendelegasikan pelaksana.`,
                    tone: 'border-blue-200 bg-info-subtle/60 text-info dark:border-blue-500/30',
                };
            case 'hod_approved':
            case 'scheduled':
                return {
                    title:
                        workOrder.status === 'scheduled'
                            ? 'Work Order Terjadwal'
                            : 'Diterima — Menunggu Penugasan Staf',
                    body: 'Admin / Atasan / HOD unit tujuan akan mendelegasikan staf pelaksana untuk menangani WO ini.',
                    tone: 'border-blue-200 bg-info-subtle/60 text-info dark:border-blue-500/30',
                };
            case 'assigned':
            case 'in_progress':
            case 'revision':
                if (
                    workOrder.dispatch_mode === 'team_pool' &&
                    assignees.length === 0
                ) {
                    return {
                        title: 'Terbuka di Papan Tim / Shift',
                        body: 'Menunggu teknisi shift yang sedang bertugas mengambil Work Order ini dari Papan Unit.',
                        tone: 'border-brand/30 bg-brand-soft/60 text-brand-deep dark:text-brand-strong',
                    };
                }
                return {
                    title:
                        workOrder.status === 'revision'
                            ? 'Sedang Dalam Revisi Pelaksana'
                            : 'Sedang Ditangani Pelaksana',
                    body:
                        assignees.length > 0
                            ? `Pelaksana aktif: ${assignees.map((a) => a.nama_employee).join(', ')}.`
                            : 'Pelaksana sedang mengerjakan permintaan ini.',
                    tone: 'border-blue-200 bg-info-subtle/60 text-info dark:border-blue-500/30',
                };
            case 'on_hold':
                return {
                    title: 'Work Order Tertunda (Kendala)',
                    body: 'Pengerjaan sedang dijeda sementara hingga kendala diselesaikan dan dilanjutkan kembali.',
                    tone: 'border-amber-200 bg-warning-subtle/60 text-warning-ink dark:border-amber-500/30',
                };
            case 'pending_verify':
                return {
                    title: 'Menunggu Verifikasi HOD',
                    body: 'Hasil pekerjaan sudah diserahkan pelaksana dan menunggu verifikasi penutupan dari pimpinan unit.',
                    tone: 'border-amber-200 bg-warning-subtle/60 text-warning-ink dark:border-amber-500/30',
                };
            case 'closed':
                return {
                    title: 'Work Order Selesai & Ditutup',
                    body: 'Seluruh pekerjaan telah diverifikasi dan diarsipkan.',
                    tone: 'border-emerald-200 bg-success-subtle/60 text-success dark:border-emerald-500/30',
                };
            case 'merged':
                return {
                    title: 'Permintaan Digabung ke WO Induk',
                    body: 'Tiket ini telah dikonsolidasikan ke WO Induk yang aktif. Pantau penyelesaiannya melalui tautan WO Induk.',
                    tone: 'border-blue-200 bg-info-subtle/60 text-info dark:border-blue-500/30',
                };
            case 'cancelled':
                return {
                    title: 'Work Order Dibatalkan',
                    body: 'Permintaan ini sudah dihentikan dan tidak diproses lebih lanjut.',
                    tone: 'border-border bg-surface-raised text-ink-muted',
                };
            default:
                return {
                    title: statusLabel(workOrder.status),
                    body: 'Pantau perkembangan status dan riwayat aktivitas di panel sebelah kiri.',
                    tone: 'border-border bg-surface-raised text-ink-muted',
                };
        }
    })();

    const Icon =
        workOrder.status === 'closed'
            ? CheckCircle2
            : Info;

    return (
        <section
            role="status"
            className={cn(
                'flex items-center gap-2.5 rounded-xl border px-4 py-2.5 text-xs shadow-card',
                guidance.tone,
            )}
        >
            <Icon className="size-4 shrink-0" aria-hidden="true" />
            <p className="min-w-0 leading-snug">
                <strong className="font-semibold">{guidance.title}</strong>
                <span className="mx-1.5 opacity-60">·</span>
                <span className="opacity-90">{guidance.body}</span>
            </p>
        </section>
    );
}

const NEXT_SHIFT_LABEL: Record<string, string> = {
    pagi: 'Shift Pagi',
    siang: 'Shift Siang',
    malam: 'Shift Malam',
    non_shift: 'Non-Shift',
};

export function OpenPoolClaimPanel({
    workOrderId,
    mode,
    targetPositionName,
    matchesPosition,
    activeAssignees,
    handoverFromName,
    handoverNextShift,
    handoverNotes,
}: {
    workOrderId: string;
    mode: 'claim' | 'join' | 'take_handover';
    targetPositionName?: string | null;
    matchesPosition?: boolean;
    activeAssignees: EmployeeOption[];
    handoverFromName?: string | null;
    handoverNextShift?: string | null;
    handoverNotes?: string | null;
}) {
    const tenant = useRequiredTenant('work-orders.claim-pool');
    const [submitting, setSubmitting] = useState(false);

    const isHandover = mode === 'take_handover';
    const isJoin = mode === 'join';

    const title = isHandover
        ? 'Ambil Alih Estafet Shift'
        : isJoin
          ? 'Gabung Bantu Pengerjaan'
          : 'Papan Unit · Siap Diambil';

    const description = isHandover
        ? 'Ambil alih WO dari shift sebelumnya — penugasan & timer Anda langsung aktif dalam 1 klik.'
        : isJoin
          ? `Sedang ditangani oleh ${activeAssignees.map((a) => a.nama_employee).join(', ')}. Klik di bawah jika Anda ikut turun membantu.`
          : 'WO ini terbuka untuk tim unit Anda. Klik ambil untuk menugaskan diri sendiri & langsung menjalankan timer.';

    const submitClaim = () => {
        if (submitting) return;
        setSubmitting(true);
        router.post(
            claimPool({ tenant, workOrder: workOrderId }).url,
            { mode },
            {
                preserveScroll: true,
                onFinish: () => setSubmitting(false),
            },
        );
    };

    const Icon = isHandover ? RefreshCw : isJoin ? UserPlus : Radio;

    return (
        <section
            aria-label={title}
            className={cn(
                'flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-2.5 shadow-card',
                isHandover
                    ? 'border-indigo-300 bg-indigo-50/75 dark:border-indigo-500/40 dark:bg-indigo-950/35'
                    : 'border-brand/35 bg-brand-soft/45',
            )}
        >
            <div className="flex min-w-0 items-center gap-2.5">
                <span
                    className={cn(
                        'flex size-8 shrink-0 items-center justify-center rounded-lg',
                        isHandover
                            ? 'bg-indigo-600/15 text-indigo-700 dark:text-indigo-300'
                            : 'bg-brand/15 text-brand',
                    )}
                >
                    <Icon aria-hidden="true" className="size-4" />
                </span>
                <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-[13px] font-semibold text-ink">
                            {title}
                        </h2>
                        {matchesPosition && (
                            <span className="shrink-0 rounded-full border border-emerald-200 bg-success-subtle px-2 py-0.5 text-[10px] font-semibold text-success">
                                Sesuai Keahlian
                            </span>
                        )}
                        {targetPositionName && !matchesPosition && (
                            <span className="rounded-sm border border-border bg-card/80 px-1.5 py-0.5 text-[10.5px] font-medium text-ink-muted">
                                Disarankan: {targetPositionName}
                            </span>
                        )}
                    </div>
                    <p className="truncate text-xs text-ink-muted">
                        {isHandover && (handoverFromName || handoverNotes)
                            ? `Dari ${handoverFromName ?? 'Shift sebelumnya'}${
                                  handoverNextShift
                                      ? ` → ${NEXT_SHIFT_LABEL[handoverNextShift] ?? handoverNextShift}`
                                      : ''
                              }${handoverNotes ? ` — "${handoverNotes}"` : ''}`
                            : description}
                    </p>
                </div>
            </div>

            <Button
                type="button"
                size="sm"
                disabled={submitting}
                onClick={submitClaim}
                className={cn(
                    'h-8 shrink-0 text-xs',
                    isHandover &&
                        'bg-indigo-700 text-white hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500',
                )}
            >
                <Play className="size-3.5" aria-hidden="true" />
                {submitting
                    ? 'Memproses…'
                    : isHandover
                      ? 'Ambil Estafet & Mulai'
                      : isJoin
                        ? 'Gabung Bantu & Mulai'
                        : 'Ambil & Mulai Kerjakan'}
            </Button>
        </section>
    );
}

/**
 * 3A: Banner Estafet Shift saat teknisi menyelesaikan shift dan menandai
 * pekerjaan masih perlu dilanjutkan pada shift berikutnya.
 */
export function ShiftHandoverBanner({
    handover,
    progressPercent,
    canManageTeam,
    isAssignee,
    canStartTime,
    canTakeHandover = false,
    onOpenHandoverTeam,
    onStartShiftNow,
    onTakeHandover,
}: {
    handover: {
        awaiting: boolean;
        requested_at: string | null;
        next_shift_label: string | null;
        notes: string | null;
        from_employee_name: string | null;
    };
    progressPercent: number;
    canManageTeam: boolean;
    isAssignee: boolean;
    canStartTime: boolean;
    canTakeHandover?: boolean;
    onOpenHandoverTeam: () => void;
    onStartShiftNow: () => void;
    onTakeHandover?: () => void;
}) {
    if (!handover.awaiting) {
        return null;
    }

    return (
        <section
            role="status"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50/75 px-4 py-2.5 text-xs shadow-card dark:border-indigo-500/35 dark:bg-indigo-950/35"
        >
            <div className="flex min-w-0 items-start gap-2.5">
                <RefreshCw
                    aria-hidden="true"
                    className="mt-0.5 size-4 shrink-0 text-indigo-700 dark:text-indigo-300"
                />
                <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-indigo-950 dark:text-indigo-100">
                            Menunggu Estafet Shift Berikutnya
                        </span>
                        <span className="rounded border border-indigo-200 bg-card px-1.5 py-0.5 font-mono text-[10px] font-semibold text-indigo-800 tabular-nums dark:border-indigo-500/40 dark:text-indigo-200">
                            Progres {progressPercent}%
                        </span>
                        {handover.next_shift_label && (
                            <span className="rounded bg-indigo-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                                Target:{' '}
                                {NEXT_SHIFT_LABEL[handover.next_shift_label] ??
                                    handover.next_shift_label}
                            </span>
                        )}
                    </div>
                    <p className="text-indigo-900/90 dark:text-indigo-200">
                        {handover.from_employee_name ? (
                            <strong>{handover.from_employee_name}</strong>
                        ) : (
                            'Pelaksana shift sebelumnya'
                        )}{' '}
                        selesai shift
                        {handover.requested_at
                            ? ` (${formatDateTime(handover.requested_at)})`
                            : ''}
                        {handover.notes ? ` — "${handover.notes}"` : '.'}
                    </p>
                </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
                {canTakeHandover && onTakeHandover && (
                    <Button
                        type="button"
                        size="sm"
                        onClick={onTakeHandover}
                        className="h-8 bg-indigo-700 text-xs text-white hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500"
                    >
                        <Play className="size-3.5" aria-hidden="true" />
                        Ambil Estafet &amp; Mulai
                    </Button>
                )}
                {canManageTeam && (
                    <Button
                        type="button"
                        size="sm"
                        variant={canTakeHandover ? 'outline' : 'default'}
                        onClick={onOpenHandoverTeam}
                        className={cn(
                            'h-8 text-xs',
                            !canTakeHandover &&
                                'bg-indigo-700 text-white hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500',
                        )}
                    >
                        <Users className="size-3.5" aria-hidden="true" />
                        Oper ke Shift Berikutnya
                    </Button>
                )}
                {isAssignee && canStartTime && (
                    <Button
                        type="button"
                        size="sm"
                        variant={canManageTeam ? 'outline' : 'default'}
                        onClick={onStartShiftNow}
                        className="h-8 text-xs"
                    >
                        <Play className="size-3.5" aria-hidden="true" />
                        Lanjutkan Shift Sekarang
                    </Button>
                )}
            </div>
        </section>
    );
}
