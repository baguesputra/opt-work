import { LoaderCircle } from 'lucide-react';
import type * as React from 'react';
import { cn } from '@/lib/utils';

export function RegisterCard({
    loading = false,
    className,
    children,
    ...props
}: React.ComponentProps<'div'> & {
    loading?: boolean;
}) {
    return (
        <div
            aria-busy={loading}
            className={cn(
                'relative overflow-hidden rounded-lg border border-border bg-card shadow-card',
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
                'flex flex-col gap-2.5 border-b border-border bg-surface-raised px-3.5 py-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between',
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
