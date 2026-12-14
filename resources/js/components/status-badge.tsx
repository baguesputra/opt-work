import { cn } from '@/lib/utils';
import {
    Ban,
    CalendarClock,
    CircleCheck,
    CircleDashed,
    CircleX,
    ClipboardCheck,
    Eye,
    GitMerge,
    Hammer,
    Hourglass,
    Inbox,
    PauseCircle,
    RotateCcw,
    ShieldAlert,
    TimerOff,
    UserCheck,
    type LucideIcon,
} from 'lucide-react';

/**
 * Work Order status vocabulary (DESIGN_BRIEF §7 StatusBadge).
 * P1 rule: status is always icon + text + color — color never alone.
 */
export type WoStatus =
    | 'draft'
    | 'pending_dept_approval'
    | 'rejected_by_dept'
    | 'waiting_hod'
    | 'hod_approved'
    | 'scheduled'
    | 'assigned'
    | 'in_progress'
    | 'on_hold'
    | 'pending_verify'
    | 'revision'
    | 'closed'
    | 'merged'
    | 'cancelled'
    | 'overdue'
    | 'escalated';

const statusSpec: Record<
    WoStatus,
    { label: string; icon: LucideIcon; className: string }
> = {
    draft: {
        label: 'Draf',
        icon: CircleDashed,
        className: 'bg-surface-raised text-ink-muted border-border',
    },
    pending_dept_approval: {
        label: 'Menunggu Persetujuan Atasan',
        icon: Hourglass,
        className: 'bg-warning-subtle text-warning border-warning/25',
    },
    rejected_by_dept: {
        label: 'Ditolak Atasan',
        icon: CircleX,
        className: 'bg-danger-subtle text-danger border-danger/25',
    },
    waiting_hod: {
        label: 'Menunggu Penerimaan Unit',
        icon: Inbox,
        className: 'bg-warning-subtle text-warning border-warning/25',
    },
    hod_approved: {
        label: 'Diterima Unit Tujuan',
        icon: ClipboardCheck,
        className: 'bg-info-subtle text-info border-info/25',
    },
    scheduled: {
        label: 'Terjadwal',
        icon: CalendarClock,
        className: 'bg-info-subtle text-info border-info/25',
    },
    assigned: {
        label: 'Ditugaskan',
        icon: UserCheck,
        className: 'bg-info-subtle text-info border-info/25',
    },
    in_progress: {
        label: 'Dalam Pengerjaan',
        icon: Hammer,
        className: 'bg-warning-subtle text-warning border-warning/25',
    },
    on_hold: {
        label: 'Tertunda (Kendala)',
        icon: PauseCircle,
        className: 'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-500/40',
    },
    pending_verify: {
        label: 'Menunggu Verifikasi Hasil',
        icon: Eye,
        className: 'bg-warning-subtle text-warning border-warning/25',
    },
    revision: {
        label: 'Revisi',
        icon: RotateCcw,
        className: 'bg-danger-subtle text-danger border-danger/25',
    },
    closed: {
        label: 'Selesai',
        icon: CircleCheck,
        className: 'bg-success-subtle text-success border-success/25',
    },
    merged: {
        label: 'Digabung ke WO Induk',
        icon: GitMerge,
        className: 'bg-info-subtle text-info border-info/25',
    },
    cancelled: {
        label: 'Dibatalkan',
        icon: Ban,
        className: 'bg-surface-sunken text-ink-muted border-border',
    },
    overdue: {
        label: 'Telat',
        icon: TimerOff,
        className: 'bg-danger-subtle text-danger border-danger/25',
    },
    escalated: {
        label: 'Eskalasi',
        icon: ShieldAlert,
        className: 'bg-danger-subtle text-danger border-danger/40',
    },
};

/** Shorter labels for dense contexts (tables); meaning is preserved. */
const compactLabel: Partial<Record<WoStatus, string>> = {
    pending_dept_approval: 'Persetujuan Atasan',
    rejected_by_dept: 'Ditolak Atasan',
    waiting_hod: 'Penerimaan Unit',
    hod_approved: 'Diterima',
    pending_verify: 'Verifikasi',
    in_progress: 'Dikerjakan',
    on_hold: 'Tertunda',
    merged: 'Digabung',
};

/** Full label for a status — for text contexts without the badge (timelines). */
export function statusLabel(status: WoStatus): string {
    return statusSpec[status].label;
}

export function StatusBadge({
    status,
    compact = false,
    className,
}: {
    status: WoStatus;
    compact?: boolean;
    className?: string;
}) {
    const { label, icon: Icon, className: tone } = statusSpec[status];
    const display = (compact && compactLabel[status]) || label;

    return (
        <span
            className={cn(
                'inline-flex items-center gap-1.5 rounded-sm border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap',
                tone,
                className,
            )}
        >
            <Icon aria-hidden="true" className="size-3" />
            {display}
        </span>
    );
}
