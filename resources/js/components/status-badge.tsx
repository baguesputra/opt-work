import { cn } from '@/lib/utils';
import {
    Ban,
    CalendarClock,
    CircleCheck,
    CircleDashed,
    CircleX,
    ClipboardCheck,
    Eye,
    Hammer,
    Hourglass,
    Inbox,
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
    | 'pending_verify'
    | 'revision'
    | 'closed'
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
        label: 'Menunggu Persetujuan Dept Pengaju',
        icon: Hourglass,
        className: 'bg-warning-subtle text-warning border-amber-200 dark:border-amber-500/30',
    },
    rejected_by_dept: {
        label: 'Ditolak Dept Pengaju',
        icon: CircleX,
        className: 'bg-danger-subtle text-danger border-red-200 dark:border-red-500/30',
    },
    waiting_hod: {
        label: 'Menunggu Keputusan HOD',
        icon: Inbox,
        className: 'bg-warning-subtle text-warning border-amber-200 dark:border-amber-500/30',
    },
    hod_approved: {
        label: 'Disetujui HOD',
        icon: ClipboardCheck,
        className: 'bg-info-subtle text-info border-blue-200 dark:border-blue-500/30',
    },
    scheduled: {
        label: 'Terjadwal',
        icon: CalendarClock,
        className: 'bg-info-subtle text-info border-blue-200 dark:border-blue-500/30',
    },
    assigned: {
        label: 'Ditugaskan',
        icon: UserCheck,
        className: 'bg-info-subtle text-info border-blue-200 dark:border-blue-500/30',
    },
    in_progress: {
        label: 'Dikerjakan',
        icon: Hammer,
        className: 'bg-warning-subtle text-warning border-amber-200 dark:border-amber-500/30',
    },
    pending_verify: {
        label: 'Menunggu Verifikasi',
        icon: Eye,
        className: 'bg-warning-subtle text-warning border-amber-200 dark:border-amber-500/30',
    },
    revision: {
        label: 'Revisi',
        icon: RotateCcw,
        className: 'bg-danger-subtle text-danger border-red-200 dark:border-red-500/30',
    },
    closed: {
        label: 'Selesai',
        icon: CircleCheck,
        className: 'bg-success-subtle text-success border-emerald-200 dark:border-emerald-500/30',
    },
    cancelled: {
        label: 'Dibatalkan',
        icon: Ban,
        className: 'bg-surface-sunken text-ink-muted border-border',
    },
    overdue: {
        label: 'Telat',
        icon: TimerOff,
        className: 'bg-danger-subtle text-danger border-red-200 dark:border-red-500/30',
    },
    escalated: {
        label: 'Eskalasi',
        icon: ShieldAlert,
        className: 'bg-danger-subtle text-danger border-red-300 dark:border-red-500/40',
    },
};

/** Shorter labels for dense contexts (tables); meaning is preserved. */
const compactLabel: Partial<Record<WoStatus, string>> = {
    pending_dept_approval: 'Menunggu Dept',
    rejected_by_dept: 'Ditolak Dept',
    waiting_hod: 'Menunggu HOD',
    pending_verify: 'Verifikasi',
    in_progress: 'Dikerjakan',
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
                'inline-flex items-center gap-1.5 rounded-sm border px-2 py-0.5 text-xs font-semibold whitespace-nowrap',
                tone,
                className,
            )}
        >
            <Icon aria-hidden="true" className="size-3.5" />
            {display}
        </span>
    );
}
