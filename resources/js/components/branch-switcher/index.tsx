import { router, usePage } from '@inertiajs/react';
import type { InertiaConfig } from '@inertiajs/core';
import { switchTenant } from '@/lib/tenant';
import type { TenantSummary } from '@/types/auth';
import {
    Building2,
    Check,
    ChevronDown,
    ChevronsUpDown,
    Lock,
    UserCog,
    ArrowLeftRight,
} from 'lucide-react';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
    SelectGroup,
    SelectLabel,
    SelectSeparator,
    SelectScrollUpButton,
    SelectScrollDownButton,
} from '@/components/ui/select';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { useReducedMotion } from '@/hooks/use-reduced-motion';

type BranchSwitcherTenant = TenantSummary & { code: string };

interface BranchSwitcherProps {
    variant?: 'header' | 'sidebar' | 'compact';
    className?: string;
}

const light = {
    surface: 'bg-card!',
    surfaceHover: 'hover:bg-slate-50/90! dark:hover:bg-slate-800/80!',
    surfaceOpen: 'data-[state=open]:bg-slate-50 dark:data-[state=open]:bg-slate-800/80',
    border: 'border-border',
    borderHover: 'hover:border-border-strong',
    borderOpen: 'data-[state=open]:border-brand/50',
    eyebrow: 'text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-subtle',
    title: 'text-sm font-semibold text-ink',
    subtitle: 'text-[11px] font-medium text-ink-muted',
    muted: 'text-ink-subtle',
};

