import { Form } from '@inertiajs/react';
import { Trash2 } from 'lucide-react';
import { useRef } from 'react';
import ProfileController from '@/actions/App/Http/Controllers/Settings/ProfileController';
import InputError from '@/components/input-error';
import PasswordInput from '@/components/password-input';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogTitle,
    DialogTrigger,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';

export default function DeleteUser() {
    const passwordInput = useRef<HTMLInputElement>(null);

    return (
        <section
            aria-label="Zona bahaya hapus akun"
            className="flex flex-col gap-3 rounded-xl border border-danger/25 bg-card px-5 py-4 shadow-card sm:flex-row sm:items-center sm:justify-between sm:px-6"
        >
            <div className="flex items-start gap-3">
                <span
                    aria-hidden="true"
                    className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg border border-danger/20 bg-danger-subtle text-danger"
                >
                    <Trash2 className="size-4" />
                </span>
                <div className="min-w-0">
                    <h2 className="text-sm font-semibold text-ink">
                        Hapus Akun
                    </h2>
                    <p className="text-xs text-ink-muted">
                        Menghapus akun bersifat permanen dan tidak dapat dibatalkan.
                    </p>
                </div>
            </div>

            <Dialog>
                <DialogTrigger asChild>
                    <Button
                        variant="destructive"
                        size="sm"
                        className="shrink-0 self-start sm:self-center"
                        data-test="delete-user-button"
                    >
                        Hapus akun
                    </Button>
                </DialogTrigger>
                <DialogContent>
                    <DialogTitle>
                        Yakin ingin menghapus akun Anda?
                    </DialogTitle>
                    <DialogDescription>
                        Setelah akun dihapus, seluruh sumber daya dan data
                        Anda juga akan dihapus permanen. Masukkan kata
                        sandi untuk mengonfirmasi penghapusan akun.
                    </DialogDescription>

                    <Form
                        {...ProfileController.destroy.form()}
                        options={{
                            preserveScroll: true,
                        }}
                        onError={() => passwordInput.current?.focus()}
                        resetOnSuccess
                        className="space-y-6"
                    >
                        {({ resetAndClearErrors, processing, errors }) => (
                            <>
                                <div className="grid gap-2">
                                    <Label
                                        htmlFor="delete_account_password"
                                        className="sr-only"
                                    >
                                        Password
                                    </Label>

                                    <PasswordInput
                                        id="delete_account_password"
                                        name="password"
                                        ref={passwordInput}
                                        placeholder="Masukkan kata sandi saat ini"
                                        autoComplete="current-password"
                                    />

                                    <InputError message={errors.password} />
                                </div>

                                <DialogFooter className="gap-2">
                                    <DialogClose asChild>
                                        <Button
                                            variant="secondary"
                                            onClick={() =>
                                                resetAndClearErrors()
                                            }
                                        >
                                            Batal
                                        </Button>
                                    </DialogClose>

                                    <Button
                                        variant="destructive"
                                        disabled={processing}
                                        asChild
                                    >
                                        <button
                                            type="submit"
                                            data-test="confirm-delete-user-button"
                                        >
                                            Hapus akun
                                        </button>
                                    </Button>
                                </DialogFooter>
                            </>
                        )}
                    </Form>
                </DialogContent>
            </Dialog>
        </section>
    );
}
