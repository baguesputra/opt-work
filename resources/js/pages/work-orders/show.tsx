import { Head, Link, router, useForm, usePage } from '@inertiajs/react';
import type { InertiaConfig } from '@inertiajs/core';
import React, { useMemo, useState } from 'react';
import {
    AlertCircle,
    ArrowLeft,
    Ban,
    Calendar,
    CalendarClock,
    CalendarRange,
    CheckCircle2,
    ChevronDown,
    ChevronUp,
    CircleCheck,
    ClipboardCheck,
    Clock,
    Database,
    ExternalLink,
    Eye,
    FileCheck2,
    FileText,
    History,
    Hourglass,
    ImageIcon,
    Lock,
    MapPin,
    RotateCcw,
    Search,
    Send,
    ShieldCheck,
    TriangleAlert,
    UserCheck,
    Users,
    Wrench,
    Zap,
} from 'lucide-react';
import { CategoryBadge } from '@/components/category-badge';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { EmployeeAvatar } from '@/components/employees/employee-display';
import { DatePicker } from '@/components/ui/date-picker';
import { LiveTimer } from '@/components/live-timer';
import {
    StatusBadge,
    statusLabel,
    type WoStatus,
} from '@/components/status-badge';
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
import { Separator } from '@/components/ui/separator';
import { Textarea } from '@/components/ui/textarea';
import { useRequiredTenant } from '@/lib/tenant';
import { cn } from '@/lib/utils';
import {
    acceptAssign,
    finalize as finalizeWorkOrder,
    index as workOrdersIndex,
    reject,
    review,
    submit,
    verifySubmit,
} from '@/routes/work-orders';
import {
    PersonnelRequirementField,
    WorkOrderTargetPicker,
    WorkTypeSelector,
    type TargetBranchOption,
    type WorkTypeOption,
} from '@/components/work-orders/work-order-target-fields';
import {
    index as dailyWorkIndex,
    team as dailyWorkTeam,
} from '@/routes/daily-work';
import { show as showAttachment } from '@/routes/work-orders/attachments';
import {
    approve as approveExtendRequest,
    reject as rejectExtendRequest,
    store as storeExtendRequest,
} from '@/routes/work-orders/extend-requests';
import {
    approve as approveRequestAction,
    cancel as cancelRequestAction,
    reject as rejectRequestAction,
    resubmit as resubmitRequestAction,
    update as updateRequestAction,
} from '@/routes/work-orders/request';
import workTime from '@/routes/work-orders/work-time';
import {
    approve as approveScheduleExtend,
    reject as rejectScheduleExtend,
    update as updatePlanningDetails,
} from '@/routes/work-planning';

type DeadlineState = 'on_track' | 'due_soon' | 'overdue' | 'escalated';

type WorkOrder = {
    id: string;
    nomor_wo: string;
    title: string;
    description: string;
    category: 'normal' | 'accident' | 'owner';
    status: WoStatus;
    priority?: 'low' | 'medium' | 'high' | string | null;
    work_type_id?: string | null;
    work_type_label?: string | null;
    damage_type?: string | null;
    personnel_count?: number | null;
    requested_schedule_date: string | null;
    location: string | null;
    target_tenant_id?: string;
    target_department_id: string | null;
    target_division_id?: string | null;
    target_unit_label?: string | null;
    is_cross_branch?: boolean;
    hod_action: 'execute_immediately' | 'immediate' | 'schedule' | null;
    scheduled_date: string | null;
    assigned_at: string | null;
    hod_notes: string | null;
    assigned_employees: string[] | null;
    assignment_notes: string | null;
    deadline_date: string | null;
    deadline_state: DeadlineState;
    deadline_label: string;
    extend_count: number;
    extend_reason: string | null;
    extended_at: string | null;
    request_rejection_reason: string | null;
    attachments: string[] | null;
    result_notes: string | null;
    result_attachments: string[] | null;
    requester: { name: string } | null;
    tenant?: { id: string; code: string; name: string } | null;
    target_tenant?: { id: string; code: string; name: string } | null;
    target_department: {
        kode_department?: string | null;
        nama_department: string | null;
    } | null;
    target_division?: {
        kode_division?: string | null;
        nama_division: string | null;
    } | null;
    created_at: string;
};

type EmployeeOption = {
    id: string;
    nama_employee: string;
    nik_employee?: string | null;
    photo_url?: string | null;
    division_id?: string | null;
    division_name?: string | null;
    in_target_division?: boolean;
};

/** One row of the WO audit trail (FR-1.9), newest first. */
type WoEvent = {
    id: string;
    action: string;
    from_status: string | null;
    to_status: string | null;
    meta: Record<string, unknown> | null;
    user_name: string | null;
    created_at: string;
};

/** One extend-deadline request row (FR-2.3), newest first. */
type ExtendRequestView = {
    id: string;
    days: number;
    reason: string;
    status: 'pending_team_leader' | 'pending_hod' | 'approved' | 'rejected';
    requester_name: string | null;
    created_at: string;
};

/** FR-2.4: Work Planning — jadwal detail + status extend schedule. */
type PlanningView = {
    id: string;
    tgl_jadwal: string | null;
    original_tgl_jadwal: string | null;
    proposed_tgl_jadwal: string | null;
    jam_mulai: string | null;
    jam_selesai: string | null;
    jenis_pekerjaan: string | null;
    lama_pekerjaan_hari: number | null;
    budget: number | null;
    status_jadwal: 'planned' | 'pending_extend_approval' | 'rescheduled';
    catatan: string | null;
    extend_count: number;
    extend_reason: string | null;
    requester_name: string | null;
    pending: boolean;
};

/** FR-3.1–3.3: Arsip Work Data & Analitik Post-Mortem (1:1 pada WO closed). */
type WorkDataView = {
    id: string;
    no_kerja: string;
    tgl_mulai_aktual: string | null;
    tgl_selesai_aktual: string | null;
    jam_pengerjaan: string | null;
    prediksi_penyebab: string | null;
    tindakan: string | null;
    hasil_kesimpulan: string | null;
    saran_solusi: string | null;
    finalized_at: string | null;
    pic_lead_name: string | null;
    pekerja: { id: string; nama_employee: string; role_pekerja: string }[];
};

type PageProps = InertiaConfig['sharedPageProps'] & {
    flash?: { success?: string | null; error?: string | null };
    workOrder: WorkOrder;
    requester_department_name?: string | null;
    employees: EmployeeOption[];
    assignees: EmployeeOption[];
    events: WoEvent[];
    extend_requests: ExtendRequestView[];
    /** Server-side mirror: boleh mengajukan extend (jendela telat/mendekati). */
    can_request_extend: boolean;
    /** Server-side mirror: user berada pada rantai tahap pengajuan pending. */
    can_decide_extend: boolean;
    /** FR-2.4: jadwal detail per WO Terjadwal (null untuk WO lain). */
    planning: PlanningView | null;
    /** FR-3.1–3.3: arsip snapshot + analitik post-mortem saat WO closed. */
    work_data: WorkDataView | null;
    /** Server-side mirror: user boleh mengunci analitik post-mortem sekali. */
    can_finalize_post_mortem: boolean;
    /** Server-side mirror: HOD boleh memperbarui detail jadwal sekarang. */
    can_update_planning: boolean;
    /** Server-side mirror: user adalah DGM/GM untuk memutuskan extend jadwal. */
    can_decide_schedule: boolean;
    /** ADR-0011: gerbang approval — mirror server-side (service yang memaksa). */
    can_decide_request: boolean;
    /** R12: requester/approver dept pengaju boleh membatalkan sebelum rilis. */
    can_cancel_request: boolean;
    /** R12: requester boleh merevisi WO yang ditolak dept pengaju. */
    can_edit_request: boolean;
    /** R12: requester boleh mengajukan ulang WO yang ditolak dept pengaju. */
    can_resubmit_request: boolean;
    /** OQ-4b: reviewer dept tujuan boleh membatalkan DUPLIKAT saat review. */
    can_cancel_duplicate: boolean;
    /** R19: user saat ini adalah pemohon WO ini. */
    is_requester: boolean;
    /** OQ-4b: kandidat duplikat (id + nomor) untuk banner/dialog. */
    duplicate_candidates: { id: string; nomor_wo: string }[];
    /** R12: pilihan department aktif untuk dialog revisi. */
    departments: { id: string; nama_department: string | null }[];
    targetBranches?: TargetBranchOption[];
    workTypes?: WorkTypeOption[];
    can_handle_target?: boolean;
    can_verify_target?: boolean;
    /** ADR-0011 R15–R17: user saat ini adalah pelaksana WO ini. */
    is_assignee: boolean;
    /** Timer milik pelaksana (server-computed), null bila belum ada. */
    my_time_log: {
        state: 'not_started' | 'accepted' | 'running' | 'paused' | 'finished';
        elapsed_seconds: number;
        accepted_at: string | null;
        started_at: string | null;
        finished_at: string | null;
    } | null;
    can_accept_time: boolean;
    can_start_time: boolean;
    can_pause_time: boolean;
    can_resume_time: boolean;
    source_daily_work?: {
        id: string;
        title: string;
        work_date: string;
        source: string;
        employee_id: string;
        employee_name: string | null;
    } | null;
};

/** Statuses where the HOD review decision is still open. */
const REVIEWABLE: WoStatus[] = ['waiting_hod', 'hod_approved', 'scheduled'];