export const BranchSwitcher = ({ variant = 'header', className }: BranchSwitcherProps) => {
    const { auth, tenants, tenant, impersonation, route } =
        usePage<InertiaConfig['sharedPageProps']>().props;

    const prefersReducedMotion = useReducedMotion();
    const canSwitch = Boolean(auth?.isSuperAdmin);

    if (!tenants.length) return null;

    const currentId = tenant?.id;
    const currentTenant = tenants.find((t) => t.id === currentId);
    const activeTenants = tenants.filter(
        (t): t is BranchSwitcherTenant => !!t.is_active && !!t.code,
    );
    const inactiveTenants = tenants.filter((t) => !t.is_active);

    const isImpersonating = impersonation?.active ?? false;
    const homeTenant = impersonation?.home_tenant_id
        ? tenants.find((t) => t.id === impersonation.home_tenant_id)
        : null;

    const eyebrowOf = (t: TenantSummary) => t.code ?? 'Cabang Aktif';

    const handleSwitch = (code: string) => {
        if (!canSwitch || !code || code === currentTenant?.code) return;

        switchTenant(code, route);
    };

    const base = prefersReducedMotion ? 0 : 200;

    if (!canSwitch) {
        const assignedTenant = currentTenant ?? activeTenants[0] ?? tenants[0];
        if (!assignedTenant) return null;

        if (variant === 'compact') {
            return (
                <div
                    className={cn(
                        'inline-flex h-8.5 max-w-[230px] items-center gap-1.5 rounded-lg border border-border bg-surface-raised/70 px-2.5 text-xs font-semibold text-ink select-none',
                        className,
                    )}
                    title={`Cabang: ${assignedTenant.name}`}
                    aria-label={`Cabang aktif: ${assignedTenant.name}`}
                >
                    <Building2 className="size-3.5 shrink-0 text-brand" aria-hidden="true" />
                    <span className="truncate">{assignedTenant.name}</span>
                </div>
            );
        }

        return (
            <div
                className={cn(
                    'flex w-full items-center gap-3 rounded-xl border border-border bg-card px-4 py-2.5 text-left shadow-xs select-none',
                    variant === 'sidebar' && 'py-4 sm:py-5',
                    className,
                )}
                aria-label={`Cabang aktif: ${assignedTenant.name}`}
            >
                <Building2 className="size-5 shrink-0 text-brand" aria-hidden="true" />
                <div className="flex min-w-0 flex-col items-start">
                    <span className={cn(light.eyebrow, 'truncate')}>
                        {eyebrowOf(assignedTenant)}
                    </span>
                    <span className={cn(light.title, 'max-w-full truncate')}>
                        {assignedTenant.name}
                    </span>
                </div>
            </div>
        );
    }

    if (variant === 'compact') {
        return (
            <div className={cn('flex items-center gap-2', className)}>
                {isImpersonating && homeTenant && (
                    <button
                        type="button"
                        onClick={() =>
                            router.post('/tenant/stop-impersonating', {}, { preserveScroll: true })
                        }
                        title={`Mode impersonasi aktif · kembali ke ${homeTenant.name}`}
                        className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 text-[11px] font-semibold text-amber-800 transition-colors hover:bg-amber-100"
                    >
                        <UserCog className="size-3.5" aria-hidden="true" />
                        <span className="hidden xl:inline">Impersonasi</span>
                        <ArrowLeftRight className="size-3" aria-hidden="true" />
                    </button>
                )}

                <DropdownMenu modal={false}>
                    <DropdownMenuTrigger asChild>
                        <button
                            type="button"
                            aria-label="Pilih cabang aktif"
                            className="group inline-flex h-8.5 max-w-[230px] cursor-pointer items-center gap-2 rounded-lg border border-border bg-card px-2.5 text-left text-xs font-medium text-ink shadow-2xs transition-[color,background-color,border-color] duration-150 hover:border-border-strong hover:bg-slate-50 data-[state=open]:border-brand/50 data-[state=open]:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/25 dark:hover:bg-slate-800/70 dark:data-[state=open]:bg-slate-800/70"
                        >
                            {currentTenant ? (
                                <span className="flex min-w-0 items-center gap-1.5">
                                    <Building2
                                        className="size-3.5 shrink-0 text-brand"
                                        aria-hidden="true"
                                    />
                                    <span className="truncate font-semibold text-ink">
                                        {currentTenant.name}
                                    </span>
                                </span>
                            ) : (
                                <span className="flex items-center gap-1.5 text-ink-subtle">
                                    <Building2 className="size-3.5 shrink-0" aria-hidden="true" />
                                    <span className="truncate">Pilih cabang…</span>
                                </span>
                            )}
                            <ChevronDown
                                className="ml-0.5 size-3.5 shrink-0 text-ink-subtle transition-transform duration-150 group-data-[state=open]:rotate-180"
                                aria-hidden="true"
                            />
                        </button>
                    </DropdownMenuTrigger>

                    <DropdownMenuContent
                        align="end"
                        sideOffset={6}
                        className="w-64 rounded-xl border border-border bg-popover p-1.5 text-popover-foreground shadow-popover"
                    >
                        <DropdownMenuLabel className={cn(light.eyebrow, 'px-2.5 pt-1.5 pb-1')}>
                            Cabang / Unit Operasi
                        </DropdownMenuLabel>
                        {activeTenants.map((t) => {
                            const isSelected = t.id === currentId;
                            return (
                                <DropdownMenuItem
                                    key={t.id}
                                    onSelect={() => handleSwitch(t.code)}
                                    className={cn(
                                        'flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 transition-colors duration-100',
                                        isSelected
                                            ? 'bg-brand-soft text-brand-deep focus:bg-brand-soft dark:text-brand-strong'
                                            : 'hover:bg-slate-100 focus:bg-slate-100 dark:hover:bg-slate-800',
                                    )}
                                >
                                    <span
                                        className={cn(
                                            'flex size-7 shrink-0 items-center justify-center rounded-md border',
                                            isSelected
                                                ? 'border-brand/30 bg-brand/10 text-brand'
                                                : 'border-border bg-card text-ink-subtle',
                                        )}
                                    >
                                        <Building2 className="size-3.5" aria-hidden="true" />
                                    </span>
                                    <span className="flex min-w-0 flex-1 flex-col items-start">
                                        <span
                                            className={cn(
                                                'w-full truncate text-xs font-semibold',
                                                isSelected
                                                    ? 'text-brand-deep dark:text-brand-strong'
                                                    : 'text-ink',
                                            )}
                                        >
                                            {t.name}
                                        </span>
                                        <span className="truncate font-mono text-[10px] uppercase tracking-wider text-ink-subtle">
                                            {eyebrowOf(t)}
                                        </span>
                                    </span>
                                    {isSelected && (
                                        <span className="flex size-4.5 shrink-0 items-center justify-center rounded-full bg-brand text-white">
                                            <Check className="size-2.5" strokeWidth={3} aria-hidden="true" />
                                        </span>
                                    )}
                                </DropdownMenuItem>
                            );
                        })}

                        {inactiveTenants.length > 0 && (
                            <>
                                <DropdownMenuSeparator className="my-1.5" />
                                <DropdownMenuLabel className={cn(light.eyebrow, 'px-2.5 pt-1 pb-1')}>
                                    Nonaktif
                                </DropdownMenuLabel>
                                {inactiveTenants.map((t) => (
                                    <DropdownMenuItem
                                        key={t.id}
                                        disabled
                                        className="flex cursor-not-allowed items-center gap-2.5 rounded-lg px-2.5 py-2 opacity-50"
                                    >
                                        <Lock className="size-3.5 shrink-0 text-ink-subtle" />
                                        <span className="truncate text-xs line-through">
                                            {t.name}
                                        </span>
                                    </DropdownMenuItem>
                                ))}
                            </>
                        )}
                    </DropdownMenuContent>
                </DropdownMenu>
            </div>
        );
    }

    return (
        <div className="w-full space-y-2">
            {isImpersonating && homeTenant && (
                <div
                    className="flex items-center gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5"
                    style={{ transition: `all ${base}ms cubic-bezier(0.2,0,0,1)` }}
                >
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-200">
                        <UserCog className="size-3.5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                        <p className="text-[11px] font-semibold text-amber-800">Mode Impersonasi Aktif</p>
                        <p className="truncate text-[10px] text-amber-700/70">
                            Cabang asal: <span className="font-medium text-amber-800">{homeTenant.name}</span>
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={() => router.post('/tenant/stop-impersonating', {}, { preserveScroll: true })}
                        className="flex shrink-0 items-center gap-1 rounded-lg bg-amber-50 px-2 py-1 text-[10px] font-semibold text-amber-800 ring-1 ring-inset ring-amber-200 transition-colors hover:bg-amber-100 hover:text-amber-900"
                    >
                        <ArrowLeftRight className="size-3" aria-hidden="true" />
                        Kembali
                    </button>
                </div>
            )}

            <Select value={currentTenant?.code ?? ''} onValueChange={handleSwitch}>
                <SelectTrigger
                    className={cn(
                        'group h-auto w-full text-left',
                        light.surface,
                        light.border,
                        light.surfaceHover,
                        light.borderHover,
                        light.surfaceOpen,
                        light.borderOpen,
                        'rounded-xl px-4 shadow-xs',
                        'transition-all duration-200 ease-standard',
                        'focus-visible:border-brand/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/25',
                        variant === 'sidebar' ? 'py-4 sm:py-5' : 'py-2.5',
                        '[&>span]:line-clamp-none',
                        '[&>svg:last-of-type]:hidden',
                        className,
                    )}
                    aria-label="Pilih cabang aktif"
                >
                    <SelectValue
                        placeholder={
                            <span className="flex w-full items-center gap-3">
                                <Building2 className="size-5 shrink-0 text-ink-subtle" aria-hidden="true" />
                                <span className="flex min-w-0 flex-col items-start">
                                    <span className={light.eyebrow}>Cabang Aktif</span>
                                    <span className="truncate text-sm font-bold text-ink-subtle">
                                        Pilih cabang…
                                    </span>
                                </span>
                            </span>
                        }
                    >
                        {currentTenant && (
                            <span className="flex w-full items-center gap-3">
                                <Building2
                                    className="size-5 shrink-0 text-brand transition-colors duration-200 group-hover:text-brand-hover"
                                    aria-hidden="true"
                                />
                                <span className="flex min-w-0 flex-col items-start">
                                    <span className={cn(light.eyebrow, 'truncate')}>
                                        {eyebrowOf(currentTenant)}
                                    </span>
                                    <span className={cn(light.title, 'max-w-full truncate')}>
                                        {currentTenant.name}
                                    </span>
                                </span>
                            </span>
                        )}
                    </SelectValue>

                    <ChevronsUpDown
                        className="ml-auto size-4 shrink-0 text-ink-subtle transition-colors duration-200 group-hover:text-ink-muted"
                        aria-hidden="true"
                    />
                </SelectTrigger>

                <SelectContent
                    className={cn(
                        'w-content overflow-hidden rounded-lg p-1.5',
                        light.surface,
                        light.border,
                        'text-ink shadow-popover',
                        'animate-in fade-in-0 zoom-in-95 duration-150',
                        'data-[side=bottom]:slide-in-from-top-2 data-[side=top]:slide-in-from-bottom-2',
                    )}
                    position="popper"
                    sideOffset={5}
                >
                    <SelectScrollUpButton className="flex cursor-default items-center justify-center py-1 text-ink-subtle">
                        <ChevronDown className="size-3.5 rotate-180" aria-hidden="true" />
                    </SelectScrollUpButton>

                    <SelectGroup>
                        <SelectLabel className={cn(light.eyebrow, 'px-2.5 pb-1.5 pt-2')}>
                            Cabang Aktif
                        </SelectLabel>

                        {activeTenants.map((t) => {
                            const isSelected = t.id === currentId;
                            return (
                                <SelectItem
                                    key={t.id}
                                    value={t.code}
                                    className={cn(
                                        'flex cursor-pointer items-center rounded-xl px-2.5 py-2 outline-none transition-colors duration-150',
                                        'focus:bg-surface-sunken data-[highlighted]:bg-surface-sunken',
                                        isSelected ? 'bg-brand-soft text-brand' : 'hover:bg-surface-raised',
                                        'data-[disabled]:pointer-events-none data-[disabled]:opacity-40',
                                        '[&>span.absolute]:hidden',
                                        '[&>span:not(.absolute)]:min-w-0 [&>span:not(.absolute)]:flex-1',
                                    )}
                                >
                                    <span className="flex w-full items-center gap-3">
                                        <span
                                            className={cn(
                                                'flex size-8 shrink-0 items-center justify-center rounded-lg border transition-colors duration-150',
                                                isSelected
                                                    ? 'border-brand/30 bg-brand/10 text-brand'
                                                    : 'border-border bg-card text-ink-subtle',
                                            )}
                                        >
                                            <Building2 className="size-4" aria-hidden="true" />
                                        </span>

                                        <span className="flex min-w-0 flex-1 flex-col items-start">
                                            <span
                                                className={cn(
                                                    'w-full truncate text-sm font-semibold',
                                                    isSelected ? 'text-brand' : 'text-ink',
                                                )}
                                            >
                                                {t.name}
                                            </span>
                                            <span className="truncate text-[10px] font-medium uppercase tracking-[0.16em] text-ink-subtle">
                                                {eyebrowOf(t)}
                                            </span>
                                        </span>

                                        {isSelected && (
                                            <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-brand text-white">
                                                <Check className="size-3" strokeWidth={3} aria-hidden="true" />
                                            </span>
                                        )}
                                    </span>
                                </SelectItem>
                            );
                        })}

                        {inactiveTenants.length > 0 && (
                            <>
                                <SelectSeparator className="my-1.5" />

                                <SelectLabel className={cn(light.eyebrow, 'px-2.5 pb-1.5 pt-1')}>
                                    Tidak Aktif
                                </SelectLabel>

                                {inactiveTenants.map((t) => (
                                    <SelectItem
                                        key={t.id}
                                        value={t.code ?? t.id}
                                        disabled
                                        className={cn(
                                            'flex cursor-not-allowed items-center rounded-lg px-2.5 py-2 outline-none',
                                            'data-[disabled]:pointer-events-none data-[disabled]:opacity-45',
                                            '[&>span.absolute]:hidden',
                                            '[&>span:not(.absolute)]:min-w-0 [&>span:not(.absolute)]:flex-1',
                                        )}
                                    >
                                        <span className="flex w-full items-center gap-3">
                                            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-border bg-card text-ink-subtle">
                                                <Lock className="size-3.5" aria-hidden="true" />
                                            </span>

                                            <span className="flex min-w-0 flex-1 flex-col items-start">
                                                <span className="w-full truncate text-sm font-semibold text-ink-subtle line-through">
                                                    {t.name}
                                                </span>
                                                <span className="truncate text-[10px] font-medium uppercase tracking-[0.16em] text-ink-subtle">
                                                    {eyebrowOf(t)}
                                                </span>
                                            </span>

                                            <span className="shrink-0 rounded-md bg-surface-sunken px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-ink-subtle ring-1 ring-inset ring-border">
                                                Nonaktif
                                            </span>
                                        </span>
                                    </SelectItem>
                                ))}
                            </>
                        )}
                    </SelectGroup>

                    <SelectScrollDownButton className="flex cursor-default items-center justify-center py-1 text-ink-subtle">
                        <ChevronDown className="size-3.5" aria-hidden="true" />
                    </SelectScrollDownButton>
                </SelectContent>
            </Select>
        </div>
    );
};
