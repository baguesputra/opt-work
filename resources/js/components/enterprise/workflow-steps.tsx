import { Ban, Check, CircleAlert, RotateCcw } from 'lucide-react';
import type { WoStatus } from '@/components/status-badge';
import { cn } from '@/lib/utils';

const STAGES = [
    'Pengajuan',
    'Approval',
    'Penugasan',
    'Pengerjaan',
    'Verifikasi',
    'Selesai',
] as const;

type StageState = 'done' | 'active' | 'warning' | 'error' | 'upcoming';

function resolveProgress(status: WoStatus): {
    currentIndex: number;
    overrideTone?: 'warning' | 'error';
    overrideLabel?: string;
} {
    switch (status) {
        case 'draft':
            return { currentIndex: 0 };
        case 'pending_dept_approval':
        case 'waiting_hod':
            return { currentIndex: 1 };
        case 'rejected_by_dept':
            return {
                currentIndex: 1,
                overrideTone: 'error',
                overrideLabel: 'Ditolak Dept',
            };
        case 'hod_approved':
        case 'scheduled':
        case 'assigned':
            return { currentIndex: 2 };
        case 'in_progress':
            return { currentIndex: 3 };
        case 'on_hold':
            return {
                currentIndex: 3,
                overrideTone: 'warning',
                overrideLabel: 'Tertunda',
            };
        case 'revision':
            return {
                currentIndex: 3,
                overrideTone: 'warning',
                overrideLabel: 'Revisi',
            };
        case 'overdue':
            return {
                currentIndex: 3,
                overrideTone: 'error',
                overrideLabel: 'Telat SLA',
            };
        case 'escalated':
            return {
                currentIndex: 3,
                overrideTone: 'error',
                overrideLabel: 'Eskalasi',
            };
        case 'pending_verify':
            return { currentIndex: 4 };
        case 'closed':
            return { currentIndex: 6 };
        case 'cancelled':
        case 'merged':
            return { currentIndex: -1 };
    }
}

export function WorkflowSteps({
    status,
    className,
}: {
    status: WoStatus;
    className?: string;
}) {
    if (status === 'cancelled' || status === 'merged') {
        return (
            <div
                aria-label="Tahapan siklus Work Order"
                className={cn(
                    'flex items-center justify-between gap-3 rounded-lg border border-border bg-surface-raised px-4 py-2.5 text-xs text-ink-muted',
                    className,
                )}
            >
                <span className="inline-flex items-center gap-2 font-medium text-ink">
                    <Ban className="size-3.5 text-ink-subtle" aria-hidden="true" />
                    {status === 'merged'
                        ? 'Work Order Digabung ke WO Utama'
                        : 'Work Order Dibatalkan'}
                </span>
                <span className="text-[11px] text-ink-subtle">
                    {status === 'merged'
                        ? 'Penanganan berjalan di WO induk'
                        : 'Alur pengerjaan dihentikan'}
                </span>
            </div>
        );
    }

    const { currentIndex, overrideTone, overrideLabel } = resolveProgress(status);

    return (
        <nav
            aria-label="Tahapan siklus Work Order"
            className={cn(
                'overflow-x-auto rounded-lg border border-border bg-card px-4 py-3 shadow-card',
                className,
            )}
        >
            <ol className="flex min-w-[620px] items-center justify-between gap-2">
                {STAGES.map((stage, index) => {
                    let state: StageState = 'upcoming';
                    if (index < currentIndex) {
                        state = 'done';
                    } else if (index === currentIndex) {
                        state = overrideTone ?? 'active';
                    }

                    const label =
                        index === currentIndex && overrideLabel
                            ? overrideLabel
                            : stage;
                    const isLast = index === STAGES.length - 1;

                    return (
                        <li
                            key={stage}
                            className={cn(
                                'flex items-center gap-2',
                                !isLast && 'flex-1',
                            )}
                        >
                            <div className="flex shrink-0 items-center gap-2">
                                <span
                                    aria-hidden="true"
                                    className={cn(
                                        'flex size-6 items-center justify-center rounded-full font-mono text-[11px] font-semibold tabular-nums transition-colors',
                                        state === 'done' &&
                                            'bg-success-subtle text-success ring-1 ring-success/30',
                                        state === 'active' &&
                                            'bg-primary text-primary-foreground ring-2 ring-primary/20',
                                        state === 'warning' &&
                                            'bg-warning-subtle text-warning ring-1 ring-warning/40',
                                        state === 'error' &&
                                            'bg-danger-subtle text-danger ring-1 ring-danger/40',
                                        state === 'upcoming' &&
                                            'bg-surface-sunken text-ink-subtle ring-1 ring-border',
                                    )}
                                >
                                    {state === 'done' ? (
                                        <Check className="size-3.5" strokeWidth={2.25} />
                                    ) : state === 'error' ? (
                                        <CircleAlert className="size-3.5" />
                                    ) : state === 'warning' ? (
                                        <RotateCcw className="size-3" />
                                    ) : (
                                        index + 1
                                    )}
                                </span>
                                <span
                                    className={cn(
                                        'text-xs whitespace-nowrap',
                                        state === 'done' && 'font-medium text-ink',
                                        state === 'active' && 'font-semibold text-ink',
                                        state === 'warning' && 'font-semibold text-warning',
                                        state === 'error' && 'font-semibold text-danger',
                                        state === 'upcoming' && 'text-ink-subtle',
                                    )}
                                >
                                    {label}
                                </span>
                            </div>

                            {!isLast && (
                                <span
                                    aria-hidden="true"
                                    className={cn(
                                        'h-px min-w-4 flex-1',
                                        index < currentIndex
                                            ? 'bg-success/45'
                                            : 'bg-border',
                                    )}
                                />
                            )}
                        </li>
                    );
                })}
            </ol>
        </nav>
    );
}
