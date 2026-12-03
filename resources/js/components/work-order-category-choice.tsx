import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import {
    AlertTriangle,
    ClipboardList,
    Info,
    Megaphone,
    Siren,
    type LucideIcon,
} from 'lucide-react';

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
};

const CATEGORY_META: Record<string, CategoryMeta> = {
    normal: {
        icon: ClipboardList,
        shortLabel: 'Normal',
        subTag: 'Reguler',
        slaLabel: '6 HK',
        hint: 'HOD dapat eksekusi langsung atau menjadwalkan · SLA 6 hari kerja sejak penugasan.',
        activeClass:
            'border-brand bg-brand-soft/75 ring-1 ring-brand/20',
        iconActiveClass: 'text-brand',
        badgeClass:
            'bg-info-subtle text-info border-blue-200 dark:border-blue-500/30',
    },
    accident: {
        icon: Siren,
        shortLabel: 'Kecelakaan',
        subTag: 'Urgent',
        slaLabel: '3 HK',
        hint: 'Eksekusi langsung wajib — tidak dapat dijadwalkan · SLA 3 hari kerja.',
        activeClass:
            'border-danger bg-danger-subtle/80 ring-1 ring-danger/20',
        iconActiveClass: 'text-danger',
        badgeClass:
            'bg-danger-subtle text-danger border-red-200 dark:border-red-500/30',
    },
    owner: {
        icon: Megaphone,
        shortLabel: 'Owner',
        subTag: 'Urgent',
        slaLabel: '3 HK',
        hint: 'Permintaan urgent atas nama owner · SLA 3 hari kerja sejak penugasan.',
        activeClass:
            'border-warning bg-warning-subtle/85 ring-1 ring-warning/20',
        iconActiveClass: 'text-warning',
        badgeClass:
            'bg-warning-subtle text-warning border-amber-200 dark:border-amber-500/30',
    },
};

/** Compact 3-column category radio picker with semantic SLA badge and 1-line consequence hint. */
export function WorkOrderCategoryChoice({
    value,
    onChange,
    categories,
    error,
    className,
    hideLabel = false,
}: CategoryChoiceProps) {
    const activeMeta = CATEGORY_META[value] ?? CATEGORY_META.normal;
    const isAccident = value === 'accident';

    return (
        <div className={cn('space-y-1.5', className)} id="category">
            {!hideLabel && (
                <Label className="block text-xs font-medium text-ink">
                    Kategori <span className="text-danger">*</span>
                </Label>
            )}

            <div
                role="radiogroup"
                aria-label="Kategori Work Order"
                className="grid grid-cols-3 gap-2"
            >
                {categories.map((option) => {
                    const meta = CATEGORY_META[option.value] ?? {
                        icon: ClipboardList,
                        shortLabel: option.label,
                        subTag: 'Work Order',
                        slaLabel: '6 HK',
                        hint: '',
                        activeClass: 'border-brand bg-brand-soft/75 ring-1 ring-brand/20',
                        iconActiveClass: 'text-brand',
                        badgeClass: 'bg-info-subtle text-info border-blue-200',
                    };
                    const Icon = meta.icon;
                    const checked = value === option.value;

                    return (
                        <label
                            key={option.value}
                            title={option.label}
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
                        isAccident
                            ? 'border-danger/25 bg-danger-subtle/70 text-danger'
                            : 'border-border/80 bg-card text-ink-muted',
                    )}
                >
                    {isAccident ? (
                        <AlertTriangle
                            className="mt-0.5 size-3.5 shrink-0"
                            aria-hidden="true"
                        />
                    ) : (
                        <Info
                            className="mt-0.5 size-3.5 shrink-0 text-ink-subtle"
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
