import { Form, Head } from '@inertiajs/react';
import { useRef } from 'react';
import { KeyRound, Loader2, Lock, ShieldCheck } from 'lucide-react';
import SecurityController from '@/actions/App/Http/Controllers/Settings/SecurityController';
import Heading from '@/components/heading';
import InputError from '@/components/input-error';
import PasswordInput from '@/components/password-input';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { edit } from '@/routes/security';

// oxfmt-ignore
type Props = {
    passwordRules: string;
} ;

export default function Security(props: Props) {
    const passwordInput = useRef<HTMLInputElement>(null);
    const currentPasswordInput = useRef<HTMLInputElement>(null);

    return (
        <>
            <Head title="Pengaturan keamanan" />

            <h1 className="sr-only">Pengaturan keamanan</h1>

            <div className="space-y-6">
                <div className="rounded-xl border border-border bg-card p-6 shadow-card">
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex items-center gap-4">
                            <div className="flex size-12 shrink-0 items-center justify-center rounded-xl border border-brand/20 bg-brand-soft text-brand">
                                <ShieldCheck aria-hidden="true" className="size-6" />
                            </div>
                            <div>
                                <h2 className="text-lg font-bold tracking-tight text-ink">
                                    Keamanan Akun
                                </h2>
                                <p className="text-sm text-ink-muted">
                                    Gunakan kata sandi yang panjang dan acak agar akun Anda tetap aman
                                </p>
                            </div>
                        </div>
                        <div className="inline-flex items-center gap-2 self-start rounded-full border border-border bg-surface-raised px-3 py-1 text-xs font-semibold text-ink-muted">
                            <Lock aria-hidden="true" className="size-3.5 text-brand" />
                            Kebijakan keamanan aktif
                        </div>
                    </div>
                </div>

                <div className="rounded-xl border border-border bg-card p-6 shadow-card">
                    <Heading
                        variant="small"
                        title="Perbarui kata sandi"
                        description="Pastikan menggunakan kata sandi unik yang belum dipakai di layanan lain."
                    />

                    <Form
                        {...SecurityController.update.form()}
                        options={{
                            preserveScroll: true,
                        }}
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
                        className="mt-5 max-w-xl space-y-5"
                    >
                        {({ errors, processing }) => (
                            <>
                                <div className="grid gap-2">
                                    <Label htmlFor="current_password">
                                        Kata sandi saat ini
                                    </Label>

                                    <PasswordInput
                                        id="current_password"
                                        ref={currentPasswordInput}
                                        name="current_password"
                                        className="h-9.5 w-full"
                                        autoComplete="current-password"
                                        placeholder="Kata sandi saat ini"
                                    />

                                    <InputError message={errors.current_password} />
                                </div>

                                <div className="grid gap-2">
                                    <Label htmlFor="password">
                                        Kata sandi baru
                                    </Label>

                                    <PasswordInput
                                        id="password"
                                        ref={passwordInput}
                                        name="password"
                                        className="h-9.5 w-full"
                                        autoComplete="new-password"
                                        placeholder="Kata sandi baru"
                                        passwordrules={props.passwordRules}
                                    />

                                    <InputError message={errors.password} />
                                </div>

                                <div className="grid gap-2">
                                    <Label htmlFor="password_confirmation">
                                        Konfirmasi kata sandi
                                    </Label>

                                    <PasswordInput
                                        id="password_confirmation"
                                        name="password_confirmation"
                                        className="h-9.5 w-full"
                                        autoComplete="new-password"
                                        placeholder="Konfirmasi kata sandi"
                                        passwordrules={props.passwordRules}
                                    />

                                    <InputError
                                        message={errors.password_confirmation}
                                    />
                                </div>

                                <div className="flex items-center gap-3 pt-1">
                                    <Button
                                        disabled={processing}
                                        data-test="update-password-button"
                                        className="h-9.5 px-5"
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
                                        {processing ? 'Menyimpan...' : 'Simpan'}
                                    </Button>
                                </div>
                            </>
                        )}
                    </Form>
                </div>

                <div className="grid gap-4 lg:grid-cols-3">
                    {[
                        {
                            icon: KeyRound,
                            title: 'Kata sandi kuat',
                            text: 'Minimal 12 karakter dengan kombinasi huruf, angka, dan simbol.',
                        },
                        {
                            icon: ShieldCheck,
                            title: 'Verifikasi berkala',
                            text: 'Keluar dari perangkat lain setiap 30 hari untuk menjaga sesi.',
                        },
                        {
                            icon: Lock,
                            title: 'Jangan berbagi',
                            text: 'Password bersifat pribadi; gunakan login ulang untuk admin.',
                        },
                    ].map((item) => (
                        <div
                            key={item.title}
                            className="rounded-xl border border-border bg-card p-5 shadow-card"
                        >
                            <div className="flex items-start gap-3">
                                <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand">
                                    <item.icon aria-hidden="true" className="size-4.5" />
                                </div>
                                <div>
                                    <h3 className="text-sm font-semibold text-ink">
                                        {item.title}
                                    </h3>
                                    <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                                        {item.text}
                                    </p>
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        </>
    );
}

Security.layout = {
    breadcrumbs: [
        {
            title: 'Pengaturan keamanan',
            href: edit(),
        },
    ],
};