/** Statuses where personnel can be (re-)assigned. */
const ASSIGNABLE: WoStatus[] = ['hod_approved', 'scheduled', 'assigned'];

/** Statuses where the pelaksana may submit execution results (FR-1.7). */
const SUBMITTABLE: WoStatus[] = ['assigned', 'in_progress', 'revision'];

/** Statuses where the HOD may verify the submitted result (FR-1.8). */
const VERIFYABLE: WoStatus[] = ['pending_verify'];

const DAMAGE_LABELS: Record<string, string> = {
    perabotan: 'Perabotan',
    elektris: 'Elektris',
    bangunan: 'Bangunan',
    transportasi: 'Transportasi',
    it_jaringan: 'IT / Jaringan',
};

const PRIORITY_SPEC: Record<string, { label: string; dot: string; tone: string }> = {
    low: {
        label: 'Low',
        dot: 'bg-slate-400',
        tone: 'border-border bg-surface-raised text-ink-muted',
    },
    medium: {
        label: 'Medium',
        dot: 'bg-amber-500',
        tone: 'border-amber-200 bg-warning-subtle text-warning-ink dark:border-amber-500/30',
    },
    high: {
        label: 'High',
        dot: 'bg-red-500',
        tone: 'border-red-200 bg-danger-subtle text-danger dark:border-red-500/30',
    },
};

const actionLabel: Record<string, string> = {
    created: 'Work Order dibuat',
    request_approved: 'Persetujuan department pengaju — WO dirilis',
    request_rejected: 'Ditolak department pengaju',
    request_updated: 'Revisi permintaan oleh pemohon',
    resubmitted: 'Diajukan ulang oleh pemohon',
    cancelled: 'Work Order dibatalkan',
    accepted: 'Pelaksana menerima penugasan',
    time_started: 'Pelaksana mulai bekerja',
    time_paused: 'Timer dijeda',
    time_resumed: 'Timer dilanjutkan',
    reviewed: 'Keputusan review HOD',
    assigned: 'Penugasan pelaksana',
    submitted: 'Hasil diserahkan',
    verified: 'Hasil terverifikasi — WO ditutup',
    rejected: 'Hasil dikembalikan untuk revisi',
    extend_requested: 'Pengajuan extend deadline',
    extend_tl_approved: 'Team Leader menyetujui extend',
    extend_approved: 'Extend disetujui — deadline bergeser',
    extend_rejected: 'Pengajuan extend ditolak',
    schedule_extend_requested: 'Pengajuan extend jadwal',
    schedule_extended: 'Extend jadwal disetujui DGM/GM — jadwal bergeser',
    schedule_extend_rejected: 'Extend jadwal ditolak DGM/GM',
    post_mortem_finalized: 'Analitik Post-Mortem difinalisasi & dikunci',
};

const formatDate = (value: string): string =>
    new Date(value).toLocaleDateString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
    });

const formatDateTime = (value: string): string =>
    new Date(value).toLocaleString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    });

const formatCurrency = (amount: number): string =>
    new Intl.NumberFormat('id-ID', {
        style: 'currency',
        currency: 'IDR',
        maximumFractionDigits: 0,
    }).format(amount);

function formatDamageType(raw?: string | null): string {
    if (!raw) return '—';
    return DAMAGE_LABELS[raw] ?? raw;
}

function DeadlineChip({ state, label }: { state: DeadlineState; label: string }) {
    const colors: Record<DeadlineState, string> = {
        on_track: 'border-emerald-200 bg-success-subtle text-success dark:border-emerald-500/30',
        due_soon: 'border-amber-200 bg-warning-subtle text-warning-ink dark:border-amber-500/30',
        overdue: 'border-red-200 bg-danger-subtle text-danger dark:border-red-500/30',
        escalated: 'border-red-300 bg-escalation-subtle text-escalation dark:border-red-500/40',
    };

    return (
        <span
            className={cn(
                'inline-flex items-center gap-1 rounded-sm border px-2 py-0.5 text-xs font-semibold whitespace-nowrap',
                colors[state],
            )}
        >
            <Clock className="size-3" aria-hidden="true" />
            {label}
        </span>
    );
}

function PriorityBadge({ priority }: { priority?: string | null }) {
    if (!priority) return null;
    const spec = PRIORITY_SPEC[priority] ?? {
        label: priority,
        dot: 'bg-slate-400',
        tone: 'border-border bg-surface-raised text-ink-muted',
    };

    return (
        <span
            className={cn(
                'inline-flex items-center gap-1.5 rounded-sm border px-2 py-0.5 text-xs font-semibold whitespace-nowrap',
                spec.tone,
            )}
        >
            <span className={cn('size-1.5 rounded-full', spec.dot)} aria-hidden="true" />
            Prioritas {spec.label}
        </span>
    );
}

/**
 * Single-row horizontal progress stepper shown for every viewer so anyone
 * inspecting the WO immediately knows its stage in the lifecycle.
 */
function WorkflowStepper({
    status,
    events,
}: {
    status: WoStatus;
    events: WoEvent[];
}) {
    const hasCrossDeptStep =
        status === 'pending_dept_approval' ||
        status === 'rejected_by_dept' ||
        events.some((event) =>
            ['request_approved', 'request_rejected'].includes(event.action),
        );

    const isCancelled = status === 'cancelled';
    const isRejectedDept = status === 'rejected_by_dept';
    const isClosed = status === 'closed';

    const steps = [
        {
            key: 'submitted',
            label: 'Diajukan',
            state: 'done' as const,
        },
        ...(hasCrossDeptStep
            ? [
                  {
                      key: 'approval',
                      label: isRejectedDept ? 'Ditolak Dept' : 'Persetujuan Dept',
                      state: isRejectedDept
                          ? ('danger' as const)
                          : status === 'pending_dept_approval'
                            ? ('current' as const)
                            : isCancelled
                              ? ('pending' as const)
                              : ('done' as const),
                  },
              ]
            : []),
        {
            key: 'review',
            label: 'Review HOD',
            state: ['waiting_hod', 'hod_approved', 'scheduled'].includes(status)
                ? ('current' as const)
                : [
                        'assigned',
                        'in_progress',
                        'revision',
                        'pending_verify',
                        'closed',
                        'overdue',
                        'escalated',
                    ].includes(status)
                  ? ('done' as const)
                  : ('pending' as const),
        },
        {
            key: 'work',
            label: status === 'revision' ? 'Revisi Pelaksana' : 'Dikerjakan',
            state:
                status === 'revision'
                    ? ('warning' as const)
                    : ['assigned', 'in_progress', 'overdue', 'escalated'].includes(status)
                      ? ('current' as const)
                      : ['pending_verify', 'closed'].includes(status)
                        ? ('done' as const)
                        : ('pending' as const),
        },
        {
            key: 'verify',
            label: 'Verifikasi',
            state:
                status === 'pending_verify'
                    ? ('current' as const)
                    : isClosed
                      ? ('done' as const)
                      : ('pending' as const),
        },
        {
            key: 'done',
            label: isCancelled ? 'Dibatalkan' : 'Selesai',
            state: isCancelled
                ? ('muted' as const)
                : isClosed
                  ? ('done' as const)
                  : ('pending' as const),
        },
    ];

    const pillStyles = {
        done: 'text-success',
        current: 'rounded-full bg-info/10 px-2 py-0.5 text-info font-semibold',
        warning: 'rounded-full bg-warning-subtle px-2 py-0.5 text-warning-ink font-semibold',
        danger: 'rounded-full bg-danger-subtle px-2 py-0.5 text-danger font-semibold',
        muted: 'rounded-full bg-surface-sunken px-2 py-0.5 text-ink-muted font-semibold',
        pending: 'text-ink-subtle',
    } as const;

    const dotStyles = {
        done: 'bg-success',
        current: 'bg-info ring-2 ring-info/25',
        warning: 'bg-warning ring-2 ring-warning/25',
        danger: 'bg-danger ring-2 ring-danger/25',
        muted: 'bg-slate-400',
        pending: 'bg-border',
    } as const;

    return (
        <ol
            aria-label="Tahapan Work Order"
            className="flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-xl border border-border bg-card px-4 py-2.5 shadow-card"
        >
            {steps.map((step, index) => (
                <li key={step.key} className="flex items-center gap-2">
                    {index > 0 && (
                        <span
                            aria-hidden="true"
                            className={cn(
                                'h-px w-4 sm:w-6',
                                step.state === 'done' || step.state === 'current'
                                    ? 'bg-success/50'
                                    : 'bg-border',
                            )}
                        />
                    )}
                    <span
                        className={cn(
                            'inline-flex items-center gap-1.5 text-xs font-medium',
                            pillStyles[step.state],
                        )}
                        aria-current={step.state === 'current' ? 'step' : undefined}
                    >
                        <span
                            aria-hidden="true"
                            className={cn('inline-block size-2 rounded-full', dotStyles[step.state])}
                        />
                        {step.label}
                    </span>
                </li>
            ))}
        </ol>
    );
}

