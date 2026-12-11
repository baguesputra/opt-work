import type * as React from 'react';
import { cn } from '@/lib/utils';

export type DescriptionItem = {
    label: string;
    value: React.ReactNode;
    mono?: boolean;
    colSpan?: 1 | 2 | 3;
};

export function DescriptionsGrid({
    items,
    columns = 2,
    className,
}: {
    items: DescriptionItem[];
    columns?: 2 | 3;
    className?: string;
}) {
    return (
        <dl
            className={cn(
                'grid grid-cols-1 gap-px overflow-hidden rounded-lg border border-border bg-border',
                columns === 3
                    ? 'sm:grid-cols-2 lg:grid-cols-3'
                    : 'sm:grid-cols-2',
                className,
            )}
        >
            {items.map((item) => (
                <div
                    key={item.label}
                    className={cn(
                        'min-w-0 bg-card px-4 py-3',
                        item.colSpan === 2 && 'sm:col-span-2',
                        item.colSpan === 3 &&
                            (columns === 3
                                ? 'sm:col-span-2 lg:col-span-3'
                                : 'sm:col-span-2'),
                    )}
                >
                    <dt className="text-[11px] font-semibold tracking-[0.05em] text-ink-subtle uppercase">
                        {item.label}
                    </dt>
                    <dd
                        className={cn(
                            'mt-1 text-[13px] text-ink',
                            item.mono && 'font-mono text-xs tabular-nums',
                        )}
                    >
                        {item.value ?? '—'}
                    </dd>
                </div>
            ))}
        </dl>
    );
}
