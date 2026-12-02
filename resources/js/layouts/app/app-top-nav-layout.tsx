import { AppTopNavbar } from '@/components/app-top-navbar';
import { BottomNav } from '@/components/bottom-nav';
import { Breadcrumbs } from '@/components/breadcrumbs';
import { PageHeader } from '@/components/page-header';
import type { AppLayoutProps } from '@/types';

/**
 * Enterprise WIS Global Shell — 2-Tier Top Navigation Bar (NO Sidebar).
 *
 * Maximizes 100% horizontal viewport real estate for data-dense Work Order tables,
 * live operational feeds, and analytics while preserving PageHeader & Breadcrumbs
 * on sub-pages and mobile BottomNav on phones (<768px).
 */
export default function AppTopNavLayout({
    children,
    breadcrumbs = [],
    title,
    description,
    greeting,
    actions,
}: AppLayoutProps) {
    const hasHeading = Boolean(title || description || greeting || actions);
    const showBreadcrumbs = breadcrumbs.length > 1;

    return (
        <div className="flex min-h-svh w-full flex-col bg-background text-foreground">
            <AppTopNavbar />

            <main className="flex w-full flex-1 flex-col px-4 pt-5 pb-24 sm:px-6 sm:pt-6 lg:px-8 lg:pb-12">
                <div className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col gap-5">
                    {showBreadcrumbs && (
                        <div className="-mb-2">
                            <Breadcrumbs breadcrumbs={breadcrumbs} />
                        </div>
                    )}

                    {hasHeading && (
                        <PageHeader
                            title={title}
                            description={description}
                            greeting={greeting}
                            actions={actions}
                        />
                    )}

                    <div className="min-w-0 flex-1">{children}</div>
                </div>
            </main>

            <BottomNav />
        </div>
    );
}
