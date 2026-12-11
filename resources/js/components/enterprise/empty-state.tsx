import type { LucideIcon } from 'lucide-react';
import type * as React from 'react';
import { cn } from '@/lib/utils';

export function EmptyState({
    icon: Icon,
    title,
    description,
    action,
    className,
}: {
    icon: LucideIcon;
    title: string;
    description?: string;
    action?: React.ReactNode;
    className?: string;
}) {
    return (
        <div
            className={cn(
                'flex flex-col items-center justify-center px-6 py-14 text-center',
                className,
            )}
        >
            <div className="mb-3 flex size-9 items-center justify-center rounded-md border border-border bg-surface-raised">
                <Icon aria-hidden="true" className="size-4 text-ink-subtle" />
            </div>
            <p className="text-sm font-semibold text-ink">{title}</p>
            {description && (
                <p className="mt-1 max-w-sm text-xs text-ink-muted">
                    {description}
                </p>
            )}
            {action && <div className="mt-4">{action}</div>}
        </div>
    );
}
