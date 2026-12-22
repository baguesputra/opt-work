import { AlertTriangle, CheckCircle2, ShieldAlert } from 'lucide-react';
import {
    LOSS_IMPACT_OPTIONS,
    type IncidentType,
} from '@/components/incident-type-badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

type IncidentFieldValue = {
    incident_type: IncidentType;
    loss_impact_type: string;
    estimated_loss_amount: string;
    loss_impact_notes: string;
};

const OPTIONS: Array<{
    value: IncidentType;
    label: string;
    description: string;
    icon: typeof CheckCircle2;
    activeClass: string;
    iconActiveClass: string;
}> = [
    {
        value: 'operational',
        label: 'Operasional',
        description: 'Pekerjaan rutin atau layanan normal (bukan kejadian khusus).',
        icon: CheckCircle2,
        activeClass:
            'border-border-strong bg-surface-raised ring-1 ring-border-strong/30',
        iconActiveClass: 'text-ink',
    },
    {
        value: 'incident',
        label: 'Insiden',
        description:
            'Kejadian tidak terduga / hampir celaka — tidak menimbulkan kerugian.',
        icon: AlertTriangle,
        activeClass:
            'border-amber-400 bg-amber-50/80 ring-1 ring-amber-400/25 dark:border-amber-500/60 dark:bg-amber-950/45',
        iconActiveClass: 'text-amber-700 dark:text-amber-300',
    },
    {
        value: 'accident',
        label: 'Accident',
        description:
            'Kejadian yang menimbulkan kerugian (aset, finansial/tenant, layanan, atau cedera).',
        icon: ShieldAlert,
        activeClass:
            'border-rose-400 bg-rose-50/80 ring-1 ring-rose-400/25 dark:border-rose-500/60 dark:bg-rose-950/45',
        iconActiveClass: 'text-rose-700 dark:text-rose-300',
    },
];

