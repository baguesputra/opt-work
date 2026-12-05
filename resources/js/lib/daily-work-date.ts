import {
    AlertTriangle,
    CalendarOff,
    CheckCircle2,
    Circle,
    CircleDot,
    Clock,
    type LucideIcon,
} from 'lucide-react';

export type DailyWorkStatus =
    | 'pending'
    | 'in_progress'
    | 'submitted'
    | 'verified'
    | 'done'
    | 'rejected'
    | 'excused';

export type DailyWorkStatusMeta = {
    label: string;
    shortLabel: string;
    icon: LucideIcon;
    badge: string;
};

export const DAILY_WORK_STATUS_META: Record<DailyWorkStatus, DailyWorkStatusMeta> = {
    pending: {
        label: 'Belum Dikerjakan',
        shortLabel: 'Belum',
        icon: Circle,
        badge: 'border-border bg-surface-raised text-ink-muted',
    },
    in_progress: {
        label: 'Sedang Dikerjakan',
        shortLabel: 'Proses',
        icon: CircleDot,
        badge: 'border-blue-500/25 bg-blue-500/10 text-blue-700 dark:text-blue-300',
    },
    submitted: {
        label: 'Menunggu Verifikasi',
        shortLabel: 'Menunggu',
        icon: Clock,
        badge: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300',
    },
    verified: {
        label: 'Terverifikasi',
        shortLabel: 'Selesai',
        icon: CheckCircle2,
        badge: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
    },
    done: {
        label: 'Selesai',
        shortLabel: 'Selesai',
        icon: CheckCircle2,
        badge: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
    },
    rejected: {
        label: 'Perlu Revisi',
        shortLabel: 'Revisi',
        icon: AlertTriangle,
        badge: 'border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300',
    },
    excused: {
        label: 'Dikecualikan (Cuti/Libur)',
        shortLabel: 'Dikecualikan',
        icon: CalendarOff,
        badge: 'border-slate-400/30 bg-slate-500/10 text-slate-600 dark:text-slate-300',
    },
};

export const EXCUSE_PRESETS = ['Cuti', 'Libur Shift', 'Sakit', 'Dinas Luar'] as const;

export function todayLocal(): string {
    return new Date().toLocaleDateString('sv-SE');
}

/**
 * Geser tanggal 'YYYY-MM-DD' menggunakan komponen kalender lokal murni —
 * menghindari .toISOString() yang menggeser mundur 1 hari di zona WITA (UTC+8).
 */
export function shiftDateLocal(ymd: string, days: number): string {
    const [year, month, day] = ymd.split('-').map(Number);
    const next = new Date(year, (month || 1) - 1, (day || 1) + days);
    const yyyy = next.getFullYear();
    const mm = String(next.getMonth() + 1).padStart(2, '0');
    const dd = String(next.getDate()).padStart(2, '0');

    return `${yyyy}-${mm}-${dd}`;
}

export function formatDateId(ymd: string): string {
    const [year, month, day] = ymd.split('-').map(Number);
    const date = new Date(year, (month || 1) - 1, day || 1);

    return date.toLocaleDateString('id-ID', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
    });
}

export function formatTimeShort(isoOrHm: string | null | undefined): string {
    if (!isoOrHm) {
        return '';
    }

    if (/^\d{2}:\d{2}/.test(isoOrHm)) {
        return isoOrHm.slice(0, 5);
    }

    const parsed = new Date(isoOrHm);
    if (Number.isNaN(parsed.getTime())) {
        return '';
    }

    return parsed.toLocaleTimeString('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
    });
}
