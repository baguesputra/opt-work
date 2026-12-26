import type { InertiaConfig } from '@inertiajs/core';
import { Link, usePage } from '@inertiajs/react';
import { FileClock, Hourglass, PauseCircle } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import {
    approvals as workOrdersApprovals,
    extendApprovals as workOrdersExtendApprovals,
} from '@/routes/work-orders';

export function ApprovalTabsHeader({
    activeTab,
    meta,
    className,
}: {
    activeTab: 'requests' | 'extends' | 'holds';
    meta?: ReactNode;
    className?: string;
}) {
    const { activeTenant, auth, navCounts } =
        usePage<InertiaConfig['sharedPageProps']>().props;

    if (!activeTenant) {
        return null;
    }

    const can = auth?.can;
    const isSuperAdmin = Boolean(auth?.isSuperAdmin);
    const canApproveRequests =
        Boolean(can?.['work-order.approve-request']) ||
        Boolean(navCounts?.canApproveRequests) ||
        isSuperAdmin;
    const canDecideExtends =
        Boolean(can?.['work-order.extend-approve']) ||
        Boolean(can?.['work-planning.approve']) ||
        isSuperAdmin;
    const canDecideHolds = Boolean(navCounts?.canDecideHolds) || isSuperAdmin;

    const pendingApprovals = navCounts?.pendingApprovals ?? 0;
    const pendingExtends = navCounts?.pendingExtends ?? 0;
    const pendingHoldApprovals = navCounts?.pendingHoldApprovals ?? 0;

    return (
        <div
            className={cn(
                'flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-border',
                className,
            )}
        >
            <nav
                aria-label="Kategori persetujuan"
                className="flex items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
                {(canApproveRequests || activeTab === 'requests') && (
                    <Link
                        href={workOrdersApprovals({ tenant: activeTenant })}
                        prefetch
                        aria-current={activeTab === 'requests' ? 'page' : undefined}
                        className={cn(
                            'relative inline-flex shrink-0 items-center gap-1.5 px-3 py-2.5 text-xs whitespace-nowrap transition-colors',
                            activeTab === 'requests'
                                ? 'font-semibold text-ink'
                                : 'font-medium text-ink-muted hover:text-ink',
                        )}
                    >
                        <FileClock
                            aria-hidden="true"
                            className={cn(
                                'size-3.5 shrink-0',
                                activeTab === 'requests'
                                    ? 'text-brand'
                                    : 'text-ink-subtle',
                            )}
                        />
                        <span>Pengajuan WO</span>
                        {pendingApprovals > 0 && (
                            <span className="rounded-full bg-danger-subtle px-1.5 py-0.5 font-mono text-[10px] leading-none font-semibold text-danger tabular-nums">
                                {pendingApprovals > 99 ? '99+' : pendingApprovals}
                            </span>
                        )}
                        {activeTab === 'requests' && (
                            <span
                                aria-hidden="true"
                                className="absolute inset-x-0 -bottom-px h-[2.5px] bg-brand"
                            />
                        )}
                    </Link>
                )}

                {(canDecideExtends || activeTab === 'extends') && (
                    <Link
                        href={workOrdersExtendApprovals({ tenant: activeTenant })}
                        prefetch
                        aria-current={activeTab === 'extends' ? 'page' : undefined}
                        className={cn(
                            'relative inline-flex shrink-0 items-center gap-1.5 px-3 py-2.5 text-xs whitespace-nowrap transition-colors',
                            activeTab === 'extends'
                                ? 'font-semibold text-ink'
                                : 'font-medium text-ink-muted hover:text-ink',
                        )}
                    >
                        <Hourglass
                            aria-hidden="true"
                            className={cn(
                                'size-3.5 shrink-0',
                                activeTab === 'extends'
                                    ? 'text-brand'
                                    : 'text-ink-subtle',
                            )}
                        />
                        <span>Perpanjangan Tenggat</span>
                        {pendingExtends > 0 && (
                            <span className="rounded-full bg-danger-subtle px-1.5 py-0.5 font-mono text-[10px] leading-none font-semibold text-danger tabular-nums">
                                {pendingExtends > 99 ? '99+' : pendingExtends}
                            </span>
                        )}
                        {activeTab === 'extends' && (
                            <span
                                aria-hidden="true"
                                className="absolute inset-x-0 -bottom-px h-[2.5px] bg-brand"
                            />
                        )}
                    </Link>
                )}

                {(canDecideHolds || activeTab === 'holds') && (
                    <Link
                        href={`/${activeTenant}/work-orders/hold-approvals`}
                        prefetch
                        aria-current={activeTab === 'holds' ? 'page' : undefined}
                        className={cn(
                            'relative inline-flex shrink-0 items-center gap-1.5 px-3 py-2.5 text-xs whitespace-nowrap transition-colors',
                            activeTab === 'holds'
                                ? 'font-semibold text-ink'
                                : 'font-medium text-ink-muted hover:text-ink',
                        )}
                    >
                        <PauseCircle
                            aria-hidden="true"
                            className={cn(
                                'size-3.5 shrink-0',
                                activeTab === 'holds'
                                    ? 'text-brand'
                                    : 'text-ink-subtle',
                            )}
                        />
                        <span>Persetujuan Kendala</span>
                        {pendingHoldApprovals > 0 && (
                            <span className="rounded-full bg-danger-subtle px-1.5 py-0.5 font-mono text-[10px] leading-none font-semibold text-danger tabular-nums">
                                {pendingHoldApprovals > 99 ? '99+' : pendingHoldApprovals}
                            </span>
                        )}
                        {activeTab === 'holds' && (
                            <span
                                aria-hidden="true"
                                className="absolute inset-x-0 -bottom-px h-[2.5px] bg-brand"
                            />
                        )}
                    </Link>
                )}
            </nav>

            {meta && (
                <div className="flex flex-wrap items-center gap-2 py-1.5 text-[11px] text-ink-muted">
                    {meta}
                </div>
            )}
        </div>
    );
}
