import { Form, Head, usePage } from '@inertiajs/react';
import type { InertiaConfig } from '@inertiajs/core';
import {
    BadgeCheck,
    Building2,
    KeyRound,
    Loader2,
    Lock,
    Monitor,
    Moon,
    Palette,
    Save,
    ShieldCheck,
    Sun,
    User as UserIcon,
} from 'lucide-react';
import { useRef } from 'react';
import ProfileController from '@/actions/App/Http/Controllers/Settings/ProfileController';
import SecurityController from '@/actions/App/Http/Controllers/Settings/SecurityController';
import DeleteUser from '@/components/delete-user';
import InputError from '@/components/input-error';
import PasswordInput from '@/components/password-input';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
    useAppearance,
    type Appearance as AppearanceMode,
} from '@/hooks/use-appearance';
import { useInitials } from '@/hooks/use-initials';
import { cn } from '@/lib/utils';
import { edit } from '@/routes/profile';

type AccountMeta = {
    isSso: boolean;
    nik: string | null;
    department: string | null;
    position: string | null;
    branchName: string | null;
    branchCode: string | null;
    emailVerified: boolean;
};

type Props = {
    passwordRules?: string;
    accountMeta?: AccountMeta;
};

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
    viewer: 'Viewer',
};

const APPEARANCE_OPTIONS: {
    value: AppearanceMode;
    label: string;
    icon: typeof Sun;
}[] = [
    { value: 'light', label: 'Terang', icon: Sun },
    { value: 'dark', label: 'Gelap', icon: Moon },
    { value: 'system', label: 'Sistem', icon: Monitor },
];

