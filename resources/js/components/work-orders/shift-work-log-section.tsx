import { useForm } from '@inertiajs/react';
import {
    Camera,
    ChevronDown,
    ChevronUp,
    Clock,
    Layers,
    MessageSquarePlus,
    Users,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { EmployeeAvatar } from '@/components/employees/employee-display';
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
import { cn } from '@/lib/utils';
import {
    photo as workLogPhoto,
    store as storeWorkLog,
} from '@/routes/work-orders/work-logs';

export type WorkLogItem = {
    id: string;
    employee_id: string | null;
    employee_name: string;
    photo_url?: string | null;
    work_date: string | null;
    shift_label: 'pagi' | 'siang' | 'malam' | 'non_shift' | string | null;
    entry_type: 'shift_done' | 'progress_update' | 'hold_pause' | 'final_submit' | string;
    started_at: string | null;
    ended_at: string | null;
    duration_minutes: number;
    progress_percent: number | null;
    summary: string;
    handover_notes: string | null;
    photos: string[];
    created_at: string | null;
};

export type ExecutionSummary = {
    progress_percent: number;
    total_logged_minutes: number;
    total_sessions: number;
    unique_workers: number;
    total_hold_minutes: number;
};

const SHIFT_LABEL_MAP: Record<string, string> = {
    pagi: 'Shift Pagi',
    siang: 'Shift Siang',
    malam: 'Shift Malam',
    non_shift: 'Non-Shift',
};

const ENTRY_TYPE_BADGE: Record<string, { label: string; cls: string }> = {
    shift_done: {
        label: 'Selesai Shift',
        cls: 'border-brand/30 bg-brand-soft text-brand-deep dark:text-brand-strong',
    },
    progress_update: {
        label: 'Catat Progres',
        cls: 'border-border bg-surface-raised text-ink-muted',
    },
    hold_pause: {
        label: 'Dijeda Kendala',
        cls: 'border-amber-300 bg-warning-subtle text-warning-ink',
    },
    final_submit: {
        label: 'Penyerahan Final',
        cls: 'border-success/30 bg-success-subtle text-success-ink',
    },
};

export function formatMinutesCompact(totalMinutes: number): string {
    if (!totalMinutes || totalMinutes <= 0) return '0m';
    const hours = Math.floor(totalMinutes / 60);
    const mins = totalMinutes % 60;
    if (hours === 0) return `${mins}m`;
    return mins > 0 ? `${hours}j ${mins}m` : `${hours}j`;
}

function defaultShiftByHour(): 'pagi' | 'siang' | 'malam' {
    const hour = new Date().getHours();
    if (hour >= 6 && hour < 14) return 'pagi';
    if (hour >= 14 && hour < 22) return 'siang';
    return 'malam';
}

function suggestNextShift(
    current: 'pagi' | 'siang' | 'malam' | 'non_shift',
): 'pagi' | 'siang' | 'malam' | 'non_shift' {
    if (current === 'pagi') return 'siang';
    if (current === 'siang') return 'malam';
    return 'pagi';
}

export function ShiftWorkLogSection({
    workOrderId,
    tenant,
    workLogs,
    summary,
    canLogWork,
    canManageTeam,
    onOpenQuickLog,
    onOpenManageTeam,
    onOpenPhoto,
    embedded = false,
    hideSummaryBar = false,
    hideActionButtons = false,
}: {
    workOrderId: string;
    tenant: string;
    workLogs: WorkLogItem[];
    summary: ExecutionSummary;
    canLogWork: boolean;
    canManageTeam: boolean;
    onOpenQuickLog?: () => void;
    onOpenManageTeam?: () => void;
    onOpenPhoto: (url: string, alt: string) => void;
    embedded?: boolean;
    hideSummaryBar?: boolean;
    hideActionButtons?: boolean;
}) {
    const [showAll, setShowAll] = useState(false);

    if (!embedded && workLogs.length === 0 && !canLogWork && !canManageTeam) {
        return null;
    }

    const visibleLogs = showAll ? workLogs : workLogs.slice(0, 3);

    const innerContent = (
        <>
            {!embedded ? (
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
                    <div className="flex items-center gap-2">
                        <Layers aria-hidden="true" className="size-4 text-brand" />
                        <h2 className="text-sm font-semibold text-ink">
                            Log Pengerjaan &amp; Estafet Shift
                        </h2>
                        <span className="rounded-full bg-surface-sunken px-2 py-0.5 font-mono text-[11px] font-medium text-ink-muted tabular-nums">
                            {summary.total_sessions}
                        </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                        {canManageTeam && onOpenManageTeam && (
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-7.5 px-2.5 text-xs"
                                onClick={onOpenManageTeam}
                            >
                                <Users aria-hidden="true" className="size-3.5" />
                                Kelola Tim / Shift
                            </Button>
                        )}
                        {canLogWork && onOpenQuickLog && (
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-7.5 px-2.5 text-xs"
                                onClick={onOpenQuickLog}
                            >
                                <MessageSquarePlus aria-hidden="true" className="size-3.5" />
                                Catat Progres
                            </Button>
                        )}
                    </div>
                </div>
            ) : (
                !hideActionButtons &&
                (canManageTeam || canLogWork) && (
                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                        {canManageTeam && onOpenManageTeam && (
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-7.5 px-2.5 text-xs"
                                onClick={onOpenManageTeam}
                            >
                                <Users aria-hidden="true" className="size-3.5" />
                                Kelola Tim / Shift
                            </Button>
                        )}
                        {canLogWork && onOpenQuickLog && (
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-7.5 px-2.5 text-xs"
                                onClick={onOpenQuickLog}
                            >
                                <MessageSquarePlus aria-hidden="true" className="size-3.5" />
                                Catat Progres
                            </Button>
                        )}
                    </div>
                )
            )}

            {/* Compact Summary Bar */}
            {!hideSummaryBar && (
                <div className="space-y-2 rounded-lg border border-border/80 bg-surface-raised/60 px-3 py-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex flex-wrap items-center gap-3 text-ink-muted">
                            <span>
                                Progres:{' '}
                                <strong className="font-mono text-ink tabular-nums">
                                    {summary.progress_percent}%
                                </strong>
                            </span>
                            <span className="text-border">·</span>
                            <span className="inline-flex items-center gap-1">
                                <Clock aria-hidden="true" className="size-3.5 text-ink-subtle" />
                                Total kerja:{' '}
                                <strong className="font-mono text-ink tabular-nums">
                                    {formatMinutesCompact(summary.total_logged_minutes)}
                                </strong>
                            </span>
                            <span className="text-border">·</span>
                            <span>
                                <strong className="font-mono text-ink tabular-nums">
                                    {summary.unique_workers}
                                </strong>{' '}
                                pelaksana terlibat
                            </span>
                        </div>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-sunken">
                        <div
                            className="h-full rounded-full bg-brand transition-[width] duration-300"
                            style={{
                                width: `${Math.min(100, Math.max(0, summary.progress_percent))}%`,
                            }}
                        />
                    </div>
                </div>
            )}

            {/* Log Feed */}
            {workLogs.length === 0 ? (
                <p className="py-2 text-xs text-ink-muted">
                    Belum ada histori shift. Pelaksana dapat mengklik{' '}
                    <strong>Selesai Shift</strong> atau{' '}
                    <strong>Catat Progres</strong> untuk mencatat perkembangan
                    harian dan estafet ke shift berikutnya.
                </p>
            ) : (
                <ul className="divide-y divide-border/70">
                    {visibleLogs.map((log) => {
                        const typeSpec = ENTRY_TYPE_BADGE[log.entry_type] ?? {
                            label: log.entry_type,
                            cls: 'border-border bg-surface-raised text-ink-muted',
                        };

                        const timeRange =
                            log.started_at && log.ended_at
                                ? `${new Date(log.started_at).toLocaleTimeString('id-ID', {
                                      hour: '2-digit',
                                      minute: '2-digit',
                                  })}–${new Date(log.ended_at).toLocaleTimeString('id-ID', {
                                      hour: '2-digit',
                                      minute: '2-digit',
                                  })}`
                                : null;

                        return (
                            <li key={log.id} className="space-y-2 py-3 first:pt-1 last:pb-1">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex min-w-0 items-center gap-2">
                                        <EmployeeAvatar
                                            name={log.employee_name}
                                            src={log.photo_url}
                                            size="size-6"
                                            textClass="text-[10px]"
                                        />
                                        <div className="min-w-0">
                                            <div className="flex flex-wrap items-center gap-1.5">
                                                <span className="truncate text-xs font-semibold text-ink">
                                                    {log.employee_name}
                                                </span>
                                                {log.shift_label && (
                                                    <span className="rounded bg-surface-sunken px-1.5 py-0.5 text-[10px] font-semibold text-ink-muted">
                                                        {SHIFT_LABEL_MAP[log.shift_label] ??
                                                            log.shift_label}
                                                    </span>
                                                )}
                                                <span
                                                    className={cn(
                                                        'rounded border px-1.5 py-0.5 text-[10px] font-semibold',
                                                        typeSpec.cls,
                                                    )}
                                                >
                                                    {typeSpec.label}
                                                </span>
                                            </div>
                                            <p className="text-[11px] text-ink-subtle tabular-nums">
                                                {log.work_date
                                                    ? new Date(log.work_date).toLocaleDateString(
                                                          'id-ID',
                                                          {
                                                              day: '2-digit',
                                                              month: 'short',
                                                              year: 'numeric',
                                                          },
                                                      )
                                                    : '—'}
                                                {timeRange ? ` · ${timeRange}` : ''}
                                                {log.duration_minutes > 0
                                                    ? ` (${formatMinutesCompact(log.duration_minutes)})`
                                                    : ''}
                                            </p>
                                        </div>
                                    </div>

                                    {log.progress_percent !== null && (
                                        <span className="rounded-full border border-brand/25 bg-brand-soft px-2 py-0.5 font-mono text-[11px] font-semibold text-brand-deep tabular-nums dark:text-brand-strong">
                                            {log.progress_percent}%
                                        </span>
                                    )}
                                </div>

                                <p className="text-xs leading-relaxed whitespace-pre-line text-ink">
                                    {log.summary}
                                </p>

                                {log.handover_notes && (
                                    <div className="rounded-md border border-amber-200/80 bg-warning-subtle/40 px-2.5 py-1.5 text-[11px] text-ink">
                                        <span className="font-semibold text-warning-ink">
                                            Estafet Shift Berikutnya:{' '}
                                        </span>
                                        <span className="text-ink-muted">
                                            {log.handover_notes}
                                        </span>
                                    </div>
                                )}

                                {log.photos.length > 0 && (
                                    <div className="flex flex-wrap gap-2 pt-0.5">
                                        {log.photos.map((path, idx) => {
                                            const imgUrl = workLogPhoto.url({
                                                tenant,
                                                workOrder: workOrderId,
                                                workLog: log.id,
                                                index: idx,
                                            });
                                            const alt = `Foto progres shift ${log.employee_name}`;
                                            return (
                                                <button
                                                    key={path}
                                                    type="button"
                                                    onClick={() => onOpenPhoto(imgUrl, alt)}
                                                    className="group relative size-14 cursor-pointer overflow-hidden rounded-md border border-border bg-surface-raised"
                                                >
                                                    <img
                                                        src={imgUrl}
                                                        alt={alt}
                                                        loading="lazy"
                                                        className="size-full object-cover transition-transform group-hover:scale-105"
                                                    />
                                                </button>
                                            );
                                        })}
                                    </div>
                                )}
                            </li>
                        );
                    })}
                </ul>
            )}

            {workLogs.length > 3 && (
                <div className="border-t border-border/60 pt-2 text-center">
                    <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 text-xs text-ink-muted"
                        onClick={() => setShowAll((prev) => !prev)}
                    >
                        {showAll ? (
                            <>
                                <ChevronUp className="size-3.5" aria-hidden="true" />
                                Ringkas
                            </>
                        ) : (
                            <>
                                <ChevronDown className="size-3.5" aria-hidden="true" />
                                Tampilkan semua ({workLogs.length} sesi)
                            </>
                        )}
                    </Button>
                </div>
            )}
        </>
    );

    if (embedded) {
        return <div className="space-y-3">{innerContent}</div>;
    }

    return (
        <section className="space-y-3 rounded-xl border border-border bg-card p-4 shadow-card sm:p-5">
            {innerContent}
        </section>
    );
}

export function ShiftLogDialog({
    open,
    onOpenChange,
    workOrderId,
    tenant,
    mode,
    currentProgress,
    fromMy = false,
}: {
    open: boolean;
    onOpenChange: (next: boolean) => void;
    workOrderId: string;
    tenant: string;
    mode: 'shift_done' | 'progress_update';
    currentProgress: number;
    fromMy?: boolean;
}) {
    const initialShift = defaultShiftByHour();
    const form = useForm<{
        shift_label: 'pagi' | 'siang' | 'malam' | 'non_shift';
        next_shift_label: 'pagi' | 'siang' | 'malam' | 'non_shift';
        needs_handover: boolean;
        duration_minutes: string;
        progress_percent: number;
        summary: string;
        handover_notes: string;
        photos: File[];
        from_my?: boolean;
    }>({
        shift_label: initialShift,
        next_shift_label: suggestNextShift(initialShift),
        needs_handover: mode === 'shift_done' && currentProgress < 100,
        duration_minutes: mode === 'shift_done' ? '' : '60',
        progress_percent: currentProgress > 0 ? currentProgress : 50,
        summary: '',
        handover_notes: '',
        photos: [],
        ...(fromMy ? { from_my: true } : {}),
    });

    useEffect(() => {
        if (!open) return;
        const shiftNow = defaultShiftByHour();
        const progNow = currentProgress > 0 ? currentProgress : 50;
        form.setData((prev) => ({
            ...prev,
            shift_label: shiftNow,
            next_shift_label: suggestNextShift(shiftNow),
            needs_handover: mode === 'shift_done' && progNow < 100,
            duration_minutes: mode === 'shift_done' ? '' : '60',
            progress_percent: progNow,
        }));
    }, [open, mode, currentProgress]);

    const handleSubmit = (event: React.FormEvent) => {
        event.preventDefault();
        form.transform((data) => ({
            ...data,
            ...(fromMy ? { from_my: true } : {}),
        }));
        form.post(storeWorkLog.url({ tenant, workOrder: workOrderId }), {
            forceFormData: true,
            preserveScroll: true,
            onSuccess: () => {
                form.reset('summary', 'handover_notes', 'photos');
                onOpenChange(false);
            },
        });
    };

    const isShiftFinish = mode === 'shift_done';

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle>
                        {isShiftFinish
                            ? 'Selesai Shift & Catat Progres'
                            : 'Catat Progres / Histori Pengerjaan'}
                    </DialogTitle>
                    <DialogDescription>
                        {isShiftFinish
                            ? 'Timer sesi Anda akan ditutup dan diarsipkan ke histori shift. WO tetap aktif agar dapat dilanjutkan pada shift atau hari berikutnya.'
                            : 'Catat hasil pekerjaan harian atau estafet untuk rekan shift lain tanpa menutup WO.'}
                    </DialogDescription>
                </DialogHeader>

                <form className="space-y-3.5" onSubmit={handleSubmit}>
                    {/* Shift Pills */}
                    <div className="space-y-1.5">
                        <Label className="text-xs">Shift Pengerjaan</Label>
                        <div className="grid grid-cols-4 gap-1.5">
                            {(
                                [
                                    ['pagi', 'Pagi'],
                                    ['siang', 'Siang'],
                                    ['malam', 'Malam'],
                                    ['non_shift', 'Non-Shift'],
                                ] as const
                            ).map(([val, label]) => (
                                <button
                                    key={val}
                                    type="button"
                                    onClick={() => {
                                        form.setData((prev) => ({
                                            ...prev,
                                            shift_label: val,
                                            next_shift_label: suggestNextShift(val),
                                        }));
                                    }}
                                    className={cn(
                                        'cursor-pointer rounded-md border px-2 py-1.5 text-xs font-medium transition-colors',
                                        form.data.shift_label === val
                                            ? 'border-brand bg-brand-soft font-semibold text-brand-deep dark:text-brand-strong'
                                            : 'border-border bg-card text-ink-muted hover:bg-surface-raised',
                                    )}
                                >
                                    {label}
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* Progress % + Optional Duration */}
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="space-y-1.5">
                            <Label htmlFor="shift-progress" className="text-xs">
                                Estimasi Progres ({form.data.progress_percent}%)
                            </Label>
                            <div className="flex flex-wrap gap-1">
                                {[25, 50, 75, 90, 100].map((pct) => (
                                    <button
                                        key={pct}
                                        type="button"
                                        onClick={() => {
                                            form.setData((prev) => ({
                                                ...prev,
                                                progress_percent: pct,
                                                needs_handover:
                                                    pct === 100
                                                        ? false
                                                        : prev.needs_handover,
                                            }));
                                        }}
                                        className={cn(
                                            'cursor-pointer rounded border px-2 py-1 font-mono text-[11px] font-semibold tabular-nums',
                                            form.data.progress_percent === pct
                                                ? 'border-brand bg-brand-soft text-brand-deep dark:text-brand-strong'
                                                : 'border-border bg-card text-ink-muted hover:bg-surface-raised',
                                        )}
                                    >
                                        {pct}%
                                    </button>
                                ))}
                            </div>
                        </div>

                        {!isShiftFinish && (
                            <div className="space-y-1.5">
                                <Label htmlFor="shift-duration" className="text-xs">
                                    Durasi Kerja (menit)
                                </Label>
                                <Input
                                    id="shift-duration"
                                    type="number"
                                    min={0}
                                    max={1440}
                                    value={form.data.duration_minutes}
                                    onChange={(e) =>
                                        form.setData('duration_minutes', e.target.value)
                                    }
                                    className="h-8 text-xs font-mono"
                                />
                            </div>
                        )}
                    </div>

                    <div className="space-y-1.5">
                        <Label htmlFor="shift-summary" className="text-xs">
                            Apa yang sudah dikerjakan
                        </Label>
                        <Textarea
                            id="shift-summary"
                            rows={3}
                            required
                            placeholder="Contoh: Sudah membongkar motor fan AHU Lt.2 & bersihkan ducting, unit aman sementara."
                            value={form.data.summary}
                            onChange={(e) => form.setData('summary', e.target.value)}
                            className="text-xs"
                        />
                        {form.errors.summary && (
                            <p className="text-xs text-danger">{form.errors.summary}</p>
                        )}
                    </div>

                    <div className="space-y-2 rounded-lg border border-border bg-surface-raised/60 p-3">
                        <label
                            htmlFor="shift-needs-handover"
                            className="flex cursor-pointer items-start gap-2 text-xs"
                        >
                            <Checkbox
                                id="shift-needs-handover"
                                checked={form.data.needs_handover}
                                onCheckedChange={(checked) =>
                                    form.setData(
                                        'needs_handover',
                                        checked === true,
                                    )
                                }
                                className="mt-0.5"
                            />
                            <div>
                                <span className="font-semibold text-ink">
                                    Perlu dilanjutkan shift berikutnya
                                </span>
                                <p className="mt-0.5 text-[11px] text-ink-muted">
                                    Otomatis memberi notifikasi ke Leader &amp;
                                    Admin agar segera di-oper ke shift lanjutannya.
                                </p>
                            </div>
                        </label>

                        {form.data.needs_handover && (
                            <div className="space-y-1.5 border-t border-border/70 pt-2">
                                <Label className="text-[11px] text-ink-muted">
                                    Target Shift Penerus
                                </Label>
                                <div className="grid grid-cols-4 gap-1.5">
                                    {(
                                        [
                                            ['pagi', 'Pagi'],
                                            ['siang', 'Siang'],
                                            ['malam', 'Malam'],
                                            ['non_shift', 'Non-Shift'],
                                        ] as const
                                    ).map(([val, label]) => (
                                        <button
                                            key={val}
                                            type="button"
                                            onClick={() =>
                                                form.setData(
                                                    'next_shift_label',
                                                    val,
                                                )
                                            }
                                            className={cn(
                                                'cursor-pointer rounded-md border px-2 py-1 text-[11px] font-medium transition-colors',
                                                form.data.next_shift_label ===
                                                    val
                                                    ? 'border-indigo-500 bg-indigo-50 font-semibold text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-200'
                                                    : 'border-border bg-card text-ink-muted hover:bg-surface-raised',
                                            )}
                                        >
                                            {label}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>

                    <div className="space-y-1.5">
                        <Label htmlFor="shift-handover" className="text-xs">
                            Catatan Estafet untuk Shift Berikutnya (opsional)
                        </Label>
                        <Textarea
                            id="shift-handover"
                            rows={2}
                            placeholder="Contoh: Lanjutkan pasang bearing 6205 setelah barang dari Purchasing tiba."
                            value={form.data.handover_notes}
                            onChange={(e) => form.setData('handover_notes', e.target.value)}
                            className="text-xs"
                        />
                    </div>

                    <div className="space-y-1.5">
                        <Label htmlFor="shift-photos" className="inline-flex items-center gap-1.5 text-xs">
                            <Camera className="size-3.5 text-ink-subtle" aria-hidden="true" />
                            Foto Progres (opsional, maks. 2)
                        </Label>
                        <Input
                            id="shift-photos"
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            multiple
                            onChange={(e) => {
                                const list = Array.from(e.target.files ?? []).slice(0, 2);
                                form.setData('photos', list);
                            }}
                            className="h-9 cursor-pointer text-xs"
                        />
                        {form.errors.photos && (
                            <p className="text-xs text-danger">{form.errors.photos}</p>
                        )}
                    </div>

                    <DialogFooter>
                        <Button
                            type="button"
                            variant="secondary"
                            onClick={() => onOpenChange(false)}
                        >
                            Batal
                        </Button>
                        <Button type="submit" disabled={form.processing}>
                            {isShiftFinish ? 'Simpan & Selesai Shift' : 'Simpan Progres'}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
