import { LoaderCircle } from 'lucide-react';
import type * as React from 'react';
import { cn } from '@/lib/utils';

export type RegisterDensity = 'normal' | 'compact';

export function RegisterCard({
    loading = false,
    density = 'normal',
    className,
    children,
    ...props
}: React.ComponentProps<'div'> & {
    loading?: boolean;
    density?: RegisterDensity;
}) {
    return (
        <div
            aria-busy={loading}
            className={cn(
                'relative overflow-hidden rounded-lg border border-border bg-card shadow-card',
                density === 'compact' && '[&_td]:py-2 [&_th]:h-8',
                className,
            )}
            {...props}
        >
            {loading && (
                <div className="absolute inset-0 z-10 flex items-center justify-center bg-card/70 backdrop-blur-[1px]">
                    <LoaderCircle
                        aria-hidden="true"
                        className="size-5 animate-spin text-brand"
                    />
                </div>
            )}
            {children}
        </div>
    );
}

export function RegisterToolbar({
    className,
    children,
    ...props
}: React.ComponentProps<'div'>) {
    return (
        <div
            className={cn(
                'flex flex-col gap-2.5 border-b border-border bg-surface-raised px-4 py-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between',
                className,
            )}
            {...props}
        >
            {children}
        </div>
    );
}

export function RegisterFooter({
    className,
    children,
    ...props
}: React.ComponentProps<'div'>) {
    return (
        <div
            className={cn(
                'flex flex-col items-center justify-between gap-3 border-t border-border bg-surface-raised/60 px-4 py-2.5 sm:flex-row',
                className,
            )}
            {...props}
        >
            {children}
        </div>
    );
}

export function DensityToggle({
    value,
    onChange,
    className,
}: {
    value: RegisterDensity;
    onChange: (next: RegisterDensity) => void;
    className?: string;
}) {
    return (
        <div
            role="group"
            aria-label="Kepadatan tabel"
            className={cn(
                'hidden h-8 items-center rounded-md border border-border bg-card p-0.5 text-[11.5px] sm:inline-flex',
                className,
            )}
        >
            <button
                type="button"
                aria-pressed={value === 'normal'}
                onClick={() => onChange('normal')}
                className={cn(
                    'h-full cursor-pointer rounded px-2 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/25',
                    value === 'normal'
                        ? 'bg-primary font-medium text-primary-foreground'
                        : 'text-ink-muted hover:text-ink',
                )}
            >
                Normal
            </button>
            <button
                type="button"
                aria-pressed={value === 'compact'}
                onClick={() => onChange('compact')}
                className={cn(
                    'h-full cursor-pointer rounded px-2 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/25',
                    value === 'compact'
                        ? 'bg-primary font-medium text-primary-foreground'
                        : 'text-ink-muted hover:text-ink',
                )}
            >
                Padat
            </button>
        </div>
    );
}
