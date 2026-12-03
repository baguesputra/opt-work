import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

export type RegistryStat = {
    label: string;
    value: number;
    icon: LucideIcon;
    /** `warning` lights the numeral in amber — use it for a real exception. */
    tone?: 'default' | 'warning';
};

/**
 * Corporate light KPI strip at the top of Master Data pages, aligned with the
 * Enterprise WIS Dashboard & Top Navbar design language.
 */
export function RegistryBand({
    stats,
    label,
}: {
    stats: RegistryStat[];
    label: string;
}) {
    return (
        <section
            aria-label={label}
            className="overflow-hidden rounded-xl border border-border bg-card shadow-card"
        >
            <div
                aria-hidden="true"
                className="h-[2px] w-full bg-gradient-to-r from-[#1E3A8A] via-[#2563EB] to-[#60A5FA]"
            />

            <dl className="grid grid-cols-1 divide-y divide-border sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                {stats.map((stat) => {
                    const Icon = stat.icon;
                    const isWarning = stat.tone === 'warning';

                    return (
                        <div
                            key={stat.label}
                            className="min-w-0 px-4 py-3.5 sm:px-5 sm:py-4"
                        >
                            <dt className="flex items-center gap-2 text-[11px] font-semibold tracking-[0.06em] text-ink-subtle uppercase">
                                <span
                                    aria-hidden="true"
                                    className={cn(
                                        'flex size-6 shrink-0 items-center justify-center rounded-md',
                                        isWarning
                                            ? 'bg-warning-subtle text-warning'
                                            : 'bg-brand-soft text-brand',
                                    )}
                                >
                                    <Icon className="size-3.5" />
                                </span>
                                <span className="truncate">{stat.label}</span>
                            </dt>
                            <dd
                                className={cn(
                                    'mt-2 text-2xl leading-none font-bold tracking-tight tabular-nums sm:text-[1.75rem]',
                                    isWarning
                                        ? 'text-warning dark:text-amber-400'
                                        : 'text-ink',
                                )}
                            >
                                {stat.value.toLocaleString('id-ID')}
                            </dd>
                        </div>
                    );
                })}
            </dl>
        </section>
    );
}
