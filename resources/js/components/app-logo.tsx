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
            {onPanel ? (
                <span className="flex h-8.5 shrink-0 items-center justify-center rounded-md bg-white px-1.5 py-0.5 shadow-xs ring-1 ring-white/20">
                    <AppLogoIcon className="h-6.5 w-auto" />
                </span>
            ) : (
                <AppLogoIcon className="h-7 w-auto shrink-0" />
            )}
            {!compact && (
                <span className="flex min-w-0 flex-col leading-tight">
                    <span className="flex min-w-0 items-center gap-1.5">
                        <span
                            data-slot="app-logo-wordmark"
                            className={cn(
                                'truncate text-[15px] font-semibold tracking-tight',
                                onPanel ? 'text-panel-ink' : 'text-ink',
                            )}
                        >
                            {head}
                            {tail && (
                                <span
                                    className={
                                        onPanel
                                            ? 'font-normal text-slate-300'
                                            : 'text-primary'
                                    }
                                >
                                    {tail}
                                </span>
                            )}
                        </span>
                        {badge && (
                            <span
                                className={cn(
                                    'shrink-0 rounded-md border px-1.5 py-0.5 text-[0.5625rem] leading-none font-semibold tracking-wide',
                                    onPanel
                                        ? 'border-brand/40 bg-brand/20 text-[#F5B749]'
                                        : 'border-brand/25 bg-brand-soft text-brand-strong',
                                )}
                            >
                                {badge}
                            </span>
                        )}
                    </span>
                    {subtitle && (
                        <span
                            className={cn(
                                'truncate text-[11px] font-normal',
                                onPanel
                                    ? 'text-panel-ink-muted'
                                    : 'text-ink-subtle',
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
