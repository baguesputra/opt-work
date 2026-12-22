import { AlertTriangle, ShieldAlert, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

export type IncidentType = 'operational' | 'incident' | 'accident';

export type LossImpactType =
    | 'asset_damage'
    | 'financial_tenant'
    | 'safety_injury'
    | 'service_downtime'
    | 'other';

export const LOSS_IMPACT_OPTIONS: Array<{
    value: LossImpactType;
    label: string;
}> = [
    { value: 'asset_damage', label: 'Kerusakan Aset / Fasilitas' },
    { value: 'financial_tenant', label: 'Kerugian Finansial / Tenant' },
    { value: 'safety_injury', label: 'Keselamatan / Cedera' },
    { value: 'service_downtime', label: 'Gangguan Layanan / Downtime' },
    { value: 'other', label: 'Dampak Kerugian Lainnya' },
];

export const LOSS_IMPACT_LABELS: Record<string, string> = Object.fromEntries(
    LOSS_IMPACT_OPTIONS.map((o) => [o.value, o.label]),
);

const INCIDENT_SPEC: Record<
    Exclude<IncidentType, 'operational'>,
    { label: string; title: string; icon: LucideIcon; className: string }
> = {
    incident: {
        label: 'Insiden',
        title: 'Kejadian tidak terduga tanpa kerugian nyata',
        icon: AlertTriangle,
        className:
            'border-amber-300/80 bg-amber-50 text-amber-800 dark:border-amber-500/35 dark:bg-amber-950/50 dark:text-amber-200',
    },
    accident: {
        label: 'Accident',
        title: 'Kejadian yang menimbulkan kerugian nyata',
        icon: ShieldAlert,
        className:
            'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-500/40 dark:bg-rose-950/60 dark:text-rose-200',
    },
};

export function IncidentTypeBadge({
    type = 'operational',
    showOperational = false,
    className,
}: {
    type?: IncidentType | null;
    showOperational?: boolean;
    className?: string;
}) {
    const resolved: IncidentType = type ?? 'operational';

    if (resolved === 'operational') {
        if (!showOperational) {
            return null;
        }
        return (
            <span
                className={cn(
                    'inline-flex items-center rounded-sm border border-border bg-surface-raised px-2 py-0.5 text-[11px] font-medium whitespace-nowrap text-ink-muted',
                    className,
                )}
            >
                Operasional
            </span>
        );
    }

    const { label, title, icon: Icon, className: tone } = INCIDENT_SPEC[resolved];

    return (
        <span
            title={title}
            className={cn(
                'inline-flex items-center gap-1 rounded-sm border px-2 py-0.5 text-xs font-semibold whitespace-nowrap',
                tone,
                className,
            )}
        >
            <Icon aria-hidden="true" className="size-3.5 shrink-0" />
            {label}
        </span>
    );
}
