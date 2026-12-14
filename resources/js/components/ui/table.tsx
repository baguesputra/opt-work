import { router } from '@inertiajs/react';
import * as React from 'react';

import { cn } from '@/lib/utils';

const INTERACTIVE_ROW_TARGET =
    'a, button, input, select, textarea, [role="button"], [role="menuitem"], [data-row-ignore]';

function handleTableRowClick(
    event: React.MouseEvent<HTMLTableRowElement>,
    href: string,
): void {
    if (event.defaultPrevented) {
        return;
    }

    const selection = window.getSelection?.()?.toString() ?? '';
    if (selection.length > 0) {
        return;
    }

    const target = event.target as HTMLElement | null;
    if (target?.closest(INTERACTIVE_ROW_TARGET)) {
        return;
    }

    if (
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.button === 1
    ) {
        window.open(href, '_blank', 'noopener,noreferrer');
        return;
    }

    router.visit(href);
}

function Table({ className, ...props }: React.ComponentProps<'table'>) {
    return (
        <div
            data-slot="table-container"
            className="relative w-full overflow-x-auto"
        >
            <table
                data-slot="table"
                className={cn('w-full caption-bottom text-[13px]', className)}
                {...props}
            />
        </div>
    );
}

function TableHeader({ className, ...props }: React.ComponentProps<'thead'>) {
    return (
        <thead
            data-slot="table-header"
            className={cn(
                'bg-surface-raised/65 [&_tr]:border-b [&_tr]:border-border [&_tr]:hover:bg-transparent',
                className,
            )}
            {...props}
        />
    );
}

function TableBody({ className, ...props }: React.ComponentProps<'tbody'>) {
    return (
        <tbody
            data-slot="table-body"
            className={cn('[&_tr:last-child]:border-0', className)}
            {...props}
        />
    );
}

function TableFooter({ className, ...props }: React.ComponentProps<'tfoot'>) {
    return (
        <tfoot
            data-slot="table-footer"
            className={cn(
                'border-t border-border/80 bg-surface-raised font-medium [&>tr]:last:border-b-0',
                className,
            )}
            {...props}
        />
    );
}

function TableRow({
    className,
    href,
    onClick,
    ...props
}: React.ComponentProps<'tr'> & { href?: string }) {
    return (
        <tr
            data-slot="table-row"
            onClick={
                href || onClick
                    ? (event) => {
                          onClick?.(event);
                          if (href) {
                              handleTableRowClick(event, href);
                          }
                      }
                    : undefined
            }
            className={cn(
                'border-b border-border/75 transition-colors duration-100 hover:bg-surface-raised/85 data-[state=selected]:bg-brand-soft/60',
                href && 'group/row cursor-pointer',
                className,
            )}
            {...props}
        />
    );
}

function TableHead({ className, ...props }: React.ComponentProps<'th'>) {
    return (
        <th
            data-slot="table-head"
            className={cn(
                'h-8 px-3.5 text-left align-middle text-[11.5px] font-medium tracking-[0.01em] whitespace-nowrap text-ink-muted',
                className,
            )}
            {...props}
        />
    );
}

function TableCell({ className, ...props }: React.ComponentProps<'td'>) {
    return (
        <td
            data-slot="table-cell"
            className={cn(
                'px-3.5 py-2 align-middle text-[13px] font-normal text-ink tabular-nums',
                className,
            )}
            {...props}
        />
    );
}

function TableCaption({
    className,
    ...props
}: React.ComponentProps<'caption'>) {
    return (
        <caption
            data-slot="table-caption"
            className={cn('text-muted-foreground mt-4 text-sm', className)}
            {...props}
        />
    );
}

export {
    Table,
    TableHeader,
    TableBody,
    TableFooter,
    TableHead,
    TableRow,
    TableCell,
    TableCaption,
    handleTableRowClick,
};
