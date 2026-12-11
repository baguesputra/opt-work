import { Link, usePage } from '@inertiajs/react';
import type { InertiaConfig } from '@inertiajs/core';
import { KeyRound, ShieldCheck } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { index as permissionsIndex } from '@/routes/permissions';
import { index as rolesIndex } from '@/routes/roles';

type Props = {
    activeTab: 'roles' | 'permissions';
    action?: ReactNode;
};

/**
 * Header modul terpadu untuk Peran & Izin di dalam Pengaturan Sistem:
 * menyatukan tab Peran (Role) dan Izin (Permission) serta aksi utama aktif.
 */
export function AccessControlHeader({ activeTab, action }: Props) {
    const { auth } = usePage<InertiaConfig['sharedPageProps']>().props;
    const canReadRoles = Boolean(auth?.can?.['role.read']);
    const canReadPermissions = Boolean(auth?.can?.['permission.read']);

    const subtitle =
        activeTab === 'roles'
            ? 'Kelola peran akses pengguna dan matriks izin setiap modul.'
            : 'Katalog izin sistem per grup resource. Izin aktif pada peran tidak dapat dihapus.';

    return (
        <div className="overflow-hidden rounded-xl border border-border bg-card shadow-card">
            <div className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-center gap-3.5">
                    <span
                        aria-hidden="true"
                        className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-primary/20 bg-primary/8 text-primary"
                    >
                        {activeTab === 'roles' ? (
                            <ShieldCheck className="size-5" />
                        ) : (
                            <KeyRound className="size-5" />
                        )}
                    </span>
                    <div className="min-w-0">
                        <h2 className="text-base font-bold tracking-tight text-ink">
                            Peran & Izin
                        </h2>
                        <p className="text-xs text-ink-muted">{subtitle}</p>
                    </div>
                </div>

                {action ? <div className="shrink-0">{action}</div> : null}
            </div>

            <nav
                aria-label="Tab hak akses"
                className="flex items-center gap-1 border-t border-border bg-surface-raised/60 px-4"
            >
                {canReadRoles && (
                    <Link
                        href={rolesIndex()}
                        preserveScroll
                        aria-current={activeTab === 'roles' ? 'page' : undefined}
                        className={cn(
                            'relative inline-flex items-center gap-2 border-b-2 px-3 py-2.5 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:outline-none',
                            activeTab === 'roles'
                                ? 'border-primary font-semibold text-primary'
                                : 'border-transparent text-ink-muted hover:text-ink',
                        )}
                    >
                        <ShieldCheck aria-hidden="true" className="size-3.5" />
                        <span>Peran (Role)</span>
                    </Link>
                )}

                {canReadPermissions && (
                    <Link
                        href={permissionsIndex()}
                        preserveScroll
                        aria-current={
                            activeTab === 'permissions' ? 'page' : undefined
                        }
                        className={cn(
                            'relative inline-flex items-center gap-2 border-b-2 px-3 py-2.5 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:outline-none',
                            activeTab === 'permissions'
                                ? 'border-primary font-semibold text-primary'
                                : 'border-transparent text-ink-muted hover:text-ink',
                        )}
                    >
                        <KeyRound aria-hidden="true" className="size-3.5" />
                        <span>Izin (Permission)</span>
                    </Link>
                )}
            </nav>
        </div>
    );
}
