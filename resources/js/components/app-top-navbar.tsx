import { Link, usePage } from '@inertiajs/react';
import type { InertiaConfig } from '@inertiajs/core';
import {
    BriefcaseBusiness,
    Building2,
    CalendarCheck2,
    ChevronDown,
    ClipboardList,
    FileClock,
    HelpCircle,
    Hourglass,
    Inbox,
    LayoutDashboard,
    ListChecks,
    ListTree,
    Network,
    Plus,
    Search,
    Settings,
    Users,
    Wrench,
    type LucideIcon,
} from 'lucide-react';
import { useState } from 'react';
import AppLogo from '@/components/app-logo';
import { BranchSwitcher } from '@/components/branch-switcher';
import { CommandPalette } from '@/components/command-palette';
import { NotificationPopover } from '@/components/notification-popover';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { UserMenuContent } from '@/components/user-menu-content';
import { useCurrentUrl } from '@/hooks/use-current-url';
import { useInitials } from '@/hooks/use-initials';
import { cn, toUrl } from '@/lib/utils';
import { dashboard } from '@/routes';
import {
    index as dailyWorkIndex,
    team as dailyWorkTeam,
    templates as dailyWorkTemplates,
} from '@/routes/daily-work';
import departments from '@/routes/departments';
import divisions from '@/routes/divisions';
import employees from '@/routes/employees';
import { index as permissionsIndex } from '@/routes/permissions';
import positions, { tree as positionsTreeIndex } from '@/routes/positions';
import { index as rolesIndex } from '@/routes/roles';
import tenants from '@/routes/tenants';
import { index as whatsappIndex } from '@/routes/whatsapp';
import { index as workTypesIndex } from '@/routes/work-types';
import {
    approvals as workOrdersApprovals,
    create as workOrdersCreate,
    extendApprovals as workOrdersExtendApprovals,
    index as workOrdersIndex,
    my as workOrdersMy,
} from '@/routes/work-orders';
import type { NavItem } from '@/types';

const ROLE_LABELS: Record<string, string> = {
    super_admin: 'Super Admin',
    admin_tenant: 'Admin Cabang',
    general_manager: 'General Manager',
    deputy_general_manager: 'Deputy GM',
    hod: 'Kepala Departemen',
    staf_admin_dept: 'Staf Admin Dept',
    team_leader: 'Team Leader',
    karyawan: 'Karyawan',
    field_staff: 'Staf Lapangan',
    viewer: 'Pengawas',
    guest: 'Akun Baru',
};

function primaryRoleLabel(roles?: string[], isSuperAdmin?: boolean): string {
    if (isSuperAdmin) return 'Super Admin';
    const first = roles?.[0];
    if (!first) return 'Pengguna';
    return ROLE_LABELS[first] ?? first.replaceAll('_', ' ');
}

type DropdownEntry = {
    title: string;
    description?: string;
    href: NonNullable<NavItem['href']>;
    icon: LucideIcon;
    badge?: number;
};

function TopNavLink({
    href,
    icon: Icon,
    label,
    badge,
    exact = false,
    isActiveOverride,
}: {
    href: NonNullable<NavItem['href']>;
    icon: LucideIcon;
    label: string;
    badge?: number;
    exact?: boolean;
    isActiveOverride?: boolean;
}) {
    const { isCurrentUrl, isCurrentOrParentUrl } = useCurrentUrl();
    const active =
        isActiveOverride !== undefined
            ? isActiveOverride
            : exact
              ? isCurrentUrl(href)
              : isCurrentOrParentUrl(href);

    return (
        <Link
            href={href}
            prefetch
            aria-current={active ? 'page' : undefined}
            className={cn(
                'relative inline-flex h-11 shrink-0 items-center gap-1.5 px-2.5 text-[13px] whitespace-nowrap transition-colors duration-150',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 rounded-md',
                active
                    ? 'font-semibold text-ink'
                    : 'font-normal text-ink-muted hover:text-ink',
            )}
        >
            <Icon
                strokeWidth={1.75}
                aria-hidden="true"
                className={cn(
                    'size-4 shrink-0 transition-colors duration-150',
                    active ? 'text-brand' : 'text-ink-subtle',
                )}
            />
            <span>{label}</span>
            {typeof badge === 'number' && badge > 0 && (
                <span
                    className={cn(
                        'ml-0.5 inline-flex min-w-[20px] items-center justify-center rounded-full px-1.5 py-0.5 font-mono text-[11px] leading-none font-medium tabular-nums',
                        active
                            ? 'bg-brand-soft text-brand-strong'
                            : 'bg-muted text-ink-muted',
                    )}
                >
                    {badge > 999 ? '999+' : badge}
                </span>
            )}
            {active && (
                <span
                    aria-hidden="true"
                    className="absolute inset-x-1 bottom-0 h-[2.5px] bg-brand"
                />
            )}
        </Link>
    );
}

