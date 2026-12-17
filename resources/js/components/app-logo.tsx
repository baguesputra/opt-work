import { usePage } from '@inertiajs/react';
import type { InertiaConfig } from '@inertiajs/core';
import AppLogoIcon from '@/components/app-logo-icon';
import { cn } from '@/lib/utils';

/**
 * Parses a brand string such as "WIS 2.0" into a base wordmark
 * (`head` / optional CamelCase `tail`) plus a trailing version pill (`2.0`).
 * All-caps acronyms like "WIS" stay intact instead of splitting on each capital.
 */
function parseBrand(name: string): {
    head: string;
    tail: string | null;
    version: string | null;
} {
    const trimmed = name.trim();
    const versionMatch = trimmed.match(/^(.*?)\s+(v?\d+(?:\.\d+)+)$/i);
    const base = (versionMatch ? versionMatch[1] : trimmed).trim();
    const version = versionMatch ? versionMatch[2] : null;

    const camelBoundary = base.search(/[a-z][A-Z]/);
    if (camelBoundary !== -1) {
        return {
            head: base.slice(0, camelBoundary + 1),
            tail: base.slice(camelBoundary + 1),
            version,
        };
    }

    return { head: base, tail: null, version };
}

type Props = {
    /**
     * `panel` sits on the dark navigation stratum (default shell),
     * `surface` on light/dark content surfaces (auth and marketing pages).
     */
    variant?: 'panel' | 'surface';
    /** Icon-only mark, used by the collapsed navigation rail. */
    compact?: boolean;
    /** Short tier chip rendered beside the wordmark (overrides auto-extracted version e.g. "2.0"). */
    badge?: string;
    /** Supporting line under the wordmark (e.g. "Work Information System"). */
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
    const trimmedName = (name ?? '').trim();
    const displayName =
        !trimmedName || /^(laravel|opti[-_\s]?works?)$/i.test(trimmedName)
            ? 'WIS 2.0'
            : trimmedName;
    const { head, tail, version } = parseBrand(displayName);
    const effectiveBadge = badge ?? version;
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
                                'truncate text-[15px] font-bold tracking-tight',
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
                        {effectiveBadge && (
                            <span
                                className={cn(
                                    'shrink-0 rounded-full border px-1.5 py-0.5 font-mono text-[10px] leading-none font-semibold tracking-tight tabular-nums',
                                    onPanel
                                        ? 'border-brand/40 bg-brand/20 text-[#F5B749]'
                                        : 'border-brand/25 bg-brand-soft text-brand-deep dark:text-brand-strong',
                                )}
                            >
                                {effectiveBadge}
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
