import { Head, Link, router, useForm, usePage } from '@inertiajs/react';
import {
    AlertCircle,
    ArrowLeft,
    Ban,
    CalendarRange,
    Check,
    CheckCircle2,
    ClipboardCheck,
    Copy,
    Database,
    ExternalLink,
    FileCheck2,
    FileText,
    GitMerge,
    History,
    Hourglass,
    ImageIcon,
    Inbox,
    Link2,
    Lock,
    Pencil,
    Plus,
    Radio,
    RefreshCw,
    TriangleAlert,
    UserCheck,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { CategoryBadge } from '@/components/category-badge';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { StatusBadge, statusLabel, type WoStatus } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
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
import { Separator } from '@/components/ui/separator';
import { Textarea } from '@/components/ui/textarea';
import {
    ActiveHoldBanner,
    HoldHistoryStrip,
    PlaceHoldDialog,
} from '@/components/work-orders/hold-blocker-panel';
import {
    formatMinutesCompact,
    ShiftLogDialog,
    ShiftWorkLogSection,
} from '@/components/work-orders/shift-work-log-section';
import {
    ExtendRequestDialog,
    ExtendRequestTriggerCard,
    ExtendStatusPanel,
    OpenPoolClaimPanel,
    ShiftHandoverBanner,
    StatusCalloutCard,
    UnitExecutionControlPanel,
    VerifyPanel,
} from '@/components/work-orders/wo-action-panels';
import { WoBeforeAfterCard } from '@/components/work-orders/wo-before-after-card';
import {
    ManageTeamDialog,
    MyExecutionPanel,
    SubmitResultDialog,
} from '@/components/work-orders/wo-execution-panel';
import { WoOriginApprovalPanel } from '@/components/work-orders/wo-origin-approval-panel';
import {
    DeadlineChip,
    WoPropertiesInspector,
} from '@/components/work-orders/wo-properties-inspector';
import { WoTargetDecisionPanel } from '@/components/work-orders/wo-target-decision-panel';
import {
    actionLabel,
    formatCurrency,
    formatDate,
    formatDateTime,
    type PlanningView,
    type ShowPageProps,
    type WorkDataView,
    type WorkOrderDetail,
} from '@/components/work-orders/wo-types';
import { WoWorkflowStepper } from '@/components/work-orders/wo-workflow-stepper';
import {
    PersonnelRequirementField,
    WorkOrderTargetPicker,
    WorkTypeSelector,
    type TargetBranchOption,
    type WorkTypeOption,
} from '@/components/work-orders/work-order-target-fields';
import { useRequiredTenant } from '@/lib/tenant';
import { cn } from '@/lib/utils';
import {
    index as dailyWorkIndex,
    team as dailyWorkTeam,
} from '@/routes/daily-work';
import {
    approvals as workOrderApprovals,
    claimPool as claimPoolWorkOrder,
    create as createWorkOrder,
    edit as editWorkOrder,
    finalize as finalizeWorkOrder,
    index as workOrdersIndex,
    my as myWorkOrders,
    show as showWorkOrder,
} from '@/routes/work-orders';
import workTime from '@/routes/work-orders/work-time';
import { show as showAttachment } from '@/routes/work-orders/attachments';
import {
    cancel as cancelRequestAction,
    resubmit as resubmitRequestAction,
    update as updateRequestAction,
} from '@/routes/work-orders/request';
import {
    approve as approveScheduleExtend,
    reject as rejectScheduleExtend,
    update as updatePlanningDetails,
} from '@/routes/work-planning';

type WorkOrder = WorkOrderDetail;
type PageProps = ShowPageProps;

/** Statuses where the HOD review decision is still open. */
const REVIEWABLE: WoStatus[] = ['waiting_hod', 'hod_approved', 'scheduled'];

/** Statuses where personnel can be (re-)assigned. */
const ASSIGNABLE: WoStatus[] = ['hod_approved', 'scheduled', 'assigned'];

/** Statuses where the pelaksana may submit execution results (FR-1.7). */
const SUBMITTABLE: WoStatus[] = ['assigned', 'in_progress', 'revision'];

/** Statuses where the HOD may verify the submitted result (FR-1.8). */
const VERIFYABLE: WoStatus[] = ['pending_verify'];

/**
 * FR-3.1–3.3: Arsip Penyelesaian & Analitik Post-Mortem (1:1 pada WO closed).
 * Append-only: setelah difinalisasi sekali, keempat field analitik terkunci permanen.
 */
function PostMortemCard({
    workOrderId,
    workData,
    canFinalize,
    tenant,
}: {
    workOrderId: string;
    workData: WorkDataView;
    canFinalize: boolean;
    tenant: string;
}) {
    const isFinalized = workData.finalized_at !== null;
    const form = useForm({
        prediksi_penyebab: '',
        tindakan: '',
        hasil_kesimpulan: '',
        saran_solusi: '',
    });

    const submitPostMortem = (event: React.FormEvent) => {
        event.preventDefault();
        form.post(
            finalizeWorkOrder({ tenant, workOrder: workOrderId }).url,
            { preserveScroll: true },
        );
    };

    return (
        <section
            id="post-mortem"
            className="space-y-4 rounded-xl border border-border bg-card p-4 shadow-card sm:p-5"
        >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
                <div className="flex items-center gap-2">
                    <Database
                        aria-hidden="true"
                        className="size-4 text-brand"
                    />
                    <h2 className="text-sm font-semibold text-ink">
                        Arsip Penyelesaian &amp; Analitik Post-Mortem
                    </h2>
                </div>
                <span
                    className={cn(
                        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold',
                        isFinalized
                            ? 'border-success/30 bg-success-subtle text-success-ink'
                            : 'border-warning/30 bg-warning-subtle text-warning-ink',
                    )}
                >
                    {isFinalized ? (
                        <>
                            <Lock aria-hidden="true" className="size-3" />
                            Terkunci Permanen
                        </>
                    ) : (
                        <>
                            <Hourglass aria-hidden="true" className="size-3" />
                            Menunggu Analitik
                        </>
                    )}
                </span>
            </div>

            <dl
                className={cn(
                    'grid grid-cols-2 gap-3 text-xs',
                    workData.active_man_hours !== undefined ||
                        workData.on_hold_hours !== undefined
                        ? 'sm:grid-cols-3'
                        : 'sm:grid-cols-4',
                )}
            >
                <div className="rounded-lg border border-border/70 bg-surface-raised/60 px-3 py-2">
                    <dt className="text-[11px] text-ink-muted">Mulai Aktual</dt>
                    <dd className="mt-0.5 font-semibold text-ink tabular-nums">
                        {workData.tgl_mulai_aktual
                            ? formatDate(workData.tgl_mulai_aktual)
                            : '—'}
                    </dd>
                </div>
                <div className="rounded-lg border border-border/70 bg-surface-raised/60 px-3 py-2">
                    <dt className="text-[11px] text-ink-muted">Selesai Aktual</dt>
                    <dd className="mt-0.5 font-semibold text-ink tabular-nums">
                        {workData.tgl_selesai_aktual
                            ? formatDate(workData.tgl_selesai_aktual)
                            : '—'}
                    </dd>
                </div>
                <div className="rounded-lg border border-border/70 bg-surface-raised/60 px-3 py-2">
                    <dt className="text-[11px] text-ink-muted">Durasi Kerja (Lead Bersih)</dt>
                    <dd className="mt-0.5 font-mono font-semibold text-ink tabular-nums">
                        {workData.net_lead_hours ?? workData.jam_pengerjaan ?? '—'} jam
                    </dd>
                </div>
                <div className="rounded-lg border border-border/70 bg-surface-raised/60 px-3 py-2">
                    <dt className="text-[11px] text-ink-muted">PIC Verifikator</dt>
                    <dd className="mt-0.5 truncate font-semibold text-ink">
                        {workData.pic_lead_name ?? '—'}
                    </dd>
                </div>
                {(workData.active_man_hours !== undefined ||
                    workData.on_hold_hours !== undefined) && (
                    <>
                        <div className="rounded-lg border border-border/70 bg-surface-raised/60 px-3 py-2">
                            <dt className="text-[11px] text-ink-muted">
                                Jam Kerja Efektif (Man-Hours)
                            </dt>
                            <dd className="mt-0.5 font-mono font-semibold text-brand-deep tabular-nums dark:text-brand-strong">
                                {workData.active_man_hours ?? '0.00'} jam
                            </dd>
                        </div>
                        <div className="rounded-lg border border-border/70 bg-surface-raised/60 px-3 py-2">
                            <dt className="text-[11px] text-ink-muted">
                                Total Waktu Tertunda
                            </dt>
                            <dd className="mt-0.5 font-mono font-semibold text-warning-ink tabular-nums">
                                {workData.on_hold_hours ?? '0.00'} jam
                            </dd>
                        </div>
                    </>
                )}
            </dl>

            {workData.pekerja.length > 0 && (
                <div>
                    <p className="text-[11px] font-semibold tracking-wider text-ink-subtle uppercase">
                        Arsip Pelaksana ({workData.pekerja.length})
                    </p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {workData.pekerja.map((pekerja) => (
                            <span
                                key={pekerja.id}
                                className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-raised px-2.5 py-0.5 text-xs text-ink"
                            >
                                {pekerja.nama_employee}
                                <span className="font-mono text-[10px] text-ink-subtle uppercase">
                                    {pekerja.role_pekerja}
                                </span>
                            </span>
                        ))}
                    </div>
                </div>
            )}

            {isFinalized ? (
                <div className="space-y-3 border-t border-border pt-4">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="rounded-lg border border-border/70 bg-surface-raised/40 p-3">
                            <p className="text-[11px] font-semibold tracking-wider text-ink-subtle uppercase">
                                Prediksi Penyebab
                            </p>
                            <p className="mt-1.5 text-sm leading-relaxed whitespace-pre-line text-ink">
                                {workData.prediksi_penyebab ?? '—'}
                            </p>
                        </div>
                        <div className="rounded-lg border border-border/70 bg-surface-raised/40 p-3">
                            <p className="text-[11px] font-semibold tracking-wider text-ink-subtle uppercase">
                                Tindakan yang Diambil
                            </p>
                            <p className="mt-1.5 text-sm leading-relaxed whitespace-pre-line text-ink">
                                {workData.tindakan ?? '—'}
                            </p>
                        </div>
                        <div className="rounded-lg border border-border/70 bg-surface-raised/40 p-3">
                            <p className="text-[11px] font-semibold tracking-wider text-ink-subtle uppercase">
                                Hasil Kesimpulan
                            </p>
                            <p className="mt-1.5 text-sm leading-relaxed whitespace-pre-line text-ink">
                                {workData.hasil_kesimpulan ?? '—'}
                            </p>
                        </div>
                        <div className="rounded-lg border border-border/70 bg-surface-raised/40 p-3">
                            <p className="text-[11px] font-semibold tracking-wider text-ink-subtle uppercase">
                                Saran Solusi
                            </p>
                            <p className="mt-1.5 text-sm leading-relaxed whitespace-pre-line text-ink">
                                {workData.saran_solusi ?? '—'}
                            </p>
                        </div>
                    </div>
                    <p className="flex items-center gap-1.5 text-[11px] text-ink-muted">
                        <FileCheck2 aria-hidden="true" className="size-3.5 text-success" />
                        Difinalisasi pada{' '}
                        <span className="font-medium text-ink tabular-nums">
                            {workData.finalized_at
                                ? formatDateTime(workData.finalized_at)
                                : '—'}
                        </span>{' '}
                        (record bersifat append-only dan tidak dapat diubah).
                    </p>
                </div>
            ) : canFinalize ? (
                <form
                    onSubmit={submitPostMortem}
                    className="space-y-3 border-t border-border pt-4"
                >
                    <p className="text-xs leading-relaxed text-ink-muted">
                        Catatan post-mortem untuk arsip{' '}
                        <span className="font-mono font-semibold text-ink">
                            {workData.no_kerja}
                        </span>{' '}
                        hanya dapat diisi <strong>satu kali</strong> — setelah
                        disimpan, analitik terkunci permanen.
                    </p>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="space-y-1.5">
                            <Label
                                htmlFor="pm_prediksi_penyebab"
                                className="text-xs"
                            >
                                Prediksi Penyebab
                            </Label>
                            <Textarea
                                id="pm_prediksi_penyebab"
                                rows={2}
                                value={form.data.prediksi_penyebab}
                                onChange={(e) =>
                                    form.setData(
                                        'prediksi_penyebab',
                                        e.target.value,
                                    )
                                }
                                placeholder="Akar masalah / penyebab kerusakan..."
                                aria-invalid={Boolean(
                                    form.errors.prediksi_penyebab,
                                )}
                            />
                            {form.errors.prediksi_penyebab && (
                                <p className="text-xs text-danger">
                                    {form.errors.prediksi_penyebab}
                                </p>
                            )}
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="pm_tindakan" className="text-xs">
                                Tindakan yang Diambil
                            </Label>
                            <Textarea
                                id="pm_tindakan"
                                rows={2}
                                value={form.data.tindakan}
                                onChange={(e) =>
                                    form.setData('tindakan', e.target.value)
                                }
                                placeholder="Langkah perbaikan yang dilakukan..."
                                aria-invalid={Boolean(form.errors.tindakan)}
                            />
                            {form.errors.tindakan && (
                                <p className="text-xs text-danger">
                                    {form.errors.tindakan}
                                </p>
                            )}
                        </div>

                        <div className="space-y-1.5">
                            <Label
                                htmlFor="pm_hasil_kesimpulan"
                                className="text-xs"
                            >
                                Hasil Kesimpulan
                            </Label>
                            <Textarea
                                id="pm_hasil_kesimpulan"
                                rows={2}
                                value={form.data.hasil_kesimpulan}
                                onChange={(e) =>
                                    form.setData(
                                        'hasil_kesimpulan',
                                        e.target.value,
                                    )
                                }
                                placeholder="Kondisi akhir setelah perbaikan..."
                                aria-invalid={Boolean(
                                    form.errors.hasil_kesimpulan,
                                )}
                            />
                            {form.errors.hasil_kesimpulan && (
                                <p className="text-xs text-danger">
                                    {form.errors.hasil_kesimpulan}
                                </p>
                            )}
                        </div>

                        <div className="space-y-1.5">
                            <Label
                                htmlFor="pm_saran_solusi"
                                className="text-xs"
                            >
                                Saran Solusi
                            </Label>
                            <Textarea
                                id="pm_saran_solusi"
                                rows={2}
                                value={form.data.saran_solusi}
                                onChange={(e) =>
                                    form.setData('saran_solusi', e.target.value)
                                }
                                placeholder="Rekomendasi pencegahan ke depan..."
                                aria-invalid={Boolean(form.errors.saran_solusi)}
                            />
                            {form.errors.saran_solusi && (
                                <p className="text-xs text-danger">
                                    {form.errors.saran_solusi}
                                </p>
                            )}
                        </div>
                    </div>

                    <div className="flex justify-end">
                        <Button
                            type="submit"
                            size="sm"
                            disabled={form.processing}
                        >
                            <Lock aria-hidden="true" className="size-3.5" />
                            Kunci Analitik Permanen
                        </Button>
                    </div>
                </form>
            ) : (
                <div className="border-t border-border pt-3 text-xs text-ink-muted">
                    Analitik post-mortem belum diisi oleh pimpinan departemen
                    terkait.
                </div>
            )}
        </section>
    );
}

/**
 * Detail Work Order (FR-1.x) — CMMS Split Sheet (8/4).
 * Command Header menyatu dengan Stepper, Kolom Kiri (8/12) memusatkan Job Brief,
 * bukti foto terpadu, catatan eksekusi & stream aktivitas; Kolom Kanan (4/12 sticky)
 * memprioritaskan 1 kartu aksi peran + Properties Inspector terstruktur.
 */
export default function ShowWorkOrder(props: PageProps) {
    const { workOrder, employees, assignees, events, flash } = props;
    const { auth } = usePage<PageProps>().props;
    const tenant = useRequiredTenant('work-orders.show');

    const [copiedWo, setCopiedWo] = useState(false);
    const [copiedLink, setCopiedLink] = useState(false);
    const [showAllEvents, setShowAllEvents] = useState(false);
    const [lightbox, setLightbox] = useState<{ url: string; alt: string } | null>(
        null,
    );
    const [shiftDialog, setShiftDialog] = useState<{
        open: boolean;
        mode: 'shift_done' | 'progress_update';
    }>({ open: false, mode: 'progress_update' });
    const [holdDialogOpen, setHoldDialogOpen] = useState(false);
    const [manageTeamOpen, setManageTeamOpen] = useState(false);
    const [teamDialogMode, setTeamDialogMode] = useState<'manage' | 'handover'>(
        'manage',
    );
    const [submitDialogOpen, setSubmitDialogOpen] = useState(false);
    const [extendDialogOpen, setExtendDialogOpen] = useState(false);
    const [activityTab, setActivityTab] = useState<'logs' | 'holds' | 'events'>(
        () =>
            (props.work_logs?.length ?? 0) > 0 || props.can_log_work
                ? 'logs'
                : 'events',
    );

    const canReview =
        props.can_review_target ??
        (auth.can?.['work-order.review'] ?? false);
    const canAssign =
        props.can_assign_target ??
        (auth.can?.['work-order.assign'] ?? false);
    const canSubmit =
        props.can_submit_result ?? (auth.can?.['work-order.submit'] ?? false);
    const canVerify =
        props.can_verify_target ?? (auth.can?.['work-order.verify'] ?? false);
    const canEditWo =
        Boolean(auth.can?.['work-order.update']) &&
        !['closed', 'cancelled', 'merged'].includes(workOrder.status);
    const canExtend = auth.can?.['work-order.extend'] ?? false;
    const canExtendApprove = auth.can?.['work-order.extend-approve'] ?? false;
    const canRequestExtend = props.can_request_extend;
    const canDecideExtend = props.can_decide_extend;
    const isAccident = workOrder.category === 'accident';
    const reviewable = REVIEWABLE.includes(workOrder.status);
    const assignable = ASSIGNABLE.includes(workOrder.status);
    const submittable = SUBMITTABLE.includes(workOrder.status);
    const verifyable = VERIFYABLE.includes(workOrder.status);

    const pendingExtend = props.extend_requests.find(
        (request) =>
            request.status === 'pending_team_leader' ||
            request.status === 'pending_hod',
    );

    const canHandleTarget =
        props.can_handle_target ??
        ((canReview || canAssign) && (reviewable || assignable));
    const showUnifiedTargetPanel =
        canHandleTarget && (reviewable || assignable);
    const canShowManageTeamInInspector = Boolean(
        props.can_manage_team && !showUnifiedTargetPanel,
    );
    const canSubmitFinal = Boolean(canSubmit && submittable);

    const hasUnitExecutionControls = Boolean(
        !props.is_assignee &&
            (canShowManageTeamInInspector ||
                props.can_log_work ||
                props.can_place_hold ||
                canSubmitFinal),
    );

    const poolActionMode: 'claim' | 'join' | 'take_handover' | null =
        props.can_take_handover
            ? 'take_handover'
            : props.can_claim_pool
              ? 'claim'
              : props.can_join_pool
                ? 'join'
                : null;

    const hasPrimaryAction = Boolean(
        props.is_assignee ||
            poolActionMode !== null ||
            hasUnitExecutionControls ||
            props.can_decide_request ||
            props.can_edit_request ||
            showUnifiedTargetPanel ||
            (canVerify && verifyable) ||
            canRequestExtend ||
            (pendingExtend && (canExtend || canExtendApprove)) ||
            (props.planning !== null &&
                (props.can_update_planning || props.can_decide_schedule)),
    );

    const hasSecondaryAction = Boolean(props.can_cancel_request);

    const visibleEvents = useMemo(
        () => (showAllEvents ? events : events.slice(0, 5)),
        [events, showAllEvents],
    );

    const execSummary = props.execution_summary ?? {
        progress_percent: workOrder.progress_percent ?? 0,
        total_logged_minutes: 0,
        total_sessions: 0,
        unique_workers: 0,
        total_hold_minutes: workOrder.total_hold_minutes ?? 0,
    };

    const showExecutionStrip = Boolean(
        [
            'assigned',
            'in_progress',
            'on_hold',
            'revision',
            'pending_verify',
            'closed',
            'overdue',
            'escalated',
        ].includes(workOrder.status) ||
            execSummary.total_sessions > 0 ||
            assignees.length > 0,
    );

    const beforeAttachments = workOrder.attachments ?? [];
    const afterAttachments = workOrder.result_attachments ?? [];
    const hasBefore = beforeAttachments.length > 0;
    const hasAfter = afterAttachments.length > 0;
    const showBeforeAfterComparison =
        (['pending_verify', 'closed'].includes(workOrder.status) || hasAfter) &&
        (hasBefore || hasAfter);

    const hasNotesOrPlanningOrResult = Boolean(
        workOrder.hod_notes ||
            workOrder.assignment_notes ||
            props.planning !== null ||
            workOrder.result_notes !== null,
    );

    const handleCopyWo = async () => {
        try {
            await navigator.clipboard?.writeText(workOrder.nomor_wo);
            setCopiedWo(true);
            window.setTimeout(() => setCopiedWo(false), 1800);
        } catch {
            // Clipboard API not available
        }
    };

    const handleCopyLink = async () => {
        try {
            await navigator.clipboard?.writeText(window.location.href);
            setCopiedLink(true);
            window.setTimeout(() => setCopiedLink(false), 1800);
        } catch {
            // Clipboard API not available
        }
    };

    const showPostMortemShortcut = Boolean(
        workOrder.status === 'closed' &&
            props.work_data !== null &&
            props.work_data.finalized_at === null &&
            props.can_finalize_post_mortem,
    );

    const queueShortcut = (() => {
        if (props.is_assignee) {
            return {
                label: 'Tugasan Saya',
                href: myWorkOrders({ tenant }),
                icon: UserCheck,
            };
        }
        if (poolActionMode !== null) {
            return {
                label: 'Papan Unit',
                href: myWorkOrders({ tenant }, { query: { view: 'pool' } }),
                icon: Radio,
            };
        }
        if (props.can_decide_request) {
            return {
                label: 'Persetujuan',
                href: workOrderApprovals({ tenant }),
                icon: ClipboardCheck,
            };
        }
        if (
            showUnifiedTargetPanel ||
            (canVerify && verifyable) ||
            canShowManageTeamInInspector
        ) {
            return {
                label: 'Inbox Unit',
                href: workOrdersIndex({ tenant }, { query: { tab: 'unit' } }),
                icon: Inbox,
            };
        }
        return null;
    })();

    return (
        <>
            <Head title={`${workOrder.nomor_wo} — ${workOrder.title}`} />

            <div className="mx-auto w-full max-w-[1380px] space-y-4">
                {/* LEVEL 1: Unified CMMS Command Header + Integrated Stepper */}
                <header className="overflow-hidden rounded-xl border border-border bg-card shadow-card">
                    <div className="space-y-2.5 px-4 pt-3.5 pb-3 sm:px-5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                                <Button
                                    asChild
                                    variant="ghost"
                                    size="sm"
                                    className="h-7 px-2 text-xs text-ink-muted hover:text-ink"
                                >
                                    <Link href={workOrdersIndex({ tenant })}>
                                        <ArrowLeft
                                            className="size-3.5"
                                            aria-hidden="true"
                                        />
                                        Daftar
                                    </Link>
                                </Button>
                                {queueShortcut && (() => {
                                    const QIcon = queueShortcut.icon;
                                    return (
                                        <Button
                                            asChild
                                            variant="ghost"
                                            size="sm"
                                            className="h-7 px-2 text-xs text-ink-muted hover:text-ink"
                                        >
                                            <Link href={queueShortcut.href}>
                                                <QIcon
                                                    className="size-3.5"
                                                    aria-hidden="true"
                                                />
                                                {queueShortcut.label}
                                            </Link>
                                        </Button>
                                    );
                                })()}
                                <span
                                    aria-hidden="true"
                                    className="h-4 w-px bg-border"
                                />
                                <button
                                    type="button"
                                    onClick={handleCopyWo}
                                    title="Salin nomor Work Order"
                                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-sm border border-border bg-surface-raised px-2 py-0.5 font-mono text-xs font-semibold text-ink transition-colors hover:border-brand/40 hover:bg-brand-soft/40"
                                >
                                    {workOrder.nomor_wo}
                                    {copiedWo ? (
                                        <Check
                                            className="size-3 text-success"
                                            aria-hidden="true"
                                        />
                                    ) : (
                                        <Copy
                                            className="size-3 text-ink-subtle"
                                            aria-hidden="true"
                                        />
                                    )}
                                </button>
                                <CategoryBadge category={workOrder.category} />
                                <StatusBadge status={workOrder.status} />
                                <DeadlineChip
                                    state={workOrder.deadline_state}
                                    label={workOrder.deadline_label}
                                />
                                {workOrder.dispatch_mode === 'team_pool' &&
                                    assignees.length === 0 && (
                                        <span className="inline-flex items-center gap-1 rounded-sm border border-brand/25 bg-brand-soft px-2 py-0.5 text-xs font-semibold text-brand-deep dark:text-brand-strong">
                                            <Radio
                                                className="size-3"
                                                aria-hidden="true"
                                            />
                                            Open Pool · Belum Diambil
                                        </span>
                                    )}
                                {props.shift_handover?.awaiting && (
                                    <span className="inline-flex items-center gap-1 rounded-sm border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-indigo-800 dark:border-indigo-500/35 dark:bg-indigo-950/60 dark:text-indigo-200">
                                        <RefreshCw
                                            className="size-3"
                                            aria-hidden="true"
                                        />
                                        Estafet Shift
                                    </span>
                                )}
                                {workOrder.is_cross_branch &&
                                    workOrder.tenant &&
                                    workOrder.target_tenant && (
                                        <span className="inline-flex items-center rounded-sm border border-brand/25 bg-brand-soft px-2 py-0.5 font-mono text-[11px] font-semibold text-brand-deep uppercase dark:text-brand-strong">
                                            {workOrder.tenant.code} →{' '}
                                            {workOrder.target_tenant.code}
                                        </span>
                                    )}
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="h-8 text-xs"
                                    onClick={handleCopyLink}
                                >
                                    {copiedLink ? (
                                        <Check
                                            className="size-3.5 text-success"
                                            aria-hidden="true"
                                        />
                                    ) : (
                                        <Link2
                                            className="size-3.5"
                                            aria-hidden="true"
                                        />
                                    )}
                                    {copiedLink ? 'Tersalin' : 'Salin Tautan'}
                                </Button>
                                {showPostMortemShortcut && (
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        className="h-8 border-warning/40 text-xs text-warning-ink hover:bg-warning-subtle"
                                        onClick={() =>
                                            document
                                                .getElementById('post-mortem')
                                                ?.scrollIntoView({
                                                    behavior: 'smooth',
                                                })
                                        }
                                    >
                                        <Database
                                            className="size-3.5"
                                            aria-hidden="true"
                                        />
                                        Isi Post-Mortem
                                    </Button>
                                )}
                                {canEditWo && (
                                    <Button
                                        asChild
                                        variant="outline"
                                        size="sm"
                                        className="h-8 text-xs"
                                    >
                                        <Link
                                            href={editWorkOrder({
                                                tenant,
                                                workOrder: workOrder.id,
                                            })}
                                        >
                                            <Pencil
                                                className="size-3.5"
                                                aria-hidden="true"
                                            />
                                            Edit WO
                                        </Link>
                                    </Button>
                                )}
                                {auth.can?.['work-order.create'] && (
                                    <Button
                                        asChild
                                        size="sm"
                                        className="h-8 text-xs"
                                    >
                                        <Link
                                            href={createWorkOrder({ tenant })}
                                        >
                                            <Plus
                                                className="size-3.5"
                                                aria-hidden="true"
                                            />
                                            Buat WO
                                        </Link>
                                    </Button>
                                )}
                            </div>
                        </div>

                        <h1 className="text-lg leading-snug font-bold tracking-[-0.015em] text-ink sm:text-xl">
                            {workOrder.title}
                        </h1>
                    </div>

                    <div className="border-t border-border/70 bg-surface-raised/40 px-4 py-2 sm:px-5">
                        <WoWorkflowStepper
                            variant="inline"
                            status={workOrder.status}
                            events={events}
                            progressPercent={
                                props.execution_summary?.progress_percent ??
                                workOrder.progress_percent ??
                                null
                            }
                        />
                    </div>
                </header>

                {/* Daily Work Escalation Provenance Banner */}
                {props.source_daily_work && (() => {
                    const src = props.source_daily_work;
                    const isOwner = auth.user.employee_id === src.employee_id;
                    const canInspectTeam =
                        Boolean(auth.isSuperAdmin) ||
                        Boolean(auth.can?.['daily-work.create']) ||
                        Boolean(auth.can?.['daily-work.verify']);
                    const provenanceHref = isOwner
                        ? dailyWorkIndex({ tenant }, { query: { date: src.work_date } })
                        : canInspectTeam
                          ? dailyWorkTeam(
                                { tenant },
                                { query: { employee: src.employee_id, date: src.work_date } },
                            )
                          : null;

                    return (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-brand/25 bg-brand-soft/60 px-4 py-2.5 text-xs text-ink">
                            <div className="flex items-center gap-2">
                                <ClipboardCheck
                                    aria-hidden="true"
                                    className="size-4 shrink-0 text-brand"
                                />
                                <span>
                                    Dieskalasi dari Daily Work:{' '}
                                    <strong className="font-semibold">{src.title}</strong>
                                    {src.employee_name ? ` · ${src.employee_name}` : ''} (
                                    {src.work_date})
                                </span>
                            </div>
                            {provenanceHref && (
                                <Link
                                    href={provenanceHref}
                                    className="inline-flex items-center gap-1 font-medium text-brand hover:underline"
                                >
                                    Lihat Daily Work
                                    <ExternalLink aria-hidden="true" className="size-3" />
                                </Link>
                            )}
                        </div>
                    );
                })()}

                {/* Flash Banners */}
                {flash?.success && (
                    <div
                        role="status"
                        className="flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-success-subtle px-4 py-2.5 text-xs font-medium text-success"
                    >
                        <CheckCircle2
                            className="mt-0.5 size-4 shrink-0"
                            aria-hidden="true"
                        />
                        <span>{flash.success}</span>
                    </div>
                )}

                {flash?.error && (
                    <div
                        role="alert"
                        className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-danger-subtle px-4 py-2.5 text-xs font-medium text-danger"
                    >
                        <AlertCircle
                            className="mt-0.5 size-4 shrink-0"
                            aria-hidden="true"
                        />
                        <span>{flash.error}</span>
                    </div>
                )}

                {/* Rejection Banner (rendered at most once) */}
                {workOrder.request_rejection_reason !== null && (
                    <div
                        role="alert"
                        className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-danger-subtle px-4 py-3 text-xs"
                    >
                        <TriangleAlert
                            aria-hidden="true"
                            className="mt-0.5 size-4 shrink-0 text-danger"
                        />
                        <div>
                            <p className="font-semibold text-danger">
                                Permintaan ditolak oleh atasan pengaju
                            </p>
                            <p className="mt-0.5 text-ink-muted">
                                {workOrder.request_rejection_reason}
                            </p>
                        </div>
                    </div>
                )}

                {/* Consolidation Banner (when this WO is merged into a Parent WO) */}
                {props.merged_into && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-info/30 bg-info-subtle/70 px-4 py-3 text-xs">
                        <div className="flex items-start gap-2.5">
                            <GitMerge
                                aria-hidden="true"
                                className="mt-0.5 size-4 shrink-0 text-info"
                            />
                            <div>
                                <p className="font-semibold text-info">
                                    Permintaan ini dikonsolidasikan ke WO Induk{' '}
                                    <span className="font-mono">
                                        {props.merged_into.nomor_wo}
                                    </span>
                                </p>
                                <p className="mt-0.5 text-ink-muted">
                                    {props.merged_into.title}
                                    {props.merged_into.target_unit_label
                                        ? ` · ${props.merged_into.target_unit_label}`
                                        : ''}
                                    {props.merged_into.merge_notes
                                        ? ` — Catatan: ${props.merged_into.merge_notes}`
                                        : ''}
                                </p>
                            </div>
                        </div>
                        <Button asChild size="sm" variant="outline" className="h-8 text-xs">
                            <Link
                                href={showWorkOrder({
                                    tenant,
                                    workOrder: props.merged_into.id,
                                })}
                            >
                                Buka WO Induk
                                <ExternalLink className="size-3" aria-hidden="true" />
                            </Link>
                        </Button>
                    </div>
                )}

                {/* Active Hold / Blocker Banner */}
                {props.active_hold && (
                    <ActiveHoldBanner
                        hold={props.active_hold}
                        workOrderId={workOrder.id}
                        tenant={tenant}
                        canResume={Boolean(props.can_resume_hold)}
                    />
                )}

                {/* Active Shift Handover Banner (3A) */}
                {props.shift_handover?.awaiting && (
                    <ShiftHandoverBanner
                        handover={props.shift_handover}
                        progressPercent={execSummary.progress_percent}
                        canManageTeam={Boolean(props.can_manage_team)}
                        isAssignee={props.is_assignee}
                        canStartTime={props.can_start_time}
                        canTakeHandover={Boolean(props.can_take_handover)}
                        onOpenHandoverTeam={() => {
                            setTeamDialogMode('handover');
                            setManageTeamOpen(true);
                        }}
                        onStartShiftNow={() =>
                            router.post(
                                workTime.start({
                                    tenant,
                                    workOrder: workOrder.id,
                                }).url,
                                {},
                                { preserveScroll: true },
                            )
                        }
                        onTakeHandover={() =>
                            router.post(
                                claimPoolWorkOrder({
                                    tenant,
                                    workOrder: workOrder.id,
                                }).url,
                                { mode: 'take_handover' },
                                { preserveScroll: true },
                            )
                        }
                    />
                )}

                {/* LEVEL 2: CMMS Split Sheet (8/4) */}
                <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
                    {/* LEFT COLUMN (8/12): Unified Job Brief Sheet, Post-Mortem, Activity Hub & Related */}
                    <div className="min-w-0 space-y-4 lg:col-span-8">
                        {/* Unified Job Brief Sheet */}
                        <section className="overflow-hidden rounded-xl border border-border bg-card shadow-card">
                            {showExecutionStrip && (
                                <dl className="grid grid-cols-2 border-b border-border bg-surface-raised/60 sm:grid-cols-4">
                                    <div className="px-4 py-2.5">
                                        <dt className="text-[11px] font-medium text-ink-muted">
                                            Progres Lapangan
                                        </dt>
                                        <dd className="mt-1 flex items-center gap-2">
                                            <span className="font-mono text-sm font-bold text-ink tabular-nums">
                                                {execSummary.progress_percent}%
                                            </span>
                                            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-sunken">
                                                <div
                                                    className="h-full rounded-full bg-brand transition-[width] duration-300"
                                                    style={{
                                                        width: `${Math.min(100, Math.max(0, execSummary.progress_percent))}%`,
                                                    }}
                                                />
                                            </div>
                                        </dd>
                                    </div>
                                    <div className="border-l border-border/70 px-4 py-2.5">
                                        <dt className="text-[11px] font-medium text-ink-muted">
                                            Jam Kerja Tercatat
                                        </dt>
                                        <dd className="mt-0.5 font-mono text-sm font-semibold text-ink tabular-nums">
                                            {formatMinutesCompact(
                                                execSummary.total_logged_minutes,
                                            )}
                                            <span className="ml-1.5 font-sans text-[11px] font-normal text-ink-subtle">
                                                ({execSummary.total_sessions}{' '}
                                                sesi)
                                            </span>
                                        </dd>
                                    </div>
                                    <div className="border-t border-border/70 px-4 py-2.5 sm:border-t-0 sm:border-l">
                                        <dt className="text-[11px] font-medium text-ink-muted">
                                            Tim Pelaksana
                                        </dt>
                                        <dd className="mt-0.5 font-mono text-sm font-semibold text-ink tabular-nums">
                                            {assignees.length > 0
                                                ? `${assignees.length} aktif`
                                                : `${execSummary.unique_workers} terlibat`}
                                        </dd>
                                    </div>
                                    <div className="border-t border-l border-border/70 px-4 py-2.5 sm:border-t-0">
                                        <dt className="text-[11px] font-medium text-ink-muted">
                                            {execSummary.total_hold_minutes > 0
                                                ? 'Waktu Tertunda'
                                                : 'Kondisi SLA'}
                                        </dt>
                                        <dd className="mt-0.5 truncate text-xs font-semibold text-ink tabular-nums sm:text-[13px]">
                                            {execSummary.total_hold_minutes > 0
                                                ? formatMinutesCompact(
                                                      execSummary.total_hold_minutes,
                                                  )
                                                : workOrder.deadline_label}
                                        </dd>
                                    </div>
                                </dl>
                            )}

                            <div className="space-y-5 p-4 sm:p-5">
                                {/* Keterangan Pekerjaan */}
                                <div>
                                    <h2 className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-ink-subtle uppercase">
                                        <FileText
                                            className="size-3.5"
                                            aria-hidden="true"
                                        />
                                        Keterangan Pekerjaan
                                    </h2>
                                    <p className="mt-2 text-sm leading-relaxed whitespace-pre-line text-ink">
                                        {workOrder.description}
                                    </p>
                                </div>

                                {/* Galeri Bukti Foto Terpadu (Tunggal — nol duplikasi) */}
                                {showBeforeAfterComparison ? (
                                    <div className="border-t border-border pt-4">
                                        <WoBeforeAfterCard
                                            embedded
                                            workOrderId={workOrder.id}
                                            nomorWo={workOrder.nomor_wo}
                                            tenant={tenant}
                                            beforeAttachments={beforeAttachments}
                                            afterAttachments={afterAttachments}
                                            onOpenLightbox={(url, alt) =>
                                                setLightbox({ url, alt })
                                            }
                                        />
                                    </div>
                                ) : (
                                    hasBefore && (
                                        <div className="border-t border-border pt-4">
                                            <h3 className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-ink-subtle uppercase">
                                                <ImageIcon
                                                    className="size-3.5"
                                                    aria-hidden="true"
                                                />
                                                Lampiran Permintaan (
                                                {beforeAttachments.length})
                                            </h3>
                                            <ul className="mt-2.5 grid grid-cols-2 gap-3 sm:grid-cols-3">
                                                {beforeAttachments.map(
                                                    (path, index) => {
                                                        const imgUrl =
                                                            showAttachment.url({
                                                                tenant,
                                                                workOrder:
                                                                    workOrder.id,
                                                                index,
                                                            });
                                                        const alt = `Lampiran ${index + 1} ${workOrder.nomor_wo}`;
                                                        return (
                                                            <li key={path}>
                                                                <button
                                                                    type="button"
                                                                    onClick={() =>
                                                                        setLightbox({
                                                                            url: imgUrl,
                                                                            alt,
                                                                        })
                                                                    }
                                                                    className="group relative block w-full cursor-pointer overflow-hidden rounded-lg border border-border bg-surface-raised focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
                                                                >
                                                                    <img
                                                                        src={imgUrl}
                                                                        alt={alt}
                                                                        loading="lazy"
                                                                        className="aspect-video w-full object-cover transition-transform duration-150 group-hover:scale-[1.02]"
                                                                    />
                                                                </button>
                                                            </li>
                                                        );
                                                    },
                                                )}
                                            </ul>
                                        </div>
                                    )
                                )}

                                {/* Catatan Unit, Jadwal Terencana & Ringkasan Hasil Final */}
                                {hasNotesOrPlanningOrResult && (
                                    <div className="space-y-4 border-t border-border pt-4">
                                        {(workOrder.hod_notes ||
                                            workOrder.assignment_notes) && (
                                            <div
                                                className={cn(
                                                    'grid grid-cols-1 gap-3',
                                                    workOrder.hod_notes &&
                                                        workOrder.assignment_notes &&
                                                        'sm:grid-cols-2',
                                                )}
                                            >
                                                {workOrder.hod_notes && (
                                                    <div className="rounded-lg border border-border/80 bg-surface-raised/50 p-3 text-xs">
                                                        <p className="font-semibold text-ink-muted">
                                                            Catatan HOD /
                                                            Penerima Unit
                                                        </p>
                                                        <p className="mt-1 whitespace-pre-line text-ink">
                                                            {workOrder.hod_notes}
                                                        </p>
                                                    </div>
                                                )}
                                                {workOrder.assignment_notes && (
                                                    <div className="rounded-lg border border-border/80 bg-surface-raised/50 p-3 text-xs">
                                                        <p className="font-semibold text-ink-muted">
                                                            Catatan Penugasan
                                                        </p>
                                                        <p className="mt-1 whitespace-pre-line text-ink">
                                                            {
                                                                workOrder.assignment_notes
                                                            }
                                                        </p>
                                                    </div>
                                                )}
                                            </div>
                                        )}

                                        {props.planning && (
                                            <div className="rounded-lg border border-border/80 bg-surface-raised/40 p-3.5 text-xs">
                                                <div className="flex flex-wrap items-center justify-between gap-2">
                                                    <span className="font-semibold text-ink">
                                                        Rincian Jadwal Terencana
                                                    </span>
                                                    {props.planning.pending && (
                                                        <span className="rounded-sm bg-warning-subtle px-2 py-0.5 text-[11px] font-semibold text-warning-ink">
                                                            Menunggu Persetujuan
                                                            Extend Jadwal
                                                        </span>
                                                    )}
                                                </div>
                                                <dl className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
                                                    <div>
                                                        <dt className="text-[11px] text-ink-muted">
                                                            Tanggal
                                                        </dt>
                                                        <dd className="font-medium text-ink tabular-nums">
                                                            {props.planning
                                                                .tgl_jadwal
                                                                ? formatDate(
                                                                      props
                                                                          .planning
                                                                          .tgl_jadwal,
                                                                  )
                                                                : '—'}
                                                        </dd>
                                                    </div>
                                                    <div>
                                                        <dt className="text-[11px] text-ink-muted">
                                                            Jam Kerja
                                                        </dt>
                                                        <dd className="font-medium text-ink tabular-nums">
                                                            {props.planning
                                                                .jam_mulai &&
                                                            props.planning
                                                                .jam_selesai
                                                                ? `${props.planning.jam_mulai} – ${props.planning.jam_selesai}`
                                                                : '—'}
                                                        </dd>
                                                    </div>
                                                    <div>
                                                        <dt className="text-[11px] text-ink-muted">
                                                            Durasi
                                                        </dt>
                                                        <dd className="font-medium text-ink tabular-nums">
                                                            {props.planning
                                                                .lama_pekerjaan_hari
                                                                ? `${props.planning.lama_pekerjaan_hari} hari`
                                                                : '—'}
                                                        </dd>
                                                    </div>
                                                    <div>
                                                        <dt className="text-[11px] text-ink-muted">
                                                            Anggaran
                                                        </dt>
                                                        <dd className="font-medium text-ink tabular-nums">
                                                            {props.planning
                                                                .budget !== null
                                                                ? formatCurrency(
                                                                      props
                                                                          .planning
                                                                          .budget,
                                                                  )
                                                                : '—'}
                                                        </dd>
                                                    </div>
                                                </dl>
                                            </div>
                                        )}

                                        {workOrder.result_notes !== null && (
                                            <div className="rounded-lg border border-emerald-200/80 bg-success-subtle/35 p-3.5 dark:border-emerald-500/30">
                                                <h3 className="text-[11px] font-semibold tracking-wider text-success-ink uppercase">
                                                    Ringkasan Hasil Pekerjaan
                                                </h3>
                                                <p className="mt-1.5 text-sm leading-relaxed whitespace-pre-line text-ink">
                                                    {workOrder.result_notes}
                                                </p>
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        </section>

                        {/* Card 2D: Arsip Penyelesaian & Analitik Post-Mortem (FR-3.1–3.3) */}
                        {props.work_data !== null && (
                            <PostMortemCard
                                workOrderId={workOrder.id}
                                workData={props.work_data}
                                canFinalize={props.can_finalize_post_mortem}
                                tenant={tenant}
                            />
                        )}

                        {/* Card 3: Tabbed Activity Hub (Shift Logs / Holds / System Timeline) */}
                        <section className="rounded-xl border border-border bg-card shadow-card">
                            <div
                                role="tablist"
                                aria-label="Aktivitas & Riwayat Work Order"
                                className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 pt-3 pb-0 sm:px-5"
                            >
                                <div className="flex items-center gap-4 overflow-x-auto">
                                    {(
                                        [
                                            {
                                                key: 'logs' as const,
                                                label: 'Log Shift & Progres',
                                                count:
                                                    props.work_logs?.length ?? 0,
                                            },
                                            {
                                                key: 'holds' as const,
                                                label: 'Kendala',
                                                count:
                                                    (props.hold_history?.length ??
                                                        0) +
                                                    (props.active_hold ? 1 : 0),
                                            },
                                            {
                                                key: 'events' as const,
                                                label: 'Riwayat Sistem',
                                                count: events.length || 1,
                                            },
                                        ]
                                    ).map((t) => {
                                        const isActive = activityTab === t.key;
                                        return (
                                            <button
                                                key={t.key}
                                                type="button"
                                                role="tab"
                                                aria-selected={isActive}
                                                onClick={() =>
                                                    setActivityTab(t.key)
                                                }
                                                className={cn(
                                                    'inline-flex shrink-0 cursor-pointer items-center gap-1.5 border-b-2 pb-2.5 text-xs font-semibold transition-colors',
                                                    isActive
                                                        ? 'border-brand text-brand-deep dark:text-brand-strong'
                                                        : 'border-transparent text-ink-muted hover:text-ink',
                                                )}
                                            >
                                                <span>{t.label}</span>
                                                <span
                                                    className={cn(
                                                        'rounded-full px-1.5 py-0.5 font-mono text-[10px] tabular-nums',
                                                        isActive
                                                            ? 'bg-brand-soft text-brand-deep dark:text-brand-strong'
                                                            : 'bg-surface-sunken text-ink-muted',
                                                    )}
                                                >
                                                    {t.count}
                                                </span>
                                            </button>
                                        );
                                    })}
                                </div>

                                {activityTab === 'events' && events.length > 5 && (
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        className="mb-2 h-7 px-2 text-xs text-ink-muted"
                                        onClick={() =>
                                            setShowAllEvents((prev) => !prev)
                                        }
                                    >
                                        {showAllEvents
                                            ? 'Ringkas'
                                            : `Tampilkan semua (${events.length})`}
                                    </Button>
                                )}
                            </div>

                            <div className="p-4 sm:p-5">
                                {activityTab === 'logs' && (
                                    <ShiftWorkLogSection
                                        embedded
                                        hideSummaryBar={showExecutionStrip}
                                        hideActionButtons={Boolean(
                                            props.is_assignee ||
                                                hasUnitExecutionControls,
                                        )}
                                        workOrderId={workOrder.id}
                                        tenant={tenant}
                                        workLogs={props.work_logs ?? []}
                                        summary={execSummary}
                                        canLogWork={Boolean(props.can_log_work)}
                                        canManageTeam={Boolean(
                                            props.can_manage_team,
                                        )}
                                        onOpenQuickLog={() =>
                                            setShiftDialog({
                                                open: true,
                                                mode: 'progress_update',
                                            })
                                        }
                                        onOpenManageTeam={() => {
                                            setTeamDialogMode('manage');
                                            setManageTeamOpen(true);
                                        }}
                                        onOpenPhoto={(url, alt) =>
                                            setLightbox({ url, alt })
                                        }
                                    />
                                )}

                                {activityTab === 'holds' && (
                                    <>
                                        {(props.hold_history?.length ?? 0) ===
                                        0 ? (
                                            <p className="py-4 text-center text-xs text-ink-muted">
                                                {props.active_hold
                                                    ? 'Saat ini ada 1 kendala aktif (lihat banner kuning di atas). Belum ada riwayat kendala terselesaikan.'
                                                    : 'Belum ada catatan kendala pada Work Order ini.'}
                                            </p>
                                        ) : (
                                            <HoldHistoryStrip
                                                embedded
                                                holds={props.hold_history ?? []}
                                            />
                                        )}
                                    </>
                                )}

                                {activityTab === 'events' && (
                                    <ol className="relative ml-1.5 space-y-3.5 border-l border-border pl-4">
                                        {events.length === 0 ? (
                                            <li className="relative flex items-start justify-between gap-4">
                                                <span
                                                    aria-hidden="true"
                                                    className="absolute top-1.5 -left-[21px] size-2.5 rounded-full border-2 border-card bg-brand"
                                                />
                                                <div>
                                                    <p className="text-xs font-semibold text-ink">
                                                        Work Order dibuat
                                                    </p>
                                                    <p className="mt-0.5 text-xs text-ink-muted">
                                                        {workOrder.requester
                                                            ?.name ?? 'Sistem'}
                                                    </p>
                                                </div>
                                                <time className="text-[11px] whitespace-nowrap text-ink-subtle tabular-nums">
                                                    {formatDateTime(
                                                        workOrder.created_at,
                                                    )}
                                                </time>
                                            </li>
                                        ) : (
                                            visibleEvents.map((event) => {
                                                const dotColor = [
                                                    'verified',
                                                    'request_approved',
                                                    'extend_approved',
                                                    'schedule_extended',
                                                ].includes(event.action)
                                                    ? 'bg-success'
                                                    : [
                                                            'rejected',
                                                            'request_rejected',
                                                            'extend_rejected',
                                                            'schedule_extend_rejected',
                                                            'cancelled',
                                                        ].includes(event.action)
                                                      ? 'bg-danger'
                                                      : 'bg-brand';

                                                return (
                                                    <li
                                                        key={event.id}
                                                        className="relative flex items-start justify-between gap-4"
                                                    >
                                                        <span
                                                            aria-hidden="true"
                                                            className={cn(
                                                                'absolute top-1.5 -left-[21px] size-2.5 rounded-full border-2 border-card',
                                                                dotColor,
                                                            )}
                                                        />
                                                        <div className="min-w-0 space-y-0.5">
                                                            <p className="text-xs font-semibold text-ink">
                                                                {actionLabel[
                                                                    event.action
                                                                ] ??
                                                                    event.action}
                                                            </p>
                                                            <p className="text-xs text-ink-muted">
                                                                {event.user_name ??
                                                                    'Sistem'}
                                                                {event.from_status !==
                                                                    null &&
                                                                    event.to_status !==
                                                                        null && (
                                                                        <>
                                                                            {' · '}
                                                                            {statusLabel(
                                                                                event.from_status as WoStatus,
                                                                            )}
                                                                            {' → '}
                                                                            {statusLabel(
                                                                                event.to_status as WoStatus,
                                                                            )}
                                                                        </>
                                                                    )}
                                                                {typeof event
                                                                    .meta
                                                                    ?.from_unit ===
                                                                    'string' &&
                                                                    typeof event
                                                                        .meta
                                                                        ?.to_unit ===
                                                                        'string' && (
                                                                        <>
                                                                            {' · '}
                                                                            {
                                                                                event
                                                                                    .meta
                                                                                    .from_unit as string
                                                                            }
                                                                            {' → '}
                                                                            {
                                                                                event
                                                                                    .meta
                                                                                    .to_unit as string
                                                                            }
                                                                        </>
                                                                    )}
                                                                {typeof event
                                                                    .meta
                                                                    ?.notes ===
                                                                    'string' && (
                                                                    <>
                                                                        {' — '}
                                                                        {
                                                                            event
                                                                                .meta
                                                                                .notes as string
                                                                        }
                                                                    </>
                                                                )}
                                                                {typeof event
                                                                    .meta
                                                                    ?.reason ===
                                                                    'string' && (
                                                                    <>
                                                                        {' — '}
                                                                        {
                                                                            event
                                                                                .meta
                                                                                .reason as string
                                                                        }
                                                                    </>
                                                                )}
                                                            </p>
                                                        </div>
                                                        <time className="shrink-0 text-[11px] whitespace-nowrap text-ink-subtle tabular-nums">
                                                            {formatDateTime(
                                                                event.created_at,
                                                            )}
                                                        </time>
                                                    </li>
                                                );
                                            })
                                        )}
                                    </ol>
                                )}
                            </div>
                        </section>
                    {/* LEFT COLUMN end: Consolidation & Multi-Unit Related Cards */}
                    {props.merged_requests && props.merged_requests.length > 0 && (
                        <section className="space-y-3 rounded-xl border border-info/25 bg-card p-4 shadow-card sm:p-5">
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
                                <div className="flex items-center gap-2">
                                    <GitMerge className="size-4 text-info" aria-hidden="true" />
                                    <h2 className="text-sm font-semibold text-ink">
                                        Permintaan Konsolidasi (Co-Requester)
                                    </h2>
                                </div>
                                <span className="rounded-full bg-info-subtle px-2.5 py-0.5 font-mono text-[11px] font-semibold text-info">
                                    Konsolidasi · {props.merged_requests.length + 1} Permintaan
                                </span>
                            </div>
                            <ul className="space-y-2.5">
                                {props.merged_requests.map((item) => (
                                    <li
                                        key={item.id}
                                        className="rounded-lg border border-border/80 bg-surface-raised/60 p-3 text-xs"
                                    >
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <Link
                                                href={showWorkOrder({ tenant, workOrder: item.id })}
                                                className="font-mono font-semibold text-brand-deep hover:underline dark:text-brand-strong"
                                            >
                                                {item.nomor_wo}
                                            </Link>
                                            <span className="text-[11px] text-ink-muted">
                                                Pemohon: <strong>{item.requester_name ?? '—'}</strong>
                                            </span>
                                        </div>
                                        <p className="mt-1 font-medium text-ink">{item.title}</p>
                                        <p className="mt-0.5 text-ink-muted">{item.description}</p>
                                        {item.merge_notes && (
                                            <p className="mt-1 text-[11px] text-info">
                                                Catatan konsolidasi: {item.merge_notes}
                                            </p>
                                        )}
                                    </li>
                                ))}
                            </ul>
                        </section>
                    )}

                    {props.related_work_orders && props.related_work_orders.length > 0 && (
                        <section className="space-y-3 rounded-xl border border-border bg-card p-4 shadow-card sm:p-5">
                            <div className="flex items-center justify-between gap-2 border-b border-border pb-3">
                                <div className="flex items-center gap-2">
                                    <ClipboardCheck className="size-4 text-brand" aria-hidden="true" />
                                    <h2 className="text-sm font-semibold text-ink">
                                        WO Terkait (Multi-Unit Split)
                                    </h2>
                                </div>
                                <span className="rounded-full bg-brand-soft px-2.5 py-0.5 font-mono text-[11px] font-semibold text-brand-deep dark:text-brand-strong">
                                    {props.related_work_orders.length} unit terkait
                                </span>
                            </div>
                            <ul className="space-y-2">
                                {props.related_work_orders.map((rel) => (
                                    <li key={rel.id}>
                                        <Link
                                            href={showWorkOrder({ tenant, workOrder: rel.id })}
                                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/80 bg-surface-raised/50 px-3 py-2.5 text-xs transition-colors hover:border-brand/40 hover:bg-surface-raised"
                                        >
                                            <div className="min-w-0 space-y-0.5">
                                                <div className="flex items-center gap-2">
                                                    <span className="font-mono font-semibold text-brand-deep dark:text-brand-strong">
                                                        {rel.nomor_wo}
                                                    </span>
                                                    {rel.is_parent && (
                                                        <span className="rounded bg-surface-sunken px-1.5 py-0.5 text-[10px] font-semibold text-ink-muted">
                                                            WO Utama
                                                        </span>
                                                    )}
                                                </div>
                                                <p className="truncate text-ink-muted">
                                                    {rel.is_cross_branch && rel.target_tenant_name
                                                        ? `${rel.target_tenant_name} · `
                                                        : ''}
                                                    {rel.target_unit_label ?? '—'}
                                                </p>
                                            </div>
                                            <StatusBadge status={rel.status} compact />
                                        </Link>
                                    </li>
                                ))}
                            </ul>
                        </section>
                    )}

                    </div>

                    {/* RIGHT STICKY RAIL (4/12): Role-based Action Slot + Structured Properties Inspector — first on mobile */}
                    <aside className="order-first min-w-0 space-y-4 lg:sticky lg:top-6 lg:order-last lg:col-span-4">
                        {props.is_assignee && (
                            <MyExecutionPanel
                                workOrderId={workOrder.id}
                                workOrderStatus={workOrder.status}
                                progressPercent={execSummary.progress_percent}
                                myTimeLog={props.my_time_log}
                                canAccept={props.can_accept_time}
                                canStart={props.can_start_time}
                                canPause={props.can_pause_time}
                                canResume={props.can_resume_time}
                                canLogWork={Boolean(props.can_log_work)}
                                canPlaceHold={Boolean(props.can_place_hold)}
                                canSubmitFinal={canSubmitFinal}
                                deadlineDate={workOrder.deadline_date}
                                onOpenShiftDone={() =>
                                    setShiftDialog({
                                        open: true,
                                        mode: 'shift_done',
                                    })
                                }
                                onOpenQuickLog={() =>
                                    setShiftDialog({
                                        open: true,
                                        mode: 'progress_update',
                                    })
                                }
                                onOpenPlaceHold={() => setHoldDialogOpen(true)}
                                onOpenSubmitFinal={() =>
                                    setSubmitDialogOpen(true)
                                }
                            />
                        )}

                        {hasUnitExecutionControls && (
                            <UnitExecutionControlPanel
                                canManageTeam={canShowManageTeamInInspector}
                                canLogWork={Boolean(props.can_log_work)}
                                canPlaceHold={Boolean(props.can_place_hold)}
                                canSubmitFinal={canSubmitFinal}
                                canRequestExtend={Boolean(canRequestExtend)}
                                onOpenManageTeam={() => {
                                    setTeamDialogMode('manage');
                                    setManageTeamOpen(true);
                                }}
                                onOpenQuickLog={() =>
                                    setShiftDialog({
                                        open: true,
                                        mode: 'progress_update',
                                    })
                                }
                                onOpenPlaceHold={() => setHoldDialogOpen(true)}
                                onOpenSubmitFinal={() =>
                                    setSubmitDialogOpen(true)
                                }
                                onOpenExtendRequest={() =>
                                    setExtendDialogOpen(true)
                                }
                            />
                        )}

                        {poolActionMode !== null && (
                            <OpenPoolClaimPanel
                                workOrderId={workOrder.id}
                                mode={poolActionMode}
                                targetPositionName={props.target_position_name}
                                matchesPosition={props.pool_matches_position}
                                activeAssignees={assignees}
                                handoverFromName={
                                    props.shift_handover?.from_employee_name
                                }
                                handoverNextShift={
                                    props.shift_handover?.next_shift_label
                                }
                                handoverNotes={props.shift_handover?.notes}
                            />
                        )}

                        {props.can_decide_request && (
                            <WoOriginApprovalPanel
                                workOrder={workOrder}
                                targetBranches={props.targetBranches ?? []}
                                duplicateCandidates={props.duplicate_candidates}
                            />
                        )}

                        {props.can_edit_request && (
                            <ReviseRequestPanel
                                workOrder={workOrder}
                                departments={props.departments}
                                targetBranches={props.targetBranches ?? []}
                                workTypes={props.workTypes ?? []}
                                canResubmit={props.can_resubmit_request}
                            />
                        )}

                        {showUnifiedTargetPanel && (
                            <WoTargetDecisionPanel
                                workOrder={workOrder}
                                employees={employees}
                                leaderCandidates={props.leader_candidates ?? []}
                                targetPositions={props.target_positions ?? []}
                                defaultDispatchMode={
                                    props.target_default_dispatch_mode ??
                                    'specific'
                                }
                                currentPicLeaderId={
                                    workOrder.pic_leader_employee_id ?? null
                                }
                                isAccident={isAccident}
                                canAssign={canAssign}
                                canReview={canReview}
                                targetBranches={props.targetBranches ?? []}
                                rerouteState={props.reroute_state}
                                duplicateCandidates={props.duplicate_candidates}
                            />
                        )}

                        {canVerify && verifyable && (
                            <VerifyPanel workOrderId={workOrder.id} />
                        )}

                        {pendingExtend && (canExtend || canExtendApprove) && (
                            <ExtendStatusPanel
                                workOrderId={workOrder.id}
                                pendingRequest={pendingExtend}
                                canDecide={canExtendApprove && canDecideExtend}
                            />
                        )}

                        {canRequestExtend && !hasUnitExecutionControls && (
                            <ExtendRequestTriggerCard
                                onOpen={() => setExtendDialogOpen(true)}
                            />
                        )}

                        {props.planning !== null &&
                            (props.can_update_planning ||
                                props.can_decide_schedule) && (
                                <PlanningPanel
                                    planning={props.planning}
                                    workOrderId={workOrder.id}
                                    canUpdate={props.can_update_planning}
                                    canDecide={props.can_decide_schedule}
                                />
                            )}

                        {!hasPrimaryAction && (
                            <StatusCalloutCard
                                workOrder={workOrder}
                                assignees={assignees}
                            />
                        )}

                        {/* CMMS Structured Properties Inspector (Always visible) */}
                        <WoPropertiesInspector
                            workOrder={workOrder}
                            requesterDepartmentName={
                                props.requester_department_name
                            }
                            assignees={assignees}
                            picLeader={props.pic_leader ?? null}
                            targetPositionName={props.target_position_name}
                            hasLeaders={
                                (props.leader_candidates?.length ?? 0) > 0
                            }
                            canManageTeam={canShowManageTeamInInspector}
                            onOpenManageTeam={() => {
                                setTeamDialogMode('manage');
                                setManageTeamOpen(true);
                            }}
                        />

                        {hasSecondaryAction && (
                            <div className="space-y-3 rounded-xl border border-border bg-card p-4 shadow-card">
                                <p className="text-[11px] font-semibold tracking-wider text-ink-subtle uppercase">
                                    Tindakan Lainnya
                                </p>
                                {props.can_cancel_request && (
                                    <CancelRequestPanel workOrder={workOrder} />
                                )}
                            </div>
                        )}
                    </aside>
                </div>
            </div>

            <ShiftLogDialog
                open={shiftDialog.open}
                onOpenChange={(open) =>
                    setShiftDialog((prev) => ({ ...prev, open }))
                }
                workOrderId={workOrder.id}
                tenant={tenant}
                mode={shiftDialog.mode}
                currentProgress={execSummary.progress_percent}
            />

            <PlaceHoldDialog
                open={holdDialogOpen}
                onOpenChange={setHoldDialogOpen}
                workOrderId={workOrder.id}
                workOrderTitle={workOrder.title}
                tenant={tenant}
                activeTenantId={workOrder.tenant?.id ?? null}
                purchasingDepartments={props.purchasing_departments ?? []}
                targetBranches={props.targetBranches ?? []}
            />

            {canSubmitFinal && (
                <SubmitResultDialog
                    open={submitDialogOpen}
                    onOpenChange={setSubmitDialogOpen}
                    workOrderId={workOrder.id}
                    nomorWo={workOrder.nomor_wo}
                    tenant={tenant}
                />
            )}

            {canRequestExtend && (
                <ExtendRequestDialog
                    open={extendDialogOpen}
                    onOpenChange={setExtendDialogOpen}
                    workOrderId={workOrder.id}
                />
            )}

            {props.can_manage_team && (
                <ManageTeamDialog
                    open={manageTeamOpen}
                    onOpenChange={setManageTeamOpen}
                    workOrderId={workOrder.id}
                    tenant={tenant}
                    employees={employees}
                    leaderCandidates={props.leader_candidates ?? []}
                    initialSelected={workOrder.assigned_employees ?? []}
                    initialPicLeaderId={
                        workOrder.pic_leader_employee_id ?? null
                    }
                    initialNotes={workOrder.assignment_notes ?? ''}
                    mode={teamDialogMode}
                />
            )}

            {/* Image Lightbox Modal */}
            <Dialog
                open={lightbox !== null}
                onOpenChange={(open) => {
                    if (!open) setLightbox(null);
                }}
            >
                <DialogContent className="sm:max-w-3xl">
                    <DialogHeader>
                        <DialogTitle className="text-sm font-semibold">
                            {lightbox?.alt ?? 'Pratinjau Lampiran'}
                        </DialogTitle>
                        <DialogDescription className="sr-only">
                            Pratinjau gambar lampiran Work Order ukuran penuh.
                        </DialogDescription>
                    </DialogHeader>
                    {lightbox && (
                        <div className="space-y-3">
                            <div className="overflow-hidden rounded-lg border border-border bg-surface-sunken">
                                <img
                                    src={lightbox.url}
                                    alt={lightbox.alt}
                                    className="max-h-[70vh] w-full object-contain"
                                />
                            </div>
                            <div className="flex justify-end">
                                <Button asChild variant="outline" size="sm">
                                    <a
                                        href={lightbox.url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                    >
                                        Buka di tab baru
                                        <ExternalLink
                                            className="size-3.5"
                                            aria-hidden="true"
                                        />
                                    </a>
                                </Button>
                            </div>
                        </div>
                    )}
                </DialogContent>
            </Dialog>
        </>
    );
}

/**
 * FR-2.4: Work Planning — detail jadwal & status extend jadwal.
 */
function PlanningPanel({
    planning,
    canUpdate,
    canDecide,
}: {
    planning: PlanningView;
    workOrderId: string;
    canUpdate: boolean;
    canDecide: boolean;
}) {
    const tenant = useRequiredTenant('work-planning.update');

    const updateForm = useForm<{
        tgl_jadwal: string;
        jam_mulai: string;
        jam_selesai: string;
        jenis_pekerjaan: string;
        lama_pekerjaan_hari: number;
        budget: number;
        catatan: string;
    }>({
        tgl_jadwal: planning.tgl_jadwal ?? '',
        jam_mulai: planning.jam_mulai ?? '',
        jam_selesai: planning.jam_selesai ?? '',
        jenis_pekerjaan: planning.jenis_pekerjaan ?? '',
        lama_pekerjaan_hari: planning.lama_pekerjaan_hari ?? 1,
        budget: planning.budget ?? 0,
        catatan: planning.catatan ?? '',
    });

    const approveForm = useForm({});
    const rejectForm = useForm<{ catatan: string }>({
        catatan: '',
    });
    const [approveOpen, setApproveOpen] = React.useState(false);

    return (
        <section className="space-y-3.5 rounded-xl border border-border bg-card p-4 shadow-card sm:p-5">
            <div className="flex items-center gap-2 border-b border-border pb-3">
                <CalendarRange aria-hidden="true" className="size-4 text-info" />
                <h2 className="text-sm font-semibold text-ink">Detail Jadwal</h2>
            </div>

            {planning.pending && canDecide && (
                <p className="rounded-md border border-amber-200 bg-warning-subtle px-2.5 py-1.5 text-xs font-medium text-warning-ink">
                    Ada pengajuan extend jadwal menunggu keputusan DGM/GM.
                </p>
            )}

            <form
                className="space-y-3"
                onSubmit={(event) => {
                    event.preventDefault();
                    if (canUpdate) {
                        updateForm.patch(
                            updatePlanningDetails({
                                tenant,
                                workPlanning: planning.id,
                            }).url,
                            { preserveScroll: true },
                        );
                    }
                }}
            >
                <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                        <Label htmlFor="tgl_jadwal" className="text-xs">
                            Tanggal Jadwal
                        </Label>
                        <DatePicker
                            id="tgl_jadwal"
                            value={updateForm.data.tgl_jadwal}
                            onChange={(nextDate) =>
                                updateForm.setData('tgl_jadwal', nextDate)
                            }
                            clearable
                            disabled={!canUpdate}
                        />
                    </div>
                    <div className="space-y-1">
                        <Label htmlFor="jenis_pekerjaan" className="text-xs">
                            Jenis Pekerjaan
                        </Label>
                        <Input
                            id="jenis_pekerjaan"
                            value={updateForm.data.jenis_pekerjaan}
                            onChange={(event) =>
                                updateForm.setData(
                                    'jenis_pekerjaan',
                                    event.target.value,
                                )
                            }
                            disabled={!canUpdate}
                        />
                    </div>
                    <div className="space-y-1">
                        <Label htmlFor="jam_mulai" className="text-xs">
                            Jam Mulai
                        </Label>
                        <Input
                            id="jam_mulai"
                            type="time"
                            value={updateForm.data.jam_mulai}
                            onChange={(event) =>
                                updateForm.setData(
                                    'jam_mulai',
                                    event.target.value,
                                )
                            }
                            disabled={!canUpdate}
                        />
                    </div>
                    <div className="space-y-1">
                        <Label htmlFor="jam_selesai" className="text-xs">
                            Jam Selesai
                        </Label>
                        <Input
                            id="jam_selesai"
                            type="time"
                            value={updateForm.data.jam_selesai}
                            onChange={(event) =>
                                updateForm.setData(
                                    'jam_selesai',
                                    event.target.value,
                                )
                            }
                            disabled={!canUpdate}
                        />
                    </div>
                    <div className="space-y-1">
                        <Label htmlFor="lama_pekerjaan_hari" className="text-xs">
                            Lama (hari)
                        </Label>
                        <Input
                            id="lama_pekerjaan_hari"
                            type="number"
                            min={1}
                            value={updateForm.data.lama_pekerjaan_hari}
                            onChange={(event) =>
                                updateForm.setData(
                                    'lama_pekerjaan_hari',
                                    parseInt(event.target.value) || 1,
                                )
                            }
                            disabled={!canUpdate}
                        />
                    </div>
                    <div className="space-y-1">
                        <Label htmlFor="budget" className="text-xs">
                            Anggaran
                        </Label>
                        <Input
                            id="budget"
                            type="number"
                            min={0}
                            step={1000}
                            value={updateForm.data.budget}
                            onChange={(event) =>
                                updateForm.setData(
                                    'budget',
                                    parseInt(event.target.value) || 0,
                                )
                            }
                            disabled={!canUpdate}
                        />
                    </div>
                    <div className="space-y-1 sm:col-span-2">
                        <Label htmlFor="catatan" className="text-xs">
                            Catatan (opsional)
                        </Label>
                        <Textarea
                            id="catatan"
                            rows={2}
                            value={updateForm.data.catatan}
                            onChange={(event) =>
                                updateForm.setData('catatan', event.target.value)
                            }
                            disabled={!canUpdate}
                        />
                    </div>
                </div>

                {canUpdate && (
                    <Button
                        type="submit"
                        className="w-full"
                        disabled={updateForm.processing}
                    >
                        {updateForm.processing
                            ? 'Menyimpan…'
                            : 'Simpan Perubahan Jadwal'}
                    </Button>
                )}
            </form>

            {planning.pending && canDecide && (
                <>
                    <Separator />
                    <ConfirmDialog
                        title="Setujui Extend Jadwal?"
                        description="Jadwal WO akan bergeser ke tanggal yang diajukan."
                        confirmLabel="Ya, setujui"
                        cancelLabel="Batal"
                        open={approveOpen}
                        onOpenChange={setApproveOpen}
                        onConfirm={() =>
                            approveForm.post(
                                approveScheduleExtend({
                                    tenant,
                                    workPlanning: planning.id,
                                }).url,
                                { preserveScroll: true },
                            )
                        }
                        processing={approveForm.processing}
                    >
                        Setujui Extend Jadwal
                    </ConfirmDialog>

                    <Separator />

                    <form
                        className="space-y-2.5"
                        onSubmit={(event) => {
                            event.preventDefault();
                            rejectForm.post(
                                rejectScheduleExtend({
                                    tenant,
                                    workPlanning: planning.id,
                                }).url,
                                {
                                    preserveScroll: true,
                                    onSuccess: () => rejectForm.reset(),
                                },
                            );
                        }}
                    >
                        <div className="space-y-1">
                            <Label
                                htmlFor="schedule_reject_catatan"
                                className="text-xs"
                            >
                                Alasan Penolakan (wajib)
                            </Label>
                            <Textarea
                                id="schedule_reject_catatan"
                                rows={2}
                                value={rejectForm.data.catatan}
                                onChange={(event) =>
                                    rejectForm.setData(
                                        'catatan',
                                        event.target.value,
                                    )
                                }
                                aria-invalid={Boolean(
                                    rejectForm.errors.catatan,
                                )}
                            />
                            {rejectForm.errors.catatan && (
                                <p className="text-xs text-danger">
                                    {rejectForm.errors.catatan}
                                </p>
                            )}
                        </div>
                        <Button
                            type="submit"
                            variant="outline"
                            className="w-full"
                            disabled={rejectForm.processing}
                        >
                            Tolak Extend Jadwal
                        </Button>
                    </form>
                </>
            )}
        </section>
    );
}


/**
 * R12: revisi permintaan yang ditolak — hanya pemohon.
 */
function ReviseRequestPanel({
    workOrder,
    targetBranches,
    workTypes,
    canResubmit,
}: {
    workOrder: PageProps['workOrder'];
    departments: PageProps['departments'];
    targetBranches: TargetBranchOption[];
    workTypes: WorkTypeOption[];
    canResubmit: boolean;
}) {
    const tenant = useRequiredTenant('work-orders.request.update');
    const [specifyPersonnel, setSpecifyPersonnel] = useState(
        workOrder.personnel_count !== null &&
            workOrder.personnel_count !== undefined,
    );
    const [personnelDraft, setPersonnelDraft] = useState(
        workOrder.personnel_count ?? 1,
    );

    const form = useForm<{
        title: string;
        description: string;
        location: string;
        category: 'normal' | 'accident' | 'owner';
        target_tenant_id: string;
        target_department_id: string;
        target_division_id: string;
        work_type_id: string;
        damage_type: string;
        personnel_count: number | null;
    }>({
        title: workOrder.title,
        description: workOrder.description,
        location: workOrder.location ?? '',
        category: workOrder.category,
        target_tenant_id: workOrder.target_tenant_id ?? '',
        target_department_id: workOrder.target_department_id ?? '',
        target_division_id: workOrder.target_division_id ?? '',
        work_type_id: workOrder.work_type_id ?? '',
        damage_type: workOrder.damage_type ?? '',
        personnel_count: workOrder.personnel_count ?? null,
    });

    return (
        <section className="space-y-3.5 rounded-xl border border-border bg-card p-4 shadow-card sm:p-5">
            <div className="flex items-center gap-2 border-b border-border pb-3">
                <History aria-hidden="true" className="size-4 text-warning" />
                <div>
                    <h2 className="text-sm font-semibold text-ink">
                        Perbaiki Permintaan
                    </h2>
                    <p className="text-[11px] text-ink-muted">
                        Simpan revisi lalu ajukan ulang ke atasan/HOD pengaju.
                    </p>
                </div>
            </div>

            <form
                className="space-y-3"
                onSubmit={(event) => {
                    event.preventDefault();
                    form.patch(
                        updateRequestAction({ tenant, workOrder: workOrder.id })
                            .url,
                        { preserveScroll: true },
                    );
                }}
            >
                <div className="space-y-1">
                    <Label htmlFor="request-title" className="text-xs">
                        Judul
                    </Label>
                    <Input
                        id="request-title"
                        required
                        value={form.data.title}
                        onChange={(event) =>
                            form.setData('title', event.target.value)
                        }
                        aria-invalid={Boolean(form.errors.title)}
                    />
                    {form.errors.title && (
                        <p className="text-xs text-danger">
                            {form.errors.title}
                        </p>
                    )}
                </div>

                {targetBranches.length > 0 && (
                    <WorkOrderTargetPicker
                        branches={targetBranches}
                        targetTenantId={form.data.target_tenant_id}
                        targetDepartmentId={form.data.target_department_id}
                        targetDivisionId={form.data.target_division_id}
                        onChange={(next) =>
                            form.setData((prev) => ({ ...prev, ...next }))
                        }
                        errors={{
                            target_tenant_id: form.errors.target_tenant_id,
                            target_department_id:
                                form.errors.target_department_id,
                            target_division_id: form.errors.target_division_id,
                        }}
                        idPrefix="request-target"
                        compact
                    />
                )}

                <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                        <Label htmlFor="request-location" className="text-xs">
                            Lokasi (opsional)
                        </Label>
                        <Input
                            id="request-location"
                            value={form.data.location}
                            onChange={(event) =>
                                form.setData('location', event.target.value)
                            }
                            aria-invalid={Boolean(form.errors.location)}
                        />
                        {form.errors.location && (
                            <p className="text-xs text-danger">
                                {form.errors.location}
                            </p>
                        )}
                    </div>

                    <WorkTypeSelector
                        workTypes={workTypes}
                        workTypeId={form.data.work_type_id}
                        customText={form.data.damage_type}
                        onChange={(next) =>
                            form.setData((prev) => ({
                                ...prev,
                                work_type_id: next.work_type_id,
                                damage_type: next.damage_type,
                            }))
                        }
                        errorWorkTypeId={form.errors.work_type_id}
                        errorCustomText={form.errors.damage_type}
                        idPrefix="request-work-type"
                        compact
                    />
                </div>

                <div className="space-y-1">
                    <Label htmlFor="request-category" className="text-xs">
                        Tipe Prioritas
                    </Label>
                    <select
                        id="request-category"
                        className="h-9 w-full rounded-lg border border-border bg-card px-2.5 text-xs"
                        value={form.data.category}
                        onChange={(event) =>
                            form.setData(
                                'category',
                                event.target
                                    .value as PageProps['workOrder']['category'],
                            )
                        }
                    >
                        <option value="normal">Normal (6 HK)</option>
                        <option value="accident">
                            Urgent · Kecelakaan (3 HK)
                        </option>
                        <option value="owner">Urgent · Owner (3 HK)</option>
                    </select>
                </div>

                <div className="space-y-1">
                    <Label htmlFor="request-description" className="text-xs">
                        Keterangan
                    </Label>
                    <Textarea
                        id="request-description"
                        rows={3}
                        required
                        value={form.data.description}
                        onChange={(event) =>
                            form.setData('description', event.target.value)
                        }
                        aria-invalid={Boolean(form.errors.description)}
                    />
                    {form.errors.description && (
                        <p className="text-xs text-danger">
                            {form.errors.description}
                        </p>
                    )}
                </div>

                <PersonnelRequirementField
                    enabled={specifyPersonnel}
                    count={personnelDraft}
                    onToggle={(checked) => {
                        setSpecifyPersonnel(checked);
                        form.setData(
                            'personnel_count',
                            checked ? personnelDraft : null,
                        );
                    }}
                    onChangeCount={(nextCount) => {
                        setPersonnelDraft(nextCount);
                        form.setData('personnel_count', nextCount);
                    }}
                    error={form.errors.personnel_count}
                    idPrefix="request-personnel"
                />

                <div className="flex flex-wrap gap-2 pt-1">
                    <Button
                        type="submit"
                        variant="secondary"
                        disabled={form.processing}
                    >
                        Simpan Revisi
                    </Button>
                    {canResubmit && (
                        <Button
                            type="button"
                            onClick={() =>
                                router.post(
                                    resubmitRequestAction({
                                        tenant,
                                        workOrder: workOrder.id,
                                    }).url,
                                    {},
                                    { preserveScroll: true },
                                )
                            }
                        >
                            Ajukan Ulang
                        </Button>
                    )}
                </div>
            </form>
        </section>
    );
}

/**
 * R12: pembatalan oleh pemohon/approver department pengaju sebelum WO dirilis.
 */
function CancelRequestPanel({ workOrder }: { workOrder: PageProps['workOrder'] }) {
    const tenant = useRequiredTenant('work-orders.request.cancel');
    const [open, setOpen] = useState(false);
    const form = useForm<{ reason: string }>({ reason: '' });

    return (
        <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
                <p className="text-xs font-medium text-ink">
                    Batalkan Permintaan
                </p>
                <p className="text-[11px] text-ink-muted">
                    Menghentikan WO permanen sebelum dirilis ke tujuan.
                </p>
            </div>

            <Button
                variant="outline"
                size="sm"
                className="shrink-0 border-danger/30 text-danger hover:bg-danger-subtle"
                onClick={() => setOpen(true)}
            >
                <Ban className="size-3.5" aria-hidden="true" />
                Batalkan
            </Button>

            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Batalkan permintaan?</DialogTitle>
                        <DialogDescription>
                            {workOrder.nomor_wo} akan berstatus Dibatalkan dan
                            tidak dapat diajukan ulang.
                        </DialogDescription>
                    </DialogHeader>
                    <form
                        className="space-y-4"
                        onSubmit={(event) => {
                            event.preventDefault();
                            form.post(
                                cancelRequestAction({
                                    tenant,
                                    workOrder: workOrder.id,
                                }).url,
                                {
                                    preserveScroll: true,
                                    onSuccess: () => {
                                        form.reset();
                                        setOpen(false);
                                    },
                                },
                            );
                        }}
                    >
                        <div className="space-y-1.5">
                            <Label htmlFor="cancel-reason">
                                Alasan (opsional, tercatat di histori)
                            </Label>
                            <Textarea
                                id="cancel-reason"
                                rows={2}
                                value={form.data.reason}
                                onChange={(event) =>
                                    form.setData('reason', event.target.value)
                                }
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
                                onClick={() => setOpen(false)}
                            >
                                Kembali
                            </Button>
                            <Button
                                type="submit"
                                variant="destructive"
                                disabled={form.processing}
                            >
                                Batalkan Permintaan
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>
        </div>
    );
}

