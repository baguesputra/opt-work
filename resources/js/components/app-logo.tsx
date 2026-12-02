import { usePage } from '@inertiajs/react';
import type { InertiaConfig } from '@inertiajs/core';
import AppLogoIcon from '@/components/app-logo-icon';
import { cn } from '@/lib/utils';

/**
 * Splits a CamelCase brand name ("OptiWorks") into ["Opti", "Works"] for
 * the two-tone wordmark. Falls back to a single tone when the name has
 * fewer than two capitals.
 */
function splitBrand(name: string): [string, string | null] {
    const capitals = [...name].reduce<number[]>(
        (acc, ch, i) => (/[A-Z]/.test(ch) ? [...acc, i] : acc),
        [],
    );

    if (capitals.length >= 2) {
        return [name.slice(0, capitals[1]), name.slice(capitals[1])];
    }

    return [name, null];
}

type Props = {
    /**
     * `panel` sits on the dark navigation stratum (default shell),
     * `surface` on light/dark content surfaces (auth and marketing pages).
     */
    variant?: 'panel' | 'surface';
    /** Icon-only mark, used by the collapsed navigation rail. */
    compact?: boolean;
    /** Short tier chip rendered beside the wordmark (e.g. "PRO"). */
    badge?: string;
    /** Supporting line under the wordmark (e.g. "Enterprise Operations"). */
    subtitle?: string;
    className?: string;
};

export default function AppLogo({
    variant = 'surface',
    compact = false,
    badge,
    subtitle,
    className,
}: Props) {
    const { name } = usePage<InertiaConfig['sharedPageProps']>().props;
    const displayName =
        !name || name.trim().toLowerCase() === 'laravel' ? 'Opti Works' : name;
    const [head, tail] = splitBrand(displayName);
    const onPanel = variant === 'panel';

    return (
        <span
            data-slot="app-logo"
            className={cn('flex min-w-0 items-center gap-2.5', className)}
        >
            <span
                className={cn(
                    'flex h-9 shrink-0 items-center justify-center rounded-lg px-1.5 py-0.5',
                    onPanel
                        ? 'bg-white shadow-xs ring-1 ring-white/20'
                        : 'bg-white ring-1 ring-border/70 dark:bg-white/95',
                )}
            >
                <AppLogoIcon className="h-7 w-auto" />
            </span>
            {!compact && (
                <span className="flex min-w-0 flex-col leading-tight">
                    <span className="flex min-w-0 items-center gap-1.5">
                        <span
                            data-slot="app-logo-wordmark"
                            className={cn(
                                'truncate text-[15px] font-bold tracking-tight',
                                onPanel ? 'text-panel-ink' : 'text-ink',
                            )}
                        >
                            {head}
                            {tail && (
                                <span
                                    className={
                                        onPanel
                                            ? 'text-[#60A5FA]'
                                            : 'text-[#1E3A8A] dark:text-[#60A5FA]'
                                    }
                                >
                                    {tail}
                                </span>
                            )}
                        </span>
                        {badge && (
                            <span
                                className={cn(
                                    'shrink-0 rounded-md border px-1.5 py-0.5 text-[0.5625rem] leading-none font-bold tracking-wide',
                                    onPanel
                                        ? 'border-[#60A5FA]/30 bg-[#3B82F6]/20 text-[#93C5FD]'
                                        : 'border-[#2563EB]/25 bg-[#EFF6FF] text-[#1E40AF] dark:bg-[#2563EB]/20 dark:text-[#93C5FD]',
                                )}
                            >
                                {badge}
                            </span>
                        )}
                    </span>
                    {subtitle && (
                        <span
                            className={cn(
                                'truncate text-xs font-medium',
                                onPanel
                                    ? 'text-panel-ink-muted'
                                    : 'text-ink-muted',
                            )}
                        >
                            {subtitle}
                        </span>
                    )}
                </span>
            )}
        </span>
    );
}