function StatusFallbackCard({
    workOrder,
    assignees,
}: {
    workOrder: WorkOrder;
    assignees: EmployeeOption[];
}) {
    const guidance = (() => {
        switch (workOrder.status) {
            case 'pending_dept_approval':
                return {
                    title: 'Menunggu Persetujuan Atasan / HOD Asal',
                    body: 'Pengajuan ini sedang menunggu persetujuan atasan divisi atau HOD asal sebelum diteruskan ke unit tujuan.',
                    tone: 'border-amber-200 bg-warning-subtle/60 text-warning-ink',
                };
            case 'rejected_by_dept':
                return {
                    title: 'Ditolak Atasan / HOD Asal',
                    body: 'Pengajuan dikembalikan oleh atasan/HOD pengaju. Pemohon dapat merevisi dan mengajukan ulang atau membatalkan WO ini.',
                    tone: 'border-red-200 bg-danger-subtle/60 text-danger',
                };
            case 'waiting_hod':
                return {
                    title: 'Menunggu Penerimaan Unit Tujuan',
                    body: `Menunggu Admin atau Atasan/HOD ${workOrder.target_unit_label ?? workOrder.target_department?.nama_department ?? 'unit tujuan'} menerima & mendelegasikan pelaksana.`,
                    tone: 'border-blue-200 bg-info-subtle/60 text-info',
                };
            case 'hod_approved':
            case 'scheduled':
                return {
                    title:
                        workOrder.status === 'scheduled'
                            ? 'Work Order Terjadwal'
                            : 'Diterima — Menunggu Penugasan Staf',
                    body: 'Admin / Atasan / HOD unit tujuan akan mendelegasikan staf pelaksana untuk mengerjakan Work Order ini.',
                    tone: 'border-blue-200 bg-info-subtle/60 text-info',
                };
            case 'assigned':
            case 'in_progress':
            case 'revision':
                return {
                    title:
                        workOrder.status === 'revision'
                            ? 'Sedang Dalam Revisi Pelaksana'
                            : 'Sedang Ditangani Pelaksana',
                    body:
                        assignees.length > 0
                            ? `Pelaksana aktif: ${assignees.map((a) => a.nama_employee).join(', ')}.`
                            : 'Pelaksana sedang mengerjakan permintaan ini.',
                    tone: 'border-blue-200 bg-info-subtle/60 text-info',
                };
            case 'pending_verify':
                return {
                    title: 'Menunggu Verifikasi HOD',
                    body: 'Hasil pekerjaan sudah diserahkan oleh pelaksana dan sedang menunggu verifikasi penutupan dari HOD.',
                    tone: 'border-amber-200 bg-warning-subtle/60 text-warning-ink',
                };
            case 'closed':
                return {
                    title: 'Work Order Selesai & Ditutup',
                    body: 'Seluruh pekerjaan telah diverifikasi dan diarsipkan.',
                    tone: 'border-emerald-200 bg-success-subtle/60 text-success',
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

    return (
        <section className="rounded-xl border border-border bg-card p-4 shadow-card sm:p-5">
            <h2 className="text-xs font-semibold tracking-wider text-ink-subtle uppercase">
                Status &amp; Kontrol SLA
            </h2>

            <div className={cn('mt-3 rounded-lg border p-3.5', guidance.tone)}>
                <p className="text-sm font-semibold">{guidance.title}</p>
                <p className="mt-1 text-xs leading-relaxed opacity-90">
                    {guidance.body}
                </p>
            </div>

            <dl className="mt-4 divide-y divide-border/70 border-t border-border/70 text-xs">
                <div className="flex items-center justify-between gap-3 py-2">
                    <dt className="text-ink-muted">Status Tiket</dt>
                    <dd className="font-medium text-ink">
                        <StatusBadge status={workOrder.status} compact />
                    </dd>
                </div>
                <div className="flex items-center justify-between gap-3 py-2">
                    <dt className="text-ink-muted">Target Deadline</dt>
                    <dd className="font-medium text-ink tabular-nums">
                        {workOrder.deadline_date
                            ? formatDate(workOrder.deadline_date)
                            : 'Belum ditetapkan'}
                    </dd>
                </div>
                <div className="flex items-center justify-between gap-3 py-2">
                    <dt className="text-ink-muted">Kondisi SLA</dt>
                    <dd>
                        <DeadlineChip
                            state={workOrder.deadline_state}
                            label={workOrder.deadline_label}
                        />
                    </dd>
                </div>
            </dl>
        </section>
    );
}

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

            <dl className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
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
                    <dt className="text-[11px] text-ink-muted">Durasi Kerja</dt>
                    <dd className="mt-0.5 font-mono font-semibold text-ink tabular-nums">
                        {workData.jam_pengerjaan ?? '—'} jam
                    </dd>
                </div>
                <div className="rounded-lg border border-border/70 bg-surface-raised/60 px-3 py-2">
                    <dt className="text-[11px] text-ink-muted">PIC Verifikator</dt>
                    <dd className="mt-0.5 truncate font-semibold text-ink">
                        {workData.pic_lead_name ?? '—'}
                    </dd>
                </div>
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
 * Detail Work Order (FR-1.x) — Single-Page Enterprise Cockpit (7/5 Split).
 * Left column holds full request specs, attachments, HOD decision, execution/results,
 * and activity history. Right sticky rail prioritizes role-based actions.
 */
export default function ShowWorkOrder(props: PageProps) {
    const { workOrder, employees, assignees, events, flash } = props;
    const { auth } = usePage<PageProps>().props;
    const tenant = useRequiredTenant('work-orders.show');

    const [showAllEvents, setShowAllEvents] = useState(false);
    const [lightbox, setLightbox] = useState<{ url: string; alt: string } | null>(
        null,
    );

    const canReview = auth.can?.['work-order.review'] ?? false;
    const canAssign = auth.can?.['work-order.assign'] ?? false;
    const canSubmit = auth.can?.['work-order.submit'] ?? false;
    const canVerify = props.can_verify_target ?? (auth.can?.['work-order.verify'] ?? false);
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

    const hasPrimaryAction = Boolean(
        props.is_assignee ||
            (canSubmit && submittable) ||
            props.can_decide_request ||
            props.can_edit_request ||
            showUnifiedTargetPanel ||
            (canVerify && verifyable) ||
            canRequestExtend ||
            (pendingExtend && (canExtend || canExtendApprove)) ||
            (props.planning !== null &&
                (props.can_update_planning || props.can_decide_schedule)),
    );

    const hasSecondaryAction = Boolean(
        props.can_cancel_duplicate || props.can_cancel_request,
    );

    const hasExecutionSummary = Boolean(
        workOrder.hod_action !== null ||
            workOrder.assigned_at !== null ||
            assignees.length > 0 ||
            workOrder.hod_notes ||
            workOrder.assignment_notes ||
            workOrder.extend_count > 0 ||
            props.planning !== null ||
            workOrder.result_notes !== null ||
            (workOrder.result_attachments?.length ?? 0) > 0,
    );

    const visibleEvents = useMemo(
        () => (showAllEvents ? events : events.slice(0, 5)),
        [events, showAllEvents],
    );

    const specItems = [
        {
            label: 'Unit Tujuan',
            value:
                workOrder.target_unit_label ??
                workOrder.target_department?.nama_department ??
                '—',
            sub: workOrder.is_cross_branch
                ? workOrder.target_tenant?.name ?? null
                : workOrder.target_department?.kode_department ?? null,
        },
        {
            label: 'Lokasi',
            value: workOrder.location?.trim() || '—',
            icon: MapPin,
        },
        {
            label: 'Jenis Pekerjaan',
            value:
                workOrder.work_type_label ??
                formatDamageType(workOrder.damage_type),
            icon: Wrench,
        },
        {
            label: 'Kebutuhan Personel',
            value: workOrder.personnel_count
                ? `${workOrder.personnel_count} orang (permintaan)`
                : 'Ditentukan penerima WO',
            icon: Users,
        },
        {
            label: 'Target Deadline',
            value: workOrder.deadline_date
                ? formatDate(workOrder.deadline_date)
                : 'Belum ditetapkan',
            sub:
                workOrder.extend_count > 0
                    ? `Diperpanjang ${workOrder.extend_count}×`
                    : null,
            icon: CalendarClock,
        },
    ];

    return (
        <>
            <Head title={`${workOrder.nomor_wo} — ${workOrder.title}`} />

            <div className="mx-auto w-full max-w-[1360px] space-y-4">
                {/* LEVEL 1: Command Header Strip */}
                <header className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                            <span className="inline-flex items-center rounded-sm border border-border bg-surface-raised px-2 py-0.5 font-mono text-xs font-semibold text-ink">
                                {workOrder.nomor_wo}
                            </span>
                            {workOrder.is_cross_branch &&
                                workOrder.tenant &&
                                workOrder.target_tenant && (
                                    <span className="inline-flex items-center rounded-sm border border-brand/25 bg-brand-soft px-2 py-0.5 font-mono text-[11px] font-semibold text-brand-deep uppercase dark:text-brand-strong">
                                        {workOrder.tenant.code} →{' '}
                                        {workOrder.target_tenant.code}
                                    </span>
                                )}
                            <CategoryBadge category={workOrder.category} />
                            <PriorityBadge priority={workOrder.priority} />
                            <StatusBadge status={workOrder.status} />
                            <DeadlineChip
                                state={workOrder.deadline_state}
                                label={workOrder.deadline_label}
                            />
                        </div>

                        <Button
                            asChild
                            variant="outline"
                            size="sm"
                            className="h-8 text-xs"
                        >
                            <Link href={workOrdersIndex({ tenant })}>
                                <ArrowLeft className="size-3.5" aria-hidden="true" />
                                Daftar Work Order
                            </Link>
                        </Button>
                    </div>

                    <div>
                        <h1 className="text-lg leading-snug font-bold tracking-[-0.015em] text-ink sm:text-xl">
                            {workOrder.title}
                        </h1>
                        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted">
                            <span>
                                Pemohon:{' '}
                                <strong className="font-medium text-ink">
                                    {workOrder.requester?.name ?? '—'}
                                </strong>
                                {props.requester_department_name
                                    ? ` (${props.requester_department_name})`
                                    : ''}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                                Tujuan:{' '}
                                <strong className="font-medium text-ink">
                                    {workOrder.is_cross_branch &&
                                    workOrder.target_tenant
                                        ? `${workOrder.target_tenant.name} · `
                                        : ''}
                                    {workOrder.target_unit_label ??
                                        workOrder.target_department
                                            ?.nama_department ??
                                        '—'}
                                </strong>
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">
                                Dibuat {formatDateTime(workOrder.created_at)}
                            </span>
                        </p>
                    </div>
                </header>

                {/* Thin Workflow Progress Stepper */}
                <WorkflowStepper status={workOrder.status} events={events} />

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
                                Permintaan ditolak oleh departemen pengaju
                            </p>
                            <p className="mt-0.5 text-ink-muted">
                                {workOrder.request_rejection_reason}
                            </p>
                        </div>
                    </div>
                )}

                {/* LEVEL 2: Single-Page 7/5 Enterprise Cockpit */}
                <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
                    {/* LEFT COLUMN (7/12): Specs, Request Details, Execution/Result & Audit Trail */}
                    <div className="min-w-0 space-y-4 lg:col-span-7">
                        {/* Card 1: Spec Strip + Description + Request Attachments */}
                        <section className="overflow-hidden rounded-xl border border-border bg-card shadow-card">
                            <dl className="grid grid-cols-2 border-b border-border bg-surface-raised/60 sm:grid-cols-3">
                                {specItems.map((item, idx) => (
                                    <div
                                        key={item.label}
                                        className={cn(
                                            'border-border/70 px-4 py-3',
                                            idx >= 2 && 'border-t',
                                            idx >= 2 && idx < 3 && 'sm:border-t-0',
                                            idx % 2 === 1 && 'border-l sm:border-l-0',
                                            idx % 3 !== 0 && 'sm:border-l',
                                        )}
                                    >
                                        <dt className="text-[11px] font-medium text-ink-muted">
                                            {item.label}
                                        </dt>
                                        <dd className="mt-0.5 truncate text-xs font-semibold text-ink tabular-nums sm:text-[13px]">
                                            {item.value}
                                        </dd>
                                        {item.sub && (
                                            <dd className="mt-0.5 truncate font-mono text-[10px] text-ink-subtle uppercase">
                                                {item.sub}
                                            </dd>
                                        )}
                                    </div>
                                ))}
                            </dl>

                            <div className="space-y-4 p-4 sm:p-5">
                                <div>
                                    <h2 className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-ink-subtle uppercase">
                                        <FileText
                                            className="size-3.5"
                                            aria-hidden="true"
                                        />
                                        Keterangan
                                    </h2>
                                    <p className="mt-2 text-sm leading-relaxed whitespace-pre-line text-ink">
                                        {workOrder.description}
                                    </p>
                                </div>

                                {workOrder.attachments &&
                                    workOrder.attachments.length > 0 && (
                                        <div className="border-t border-border pt-4">
                                            <h3 className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-ink-subtle uppercase">
                                                <ImageIcon
                                                    className="size-3.5"
                                                    aria-hidden="true"
                                                />
                                                Lampiran Permintaan (
                                                {workOrder.attachments.length})
                                            </h3>
                                            <ul className="mt-2.5 grid grid-cols-2 gap-3 sm:grid-cols-3">
                                                {workOrder.attachments.map(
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
                                    )}
                            </div>
                        </section>

                        {/* Card 2: Consolidated Execution, Assignment, Planning & Result */}
                        {hasExecutionSummary && (
                            <section className="space-y-4 rounded-xl border border-border bg-card p-4 shadow-card sm:p-5">
                                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
                                    <div className="flex items-center gap-2">
                                        <ClipboardCheck
                                            aria-hidden="true"
                                            className="size-4 text-info"
                                        />
                                        <h2 className="text-sm font-semibold text-ink">
                                            Eksekusi, Penugasan &amp; Hasil Kerja
                                        </h2>
                                    </div>
                                    {workOrder.hod_action !== null && (
                                        <span className="inline-flex items-center gap-1 rounded-sm border border-info/25 bg-info-subtle px-2 py-0.5 text-[11px] font-semibold text-info">
                                            {workOrder.hod_action === 'schedule' ? (
                                                <>
                                                    <CalendarRange
                                                        className="size-3"
                                                        aria-hidden="true"
                                                    />
                                                    Dijadwalkan
                                                </>
                                            ) : (
                                                <>
                                                    <Zap
                                                        className="size-3"
                                                        aria-hidden="true"
                                                    />
                                                    Eksekusi Langsung
                                                </>
                                            )}
                                        </span>
                                    )}
                                </div>

                                {/* Meta timestamps & extend info */}
                                {(workOrder.scheduled_date ||
                                    workOrder.assigned_at ||
                                    workOrder.extend_count > 0) && (
                                    <dl className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
                                        {workOrder.scheduled_date && (
                                            <div className="rounded-lg border border-border/70 bg-surface-raised/60 px-3 py-2">
                                                <dt className="text-[11px] text-ink-muted">
                                                    Tanggal Jadwal
                                                </dt>
                                                <dd className="mt-0.5 font-semibold text-ink tabular-nums">
                                                    {formatDate(
                                                        workOrder.scheduled_date,
                                                    )}
                                                </dd>
                                            </div>
                                        )}
                                        {workOrder.assigned_at && (
                                            <div className="rounded-lg border border-border/70 bg-surface-raised/60 px-3 py-2">
                                                <dt className="text-[11px] text-ink-muted">
                                                    Tanggal Penugasan
                                                </dt>
                                                <dd className="mt-0.5 font-semibold text-ink tabular-nums">
                                                    {formatDate(
                                                        workOrder.assigned_at,
                                                    )}
                                                </dd>
                                            </div>
                                        )}
                                        {workOrder.extend_count > 0 && (
                                            <div className="rounded-lg border border-border/70 bg-surface-raised/60 px-3 py-2">
                                                <dt className="text-[11px] text-ink-muted">
                                                    Extend Deadline
                                                </dt>
                                                <dd className="mt-0.5 font-semibold text-ink">
                                                    {workOrder.extend_count}×
                                                    {workOrder.extend_reason
                                                        ? ` — ${workOrder.extend_reason}`
                                                        : ''}
                                                </dd>
                                            </div>
                                        )}
                                    </dl>
                                )}

                                {/* Assignees with EmployeeAvatar */}
                                {assignees.length > 0 && (
                                    <div>
                                        <p className="text-[11px] font-semibold tracking-wider text-ink-subtle uppercase">
                                            Tim Pelaksana ({assignees.length})
                                        </p>
                                        <div className="mt-2 flex flex-wrap gap-2">
                                            {assignees.map((assignee) => (
                                                <div
                                                    key={assignee.id}
                                                    className="inline-flex items-center gap-2 rounded-full border border-border bg-surface-raised py-1 pr-3 pl-1 text-xs font-medium text-ink"
                                                >
                                                    <EmployeeAvatar
                                                        src={assignee.photo_url}
                                                        name={
                                                            assignee.nama_employee
                                                        }
                                                        size="size-6"
                                                        textClass="text-[10px]"
                                                    />
                                                    <span>
                                                        {assignee.nama_employee}
                                                    </span>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                {/* HOD & Assignment notes */}
                                {(workOrder.hod_notes ||
                                    workOrder.assignment_notes) && (
                                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                        {workOrder.hod_notes && (
                                            <div className="rounded-lg border border-border/80 bg-surface-raised/50 p-3 text-xs">
                                                <p className="font-semibold text-ink-muted">
                                                    Catatan HOD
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
                                                    {workOrder.assignment_notes}
                                                </p>
                                            </div>
                                        )}
                                    </div>
                                )}

                                {/* Read-only Planning summary */}
                                {props.planning && (
                                    <div className="rounded-lg border border-border/80 bg-surface-raised/40 p-3.5 text-xs">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <span className="font-semibold text-ink">
                                                Rincian Jadwal Terencana
                                            </span>
                                            {props.planning.pending && (
                                                <span className="rounded-sm bg-warning-subtle px-2 py-0.5 text-[11px] font-semibold text-warning-ink">
                                                    Menunggu Persetujuan Extend Jadwal
                                                </span>
                                            )}
                                        </div>
                                        <dl className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
                                            <div>
                                                <dt className="text-[11px] text-ink-muted">
                                                    Tanggal
                                                </dt>
                                                <dd className="font-medium text-ink tabular-nums">
                                                    {props.planning.tgl_jadwal
                                                        ? formatDate(
                                                              props.planning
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
                                                    {props.planning.jam_mulai &&
                                                    props.planning.jam_selesai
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
                                                    {props.planning.budget !== null
                                                        ? formatCurrency(
                                                              props.planning
                                                                  .budget,
                                                          )
                                                        : '—'}
                                                </dd>
                                            </div>
                                        </dl>
                                    </div>
                                )}

                                {/* Execution Results */}
                                {(workOrder.result_notes !== null ||
                                    (workOrder.result_attachments?.length ?? 0) >
                                        0) && (
                                    <div className="border-t border-border pt-4">
                                        <h3 className="text-[11px] font-semibold tracking-wider text-ink-subtle uppercase">
                                            Hasil Pekerjaan
                                        </h3>
                                        {workOrder.result_notes !== null && (
                                            <p className="mt-2 text-sm leading-relaxed whitespace-pre-line text-ink">
                                                {workOrder.result_notes}
                                            </p>
                                        )}
                                        {(workOrder.result_attachments?.length ??
                                            0) > 0 && (
                                            <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
                                                {workOrder.result_attachments?.map(
                                                    (path, index) => {
                                                        const imgUrl =
                                                            showAttachment.url({
                                                                tenant,
                                                                workOrder:
                                                                    workOrder.id,
                                                                index,
                                                                type: 'result',
                                                            });
                                                        const alt = `Foto hasil ${index + 1} ${workOrder.nomor_wo}`;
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
                                                                    className="group block w-full cursor-pointer overflow-hidden rounded-lg border border-border bg-surface-raised focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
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
                                        )}
                                    </div>
                                )}
                            </section>
                        )}

                        {/* Card 2B: Arsip Penyelesaian & Analitik Post-Mortem (FR-3.1–3.3) */}
                        {props.work_data !== null && (
                            <PostMortemCard
                                workOrderId={workOrder.id}
                                workData={props.work_data}
                                canFinalize={props.can_finalize_post_mortem}
                                tenant={tenant}
                            />
                        )}

                        {/* Card 3: Compact Activity Audit Trail */}
                        <section className="rounded-xl border border-border bg-card p-4 shadow-card sm:p-5">
                            <div className="flex items-center justify-between gap-2 border-b border-border pb-3">
                                <div className="flex items-center gap-2">
                                    <History
                                        aria-hidden="true"
                                        className="size-4 text-ink-muted"
                                    />
                                    <h2 className="text-sm font-semibold text-ink">
                                        Riwayat Aktivitas
                                    </h2>
                                    <span className="rounded-full bg-surface-sunken px-2 py-0.5 font-mono text-[11px] font-medium text-ink-muted tabular-nums">
                                        {events.length || 1}
                                    </span>
                                </div>

                                {events.length > 5 && (
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        className="h-7 px-2 text-xs text-ink-muted"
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

                            <ol className="relative mt-4 ml-1.5 space-y-3.5 border-l border-border pl-4">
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
                                                {workOrder.requester?.name ??
                                                    'Sistem'}
                                            </p>
                                        </div>
                                        <time className="text-[11px] whitespace-nowrap text-ink-subtle tabular-nums">
                                            {formatDateTime(workOrder.created_at)}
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
                                                        ] ?? event.action}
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
                                                        {typeof event.meta
                                                            ?.notes ===
                                                            'string' && (
                                                            <>
                                                                {' — '}
                                                                {
                                                                    event.meta
                                                                        .notes as string
                                                                }
                                                            </>
                                                        )}
                                                        {typeof event.meta
                                                            ?.reason ===
                                                            'string' && (
                                                            <>
                                                                {' — '}
                                                                {
                                                                    event.meta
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
                        </section>
                    </div>

                    {/* RIGHT STICKY RAIL (5/12): Role-based Action Panels & SLA Control */}
                    <aside className="min-w-0 space-y-4 lg:sticky lg:top-6 lg:col-span-5">
                        {props.is_assignee && (
                            <MyAssignmentPanel
                                workOrderId={workOrder.id}
                                myTimeLog={props.my_time_log}
                                canAccept={props.can_accept_time}
                                canStart={props.can_start_time}
                                canPause={props.can_pause_time}
                                canResume={props.can_resume_time}
                                deadlineDate={workOrder.deadline_date}
                            />
                        )}

                        {canSubmit && submittable && (
                            <SubmitPanel workOrderId={workOrder.id} />
                        )}

                        {props.can_decide_request && (
                            <RequestApprovalPanel
                                workOrderId={workOrder.id}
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
                            <UnifiedTargetPanel
                                workOrder={workOrder}
                                employees={employees}
                                isAccident={isAccident}
                                canAssign={canAssign}
                                canReview={canReview}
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

                        {canRequestExtend && (
                            <ExtendRequestPanel workOrderId={workOrder.id} />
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
                            <StatusFallbackCard
                                workOrder={workOrder}
                                assignees={assignees}
                            />
                        )}

                        {hasSecondaryAction && (
                            <div className="space-y-3 rounded-xl border border-border bg-card p-4 shadow-card">
                                <p className="text-[11px] font-semibold tracking-wider text-ink-subtle uppercase">
                                    Tindakan Lainnya
                                </p>
                                {props.can_cancel_duplicate && (
                                    <CancelDuplicatePanel
                                        workOrderId={workOrder.id}
                                        duplicateCandidates={
                                            props.duplicate_candidates
                                        }
                                    />
                                )}
                                {props.can_cancel_request && (
                                    <CancelRequestPanel workOrder={workOrder} />
                                )}
                            </div>
                        )}
                    </aside>
                </div>
            </div>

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
 * A4: Panel Terpadu Penerima Unit Tujuan (Admin / Atasan / HOD) —
 * Tab 1 (default): Terima & langsung delegasikan ke 1+ staf pelaksana dalam
 * 1 langkah (atau revisi delegasi saat assigned).
 * Tab 2: Jadwalkan terlebih dahulu (WorkPlanning, dinonaktifkan untuk Urgent Kecelakaan).
 */
function UnifiedTargetPanel({
    workOrder,
    employees,
    isAccident,
    canAssign,
    canReview,
}: {
    workOrder: PageProps['workOrder'];
    employees: EmployeeOption[];
    isAccident: boolean;
    canAssign: boolean;
    canReview: boolean;
}) {
    const tenant = useRequiredTenant('work-orders.show');
    const isRevision = workOrder.status === 'assigned';
    const isWaitingHod = workOrder.status === 'waiting_hod';
    const canScheduleOption =
        canReview &&
        !isAccident &&
        (workOrder.status === 'waiting_hod' ||
            workOrder.status === 'hod_approved' ||
            workOrder.status === 'scheduled');

    const [activeTab, setActiveTab] = useState<'assign' | 'schedule'>(
        canAssign ? 'assign' : 'schedule',
    );
    const [searchQuery, setSearchQuery] = useState('');

    const assignForm = useForm<{
        employees: string[];
        assignment_notes: string;
        hod_notes: string;
    }>({
        employees: isRevision ? (workOrder.assigned_employees ?? []) : [],
        assignment_notes: workOrder.assignment_notes ?? '',
        hod_notes: workOrder.hod_notes ?? '',
    });

    const scheduleForm = useForm<{
        action: 'execute_immediately' | 'schedule';
        scheduled_date: string;
        hod_notes: string;
    }>({
        action: !isAccident && !canAssign ? 'schedule' : 'schedule',
        scheduled_date: workOrder.scheduled_date ?? '',
        hod_notes: workOrder.hod_notes ?? '',
    });

    const filteredEmployees = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        if (!q) return employees;
        return employees.filter(
            (e) =>
                e.nama_employee.toLowerCase().includes(q) ||
                (e.nik_employee ?? '').toLowerCase().includes(q) ||
                (e.division_name ?? '').toLowerCase().includes(q),
        );
    }, [employees, searchQuery]);

    const toggleEmployee = (id: string, checked: boolean): void => {
        const next = checked
            ? Array.from(new Set([...assignForm.data.employees, id]))
            : assignForm.data.employees.filter((existing) => existing !== id);

        assignForm.setData('employees', next);
    };

    const panelTitle = isRevision
        ? 'Revisi Delegasi Pelaksana'
        : isWaitingHod
          ? 'Terima & Delegasikan WO'
          : 'Delegasikan Pelaksana';

    return (
        <section className="space-y-3.5 rounded-xl border border-border bg-card p-4 shadow-card sm:p-5">
            <div className="flex items-start justify-between gap-2 border-b border-border pb-3">
                <div className="flex items-center gap-2">
                    <UserCheck
                        aria-hidden="true"
                        className="size-4 shrink-0 text-brand"
                    />
                    <div>
                        <h2 className="text-sm font-semibold text-ink">
                            {panelTitle}
                        </h2>
                        <p className="text-[11px] text-ink-muted">
                            {isRevision
                                ? 'Ubah daftar pelaksana tanpa mengubah tenggat SLA.'
                                : isWaitingHod
                                  ? 'Terima dan pilih 1+ staf pelaksana, atau jadwalkan.'
                                  : 'Pilih minimal 1 staf pelaksana cabang tujuan.'}
                        </p>
                    </div>
                </div>
                {activeTab === 'assign' && canAssign && (
                    <span className="shrink-0 rounded-full bg-brand-soft px-2 py-0.5 font-mono text-[11px] font-semibold text-brand tabular-nums">
                        {assignForm.data.employees.length} dipilih
                    </span>
                )}
            </div>

            {canAssign && canScheduleOption && (
                <div
                    role="tablist"
                    aria-label="Mode Penerimaan Work Order"
                    className="grid grid-cols-2 gap-1 rounded-lg border border-border bg-surface-raised p-1"
                >
                    <button
                        type="button"
                        role="tab"
                        aria-selected={activeTab === 'assign'}
                        onClick={() => setActiveTab('assign')}
                        className={cn(
                            'inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors',
                            activeTab === 'assign'
                                ? 'bg-card font-semibold text-ink shadow-2xs'
                                : 'text-ink-muted hover:text-ink',
                        )}
                    >
                        <UserCheck className="size-3.5" aria-hidden="true" />
                        Terima &amp; Delegasikan
                    </button>
                    <button
                        type="button"
                        role="tab"
                        aria-selected={activeTab === 'schedule'}
                        onClick={() => setActiveTab('schedule')}
                        className={cn(
                            'inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors',
                            activeTab === 'schedule'
                                ? 'bg-card font-semibold text-ink shadow-2xs'
                                : 'text-ink-muted hover:text-ink',
                        )}
                    >
                        <Calendar className="size-3.5" aria-hidden="true" />
                        Jadwalkan
                    </button>
                </div>
            )}

            {isAccident && isWaitingHod && (
                <p className="rounded-md border border-danger/25 bg-danger-subtle/75 px-2.5 py-1.5 text-[11px] text-danger">
                    Urgent · Kecelakaan wajib dieksekusi langsung — penjadwalan
                    dinonaktifkan.
                </p>
            )}

            {activeTab === 'assign' && canAssign && (
                <form
                    className="space-y-3.5"
                    onSubmit={(event) => {
                        event.preventDefault();
                        assignForm.post(
                            acceptAssign({ tenant, workOrder: workOrder.id })
                                .url,
                            {
                                preserveScroll: true,
                                onSuccess: () => {
                                    if (!isRevision) {
                                        assignForm.reset(
                                            'assignment_notes',
                                            'hod_notes',
                                        );
                                    }
                                },
                            },
                        );
                    }}
                >
                    {workOrder.personnel_count !== null &&
                        workOrder.personnel_count !== undefined && (
                            <div className="flex items-center gap-2 rounded-lg border border-info/25 bg-info-subtle/60 px-3 py-2 text-[11px] text-info">
                                <Users
                                    className="size-3.5 shrink-0"
                                    aria-hidden="true"
                                />
                                <span>
                                    Pemohon menyarankan kebutuhan{' '}
                                    <strong>
                                        {workOrder.personnel_count} personel
                                    </strong>{' '}
                                    (opsional — penerima bebas menyesuaikan).
                                </span>
                            </div>
                        )}

                    <div className="space-y-2">
                        {employees.length > 5 && (
                            <div className="relative">
                                <Search
                                    className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-ink-subtle"
                                    aria-hidden="true"
                                />
                                <Input
                                    type="search"
                                    placeholder="Cari nama, NIK, atau divisi..."
                                    value={searchQuery}
                                    onChange={(e) =>
                                        setSearchQuery(e.target.value)
                                    }
                                    className="h-8 pl-8 text-xs"
                                />
                            </div>
                        )}

                        <div className="max-h-56 space-y-1 overflow-y-auto rounded-lg border border-border p-1.5">
                            {employees.length === 0 ? (
                                <p className="px-2 py-3 text-center text-xs text-ink-muted">
                                    Belum ada karyawan aktif pada unit tujuan.
                                </p>
                            ) : filteredEmployees.length === 0 ? (
                                <p className="px-2 py-3 text-center text-xs text-ink-muted">
                                    Tidak ada karyawan yang cocok.
                                </p>
                            ) : (
                                filteredEmployees.map((employee) => {
                                    const checked =
                                        assignForm.data.employees.includes(
                                            employee.id,
                                        );
                                    return (
                                        <label
                                            key={employee.id}
                                            htmlFor={`employee-${employee.id}`}
                                            className={cn(
                                                'flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 transition-colors',
                                                checked
                                                    ? 'bg-brand-soft/60'
                                                    : 'hover:bg-surface-raised',
                                            )}
                                        >
                                            <Checkbox
                                                id={`employee-${employee.id}`}
                                                checked={checked}
                                                onCheckedChange={(value) =>
                                                    toggleEmployee(
                                                        employee.id,
                                                        value === true,
                                                    )
                                                }
                                            />
                                            <EmployeeAvatar
                                                src={employee.photo_url}
                                                name={employee.nama_employee}
                                                size="size-6"
                                                textClass="text-[10px]"
                                            />
                                            <div className="min-w-0 flex-1">
                                                <div className="flex items-center gap-1.5">
                                                    <span className="truncate text-xs font-medium text-ink">
                                                        {employee.nama_employee}
                                                    </span>
                                                    {employee.in_target_division && (
                                                        <span className="shrink-0 rounded bg-brand-soft px-1 py-0.5 text-[9px] font-semibold text-brand-deep dark:text-brand-strong">
                                                            Divisi Tujuan
                                                        </span>
                                                    )}
                                                </div>
                                                {(employee.division_name ||
                                                    employee.nik_employee) && (
                                                    <span className="block truncate text-[10px] text-ink-subtle">
                                                        {[
                                                            employee.division_name,
                                                            employee.nik_employee,
                                                        ]
                                                            .filter(Boolean)
                                                            .join(' · ')}
                                                    </span>
                                                )}
                                            </div>
                                        </label>
                                    );
                                })
                            )}
                        </div>

                        {assignForm.errors.employees && (
                            <p className="text-xs text-danger">
                                {assignForm.errors.employees}
                            </p>
                        )}
                    </div>

                    <div className="space-y-1.5">
                        <Label htmlFor="assignment_notes" className="text-xs">
                            Catatan Penugasan (opsional)
                        </Label>
                        <Textarea
                            id="assignment_notes"
                            rows={2}
                            placeholder="Instruksi kerja untuk pelaksana..."
                            value={assignForm.data.assignment_notes}
                            onChange={(event) =>
                                assignForm.setData(
                                    'assignment_notes',
                                    event.target.value,
                                )
                            }
                        />
                    </div>

                    {isWaitingHod && (
                        <div className="space-y-1.5">
                            <Label htmlFor="accept_hod_notes" className="text-xs">
                                Catatan Penerima / HOD (opsional)
                            </Label>
                            <Input
                                id="accept_hod_notes"
                                placeholder="Arahan singkat (bila perlu)..."
                                value={assignForm.data.hod_notes}
                                onChange={(event) =>
                                    assignForm.setData(
                                        'hod_notes',
                                        event.target.value,
                                    )
                                }
                            />
                        </div>
                    )}

                    <Button
                        type="submit"
                        className="w-full"
                        disabled={
                            assignForm.processing ||
                            assignForm.data.employees.length === 0
                        }
                    >
                        {assignForm.processing
                            ? 'Memproses…'
                            : isRevision
                              ? 'Simpan Revisi Penugasan'
                              : isWaitingHod
                                ? 'Terima & Delegasikan Staf'
                                : 'Tugaskan Pelaksana'}
                    </Button>
                </form>
            )}

            {activeTab === 'schedule' && canScheduleOption && (
                <form
                    className="space-y-3.5"
                    onSubmit={(event) => {
                        event.preventDefault();
                        scheduleForm.post(
                            review({ tenant, workOrder: workOrder.id }).url,
                            {
                                preserveScroll: true,
                            },
                        );
                    }}
                >
                    <div className="space-y-1.5">
                        <Label htmlFor="scheduled_date" className="text-xs">
                            Tanggal Jadwal Rencana Kerja{' '}
                            <span className="text-danger">*</span>
                        </Label>
                        <DatePicker
                            id="scheduled_date"
                            min={(() => {
                                const d = new Date();
                                const y = d.getFullYear();
                                const m = String(d.getMonth() + 1).padStart(
                                    2,
                                    '0',
                                );
                                const day = String(d.getDate()).padStart(
                                    2,
                                    '0',
                                );
                                return `${y}-${m}-${day}`;
                            })()}
                            value={scheduleForm.data.scheduled_date}
                            onChange={(nextDate) =>
                                scheduleForm.setData('scheduled_date', nextDate)
                            }
                            aria-invalid={Boolean(
                                scheduleForm.errors.scheduled_date,
                            )}
                        />
                        {scheduleForm.errors.scheduled_date && (
                            <p className="text-xs text-danger">
                                {scheduleForm.errors.scheduled_date}
                            </p>
                        )}
                    </div>

                    <div className="space-y-1.5">
                        <Label htmlFor="schedule_hod_notes" className="text-xs">
                            Catatan Penjadwalan (opsional)
                        </Label>
                        <Textarea
                            id="schedule_hod_notes"
                            rows={2}
                            placeholder="Alasan penjadwalan atau koordinasi khusus..."
                            value={scheduleForm.data.hod_notes}
                            onChange={(event) =>
                                scheduleForm.setData(
                                    'hod_notes',
                                    event.target.value,
                                )
                            }
                        />
                    </div>

                    <Button
                        type="submit"
                        className="w-full"
                        disabled={
                            scheduleForm.processing ||
                            !scheduleForm.data.scheduled_date
                        }
                    >
                        {scheduleForm.processing
                            ? 'Menyimpan…'
                            : 'Simpan sebagai Terjadwal'}
                    </Button>
                </form>
            )}
        </section>
    );
}

/**
 * FR-1.7: pelaksana menyerahkan hasil pekerjaan — catatan wajib, foto
 * bukti opsional (maks 3).
 */
function SubmitPanel({ workOrderId }: { workOrderId: string }) {
    const tenant = useRequiredTenant('work-orders.submit');

    const form = useForm<{
        result_notes: string;
        result_attachments: File[];
    }>({
        result_notes: '',
        result_attachments: [],
    });

    return (
        <section className="space-y-3.5 rounded-xl border border-border bg-card p-4 shadow-card sm:p-5">
            <div className="flex items-center gap-2 border-b border-border pb-3">
                <Send aria-hidden="true" className="size-4 text-info" />
                <div>
                    <h2 className="text-sm font-semibold text-ink">
                        Serahkan Hasil Pekerjaan
                    </h2>
                    <p className="text-[11px] text-ink-muted">
                        Catatan wajib; foto bukti maks 3 file (maks 2MB/file).
                    </p>
                </div>
            </div>

            <form
                className="space-y-3.5"
                onSubmit={(event) => {
                    event.preventDefault();
                    form.post(
                        submit({ tenant, workOrder: workOrderId }).url,
                        {
                            forceFormData: true,
                            preserveScroll: true,
                            onSuccess: () => form.reset(),
                        },
                    );
                }}
            >
                <div className="space-y-1.5">
                    <Label htmlFor="result_notes" className="text-xs">
                        Catatan Hasil
                    </Label>
                    <Textarea
                        id="result_notes"
                        rows={3}
                        placeholder="Jelaskan tindakan perbaikan yang sudah dilakukan..."
                        value={form.data.result_notes}
                        onChange={(event) =>
                            form.setData('result_notes', event.target.value)
                        }
                        aria-invalid={Boolean(form.errors.result_notes)}
                    />
                    {form.errors.result_notes && (
                        <p className="text-xs text-danger">
                            {form.errors.result_notes}
                        </p>
                    )}
                </div>

                <div className="space-y-1.5">
                    <Label htmlFor="result_attachments" className="text-xs">
                        Foto Bukti (opsional, maks 3)
                    </Label>
                    <input
                        id="result_attachments"
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        multiple
                        onChange={(event) =>
                            form.setData(
                                'result_attachments',
                                Array.from(event.target.files ?? []),
                            )
                        }
                        className="block w-full text-xs file:mr-3 file:cursor-pointer file:rounded-md file:border file:border-border file:bg-surface-raised file:px-3 file:py-1.5 file:text-xs file:font-medium"
                    />
                    {form.data.result_attachments.length > 0 && (
                        <p className="text-[11px] text-ink-muted">
                            {form.data.result_attachments.length} file dipilih:{' '}
                            {form.data.result_attachments
                                .map((f) => f.name)
                                .join(', ')}
                        </p>
                    )}
                    {form.errors.result_attachments && (
                        <p className="text-xs text-danger">
                            {form.errors.result_attachments}
                        </p>
                    )}
                </div>

                <Button type="submit" className="w-full" disabled={form.processing}>
                    {form.processing ? 'Mengirim…' : 'Serahkan Hasil'}
                </Button>
            </form>
        </section>
    );
}

/**
 * FR-1.8: HOD memverifikasi hasil submit — approve closes the WO,
 * reject sends it back for revision with mandatory notes.
 */
function VerifyPanel({ workOrderId }: { workOrderId: string }) {
    const tenant = useRequiredTenant('work-orders.verify-submit');

    const approveForm = useForm({});
    const rejectForm = useForm<{ revision_notes: string }>({
        revision_notes: '',
    });
    const [approveOpen, setApproveOpen] = React.useState(false);

    return (
        <section className="space-y-3.5 rounded-xl border border-border bg-card p-4 shadow-card sm:p-5">
            <div className="flex items-center gap-2 border-b border-border pb-3">
                <ShieldCheck aria-hidden="true" className="size-4 text-warning" />
                <div>
                    <h2 className="text-sm font-semibold text-ink">
                        Verifikasi Hasil Pekerjaan
                    </h2>
                    <p className="text-[11px] text-ink-muted">
                        Setujui untuk menutup WO atau kembalikan untuk revisi.
                    </p>
                </div>
            </div>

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
            >
                <CircleCheck className="size-4" aria-hidden="true" />
                Setujui &amp; Tutup WO
            </ConfirmDialog>

            <Separator />

            <form
                className="space-y-3"
                onSubmit={(event) => {
                    event.preventDefault();
                    rejectForm.post(
                        reject({ tenant, workOrder: workOrderId }).url,
                        {
                            preserveScroll: true,
                            onSuccess: () => rejectForm.reset(),
                        },
                    );
                }}
            >
                <div className="space-y-1.5">
                    <Label htmlFor="revision_notes" className="text-xs">
                        Catatan Revisi (wajib bila menolak)
                    </Label>
                    <Textarea
                        id="revision_notes"
                        rows={2}
                        placeholder="Jelaskan bagian yang perlu diperbaiki..."
                        value={rejectForm.data.revision_notes}
                        onChange={(event) =>
                            rejectForm.setData(
                                'revision_notes',
                                event.target.value,
                            )
                        }
                        aria-invalid={Boolean(rejectForm.errors.revision_notes)}
                    />
                    {rejectForm.errors.revision_notes && (
                        <p className="text-xs text-danger">
                            {rejectForm.errors.revision_notes}
                        </p>
                    )}
                </div>
                <Button
                    type="submit"
                    variant="outline"
                    className="w-full"
                    disabled={rejectForm.processing}
                >
                    <RotateCcw className="size-3.5" aria-hidden="true" />
                    Tolak &amp; Kembalikan untuk Revisi
                </Button>
            </form>
        </section>
    );
}

/**
 * FR-2.3: pengajuan extend deadline WO telat — maks 3 hari per request,
 * maks 3 approved per WO.
 */
function ExtendRequestPanel({ workOrderId }: { workOrderId: string }) {
    const tenant = useRequiredTenant('work-orders.extend-requests.store');

    const form = useForm<{
        days: number;
        reason: string;
    }>({
        days: 1,
        reason: '',
    });

    return (
        <section className="space-y-3.5 rounded-xl border border-border bg-card p-4 shadow-card sm:p-5">
            <div className="flex items-center gap-2 border-b border-border pb-3">
                <CalendarClock
                    aria-hidden="true"
                    className="size-4 text-warning"
                />
                <div>
                    <h2 className="text-sm font-semibold text-ink">
                        Ajukan Extend Deadline
                    </h2>
                    <p className="text-[11px] text-ink-muted">
                        Maksimal 3 hari per pengajuan (3× per WO).
                    </p>
                </div>
            </div>

            <form
                className="space-y-3.5"
                onSubmit={(event) => {
                    event.preventDefault();
                    form.post(
                        storeExtendRequest({
                            tenant,
                            workOrder: workOrderId,
                        }).url,
                        {
                            preserveScroll: true,
                            onSuccess: () => form.reset(),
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
                        <p className="text-xs text-danger">{form.errors.days}</p>
                    )}
                </fieldset>

                <div className="space-y-1.5">
                    <Label htmlFor="extend_reason" className="text-xs">
                        Alasan (wajib)
                    </Label>
                    <Textarea
                        id="extend_reason"
                        rows={2}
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

                <Button type="submit" className="w-full" disabled={form.processing}>
                    {form.processing ? 'Mengajukan…' : 'Ajukan Extend'}
                </Button>
            </form>
        </section>
    );
}

/**
 * FR-2.3: status pengajuan extend yang masih berjalan.
 */
function ExtendStatusPanel({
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
    const [approveOpen, setApproveOpen] = React.useState(false);

    const stageLabel =
        pendingRequest.status === 'pending_team_leader'
            ? 'Menunggu persetujuan Team Leader'
            : 'Menunggu persetujuan HOD';

    return (
        <section className="space-y-3.5 rounded-xl border border-border bg-card p-4 shadow-card sm:p-5">
            <div className="flex items-center gap-2 border-b border-border pb-3">
                <Hourglass aria-hidden="true" className="size-4 text-warning" />
                <h2 className="text-sm font-semibold text-ink">
                    Pengajuan Extend Deadline
                </h2>
            </div>

            <dl className="divide-y divide-border overflow-hidden rounded-lg border border-border text-xs">
                <div className="flex items-center justify-between gap-3 px-3 py-2">
                    <dt className="text-ink-muted">Status</dt>
                    <dd className="font-semibold text-ink">{stageLabel}</dd>
                </div>
                <div className="flex items-center justify-between gap-3 px-3 py-2">
                    <dt className="text-ink-muted">Diajukan</dt>
                    <dd className="text-right text-ink tabular-nums">
                        {pendingRequest.requester_name ?? '—'} ·{' '}
                        {formatDateTime(pendingRequest.created_at)}
                    </dd>
                </div>
                <div className="flex items-center justify-between gap-3 px-3 py-2">
                    <dt className="text-ink-muted">Tambahan</dt>
                    <dd className="font-semibold text-ink tabular-nums">
                        {pendingRequest.days} hari kerja
                    </dd>
                </div>
                <div className="flex items-start justify-between gap-3 px-3 py-2">
                    <dt className="text-ink-muted">Alasan</dt>
                    <dd className="max-w-[220px] text-right text-ink">
                        {pendingRequest.reason}
                    </dd>
                </div>
            </dl>

            {canDecide && (
                <>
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
                    >
                        Setujui Extend
                    </ConfirmDialog>

                    <Separator />

                    <form
                        className="space-y-2.5"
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
                                    onSuccess: () => rejectForm.reset(),
                                },
                            );
                        }}
                    >
                        <div className="space-y-1.5">
                            <Label
                                htmlFor="extend_reject_reason"
                                className="text-xs"
                            >
                                Alasan Penolakan (wajib)
                            </Label>
                            <Textarea
                                id="extend_reject_reason"
                                rows={2}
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
                        <Button
                            type="submit"
                            variant="outline"
                            className="w-full"
                            disabled={rejectForm.processing}
                        >
                            Tolak Extend
                        </Button>
                    </form>
                </>
            )}
        </section>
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
 * R2/R3: keputusan approver department pengaju.
 */
function RequestApprovalPanel({
    workOrderId,
    duplicateCandidates,
}: {
    workOrderId: string;
    duplicateCandidates: { id: string; nomor_wo: string }[];
}) {
    const tenant = useRequiredTenant('work-orders.request.approve');
    const [rejectOpen, setRejectOpen] = useState(false);
    const rejectForm = useForm<{ reason: string }>({ reason: '' });

    return (
        <section className="space-y-3.5 rounded-xl border border-border bg-card p-4 shadow-card sm:p-5">
            <div className="flex items-center gap-2 border-b border-border pb-3">
                <ShieldCheck aria-hidden="true" className="size-4 text-info" />
                <div>
                    <h2 className="text-sm font-semibold text-ink">
                        Keputusan Departemen Pengaju
                    </h2>
                    <p className="text-[11px] text-ink-muted">
                        Rilis permintaan ini ke departemen tujuan atau tolak.
                    </p>
                </div>
            </div>

            {duplicateCandidates.length > 0 && (
                <p className="flex items-start gap-1.5 rounded-md border border-warning/30 bg-warning/10 px-2.5 py-2 text-xs text-warning-ink">
                    <TriangleAlert
                        aria-hidden="true"
                        className="mt-0.5 size-3.5 shrink-0"
                    />
                    <span>
                        Kemungkinan duplikat:{' '}
                        <span className="font-mono font-semibold">
                            {duplicateCandidates
                                .map((candidate) => candidate.nomor_wo)
                                .join(', ')}
                        </span>{' '}
                        — pastikan sebelum memutuskan.
                    </span>
                </p>
            )}

            <div className="grid grid-cols-2 gap-2">
                <Button
                    onClick={() =>
                        router.post(
                            approveRequestAction({
                                tenant,
                                workOrder: workOrderId,
                            }).url,
                            {},
                            { preserveScroll: true },
                        )
                    }
                >
                    Setujui &amp; Rilis
                </Button>
                <Button
                    variant="destructive"
                    onClick={() => setRejectOpen(true)}
                >
                    Tolak
                </Button>
            </div>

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
                                    workOrder: workOrderId,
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

/**
 * OQ-4b: reviewer department tujuan membatalkan WO sebagai DUPLIKAT.
 */
function CancelDuplicatePanel({
    workOrderId,
    duplicateCandidates,
}: {
    workOrderId: string;
    duplicateCandidates: { id: string; nomor_wo: string }[];
}) {
    const tenant = useRequiredTenant('work-orders.request.cancel');
    const [open, setOpen] = useState(false);
    const form = useForm<{
        duplicate_of: string;
        reason: string;
        is_review_duplicate: boolean;
    }>({
        duplicate_of: '',
        reason: '',
        is_review_duplicate: true,
    });

    return (
        <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
                <p className="text-xs font-medium text-ink">
                    Batalkan sebagai Duplikat
                </p>
                <p className="text-[11px] text-ink-muted">
                    {duplicateCandidates.length > 0
                        ? `Ditemukan ${duplicateCandidates.length} kandidat WO serupa (30 hari terakhir).`
                        : 'Tidak ada kandidat WO serupa dalam 30 hari terakhir.'}
                </p>
            </div>

            <Button
                variant="outline"
                size="sm"
                className="shrink-0"
                disabled={duplicateCandidates.length === 0}
                onClick={() => setOpen(true)}
            >
                <TriangleAlert className="size-3.5" aria-hidden="true" />
                Duplikat
            </Button>

            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Batalkan sebagai duplikat</DialogTitle>
                        <DialogDescription>
                            Pilih Work Order asal yang diduplikasi oleh WO ini.
                        </DialogDescription>
                    </DialogHeader>
                    <form
                        className="space-y-4"
                        onSubmit={(event) => {
                            event.preventDefault();
                            form.post(
                                cancelRequestAction({
                                    tenant,
                                    workOrder: workOrderId,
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
                        <fieldset className="space-y-2">
                            <legend className="text-sm font-medium">
                                WO asal (wajib)
                            </legend>
                            {duplicateCandidates.map((candidate) => (
                                <div
                                    key={candidate.id}
                                    className="flex items-center gap-2"
                                >
                                    <input
                                        type="radio"
                                        id={`duplicate-${candidate.id}`}
                                        name="duplicate_of"
                                        checked={
                                            form.data.duplicate_of ===
                                            candidate.id
                                        }
                                        onChange={() =>
                                            form.setData(
                                                'duplicate_of',
                                                candidate.id,
                                            )
                                        }
                                        className="accent-primary"
                                    />
                                    <Label
                                        htmlFor={`duplicate-${candidate.id}`}
                                        className="font-mono text-sm"
                                    >
                                        {candidate.nomor_wo}
                                    </Label>
                                </div>
                            ))}
                            {form.errors.duplicate_of && (
                                <p className="text-xs text-danger">
                                    {form.errors.duplicate_of}
                                </p>
                            )}
                        </fieldset>

                        <div className="space-y-1.5">
                            <Label htmlFor="duplicate-reason">
                                Alasan (opsional)
                            </Label>
                            <Textarea
                                id="duplicate-reason"
                                rows={2}
                                value={form.data.reason}
                                onChange={(event) =>
                                    form.setData('reason', event.target.value)
                                }
                            />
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
                                disabled={
                                    form.processing ||
                                    form.data.duplicate_of === ''
                                }
                            >
                                Batalkan sebagai Duplikat
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>
        </div>
    );
}

/**
 * R15–R17: panel tugas untuk pelaksana dengan timer live server-computed.
 */
function MyAssignmentPanel({
    workOrderId,
    myTimeLog,
    canAccept,
    canStart,
    canPause,
    canResume,
    deadlineDate,
}: {
    workOrderId: string;
    myTimeLog: PageProps['my_time_log'];
    canAccept: boolean;
    canStart: boolean;
    canPause: boolean;
    canResume: boolean;
    deadlineDate: string | null;
}) {
    const tenant = useRequiredTenant('work-orders.work-time.accept');
    const state = myTimeLog?.state ?? 'not_started';
    const elapsed = myTimeLog?.elapsed_seconds ?? 0;

    const remainingDays =
        deadlineDate === null
            ? null
            : Math.round(
                  (new Date(deadlineDate).getTime() -
                      new Date().setHours(0, 0, 0, 0)) /
                      86_400_000,
              );

    const act = (action: 'accept' | 'start' | 'pause' | 'resume'): void => {
        router.post(
            workTime[action]({ tenant, workOrder: workOrderId }).url,
            {},
            { preserveScroll: true },
        );
    };

    return (
        <section className="space-y-3 rounded-xl border border-blue-200 bg-info-subtle/30 p-4 shadow-card dark:border-blue-500/30 sm:p-5">
            <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                    <UserCheck
                        aria-hidden="true"
                        className="size-4 text-info"
                    />
                    <h2 className="text-sm font-semibold text-ink">
                        Tugasan Saya
                    </h2>
                </div>
                {deadlineDate !== null && remainingDays !== null && (
                    <span
                        className={cn(
                            'text-xs font-semibold tabular-nums',
                            remainingDays < 0
                                ? 'text-danger'
                                : remainingDays <= 1
                                  ? 'text-warning-ink'
                                  : 'text-ink-muted',
                        )}
                    >
                        {remainingDays < 0
                            ? `Lewat ${Math.abs(remainingDays)} hari`
                            : remainingDays === 0
                              ? 'Deadline hari ini'
                              : `Sisa ${remainingDays} hari`}
                    </span>
                )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
                <LiveTimer elapsedSeconds={elapsed} state={state} />
            </div>

            {state === 'not_started' && (
                <p className="text-xs text-ink-muted">
                    Terima penugasan lalu mulai bekerja agar durasi tercatat
                    otomatis.
                </p>
            )}
            {state === 'paused' && (
                <p className="text-xs text-ink-muted">
                    Timer sedang dijeda. Lanjutkan saat siap bekerja kembali.
                </p>
            )}
            {state === 'finished' && (
                <p className="text-xs text-ink-muted">
                    Timer selesai — hasil telah diserahkan untuk verifikasi.
                </p>
            )}

            <div className="flex flex-wrap gap-2">
                {canAccept && (
                    <Button className="flex-1" onClick={() => act('accept')}>
                        Terima Penugasan
                    </Button>
                )}
                {canStart && (
                    <Button className="flex-1" onClick={() => act('start')}>
                        Mulai Bekerja
                    </Button>
                )}
                {canPause && (
                    <Button
                        variant="outline"
                        className="flex-1 bg-card"
                        onClick={() => act('pause')}
                    >
                        Jeda
                    </Button>
                )}
                {canResume && (
                    <Button className="flex-1" onClick={() => act('resume')}>
                        Lanjutkan
                    </Button>
                )}
            </div>

            <p className="text-[11px] text-ink-muted">
                Menyerahkan hasil pekerjaan otomatis mengakhiri timer kerja.
            </p>
        </section>
    );
}
