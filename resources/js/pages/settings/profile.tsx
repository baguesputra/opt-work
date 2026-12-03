import { Form, Head, usePage } from '@inertiajs/react';
import { Loader2, Mail, Save, Shield, User as UserIcon } from 'lucide-react';
import ProfileController from '@/actions/App/Http/Controllers/Settings/ProfileController';
import DeleteUser from '@/components/delete-user';
import Heading from '@/components/heading';
import InputError from '@/components/input-error';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { edit } from '@/routes/profile';
import type { Auth } from '@/types';

type PageProps = {
    auth: Auth;
};

export default function Profile() {
    const { auth } = usePage<PageProps>().props;

    return (
        <>
            <Head title="Pengaturan profil" />

            <h1 className="sr-only">Pengaturan profil</h1>

            <div className="space-y-6">
                {/* Summary Header Card */}
                <div className="rounded-xl border border-border bg-card p-6 shadow-card">
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex items-center gap-4">
                            <div className="flex size-12 shrink-0 items-center justify-center rounded-xl border border-brand/20 bg-brand-soft text-brand">
                                <UserIcon aria-hidden="true" className="size-6" />
                            </div>
                            <div>
                                <h2 className="text-lg font-bold tracking-tight text-ink">
                                    Profil Anda
                                </h2>
                                <p className="text-sm text-ink-muted">
                                    Perbarui nama dan alamat email identitas akun Anda
                                </p>
                            </div>
                        </div>
                        <div className="inline-flex items-center gap-2 self-start rounded-full border border-emerald-200 bg-success-subtle px-3 py-1 text-xs font-semibold text-success dark:border-emerald-500/30">
                            <Shield aria-hidden="true" className="size-3.5" />
                            Sesi aktif
                        </div>
                    </div>
                </div>

                <div className="grid gap-6 lg:grid-cols-3">
                    <div className="rounded-xl border border-border bg-card p-6 shadow-card lg:col-span-2">
                        <Heading
                            variant="small"
                            title="Data Diri"
                            description="Informasi digunakan untuk identitas sistem dan notifikasi."
                        />

                        <Form
                            {...ProfileController.update.form()}
                            options={{
                                preserveScroll: true,
                            }}
                            className="mt-5 space-y-5"
                        >
                            {({ processing, errors }) => (
                                <>
                                    <div className="grid gap-2">
                                        <Label htmlFor="name">Nama</Label>
                                        <Input
                                            id="name"
                                            className="h-9.5 w-full"
                                            defaultValue={auth.user.name}
                                            name="name"
                                            required
                                            autoComplete="name"
                                            placeholder="Nama lengkap"
                                        />
                                        <InputError
                                            className="mt-1"
                                            message={errors.name}
                                        />
                                    </div>

                                    <div className="grid gap-2">
                                        <Label htmlFor="email">Alamat email</Label>
                                        <Input
                                            id="email"
                                            type="email"
                                            className="h-9.5 w-full"
                                            defaultValue={auth.user.email}
                                            name="email"
                                            required
                                            autoComplete="username"
                                            placeholder="Alamat email"
                                        />
                                        <InputError
                                            className="mt-1"
                                            message={errors.email}
                                        />
                                    </div>

                                    <div className="flex items-center gap-3 pt-1">
                                        <Button
                                            disabled={processing}
                                            data-test="update-profile-button"
                                            className="h-9.5 px-5"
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
                                            {processing ? 'Menyimpan...' : 'Simpan'}
                                        </Button>
                                    </div>
                                </>
                            )}
                        </Form>
                    </div>

                    <div className="rounded-xl border border-border bg-card p-6 shadow-card">
                        <Heading
                            variant="small"
                            title="Ringkasan"
                            description="Identitas akun saat ini."
                        />
                        <div className="mt-4 space-y-3 text-sm">
                            <div className="flex items-center gap-2.5 rounded-lg border border-border bg-surface-raised px-3 py-2.5">
                                <UserIcon
                                    aria-hidden="true"
                                    className="size-4 shrink-0 text-brand"
                                />
                                <span className="text-xs text-ink-muted">Nama</span>
                                <span className="ml-auto truncate font-medium text-ink">
                                    {auth.user.name}
                                </span>
                            </div>
                            <div className="flex items-center gap-2.5 rounded-lg border border-border bg-surface-raised px-3 py-2.5">
                                <Mail
                                    aria-hidden="true"
                                    className="size-4 shrink-0 text-brand"
                                />
                                <span className="text-xs text-ink-muted">Email</span>
                                <span className="ml-auto truncate font-medium text-ink">
                                    {auth.user.email}
                                </span>
                            </div>
                        </div>
                    </div>
                </div>

                <DeleteUser />
            </div>
        </>
    );
}

Profile.layout = {
    breadcrumbs: [
        {
            title: 'Pengaturan profil',
            href: edit(),
        },
    ],
};
