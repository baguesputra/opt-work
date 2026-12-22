import { router, usePage } from '@inertiajs/react';
import type { InertiaConfig } from '@inertiajs/core';
import {
    ArrowRight,
    Building2,
    ClipboardList,
    CornerDownLeft,
    Database,
    FileClock,
    Hourglass,
    House,
    LayoutGrid,
    Loader2,
    Plus,
    Search,
    Settings,
    User,
    Users,
    Wrench,
    type LucideIcon,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { cn, toUrl } from '@/lib/utils';
import { dashboard } from '@/routes';
import {
    index as dailyWorkIndex,
    team as dailyWorkTeam,
} from '@/routes/daily-work';
import departments from '@/routes/departments';
import employees from '@/routes/employees';
import { index as permissionsIndex } from '@/routes/permissions';
import { edit as profileEdit } from '@/routes/profile';
import { index as rolesIndex } from '@/routes/roles';
import { index as whatsappIndex } from '@/routes/whatsapp';
import {
    approvals as workOrdersApprovals,
    create as workOrdersCreate,
    extendApprovals as workOrdersExtendApprovals,
    index as workOrdersIndex,
    my as workOrdersMy,
} from '@/routes/work-orders';

type SearchWorkOrder = {
    id: string;
    nomor_wo: string;
    title: string;
    location: string | null;
    status: string;
    category: 'accident' | 'owner' | 'normal';
    department: string | null;
    href: string;
};

type SearchEmployee = {
    id: string;
    name: string;
    nik: string | null;
    department: string | null;
    href: string;
};

type SearchDepartment = {
    id: string;
    code: string;
    name: string;
    href: string;
};

type SearchResponse = {
    work_orders: SearchWorkOrder[];
    employees: SearchEmployee[];
    departments: SearchDepartment[];
};

type PaletteEntry = {
    id: string;
    group: 'Aksi Cepat' | 'Navigasi' | 'Work Order' | 'Karyawan' | 'Departemen';
    title: string;
    subtitle?: string;
    badge?: string;
    badgeTone?: 'danger' | 'warning' | 'info' | 'neutral';
    href: string;
    icon: LucideIcon;
};

type CommandPaletteProps = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
};

