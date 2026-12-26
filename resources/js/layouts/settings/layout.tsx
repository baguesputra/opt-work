import { Link, usePage } from '@inertiajs/react';
import type { InertiaConfig } from '@inertiajs/core';
import { AlarmClock, FileClock, MapPin, MessageCircle, RefreshCw, ShieldCheck, Wrench, type LucideIcon } from 'lucide-react';
import type { PropsWithChildren } from 'react';
import { useCurrentUrl } from '@/hooks/use-current-url';
import { cn, toUrl } from '@/lib/utils';
import { index as permissionsIndex } from '@/routes/permissions';
import { index as rolesIndex } from '@/routes/roles';
import { index as whatsappIndex } from '@/routes/whatsapp';
import { index as workTypesIndex } from '@/routes/work-types';
import type { NavItem } from '@/types';

type SettingsNavEntry = {
    title: string;
    description: string;
    href: NavItem['href'];
    icon: LucideIcon;
    isActive: boolean;
};

type SettingsNavSection = {
    id: string;
    label: string;
    items: SettingsNavEntry[];
};

export default function SettingsLayout({ children }: PropsWithChildren) {
    const { isCurrentOrParentUrl } = useCurrentUrl();
    const { auth } = usePage<InertiaConfig['sharedPageProps']>().props;

    const canSeeRoles = Boolean(auth?.can?.['role.read']);
    const canSeePermissions = Boolean(auth?.can?.['permission.read']);
    const canSeeAccess = canSeeRoles || canSeePermissions;
    const canSeeWhatsApp = Boolean(auth?.can?.['whatsapp.read']);
    const canSeeGate = Boolean(auth?.can?.['gate.read']);
    const canSeeWorkTypes = Boolean(auth?.can?.['work-type.read']);
    const canSeeLocations = Boolean(auth?.can?.['location.read']);
    const canSeeEscalation = Boolean(auth?.can?.['escalation.read']);
    const canSeeAudit = Boolean(auth?.can?.['audit.read']);

    const sections: SettingsNavSection[] = [
        {
            id: 'operational',
            label: 'Master Operasional',
            items: [
                ...(canSeeWorkTypes
                    ? [
                          {
                              title: 'Jenis Pekerjaan',
                              description: 'Kategori pekerjaan Work Order',
                              href: workTypesIndex(),
                              icon: Wrench,
                              isActive:
                                  isCurrentOrParentUrl('/settings/work-types'),
                          } satisfies SettingsNavEntry,
                      ]
                    : []),
                ...(canSeeLocations
                    ? [
                          {
                              title: 'Master Lokasi',
                              description: 'Gedung, lantai, parkir & titik area',
                              href: '/settings/locations',
                              icon: MapPin,
                              isActive:
                                  isCurrentOrParentUrl('/settings/locations'),
                          } satisfies SettingsNavEntry,
                      ]
                    : []),
                ...(canSeeEscalation
                    ? [
                          {
                              title: 'Eskalasi SLA',
                              description: 'Jenjang eskalasi H+7, H+10, H+12',
                              href: '/settings/escalation',
                              icon: AlarmClock,
                              isActive:
                                  isCurrentOrParentUrl('/settings/escalation'),
                          } satisfies SettingsNavEntry,
                      ]
                    : []),
            ],
        },
        {
            id: 'access',
            label: 'Hak Akses',
            items: canSeeAccess
                ? [
                      {
                          title: 'Peran & Izin',
                          description: 'Peran pengguna & matriks izin',
                          href: canSeeRoles ? rolesIndex() : permissionsIndex(),
                          icon: ShieldCheck,
                          isActive:
                              isCurrentOrParentUrl('/hak-akses') ||
                              isCurrentOrParentUrl('/settings/permissions'),
                      },
                  ]
                : [],
        },
        {
            id: 'integration',
            label: 'Integrasi & Sistem',
            items: [
                ...(canSeeWhatsApp
                    ? [
                          {
                              title: 'WhatsApp Gateway',
                              description: 'Sesi WAHA & notifikasi WA',
                              href: whatsappIndex(),
                              icon: MessageCircle,
                              isActive:
                                  isCurrentOrParentUrl('/settings/whatsapp'),
                          } satisfies SettingsNavEntry,
                      ]
                    : []),
                ...(canSeeGate
                    ? [
                          {
                              title: 'OptiGate & Sync',
                              description: 'SSO & sinkronisasi master',
                              href: '/settings/gate',
                              icon: RefreshCw,
                              isActive: isCurrentOrParentUrl('/settings/gate'),
                          } satisfies SettingsNavEntry,
                      ]
                    : []),
                ...(canSeeAudit
                    ? [
                          {
                              title: 'Log Audit',
                              description: 'Riwayat aksi & perubahan data',
                              href: '/settings/audit-logs',
                              icon: FileClock,
                              isActive:
                                  isCurrentOrParentUrl('/settings/audit-logs'),
                          } satisfies SettingsNavEntry,
                      ]
                    : []),
            ],
        },
    ].filter((section) => section.items.length > 0);

    return (
        <div className="space-y-6">
            <div className="border-b border-border/80 pb-4">
                <h1 className="text-xl font-bold tracking-tight text-ink">
                    Pengaturan Sistem
                </h1>
                <p className="mt-1 text-sm text-ink-muted">
                    Kelola hak akses pengguna, gateway WhatsApp, dan integrasi OptiGate.
                </p>
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-[248px_minmax(0,1fr)] lg:gap-7">
                {/* Sticky Enterprise Settings Rail */}
                <aside className="self-start lg:sticky lg:top-6">
                    <nav
                        aria-label="Navigasi pengaturan sistem"
                        className="space-y-3 rounded-xl border border-border bg-card p-2.5 shadow-card"
                    >
                        {sections.map((section) => (
                            <div key={section.id} className="space-y-1">
                                <p className="px-2.5 pt-1.5 pb-1 text-[11px] font-semibold tracking-wider text-ink-subtle uppercase">
                                    {section.label}
                                </p>
                                {section.items.map((item) => {
                                    const hrefUrl = toUrl(item.href);
                                    const Icon = item.icon;

                                    return (
                                        <Link
                                            key={hrefUrl}
                                            href={item.href}
                                            aria-current={
                                                item.isActive ? 'page' : undefined
                                            }
                                            className={cn(
                                                'group flex items-start gap-3 rounded-lg px-2.5 py-2.5 text-sm transition-colors focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:outline-none',
                                                item.isActive
                                                    ? 'bg-primary/8 font-semibold text-primary ring-1 ring-primary/20'
                                                    : 'text-ink-muted hover:bg-surface-raised hover:text-ink',
                                            )}
                                        >
                                            <span
                                                aria-hidden="true"
                                                className={cn(
                                                    'mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg border transition-colors',
                                                    item.isActive
                                                        ? 'border-primary/25 bg-card text-primary shadow-2xs'
                                                        : 'border-border bg-surface-raised text-ink-muted group-hover:border-border-strong group-hover:text-ink',
                                                )}
                                            >
                                                <Icon className="size-4" />
                                            </span>
                                            <div className="min-w-0 flex-1 leading-tight">
                                                <span className="block truncate">
                                                    {item.title}
                                                </span>
                                                <span className="mt-0.5 block truncate text-[11px] font-normal text-ink-subtle">
                                                    {item.description}
                                                </span>
                                            </div>
                                        </Link>
                                    );
                                })}
                            </div>
                        ))}
                    </nav>
                </aside>

                {/* Active Settings Content */}
                <section className="min-w-0">
                    <div className="space-y-5">{children}</div>
                </section>
            </div>
        </div>
    );
}
