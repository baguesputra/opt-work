import { usePage } from '@inertiajs/react';
import type { InertiaConfig } from '@inertiajs/core';
import type { ComponentType } from 'react';
import { Breadcrumbs } from '@/components/breadcrumbs';
import { greetingName, timeGreeting } from '@/lib/greeting';
import type { AppActions, BreadcrumbItem } from '@/types';

/**
 * Integrated section heading band rendered inside the full-width shell header:
 * compact wayfinding breadcrumb trail, crisp heading or time-aware greeting,
 * supporting description, and primary page actions on the right.
 */
export function PageHeader({
    breadcrumbs,
    title,
    description,
    greeting = false,
    actions,
    mobileBreadcrumbsOnly = false,
}: {
    breadcrumbs?: BreadcrumbItem[];
    title?: string;
    description?: string;
    greeting?: boolean;
    actions?: AppActions;
    mobileBreadcrumbsOnly?: boolean;
}) {
    const page = usePage<InertiaConfig['sharedPageProps']>();

    const heading = greeting
        ? [timeGreeting(), greetingName(page.props.auth?.user?.name)]
              .filter(Boolean)
              .join(', ')
        : title;

    const hasBreadcrumbs = Boolean(breadcrumbs && breadcrumbs.length > 0);

    if (!heading && !description && !actions && !hasBreadcrumbs) {
        return null;
    }

    const ActionsComponent =
        typeof actions === 'function' ? (actions as ComponentType) : null;
    const actionNode = ActionsComponent ? (
        <ActionsComponent />
    ) : typeof actions === 'function' ? null : (
        actions
    );

    return (
        <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
            <div className="min-w-0 flex-1">
                {hasBreadcrumbs && breadcrumbs && (
                    <div className={mobileBreadcrumbsOnly ? 'mb-1 md:hidden' : 'mb-1'}>
                        <Breadcrumbs breadcrumbs={breadcrumbs} />
                    </div>
                )}
                {heading && (
                    <h1 className="text-[1.25rem] leading-tight font-semibold tracking-[-0.02em] text-ink text-balance sm:text-[1.375rem]">
                        {heading}
                    </h1>
                )}
                {description && (
                    <p className="mt-0.5 max-w-[68ch] text-[13px] leading-relaxed text-ink-muted">
                        {description}
                    </p>
                )}
            </div>

            {actionNode && (
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {actionNode}
                </div>
            )}
        </header>
    );
}