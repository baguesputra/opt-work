import { Link, usePage } from '@inertiajs/react';
import type { InertiaConfig } from '@inertiajs/core';
import { ArrowLeft, ChevronRight, House } from 'lucide-react';
import { Fragment } from 'react';
import {
    Breadcrumb,
    BreadcrumbItem,
    BreadcrumbLink,
    BreadcrumbList,
    BreadcrumbPage,
    BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';
import { dashboard } from '@/routes';
import type { BreadcrumbItem as BreadcrumbItemType } from '@/types';

/** Inline hairline wayfinding trail inside the 48px utility bar & mobile back action. */
export function Breadcrumbs({
    breadcrumbs,
    showAnchor = true,
}: {
    breadcrumbs: BreadcrumbItemType[];
    showAnchor?: boolean;
}) {
    const { activeTenant, tenants } =
        usePage<InertiaConfig['sharedPageProps']>().props;

    const activeTenantSummary = activeTenant
        ? (tenants.find((t) => t.id === activeTenant) ?? null)
        : null;
    const anchorLabel =
        activeTenantSummary?.code?.toUpperCase() ||
        activeTenantSummary?.name ||
        activeTenant?.toUpperCase() ||
        null;
    const anchorHref = activeTenant
        ? dashboard({ tenant: activeTenant })
        : '/admin/dashboard';

    const displayItems = breadcrumbs.filter(
        (item, index) =>
            !(
                showAnchor &&
                index === 0 &&
                item.title.trim().toLowerCase() === 'dashboard'
            ),
    );

    if (displayItems.length === 0) {
        return null;
    }

    let backTarget: { title: string; href: NonNullable<BreadcrumbItemType['href']> } | null =
        null;
    for (let i = displayItems.length - 2; i >= 0; i--) {
        const candidate = displayItems[i];
        if (candidate?.href) {
            backTarget = { title: candidate.title, href: candidate.href };
            break;
        }
    }
    if (!backTarget && showAnchor) {
        backTarget = {
            title: anchorLabel ? `Dashboard ${anchorLabel}` : 'Dashboard',
            href: anchorHref,
        };
    }

    return (
        <Breadcrumb className="min-w-0">
            {backTarget && (
                <div className="sm:hidden">
                    <Link
                        href={backTarget.href}
                        className="-ml-1 inline-flex max-w-full items-center gap-1.5 rounded px-1 py-0.5 text-xs font-medium text-ink-muted transition-colors duration-100 hover:text-ink"
                    >
                        <ArrowLeft
                            className="size-3.5 shrink-0"
                            strokeWidth={1.65}
                            aria-hidden="true"
                        />
                        <span className="truncate">{backTarget.title}</span>
                    </Link>
                </div>
            )}

            <BreadcrumbList className="hidden min-w-0 flex-nowrap items-center gap-1 text-[11.5px] leading-none sm:flex sm:gap-1">
                {showAnchor && (
                    <>
                        <BreadcrumbItem>
                            <BreadcrumbLink asChild>
                                <Link
                                    href={anchorHref}
                                    title={activeTenantSummary?.name ?? 'Dashboard'}
                                    aria-label={
                                        activeTenantSummary?.name
                                            ? `Dashboard ${activeTenantSummary.name}`
                                            : 'Dashboard'
                                    }
                                    className="-ml-1 inline-flex shrink-0 items-center gap-1.5 rounded px-1.5 py-1 text-ink-subtle transition-colors duration-100 hover:bg-brand-soft/70 hover:text-brand-strong"
                                >
                                    <House
                                        className="size-3.5 shrink-0"
                                        strokeWidth={1.65}
                                        aria-hidden="true"
                                    />
                                    {anchorLabel && (
                                        <span className="font-mono text-[10.5px] font-medium tracking-wide uppercase">
                                            {anchorLabel}
                                        </span>
                                    )}
                                </Link>
                            </BreadcrumbLink>
                        </BreadcrumbItem>
                        <BreadcrumbSeparator className="px-0.5 text-ink-subtle/70 [&>svg]:size-3">
                            <ChevronRight strokeWidth={1.75} />
                        </BreadcrumbSeparator>
                    </>
                )}

                {displayItems.map((item, index) => {
                    const isLast = index === displayItems.length - 1;

                    return (
                        <Fragment key={`${item.title}-${index}`}>
                            <BreadcrumbItem className="min-w-0">
                                {isLast ? (
                                    <BreadcrumbPage className="max-w-[280px] truncate px-1 py-1 font-medium text-ink-subtle">
                                        {item.title}
                                    </BreadcrumbPage>
                                ) : item.href ? (
                                    <BreadcrumbLink
                                        asChild
                                        className="inline-flex max-w-[200px] items-center truncate rounded px-1.5 py-1 text-ink-muted transition-colors duration-100 hover:bg-brand-soft/70 hover:text-brand-strong"
                                    >
                                        <Link href={item.href}>{item.title}</Link>
                                    </BreadcrumbLink>
                                ) : (
                                    <span className="max-w-[180px] truncate px-1 py-1 text-ink-subtle">
                                        {item.title}
                                    </span>
                                )}
                            </BreadcrumbItem>
                            {!isLast && (
                                <BreadcrumbSeparator className="px-0.5 text-ink-subtle/70 [&>svg]:size-3">
                                    <ChevronRight strokeWidth={1.75} />
                                </BreadcrumbSeparator>
                            )}
                        </Fragment>
                    );
                })}
            </BreadcrumbList>
        </Breadcrumb>
    );
}
