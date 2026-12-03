import { Head } from '@inertiajs/react';
import { ExternalLink, ShieldAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';

type PageProps = {
    message: string;
    authMode?: string;
    ssoEnabled: boolean;
    allowLocalLogin?: boolean;
    gateBaseUrl?: string;
};

export default function SamlDenied({
    message,
    authMode = 'local',
    ssoEnabled,
    allowLocalLogin = true,
    gateBaseUrl = 'https://gate.appdutamall.com',
}: PageProps) {
    return (
        <>
            <Head title="Akses ditolak" />

            <div className="flex min-h-svh items-center justify-center bg-canvas px-4">
                <div className="w-full max-w-md rounded-xl border border-border bg-card p-6 text-center shadow-card sm:p-7">
                    <div className="mx-auto flex size-12 items-center justify-center rounded-xl bg-danger-subtle">
                        <ShieldAlert
                            aria-hidden="true"
                            className="size-6 text-danger"
                        />
                    </div>

                    <h1 className="mt-4 text-lg font-semibold text-ink">
                        Akses ditolak
                    </h1>

                    <p className="mt-2 text-sm leading-relaxed text-ink-muted">
                        {message}
                    </p>

                    <div className="mt-6 space-y-2.5">
                        <Button asChild className="w-full">
                            <a href={ssoEnabled ? '/saml/redirect' : '/login'}>
                                {ssoEnabled
                                    ? 'Coba masuk dengan SSO lagi'
                                    : 'Kembali ke halaman login'}
                            </a>
                        </Button>

                        {allowLocalLogin && ssoEnabled && (
                            <Button asChild variant="outline" className="w-full">
                                <a href={authMode === 'sso' ? '/login?local=1' : '/login'}>
                                    Masuk dengan akun lokal
                                </a>
                            </Button>
                        )}

                        <Button asChild variant="ghost" size="sm" className="w-full text-xs text-ink-muted">
                            <a href={`${gateBaseUrl}/dashboard`} target="_blank" rel="noreferrer">
                                Buka Portal OptiGate
                                <ExternalLink className="size-3.5" aria-hidden="true" />
                            </a>
                        </Button>
                    </div>
                </div>
            </div>
        </>
    );
}
