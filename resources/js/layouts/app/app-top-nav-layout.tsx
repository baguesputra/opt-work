import { AppTopNavbar } from '@/components/app-top-navbar';
import { BottomNav } from '@/components/bottom-nav';
import { PageHeader } from '@/components/page-header';
import type { AppLayoutProps } from '@/types';

/**
 * Enterprise WIS Global Shell — Procore Heavy-Ops Pilot.
 *
 * Maximizes 100% horizontal viewport real estate with a dark #0F172A command bar,
 * crisp white module tabs, compact white PageHeader sub-band inside an independent
 * desktop `<main scroll-region>` over cool #F3F4F6 canvas, and BottomNav on phones (<768px).
 */
export default function AppTopNavLayout({
    children,
    breadcrumbs = [],
    title,
    description,
    greeting,
    actions,
}: AppLayoutProps) {
    const hasHeaderBand = Boolean(
        title || description || greeting || actions || breadcrumbs.length > 0,
    );

    return (
        <div className="flex min-h-svh w-full flex-col bg-background text-foreground md:h-dvh md:overflow-hidden print:h-auto print:min-h-0 print:overflow-visible print:bg-white">
            <div className="print:hidden">
                <AppTopNavbar />
            </div>

            <main
                scroll-region=""
                className="flex w-full flex-1 flex-col md:min-h-0 md:overflow-y-auto md:scroll-pt-6 md:[scrollbar-gutter:stable] print:overflow-visible"
            >
                {hasHeaderBand && (
                    <div className="w-full border-b border-border bg-card print:hidden">
                        <div className="mx-auto w-full max-w-[1600px] px-4 py-2.5 sm:px-6 lg:px-8">
                            <PageHeader
                                breadcrumbs={breadcrumbs}
                                title={title}
                                description={description}
                                greeting={greeting}
                                actions={actions}
                            />
                        </div>
                    </div>
                )}

                <div className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col px-4 pt-3.5 pb-24 sm:px-6 lg:px-8 lg:pb-12 print:max-w-none print:p-0">
                    <div className="min-w-0 flex-1">{children}</div>
                </div>
            </main>

            <div className="print:hidden">
                <BottomNav />
            </div>
        </div>
    );
}
