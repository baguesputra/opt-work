import { Head, Link, router, useForm } from '@inertiajs/react';
import type { InertiaConfig } from '@inertiajs/core';
import {
    AlertCircle,
    ArrowUpRight,
    CalendarClock,
    Check,
    CheckCircle2,
    Hourglass,
    X,
} from 'lucide-react';
import React, { useState } from 'react';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { ApprovalTabsHeader } from '@/components/work-orders/approval-tabs-header';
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
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table';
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

const formatDateShort = (value: string): string =>
    new Date(value).toLocaleDateString('id-ID', {
        day: '2-digit',
        month: 'short',
    });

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

    const inlineMeta = (
        <>
            <span className="inline-flex items-center gap-1 rounded-md border border-border bg-surface-raised px-2 py-0.5 text-ink">
                Total
                <strong className="font-mono font-bold tabular-nums">{totalQueue}</strong>
            </span>
            <span
                className={cn(
                    'inline-flex items-center gap-1 rounded-md border px-2 py-0.5',
                    deadline_extends.length > 0
                        ? 'border-warning/30 bg-warning/10 text-warning-ink'
                        : 'border-border bg-surface-raised text-ink-muted',
                )}
            >
                Deadline
                <strong className="font-mono font-bold tabular-nums">
                    {deadline_extends.length}
                </strong>
            </span>
            {can_decide_schedule && (
                <span
                    className={cn(
                        'inline-flex items-center gap-1 rounded-md border px-2 py-0.5',
                        schedule_extends.length > 0
                            ? 'border-info/25 bg-info-subtle text-info'
                            : 'border-border bg-surface-raised text-ink-muted',
                    )}
                >
                    Jadwal
                    <strong className="font-mono font-bold tabular-nums">
                        {schedule_extends.length}
                    </strong>
                </span>
            )}
        </>
    );

    return (
        <>
            <Head title="Persetujuan — Perpanjangan Tenggat" />

            <div className="mx-auto w-full max-w-[1280px] space-y-3">
                {flash?.success && (
                    <div
                        role="status"
                        className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-success-subtle px-4 py-2 text-xs font-medium text-success"
                    >
                        <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
                        <span>{flash.success}</span>
                    </div>
                )}
                {flash?.error && (
                    <div
                        role="alert"
                        className="flex items-center gap-2 rounded-lg border border-red-200 bg-danger-subtle px-4 py-2 text-xs font-medium text-danger"
                    >
                        <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
                        <span>{flash.error}</span>
                    </div>
                )}

                <div className="overflow-hidden rounded-xl border border-border bg-card shadow-card">
                    {/* Tab Strip + Inline KPI Meta */}
                    <ApprovalTabsHeader activeTab="extends" className="px-3" meta={inlineMeta} />

                    {/* Section 1: Deadline Extends */}
                    <section>
                        <div className="flex items-center justify-between gap-2 border-b border-border bg-surface-raised/50 px-3.5 py-2">
                            <div className="flex items-center gap-2">
                                <Hourglass aria-hidden="true" className="size-3.5 text-warning" />
                                <h2 className="text-xs font-semibold tracking-tight text-ink">
                                    Extend Deadline (WO Telat / Mendekati Tenggat)
                                </h2>
                            </div>
                            <span className="rounded-full bg-surface-sunken px-2 py-0.5 font-mono text-[10px] font-semibold text-ink-muted tabular-nums">
                                {deadline_extends.length}
                            </span>
                        </div>

                        {deadline_extends.length === 0 ? (
                            <p className="px-4 py-4 text-xs text-ink-muted">
                                Tidak ada pengajuan extend deadline yang menunggu keputusan Anda.
                            </p>
                        ) : (
                            <>
                                {/* Desktop Dense Table */}
                                <div className="hidden md:block">
                                    <Table>
                                        <TableHeader>
                                            <TableRow className="bg-surface-raised/30 hover:bg-surface-raised/30">
                                                <TableHead className="w-[205px]">
                                                    No. WO &amp; Tahap
                                                </TableHead>
                                                <TableHead className="min-w-[260px]">
                                                    Pekerjaan &amp; Alasan
                                                </TableHead>
                                                <TableHead className="w-[115px]">
                                                    Tambahan
                                                </TableHead>
                                                <TableHead className="w-[165px]">
                                                    Pemohon &amp; Tgl
                                                </TableHead>
                                                <TableHead className="w-[168px] text-right">
                                                    Aksi
                                                </TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {deadline_extends.map((req) => {
                                                const detailUrl = showWorkOrder({
                                                    tenant,
                                                    workOrder: req.work_order_id,
                                                }).url;

                                                return (
                                                    <TableRow
                                                        key={req.id}
                                                        onClick={() => router.visit(detailUrl)}
                                                        className="cursor-pointer transition-colors hover:bg-surface-raised/60"
                                                    >
                                                        <TableCell className="py-2 align-middle">
                                                            <div className="flex flex-col items-start gap-1">
                                                                <span className="font-mono text-xs font-semibold text-ink">
                                                                    {req.nomor_wo ?? '—'}
                                                                </span>
                                                                <span className="inline-flex items-center gap-1 rounded border border-warning/30 bg-warning/10 px-1.5 py-0 text-[10px] font-semibold text-warning-ink">
                                                                    {stageLabel[req.stage]}
                                                                </span>
                                                            </div>
                                                        </TableCell>

                                                        <TableCell className="max-w-[380px] py-2 align-middle">
                                                            <p className="truncate text-sm font-medium text-ink">
                                                                {req.title ?? '—'}
                                                            </p>
                                                            <p className="truncate text-xs text-ink-muted">
                                                                {req.reason}
                                                            </p>
                                                        </TableCell>

                                                        <TableCell className="py-2 align-middle">
                                                            <span className="inline-flex rounded bg-brand-soft px-2 py-0.5 font-mono text-xs font-semibold whitespace-nowrap text-brand-deep dark:text-brand-strong">
                                                                +{req.days} HK
                                                            </span>
                                                        </TableCell>

                                                        <TableCell className="max-w-[175px] py-2 align-middle">
                                                            <p className="truncate text-xs font-medium text-ink">
                                                                {req.requester_name ?? '—'}
                                                            </p>
                                                            <time className="font-mono text-[11px] text-ink-subtle tabular-nums">
                                                                {formatDateShort(req.created_at)}
                                                            </time>
                                                        </TableCell>

                                                        <TableCell
                                                            className="py-2 text-right align-middle"
                                                            onClick={(event) =>
                                                                event.stopPropagation()
                                                            }
                                                        >
                                                            <div className="inline-flex items-center justify-end gap-1">
                                                                <Button
                                                                    type="button"
                                                                    size="sm"
                                                                    className="h-7.5 px-2 text-xs"
                                                                    onClick={() =>
                                                                        setConfirmDeadlineApprove(
                                                                            req,
                                                                        )
                                                                    }
                                                                >
                                                                    <Check
                                                                        className="size-3.5"
                                                                        aria-hidden="true"
                                                                    />
                                                                    Setujui
                                                                </Button>
                                                                <Button
                                                                    type="button"
                                                                    size="icon"
                                                                    variant="outline"
                                                                    title="Tolak extend"
                                                                    aria-label={`Tolak extend ${req.nomor_wo ?? ''}`}
                                                                    className="size-7.5"
                                                                    onClick={() => {
                                                                        rejectDeadlineForm.reset();
                                                                        setRejectDeadlineTarget(
                                                                            req,
                                                                        );
                                                                    }}
                                                                >
                                                                    <X
                                                                        className="size-3.5 text-danger"
                                                                        aria-hidden="true"
                                                                    />
                                                                </Button>
                                                                <Button
                                                                    asChild
                                                                    size="icon"
                                                                    variant="outline"
                                                                    title="Detail WO"
                                                                    aria-label={`Detail ${req.nomor_wo ?? ''}`}
                                                                    className="size-7.5"
                                                                >
                                                                    <Link href={detailUrl}>
                                                                        <ArrowUpRight
                                                                            className="size-3.5"
                                                                            aria-hidden="true"
                                                                        />
                                                                    </Link>
                                                                </Button>
                                                            </div>
                                                        </TableCell>
                                                    </TableRow>
                                                );
                                            })}
                                        </TableBody>
                                    </Table>
                                </div>

                                {/* Mobile Compact List */}
                                <div className="divide-y divide-border md:hidden">
                                    {deadline_extends.map((req) => {
                                        const detailUrl = showWorkOrder({
                                            tenant,
                                            workOrder: req.work_order_id,
                                        }).url;

                                        return (
                                            <div
                                                key={req.id}
                                                onClick={() => router.visit(detailUrl)}
                                                className="flex cursor-pointer flex-col gap-1.5 px-3.5 py-2.5 hover:bg-surface-raised/60"
                                            >
                                                <div className="flex items-center justify-between gap-2">
                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                        <span className="font-mono text-xs font-semibold text-ink">
                                                            {req.nomor_wo ?? '—'}
                                                        </span>
                                                        <span className="rounded bg-brand-soft px-1.5 py-0 font-mono text-[10px] font-semibold text-brand-deep dark:text-brand-strong">
                                                            +{req.days} HK
                                                        </span>
                                                    </div>
                                                    <time className="font-mono text-[11px] text-ink-subtle tabular-nums">
                                                        {formatDateShort(req.created_at)}
                                                    </time>
                                                </div>
                                                <p className="truncate text-sm font-medium text-ink">
                                                    {req.title ?? '—'}
                                                </p>
                                                <p className="truncate text-xs text-ink-muted">
                                                    {req.requester_name ?? '—'} — {req.reason}
                                                </p>
                                                <div
                                                    className="flex items-center justify-end gap-1.5 pt-1"
                                                    onClick={(event) => event.stopPropagation()}
                                                >
                                                    <Button
                                                        type="button"
                                                        size="sm"
                                                        variant="outline"
                                                        className="h-7 px-2 text-xs text-danger"
                                                        onClick={() => {
                                                            rejectDeadlineForm.reset();
                                                            setRejectDeadlineTarget(req);
                                                        }}
                                                    >
                                                        Tolak
                                                    </Button>
                                                    <Button
                                                        type="button"
                                                        size="sm"
                                                        className="h-7 px-2.5 text-xs"
                                                        onClick={() =>
                                                            setConfirmDeadlineApprove(req)
                                                        }
                                                    >
                                                        Setujui
                                                    </Button>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </>
                        )}
                    </section>

                    {/* Section 2: Schedule Extends */}
                    {can_decide_schedule && (
                        <section>
                            <div className="flex items-center justify-between gap-2 border-y border-border bg-surface-raised/50 px-3.5 py-2">
                                <div className="flex items-center gap-2">
                                    <CalendarClock
                                        aria-hidden="true"
                                        className="size-3.5 text-info"
                                    />
                                    <h2 className="text-xs font-semibold tracking-tight text-ink">
                                        Extend Jadwal Terencana (DGM / GM)
                                    </h2>
                                </div>
                                <span className="rounded-full bg-surface-sunken px-2 py-0.5 font-mono text-[10px] font-semibold text-ink-muted tabular-nums">
                                    {schedule_extends.length}
                                </span>
                            </div>

                            {schedule_extends.length === 0 ? (
                                <p className="px-4 py-4 text-xs text-ink-muted">
                                    Tidak ada pengajuan extend jadwal yang menunggu approval DGM/GM.
                                </p>
                            ) : (
                                <>
                                    {/* Desktop Dense Table */}
                                    <div className="hidden md:block">
                                        <Table>
                                            <TableHeader>
                                                <TableRow className="bg-surface-raised/30 hover:bg-surface-raised/30">
                                                    <TableHead className="w-[170px]">
                                                        No. WO
                                                    </TableHead>
                                                    <TableHead className="min-w-[260px]">
                                                        Pekerjaan &amp; Alasan
                                                    </TableHead>
                                                    <TableHead className="w-[210px]">
                                                        Perubahan Jadwal
                                                    </TableHead>
                                                    <TableHead className="w-[150px]">
                                                        Pemohon
                                                    </TableHead>
                                                    <TableHead className="w-[168px] text-right">
                                                        Aksi
                                                    </TableHead>
                                                </TableRow>
                                            </TableHeader>
                                            <TableBody>
                                                {schedule_extends.map((planning) => {
                                                    const detailUrl = showWorkOrder({
                                                        tenant,
                                                        workOrder: planning.work_order_id,
                                                    }).url;

                                                    return (
                                                        <TableRow
                                                            key={planning.id}
                                                            onClick={() => router.visit(detailUrl)}
                                                            className="cursor-pointer transition-colors hover:bg-surface-raised/60"
                                                        >
                                                            <TableCell className="py-2 align-middle">
                                                                <span className="font-mono text-xs font-semibold text-ink">
                                                                    {planning.nomor_wo ?? '—'}
                                                                </span>
                                                            </TableCell>

                                                            <TableCell className="max-w-[380px] py-2 align-middle">
                                                                <p className="truncate text-sm font-medium text-ink">
                                                                    {planning.title ?? '—'}
                                                                </p>
                                                                {planning.extend_reason && (
                                                                    <p className="truncate text-xs text-ink-muted">
                                                                        {planning.extend_reason}
                                                                    </p>
                                                                )}
                                                            </TableCell>

                                                            <TableCell className="py-2 align-middle">
                                                                <span className="inline-flex items-center rounded border border-info/25 bg-info-subtle px-2 py-0.5 font-mono text-[11px] font-semibold whitespace-nowrap text-info">
                                                                    {planning.tgl_jadwal ?? '-'} →{' '}
                                                                    {planning.proposed_tgl_jadwal ??
                                                                        '-'}
                                                                </span>
                                                            </TableCell>

                                                            <TableCell className="max-w-[160px] py-2 align-middle">
                                                                <p className="truncate text-xs font-medium text-ink">
                                                                    {planning.requester_name ?? '—'}
                                                                </p>
                                                            </TableCell>

                                                            <TableCell
                                                                className="py-2 text-right align-middle"
                                                                onClick={(event) =>
                                                                    event.stopPropagation()
                                                                }
                                                            >
                                                                <div className="inline-flex items-center justify-end gap-1">
                                                                    <Button
                                                                        type="button"
                                                                        size="sm"
                                                                        className="h-7.5 px-2 text-xs"
                                                                        onClick={() =>
                                                                            setConfirmScheduleApprove(
                                                                                planning,
                                                                            )
                                                                        }
                                                                    >
                                                                        <Check
                                                                            className="size-3.5"
                                                                            aria-hidden="true"
                                                                        />
                                                                        Setujui
                                                                    </Button>
                                                                    <Button
                                                                        type="button"
                                                                        size="icon"
                                                                        variant="outline"
                                                                        title="Tolak extend jadwal"
                                                                        aria-label={`Tolak jadwal ${planning.nomor_wo ?? ''}`}
                                                                        className="size-7.5"
                                                                        onClick={() => {
                                                                            rejectScheduleForm.reset();
                                                                            setRejectScheduleTarget(
                                                                                planning,
                                                                            );
                                                                        }}
                                                                    >
                                                                        <X
                                                                            className="size-3.5 text-danger"
                                                                            aria-hidden="true"
                                                                        />
                                                                    </Button>
                                                                    <Button
                                                                        asChild
                                                                        size="icon"
                                                                        variant="outline"
                                                                        title="Detail WO"
                                                                        aria-label={`Detail ${planning.nomor_wo ?? ''}`}
                                                                        className="size-7.5"
                                                                    >
                                                                        <Link href={detailUrl}>
                                                                            <ArrowUpRight
                                                                                className="size-3.5"
                                                                                aria-hidden="true"
                                                                            />
                                                                        </Link>
                                                                    </Button>
                                                                </div>
                                                            </TableCell>
                                                        </TableRow>
                                                    );
                                                })}
                                            </TableBody>
                                        </Table>
                                    </div>

                                    {/* Mobile Compact List */}
                                    <div className="divide-y divide-border md:hidden">
                                        {schedule_extends.map((planning) => {
                                            const detailUrl = showWorkOrder({
                                                tenant,
                                                workOrder: planning.work_order_id,
                                            }).url;

                                            return (
                                                <div
                                                    key={planning.id}
                                                    onClick={() => router.visit(detailUrl)}
                                                    className="flex cursor-pointer flex-col gap-1.5 px-3.5 py-2.5 hover:bg-surface-raised/60"
                                                >
                                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                                        <span className="font-mono text-xs font-semibold text-ink">
                                                            {planning.nomor_wo ?? '—'}
                                                        </span>
                                                        <span className="rounded border border-info/25 bg-info-subtle px-1.5 py-0 font-mono text-[10px] font-semibold text-info">
                                                            {planning.tgl_jadwal ?? '-'} →{' '}
                                                            {planning.proposed_tgl_jadwal ?? '-'}
                                                        </span>
                                                    </div>
                                                    <p className="truncate text-sm font-medium text-ink">
                                                        {planning.title ?? '—'}
                                                    </p>
                                                    <p className="truncate text-xs text-ink-muted">
                                                        {planning.requester_name ?? '—'}
                                                        {planning.extend_reason
                                                            ? ` — ${planning.extend_reason}`
                                                            : ''}
                                                    </p>
                                                    <div
                                                        className="flex items-center justify-end gap-1.5 pt-1"
                                                        onClick={(event) => event.stopPropagation()}
                                                    >
                                                        <Button
                                                            type="button"
                                                            size="sm"
                                                            variant="outline"
                                                            className="h-7 px-2 text-xs text-danger"
                                                            onClick={() => {
                                                                rejectScheduleForm.reset();
                                                                setRejectScheduleTarget(planning);
                                                            }}
                                                        >
                                                            Tolak
                                                        </Button>
                                                        <Button
                                                            type="button"
                                                            size="sm"
                                                            className="h-7 px-2.5 text-xs"
                                                            onClick={() =>
                                                                setConfirmScheduleApprove(planning)
                                                            }
                                                        >
                                                            Setujui
                                                        </Button>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </>
                            )}
                        </section>
                    )}
                </div>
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
    breadcrumbs: [{ title: 'Work Order' }, { title: 'Persetujuan' }],
    title: 'Persetujuan — Perpanjangan Tenggat',
    description:
        'Pengajuan extend deadline dan extend jadwal yang dapat diputuskan langsung dari inbox',
};
