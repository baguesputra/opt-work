import { ClipboardList, Crown, Siren, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * Work Order priority category (PRD FR-1.1).
 * Hierarchy: Normal (neutral) → Prioritas Owner (executive violet) → Urgent (bold tinted red).
 */
export type WoCategory = 'normal' | 'accident' | 'owner';

const categorySpec: Record<
    WoCategory,
    { label: string; icon: LucideIcon; className: string }
> = {
    normal: {
        label: 'Normal',
        icon: ClipboardList,
        className: 'bg-surface-raised text-ink-muted border-border',
    },
    owner: {
        label: 'Prioritas Owner',
        icon: Crown,
        className:
            'bg-violet-50 text-violet-800 border-violet-300/80 dark:bg-violet-950/60 dark:text-violet-200 dark:border-violet-500/40',
    },
    accident: {
        label: 'Urgent',
        icon: Siren,
        className: 'bg-danger-subtle text-danger border-danger/40',
    },
};

export function CategoryBadge({
    category,
    className,
}: {
    category: WoCategory;
    className?: string;
}) {
    const { label, icon: Icon, className: tone } = categorySpec[category];

    return (
        <span
            className={cn(
                'inline-flex items-center gap-1.5 rounded-sm border px-2 py-0.5 text-xs font-semibold whitespace-nowrap',
                tone,
                className,
            )}
        >
            <Icon aria-hidden="true" className="size-3.5" />
            {label}
        </span>
    );
}
