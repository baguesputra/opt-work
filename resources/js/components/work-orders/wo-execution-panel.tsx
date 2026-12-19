import { router, useForm } from '@inertiajs/react';
import {
    CalendarClock,
    CheckCircle2,
    ImagePlus,
    MessageSquarePlus,
    Search,
    Send,
    Trash2,
    TriangleAlert,
    UserCheck,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { LiveTimer } from '@/components/live-timer';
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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import type {
    EmployeeOption,
    ShowPageProps,
} from '@/components/work-orders/wo-types';
import { useRequiredTenant } from '@/lib/tenant';
import { cn } from '@/lib/utils';
import { assign as assignWorkOrder, submit } from '@/routes/work-orders';
import workTime from '@/routes/work-orders/work-time';

type ResultPreview = {
    id: string;
    file: File;
    url: string;
};

/**
 * Modal serah hasil final (100% tuntas) — dipakai dari halaman Detail WO maupun
 * kartu Tugasan Saya agar form besar tidak selalu menganga di panel samping.
 */
export function SubmitResultDialog({
    open,
    onOpenChange,
    workOrderId,
    nomorWo,
    tenant,
    fromMy = false,
}: {
    open: boolean;
    onOpenChange: (next: boolean) => void;
    workOrderId: string;
    nomorWo?: string;
    tenant: string;
    fromMy?: boolean;
}) {
    const fileInputRef = useRef<HTMLInputElement>(null);
    const [previews, setPreviews] = useState<ResultPreview[]>([]);
    const previewsRef = useRef<ResultPreview[]>([]);

    const form = useForm<{
        result_notes: string;
        result_attachments: File[];
        from_my?: boolean;
    }>({
        result_notes: '',
        result_attachments: [],
        ...(fromMy ? { from_my: true } : {}),
    });

    useEffect(() => {
        previewsRef.current = previews;
    }, [previews]);

    useEffect(() => {
        return () => {
            previewsRef.current.forEach((p) => URL.revokeObjectURL(p.url));
        };
    }, []);

    const handleFiles = (incoming: File[]) => {
        if (incoming.length === 0) return;
        const remaining = 3 - previews.length;
        if (remaining <= 0) return;

        const accepted = incoming.slice(0, remaining);
        const added = accepted.map((file, idx) => ({
            id: `${file.name}-${Date.now()}-${idx}`,
            file,
            url: URL.createObjectURL(file),
        }));
        const next = [...previews, ...added];
        setPreviews(next);
        form.setData(
            'result_attachments',
            next.map((item) => item.file),
        );
    };

    const removePreview = (id: string) => {
        const target = previews.find((p) => p.id === id);
        if (target) URL.revokeObjectURL(target.url);
        const next = previews.filter((p) => p.id !== id);
        setPreviews(next);
        form.setData(
            'result_attachments',
            next.map((item) => item.file),
        );
    };

    const resetAndClose = () => {
        previews.forEach((p) => URL.revokeObjectURL(p.url));
        setPreviews([]);
        form.reset();
        onOpenChange(false);
    };

    return (
        <Dialog
            open={open}
            onOpenChange={(next) => {
                if (!next) resetAndClose();
                else onOpenChange(true);
            }}
        >
            <DialogContent className="sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
                        <CheckCircle2
                            className="size-4 text-success"
                            aria-hidden="true"
                        />
                        Serahkan Hasil Final (100%)
                        {nomorWo && (
                            <span className="font-mono text-xs font-medium text-ink-muted">
                                {nomorWo}
                            </span>
                        )}
                    </DialogTitle>
                    <DialogDescription>
                        Menyerahkan hasil final otomatis mengakhiri timer kerja
                        dan meneruskan WO ke tahap verifikasi HOD/Atasan. Jika
                        pekerjaan belum tuntas, gunakan{' '}
                        <strong>Selesai Shift / Catat Progres</strong>.
                    </DialogDescription>
                </DialogHeader>

                <form
                    className="space-y-3.5"
                    onSubmit={(event) => {
                        event.preventDefault();
                        form.transform((data) => ({
                            ...data,
                            ...(fromMy ? { from_my: true } : {}),
                        }));
                        form.post(submit({ tenant, workOrder: workOrderId }).url, {
                            forceFormData: true,
                            preserveScroll: true,
                            onSuccess: resetAndClose,
                        });
                    }}
                >
                    <div className="space-y-1.5">
                        <Label htmlFor="final_result_notes" className="text-xs">
                            Ringkasan Penyelesaian Pekerjaan{' '}
                            <span className="text-danger">*</span>
                        </Label>
                        <Textarea
                            id="final_result_notes"
                            rows={3}
                            required
                            placeholder="Jelaskan tindakan perbaikan final & hasil pengujian di lapangan..."
                            value={form.data.result_notes}
                            onChange={(event) =>
                                form.setData('result_notes', event.target.value)
                            }
                            aria-invalid={Boolean(form.errors.result_notes)}
                        />
                        {form.errors.result_notes && (
                            <p className="text-xs text-danger">
                                {form.errors.result_notes}
                            </p>
                        )}
                    </div>

                    <div className="space-y-2">
                        <Label htmlFor="final_result_attachments" className="text-xs">
                            Foto Bukti Sesudah Perbaikan (opsional, maks. 3)
                        </Label>
                        <div className="flex items-center gap-2">
                            <input
                                ref={fileInputRef}
                                id="final_result_attachments"
                                type="file"
                                accept="image/jpeg,image/png,image/webp"
                                multiple
                                onChange={(e) => {
                                    handleFiles(Array.from(e.target.files ?? []));
                                    if (fileInputRef.current) {
                                        fileInputRef.current.value = '';
                                    }
                                }}
                                className="sr-only"
                            />
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={previews.length >= 3}
                                onClick={() => fileInputRef.current?.click()}
                                className="h-8 text-xs"
                            >
                                <ImagePlus className="size-3.5" aria-hidden="true" />
                                Pilih Foto ({previews.length}/3)
                            </Button>
                            <span className="text-[11px] text-ink-subtle">
                                JPG, PNG, WEBP · maks 2 MB/file
                            </span>
                        </div>

                        {previews.length > 0 && (
                            <div className="grid grid-cols-3 gap-2 pt-1">
                                {previews.map((item) => (
                                    <div
                                        key={item.id}
                                        className="group relative overflow-hidden rounded-lg border border-border bg-surface-raised"
                                    >
                                        <img
                                            src={item.url}
                                            alt={item.file.name}
                                            className="aspect-video w-full object-cover"
                                        />
                                        <button
                                            type="button"
                                            onClick={() => removePreview(item.id)}
                                            aria-label={`Hapus ${item.file.name}`}
                                            className="absolute top-1 right-1 cursor-pointer rounded bg-black/70 p-1 text-white opacity-90 hover:bg-danger"
                                        >
                                            <Trash2 className="size-3" />
                                        </button>
                                    </div>
                                ))}
                            </div>
                        )}
                        {form.errors.result_attachments && (
                            <p className="text-xs text-danger">
                                {form.errors.result_attachments}
                            </p>
                        )}
                    </div>

                    <DialogFooter>
                        <Button
                            type="button"
                            variant="secondary"
                            onClick={resetAndClose}
                        >
                            Batal
                        </Button>
                        <Button
                            type="submit"
                            disabled={form.processing}
                            className="bg-emerald-700 text-white hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
                        >
                            <Send className="size-3.5" aria-hidden="true" />
                            {form.processing
                                ? 'Mengirim…'
                                : 'Serahkan Hasil Final'}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

/**
 * Contextual Action Ribbon pelaksana 1-baris terpadu (1A):
 * Timer + progress mini-bar + tombol aksi lapangan + optional Ajukan Extend + Serahkan Hasil Final.
 */
export function MyExecutionPanel({
    workOrderId,
    workOrderStatus,
    progressPercent,
    myTimeLog,
    canAccept,
    canStart,
    canPause,
    canResume,
    canLogWork,
    canPlaceHold,
    canSubmitFinal,
    canRequestExtend = false,
    deadlineDate,
    onOpenShiftDone,
    onOpenQuickLog,
    onOpenPlaceHold,
    onOpenSubmitFinal,
    onOpenExtendRequest,
}: {
    workOrderId: string;
    workOrderStatus: ShowPageProps['workOrder']['status'];
    progressPercent: number;
    myTimeLog: ShowPageProps['my_time_log'];
    canAccept: boolean;
    canStart: boolean;
    canPause: boolean;
    canResume: boolean;
    canLogWork: boolean;
    canPlaceHold: boolean;
    canSubmitFinal: boolean;
    canRequestExtend?: boolean;
    deadlineDate: string | null;
    onOpenShiftDone: () => void;
    onOpenQuickLog: () => void;
    onOpenPlaceHold: () => void;
    onOpenSubmitFinal: () => void;
    onOpenExtendRequest?: () => void;
}) {
    const tenant = useRequiredTenant('work-orders.work-time.accept');
    const state = myTimeLog?.state ?? 'not_started';
    const elapsed = myTimeLog?.elapsed_seconds ?? 0;

    const remainingDays =
        deadlineDate === null
            ? null
            : Math.round(
                  (new Date(deadlineDate).getTime() -
                      new Date().setHours(0, 0, 0, 0)) /
                      86_400_000,
              );

    const act = (action: 'accept' | 'start' | 'pause' | 'resume'): void => {
        router.post(
            workTime[action]({ tenant, workOrder: workOrderId }).url,
            {},
            { preserveScroll: true },
        );
    };

    const isHeld = workOrderStatus === 'on_hold';
    const isRunningOrPaused = state === 'running' || state === 'paused';

    const stateHint = isHeld
        ? 'Tertunda (Kendala) — gunakan banner kendala untuk melanjutkan.'
        : state === 'not_started'
          ? 'Terima penugasan lalu mulai bekerja.'
          : state === 'paused'
            ? 'Dijeda — lanjutkan atau klik Selesai Shift.'
            : state === 'finished'
              ? 'Timer selesai — menunggu verifikasi.'
              : null;

    return (
        <section
            aria-label="Tugasan Saya"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-info-subtle/35 px-4 py-2.5 shadow-card dark:border-blue-500/30"
        >
            <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5">
                <div className="flex items-center gap-2">
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-info/15 text-info">
                        <UserCheck aria-hidden="true" className="size-4" />
                    </span>
                    <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                            <h2 className="text-[13px] font-semibold text-ink">
                                Tugasan Saya
                            </h2>
                            {deadlineDate !== null &&
                                remainingDays !== null &&
                                !isHeld && (
                                    <span
                                        className={cn(
                                            'rounded-sm border px-1.5 py-0.5 text-[10.5px] font-semibold tabular-nums',
                                            remainingDays < 0
                                                ? 'border-danger/30 bg-danger-subtle text-danger'
                                                : remainingDays <= 1
                                                  ? 'border-warning/30 bg-warning-subtle text-warning-ink'
                                                  : 'border-border bg-card text-ink-muted',
                                        )}
                                    >
                                        {remainingDays < 0
                                            ? `Lewat ${Math.abs(remainingDays)} hari`
                                            : remainingDays === 0
                                              ? 'Deadline hari ini'
                                              : `Sisa ${remainingDays} hari`}
                                    </span>
                                )}
                        </div>
                        {stateHint && (
                            <p
                                className={cn(
                                    'truncate text-[11px]',
                                    isHeld
                                        ? 'font-medium text-warning-ink'
                                        : 'text-ink-muted',
                                )}
                            >
                                {stateHint}
                            </p>
                        )}
                    </div>
                </div>

                {!isHeld && (
                    <div className="flex flex-wrap items-center gap-2.5 border-l border-blue-200/80 pl-3 dark:border-blue-500/25">
                        <LiveTimer elapsedSeconds={elapsed} state={state} />
                        <div className="flex items-center gap-1.5">
                            <div className="h-1.5 w-16 overflow-hidden rounded-full bg-surface-sunken">
                                <div
                                    className="h-full rounded-full bg-brand transition-[width] duration-300"
                                    style={{
                                        width: `${Math.min(100, Math.max(0, progressPercent))}%`,
                                    }}
                                />
                            </div>
                            <span className="font-mono text-[11px] font-semibold text-ink tabular-nums">
                                {progressPercent}%
                            </span>
                        </div>
                    </div>
                )}
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                {canAccept && (
                    <Button
                        size="sm"
                        className="h-8 text-xs"
                        onClick={() => act('accept')}
                    >
                        Terima Penugasan
                    </Button>
                )}
                {canStart && (
                    <Button
                        size="sm"
                        className="h-8 text-xs"
                        onClick={() => act('start')}
                    >
                        Mulai Bekerja
                    </Button>
                )}
                {canPause && (
                    <Button
                        size="sm"
                        variant="outline"
                        className="h-8 bg-card text-xs"
                        onClick={() => act('pause')}
                    >
                        Jeda
                    </Button>
                )}
                {canResume && (
                    <Button
                        size="sm"
                        className="h-8 text-xs"
                        onClick={() => act('resume')}
                    >
                        Lanjutkan
                    </Button>
                )}
                {isRunningOrPaused && canLogWork && (
                    <Button
                        size="sm"
                        variant="outline"
                        className="h-8 bg-card text-xs"
                        onClick={onOpenShiftDone}
                    >
                        Selesai Shift
                    </Button>
                )}
                {!isRunningOrPaused && canLogWork && (
                    <Button
                        size="sm"
                        variant="outline"
                        className="h-8 bg-card text-xs"
                        onClick={onOpenQuickLog}
                    >
                        <MessageSquarePlus
                            className="size-3.5"
                            aria-hidden="true"
                        />
                        Catat Progres
                    </Button>
                )}
                {canPlaceHold && (
                    <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-8 border-amber-300 bg-card text-xs text-amber-800 hover:bg-amber-50 dark:border-amber-500/40 dark:text-amber-200"
                        onClick={onOpenPlaceHold}
                    >
                        <TriangleAlert
                            className="size-3.5"
                            aria-hidden="true"
                        />
                        Kendala
                    </Button>
                )}
                {canRequestExtend && onOpenExtendRequest && (
                    <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-8 bg-card text-xs"
                        onClick={onOpenExtendRequest}
                    >
                        <CalendarClock
                            className="size-3.5"
                            aria-hidden="true"
                        />
                        Ajukan Extend
                    </Button>
                )}
                {canSubmitFinal && (
                    <Button
                        type="button"
                        size="sm"
                        onClick={onOpenSubmitFinal}
                        className="h-8 bg-emerald-700 text-xs text-white hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
                    >
                        <CheckCircle2
                            className="size-3.5"
                            aria-hidden="true"
                        />
                        Serahkan Hasil Final
                    </Button>
                )}
            </div>
        </section>
    );
}

export function ManageTeamDialog({
    open,
    onOpenChange,
    workOrderId,
    tenant,
    employees,
    leaderCandidates = [],
    initialSelected,
    initialPicLeaderId = null,
    initialNotes,
    mode = 'manage',
}: {
    open: boolean;
    onOpenChange: (next: boolean) => void;
    workOrderId: string;
    tenant: string;
    employees: EmployeeOption[];
    leaderCandidates?: EmployeeOption[];
    initialSelected: string[];
    initialPicLeaderId?: string | null;
    initialNotes: string;
    mode?: 'manage' | 'handover';
}) {
    const [search, setSearch] = useState('');
    const [handoverAction, setHandoverAction] = useState<'replace' | 'append'>(
        'replace',
    );
    const form = useForm<{
        employees: string[];
        pic_leader_employee_id: string;
        clear_handover: boolean;
        assignment_notes: string;
    }>({
        employees: mode === 'handover' ? [] : initialSelected,
        pic_leader_employee_id: initialPicLeaderId ?? '',
        clear_handover: mode === 'handover',
        assignment_notes: initialNotes,
    });

    useEffect(() => {
        if (!open) return;
        setSearch('');
        const defaultAction = 'replace';
        setHandoverAction(defaultAction);
        form.setData({
            employees: mode === 'handover' ? [] : initialSelected,
            pic_leader_employee_id: initialPicLeaderId ?? '',
            clear_handover: mode === 'handover',
            assignment_notes: initialNotes,
        });
    }, [open, mode, initialSelected, initialPicLeaderId, initialNotes]);

    const filtered = useMemo(() => {
        const q = search.trim().toLowerCase();
        if (!q) return employees;
        return employees.filter(
            (e) =>
                e.nama_employee.toLowerCase().includes(q) ||
                (e.nik_employee ?? '').toLowerCase().includes(q) ||
                (e.division_name ?? '').toLowerCase().includes(q) ||
                (e.position_name ?? '').toLowerCase().includes(q),
        );
    }, [employees, search]);

    const toggle = (id: string, checked: boolean) => {
        const next = checked
            ? Array.from(new Set([...form.data.employees, id]))
            : form.data.employees.filter((x) => x !== id);
        form.setData('employees', next);
    };

    const isHandover = mode === 'handover';

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>
                        {isHandover
                            ? 'Oper ke Tim Shift Berikutnya'
                            : 'Kelola Tim & Tambah Pelaksana Shift'}
                    </DialogTitle>
                    <DialogDescription>
                        {isHandover
                            ? 'Pilih teknisi shift penerus yang akan melanjutkan WO ini. Seluruh histori & jam kerja shift sebelumnya tetap tersimpan.'
                            : 'Tambah atau perbarui staf pelaksana lintas shift tanpa mengubah tenggat SLA. Histori sesi pelaksana lama tetap tersimpan.'}
                    </DialogDescription>
                </DialogHeader>
                <form
                    className="space-y-3"
                    onSubmit={(e) => {
                        e.preventDefault();
                        form.post(
                            assignWorkOrder({ tenant, workOrder: workOrderId })
                                .url,
                            {
                                preserveScroll: true,
                                onSuccess: () => onOpenChange(false),
                            },
                        );
                    }}
                >
                    {isHandover && (
                        <div className="grid grid-cols-2 gap-1 rounded-lg border border-border bg-surface-raised p-1">
                            <button
                                type="button"
                                onClick={() => {
                                    setHandoverAction('replace');
                                    form.setData('employees', []);
                                }}
                                className={cn(
                                    'cursor-pointer rounded-md px-2 py-1.5 text-[11px] font-medium transition-colors',
                                    handoverAction === 'replace'
                                        ? 'bg-card font-semibold text-ink shadow-2xs'
                                        : 'text-ink-muted hover:text-ink',
                                )}
                            >
                                Ganti Tim Shift Aktif
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    setHandoverAction('append');
                                    form.setData('employees', initialSelected);
                                }}
                                className={cn(
                                    'cursor-pointer rounded-md px-2 py-1.5 text-[11px] font-medium transition-colors',
                                    handoverAction === 'append'
                                        ? 'bg-card font-semibold text-ink shadow-2xs'
                                        : 'text-ink-muted hover:text-ink',
                                )}
                            >
                                Tambah ke Tim
                            </button>
                        </div>
                    )}

                    <div className="relative">
                        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-ink-subtle" />
                        <Input
                            placeholder="Cari nama, jabatan (mis. AC/Listrik), atau NIK..."
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            className="h-8 pl-8 text-xs"
                        />
                    </div>
                    <div className="max-h-56 space-y-1 overflow-y-auto rounded-lg border border-border p-1.5">
                        {filtered.map((emp) => {
                            const checked = form.data.employees.includes(emp.id);
                            return (
                                <label
                                    key={emp.id}
                                    className={cn(
                                        'flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-xs',
                                        checked
                                            ? 'bg-brand-soft/60'
                                            : 'hover:bg-surface-raised',
                                    )}
                                >
                                    <Checkbox
                                        checked={checked}
                                        onCheckedChange={(v) =>
                                            toggle(emp.id, v === true)
                                        }
                                    />
                                    <div className="min-w-0 flex-1">
                                        <div className="flex items-center gap-1.5">
                                            <span className="truncate font-medium text-ink">
                                                {emp.nama_employee}
                                            </span>
                                            {emp.is_leader && (
                                                <span className="shrink-0 rounded border border-indigo-200 bg-indigo-50 px-1 py-0.5 text-[9px] font-semibold text-indigo-700 dark:border-indigo-500/30 dark:bg-indigo-950/50 dark:text-indigo-200">
                                                    Leader
                                                </span>
                                            )}
                                        </div>
                                        {(emp.position_name ||
                                            emp.division_name) && (
                                            <span className="block truncate text-[10px] text-ink-subtle">
                                                {[
                                                    emp.position_name,
                                                    emp.division_name,
                                                ]
                                                    .filter(Boolean)
                                                    .join(' · ')}
                                            </span>
                                        )}
                                    </div>
                                </label>
                            );
                        })}
                    </div>

                    {leaderCandidates.length > 0 && (
                        <div className="space-y-1">
                            <Label
                                htmlFor="manage-team-leader"
                                className="text-xs"
                            >
                                Leader Pengawas (opsional)
                            </Label>
                            <select
                                id="manage-team-leader"
                                value={form.data.pic_leader_employee_id}
                                onChange={(e) =>
                                    form.setData(
                                        'pic_leader_employee_id',
                                        e.target.value,
                                    )
                                }
                                className="h-8 w-full rounded-lg border border-border bg-card px-2.5 text-xs text-ink"
                            >
                                <option value="">
                                    Otomatis semua Leader unit tujuan
                                </option>
                                {leaderCandidates.map((leader) => (
                                    <option key={leader.id} value={leader.id}>
                                        {leader.nama_employee}
                                        {leader.position_name
                                            ? ` (${leader.position_name})`
                                            : ''}
                                    </option>
                                ))}
                            </select>
                        </div>
                    )}

                    <div className="space-y-1">
                        <Label htmlFor="manage-team-notes" className="text-xs">
                            Catatan Penugasan (opsional)
                        </Label>
                        <Textarea
                            id="manage-team-notes"
                            rows={2}
                            value={form.data.assignment_notes}
                            onChange={(e) =>
                                form.setData('assignment_notes', e.target.value)
                            }
                            className="text-xs"
                        />
                    </div>
                    <DialogFooter>
                        <Button
                            type="button"
                            variant="secondary"
                            onClick={() => onOpenChange(false)}
                        >
                            Batal
                        </Button>
                        <Button
                            type="submit"
                            disabled={
                                form.processing ||
                                form.data.employees.length === 0
                            }
                        >
                            {isHandover
                                ? `Oper Shift (${form.data.employees.length})`
                                : `Simpan Tim (${form.data.employees.length})`}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
