import {
    AlertTriangle,
    ClipboardList,
    Crown,
    Info,
    Siren,
    type LucideIcon,
} from 'lucide-react';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

interface CategoryOption {
    value: string;
    label: string;
}

interface CategoryChoiceProps {
    value: string;
    onChange: (value: string) => void;
    categories: CategoryOption[];
    error?: string;
    className?: string;
    hideLabel?: boolean;
}

type CategoryMeta = {
    icon: LucideIcon;
    shortLabel: string;
    subTag: string;
    slaLabel: string;
    hint: string;
    activeClass: string;
    iconActiveClass: string;
    badgeClass: string;
    order: number;
};

const CATEGORY_META: Record<string, CategoryMeta> = {
    normal: {
        icon: ClipboardList,
        shortLabel: 'Normal',
        subTag: 'Reguler',
        slaLabel: '6 HK',
        hint: 'HOD dapat eksekusi langsung atau menjadwalkan · SLA 6 hari kerja sejak penugasan.',
        activeClass:
            'border-border-strong bg-surface-raised ring-1 ring-border-strong/30',
        iconActiveClass: 'text-ink',
        badgeClass: 'bg-surface-sunken text-ink-muted border-border',
        order: 1,
    },
    owner: {
        icon: Crown,
        shortLabel: 'Prioritas Owner',
        subTag: 'Eksekutif',
        slaLabel: '3 HK',
        hint: 'Permintaan prioritas dari Owner/Pimpinan · SLA 3 hari kerja (dapat langsung atau dijadwalkan).',
        activeClass:
            'border-violet-500 bg-violet-50/80 ring-1 ring-violet-500/20 dark:border-violet-400 dark:bg-violet-950/50',
        iconActiveClass: 'text-violet-700 dark:text-violet-300',
        badgeClass:
            'bg-violet-100 text-violet-800 border-violet-300/80 dark:bg-violet-950/80 dark:text-violet-200 dark:border-violet-500/40',
        order: 2,
    },
    accident: {
        icon: Siren,
        shortLabel: 'Urgent',
        subTag: 'Darurat',
        slaLabel: '3 HK',
        hint: 'Eksekusi langsung wajib — tidak dapat dijadwalkan · SLA 3 hari kerja.',
        activeClass: 'border-danger bg-danger-subtle/80 ring-1 ring-danger/20',
        iconActiveClass: 'text-danger',
        badgeClass: 'bg-danger-subtle text-danger border-danger/40',
        order: 3,
    },
};

/** Compact 3-column priority picker sorted Normal → Prioritas Owner → Urgent. */
export function WorkOrderCategoryChoice({
    value,
    onChange,
    categories,
    error,
    className,
    hideLabel = false,
}: CategoryChoiceProps) {
    const activeMeta = CATEGORY_META[value] ?? CATEGORY_META.normal;
    const isUrgent = value === 'accident';

    const orderedCategories = [...categories].sort(
        (a, b) =>
            (CATEGORY_META[a.value]?.order ?? 99) -
            (CATEGORY_META[b.value]?.order ?? 99),
    );

    return (
        <div className={cn('space-y-1.5', className)} id="category">
            {!hideLabel && (
                <Label className="block text-xs font-medium text-ink">
                    Tipe Prioritas <span className="text-danger">*</span>
                </Label>
            )}

            <div
                role="radiogroup"
                aria-label="Tipe Prioritas Work Order"
                className="grid grid-cols-3 gap-2"
            >
                {orderedCategories.map((option) => {
                    const meta = CATEGORY_META[option.value] ?? {
                        icon: ClipboardList,
                        shortLabel: option.label,
                        subTag: 'Work Order',
                        slaLabel: '6 HK',
                        hint: '',
                        activeClass:
                            'border-border-strong bg-surface-raised ring-1 ring-border-strong/30',
                        iconActiveClass: 'text-ink',
                        badgeClass:
                            'bg-surface-sunken text-ink-muted border-border',
                        order: 99,
                    };
                    const Icon = meta.icon;
                    const checked = value === option.value;

                    return (
                        <label
                            key={option.value}
                            title={meta.shortLabel}
                            data-state={checked ? 'checked' : 'unchecked'}
                            className={cn(
                                'relative flex cursor-pointer flex-col justify-between rounded-lg border border-border bg-card p-2.5 transition-[border-color,background-color] duration-150 select-none focus-within:ring-2 focus-within:ring-brand/30 focus-within:ring-offset-1 hover:border-border-strong',
                                checked && meta.activeClass,
                            )}
                        >
                            <input
                                type="radio"
                                name="category"
                                value={option.value}
                                checked={checked}
                                onChange={() => onChange(option.value)}
                                className="sr-only"
                            />
                            <div className="flex items-center justify-between gap-1.5">
                                <Icon
                                    className={cn(
                                        'size-3.5 shrink-0',
                                        checked
                                            ? meta.iconActiveClass
                                            : 'text-ink-muted',
                                    )}
                                    aria-hidden="true"
                                />
                                <span
                                    className={cn(
                                        'rounded border px-1.5 py-0.5 font-mono text-[10px] leading-none font-semibold',
                                        checked
                                            ? meta.badgeClass
                                            : 'border-border bg-surface-sunken text-ink-muted',
                                    )}
                                >
                                    {meta.slaLabel}
                                </span>
                            </div>
                            <p className="mt-2 text-[11px] leading-snug font-semibold text-ink">
                                {option.label}
                            </p>
                        </label>
                    );
                })}
            </div>

            {activeMeta?.hint && (
                <div
                    className={cn(
                        'flex items-start gap-1.5 rounded-md border px-2.5 py-1.5 text-[11px] leading-snug',
                        isUrgent
                            ? 'border-danger/30 bg-danger-subtle/70 text-danger'
                            : value === 'owner'
                              ? 'border-violet-200 bg-violet-50/70 text-violet-800 dark:border-violet-500/35 dark:bg-violet-950/40 dark:text-violet-200'
                              : 'border-border/80 bg-card text-ink-muted',
                    )}
                >
                    {isUrgent ? (
                        <AlertTriangle
                            className="mt-0.5 size-3.5 shrink-0"
                            aria-hidden="true"
                        />
                    ) : (
                        <Info
                            className={cn(
                                'mt-0.5 size-3.5 shrink-0',
                                value === 'owner'
                                    ? 'text-violet-600 dark:text-violet-300'
                                    : 'text-ink-subtle',
                            )}
                            aria-hidden="true"
                        />
                    )}
                    <span>{activeMeta.hint}</span>
                </div>
            )}

            {error && <p className="text-xs text-danger">{error}</p>}
        </div>
    );
}
