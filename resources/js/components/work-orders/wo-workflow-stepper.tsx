import type { WoStatus } from '@/components/status-badge';
import type { WoEvent } from '@/components/work-orders/wo-types';
import { cn } from '@/lib/utils';

export function WoWorkflowStepper({
    status,
    events,
    variant = 'card',
    progressPercent = null,
}: {
    status: WoStatus;
    events: WoEvent[];
    variant?: 'card' | 'inline';
    progressPercent?: number | null;
}) {
    const hadApproval = events.some((e) =>
        ['request_approved', 'request_rejected', 'resubmitted'].includes(e.action),
    );
    const showOriginStep =
        hadApproval ||
        status === 'pending_dept_approval' ||
        status === 'rejected_by_dept';

    const isCancelled = status === 'cancelled';
    const isMerged = status === 'merged';
    const isClosed = status === 'closed';
    const isOnHold = status === 'on_hold';

    const steps = [
        { key: 'created', label: 'Dibuat', state: 'done' as const },
        ...(showOriginStep
            ? [
                  {
                      key: 'origin',
                      label:
                          status === 'rejected_by_dept'
                              ? 'Ditolak Atasan'
                              : 'Persetujuan Atasan',
                      state:
                          status === 'pending_dept_approval'
                              ? ('current' as const)
                              : status === 'rejected_by_dept'
                                ? ('danger' as const)
                                : ('done' as const),
                  },
              ]
            : []),
        {
            key: 'review',
            label: 'Penerimaan Unit',
            state: ['waiting_hod', 'hod_approved', 'scheduled'].includes(status)
                ? ('current' as const)
                : [
                        'assigned',
                        'in_progress',
                        'on_hold',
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
            label: isOnHold
                ? 'Tertunda (Kendala)'
                : status === 'revision'
                  ? 'Revisi Pelaksana'
                  : status === 'in_progress' &&
                      typeof progressPercent === 'number' &&
                      progressPercent > 0
                    ? `Pengerjaan (${progressPercent}%)`
                    : 'Pengerjaan',
            state:
                status === 'revision' || isOnHold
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
            label: isMerged
                ? 'Digabung ke Induk'
                : isCancelled
                  ? 'Dibatalkan'
                  : 'Selesai',
            state: isMerged
                ? ('current' as const)
                : isCancelled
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
            className={cn(
                'flex flex-wrap items-center gap-x-2 gap-y-1.5',
                variant === 'card'
                    ? 'rounded-xl border border-border bg-card px-4 py-2.5 shadow-card'
                    : 'text-[11px]',
            )}
        >
            {steps.map((step, index) => (
                <li key={step.key} className="flex items-center gap-2">
                    {index > 0 && (
                        <span
                            aria-hidden="true"
                            className={cn(
                                'h-px w-4 sm:w-6',
                                step.state === 'done' || step.state === 'current' || step.state === 'warning'
                                    ? 'bg-success/50'
                                    : 'bg-border',
                            )}
                        />
                    )}
                    <span
                        className={cn(
                            'inline-flex items-center gap-1.5 font-medium',
                            variant === 'card' ? 'text-xs' : 'text-[11px]',
                            pillStyles[step.state],
                        )}
                        aria-current={step.state === 'current' || step.state === 'warning' ? 'step' : undefined}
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
