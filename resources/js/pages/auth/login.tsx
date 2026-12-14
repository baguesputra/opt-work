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
    devMasterPasswordEnabled?: boolean;
    samlRedirectUrl?: string;
};

export default function Login({
    status,
    authMode = 'local',
    isLocalBypass = false,
    ssoEnabled = true,
    allowLocalLogin = true,
    devMasterPasswordEnabled = false,
    samlRedirectUrl = '/auth/sso/redirect',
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

            <div className="w-full">
                <h1 className="text-2xl font-bold tracking-tight text-ink">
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
                        className="mt-4 inline-flex items-center gap-1.5 rounded-md border border-warning/25 bg-warning-subtle px-2.5 py-1 text-[11px] font-medium text-warning"
                    >
                        <KeyRound className="size-3.5" aria-hidden="true" />
                        Mode login lokal darurat
                    </div>
                )}

                {status && (
                    <div
                        role="status"
                        className="mt-5 flex items-start gap-2.5 rounded-lg border border-success/25 bg-success-subtle px-3.5 py-2.5 text-xs font-medium text-success"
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
                        className="mt-5 flex items-start gap-2.5 rounded-lg border border-danger/25 bg-danger-subtle px-3.5 py-2.5 text-xs font-medium text-danger"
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
                        className="mt-6 inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-2xs transition-colors duration-150 hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:outline-none"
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
                        className="mt-6 rounded-lg border border-warning/25 bg-warning-subtle px-3.5 py-3 text-xs text-warning"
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
                                Email atau NIK
                            </Label>
                            <Input
                                id="email"
                                type="text"
                                name="email"
                                autoComplete="username"
                                autoFocus={!ssoEnabled}
                                placeholder="nama@dutamall.com atau TOP-2571209"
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
                                    className="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer rounded p-1 text-ink-subtle transition-colors hover:bg-accent hover:text-ink"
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
                            {form.processing
                                ? 'Memproses…'
                                : ssoEnabled
                                  ? 'Masuk dengan Akun Lokal'
                                  : 'Masuk'}
                        </Button>

                        {devMasterPasswordEnabled && (
                            <p className="rounded-md border border-border/70 bg-muted/40 px-3 py-2 text-[11px] leading-relaxed text-ink-muted">
                                Mode Dev: Masuk dengan Email atau NIK karyawan OptiGate
                                menggunakan master password lokal (.env).
                            </p>
                        )}
                    </form>
                )}

                <p className="mt-6 text-xs leading-relaxed text-ink-subtle">
                    Mengalami kendala akses atau akun belum terhubung ke cabang?
                    Hubungi administrator sistem cabang Anda.
                </p>
            </div>
        </>
    );
}
