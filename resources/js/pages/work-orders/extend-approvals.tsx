import { Head, Link, router, useForm } from '@inertiajs/react';
import type { InertiaConfig } from '@inertiajs/core';
import {
    AlertCircle,
    CalendarClock,
    CheckCircle2,
    ChevronRight,
    Hourglass,
} from 'lucide-react';
import React, { useState } from 'react';
import { ConfirmDialog } from '@/components/confirm-dialog';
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
import { useRequiredTenant } from '@/lib/tenant';
import { cn } from '@/lib/utils';
import { show as showWorkOrder } from '@/routes/work-orders';
import {
    approve as approveExtendRequest,
    reject as rejectExtendRequest,
} from '@/routes/work-orders/extend-requests';
import {
    approve as approveScheduleExtend,
    reject as rejectScheduleExtend,
} from '@/routes/work-planning';

type DeadlineExtend = {
    id: string;
    work_order_id: string;
    nomor_wo: string | null;
    title: string | null;
    days: number;
    reason: string;
    stage: 'pending_team_leader' | 'pending_hod';
    requester_name: string | null;
    created_at: string;
};

type ScheduleExtend = {
    id: string;
    work_order_id: string;
    nomor_wo: string | null;
    title: string | null;
    tgl_jadwal: string | null;
    proposed_tgl_jadwal: string | null;
    extend_reason: string | null;
    requester_name: string | null;
};

type PageProps = InertiaConfig['sharedPageProps'] & {
    flash?: { success?: string | null; error?: string | null };
    deadline_extends: DeadlineExtend[];
    schedule_extends: ScheduleExtend[];
    can_decide_schedule: boolean;
};

const stageLabel: Record<DeadlineExtend['stage'], string> = {
    pending_team_leader: 'Menunggu Team Leader',
    pending_hod: 'Menunggu HOD',
};

const formatDate = (value: string): string =>
    new Date(value).toLocaleDateString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
    });

function EmptySection({ message }: { message: string }) {
    return (
        <div className="rounded-xl border border-dashed border-border bg-card p-6 text-center">
            <p className="text-xs text-ink-muted">{message}</p>
        </div>
    );
}

