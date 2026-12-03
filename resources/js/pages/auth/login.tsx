import { Head, useForm } from '@inertiajs/react';
import {
    AlertCircle,
    ArrowRight,
    CheckCircle2,
    Eye,
    EyeOff,
    KeyRound,
    ShieldCheck,
} from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

type PageProps = {
    canResetPassword: boolean;
    status?: string;
    authMode?: 'local' | 'sso' | string;
    isLocalBypass?: boolean;
    ssoEnabled?: boolean;
    allowLocalLogin?: boolean;
    samlRedirectUrl?: string;
};

const HIGHLIGHTS = [
    {
        title: 'Work Order Terstruktur',
        desc: 'Pengajuan lintas departemen, persetujuan HOD, dan penugasan pelaksana dalam satu alur kerja.',
    },
    {
        title: 'Terintegrasi OptiGate SSO',
        desc: 'Satu akun perusahaan dengan sinkronisasi otomatis cabang, divisi, jabatan, dan karyawan.',
    },
    {
        title: 'Kontrol SLA & Eskalasi Real-Time',
        desc: 'Pemantauan target kerja 3–6 hari kerja lengkap dengan timer aktivitas dan arsip Work Data.',
    },
];

export default function Login({
    status,
    authMode = 'local',
    isLocalBypass = false,
    ssoEnabled = true,
    allowLocalLogin = true,
    samlRedirectUrl = '/saml/redirect',
}: PageProps) {
    const [showPassword, setShowPassword] = useState(false);

    const form = useForm({
        email: '',
        password: '',
        remember: false,
    });

    const errors = form.errors as Record<string, string | undefined>;
    const topError = errors.saml || errors.email || errors.password;

    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        form.post(isLocalBypass ? '/login?local=1' : '/login');
    };

    return (
        <>
            <Head title="Masuk" />

            <div className="grid min-h-svh grid-cols-1 bg-canvas lg:grid-cols-[1fr_1.05fr]">
                {/* Left Column: Sign-In Form */}
                <main className="flex flex-col justify-center px-6 py-10 sm:px-12 lg:px-16">
                    <div className="mx-auto w-full max-w-sm">
                        <div className="flex items-center gap-3">
                            <img
                                src="/images/ikon.png"
                                alt="Opti Works"
                                className="size-10 rounded-lg border border-border bg-white object-contain p-1 shadow-2xs"
                            />
                            <div className="leading-tight">
                                <span className="block text-[10px] font-semibold tracking-[0.16em] text-ink-subtle uppercase">
                                    Work Information System
                                </span>
                                <span className="block text-base font-bold tracking-tight text-ink">
                                    Opti Works
                                </span>
                            </div>
                        </div>

                        <h1 className="mt-8 text-2xl font-bold tracking-tight text-ink">
                            Masuk ke Akun Anda
                        </h1>
                        <p className="mt-1.5 text-sm text-ink-muted">
                            {ssoEnabled
                                ? 'Gunakan akun perusahaan melalui SSO OptiGate untuk akses cepat dan aman.'
                                : 'Masuk menggunakan kredensial akun karyawan Anda.'}
                        </p>

                        {authMode === 'sso' && isLocalBypass && (
                            <div
                                role="status"
                                className="mt-4 inline-flex items-center gap-1.5 rounded-md border border-amber-200 bg-warning-subtle px-2.5 py-1 text-[11px] font-medium text-warning"
                            >
                                <KeyRound className="size-3.5" aria-hidden="true" />
                                Mode login lokal darurat
                            </div>
                        )}

                        {status && (
                            <div
                                role="status"
                                className="mt-5 flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-success-subtle px-3.5 py-2.5 text-xs font-medium text-success"
                            >
                                <CheckCircle2
                                    className="mt-0.5 size-4 shrink-0"
                                    aria-hidden="true"
                                />
                                <span>{status}</span>
                            </div>
                        )}

                        {topError && (
                            <div
                                role="alert"
                                className="mt-5 flex items-start gap-2.5 rounded-lg border border-red-200 bg-danger-subtle px-3.5 py-2.5 text-xs font-medium text-danger"
                            >
                                <AlertCircle
                                    className="mt-0.5 size-4 shrink-0"
                                    aria-hidden="true"
                                />
                                <span>{topError}</span>
                            </div>
                        )}

                        {ssoEnabled && (
                            <a
                                href={samlRedirectUrl}
                                className="mt-6 inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[#1E3A8A] px-4 text-sm font-semibold text-white shadow-2xs transition-colors duration-150 hover:bg-[#1D4ED8] focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
                            >
                                <ShieldCheck className="size-4" aria-hidden="true" />
                                <span>Masuk dengan SSO OptiGate</span>
                                <ArrowRight className="ml-0.5 size-4" aria-hidden="true" />
                            </a>
                        )}

                        {ssoEnabled && allowLocalLogin && (
                            <div className="my-5 flex items-center gap-3" aria-hidden="true">
                                <span className="h-px flex-1 bg-border" />
                                <span className="text-[11px] font-medium text-ink-subtle">
                                    atau login lokal
                                </span>
                                <span className="h-px flex-1 bg-border" />
                            </div>
                        )}

                        {!ssoEnabled && !allowLocalLogin && (
                            <div
                                role="status"
                                className="mt-6 rounded-lg border border-amber-200 bg-warning-subtle px-3.5 py-3 text-xs text-warning"
                            >
                                Login lokal dan SSO sedang dinonaktifkan. Hubungi
                                administrator sistem.
                            </div>
                        )}

                        {allowLocalLogin && (
                            <form
                                className={ssoEnabled ? 'space-y-4' : 'mt-6 space-y-4'}
                                onSubmit={submit}
                                noValidate
                            >
                                <div className="space-y-1.5">
                                    <Label htmlFor="email" className="text-xs font-medium text-ink">
                                        Email
                                    </Label>
                                    <Input
                                        id="email"
                                        type="email"
                                        name="email"
                                        autoComplete="email"
                                        autoFocus={!ssoEnabled}
                                        placeholder="nama@appdutamall.com"
                                        value={form.data.email}
                                        onChange={(e) => form.setData('email', e.target.value)}
                                        aria-invalid={Boolean(form.errors.email)}
                                    />
                                </div>

                                <div className="space-y-1.5">
                                    <Label
                                        htmlFor="password"
                                        className="text-xs font-medium text-ink"
                                    >
                                        Kata Sandi
                                    </Label>
                                    <div className="relative">
                                        <Input
                                            id="password"
                                            type={showPassword ? 'text' : 'password'}
                                            name="password"
                                            autoComplete="current-password"
                                            placeholder="••••••••"
                                            value={form.data.password}
                                            onChange={(e) =>
                                                form.setData('password', e.target.value)
                                            }
                                            className="pr-9"
                                            aria-invalid={Boolean(form.errors.password)}
                                        />
                                        <button
                                            type="button"
                                            onClick={() => setShowPassword((prev) => !prev)}
                                            aria-label={
                                                showPassword
                                                    ? 'Sembunyikan kata sandi'
                                                    : 'Tampilkan kata sandi'
                                            }
                                            className="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer rounded p-1 text-ink-subtle transition-colors hover:bg-slate-100 hover:text-ink dark:hover:bg-slate-800"
                                        >
                                            {showPassword ? (
                                                <EyeOff className="size-4" aria-hidden="true" />
                                            ) : (
                                                <Eye className="size-4" aria-hidden="true" />
                                            )}
                                        </button>
                                    </div>
                                </div>

                                <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-2">
                                        <Checkbox
                                            id="remember"
                                            checked={form.data.remember}
                                            onCheckedChange={(checked) =>
                                                form.setData('remember', checked === true)
                                            }
                                        />
                                        <Label
                                            htmlFor="remember"
                                            className="cursor-pointer text-xs font-normal text-ink-muted"
                                        >
                                            Ingat sesi saya
                                        </Label>
                                    </div>
                                </div>

                                <Button
                                    type="submit"
                                    variant={ssoEnabled ? 'outline' : 'default'}
                                    className="w-full"
                                    disabled={form.processing}
                                >
                                    <KeyRound className="size-4" aria-hidden="true" />
                                    {form.processing ? 'Memproses…' : 'Masuk dengan Email'}
                                </Button>
                            </form>
                        )}

                        <p className="mt-6 text-xs leading-relaxed text-ink-subtle">
                            Mengalami kendala akses atau akun belum terhubung ke cabang?
                            Hubungi administrator sistem cabang Anda.
                        </p>
                    </div>
                </main>

                {/* Right Column: Corporate Identity Panel */}
                <section
                    aria-label="Tentang Opti Works"
                    className="relative hidden flex-col justify-between overflow-hidden bg-[#0F172A] px-12 py-14 text-white lg:flex xl:px-16"
                >
                    <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 opacity-[0.07]"
                        style={{
                            backgroundImage:
                                'linear-gradient(rgba(255,255,255,0.4) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.4) 1px, transparent 1px)',
                            backgroundSize: '36px 36px',
                        }}
                    />

                    <div className="relative max-w-lg">
                        <span className="inline-flex items-center gap-2 rounded-md border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-semibold tracking-wider text-slate-300 uppercase">
                            <span className="size-1.5 rounded-full bg-[#3B82F6]" />
                            Portal Operasional Internal
                        </span>

                        <h2 className="mt-6 text-3xl leading-tight font-bold tracking-tight text-white xl:text-4xl">
                            Manajemen Work Order & Aktivitas Harian Terpadu.
                        </h2>
                        <p className="mt-3 text-sm leading-relaxed text-slate-300">
                            Menghubungkan permintaan kerja antar departemen, pemantauan
                            jadwal, verifikasi hasil lapangan, hingga arsip kinerja unit
                            bisnis secara akuntabel.
                        </p>

                        <ul className="mt-10 divide-y divide-white/10 border-y border-white/10">
                            {HIGHLIGHTS.map((item) => (
                                <li key={item.title} className="py-4">
                                    <p className="text-sm font-semibold text-white">
                                        {item.title}
                                    </p>
                                    <p className="mt-1 text-xs leading-relaxed text-slate-400">
                                        {item.desc}
                                    </p>
                                </li>
                            ))}
                        </ul>
                    </div>

                    <div className="relative flex items-center justify-between border-t border-white/10 pt-5 text-xs text-slate-400">
                        <span>PT Tata Optima Property · Enterprise WIS</span>
                        <span className="font-mono text-[11px] text-slate-500">
                            SAML 2.0 · OptiGate Ready
                        </span>
                    </div>
                </section>
            </div>
        </>
    );
}
