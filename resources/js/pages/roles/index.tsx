import { Head, Link, router, useForm, usePage } from '@inertiajs/react';
import type { InertiaConfig } from '@inertiajs/core';
import {
    Check,
    ChevronDown,
    ChevronLeft,
    ChevronRight,
    Copy,
    KeyRound,
    LoaderCircle,
    Lock,
    MoreHorizontal,
    Pencil,
    Plus,
    RotateCcw,
    Search,
    SearchX,
    ShieldAlert,
    ShieldCheck,
    SlidersHorizontal,
    Trash2,
    Users,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { AccessControlHeader } from '@/components/settings/access-control-header';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import {
    Sheet,
    SheetContent,
    SheetDescription,
    SheetFooter,
    SheetHeader,
    SheetTitle,
} from '@/components/ui/sheet';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table';
import {
    MACRO_CATEGORIES,
    ROLE_TIER_BADGE,
    getGroupMeta,
    getPermissionMeta,
    getRoleMeta,
    type MacroCategoryKey,
} from '@/lib/rbac-meta';
import { cn } from '@/lib/utils';
import { destroy, index, store, update } from '@/routes/roles';
import { sync as syncRolePermissions } from '@/routes/roles/permissions';

type PermissionRef = { id: number; name: string };

type RoleRow = {
    id: number;
    name: string;
    is_system: boolean;
    permissions: PermissionRef[];
    users_count: number;
};

type Paginator = {
    data: RoleRow[];
    current_page: number;
    last_page: number;
    total: number;
    from: number | null;
    to: number | null;
    prev_page_url: string | null;
    next_page_url: string | null;
};

type PermissionGroup = { group: string; permissions: PermissionRef[] };

type RoleStats = {
    totalRoles: number;
    systemRoles: number;
    customRoles: number;
    totalPermissions: number;
    totalGroups: number;
    assignedUsers: number;
};

type PageProps = {
    roles: Paginator;
    filters: { search: string; sort: string };
    permissionGroups: PermissionGroup[];
    authRoles: string[];
    protectedPermissions: string[];
    stats: RoleStats;
    errors?: Record<string, string>;
};

type FlashProps = InertiaConfig['sharedPageProps'] & {
    flash?: { success?: string | null; error?: string | null };
};

function resourceOf(permissionName: string): string {
    const idx = permissionName.lastIndexOf('.');
    return idx === -1 ? permissionName : permissionName.slice(0, idx);
}

function CreateRoleAction({ templateRoles }: { templateRoles: RoleRow[] }) {
    const { auth } = usePage<FlashProps>().props;
    const [open, setOpen] = useState(false);
    const [templateName, setTemplateName] = useState<string>('none');
    const form = useForm<{ name: string; permissions: string[] }>({
        name: '',
        permissions: [],
    });

    if (!auth?.can?.['role.create']) {
        return null;
    }

    const selectableTemplates = templateRoles.filter(
        (role) => role.name !== 'super_admin' && role.permissions.length > 0,
    );

    const handleTemplateChange = (value: string) => {
        setTemplateName(value);
        if (value === 'none') {
            form.setData('permissions', []);
            return;
        }
        const source = selectableTemplates.find((r) => r.name === value);
        form.setData(
            'permissions',
            source ? source.permissions.map((p) => p.name) : [],
        );
    };

    const submit = (event: React.FormEvent) => {
        event.preventDefault();
        form.post(store.url(), {
            preserveScroll: true,
            onSuccess: () => {
                setOpen(false);
                setTemplateName('none');
                form.reset();
            },
        });
    };

    return (
        <Dialog
            open={open}
            onOpenChange={(value) => {
                setOpen(value);
                if (!value) {
                    setTemplateName('none');
                    form.reset();
                    form.clearErrors();
                }
            }}
        >
            <Button onClick={() => setOpen(true)}>
                <Plus aria-hidden className="size-4" />
                Tambah Peran
            </Button>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>Tambah Peran Kustom</DialogTitle>
                    <DialogDescription>
                        Buat peran baru atau salin susunan izin dari peran yang
                        sudah ada sebagai titik awal.
                    </DialogDescription>
                </DialogHeader>
                <form onSubmit={submit} className="space-y-4">
                    <div className="space-y-2">
                        <Label htmlFor="create-role-name">Identifier peran</Label>
                        <Input
                            id="create-role-name"
                            value={form.data.name}
                            onChange={(event) =>
                                form.setData('name', event.target.value)
                            }
                            placeholder="mis. supervisor_teknik"
                            autoComplete="off"
                            autoFocus
                            className="font-mono text-sm"
                            aria-invalid={Boolean(form.errors.name)}
                        />
                        {form.errors.name && (
                            <p className="text-xs text-danger">
                                {form.errors.name}
                            </p>
                        )}
                        <p className="text-xs text-ink-muted">
                            Huruf kecil tanpa spasi (gunakan{' '}
                            <span className="font-mono">_</span> atau{' '}
                            <span className="font-mono">-</span>).
                        </p>
                    </div>

                    {selectableTemplates.length > 0 && (
                        <div className="space-y-2">
                            <Label htmlFor="create-role-template">
                                Salin izin awal dari peran (opsional)
                            </Label>
                            <Select
                                value={templateName}
                                onValueChange={handleTemplateChange}
                            >
                                <SelectTrigger id="create-role-template">
                                    <SelectValue placeholder="Mulai kosong (tanpa izin)" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="none">
                                        Mulai kosong (0 izin)
                                    </SelectItem>
                                    {selectableTemplates.map((tpl) => (
                                        <SelectItem
                                            key={tpl.id}
                                            value={tpl.name}
                                        >
                                            {getRoleMeta(tpl.name).label} (
                                            {tpl.permissions.length} izin)
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                    )}

                    <DialogFooter>
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setOpen(false)}
                        >
                            Batal
                        </Button>
                        <Button type="submit" disabled={form.processing}>
                            {form.processing && (
                                <LoaderCircle
                                    aria-hidden
                                    className="size-4 animate-spin"
                                />
                            )}
                            Simpan Peran
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

function RenameDialog({
    role,
    onClose,
}: {
    role: RoleRow;
    onClose: () => void;
}) {
    const form = useForm({ name: role.name });

    const submit = (event: React.FormEvent) => {
        event.preventDefault();
        form.patch(update.url({ role: role.id }), {
            preserveScroll: true,
            onSuccess: onClose,
        });
    };

    return (
        <Dialog open onOpenChange={(value) => !value && onClose()}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>Ubah Nama Peran</DialogTitle>
                    <DialogDescription>
                        Peran kustom{' '}
                        <span className="font-mono font-semibold text-ink">
                            {role.name}
                        </span>{' '}
                        dapat diubah identifier-nya. Peran sistem bersifat
                        permanen.
                    </DialogDescription>
                </DialogHeader>
                <form onSubmit={submit} className="space-y-4">
                    <div className="space-y-2">
                        <Label htmlFor="rename-role-name">Identifier peran</Label>
                        <Input
                            id="rename-role-name"
                            value={form.data.name}
                            onChange={(event) =>
                                form.setData('name', event.target.value)
                            }
                            autoComplete="off"
                            autoFocus
                            className="font-mono text-sm"
                            aria-invalid={Boolean(form.errors.name)}
                        />
                        {form.errors.name && (
                            <p className="text-xs text-danger">
                                {form.errors.name}
                            </p>
                        )}
                    </div>
                    <DialogFooter>
                        <Button
                            type="button"
                            variant="outline"
                            onClick={onClose}
                        >
                            Batal
                        </Button>
                        <Button type="submit" disabled={form.processing}>
                            {form.processing && (
                                <LoaderCircle
                                    aria-hidden
                                    className="size-4 animate-spin"
                                />
                            )}
                            Simpan
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

function DeleteDialog({
    role,
    onClose,
}: {
    role: RoleRow;
    onClose: () => void;
}) {
    const [deleting, setDeleting] = useState(false);

    const confirmDelete = () => {
        if (deleting) return;
        setDeleting(true);
        router.delete(destroy({ role: role.id }), {
            preserveScroll: true,
            onFinish: () => setDeleting(false),
            onSuccess: onClose,
        });
    };

    return (
        <Dialog open onOpenChange={(value) => !value && onClose()}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>Hapus Peran?</DialogTitle>
                    <DialogDescription>
                        Peran{' '}
                        <span className="font-mono font-semibold text-ink">
                            {role.name}
                        </span>{' '}
                        akan dihapus permanen. Tindakan ini tidak dapat
                        dibatalkan.
                    </DialogDescription>
                </DialogHeader>
                <DialogFooter>
                    <Button variant="outline" onClick={onClose}>
                        Batal
                    </Button>
                    <Button
                        variant="destructive"
                        onClick={confirmDelete}
                        disabled={deleting}
                    >
                        {deleting && (
                            <LoaderCircle
                                aria-hidden
                                className="size-4 animate-spin"
                            />
                        )}
                        Hapus Peran
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

function RolePermissionDrawer({
    role,
    allRoles,
    permissionGroups,
    authRoles,
    protectedPermissions,
    isSuperAdminUser,
    canUpdate,
    serverError,
    onClose,
}: {
    role: RoleRow | null;
    allRoles: RoleRow[];
    permissionGroups: PermissionGroup[];
    authRoles: string[];
    protectedPermissions: string[];
    isSuperAdminUser: boolean;
    canUpdate: boolean;
    serverError?: string;
    onClose: () => void;
}) {
    const [permQuery, setPermQuery] = useState('');
    const [statusFilter, setStatusFilter] = useState<
        'all' | 'active' | 'inactive'
    >('all');
    const [collapsedMacros, setCollapsedMacros] = useState<
        Record<string, boolean>
    >({});
    const [saving, setSaving] = useState(false);
    const [savedFeedback, setSavedFeedback] = useState(false);

    const initialSet = useMemo(
        () => new Set(role?.permissions.map((p) => p.name) ?? []),
        [role],
    );
    const [pending, setPending] = useState<Set<string>>(
        () => new Set(initialSet),
    );

    useEffect(() => {
        setPending(new Set(role?.permissions.map((p) => p.name) ?? []));
        setPermQuery('');
        setStatusFilter('all');
        setSavedFeedback(false);
    }, [role?.id, role?.permissions]);

    const isRoleSuperAdmin = role?.name === 'super_admin';
    const isSelfRole = Boolean(role && authRoles.includes(role.name));
    const readOnly = !canUpdate || isRoleSuperAdmin;

    const lockedSet = useMemo(() => {
        const set = new Set<string>();
        if (!role || isSuperAdminUser || !isSelfRole) {
            return set;
        }
        for (const permName of protectedPermissions) {
            if (initialSet.has(permName)) {
                set.add(permName);
            }
        }
        return set;
    }, [role, isSuperAdminUser, isSelfRole, protectedPermissions, initialSet]);

    const changedCount = useMemo(() => {
        let count = 0;
        const allNames = new Set([...initialSet, ...pending]);
        for (const name of allNames) {
            if (initialSet.has(name) !== pending.has(name)) {
                count++;
            }
        }
        return count;
    }, [initialSet, pending]);

    const dirty = changedCount > 0;

    const toggleOne = (name: string) => {
        if (readOnly || lockedSet.has(name)) return;
        setPending((prev) => {
            const next = new Set(prev);
            if (next.has(name)) {
                next.delete(name);
            } else {
                next.add(name);
            }
            return next;
        });
    };

    const toggleGroup = (group: PermissionGroup, selectAll: boolean) => {
        if (readOnly) return;
        setPending((prev) => {
            const next = new Set(prev);
            for (const p of group.permissions) {
                if (selectAll) {
                    next.add(p.name);
                } else if (!lockedSet.has(p.name)) {
                    next.delete(p.name);
                }
            }
            return next;
        });
    };

    const applyTemplate = (sourceRoleName: string) => {
        if (readOnly || !sourceRoleName) return;
        const source = allRoles.find((r) => r.name === sourceRoleName);
        if (!source) return;
        const next = new Set(source.permissions.map((p) => p.name));
        for (const locked of lockedSet) {
            next.add(locked);
        }
        setPending(next);
    };

    const save = () => {
        if (!role || saving || !dirty || readOnly) return;
        setSaving(true);
        router.put(
            syncRolePermissions({ role: role.id }),
            { permissions: [...pending] },
            {
                preserveScroll: true,
                onFinish: () => setSaving(false),
                onSuccess: () => setSavedFeedback(true),
            },
        );
    };

    const groupedByMacro = useMemo(() => {
        const needle = permQuery.trim().toLowerCase();

        const sortedGroups = [...permissionGroups].sort((a, b) => {
            const metaA = getGroupMeta(a.group);
            const metaB = getGroupMeta(b.group);
            return metaA.order - metaB.order || a.group.localeCompare(b.group);
        });

        const buckets: Record<MacroCategoryKey, PermissionGroup[]> = {
            operasional: [],
            organisasi: [],
            sistem: [],
        };

        for (const grp of sortedGroups) {
            const groupMeta = getGroupMeta(grp.group);
            const filteredPerms = grp.permissions.filter((p) => {
                const isChecked = pending.has(p.name);
                if (statusFilter === 'active' && !isChecked) return false;
                if (statusFilter === 'inactive' && isChecked) return false;

                if (!needle) return true;
                const pMeta = getPermissionMeta(p.name);
                return (
                    p.name.toLowerCase().includes(needle) ||
                    pMeta.label.toLowerCase().includes(needle) ||
                    pMeta.description.toLowerCase().includes(needle) ||
                    groupMeta.label.toLowerCase().includes(needle)
                );
            });

            if (filteredPerms.length > 0) {
                buckets[groupMeta.macro].push({
                    group: grp.group,
                    permissions: filteredPerms,
                });
            }
        }

        return (Object.keys(MACRO_CATEGORIES) as MacroCategoryKey[])
            .sort(
                (a, b) =>
                    MACRO_CATEGORIES[a].order - MACRO_CATEGORIES[b].order,
            )
            .map((macroKey) => ({
                key: macroKey,
                meta: MACRO_CATEGORIES[macroKey],
                groups: buckets[macroKey],
            }))
            .filter((section) => section.groups.length > 0);
    }, [permissionGroups, permQuery, statusFilter, pending]);

    const totalCatalogPermissions = useMemo(
        () =>
            permissionGroups.reduce(
                (acc, group) => acc + group.permissions.length,
                0,
            ),
        [permissionGroups],
    );

    const roleMeta = role ? getRoleMeta(role.name) : null;
    const cloneCandidates = useMemo(
        () =>
            allRoles.filter(
                (r) =>
                    r.id !== role?.id &&
                    r.name !== 'super_admin' &&
                    r.permissions.length > 0,
            ),
        [allRoles, role?.id],
    );

    return (
        <Sheet open={role !== null} onOpenChange={(open) => !open && onClose()}>
            <SheetContent
                side="right"
                className="flex w-full flex-col gap-0 p-0 sm:max-w-2xl"
            >
                {role && roleMeta && (
                    <>
                        <SheetHeader className="border-b border-border bg-card px-6 py-4 pr-12">
                            <div className="flex flex-wrap items-center gap-2">
                                <SheetTitle className="text-base font-bold text-ink">
                                    {roleMeta.label}
                                </SheetTitle>
                                <span className="rounded bg-surface-sunken px-1.5 py-0.5 font-mono text-[11px] text-ink-muted">
                                    {role.name}
                                </span>
                                {role.is_system ? (
                                    <span className="inline-flex items-center gap-1 rounded-full border border-border bg-surface-sunken px-2 py-0.5 text-[11px] font-medium text-ink-muted">
                                        <ShieldCheck
                                            aria-hidden
                                            className="size-3"
                                        />
                                        Sistem
                                    </span>
                                ) : (
                                    <span className="inline-flex items-center rounded-full border border-brand/25 bg-brand-soft px-2 py-0.5 text-[11px] font-medium text-brand-deep dark:text-brand-strong">
                                        Kustom
                                    </span>
                                )}
                                {isSelfRole && (
                                    <span className="inline-flex items-center rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                                        Peran Anda
                                    </span>
                                )}
                            </div>
                            <SheetDescription className="text-xs leading-relaxed text-ink-muted">
                                {roleMeta.description}
                            </SheetDescription>
                            <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-ink-muted">
                                <span className="inline-flex items-center gap-1.5">
                                    <Users aria-hidden className="size-3.5" />
                                    <strong className="font-semibold text-ink tabular-nums">
                                        {role.users_count}
                                    </strong>{' '}
                                    pengguna
                                </span>
                                {!isRoleSuperAdmin && (
                                    <>
                                        <span aria-hidden>·</span>
                                        <span className="inline-flex items-center gap-1.5">
                                            <KeyRound
                                                aria-hidden
                                                className="size-3.5"
                                            />
                                            <strong className="font-semibold text-ink tabular-nums">
                                                {pending.size}
                                            </strong>{' '}
                                            dari {totalCatalogPermissions} izin
                                            aktif
                                        </span>
                                    </>
                                )}
                            </div>
                        </SheetHeader>

                        {serverError && (
                            <div className="border-b border-danger/30 bg-danger-subtle px-6 py-2.5 text-xs font-medium text-danger-ink">
                                {serverError}
                            </div>
                        )}

                        {savedFeedback && !dirty && (
                            <div
                                role="status"
                                className="flex items-center gap-2 border-b border-emerald-500/30 bg-emerald-500/10 px-6 py-2 text-xs font-medium text-emerald-700 dark:text-emerald-300"
                            >
                                <Check aria-hidden className="size-3.5" />
                                Perubahan izin peran berhasil disimpan.
                            </div>
                        )}

                        {isRoleSuperAdmin ? (
                            <div className="flex flex-1 items-center justify-center p-6">
                                <div className="max-w-md rounded-xl border border-amber-500/30 bg-amber-500/5 p-6 text-center">
                                    <span className="mx-auto mb-3 flex size-12 items-center justify-center rounded-full border border-amber-500/40 bg-amber-500/15 text-amber-600 dark:text-amber-300">
                                        <Lock aria-hidden className="size-5" />
                                    </span>
                                    <h3 className="text-sm font-semibold text-ink">
                                        Akses Super Admin Terkunci (Bypass Gate)
                                    </h3>
                                    <p className="mt-2 text-xs leading-relaxed text-ink-muted">
                                        Sesuai arsitektur keamanan aplikasi
                                        (ADR-0004), peran{' '}
                                        <span className="font-mono font-semibold text-ink">
                                            super_admin
                                        </span>{' '}
                                        melewati seluruh pemeriksaan izin secara
                                        otomatis. Daftar izin pada database
                                        sengaja dikosongkan dan tidak dapat
                                        diubah manual.
                                    </p>
                                </div>
                            </div>
                        ) : (
                            <>
                                {/* Drawer Controls Toolbar */}
                                <div className="space-y-2.5 border-b border-border bg-surface-raised/60 px-6 py-3">
                                    {lockedSet.size > 0 && (
                                        <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
                                            <ShieldAlert
                                                aria-hidden
                                                className="mt-0.5 size-3.5 shrink-0"
                                            />
                                            <span>
                                                Pelindungan anti-terkunci: izin{' '}
                                                <span className="font-mono font-semibold">
                                                    {[...lockedSet].join(', ')}
                                                </span>{' '}
                                                dikunci agar Anda tidak kehilangan
                                                akses ke halaman ini.
                                            </span>
                                        </div>
                                    )}

                                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                                        <div className="relative flex-1">
                                            <Search
                                                aria-hidden
                                                className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-ink-subtle"
                                            />
                                            <Input
                                                value={permQuery}
                                                onChange={(e) =>
                                                    setPermQuery(e.target.value)
                                                }
                                                placeholder="Cari nama izin, kode, atau modul..."
                                                className="h-8.5 pl-8 text-xs"
                                            />
                                        </div>

                                        {canUpdate && cloneCandidates.length > 0 && (
                                            <Select
                                                value=""
                                                onValueChange={applyTemplate}
                                            >
                                                <SelectTrigger className="h-8.5 w-full text-xs sm:w-52">
                                                    <Copy
                                                        aria-hidden
                                                        className="mr-1.5 size-3.5 text-ink-subtle"
                                                    />
                                                    <SelectValue placeholder="Salin dari peran..." />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    {cloneCandidates.map(
                                                        (candidate) => (
                                                            <SelectItem
                                                                key={
                                                                    candidate.id
                                                                }
                                                                value={
                                                                    candidate.name
                                                                }
                                                            >
                                                                {
                                                                    getRoleMeta(
                                                                        candidate.name,
                                                                    ).label
                                                                }{' '}
                                                                (
                                                                {
                                                                    candidate
                                                                        .permissions
                                                                        .length
                                                                }
                                                                )
                                                            </SelectItem>
                                                        ),
                                                    )}
                                                </SelectContent>
                                            </Select>
                                        )}
                                    </div>

                                    <div className="flex flex-wrap items-center gap-1.5">
                                        {(
                                            [
                                                {
                                                    id: 'all',
                                                    label: `Semua (${totalCatalogPermissions})`,
                                                },
                                                {
                                                    id: 'active',
                                                    label: `Aktif (${pending.size})`,
                                                },
                                                {
                                                    id: 'inactive',
                                                    label: `Belum aktif (${Math.max(0, totalCatalogPermissions - pending.size)})`,
                                                },
                                            ] as const
                                        ).map((chip) => (
                                            <button
                                                key={chip.id}
                                                type="button"
                                                onClick={() =>
                                                    setStatusFilter(chip.id)
                                                }
                                                className={cn(
                                                    'cursor-pointer rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors',
                                                    statusFilter === chip.id
                                                        ? 'bg-brand text-white'
                                                        : 'bg-card text-ink-muted ring-1 ring-border hover:bg-surface-sunken hover:text-ink',
                                                )}
                                            >
                                                {chip.label}
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                {/* Scrollable Macro Category & Module Permission Matrix */}
                                <div className="flex-1 space-y-5 overflow-y-auto px-6 py-4">
                                    {groupedByMacro.length === 0 ? (
                                        <div className="flex flex-col items-center justify-center py-12 text-center">
                                            <SearchX
                                                aria-hidden
                                                className="size-8 text-ink-subtle"
                                            />
                                            <p className="mt-2 text-sm font-medium text-ink">
                                                Tidak ada izin yang cocok
                                            </p>
                                            <p className="text-xs text-ink-muted">
                                                Coba bersihkan kata kunci atau
                                                ubah filter status.
                                            </p>
                                        </div>
                                    ) : (
                                        groupedByMacro.map((section) => {
                                            const isCollapsed = Boolean(
                                                collapsedMacros[section.key],
                                            );
                                            const totalInSection =
                                                section.groups.reduce(
                                                    (sum, g) =>
                                                        sum +
                                                        g.permissions.length,
                                                    0,
                                                );
                                            const activeInSection =
                                                section.groups.reduce(
                                                    (sum, g) =>
                                                        sum +
                                                        g.permissions.filter(
                                                            (p) =>
                                                                pending.has(
                                                                    p.name,
                                                                ),
                                                        ).length,
                                                    0,
                                                );

                                            return (
                                                <section
                                                    key={section.key}
                                                    className="space-y-2.5"
                                                >
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            setCollapsedMacros(
                                                                (prev) => ({
                                                                    ...prev,
                                                                    [section.key]:
                                                                        !prev[
                                                                            section
                                                                                .key
                                                                        ],
                                                                }),
                                                            )
                                                        }
                                                        className="flex w-full cursor-pointer items-center justify-between rounded-lg bg-surface-sunken/70 px-3 py-2 text-left transition-colors hover:bg-surface-sunken"
                                                    >
                                                        <div>
                                                            <h3 className="text-xs font-bold tracking-wider text-ink uppercase">
                                                                {
                                                                    section.meta
                                                                        .label
                                                                }
                                                            </h3>
                                                            <p className="text-[11px] text-ink-muted">
                                                                {
                                                                    section.meta
                                                                        .description
                                                                }
                                                            </p>
                                                        </div>
                                                        <div className="flex items-center gap-2">
                                                            <span className="rounded-full bg-card px-2 py-0.5 font-mono text-[11px] font-semibold text-ink tabular-nums ring-1 ring-border">
                                                                {activeInSection}
                                                                /{totalInSection}
                                                            </span>
                                                            <ChevronDown
                                                                aria-hidden
                                                                className={cn(
                                                                    'size-4 text-ink-muted transition-transform',
                                                                    isCollapsed &&
                                                                        '-rotate-90',
                                                                )}
                                                            />
                                                        </div>
                                                    </button>

                                                    {!isCollapsed && (
                                                        <div className="space-y-2.5">
                                                            {section.groups.map(
                                                                (grp) => {
                                                                    const gMeta =
                                                                        getGroupMeta(
                                                                            grp.group,
                                                                        );
                                                                    const GIcon =
                                                                        gMeta.icon;
                                                                    const originalGroup =
                                                                        permissionGroups.find(
                                                                            (
                                                                                orig,
                                                                            ) =>
                                                                                orig.group ===
                                                                                grp.group,
                                                                        ) ??
                                                                        grp;
                                                                    const checkedInGroup =
                                                                        originalGroup.permissions.filter(
                                                                            (
                                                                                p,
                                                                            ) =>
                                                                                pending.has(
                                                                                    p.name,
                                                                                ),
                                                                        ).length;
                                                                    const allChecked =
                                                                        checkedInGroup ===
                                                                        originalGroup
                                                                            .permissions
                                                                            .length;

                                                                    return (
                                                                        <div
                                                                            key={
                                                                                grp.group
                                                                            }
                                                                            className="overflow-hidden rounded-xl border border-border bg-card shadow-xs"
                                                                        >
                                                                            <div className="flex items-center justify-between gap-2 border-b border-border/70 bg-surface-raised/40 px-3.5 py-2.5">
                                                                                <div className="flex min-w-0 items-center gap-2.5">
                                                                                    <span className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-border bg-card text-brand">
                                                                                        <GIcon
                                                                                            aria-hidden
                                                                                            className="size-3.5"
                                                                                        />
                                                                                    </span>
                                                                                    <div className="min-w-0">
                                                                                        <div className="flex items-center gap-1.5">
                                                                                            <span className="truncate text-xs font-semibold text-ink">
                                                                                                {
                                                                                                    gMeta.label
                                                                                                }
                                                                                            </span>
                                                                                            <span className="font-mono text-[10px] text-ink-subtle">
                                                                                                {checkedInGroup}
                                                                                                /
                                                                                                {
                                                                                                    originalGroup
                                                                                                        .permissions
                                                                                                        .length
                                                                                                }
                                                                                            </span>
                                                                                        </div>
                                                                                        <p className="truncate text-[11px] text-ink-muted">
                                                                                            {
                                                                                                gMeta.description
                                                                                            }
                                                                                        </p>
                                                                                    </div>
                                                                                </div>

                                                                                {!readOnly && (
                                                                                    <Button
                                                                                        type="button"
                                                                                        variant="ghost"
                                                                                        size="sm"
                                                                                        onClick={() =>
                                                                                            toggleGroup(
                                                                                                originalGroup,
                                                                                                !allChecked,
                                                                                            )
                                                                                        }
                                                                                        className="h-7 shrink-0 px-2 text-[11px] font-medium text-brand hover:bg-brand-soft hover:text-brand-deep"
                                                                                    >
                                                                                        {allChecked
                                                                                            ? 'Kosongkan'
                                                                                            : 'Pilih semua'}
                                                                                    </Button>
                                                                                )}
                                                                            </div>

                                                                            <div className="divide-y divide-border/60">
                                                                                {grp.permissions.map(
                                                                                    (
                                                                                        perm,
                                                                                    ) => {
                                                                                        const pMeta =
                                                                                            getPermissionMeta(
                                                                                                perm.name,
                                                                                            );
                                                                                        const checked =
                                                                                            pending.has(
                                                                                                perm.name,
                                                                                            );
                                                                                        const isLocked =
                                                                                            lockedSet.has(
                                                                                                perm.name,
                                                                                            );
                                                                                        const disabled =
                                                                                            readOnly ||
                                                                                            isLocked;
                                                                                        const changed =
                                                                                            initialSet.has(
                                                                                                perm.name,
                                                                                            ) !==
                                                                                            checked;

                                                                                        return (
                                                                                            <label
                                                                                                key={
                                                                                                    perm.id
                                                                                                }
                                                                                                htmlFor={`drawer-perm-${perm.id}`}
                                                                                                className={cn(
                                                                                                    'flex items-start gap-3 px-3.5 py-2.5 transition-colors',
                                                                                                    disabled
                                                                                                        ? 'cursor-default'
                                                                                                        : 'cursor-pointer hover:bg-surface-sunken/60',
                                                                                                    changed &&
                                                                                                        'bg-brand-soft/35',
                                                                                                )}
                                                                                            >
                                                                                                <Checkbox
                                                                                                    id={`drawer-perm-${perm.id}`}
                                                                                                    checked={
                                                                                                        checked
                                                                                                    }
                                                                                                    disabled={
                                                                                                        disabled
                                                                                                    }
                                                                                                    onCheckedChange={() =>
                                                                                                        toggleOne(
                                                                                                            perm.name,
                                                                                                        )
                                                                                                    }
                                                                                                    className="mt-0.5"
                                                                                                />
                                                                                                <div className="min-w-0 flex-1">
                                                                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                                                                        <span className="text-xs font-medium text-ink">
                                                                                                            {
                                                                                                                pMeta.label
                                                                                                            }
                                                                                                        </span>
                                                                                                        <span className="rounded bg-surface-sunken px-1.5 py-0.5 font-mono text-[10px] text-ink-muted">
                                                                                                            {
                                                                                                                perm.name
                                                                                                            }
                                                                                                        </span>
                                                                                                        {isLocked && (
                                                                                                            <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/35 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                                                                                                                <Lock
                                                                                                                    aria-hidden
                                                                                                                    className="size-2.5"
                                                                                                                />
                                                                                                                DIKUNCI
                                                                                                            </span>
                                                                                                        )}
                                                                                                    </div>
                                                                                                    <p className="mt-0.5 text-[11px] leading-snug text-ink-muted">
                                                                                                        {
                                                                                                            pMeta.description
                                                                                                        }
                                                                                                    </p>
                                                                                                </div>
                                                                                            </label>
                                                                                        );
                                                                                    },
                                                                                )}
                                                                            </div>
                                                                        </div>
                                                                    );
                                                                },
                                                            )}
                                                        </div>
                                                    )}
                                                </section>
                                            );
                                        })
                                    )}
                                </div>

                                {/* Sticky Footer */}
                                <SheetFooter className="border-t border-border bg-card px-6 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                                    <div className="flex items-center gap-2 text-xs text-ink-muted">
                                        <span className="font-medium text-ink tabular-nums">
                                            {pending.size}
                                        </span>{' '}
                                        izin dipilih
                                        {dirty && (
                                            <span className="rounded-full bg-brand-soft px-2 py-0.5 font-mono text-[11px] font-semibold text-brand-deep dark:text-brand-strong">
                                                {changedCount} berubah
                                            </span>
                                        )}
                                    </div>

                                    <div className="flex flex-wrap items-center gap-2">
                                        {dirty && !readOnly && (
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="sm"
                                                onClick={() =>
                                                    setPending(
                                                        new Set(initialSet),
                                                    )
                                                }
                                                disabled={saving}
                                            >
                                                <RotateCcw
                                                    aria-hidden
                                                    className="size-3.5"
                                                />
                                                Reset
                                            </Button>
                                        )}
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            onClick={onClose}
                                            disabled={saving}
                                        >
                                            Tutup
                                        </Button>
                                        {!readOnly && (
                                            <Button
                                                type="button"
                                                size="sm"
                                                onClick={save}
                                                disabled={!dirty || saving}
                                            >
                                                {saving && (
                                                    <LoaderCircle
                                                        aria-hidden
                                                        className="size-3.5 animate-spin"
                                                    />
                                                )}
                                                Simpan Perubahan
                                            </Button>
                                        )}
                                    </div>
                                </SheetFooter>
                            </>
                        )}
                    </>
                )}
            </SheetContent>
        </Sheet>
    );
}

export default function Roles({
    roles,
    filters,
    permissionGroups,
    authRoles = [],
    protectedPermissions = ['role.read', 'role.update'],
    stats,
    errors,
}: PageProps) {
    const { flash, auth } = usePage<FlashProps>().props;
    const isSuperAdminUser = Boolean(auth?.isSuperAdmin);
    const canUpdateRoles = Boolean(auth?.can?.['role.update']);
    const canDeleteRoles = Boolean(auth?.can?.['role.delete']);

    const [searchTerm, setSearchTerm] = useState(filters.search);
    const [applied, setApplied] = useState(filters.search);
    const [navigating, setNavigating] = useState(false);

    const [drawerRoleId, setDrawerRoleId] = useState<number | null>(null);
    const [renameTarget, setRenameTarget] = useState<RoleRow | null>(null);
    const [deleteTarget, setDeleteTarget] = useState<RoleRow | null>(null);

    useEffect(() => {
        const timer = setTimeout(() => {
            if (applied !== searchTerm) {
                setApplied(searchTerm);
            }
        }, 300);
        return () => clearTimeout(timer);
    }, [searchTerm, applied]);

    useEffect(() => {
        if (filters.search === applied) return;

        setNavigating(true);
        router.get(
            index(),
            { search: applied },
            {
                preserveState: true,
                replace: true,
                onFinish: () => setNavigating(false),
            },
        );
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [applied]);

    useEffect(() => {
        setSearchTerm(filters.search);
        setApplied(filters.search);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [roles.current_page]);

    const sortedRoles = useMemo(
        () =>
            [...roles.data].sort(
                (a, b) =>
                    getRoleMeta(a.name).rank - getRoleMeta(b.name).rank ||
                    a.name.localeCompare(b.name),
            ),
        [roles.data],
    );

    const drawerRole = useMemo(
        () => sortedRoles.find((r) => r.id === drawerRoleId) ?? null,
        [sortedRoles, drawerRoleId],
    );

    const totalCatalogPermissions = useMemo(
        () =>
            stats?.totalPermissions ??
            permissionGroups.reduce(
                (sum, group) => sum + group.permissions.length,
                0,
            ),
        [stats, permissionGroups],
    );

    return (
        <>
            <Head title="Peran & Izin" />

            <div className="space-y-5">
                <AccessControlHeader
                    activeTab="roles"
                    action={<CreateRoleAction templateRoles={sortedRoles} />}
                />

                {flash?.success && (
                    <Alert role="status">
                        <AlertDescription>{flash.success}</AlertDescription>
                    </Alert>
                )}

                {flash?.error && (
                    <Alert variant="destructive" role="alert">
                        <AlertDescription>{flash.error}</AlertDescription>
                    </Alert>
                )}

                {errors?.role && (
                    <Alert variant="destructive" role="alert">
                        <AlertDescription>{errors.role}</AlertDescription>
                    </Alert>
                )}

                {errors?.permissions && !drawerRole && (
                    <Alert variant="destructive" role="alert">
                        <AlertDescription>{errors.permissions}</AlertDescription>
                    </Alert>
                )}

                {/* 4-cell Enterprise Stat Strip */}
                <section
                    aria-label="Ringkasan peran dan izin"
                    className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border shadow-card sm:grid-cols-4"
                >
                    <div className="bg-card px-4 py-3.5">
                        <p className="text-[11px] font-semibold tracking-[0.05em] text-ink-muted uppercase">
                            Total Peran
                        </p>
                        <div className="mt-1.5 flex items-baseline gap-2">
                            <span className="font-sans text-[24px] leading-none font-bold tracking-[-0.02em] text-ink tabular-nums">
                                {stats?.totalRoles ?? roles.total}
                            </span>
                            <span className="text-[11px] text-ink-subtle">
                                {stats?.systemRoles ?? 0} sistem ·{' '}
                                {stats?.customRoles ?? 0} kustom
                            </span>
                        </div>
                    </div>

                    <div className="bg-card px-4 py-3.5">
                        <p className="text-[11px] font-semibold tracking-[0.05em] text-ink-muted uppercase">
                            Izin Tersedia
                        </p>
                        <div className="mt-1.5 flex items-baseline gap-2">
                            <span className="font-sans text-[24px] leading-none font-bold tracking-[-0.02em] text-ink tabular-nums">
                                {totalCatalogPermissions}
                            </span>
                            <span className="text-[11px] text-ink-subtle">
                                izin aktif di katalog
                            </span>
                        </div>
                    </div>

                    <div className="bg-card px-4 py-3.5">
                        <p className="text-[11px] font-semibold tracking-[0.05em] text-ink-muted uppercase">
                            Modul Terdaftar
                        </p>
                        <div className="mt-1.5 flex items-baseline gap-2">
                            <span className="font-sans text-[24px] leading-none font-bold tracking-[-0.02em] text-ink tabular-nums">
                                {stats?.totalGroups ?? permissionGroups.length}
                            </span>
                            <span className="text-[11px] text-ink-subtle">
                                grup resource
                            </span>
                        </div>
                    </div>

                    <div className="bg-card px-4 py-3.5">
                        <p className="text-[11px] font-semibold tracking-[0.05em] text-ink-muted uppercase">
                            Pengguna Memiliki Peran
                        </p>
                        <div className="mt-1.5 flex items-baseline gap-2">
                            <span className="font-sans text-[24px] leading-none font-bold tracking-[-0.02em] text-ink tabular-nums">
                                {stats?.assignedUsers ?? 0}
                            </span>
                            <span className="text-[11px] text-ink-subtle">
                                akun tertaut peran
                            </span>
                        </div>
                    </div>
                </section>

                {/* Roles Directory Table Card */}
                <section className="overflow-hidden rounded-xl border border-border bg-card shadow-card">
                    {/* Search & Filter Bar */}
                    <div className="flex flex-col gap-3 border-b border-border bg-surface-raised/60 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                        <div className="relative w-full sm:max-w-xs">
                            <Search
                                aria-hidden
                                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-subtle"
                            />
                            <Input
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                                placeholder="Cari peran..."
                                className="h-9 pl-9 text-sm"
                                aria-label="Cari peran"
                            />
                        </div>

                        <p className="text-xs text-ink-muted">
                            Klik{' '}
                            <span className="font-medium text-ink">
                                Atur Izin
                            </span>{' '}
                            atau baris peran untuk membuka matriks izin per
                            modul.
                        </p>
                    </div>

                    {sortedRoles.length === 0 ? (
                        <div className="flex flex-col items-center justify-center gap-2 px-6 py-16 text-center">
                            <SearchX
                                aria-hidden
                                className="size-8 text-ink-subtle"
                            />
                            <p className="text-sm font-semibold text-ink">
                                {applied
                                    ? 'Peran tidak ditemukan.'
                                    : 'Belum ada peran terdaftar.'}
                            </p>
                            {applied && (
                                <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setSearchTerm('')}
                                >
                                    Bersihkan pencarian
                                </Button>
                            )}
                        </div>
                    ) : (
                        <div
                            className={cn(
                                'overflow-x-auto transition-opacity',
                                navigating && 'opacity-60',
                            )}
                        >
                            <Table>
                                <TableHeader>
                                    <TableRow className="bg-surface-raised/60">
                                        <TableHead className="min-w-[260px]">
                                            Peran & Deskripsi
                                        </TableHead>
                                        <TableHead className="min-w-[220px]">
                                            Cakupan Modul
                                        </TableHead>
                                        <TableHead className="w-[100px] text-right">
                                            Pengguna
                                        </TableHead>
                                        <TableHead className="w-[170px]">
                                            Izin Aktif
                                        </TableHead>
                                        <TableHead className="w-[160px] text-right">
                                            Aksi
                                        </TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {sortedRoles.map((role) => {
                                        const meta = getRoleMeta(role.name);
                                        const tierBadge =
                                            ROLE_TIER_BADGE[meta.tier];
                                        const isSuper =
                                            role.name === 'super_admin';
                                        const isSelf = authRoles.includes(
                                            role.name,
                                        );
                                        const renameBlocked = role.is_system;
                                        const deleteBlocked =
                                            role.is_system ||
                                            role.users_count > 0;

                                        const uniqueModules = Array.from(
                                            new Set(
                                                role.permissions.map((p) =>
                                                    resourceOf(p.name),
                                                ),
                                            ),
                                        ).sort(
                                            (a, b) =>
                                                getGroupMeta(a).order -
                                                getGroupMeta(b).order,
                                        );

                                        const coveragePct =
                                            totalCatalogPermissions > 0
                                                ? Math.round(
                                                      (role.permissions.length /
                                                          totalCatalogPermissions) *
                                                          100,
                                                  )
                                                : 0;

                                        return (
                                            <TableRow
                                                key={role.id}
                                                onClick={() =>
                                                    setDrawerRoleId(role.id)
                                                }
                                                className="cursor-pointer transition-colors hover:bg-surface-sunken/50"
                                            >
                                                <TableCell className="py-3.5 align-top">
                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                        <span className="text-sm font-semibold text-ink">
                                                            {meta.label}
                                                        </span>
                                                        <span className="rounded bg-surface-sunken px-1.5 py-0.5 font-mono text-[11px] text-ink-muted">
                                                            {role.name}
                                                        </span>
                                                        <span
                                                            className={cn(
                                                                'inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium',
                                                                tierBadge.className,
                                                            )}
                                                        >
                                                            {tierBadge.label}
                                                        </span>
                                                        {isSelf && (
                                                            <span className="inline-flex items-center rounded-full border border-brand/30 bg-brand-soft px-2 py-0.5 text-[10px] font-semibold text-brand-deep dark:text-brand-strong">
                                                                Peran Anda
                                                            </span>
                                                        )}
                                                    </div>
                                                    <p className="mt-1 line-clamp-2 max-w-md text-xs text-ink-muted">
                                                        {meta.description}
                                                    </p>
                                                </TableCell>

                                                <TableCell className="py-3.5 align-top">
                                                    {isSuper ? (
                                                        <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/35 bg-amber-500/10 px-2.5 py-0.5 text-xs font-medium text-amber-700 dark:text-amber-300">
                                                            <Lock
                                                                aria-hidden
                                                                className="size-3"
                                                            />
                                                            Semua Modul (Bypass)
                                                        </span>
                                                    ) : uniqueModules.length ===
                                                      0 ? (
                                                        <span className="text-xs text-ink-subtle italic">
                                                            Belum ada izin
                                                        </span>
                                                    ) : (
                                                        <div className="flex flex-wrap items-center gap-1">
                                                            {uniqueModules
                                                                .slice(0, 3)
                                                                .map((mod) => (
                                                                    <span
                                                                        key={mod}
                                                                        className="inline-flex items-center rounded-md border border-border bg-surface-raised px-2 py-0.5 text-[11px] font-medium text-ink"
                                                                    >
                                                                        {
                                                                            getGroupMeta(
                                                                                mod,
                                                                            )
                                                                                .label
                                                                        }
                                                                    </span>
                                                                ))}
                                                            {uniqueModules.length >
                                                                3 && (
                                                                <span className="inline-flex items-center rounded-md bg-surface-sunken px-1.5 py-0.5 text-[11px] font-medium text-ink-muted">
                                                                    +
                                                                    {uniqueModules.length -
                                                                        3}{' '}
                                                                    modul
                                                                </span>
                                                            )}
                                                        </div>
                                                    )}
                                                </TableCell>

                                                <TableCell className="py-3.5 text-right align-top">
                                                    <span className="inline-flex items-center justify-end gap-1 text-sm font-medium text-ink tabular-nums">
                                                        {role.users_count}
                                                    </span>
                                                </TableCell>

                                                <TableCell className="py-3.5 align-top">
                                                    {isSuper ? (
                                                        <span className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                                                            Penuh (Bypass Gate)
                                                        </span>
                                                    ) : (
                                                        <div className="space-y-1.5">
                                                            <div className="flex items-center justify-between text-xs tabular-nums">
                                                                <span className="font-semibold text-ink">
                                                                    {
                                                                        role
                                                                            .permissions
                                                                            .length
                                                                    }{' '}
                                                                    /{' '}
                                                                    {
                                                                        totalCatalogPermissions
                                                                    }
                                                                </span>
                                                                <span className="text-[11px] text-ink-muted">
                                                                    {coveragePct}
                                                                    %
                                                                </span>
                                                            </div>
                                                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-sunken">
                                                                <div
                                                                    className={cn(
                                                                        'h-full rounded-full transition-all',
                                                                        coveragePct >=
                                                                            75
                                                                            ? 'bg-emerald-500'
                                                                            : coveragePct >
                                                                                0
                                                                              ? 'bg-brand'
                                                                              : 'bg-transparent',
                                                                    )}
                                                                    style={{
                                                                        width: `${coveragePct}%`,
                                                                    }}
                                                                />
                                                            </div>
                                                        </div>
                                                    )}
                                                </TableCell>

                                                <TableCell
                                                    className="py-3.5 text-right align-top"
                                                    onClick={(e) =>
                                                        e.stopPropagation()
                                                    }
                                                >
                                                    <div className="inline-flex items-center justify-end gap-1">
                                                        <Button
                                                            type="button"
                                                            variant="outline"
                                                            size="sm"
                                                            onClick={() =>
                                                                setDrawerRoleId(
                                                                    role.id,
                                                                )
                                                            }
                                                            className="h-8 gap-1.5 text-xs"
                                                        >
                                                            <SlidersHorizontal
                                                                aria-hidden
                                                                className="size-3.5"
                                                            />
                                                            {canUpdateRoles &&
                                                            !isSuper
                                                                ? 'Atur Izin'
                                                                : 'Detail'}
                                                        </Button>

                                                        {(canUpdateRoles ||
                                                            canDeleteRoles) && (
                                                            <DropdownMenu
                                                                modal={false}
                                                            >
                                                                <DropdownMenuTrigger
                                                                    asChild
                                                                >
                                                                    <Button
                                                                        variant="ghost"
                                                                        size="icon"
                                                                        className="size-8"
                                                                        aria-label={`Aksi lain untuk ${meta.label}`}
                                                                    >
                                                                        <MoreHorizontal
                                                                            aria-hidden
                                                                            className="size-4"
                                                                        />
                                                                    </Button>
                                                                </DropdownMenuTrigger>
                                                                <DropdownMenuContent
                                                                    align="end"
                                                                    className="w-56"
                                                                >
                                                                    <DropdownMenuItem
                                                                        onSelect={() =>
                                                                            setDrawerRoleId(
                                                                                role.id,
                                                                            )
                                                                        }
                                                                    >
                                                                        <KeyRound
                                                                            aria-hidden
                                                                            className="size-4"
                                                                        />
                                                                        {canUpdateRoles &&
                                                                        !isSuper
                                                                            ? 'Atur matriks izin'
                                                                            : 'Lihat detail izin'}
                                                                    </DropdownMenuItem>
                                                                    {canUpdateRoles && (
                                                                        <DropdownMenuItem
                                                                            disabled={
                                                                                renameBlocked
                                                                            }
                                                                            onSelect={() =>
                                                                                !renameBlocked &&
                                                                                setRenameTarget(
                                                                                    role,
                                                                                )
                                                                            }
                                                                        >
                                                                            <Pencil
                                                                                aria-hidden
                                                                                className="size-4"
                                                                            />
                                                                            <span>
                                                                                Ubah
                                                                                nama
                                                                                {renameBlocked &&
                                                                                    ' (Terkunci)'}
                                                                            </span>
                                                                        </DropdownMenuItem>
                                                                    )}
                                                                    {canDeleteRoles && (
                                                                        <>
                                                                            <DropdownMenuSeparator />
                                                                            <DropdownMenuItem
                                                                                variant="destructive"
                                                                                disabled={
                                                                                    deleteBlocked
                                                                                }
                                                                                onSelect={() =>
                                                                                    !deleteBlocked &&
                                                                                    setDeleteTarget(
                                                                                        role,
                                                                                    )
                                                                                }
                                                                            >
                                                                                <Trash2
                                                                                    aria-hidden
                                                                                    className="size-4"
                                                                                />
                                                                                <span>
                                                                                    Hapus
                                                                                    peran
                                                                                    {deleteBlocked &&
                                                                                        (role.is_system
                                                                                            ? ' (Sistem)'
                                                                                            : ' (Dipakai)')}
                                                                                </span>
                                                                            </DropdownMenuItem>
                                                                        </>
                                                                    )}
                                                                </DropdownMenuContent>
                                                            </DropdownMenu>
                                                        )}
                                                    </div>
                                                </TableCell>
                                            </TableRow>
                                        );
                                    })}
                                </TableBody>
                            </Table>
                        </div>
                    )}

                    {roles.last_page > 1 && (
                        <div className="flex items-center justify-between border-t border-border px-4 py-3">
                            <p className="text-xs text-ink-muted tabular-nums">
                                Menampilkan {roles.from ?? 0}–{roles.to ?? 0}{' '}
                                dari {roles.total} peran
                            </p>
                            <div className="flex items-center gap-1">
                                {roles.prev_page_url ? (
                                    <Button
                                        variant="outline"
                                        size="icon"
                                        className="size-8"
                                        asChild
                                    >
                                        <Link
                                            href={roles.prev_page_url}
                                            preserveScroll
                                            aria-label="Halaman sebelumnya"
                                        >
                                            <ChevronLeft
                                                aria-hidden
                                                className="size-4"
                                            />
                                        </Link>
                                    </Button>
                                ) : (
                                    <Button
                                        variant="outline"
                                        size="icon"
                                        className="size-8"
                                        disabled
                                        aria-label="Halaman sebelumnya"
                                    >
                                        <ChevronLeft
                                            aria-hidden
                                            className="size-4"
                                        />
                                    </Button>
                                )}
                                {roles.next_page_url ? (
                                    <Button
                                        variant="outline"
                                        size="icon"
                                        className="size-8"
                                        asChild
                                    >
                                        <Link
                                            href={roles.next_page_url}
                                            preserveScroll
                                            aria-label="Halaman berikutnya"
                                        >
                                            <ChevronRight
                                                aria-hidden
                                                className="size-4"
                                            />
                                        </Link>
                                    </Button>
                                ) : (
                                    <Button
                                        variant="outline"
                                        size="icon"
                                        className="size-8"
                                        disabled
                                        aria-label="Halaman berikutnya"
                                    >
                                        <ChevronRight
                                            aria-hidden
                                            className="size-4"
                                        />
                                    </Button>
                                )}
                            </div>
                        </div>
                    )}
                </section>
            </div>

            <RolePermissionDrawer
                role={drawerRole}
                allRoles={sortedRoles}
                permissionGroups={permissionGroups}
                authRoles={authRoles}
                protectedPermissions={protectedPermissions}
                isSuperAdminUser={isSuperAdminUser}
                canUpdate={canUpdateRoles}
                serverError={errors?.permissions}
                onClose={() => setDrawerRoleId(null)}
            />

            {renameTarget && (
                <RenameDialog
                    role={renameTarget}
                    onClose={() => setRenameTarget(null)}
                />
            )}

            {deleteTarget && (
                <DeleteDialog
                    role={deleteTarget}
                    onClose={() => setDeleteTarget(null)}
                />
            )}
        </>
    );
}

Roles.layout = {
    breadcrumbs: [
        { title: 'Pengaturan', href: '/settings' },
        { title: 'Peran & Izin' },
    ],
};