export function CommandPalette({ open, onOpenChange }: CommandPaletteProps) {
    const { activeTenant, auth, navCounts } =
        usePage<InertiaConfig['sharedPageProps']>().props;

    const [query, setQuery] = useState('');
    const [loading, setLoading] = useState(false);
    const [results, setResults] = useState<SearchResponse>({
        work_orders: [],
        employees: [],
        departments: [],
    });
    const [activeIndex, setActiveIndex] = useState(0);
    const inputRef = useRef<HTMLInputElement>(null);

    // Global ⌘K / Ctrl+K shortcut
    useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
                e.preventDefault();
                onOpenChange(!open);
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [open, onOpenChange]);

    // Reset state when opening/closing
    useEffect(() => {
        if (open) {
            setActiveIndex(0);
            window.setTimeout(() => inputRef.current?.focus(), 20);
        } else {
            setQuery('');
            setResults({ work_orders: [], employees: [], departments: [] });
            setLoading(false);
        }
    }, [open]);

    // Live backend search (debounced)
    useEffect(() => {
        const trimmed = query.trim();
        if (!open || !activeTenant || trimmed.length < 2) {
            setResults({ work_orders: [], employees: [], departments: [] });
            setLoading(false);
            return;
        }

        const controller = new AbortController();
        setLoading(true);

        const timer = window.setTimeout(async () => {
            try {
                const res = await fetch(
                    `/${encodeURIComponent(activeTenant)}/quick-search?q=${encodeURIComponent(trimmed)}`,
                    {
                        headers: {
                            Accept: 'application/json',
                            'X-Requested-With': 'XMLHttpRequest',
                        },
                        signal: controller.signal,
                    },
                );
                if (res.ok) {
                    const data = (await res.json()) as SearchResponse;
                    setResults(data);
                    setActiveIndex(0);
                }
            } catch {
                // Ignore abort / transient network errors
            } finally {
                if (!controller.signal.aborted) {
                    setLoading(false);
                }
            }
        }, 200);

        return () => {
            window.clearTimeout(timer);
            controller.abort();
        };
    }, [query, open, activeTenant]);

    const staticEntries = useMemo<PaletteEntry[]>(() => {
        const list: PaletteEntry[] = [];
        const tenant = activeTenant;
        const can = auth?.can;
        const hasEmployeeLink = auth?.user?.employee_id != null;
        const canDecideExtends =
            Boolean(can?.['work-order.extend-approve']) ||
            Boolean(can?.['work-planning.approve']) ||
            Boolean(auth?.isSuperAdmin);

        if (tenant) {
            list.push(
                ...(can?.['work-order.create']
                    ? [
                          {
                              id: 'action-new-wo',
                              group: 'Aksi Cepat' as const,
                              title: 'Buat Work Order Baru',
                              subtitle: 'Ajukan permintaan pekerjaan baru di cabang aktif',
                              href: toUrl(workOrdersCreate({ tenant })),
                              icon: Plus,
                          },
                      ]
                    : []),
                ...(can?.['daily-work.read']
                    ? [
                          {
                              id: 'action-daily-work',
                              group: 'Aksi Cepat' as const,
                              title: 'Buka Daily Work Hari Ini',
                              subtitle: 'Catat & serahkan hasil tugas harian',
                              href: toUrl(dailyWorkIndex({ tenant })),
                              icon: LayoutGrid,
                          },
                      ]
                    : []),
                ...(can?.['daily-work.create'] || can?.['daily-work.verify']
                    ? [
                          {
                              id: 'nav-daily-work-team',
                              group: 'Navigasi' as const,
                              title: 'Pantau Tim & Verifikasi Daily Work',
                              subtitle: 'Rekap tugas harian tim dan persetujuan atasan',
                              href: toUrl(dailyWorkTeam({ tenant })),
                              icon: Users,
                          },
                      ]
                    : []),
                {
                    id: 'nav-dashboard',
                    group: 'Navigasi',
                    title: 'Dashboard Operasional',
                    subtitle: 'Ringkasan KPI, antrian WO & SLA cabang',
                    href: toUrl(dashboard({ tenant })),
                    icon: House,
                },
                {
                    id: 'nav-wo',
                    group: 'Navigasi',
                    title: 'Daftar Work Order',
                    subtitle: 'Lihat seluruh tiket work order aktif & riwayat',
                    href: toUrl(workOrdersIndex({ tenant })),
                    icon: ClipboardList,
                },
                ...(hasEmployeeLink
                    ? [
                          {
                              id: 'nav-my',
                              group: 'Navigasi' as const,
                              title: 'Tugasan Saya',
                              subtitle: 'Work order yang ditugaskan kepada Anda',
                              href: toUrl(workOrdersMy({ tenant })),
                              icon: Wrench,
                          },
                      ]
                    : []),
                ...(Boolean(can?.['work-order.approve-request']) ||
                Boolean(navCounts?.canApproveRequests) ||
                Boolean(auth?.isSuperAdmin)
                    ? [
                          {
                              id: 'nav-approvals',
                              group: 'Navigasi' as const,
                              title: 'Persetujuan Pengajuan WO',
                              subtitle: 'Otorisasi pengajuan WO tim & lintas departemen',
                              href: toUrl(workOrdersApprovals({ tenant })),
                              icon: FileClock,
                          },
                      ]
                    : []),
                ...(canDecideExtends
                    ? [
                          {
                              id: 'nav-extends',
                              group: 'Navigasi' as const,
                              title: 'Persetujuan Extend SLA',
                              subtitle: 'Tinjau permintaan perpanjangan tenggat',
                              href: toUrl(workOrdersExtendApprovals({ tenant })),
                              icon: Hourglass,
                          },
                      ]
                    : []),
                {
                    id: 'nav-wo-archive',
                    group: 'Navigasi',
                    title: 'Arsip & Analitik Work Order',
                    subtitle: 'Histori WO selesai & finalisasi post-mortem',
                    href: workOrdersIndex.url({ tenant }, { query: { tab: 'archive' } }),
                    icon: Database,
                },
                ...(can?.['employee.read']
                    ? [
                          {
                              id: 'nav-employees',
                              group: 'Navigasi' as const,
                              title: 'Data Karyawan',
                              subtitle: 'Direktori pelaksana & status akun',
                              href: toUrl(employees.index({ tenant })),
                              icon: Users,
                          },
                      ]
                    : []),
                ...(can?.['department.read']
                    ? [
                          {
                              id: 'nav-departments',
                              group: 'Navigasi' as const,
                              title: 'Data Departemen',
                              subtitle: 'Struktur departemen & kepala departemen',
                              href: toUrl(departments.index({ tenant })),
                              icon: Building2,
                          },
                      ]
                    : []),
            );
        }

        list.push({
            id: 'nav-profile',
            group: 'Navigasi',
            title: 'Profil & Keamanan',
            subtitle: 'Data diri, kata sandi, dan tampilan aplikasi',
            href: toUrl(profileEdit()),
            icon: User,
        });

        const settingsTarget = can?.['role.read']
            ? toUrl(rolesIndex())
            : can?.['permission.read']
              ? toUrl(permissionsIndex())
              : can?.['whatsapp.read']
                ? toUrl(whatsappIndex())
                : can?.['gate.read'] || auth?.isSuperAdmin
                  ? '/settings/gate'
                  : null;

        if (settingsTarget) {
            list.push({
                id: 'nav-settings',
                group: 'Navigasi',
                title: 'Pengaturan Sistem',
                subtitle: 'Peran & izin, WhatsApp Gateway, dan OptiGate',
                href: settingsTarget,
                icon: Settings,
            });
        }

        return list;
    }, [activeTenant, auth, navCounts]);

    const entries = useMemo<PaletteEntry[]>(() => {
        const q = query.trim().toLowerCase();

        const dynamicWo: PaletteEntry[] = results.work_orders.map((wo) => ({
            id: `wo-${wo.id}`,
            group: 'Work Order',
            title: `${wo.nomor_wo} — ${wo.title}`,
            subtitle: [wo.department, wo.location].filter(Boolean).join(' · ') || wo.status,
            badge: wo.status,
            badgeTone:
                wo.category === 'accident'
                    ? 'danger'
                    : wo.category === 'owner'
                      ? 'warning'
                      : 'info',
            href: wo.href,
            icon: ClipboardList,
        }));

        const dynamicEmp: PaletteEntry[] = results.employees.map((emp) => ({
            id: `emp-${emp.id}`,
            group: 'Karyawan',
            title: emp.name,
            subtitle: [emp.nik ? `NIK ${emp.nik}` : null, emp.department]
                .filter(Boolean)
                .join(' · '),
            href: emp.href,
            icon: Users,
        }));

        const dynamicDept: PaletteEntry[] = results.departments.map((dept) => ({
            id: `dept-${dept.id}`,
            group: 'Departemen',
            title: dept.name,
            subtitle: `Kode ${dept.code}`,
            href: dept.href,
            icon: Building2,
        }));

        const filteredStatic = q
            ? staticEntries.filter(
                  (item) =>
                      item.title.toLowerCase().includes(q) ||
                      (item.subtitle?.toLowerCase().includes(q) ?? false),
              )
            : staticEntries;

        return [...dynamicWo, ...dynamicEmp, ...dynamicDept, ...filteredStatic];
    }, [query, results, staticEntries]);

    const groupedEntries = useMemo(() => {
        const order: PaletteEntry['group'][] = [
            'Work Order',
            'Karyawan',
            'Departemen',
            'Aksi Cepat',
            'Navigasi',
        ];
        return order
            .map((group) => ({
                group,
                items: entries.filter((e) => e.group === group),
            }))
            .filter((g) => g.items.length > 0);
    }, [entries]);

    const navigateTo = useCallback(
        (href: string) => {
            onOpenChange(false);
            router.visit(href);
        },
        [onOpenChange],
    );

    const handleKeyDown = (e: React.KeyboardEvent) => {
        if (entries.length === 0) return;

        if (e.key === 'ArrowDown') {
            e.preventDefault();
            setActiveIndex((prev) => (prev + 1) % entries.length);
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActiveIndex((prev) => (prev - 1 + entries.length) % entries.length);
        } else if (e.key === 'Enter') {
            e.preventDefault();
            const target = entries[activeIndex];
            if (target) {
                navigateTo(target.href);
            }
        }
    };

    const badgeClasses: Record<NonNullable<PaletteEntry['badgeTone']>, string> = {
        danger: 'bg-danger-subtle text-danger',
        warning: 'bg-warning-subtle text-warning',
        info: 'bg-info-subtle text-info',
        neutral: 'bg-surface-sunken text-ink-muted',
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent
                className="top-[18%] max-w-xl translate-y-0 gap-0 overflow-hidden rounded-2xl border border-border bg-card p-0 shadow-modal [&>button]:hidden"
                onKeyDown={handleKeyDown}
            >
                <DialogTitle className="sr-only">Pencarian Cepat WIS 2.0</DialogTitle>
                <DialogDescription className="sr-only">
                    Cari Work Order, karyawan, departemen, atau buka menu navigasi dengan cepat.
                </DialogDescription>

                {/* Search Input Header */}
                <div className="flex items-center gap-3 border-b border-border px-4 py-3.5">
                    {loading ? (
                        <Loader2 className="size-4.5 shrink-0 animate-spin text-brand" />
                    ) : (
                        <Search className="size-4.5 shrink-0 text-ink-subtle" />
                    )}
                    <input
                        ref={inputRef}
                        type="text"
                        value={query}
                        onChange={(e) => {
                            setQuery(e.target.value);
                            setActiveIndex(0);
                        }}
                        placeholder="Cari nomor WO#, judul, lokasi, karyawan, atau departemen..."
                        className="w-full bg-transparent text-sm text-ink placeholder:text-ink-subtle focus:outline-none"
                    />
                    <kbd className="hidden shrink-0 rounded-md border border-border bg-surface-sunken px-1.5 py-0.5 font-mono text-[10px] font-medium text-ink-subtle sm:inline-block">
                        ESC
                    </kbd>
                </div>

                {/* Results Body */}
                <div className="max-h-[380px] overflow-y-auto p-2">
                    {entries.length === 0 ? (
                        <div className="px-4 py-10 text-center">
                            <p className="text-sm font-medium text-ink">
                                Tidak ada hasil untuk “{query}”
                            </p>
                            <p className="mt-1 text-xs text-ink-subtle">
                                Coba cari nomor WO (contoh: WO-2026), nama karyawan, atau nama departemen.
                            </p>
                        </div>
                    ) : (
                        groupedEntries.map(({ group, items }) => (
                            <div key={group} className="mb-2 last:mb-0">
                                <p className="px-2.5 pt-2 pb-1 text-[10px] font-semibold tracking-wider text-ink-subtle uppercase">
                                    {group}
                                </p>
                                <div className="space-y-0.5">
                                    {items.map((entry) => {
                                        const flatIdx = entries.findIndex((e) => e.id === entry.id);
                                        const isSelected = flatIdx === activeIndex;
                                        const Icon = entry.icon;

                                        return (
                                            <button
                                                key={entry.id}
                                                type="button"
                                                onMouseEnter={() => setActiveIndex(flatIdx)}
                                                onClick={() => navigateTo(entry.href)}
                                                className={cn(
                                                    'flex w-full cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors',
                                                    isSelected
                                                        ? 'bg-brand-soft text-brand-deep dark:text-brand-strong'
                                                        : 'text-ink hover:bg-surface-sunken',
                                                )}
                                            >
                                                <span
                                                    className={cn(
                                                        'flex size-8 shrink-0 items-center justify-center rounded-lg border',
                                                        isSelected
                                                            ? 'border-brand/25 bg-card text-brand'
                                                            : 'border-border bg-surface-raised text-ink-muted',
                                                    )}
                                                >
                                                    <Icon className="size-4" aria-hidden="true" />
                                                </span>
                                                <div className="min-w-0 flex-1">
                                                    <p className="truncate text-sm font-medium">
                                                        {entry.title}
                                                    </p>
                                                    {entry.subtitle && (
                                                        <p className="truncate text-xs text-ink-subtle">
                                                            {entry.subtitle}
                                                        </p>
                                                    )}
                                                </div>
                                                {entry.badge && (
                                                    <span
                                                        className={cn(
                                                            'shrink-0 rounded-md px-2 py-0.5 text-[10px] font-semibold',
                                                            badgeClasses[entry.badgeTone ?? 'neutral'],
                                                        )}
                                                    >
                                                        {entry.badge}
                                                    </span>
                                                )}
                                                <ArrowRight
                                                    className={cn(
                                                        'size-3.5 shrink-0 transition-opacity',
                                                        isSelected
                                                            ? 'text-brand opacity-100'
                                                            : 'opacity-0',
                                                    )}
                                                />
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        ))
                    )}
                </div>

                {/* Footer Hints */}
                <div className="flex items-center justify-between border-t border-border bg-surface-raised px-4 py-2 text-[11px] text-ink-subtle">
                    <div className="flex items-center gap-3">
                        <span className="inline-flex items-center gap-1">
                            <kbd className="rounded border border-border bg-card px-1 font-mono text-[10px]">
                                ↑↓
                            </kbd>
                            Pilih
                        </span>
                        <span className="inline-flex items-center gap-1">
                            <CornerDownLeft className="size-3" />
                            Buka
                        </span>
                    </div>
                    <span>Ketik min. 2 karakter untuk pencarian langsung</span>
                </div>
            </DialogContent>
        </Dialog>
    );
}