export default function ExtendApprovals({
    deadline_extends,
    schedule_extends,
    can_decide_schedule,
    flash,
}: PageProps) {
    const tenant = useRequiredTenant('work-orders.extend-approvals');

    const [confirmDeadlineApprove, setConfirmDeadlineApprove] =
        useState<DeadlineExtend | null>(null);
    const [rejectDeadlineTarget, setRejectDeadlineTarget] =
        useState<DeadlineExtend | null>(null);
    const [confirmScheduleApprove, setConfirmScheduleApprove] =
        useState<ScheduleExtend | null>(null);
    const [rejectScheduleTarget, setRejectScheduleTarget] =
        useState<ScheduleExtend | null>(null);

    const rejectDeadlineForm = useForm({
        reason: '',
        from_inbox: true,
    });
    const rejectScheduleForm = useForm({
        notes: '',
        from_inbox: true,
    });

    const totalQueue =
        deadline_extends.length +
        (can_decide_schedule ? schedule_extends.length : 0);

    const kpis = [
        { label: 'Total Antrean Extend', value: totalQueue, tone: 'text-ink' },
        {
            label: 'Extend Deadline (TL/HOD)',
            value: deadline_extends.length,
            tone: deadline_extends.length > 0 ? 'text-warning-ink' : 'text-ink-muted',
        },
        {
            label: 'Extend Jadwal (DGM/GM)',
            value: can_decide_schedule ? schedule_extends.length : 0,
            tone:
                can_decide_schedule && schedule_extends.length > 0
                    ? 'text-info'
                    : 'text-ink-muted',
        },
    ];

    return (
        <>
            <Head title="Persetujuan Extend" />

            <div className="mx-auto w-full max-w-[1200px] space-y-4">
                {flash?.success && (
                    <div
                        role="status"
                        className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-success-subtle px-4 py-2.5 text-xs font-medium text-success"
                    >
                        <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
                        <span>{flash.success}</span>
                    </div>
                )}
                {flash?.error && (
                    <div
                        role="alert"
                        className="flex items-center gap-2 rounded-lg border border-red-200 bg-danger-subtle px-4 py-2.5 text-xs font-medium text-danger"
                    >
                        <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
                        <span>{flash.error}</span>
                    </div>
                )}

                {/* Slim 1-Row Horizontal KPI Strip */}
                <section className="grid grid-cols-1 divide-y divide-border overflow-hidden rounded-lg border border-border bg-card shadow-card sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                    {kpis.map((item) => (
                        <div
                            key={item.label}
                            className="flex items-center justify-between gap-2 px-3.5 py-2"
                        >
                            <p className="truncate text-[11.5px] font-medium text-ink-muted">
                                {item.label}
                            </p>
                            <p
                                className={cn(
                                    'shrink-0 font-mono text-base font-bold tabular-nums',
                                    item.tone,
                                )}
                            >
                                {item.value}
                            </p>
                        </div>
                    ))}
                </section>

                {/* Deadline Extends */}
                <section className="space-y-3">
                    <div className="flex items-center gap-2">
                        <Hourglass aria-hidden="true" className="size-4 text-warning" />
                        <h2 className="text-sm font-semibold tracking-tight text-ink sm:text-base">
                            Extend Deadline (WO Telat / Mendekati Tenggat)
                        </h2>
                    </div>

                    {deadline_extends.length === 0 ? (
                        <EmptySection message="Tidak ada pengajuan extend deadline yang menunggu keputusan Anda." />
                    ) : (
                        <div className="space-y-3">
                            {deadline_extends.map((req) => (
                                <article
                                    key={req.id}
                                    className="rounded-xl border border-border bg-card p-4 shadow-card sm:p-5"
                                >
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span className="inline-flex items-center gap-1 rounded-sm border border-warning/30 bg-warning/10 px-2 py-0.5 text-xs font-semibold text-warning-ink">
                                                <Hourglass aria-hidden="true" className="size-3" />
                                                {stageLabel[req.stage]}
                                            </span>
                                            <span className="inline-flex items-center rounded-sm border border-border bg-surface-raised px-2 py-0.5 font-mono text-xs font-semibold text-ink">
                                                {req.nomor_wo ?? '—'}
                                            </span>
                                            <span className="rounded-sm bg-brand-soft px-2 py-0.5 font-mono text-xs font-semibold text-brand-deep dark:text-brand-strong">
                                                +{req.days} hari kerja
                                            </span>
                                        </div>
                                        <time className="text-xs text-ink-subtle tabular-nums">
                                            {formatDate(req.created_at)}
                                        </time>
                                    </div>

                                    <Link
                                        href={showWorkOrder({
                                            tenant,
                                            workOrder: req.work_order_id,
                                        })}
                                        className="mt-2 block text-sm font-bold leading-snug text-ink hover:text-brand focus-visible:ring-2 focus-visible:ring-brand focus-visible:outline-none sm:text-base"
                                    >
                                        {req.title ?? '—'}
                                    </Link>

                                    <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
                                        Diajukan oleh{' '}
                                        <strong className="font-medium text-ink">
                                            {req.requester_name ?? '—'}
                                        </strong>
                                        {' — '}
                                        {req.reason}
                                    </p>

                                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <Button
                                                size="sm"
                                                className="h-9"
                                                onClick={() => setConfirmDeadlineApprove(req)}
                                            >
                                                Setujui Extend
                                            </Button>
                                            <Button
                                                size="sm"
                                                variant="destructive"
                                                className="h-9"
                                                onClick={() => {
                                                    rejectDeadlineForm.reset();
                                                    setRejectDeadlineTarget(req);
                                                }}
                                            >
                                                Tolak
                                            </Button>
                                        </div>
                                        <Button size="sm" variant="ghost" className="h-9 text-xs" asChild>
                                            <Link
                                                href={showWorkOrder({
                                                    tenant,
                                                    workOrder: req.work_order_id,
                                                })}
                                            >
                                                Detail WO
                                                <ChevronRight className="size-3.5" aria-hidden="true" />
                                            </Link>
                                        </Button>
                                    </div>
                                </article>
                            ))}
                        </div>
                    )}
                </section>

                {/* Schedule Extends */}
                {can_decide_schedule && (
                    <section className="space-y-3">
                        <div className="flex items-center gap-2">
                            <CalendarClock aria-hidden="true" className="size-4 text-info" />
                            <h2 className="text-sm font-semibold tracking-tight text-ink sm:text-base">
                                Extend Jadwal Terencana (DGM / GM)
                            </h2>
                        </div>

                        {schedule_extends.length === 0 ? (
                            <EmptySection message="Tidak ada pengajuan extend jadwal yang menunggu approval DGM/GM." />
                        ) : (
                            <div className="space-y-3">
                                {schedule_extends.map((planning) => (
                                    <article
                                        key={planning.id}
                                        className="rounded-xl border border-border bg-card p-4 shadow-card sm:p-5"
                                    >
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span className="inline-flex items-center rounded-sm border border-border bg-surface-raised px-2 py-0.5 font-mono text-xs font-semibold text-ink">
                                                {planning.nomor_wo ?? '—'}
                                            </span>
                                            <span className="inline-flex items-center gap-1 rounded-sm border border-info/25 bg-info-subtle px-2 py-0.5 font-mono text-xs font-semibold text-info">
                                                {planning.tgl_jadwal ?? '-'} →{' '}
                                                {planning.proposed_tgl_jadwal ?? '-'}
                                            </span>
                                        </div>

                                        <Link
                                            href={showWorkOrder({
                                                tenant,
                                                workOrder: planning.work_order_id,
                                            })}
                                            className="mt-2 block text-sm font-bold leading-snug text-ink hover:text-brand focus-visible:ring-2 focus-visible:ring-brand focus-visible:outline-none sm:text-base"
                                        >
                                            {planning.title ?? '—'}
                                        </Link>

                                        <p className="mt-1.5 text-xs text-ink-muted">
                                            Diajukan oleh{' '}
                                            <strong className="font-medium text-ink">
                                                {planning.requester_name ?? '—'}
                                            </strong>
                                            {planning.extend_reason
                                                ? ` — ${planning.extend_reason}`
                                                : ''}
                                        </p>

                                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <Button
                                                    size="sm"
                                                    className="h-9"
                                                    onClick={() =>
                                                        setConfirmScheduleApprove(planning)
                                                    }
                                                >
                                                    Setujui Jadwal Baru
                                                </Button>
                                                <Button
                                                    size="sm"
                                                    variant="destructive"
                                                    className="h-9"
                                                    onClick={() => {
                                                        rejectScheduleForm.reset();
                                                        setRejectScheduleTarget(planning);
                                                    }}
                                                >
                                                    Tolak
                                                </Button>
                                            </div>
                                            <Button
                                                size="sm"
                                                variant="ghost"
                                                className="h-9 text-xs"
                                                asChild
                                            >
                                                <Link
                                                    href={showWorkOrder({
                                                        tenant,
                                                        workOrder: planning.work_order_id,
                                                    })}
                                                >
                                                    Detail WO
                                                    <ChevronRight
                                                        className="size-3.5"
                                                        aria-hidden="true"
                                                    />
                                                </Link>
                                            </Button>
                                        </div>
                                    </article>
                                ))}
                            </div>
                        )}
                    </section>
                )}
            </div>

            {/* Confirm Deadline Approve */}
            <ConfirmDialog
                title={`Setujui extend ${confirmDeadlineApprove?.nomor_wo ?? ''}?`}
                description={`Pengajuan +${confirmDeadlineApprove?.days ?? 0} hari kerja akan disetujui pada tahap berjalan.`}
                confirmLabel="Setujui Extend"
                open={confirmDeadlineApprove !== null}
                onOpenChange={(next) => {
                    if (!next) setConfirmDeadlineApprove(null);
                }}
                onConfirm={() => {
                    if (!confirmDeadlineApprove) return;
                    const target = confirmDeadlineApprove;
                    setConfirmDeadlineApprove(null);
                    router.post(
                        approveExtendRequest({
                            tenant,
                            workOrder: target.work_order_id,
                            extendRequest: target.id,
                        }).url,
                        { from_inbox: true },
                        { preserveScroll: true },
                    );
                }}
            />

            {/* Reject Deadline Extend Dialog */}
            <Dialog
                open={rejectDeadlineTarget !== null}
                onOpenChange={(next) => {
                    if (!next) {
                        rejectDeadlineForm.reset();
                        setRejectDeadlineTarget(null);
                    }
                }}
            >
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>
                            Tolak Extend Deadline {rejectDeadlineTarget?.nomor_wo}
                        </DialogTitle>
                        <DialogDescription>
                            Alasan wajib diisi agar tim lapangan mengetahui dasar penolakan.
                        </DialogDescription>
                    </DialogHeader>
                    <form
                        className="space-y-4"
                        onSubmit={(e) => {
                            e.preventDefault();
                            if (!rejectDeadlineTarget) return;
                            rejectDeadlineForm.post(
                                rejectExtendRequest({
                                    tenant,
                                    workOrder: rejectDeadlineTarget.work_order_id,
                                    extendRequest: rejectDeadlineTarget.id,
                                }).url,
                                {
                                    preserveScroll: true,
                                    onSuccess: () => {
                                        rejectDeadlineForm.reset();
                                        setRejectDeadlineTarget(null);
                                    },
                                },
                            );
                        }}
                    >
                        <div className="space-y-1.5">
                            <Label htmlFor="reject-deadline-reason">Alasan penolakan</Label>
                            <Textarea
                                id="reject-deadline-reason"
                                rows={3}
                                required
                                value={rejectDeadlineForm.data.reason}
                                onChange={(e) =>
                                    rejectDeadlineForm.setData('reason', e.target.value)
                                }
                                aria-invalid={Boolean(rejectDeadlineForm.errors.reason)}
                            />
                            {rejectDeadlineForm.errors.reason && (
                                <p className="text-xs text-danger">
                                    {rejectDeadlineForm.errors.reason}
                                </p>
                            )}
                        </div>
                        <DialogFooter>
                            <Button
                                type="button"
                                variant="secondary"
                                onClick={() => setRejectDeadlineTarget(null)}
                            >
                                Batal
                            </Button>
                            <Button
                                type="submit"
                                variant="destructive"
                                disabled={rejectDeadlineForm.processing}
                            >
                                Tolak Extend
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            {/* Confirm Schedule Extend Approve */}
            <ConfirmDialog
                title={`Setujui extend jadwal ${confirmScheduleApprove?.nomor_wo ?? ''}?`}
                description={`Tanggal jadwal akan digeser menjadi ${confirmScheduleApprove?.proposed_tgl_jadwal ?? '-'}.`}
                confirmLabel="Setujui Jadwal Baru"
                open={confirmScheduleApprove !== null}
                onOpenChange={(next) => {
                    if (!next) setConfirmScheduleApprove(null);
                }}
                onConfirm={() => {
                    if (!confirmScheduleApprove) return;
                    const target = confirmScheduleApprove;
                    setConfirmScheduleApprove(null);
                    router.post(
                        approveScheduleExtend({
                            tenant,
                            workPlanning: target.id,
                        }).url,
                        { from_inbox: true },
                        { preserveScroll: true },
                    );
                }}
            />

            {/* Reject Schedule Extend Dialog */}
            <Dialog
                open={rejectScheduleTarget !== null}
                onOpenChange={(next) => {
                    if (!next) {
                        rejectScheduleForm.reset();
                        setRejectScheduleTarget(null);
                    }
                }}
            >
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>
                            Tolak Extend Jadwal {rejectScheduleTarget?.nomor_wo}
                        </DialogTitle>
                        <DialogDescription>
                            Jadwal WO akan dipertahankan sesuai tanggal semula.
                        </DialogDescription>
                    </DialogHeader>
                    <form
                        className="space-y-4"
                        onSubmit={(e) => {
                            e.preventDefault();
                            if (!rejectScheduleTarget) return;
                            rejectScheduleForm.post(
                                rejectScheduleExtend({
                                    tenant,
                                    workPlanning: rejectScheduleTarget.id,
                                }).url,
                                {
                                    preserveScroll: true,
                                    onSuccess: () => {
                                        rejectScheduleForm.reset();
                                        setRejectScheduleTarget(null);
                                    },
                                },
                            );
                        }}
                    >
                        <div className="space-y-1.5">
                            <Label htmlFor="reject-schedule-notes">Catatan (opsional)</Label>
                            <Textarea
                                id="reject-schedule-notes"
                                rows={3}
                                value={rejectScheduleForm.data.notes}
                                onChange={(e) =>
                                    rejectScheduleForm.setData('notes', e.target.value)
                                }
                            />
                        </div>
                        <DialogFooter>
                            <Button
                                type="button"
                                variant="secondary"
                                onClick={() => setRejectScheduleTarget(null)}
                            >
                                Batal
                            </Button>
                            <Button
                                type="submit"
                                variant="destructive"
                                disabled={rejectScheduleForm.processing}
                            >
                                Tolak Extend Jadwal
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>
        </>
    );
}

ExtendApprovals.layout = {
    breadcrumbs: [{ title: 'Work Order' }, { title: 'Persetujuan Extend' }],
    title: 'Persetujuan Extend',
    description:
        'Pengajuan extend deadline dan extend jadwal yang dapat diputuskan langsung dari inbox',
};