export default function Profile({
    passwordRules = '',
    accountMeta,
}: Props) {
    const { auth } = usePage<InertiaConfig['sharedPageProps']>().props;
    const getInitials = useInitials();
    const { appearance, updateAppearance } = useAppearance();

    const passwordInput = useRef<HTMLInputElement>(null);
    const currentPasswordInput = useRef<HTMLInputElement>(null);

    const user = auth?.user;
    const primaryRoleKey = user?.roles?.[0] ?? null;
    const primaryRoleLabel = auth?.isSuperAdmin
        ? 'Super Admin'
        : primaryRoleKey
          ? (ROLE_LABELS[primaryRoleKey] ?? primaryRoleKey)
          : 'Pengguna';

    const meta = accountMeta ?? {
        isSso: false,
        nik: null,
        department: null,
        position: null,
        branchName: null,
        branchCode: null,
        emailVerified: Boolean(user?.email_verified_at),
    };

    return (
        <>
            <Head title="Profil & Keamanan" />

            <div className="mx-auto w-full max-w-4xl space-y-5">
                {/* 1. Compact Profile Identity Header */}
                <section
                    aria-label="Identitas akun"
                    className="rounded-xl border border-border bg-card p-5 shadow-card sm:p-6"
                >
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex min-w-0 items-center gap-4">
                            <Avatar className="size-14 shrink-0 border border-border shadow-2xs">
                                <AvatarImage
                                    src={user?.avatar}
                                    alt={user?.name ?? 'Pengguna'}
                                />
                                <AvatarFallback className="bg-brand-deep text-sm font-semibold text-white">
                                    {getInitials(user?.name ?? 'U')}
                                </AvatarFallback>
                            </Avatar>

                            <div className="min-w-0 space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                    <h1 className="truncate text-lg font-bold tracking-tight text-ink">
                                        {user?.name}
                                    </h1>
                                    <span className="inline-flex items-center rounded-md border border-brand/20 bg-brand-soft px-2 py-0.5 text-[11px] font-semibold text-brand">
                                        {primaryRoleLabel}
                                    </span>
                                </div>
                                <p className="truncate text-sm text-ink-muted">
                                    {user?.email}
                                </p>
                                {(meta.branchName ||
                                    meta.department ||
                                    meta.position ||
                                    meta.nik) && (
                                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 text-xs text-ink-subtle">
                                        {meta.branchName && (
                                            <span className="inline-flex items-center gap-1">
                                                <Building2
                                                    aria-hidden="true"
                                                    className="size-3.5 text-ink-muted"
                                                />
                                                {meta.branchName}
                                            </span>
                                        )}
                                        {(meta.position || meta.department) && (
                                            <span className="truncate">
                                                {[meta.position, meta.department]
                                                    .filter(Boolean)
                                                    .join(' · ')}
                                            </span>
                                        )}
                                        {meta.nik && (
                                            <span className="font-mono text-[11px] text-ink-muted">
                                                NIK {meta.nik}
                                            </span>
                                        )}
                                    </div>
                                )}
                            </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-raised px-2.5 py-1 text-[11px] font-medium text-ink-muted">
                                <KeyRound
                                    aria-hidden="true"
                                    className="size-3 text-brand"
                                />
                                {meta.isSso ? 'SSO OptiGate' : 'Akun Lokal'}
                            </span>
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-success-subtle px-2.5 py-1 text-[11px] font-semibold text-success dark:border-emerald-500/30">
                                <span
                                    aria-hidden="true"
                                    className="size-1.5 rounded-full bg-success"
                                />
                                Sesi Aktif
                            </span>
                        </div>
                    </div>
                </section>

                {/* 2. Balanced 2-Column Core Cards: Informasi Profil + Keamanan Akun */}
                <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                    {/* Left: Informasi Profil */}
                    <section
                        aria-label="Informasi profil"
                        className="flex flex-col rounded-xl border border-border bg-card p-5 shadow-card sm:p-6 lg:col-span-6"
                    >
                        <div className="flex items-start gap-3 border-b border-border/70 pb-4">
                            <span
                                aria-hidden="true"
                                className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-brand/20 bg-brand-soft text-brand"
                            >
                                <UserIcon className="size-4" />
                            </span>
                            <div className="min-w-0">
                                <h2 className="text-sm font-semibold text-ink">
                                    Informasi Profil
                                </h2>
                                <p className="text-xs text-ink-muted">
                                    Perbarui nama dan alamat email identitas akun Anda.
                                </p>
                            </div>
                        </div>

                        <Form
                            {...ProfileController.update.form()}
                            options={{ preserveScroll: true }}
                            className="mt-5 flex flex-1 flex-col justify-between gap-5"
                        >
                            {({ processing, errors }) => (
                                <>
                                    <div className="space-y-4">
                                        <div className="grid gap-1.5">
                                            <Label htmlFor="name">
                                                Nama Lengkap
                                            </Label>
                                            <Input
                                                id="name"
                                                name="name"
                                                className="h-9.5 w-full"
                                                defaultValue={user?.name ?? ''}
                                                required
                                                autoComplete="name"
                                                placeholder="Nama lengkap"
                                            />
                                            <InputError message={errors.name} />
                                        </div>

                                        <div className="grid gap-1.5">
                                            <Label htmlFor="email">
                                                Alamat Email
                                            </Label>
                                            <Input
                                                id="email"
                                                name="email"
                                                type="email"
                                                className="h-9.5 w-full"
                                                defaultValue={user?.email ?? ''}
                                                required
                                                autoComplete="username"
                                                placeholder="nama@perusahaan.com"
                                            />
                                            <InputError
                                                message={errors.email}
                                            />
                                        </div>
                                    </div>

                                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-4">
                                        <span className="inline-flex items-center gap-1.5 text-xs text-ink-muted">
                                            <BadgeCheck
                                                aria-hidden="true"
                                                className={cn(
                                                    'size-3.5',
                                                    meta.emailVerified
                                                        ? 'text-success'
                                                        : 'text-ink-subtle',
                                                )}
                                            />
                                            {meta.emailVerified
                                                ? 'Email terverifikasi'
                                                : 'Belum terverifikasi'}
                                        </span>

                                        <Button
                                            disabled={processing}
                                            data-test="update-profile-button"
                                            className="h-9 px-4"
                                        >
                                            {processing ? (
                                                <Loader2
                                                    aria-hidden="true"
                                                    className="size-4 animate-spin"
                                                />
                                            ) : (
                                                <Save
                                                    aria-hidden="true"
                                                    className="size-4"
                                                />
                                            )}
                                            {processing
                                                ? 'Menyimpan...'
                                                : 'Simpan Profil'}
                                        </Button>
                                    </div>
                                </>
                            )}
                        </Form>
                    </section>

                    {/* Right: Keamanan & Ubah Password */}
                    <section
                        id="keamanan"
                        aria-label="Keamanan akun"
                        className="flex flex-col rounded-xl border border-border bg-card p-5 shadow-card sm:p-6 lg:col-span-6"
                    >
                        <div className="flex items-start gap-3 border-b border-border/70 pb-4">
                            <span
                                aria-hidden="true"
                                className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-brand/20 bg-brand-soft text-brand"
                            >
                                <ShieldCheck className="size-4" />
                            </span>
                            <div className="min-w-0">
                                <h2 className="text-sm font-semibold text-ink">
                                    Keamanan & Kata Sandi
                                </h2>
                                <p className="text-xs text-ink-muted">
                                    Ubah kata sandi secara berkala untuk menjaga keamanan akun.
                                </p>
                            </div>
                        </div>

                        {meta.isSso && (
                            <p className="mt-4 rounded-lg border border-border bg-surface-raised/70 px-3 py-2 text-xs text-ink-muted">
                                Login utama memakai SSO OptiGate. Form ini memperbarui kata sandi lokal cadangan.
                            </p>
                        )}

                        <Form
                            {...SecurityController.update.form()}
                            options={{ preserveScroll: true }}
                            resetOnError={[
                                'password',
                                'password_confirmation',
                                'current_password',
                            ]}
                            resetOnSuccess
                            onError={(errors) => {
                                if (errors.password) {
                                    passwordInput.current?.focus();
                                }

                                if (errors.current_password) {
                                    currentPasswordInput.current?.focus();
                                }
                            }}
                            className="mt-5 flex flex-1 flex-col justify-between gap-5"
                        >
                            {({ errors, processing }) => (
                                <>
                                    <div className="space-y-3.5">
                                        <div className="grid gap-1.5">
                                            <Label htmlFor="current_password">
                                                Kata Sandi Saat Ini
                                            </Label>
                                            <PasswordInput
                                                id="current_password"
                                                ref={currentPasswordInput}
                                                name="current_password"
                                                className="h-9.5 w-full"
                                                autoComplete="current-password"
                                                placeholder="Kata sandi saat ini"
                                            />
                                            <InputError
                                                message={
                                                    errors.current_password
                                                }
                                            />
                                        </div>

                                        <div className="grid gap-1.5">
                                            <Label htmlFor="password">
                                                Kata Sandi Baru
                                            </Label>
                                            <PasswordInput
                                                id="password"
                                                ref={passwordInput}
                                                name="password"
                                                className="h-9.5 w-full"
                                                autoComplete="new-password"
                                                placeholder="Kata sandi baru"
                                                passwordrules={passwordRules}
                                            />
                                            <InputError
                                                message={errors.password}
                                            />
                                        </div>

                                        <div className="grid gap-1.5">
                                            <Label htmlFor="password_confirmation">
                                                Konfirmasi Kata Sandi
                                            </Label>
                                            <PasswordInput
                                                id="password_confirmation"
                                                name="password_confirmation"
                                                className="h-9.5 w-full"
                                                autoComplete="new-password"
                                                placeholder="Ulangi kata sandi baru"
                                                passwordrules={passwordRules}
                                            />
                                            <InputError
                                                message={
                                                    errors.password_confirmation
                                                }
                                            />
                                        </div>
                                    </div>

                                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-4">
                                        <span className="text-xs text-ink-subtle">
                                            Gunakan kombinasi huruf & angka
                                        </span>

                                        <Button
                                            disabled={processing}
                                            data-test="update-password-button"
                                            className="h-9 px-4"
                                        >
                                            {processing ? (
                                                <Loader2
                                                    aria-hidden="true"
                                                    className="size-4 animate-spin"
                                                />
                                            ) : (
                                                <Lock
                                                    aria-hidden="true"
                                                    className="size-4"
                                                />
                                            )}
                                            {processing
                                                ? 'Menyimpan...'
                                                : 'Perbarui Kata Sandi'}
                                        </Button>
                                    </div>
                                </>
                            )}
                        </Form>
                    </section>
                </div>

                {/* 3. Minimalist Tampilan Antarmuka Row */}
                <section
                    aria-label="Tampilan antarmuka"
                    className="flex flex-col gap-3 rounded-xl border border-border bg-card px-5 py-4 shadow-card sm:flex-row sm:items-center sm:justify-between sm:px-6"
                >
                    <div className="flex items-start gap-3">
                        <span
                            aria-hidden="true"
                            className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg border border-brand/20 bg-brand-soft text-brand"
                        >
                            <Palette className="size-4" />
                        </span>
                        <div>
                            <h2 className="text-sm font-semibold text-ink">
                                Tampilan Antarmuka
                            </h2>
                            <p className="text-xs text-ink-muted">
                                Sesuaikan tema terang, gelap, atau mengikuti perangkat Anda.
                            </p>
                        </div>
                    </div>

                    <div
                        role="radiogroup"
                        aria-label="Pilih tema antarmuka"
                        className="inline-grid grid-cols-3 gap-1 self-start rounded-lg border border-border bg-surface-sunken/80 p-1 sm:self-center"
                    >
                        {APPEARANCE_OPTIONS.map((option) => {
                            const Icon = option.icon;
                            const active = appearance === option.value;

                            return (
                                <button
                                    key={option.value}
                                    type="button"
                                    role="radio"
                                    aria-checked={active}
                                    onClick={() =>
                                        updateAppearance(option.value)
                                    }
                                    className={cn(
                                        'inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs transition-all focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none',
                                        active
                                            ? 'bg-card font-semibold text-ink shadow-2xs ring-1 ring-border/70'
                                            : 'font-medium text-ink-muted hover:text-ink',
                                    )}
                                >
                                    <Icon
                                        aria-hidden="true"
                                        className={cn(
                                            'size-3.5',
                                            active
                                                ? 'text-brand'
                                                : 'text-ink-subtle',
                                        )}
                                    />
                                    <span>{option.label}</span>
                                </button>
                            );
                        })}
                    </div>
                </section>

                {/* 4. Compact Danger Zone */}
                <DeleteUser />
            </div>
        </>
    );
}

Profile.layout = {
    breadcrumbs: [
        {
            title: 'Profil & Keamanan',
            href: edit(),
        },
    ],
};