export function IncidentClassificationField({
    value,
    onChange,
    errors,
    idPrefix = 'incident',
    compact = false,
}: {
    value: IncidentFieldValue;
    onChange: (next: IncidentFieldValue) => void;
    errors?: {
        incident_type?: string;
        loss_impact_type?: string;
        estimated_loss_amount?: string;
        loss_impact_notes?: string;
    };
    idPrefix?: string;
    compact?: boolean;
}) {
    const activeOption =
        OPTIONS.find((o) => o.value === value.incident_type) ?? OPTIONS[0];

    const selectType = (nextType: IncidentType) => {
        if (nextType === 'accident') {
            onChange({ ...value, incident_type: nextType });
            return;
        }
        onChange({
            incident_type: nextType,
            loss_impact_type: '',
            estimated_loss_amount: '',
            loss_impact_notes: '',
        });
    };

    return (
        <div className="space-y-1.5" id={`${idPrefix}_type`}>
            <Label className="block text-xs font-medium text-ink">
                Klasifikasi Kejadian{' '}
                <span className="font-normal text-ink-subtle">(opsional)</span>
            </Label>

            <div
                role="radiogroup"
                aria-label="Klasifikasi Kejadian Work Order"
                className="grid grid-cols-3 gap-2"
            >
                {OPTIONS.map((option) => {
                    const Icon = option.icon;
                    const checked = value.incident_type === option.value;

                    return (
                        <label
                            key={option.value}
                            data-state={checked ? 'checked' : 'unchecked'}
                            className={cn(
                                'flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-border bg-card text-xs font-medium text-ink-muted transition-[border-color,background-color] duration-150 select-none hover:border-border-strong',
                                compact ? 'px-2 py-2' : 'px-2.5 py-2',
                                checked && [
                                    option.activeClass,
                                    'font-semibold text-ink',
                                ],
                            )}
                        >
                            <input
                                type="radio"
                                name={`${idPrefix}_incident_type`}
                                value={option.value}
                                checked={checked}
                                onChange={() => selectType(option.value)}
                                className="sr-only"
                            />
                            <Icon
                                aria-hidden="true"
                                className={cn(
                                    'size-3.5 shrink-0',
                                    checked
                                        ? option.iconActiveClass
                                        : 'text-ink-subtle',
                                )}
                            />
                            <span className="truncate">{option.label}</span>
                        </label>
                    );
                })}
            </div>

            <p
                className={cn(
                    'text-[11px] leading-snug',
                    value.incident_type === 'accident'
                        ? 'font-medium text-rose-700 dark:text-rose-300'
                        : value.incident_type === 'incident'
                          ? 'text-amber-800 dark:text-amber-200'
                          : 'text-ink-subtle',
                )}
            >
                {activeOption.description}
            </p>

            {errors?.incident_type && (
                <p className="text-xs text-danger">{errors.incident_type}</p>
            )}

            {value.incident_type === 'accident' && (
                <div className="space-y-2.5 rounded-lg border border-rose-200 bg-rose-50/55 p-3 dark:border-rose-500/35 dark:bg-rose-950/30">
                    <p className="text-[11px] font-semibold tracking-wider text-rose-800 uppercase dark:text-rose-200">
                        Catatan Dampak Kerugian (Opsional)
                    </p>

                    <div className="grid gap-2.5 sm:grid-cols-2">
                        <div className="space-y-1">
                            <Label
                                htmlFor={`${idPrefix}_loss_impact_type`}
                                className="text-[11px] text-ink"
                            >
                                Jenis Dampak
                            </Label>
                            <select
                                id={`${idPrefix}_loss_impact_type`}
                                value={value.loss_impact_type}
                                onChange={(e) =>
                                    onChange({
                                        ...value,
                                        loss_impact_type: e.target.value,
                                    })
                                }
                                className="h-8 w-full rounded-md border border-border bg-card px-2 text-xs text-ink"
                            >
                                <option value="">Pilih jenis dampak…</option>
                                {LOSS_IMPACT_OPTIONS.map((opt) => (
                                    <option key={opt.value} value={opt.value}>
                                        {opt.label}
                                    </option>
                                ))}
                            </select>
                            {errors?.loss_impact_type && (
                                <p className="text-[11px] text-danger">
                                    {errors.loss_impact_type}
                                </p>
                            )}
                        </div>

                        <div className="space-y-1">
                            <Label
                                htmlFor={`${idPrefix}_estimated_loss_amount`}
                                className="text-[11px] text-ink"
                            >
                                Estimasi Kerugian (Rp)
                            </Label>
                            <Input
                                id={`${idPrefix}_estimated_loss_amount`}
                                type="number"
                                min={0}
                                step={1000}
                                placeholder="0"
                                value={value.estimated_loss_amount}
                                onChange={(e) =>
                                    onChange({
                                        ...value,
                                        estimated_loss_amount: e.target.value,
                                    })
                                }
                                className="h-8 bg-card font-mono text-xs tabular-nums"
                            />
                            {errors?.estimated_loss_amount && (
                                <p className="text-[11px] text-danger">
                                    {errors.estimated_loss_amount}
                                </p>
                            )}
                        </div>
                    </div>

                    <div className="space-y-1">
                        <Label
                            htmlFor={`${idPrefix}_loss_impact_notes`}
                            className="text-[11px] text-ink"
                        >
                            Ringkasan Dampak
                        </Label>
                        <Input
                            id={`${idPrefix}_loss_impact_notes`}
                            maxLength={255}
                            placeholder="Contoh: 2 dus barang tenant basah / kaca pintu retak..."
                            value={value.loss_impact_notes}
                            onChange={(e) =>
                                onChange({
                                    ...value,
                                    loss_impact_notes: e.target.value,
                                })
                            }
                            className="h-8 bg-card text-xs"
                        />
                        {errors?.loss_impact_notes && (
                            <p className="text-[11px] text-danger">
                                {errors.loss_impact_notes}
                            </p>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