function isDropdownEntryActive(
    entry: DropdownEntry,
    rawPageUrl: string,
    isCurrentOrParentUrl: (url: NonNullable<NavItem['href']>) => boolean,
): boolean {
    const targetUrl = new URL(toUrl(entry.href), 'http://localhost');
    const currentParsed = new URL(rawPageUrl, 'http://localhost');
    const targetTab = targetUrl.searchParams.get('tab');

    if (targetTab) {
        return (
            currentParsed.pathname === targetUrl.pathname &&
            currentParsed.searchParams.get('tab') === targetTab
        );
    }

    if (targetUrl.pathname.endsWith('/daily-work')) {
        return currentParsed.pathname === targetUrl.pathname;
    }

    if (targetUrl.pathname.endsWith('/daily-work/team')) {
        return (
            currentParsed.pathname === targetUrl.pathname &&
            currentParsed.searchParams.get('tab') !== 'verification'
        );
    }

    return isCurrentOrParentUrl(entry.href);
}

function TopNavDropdown({
    icon: Icon,
    label,
    items,
    badge,
}: {
    icon: LucideIcon;
    label: string;
    items: DropdownEntry[];
    badge?: number;
}) {
    const { url: rawPageUrl } = usePage();
    const { isCurrentOrParentUrl } = useCurrentUrl();
    const active = items.some((item) =>
        isCurrentOrParentUrl(toUrl(item.href).split('?')[0]),
    );

    if (items.length === 0) return null;

    return (
        <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
                <button
                    type="button"
                    className={cn(
                        'group relative inline-flex h-11 shrink-0 cursor-pointer items-center gap-1.5 px-2.5 text-[13px] whitespace-nowrap transition-colors duration-150',
                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 rounded-md',
                        'data-[state=open]:bg-accent data-[state=open]:text-ink',
                        active
                            ? 'font-semibold text-ink'
                            : 'font-normal text-ink-muted hover:text-ink',
                    )}
                >
                    <Icon
                        strokeWidth={1.75}
                        aria-hidden="true"
                        className={cn(
                            'size-4 shrink-0 transition-colors duration-150',
                            active ? 'text-brand' : 'text-ink-subtle group-data-[state=open]:text-ink',
                        )}
                    />
                    <span>{label}</span>
                    {typeof badge === 'number' && badge > 0 && (
                        <span className="ml-0.5 inline-flex min-w-[20px] items-center justify-center rounded-full bg-danger-subtle px-1.5 py-0.5 font-mono text-[11px] leading-none font-medium text-danger tabular-nums">
                            {badge > 99 ? '99+' : badge}
                        </span>
                    )}
                    <ChevronDown
                        className="size-3.5 text-ink-subtle transition-transform duration-150 group-data-[state=open]:rotate-180"
                        aria-hidden="true"
                    />
                    {active && (
                        <span
                            aria-hidden="true"
                            className="absolute inset-x-1 bottom-0 h-[2.5px] bg-brand"
                        />
                    )}
                </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
                align="start"
                sideOffset={4}
                className="w-60 rounded-xl border border-border bg-popover p-1.5 shadow-popover"
            >
                {items.map((item) => {
                    const ItemIcon = item.icon;
                    const itemActive = isDropdownEntryActive(
                        item,
                        rawPageUrl,
                        isCurrentOrParentUrl,
                    );

                    return (
                        <DropdownMenuItem key={toUrl(item.href)} asChild>
                            <Link
                                href={item.href}
                                prefetch
                                className={cn(
                                    'flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition-colors',
                                    itemActive
                                        ? 'bg-brand-soft font-semibold text-brand-deep dark:text-brand-strong'
                                        : 'text-ink hover:bg-surface-sunken',
                                )}
                            >
                                <ItemIcon
                                    className={cn(
                                        'size-4 shrink-0',
                                        itemActive ? 'text-brand' : 'text-ink-subtle',
                                    )}
                                    aria-hidden="true"
                                />
                                <span className="min-w-0 flex-1">
                                    <span className="block truncate leading-tight">
                                        {item.title}
                                    </span>
                                    {item.description && (
                                        <span className="block truncate text-[11px] font-normal text-ink-subtle">
                                            {item.description}
                                        </span>
                                    )}
                                </span>
                                {typeof item.badge === 'number' && item.badge > 0 && (
                                    <span className="rounded-full bg-danger-subtle px-1.5 py-0.5 font-mono text-[10px] font-semibold text-danger tabular-nums">
                                        {item.badge}
                                    </span>
                                )}
                            </Link>
                        </DropdownMenuItem>
                    );
                })}
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

export function AppTopNavbar() {
    const page = usePage<InertiaConfig['sharedPageProps']>();
    const { auth, activeTenant, navCounts } = page.props;
    const { currentUrl, isCurrentOrParentUrl } = useCurrentUrl();
    const getInitials = useInitials();
    const [paletteOpen, setPaletteOpen] = useState(false);

    const isWorkOrdersTabActive = activeTenant
        ? isCurrentOrParentUrl(workOrdersIndex({ tenant: activeTenant })) &&
          !currentUrl.includes('/work-orders/my') &&
          !currentUrl.includes('/work-orders/approvals') &&
          !currentUrl.includes('/work-orders/extend-approvals')
        : false;

    const can = auth?.can;
    const isSuperAdmin = Boolean(auth?.isSuperAdmin);
    const hasEmployeeLink = auth?.user?.employee_id != null;
    const canReadRoles = Boolean(can?.['role.read']);
    const canReadPermissions = Boolean(can?.['permission.read']);
    const canReadWhatsApp = Boolean(can?.['whatsapp.read']);
    const canReadGate = Boolean(can?.['gate.read']);
    const canReadWorkTypes = Boolean(can?.['work-type.read']);
    const canAccessSettings =
        canReadRoles ||
        canReadPermissions ||
        canReadWhatsApp ||
        canReadGate ||
        canReadWorkTypes ||
        isSuperAdmin;
    const settingsHref = canReadRoles
        ? rolesIndex()
        : canReadPermissions
          ? permissionsIndex()
          : canReadWorkTypes
            ? workTypesIndex()
            : canReadWhatsApp
              ? whatsappIndex()
              : canReadGate
                ? '/settings/gate'
                : null;
    const isSettingsTabActive =
        currentUrl.startsWith('/hak-akses') ||
        currentUrl.startsWith('/settings/permissions') ||
        currentUrl.startsWith('/settings/whatsapp') ||
        currentUrl.startsWith('/settings/gate') ||
        currentUrl.startsWith('/settings/work-types');
    const canReadDailyWork = Boolean(can?.['daily-work.read']);
    const canManageDailyWork = Boolean(can?.['daily-work.create']);
    const canVerifyDailyWork = Boolean(can?.['daily-work.verify']);
    const canApproveRequests =
        Boolean(can?.['work-order.approve-request']) ||
        Boolean(navCounts?.canApproveRequests) ||
        isSuperAdmin;
    const canDecideExtends =
        Boolean(can?.['work-order.extend-approve']) ||
        Boolean(can?.['work-planning.approve']) ||
        isSuperAdmin;

    const openWoCount = navCounts?.openWorkOrders ?? 0;
    const pendingApprovalsCount = navCounts?.pendingApprovals ?? 0;
    const pendingExtendsCount = navCounts?.pendingExtends ?? 0;
    const pendingDailyVerifications = navCounts?.pendingDailyVerifications ?? 0;
    const myAssignmentsCount = navCounts?.myAssignments ?? 0;
    const poolAvailableCount = navCounts?.poolAvailable ?? 0;
    const pendingUnitActions = navCounts?.pendingUnitActions ?? 0;
    const hasUnitInbox = Boolean(navCounts?.hasUnitInbox);
    const dispatchBadgeCount =
        pendingApprovalsCount + pendingExtendsCount + pendingUnitActions;

    const brandHref = activeTenant ? dashboard({ tenant: activeTenant }) : '/admin/dashboard';

    // Daily Work dropdown items (untuk staf, HOD, TL, GM, Super Admin)
    const dailyWorkItems: DropdownEntry[] = activeTenant
        ? [
              ...(canReadDailyWork
                  ? [
                        {
                            title: 'Daily Work Hari Ini',
                            description: 'Daftar tugas harian pribadi',
                            href: dailyWorkIndex({ tenant: activeTenant }),
                            icon: CalendarCheck2,
                        },
                    ]
                  : []),
              ...(canManageDailyWork || canVerifyDailyWork
                  ? [
                        {
                            title: 'Pantau Tim Harian',
                            description: 'Progres tugas harian departemen & divisi',
                            href: dailyWorkTeam({ tenant: activeTenant }),
                            icon: Users,
                        },
                    ]
                  : []),
              ...(canVerifyDailyWork
                  ? [
                        {
                            title: 'Antrean Verifikasi',
                            description: 'Setujui atau revisi hasil tugas tim',
                            href: dailyWorkTeam(
                                { tenant: activeTenant },
                                { query: { tab: 'verification' } },
                            ),
                            icon: ListChecks,
                            badge: pendingDailyVerifications,
                        },
                    ]
                  : []),
              ...(canManageDailyWork
                  ? [
                        {
                            title: 'Template & Ad-hoc',
                            description: 'Atur tugas rutin & tambahan',
                            href: dailyWorkTemplates({ tenant: activeTenant }),
                            icon: ListChecks,
                        },
                    ]
                  : []),
          ]
        : [];

    // Tugas & Approval dropdown
    const dispatchItems: DropdownEntry[] = activeTenant
        ? [
              ...(hasEmployeeLink
                  ? [
                        {
                            title: 'Tugasan Saya',
                            description:
                                poolAvailableCount > 0
                                    ? `${myAssignmentsCount} tugas Anda · ${poolAvailableCount} di Papan Unit`
                                    : 'WO yang ditugaskan kepada Anda',
                            href: workOrdersMy({ tenant: activeTenant }),
                            icon: Wrench,
                            badge: myAssignmentsCount + poolAvailableCount,
                        },
                    ]
                  : []),
              ...(hasUnitInbox || pendingUnitActions > 0
                  ? [
                        {
                            title: 'Masuk Unit Saya',
                            description: 'Terima, delegasi & verifikasi WO unit Anda',
                            href: workOrdersIndex(
                                { tenant: activeTenant },
                                { query: { tab: 'unit' } },
                            ),
                            icon: Inbox,
                            badge: pendingUnitActions,
                        },
                    ]
                  : []),
              ...(canApproveRequests
                  ? [
                        {
                            title: 'Persetujuan Atasan',
                            description: 'Review & otorisasi pengajuan WO tim Anda',
                            href: workOrdersApprovals({ tenant: activeTenant }),
                            icon: FileClock,
                            badge: pendingApprovalsCount,
                        },
                    ]
                  : []),
              ...(canDecideExtends
                  ? [
                        {
                            title: 'Persetujuan Extend',
                            description: 'Keputusan perpanjangan tenggat',
                            href: workOrdersExtendApprovals({ tenant: activeTenant }),
                            icon: Hourglass,
                            badge: pendingExtendsCount,
                        },
                    ]
                  : []),
          ]
        : [];

    // Organisasi / Master dropdown
    const masterItems: DropdownEntry[] = [
        ...(activeTenant && can?.['employee.read']
            ? [
                  {
                      title: 'Karyawan',
                      description: 'Direktori pelaksana & tautan akun',
                      href: employees.index({ tenant: activeTenant }),
                      icon: Users,
                  },
              ]
            : []),
        ...(activeTenant && can?.['department.read']
            ? [
                  {
                      title: 'Departemen',
                      description: 'Unit kerja & Kepala Departemen',
                      href: departments.index({ tenant: activeTenant }),
                      icon: Building2,
                  },
              ]
            : []),
        ...(activeTenant && can?.['division.read']
            ? [
                  {
                      title: 'Divisi',
                      description: 'Sub-bagian per departemen',
                      href: divisions.index({ tenant: activeTenant }),
                      icon: Network,
                  },
              ]
            : []),
        ...(activeTenant && can?.['position.read']
            ? [
                  {
                      title: 'Posisi',
                      description: 'Master jabatan operasional',
                      href: positions.index({ tenant: activeTenant }),
                      icon: BriefcaseBusiness,
                  },
                  {
                      title: 'Struktur Jabatan',
                      description: 'Hirarki organisasi cabang',
                      href: positionsTreeIndex({ tenant: activeTenant }),
                      icon: ListTree,
                  },
              ]
            : []),
        ...(isSuperAdmin || can?.['tenant.read']
            ? [
                  {
                      title: 'Unit Bisnis',
                      description: 'Kelola cabang & status tenant',
                      href: tenants.index(),
                      icon: Building2,
                  },
              ]
            : []),
    ];

    const dailyWorkQuickHref = activeTenant
        ? canReadDailyWork
            ? dailyWorkIndex({ tenant: activeTenant })
            : canManageDailyWork
              ? dailyWorkTemplates({ tenant: activeTenant })
              : null
        : null;

    return (
        <>
            <header className="sticky top-0 z-40 w-full shrink-0 border-b border-border bg-card">
                {/* ── TIER 1: NAV-B Clean White Monolith Command Bar ── */}
                <div className="border-t-2 border-t-primary border-b border-b-border/80 bg-card text-ink">
                    <div className="mx-auto flex h-12 max-w-[1600px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
                        {/* Left: Brand + Immediate Operational CTA Buttons */}
                        <div className="flex min-w-0 items-center gap-3 lg:gap-4">
                            <Link
                                href={brandHref}
                                prefetch
                                className="flex shrink-0 items-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                            >
                                <AppLogo
                                    variant="surface"
                                    subtitle="Work Information System"
                                />
                            </Link>

                            {activeTenant &&
                                (Boolean(can?.['work-order.create']) ||
                                    Boolean(dailyWorkQuickHref)) && (
                                    <div className="hidden items-center gap-1.5 border-l border-border pl-3 md:flex lg:pl-4">
                                        {can?.['work-order.create'] && (
                                            <Link
                                                href={workOrdersCreate({
                                                    tenant: activeTenant,
                                                })}
                                                className="inline-flex h-7.5 items-center gap-1 rounded-md bg-primary px-2.5 text-xs font-semibold text-primary-foreground shadow-2xs transition-colors duration-150 hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:outline-none"
                                            >
                                                <Plus
                                                    className="size-3 stroke-[2.25]"
                                                    aria-hidden="true"
                                                />
                                                <span>Buat Work Order</span>
                                            </Link>
                                        )}

                                        {dailyWorkQuickHref && (
                                            <Link
                                                href={dailyWorkQuickHref}
                                                className="inline-flex h-7.5 items-center gap-1 rounded-md border border-border bg-card px-2.5 text-xs font-medium text-ink shadow-2xs transition-colors duration-150 hover:border-border-strong hover:bg-surface-raised focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:outline-none"
                                            >
                                                <Plus
                                                    className="size-3 text-ink-muted"
                                                    aria-hidden="true"
                                                />
                                                <span>Catat Daily Work</span>
                                            </Link>
                                        )}
                                    </div>
                                )}
                        </div>

                        {/* Right: Global Search + Notifications + Help + User Profile */}
                        <div className="flex items-center gap-1.5 sm:gap-2">
                            {/* Global Search Trigger */}
                            <button
                                type="button"
                                onClick={() => setPaletteOpen(true)}
                                aria-label="Buka pencarian cepat"
                                className="group inline-flex h-7.5 cursor-pointer items-center gap-2 rounded-md border border-border bg-surface-raised px-2.5 text-xs text-ink-muted transition-[color,background-color,border-color] duration-150 hover:border-border-strong hover:bg-surface-sunken/70 hover:text-ink focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:outline-none lg:w-64 xl:w-72"
                            >
                                <Search className="size-3.5 shrink-0 text-ink-subtle transition-colors duration-150 group-hover:text-ink-muted" />
                                <span className="hidden flex-1 truncate text-left lg:inline">
                                    Cari work order, karyawan, lokasi...
                                </span>
                                <kbd className="hidden rounded border border-border bg-card px-1.5 py-0.5 font-mono text-[10px] leading-none text-ink-subtle lg:inline">
                                    ⌘K
                                </kbd>
                            </button>

                            {/* Mobile compact branch switcher */}
                            <div className="md:hidden">
                                <BranchSwitcher
                                    variant="compact"
                                    className="max-w-[140px]"
                                />
                            </div>

                            {/* Notifications Bell Popover */}
                            <NotificationPopover
                                buttonClassName="size-8 rounded-md text-ink-muted hover:bg-accent hover:text-ink data-[state=open]:bg-accent"
                                badgeRingClassName="ring-card"
                            />

                            {/* Help / SLA Legend Popover */}
                            <DropdownMenu modal={false}>
                                <DropdownMenuTrigger asChild>
                                    <button
                                        type="button"
                                        aria-label="Panduan SLA & Pintasan"
                                        className="hidden size-8 cursor-pointer items-center justify-center rounded-md text-ink-muted transition-colors duration-150 hover:bg-accent hover:text-ink data-[state=open]:bg-accent data-[state=open]:text-ink focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:outline-none sm:inline-flex"
                                    >
                                        <HelpCircle className="size-[17px]" aria-hidden="true" />
                                    </button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent
                                    align="end"
                                    sideOffset={8}
                                    className="w-72 rounded-xl border border-border bg-popover p-3 shadow-popover"
                                >
                                    <DropdownMenuLabel className="px-1 pt-0 pb-2 text-xs font-semibold text-ink">
                                        Panduan Cepat Enterprise WIS
                                    </DropdownMenuLabel>
                                    <div className="space-y-2 rounded-lg border border-border bg-surface-raised p-2.5 text-xs">
                                        <p className="font-semibold text-ink">Standar SLA Work Order</p>
                                        <div className="flex items-center justify-between text-ink-muted">
                                            <span>Urgent (Kecelakaan / Owner)</span>
                                            <span className="font-mono font-semibold text-danger">
                                                3 hari kerja
                                            </span>
                                        </div>
                                        <div className="flex items-center justify-between text-ink-muted">
                                            <span>Normal</span>
                                            <span className="font-mono font-semibold text-info">
                                                6 hari kerja
                                            </span>
                                        </div>
                                        <div className="flex items-center justify-between text-ink-muted">
                                            <span>Eskalasi Otomatis</span>
                                            <span className="font-mono font-semibold text-warning">
                                                H+3 · H+5 · H+6
                                            </span>
                                        </div>
                                    </div>
                                    <DropdownMenuSeparator className="my-2" />
                                    <div className="flex items-center justify-between px-1 text-[11px] text-ink-subtle">
                                        <span>Buka Pencarian Cepat</span>
                                        <kbd className="rounded border border-border bg-surface-sunken px-1.5 py-0.5 font-mono text-[10px] font-medium text-ink">
                                            Ctrl + K / ⌘K
                                        </kbd>
                                    </div>
                                </DropdownMenuContent>
                            </DropdownMenu>

                            {/* User Profile Menu */}
                            {auth?.user && (
                                <DropdownMenu modal={false}>
                                    <DropdownMenuTrigger asChild>
                                        <button
                                            type="button"
                                            className="group flex cursor-pointer items-center gap-2 rounded-md py-1 pr-2 pl-1.5 text-left transition-colors duration-150 hover:bg-accent data-[state=open]:bg-accent focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:outline-none"
                                        >
                                            <Avatar className="size-7.5 border border-border">
                                                <AvatarImage
                                                    src={auth.user.avatar}
                                                    alt={auth.user.name}
                                                />
                                                <AvatarFallback className="bg-primary text-[11px] font-semibold text-primary-foreground">
                                                    {getInitials(auth.user.name)}
                                                </AvatarFallback>
                                            </Avatar>
                                            <div className="hidden max-w-[140px] flex-col leading-tight sm:flex">
                                                <span className="truncate text-xs font-semibold text-ink">
                                                    {auth.user.name}
                                                </span>
                                                <span className="truncate text-[11px] text-ink-subtle">
                                                    {primaryRoleLabel(
                                                        auth.user.roles,
                                                        isSuperAdmin,
                                                    )}
                                                </span>
                                            </div>
                                            <ChevronDown
                                                className="hidden size-3.5 text-ink-subtle transition-transform duration-150 group-data-[state=open]:rotate-180 sm:block"
                                                aria-hidden="true"
                                            />
                                        </button>
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent
                                        align="end"
                                        sideOffset={8}
                                        className="w-60 rounded-xl border border-border bg-popover shadow-popover"
                                    >
                                        <UserMenuContent user={auth.user} />
                                    </DropdownMenuContent>
                                </DropdownMenu>
                            )}
                        </div>
                    </div>
                </div>

                {/* ── TIER 2: Horizontal Navigation Tabs + Plant/Branch Selector ── */}
                <div className="hidden md:block">
                    <div className="mx-auto flex h-11 max-w-[1600px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
                        <nav
                            aria-label="Navigasi utama"
                            className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                        >
                            {activeTenant && (
                                <>
                                    <TopNavLink
                                        href={dashboard({ tenant: activeTenant })}
                                        icon={LayoutDashboard}
                                        label="Dashboard"
                                        exact
                                    />
                                    <TopNavLink
                                        href={workOrdersIndex({ tenant: activeTenant })}
                                        icon={ClipboardList}
                                        label="Work Order"
                                        badge={openWoCount}
                                        isActiveOverride={isWorkOrdersTabActive}
                                    />
                                    {dailyWorkItems.length === 1 ? (
                                        <TopNavLink
                                            href={dailyWorkItems[0].href}
                                            icon={CalendarCheck2}
                                            label="Daily Work"
                                            badge={pendingDailyVerifications}
                                        />
                                    ) : dailyWorkItems.length > 1 ? (
                                        <TopNavDropdown
                                            icon={CalendarCheck2}
                                            label="Daily Work"
                                            items={dailyWorkItems}
                                            badge={pendingDailyVerifications}
                                        />
                                    ) : null}
                                    {dispatchItems.length > 0 && (
                                        <TopNavDropdown
                                            icon={Wrench}
                                            label="Tugas & Approval"
                                            items={dispatchItems}
                                            badge={dispatchBadgeCount}
                                        />
                                    )}
                                </>
                            )}

                            {masterItems.length > 0 && (
                                <TopNavDropdown
                                    icon={Building2}
                                    label="Organisasi"
                                    items={masterItems}
                                />
                            )}

                            {canAccessSettings && settingsHref && (
                                <TopNavLink
                                    href={settingsHref}
                                    icon={Settings}
                                    label="Pengaturan"
                                    isActiveOverride={isSettingsTabActive}
                                />
                            )}
                        </nav>

                        <div className="shrink-0">
                            <BranchSwitcher variant="compact" />
                        </div>
                    </div>
                </div>
            </header>

            <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
        </>
    );
}
