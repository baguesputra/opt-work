import type { InertiaConfig } from '@inertiajs/core';
import { Head, Link, router, useForm } from '@inertiajs/react';
import {
    AlertTriangle,
    ArrowUpRight,
    CalendarDays,
    CalendarOff,
    Camera,
    CheckCircle2,
    ChevronLeft,
    ChevronRight,
    Clock,
    ImagePlus,
    ListChecks,
    Lock,
    MapPin,
    PenLine,
    Play,
    Plus,
    RefreshCw,
    Search,
    Send,
    ShieldCheck,
    Sparkles,
    Trash2,
    Users,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
    type DepartmentOption,
    EscalateToWoDialog,
} from '@/components/daily-work/escalate-to-wo-dialog';
import type {
    TargetBranchOption,
    WorkTypeOption,
} from '@/components/work-orders/work-order-target-fields';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { ImageLightbox } from '@/components/enterprise/image-lightbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import {
    DAILY_WORK_STATUS_META,
    type DailyWorkStatus,
    formatDateId,
    formatTimeShort,
    shiftDateLocal,
} from '@/lib/daily-work-date';
import { useRequiredTenant } from '@/lib/tenant';
import { cn } from '@/lib/utils';
import {
    index,
    selfLog as selfLogAction,
    submit as submitAction,
    team as teamRoute,
    templates as templatesRoute,
    update,
} from '@/routes/daily-work';
import { show as workOrdersShow } from '@/routes/work-orders';

type DailyWorkItem = {
    id: string;
    work_date: string;
    title: string;
    description: string | null;
    location: string | null;
    due_time: string | null;
    require_photo: boolean;
    require_verification: boolean;
    status: DailyWorkStatus;
    done_at: string | null;
    result_notes: string | null;
    attachments_urls: string[];
    attachments_count: number;
    submitted_at: string | null;
    verified_at: string | null;
    verifier_name: string | null;
    verification_notes: string | null;
    rejected_at: string | null;
    rejecter_name: string | null;
    rejection_reason: string | null;
    rejection_count: number;
    excused_at: string | null;
    excuser_name: string | null;
    excuse_reason: string | null;
    is_late: boolean;
    source: 'template' | 'adhoc' | 'self_log';
    template_id: string | null;
    escalated_work_order: {
        id: string;
        nomor_wo: string;
        status: string;
    } | null;
};

type DaySummary = {
    total: number;
    completed: number;
    submitted: number;
    in_progress: number;
    pending: number;
    rejected: number;
    excused: number;
    effective_total: number;
    completion_rate: number;
    self_log_total: number;
    self_log_verified: number;
    self_log_submitted: number;
    self_log_in_progress: number;
};

type Pagination = {
    current_page: number;
    last_page: number;
    total: number;
    from: number | null;
    to: number | null;
};

type PageProps = InertiaConfig['sharedPageProps'] & {
    dailyWork: Pagination & { data: DailyWorkItem[] };
    daySummary: DaySummary;
    date: string;
    today: string;
    is_editable_date: boolean;
    can_update: boolean;
    can_manage: boolean;
    can_verify: boolean;
    can_create_wo: boolean;
    active_departments: DepartmentOption[];
    target_branches?: TargetBranchOption[];
    work_types?: WorkTypeOption[];
    default_target_tenant_id?: string | null;
    default_department_id: string | null;
    default_division_id?: string | null;
    filters: {
        search: string;
        status: string;
    };
};

function StatusChip({ status }: { status: DailyWorkStatus }) {
    const meta = DAILY_WORK_STATUS_META[status] ?? DAILY_WORK_STATUS_META.pending;
    const Icon = meta.icon;

    return (
        <span
            className={cn(
                'inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold',
                meta.badge,
            )}
        >
            <Icon aria-hidden="true" className="size-3.5" />
            {meta.label}
        </span>
    );
}

function SubmitDailyWorkDialog({
    item,
    open,
    onOpenChange,
}: {
    item: DailyWorkItem | null;
    open: boolean;
    onOpenChange: (open: boolean) => void;
}) {
    const tenant = useRequiredTenant('daily-work.index');
    const fileInputRef = useRef<HTMLInputElement>(null);
    const [previews, setPreviews] = useState<string[]>([]);

    const form = useForm<{
        location: string;
        result_notes: string;
        attachments: File[];
        keep_existing: boolean;
    }>({
        location: item?.location ?? '',
        result_notes: item?.result_notes ?? '',
        attachments: [],
        keep_existing: true,
    });

    useEffect(() => {
        if (open && item) {
            form.setData({
                location: item.location ?? '',
                result_notes: item.result_notes ?? '',
                attachments: [],
                keep_existing: true,
            });
            form.clearErrors();
            setPreviews([]);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, item?.id]);

    useEffect(() => {
        const urls = form.data.attachments.map((file) => URL.createObjectURL(file));
        setPreviews(urls);
        return () => urls.forEach((url) => URL.revokeObjectURL(url));
    }, [form.data.attachments]);

    if (!item) {
        return null;
    }

    const existingCount = form.data.keep_existing ? item.attachments_urls.length : 0;
    const remainingSlots = Math.max(0, 3 - existingCount - form.data.attachments.length);

    const handleFilesSelected = (files: FileList | null) => {
        if (!files || files.length === 0) {
            return;
        }
        const maxAdd = Math.max(0, 3 - existingCount);
        const merged = [...form.data.attachments, ...Array.from(files)].slice(0, maxAdd);
        form.setData('attachments', merged);
    };

    const handleSubmit = (event: React.FormEvent) => {
        event.preventDefault();
        form.post(submitAction.url({ tenant, dailyWork: item.id }), {
            forceFormData: true,
            preserveScroll: true,
            onSuccess: () => {
                onOpenChange(false);
                form.reset();
                form.clearErrors();
            },
        });
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle>Serahkan Hasil Tugas Harian</DialogTitle>
                    <DialogDescription>
                        {item.title}
                        {item.require_verification
                            ? ' — Akan dikirim ke atasan untuk diverifikasi.'
                            : ' — Langsung tercatat selesai tanpa verifikasi manual.'}
                    </DialogDescription>
                </DialogHeader>

                <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                    {item.status === 'rejected' && item.rejection_reason && (
                        <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-700 dark:text-red-300">
                            <p className="font-semibold">Catatan Revisi Atasan:</p>
                            <p className="mt-0.5">{item.rejection_reason}</p>
                        </div>
                    )}

                    <div className="flex flex-col gap-1.5">
                        <Label htmlFor="submit-location">Lokasi Pelaksanaan</Label>
                        <Input
                            id="submit-location"
                            placeholder="Mis. Lantai 2 Atrium Timur / Ruang Chiller"
                            value={form.data.location}
                            onChange={(event) => form.setData('location', event.target.value)}
                        />
                        {form.errors.location && (
                            <p className="text-xs text-danger">{form.errors.location}</p>
                        )}
                    </div>

                    <div className="flex flex-col gap-1.5">
                        <Label htmlFor="submit-notes">Catatan Hasil (opsional)</Label>
                        <Textarea
                            id="submit-notes"
                            rows={3}
                            placeholder="Ringkasan hasil pengecekan atau temuan lapangan…"
                            value={form.data.result_notes}
                            onChange={(event) => form.setData('result_notes', event.target.value)}
                        />
                        {form.errors.result_notes && (
                            <p className="text-xs text-danger">{form.errors.result_notes}</p>
                        )}
                    </div>

                    <div className="flex flex-col gap-2">
                        <div className="flex items-center justify-between">
                            <Label>
                                Foto Bukti{' '}
                                {item.require_photo ? (
                                    <span className="text-danger">* (Wajib, maks 3)</span>
                                ) : (
                                    <span className="text-ink-muted">(Opsional, maks 3)</span>
                                )}
                            </Label>
                            {item.attachments_urls.length > 0 && form.data.keep_existing && (
                                <button
                                    type="button"
                                    onClick={() => form.setData('keep_existing', false)}
                                    className="text-xs text-danger hover:underline"
                                >
                                    Ganti foto lama
                                </button>
                            )}
                        </div>

                        {form.data.keep_existing && item.attachments_urls.length > 0 && (
                            <div className="flex flex-wrap gap-2">
                                {item.attachments_urls.map((url, idx) => (
                                    <img
                                        key={url}
                                        src={url}
                                        alt={`Lampiran lama ${idx + 1}`}
                                        className="size-16 rounded-lg border border-border object-cover"
                                    />
                                ))}
                            </div>
                        )}

                        {previews.length > 0 && (
                            <div className="flex flex-wrap gap-2">
                                {previews.map((url, idx) => (
                                    <div key={url} className="relative">
                                        <img
                                            src={url}
                                            alt={`Foto baru ${idx + 1}`}
                                            className="size-16 rounded-lg border border-brand/40 object-cover"
                                        />
                                        <button
                                            type="button"
                                            aria-label="Hapus foto"
                                            onClick={() =>
                                                form.setData(
                                                    'attachments',
                                                    form.data.attachments.filter((_, i) => i !== idx),
                                                )
                                            }
                                            className="absolute -top-1.5 -right-1.5 rounded-full bg-danger p-1 text-white shadow"
                                        >
                                            <Trash2 className="size-3" />
                                        </button>
                                    </div>
                                ))}
                            </div>
                        )}

                        {remainingSlots > 0 && (
                            <>
                                <input
                                    ref={fileInputRef}
                                    type="file"
                                    accept="image/jpeg,image/png,image/webp"
                                    multiple
                                    className="hidden"
                                    onChange={(event) => {
                                        handleFilesSelected(event.target.files);
                                        event.target.value = '';
                                    }}
                                />
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => fileInputRef.current?.click()}
                                    className="h-10 border-dashed"
                                >
                                    <ImagePlus aria-hidden="true" className="size-4" />
                                    Pilih / Ambil Foto ({remainingSlots} slot tersisa)
                                </Button>
                            </>
                        )}

                        {(form.errors.attachments || form.errors['attachments.0']) && (
                            <p className="text-xs text-danger">
                                {form.errors.attachments || form.errors['attachments.0']}
                            </p>
                        )}
                    </div>

                    <DialogFooter>
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => onOpenChange(false)}
                        >
                            Batal
                        </Button>
                        <Button type="submit" disabled={form.processing}>
                            <Send aria-hidden="true" className="size-4" />
                            {item.require_verification ? 'Serahkan ke Atasan' : 'Selesaikan Tugas'}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

function SelfLogDialog({
    date,
    open,
    onOpenChange,
}: {
    date: string;
    open: boolean;
    onOpenChange: (open: boolean) => void;
}) {
    const tenant = useRequiredTenant('daily-work.index');
    const fileInputRef = useRef<HTMLInputElement>(null);
    const [previews, setPreviews] = useState<string[]>([]);

    const form = useForm<{
        title: string;
        location: string;
        result_notes: string;
        attachments: File[];
    }>({
        title: '',
        location: '',
        result_notes: '',
        attachments: [],
    });

    useEffect(() => {
        if (open) {
            form.reset();
            form.clearErrors();
            setPreviews([]);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);

    useEffect(() => {
        const urls = form.data.attachments.map((file) => URL.createObjectURL(file));
        setPreviews(urls);
        return () => urls.forEach((url) => URL.revokeObjectURL(url));
    }, [form.data.attachments]);

    const handleFilesSelected = (files: FileList | null) => {
        if (!files || files.length === 0) {
            return;
        }
        const merged = [...form.data.attachments, ...Array.from(files)].slice(0, 3);
        form.setData('attachments', merged);
    };

    const submitWithAction = (action: 'in_progress' | 'submit') => {
        form.transform((data) => ({
            ...data,
            work_date: date,
            action,
        }));
        form.post(selfLogAction.url({ tenant }), {
            forceFormData: true,
            preserveScroll: true,
            onSuccess: () => {
                onOpenChange(false);
                form.reset();
                form.clearErrors();
            },
        });
    };

    const remainingSlots = Math.max(0, 3 - form.data.attachments.length);

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle>Catat Aktivitas Mandiri</DialogTitle>
                    <DialogDescription>
                        Untuk pekerjaan cepat/insidental di luar template rutin ({formatDateId(date)}
                        ). Akan masuk ke antrean verifikasi atasan secara terpisah dari SOP wajib.
                    </DialogDescription>
                </DialogHeader>

                <form
                    onSubmit={(event) => {
                        event.preventDefault();
                        submitWithAction('submit');
                    }}
                    className="flex flex-col gap-4"
                >
                    <div className="flex flex-col gap-1.5">
                        <Label htmlFor="selflog-title">Nama Pekerjaan / Aktivitas *</Label>
                        <Input
                            id="selflog-title"
                            required
                            placeholder="Mis. Cek cepat printer tenant Lt. 2 / setting proyektor rapat"
                            value={form.data.title}
                            onChange={(event) => form.setData('title', event.target.value)}
                            aria-invalid={Boolean(form.errors.title)}
                        />
                        {form.errors.title && (
                            <p className="text-xs text-danger">{form.errors.title}</p>
                        )}
                    </div>

                    <div className="flex flex-col gap-1.5">
                        <Label htmlFor="selflog-location">Lokasi Pelaksanaan (opsional)</Label>
                        <Input
                            id="selflog-location"
                            placeholder="Mis. Tenant A-12 / Ruang Meeting BM"
                            value={form.data.location}
                            onChange={(event) => form.setData('location', event.target.value)}
                        />
                        {form.errors.location && (
                            <p className="text-xs text-danger">{form.errors.location}</p>
                        )}
                    </div>

                    <div className="flex flex-col gap-1.5">
                        <Label htmlFor="selflog-notes">Catatan Hasil / Tindakan (opsional)</Label>
                        <Textarea
                            id="selflog-notes"
                            rows={3}
                            placeholder="Ringkasan apa yang dikerjakan dan hasilnya…"
                            value={form.data.result_notes}
                            onChange={(event) => form.setData('result_notes', event.target.value)}
                        />
                        {form.errors.result_notes && (
                            <p className="text-xs text-danger">{form.errors.result_notes}</p>
                        )}
                    </div>

                    <div className="flex flex-col gap-2">
                        <Label>
                            Foto Bukti <span className="text-ink-muted">(Opsional, maks 3)</span>
                        </Label>

                        {previews.length > 0 && (
                            <div className="flex flex-wrap gap-2">
                                {previews.map((url, idx) => (
                                    <div key={url} className="relative">
                                        <img
                                            src={url}
                                            alt={`Foto aktivitas ${idx + 1}`}
                                            className="size-16 rounded-lg border border-brand/40 object-cover"
                                        />
                                        <button
                                            type="button"
                                            aria-label="Hapus foto"
                                            onClick={() =>
                                                form.setData(
                                                    'attachments',
                                                    form.data.attachments.filter(
                                                        (_, i) => i !== idx,
                                                    ),
                                                )
                                            }
                                            className="absolute -top-1.5 -right-1.5 rounded-full bg-danger p-1 text-white shadow"
                                        >
                                            <Trash2 className="size-3" />
                                        </button>
                                    </div>
                                ))}
                            </div>
                        )}

                        {remainingSlots > 0 && (
                            <>
                                <input
                                    ref={fileInputRef}
                                    type="file"
                                    accept="image/jpeg,image/png,image/webp"
                                    multiple
                                    className="hidden"
                                    onChange={(event) => {
                                        handleFilesSelected(event.target.files);
                                        event.target.value = '';
                                    }}
                                />
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => fileInputRef.current?.click()}
                                    className="h-10 border-dashed"
                                >
                                    <ImagePlus aria-hidden="true" className="size-4" />
                                    Tambah Foto ({remainingSlots} slot tersisa)
                                </Button>
                            </>
                        )}

                        {(form.errors.attachments || form.errors['attachments.0']) && (
                            <p className="text-xs text-danger">
                                {form.errors.attachments || form.errors['attachments.0']}
                            </p>
                        )}
                    </div>

                    <DialogFooter className="gap-2 sm:gap-2">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => onOpenChange(false)}
                        >
                            Batal
                        </Button>
                        <Button
                            type="button"
                            variant="outline"
                            disabled={form.processing}
                            onClick={() => submitWithAction('in_progress')}
                        >
                            <Play aria-hidden="true" className="size-3.5" />
                            Simpan (Proses)
                        </Button>
                        <Button type="submit" disabled={form.processing}>
                            <Send aria-hidden="true" className="size-4" />
                            Simpan & Serahkan
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

function DailyWorkCard({
    item,
    canUpdate,
    canCreateWo,
    isEditableDate,
    onOpenSubmit,
    onOpenEscalate,
    onOpenPhoto,
}: {
    item: DailyWorkItem;
    canUpdate: boolean;
    canCreateWo: boolean;
    isEditableDate: boolean;
    onOpenSubmit: (item: DailyWorkItem) => void;
    onOpenEscalate: (item: DailyWorkItem) => void;
    onOpenPhoto: (url: string) => void;
}) {
    const tenant = useRequiredTenant('daily-work.index');
    const [location, setLocation] = useState(item.location ?? '');
    const form = useForm<{
        status: 'pending' | 'in_progress' | 'done';
        location: string;
    }>({
        status: item.status === 'in_progress' ? 'in_progress' : 'pending',
        location: item.location ?? '',
    });

    useEffect(() => {
        setLocation(item.location ?? '');
    }, [item.id, item.location]);

    const isLocked =
        item.status === 'verified' || item.status === 'done' || item.status === 'excused';
    const canAct = canUpdate && isEditableDate && !isLocked;

    const patchStatus = (nextStatus: 'pending' | 'in_progress' | 'done', nextLocation?: string) => {
        form.setData({ status: nextStatus, location: nextLocation ?? location });
        form.patch(update.url({ tenant, dailyWork: item.id }), {
            preserveScroll: true,
        });
    };

    const statusForChip: DailyWorkStatus = item.status;

    return (
        <Card
            className={cn(
                'gap-0 border-border py-4 shadow-card transition-colors',
                item.status === 'rejected' && 'border-red-500/40',
                item.status === 'submitted' && 'border-amber-500/35',
                (item.status === 'verified' || item.status === 'done') && 'border-emerald-500/30',
            )}
        >
            <CardContent className="flex flex-col gap-3 px-4">
                <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                        <p className="text-base leading-snug font-semibold text-ink">
                            {item.title}
                        </p>
                        {item.description && (
                            <p className="mt-1 text-sm text-ink-muted">{item.description}</p>
                        )}
                    </div>
                    <StatusChip status={statusForChip} />
                </div>

                {/* Metadata badges */}
                <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                    {item.source === 'adhoc' ? (
                        <Badge className="gap-1 border-transparent bg-owner-urgent-subtle text-owner-urgent">
                            <Sparkles aria-hidden="true" className="size-3" />
                            Tugas tambahan
                        </Badge>
                    ) : item.source === 'self_log' ? (
                        <Badge className="gap-1 border-violet-500/25 bg-violet-500/10 text-violet-700 dark:text-violet-300">
                            <PenLine aria-hidden="true" className="size-3" />
                            Aktivitas Mandiri
                        </Badge>
                    ) : (
                        <Badge className="gap-1 border-transparent bg-info-subtle text-info">
                            <RefreshCw aria-hidden="true" className="size-3" />
                            Rutin
                        </Badge>
                    )}

                    {item.escalated_work_order && (
                        <Link
                            href={workOrdersShow({
                                tenant,
                                workOrder: item.escalated_work_order.id,
                            })}
                            className="inline-flex items-center gap-1 rounded-full border border-brand/30 bg-brand-soft px-2.5 py-0.5 font-mono text-[11px] font-semibold text-brand hover:underline"
                        >
                            {item.escalated_work_order.nomor_wo}
                            <ArrowUpRight aria-hidden="true" className="size-3" />
                        </Link>
                    )}

                    {item.due_time && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-surface-sunken px-2 py-0.5 font-mono text-[11px] font-medium text-ink">
                            <Clock aria-hidden="true" className="size-3 text-ink-subtle" />
                            Target {item.due_time}
                        </span>
                    )}

                    {item.require_photo && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2 py-0.5 text-[11px] font-medium text-ink-muted">
                            <Camera aria-hidden="true" className="size-3" />
                            Wajib Foto
                        </span>
                    )}

                    {!item.require_verification && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-surface-sunken px-2 py-0.5 text-[11px] text-ink-muted">
                            Langsung Selesai
                        </span>
                    )}

                    {item.location && (
                        <span className="inline-flex items-center gap-1">
                            <MapPin aria-hidden="true" className="size-3.5" />
                            {item.location}
                        </span>
                    )}

                    {item.submitted_at && (
                        <span>Diserahkan {formatTimeShort(item.submitted_at)}</span>
                    )}

                    {item.verified_at && item.verifier_name && (
                        <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300">
                            <ShieldCheck aria-hidden="true" className="size-3.5" />
                            Diverifikasi {item.verifier_name} ({formatTimeShort(item.verified_at)})
                        </span>
                    )}
                </div>

                {/* Rejection banner */}
                {item.status === 'rejected' && item.rejection_reason && (
                    <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                        <div className="flex items-center justify-between gap-2 font-semibold">
                            <span className="inline-flex items-center gap-1">
                                <AlertTriangle aria-hidden="true" className="size-3.5" />
                                Dikembalikan untuk Revisi
                                {item.rejection_count > 1 ? ` (Revisi ke-${item.rejection_count})` : ''}
                            </span>
                            {item.rejecter_name && <span>oleh {item.rejecter_name}</span>}
                        </div>
                        <p className="mt-1">{item.rejection_reason}</p>
                    </div>
                )}

                {/* Excuse banner */}
                {item.status === 'excused' && (
                    <div className="flex items-center gap-2 rounded-lg border border-border bg-surface-sunken px-3 py-2 text-xs text-ink-muted">
                        <CalendarOff aria-hidden="true" className="size-4 shrink-0" />
                        <span>
                            Dikecualikan dari KPI: <strong>{item.excuse_reason}</strong>
                            {item.excuser_name ? ` (oleh ${item.excuser_name})` : ''}
                        </span>
                    </div>
                )}

                {/* Result notes + photo thumbnails */}
                {(item.result_notes || item.attachments_urls.length > 0) && (
                    <div className="flex flex-col gap-2 rounded-lg border border-border/70 bg-surface-sunken/60 p-3">
                        {item.result_notes && (
                            <p className="text-xs text-ink">{item.result_notes}</p>
                        )}
                        {item.attachments_urls.length > 0 && (
                            <div className="flex flex-wrap gap-2">
                                {item.attachments_urls.map((url, idx) => (
                                    <button
                                        key={url}
                                        type="button"
                                        onClick={() => onOpenPhoto(url)}
                                        className="group overflow-hidden rounded-lg border border-border focus-visible:ring-2 focus-visible:ring-brand/50"
                                    >
                                        <img
                                            src={url}
                                            alt={`Bukti ${idx + 1} - ${item.title}`}
                                            className="size-16 object-cover transition-transform duration-150 group-hover:scale-105"
                                        />
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>
                )}

                {item.verification_notes && (item.status === 'verified' || item.status === 'done') && (
                    <p className="text-xs text-emerald-700 dark:text-emerald-300">
                        Catatan verifikator: {item.verification_notes}
                    </p>
                )}

                {/* Escalate action even on submitted/verified items (if not yet escalated & not excused) */}
                {!canAct && canCreateWo && !item.escalated_work_order && item.status !== 'excused' && (
                    <div className="flex justify-end border-t border-border pt-2.5">
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => onOpenEscalate(item)}
                        >
                            <ArrowUpRight aria-hidden="true" className="size-3.5" />
                            Eskalasi ke WO
                        </Button>
                    </div>
                )}

                {/* Action bar for editable owner */}
                {canAct && (
                    <div className="flex flex-col gap-2 border-t border-border pt-3 sm:flex-row sm:items-center">
                        <Input
                            aria-label={`Lokasi untuk ${item.title}`}
                            placeholder="Lokasi pekerjaan (opsional)"
                            value={location}
                            onChange={(event) => setLocation(event.target.value)}
                            onBlur={() => {
                                if (
                                    location !== (item.location ?? '') &&
                                    item.status !== 'submitted'
                                ) {
                                    const safeStatus =
                                        item.status === 'in_progress' ? 'in_progress' : 'pending';
                                    patchStatus(safeStatus, location);
                                }
                            }}
                            className="h-10 flex-1"
                        />
                        <div className="flex flex-wrap gap-1.5">
                            {canCreateWo && !item.escalated_work_order && (
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    onClick={() => onOpenEscalate(item)}
                                    className="h-10"
                                >
                                    <ArrowUpRight aria-hidden="true" className="size-3.5" />
                                    Eskalasi ke WO
                                </Button>
                            )}
                            {item.status !== 'in_progress' && item.status !== 'submitted' && (
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    disabled={form.processing}
                                    onClick={() => patchStatus('in_progress')}
                                    className="h-10"
                                >
                                    <Play aria-hidden="true" className="size-3.5" />
                                    Mulai
                                </Button>
                            )}
                            {item.status !== 'submitted' && (
                                <Button
                                    type="button"
                                    size="sm"
                                    disabled={form.processing}
                                    onClick={() => onOpenSubmit(item)}
                                    className="h-10"
                                >
                                    <Send aria-hidden="true" className="size-3.5" />
                                    {item.status === 'rejected'
                                        ? 'Serahkan Ulang'
                                        : 'Serahkan Hasil'}
                                </Button>
                            )}
                            {item.status === 'submitted' && (
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    onClick={() => onOpenSubmit(item)}
                                    className="h-10"
                                >
                                    Perbarui Bukti
                                </Button>
                            )}
                        </div>
                    </div>
                )}
            </CardContent>
        </Card>
    );
}

export default function DailyWorkIndex({
    dailyWork,
    daySummary,
    date,
    today,
    is_editable_date,
    can_update,
    can_manage,
    can_verify,
    can_create_wo,
    active_departments,
    target_branches = [],
    work_types = [],
    default_target_tenant_id = null,
    default_department_id,
    default_division_id = null,
    filters,
}: PageProps) {
    const tenant = useRequiredTenant('daily-work.index');
    const [searchTerm, setSearchTerm] = useState(filters?.search ?? '');
    const [appliedSearch, setAppliedSearch] = useState(filters?.search ?? '');
    const [statusFilter, setStatusFilter] = useState(filters?.status ?? 'all');
    const [navigating, setNavigating] = useState(false);
    const [submittingItem, setSubmittingItem] = useState<DailyWorkItem | null>(null);
    const [selfLogOpen, setSelfLogOpen] = useState(false);
    const [escalatingItem, setEscalatingItem] = useState<DailyWorkItem | null>(null);
    const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
    const skipFirstQuery = useRef(true);

    useEffect(() => {
        const timer = setTimeout(() => setAppliedSearch(searchTerm), 300);
        return () => clearTimeout(timer);
    }, [searchTerm]);

    const buildParams = (
        overrides: Record<string, string | undefined> = {},
    ): Record<string, string | undefined> => ({
        search: appliedSearch || undefined,
        status: statusFilter !== 'all' ? statusFilter : undefined,
        date: date !== today ? date : undefined,
        ...overrides,
    });

    const goTo = (overrides: Record<string, string | undefined>) => {
        setNavigating(true);
        router.get(index.url({ tenant }), buildParams(overrides), {
            preserveState: true,
            preserveScroll: true,
            onStart: () => setNavigating(true),
            onFinish: () => setNavigating(false),
        });
    };

    useEffect(() => {
        if (skipFirstQuery.current) {
            skipFirstQuery.current = false;
            return;
        }
        router.get(index.url({ tenant }), buildParams({ page: '1' }), {
            preserveState: true,
            preserveScroll: true,
            replace: true,
            onStart: () => setNavigating(true),
            onFinish: () => setNavigating(false),
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [appliedSearch, statusFilter]);

    const hasItems = dailyWork.data.length > 0;
    const isFutureDate = date > today;

    return (
        <>
            <Head title="Daily Work" />

            <div className="flex flex-col gap-4">
                {/* Top navigation bar + quick links for HOD/TL */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                            variant="outline"
                            size="icon"
                            aria-label="Hari sebelumnya"
                            onClick={() => goTo({ date: shiftDateLocal(date, -1) })}
                        >
                            <ChevronLeft aria-hidden="true" className="size-4" />
                        </Button>
                        <Button
                            variant="outline"
                            size="icon"
                            aria-label="Hari berikutnya"
                            onClick={() => goTo({ date: shiftDateLocal(date, 1) })}
                        >
                            <ChevronRight aria-hidden="true" className="size-4" />
                        </Button>
                        <p className="ml-1 flex items-center gap-1.5 text-sm font-semibold text-ink">
                            <CalendarDays aria-hidden="true" className="size-4 text-ink-muted" />
                            {formatDateId(date)}
                        </p>
                        {date !== today && (
                            <Button
                                variant="ghost"
                                size="sm"
                                className="ml-1"
                                onClick={() => goTo({ date: undefined })}
                            >
                                Hari ini
                            </Button>
                        )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        {can_update && is_editable_date && (
                            <Button
                                type="button"
                                size="sm"
                                onClick={() => setSelfLogOpen(true)}
                            >
                                <Plus aria-hidden="true" className="size-4" />
                                Catat Aktivitas
                            </Button>
                        )}
                        {(can_manage || can_verify) && (
                            <Button asChild variant="outline" size="sm">
                                <Link href={teamRoute({ tenant })}>
                                    <Users aria-hidden="true" className="size-4" />
                                    Pantau Tim
                                </Link>
                            </Button>
                        )}
                        {can_manage && (
                            <Button asChild variant="outline" size="sm">
                                <Link href={templatesRoute({ tenant })}>
                                    <ListChecks aria-hidden="true" className="size-4" />
                                    Kelola Template
                                </Link>
                            </Button>
                        )}
                    </div>
                </div>

                {/* Day Progress Strip */}
                <Card className="border-border py-3.5 shadow-card">
                    <CardContent className="flex flex-col gap-2.5 px-4">
                        <div className="flex flex-wrap items-center gap-2">
                            <div className="flex items-center gap-2">
                                <span className="text-xs font-medium text-ink-muted">
                                    Progres SOP Wajib Hari Ini
                                </span>
                                <span className="font-mono text-base font-bold text-ink tabular-nums">
                                    {daySummary.completion_rate}%
                                </span>
                            </div>
                            <div className="ml-auto flex flex-wrap items-center gap-3 text-xs text-ink-muted">
                                <span>
                                    <strong className="text-emerald-600 dark:text-emerald-400">
                                        {daySummary.completed}
                                    </strong>{' '}
                                    / {daySummary.effective_total} selesai
                                </span>
                                {daySummary.submitted > 0 && (
                                    <span className="text-amber-600 dark:text-amber-400">
                                        {daySummary.submitted} menunggu verifikasi
                                    </span>
                                )}
                                {daySummary.rejected > 0 && (
                                    <span className="font-medium text-danger">
                                        {daySummary.rejected} perlu revisi
                                    </span>
                                )}
                                {daySummary.excused > 0 && (
                                    <span>{daySummary.excused} dikecualikan</span>
                                )}
                                {daySummary.self_log_total > 0 && (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-violet-500/10 px-2 py-0.5 font-medium text-violet-700 dark:text-violet-300">
                                        +{daySummary.self_log_total} Aktivitas Mandiri (
                                        {daySummary.self_log_verified} terverifikasi)
                                    </span>
                                )}
                            </div>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-surface-sunken">
                            <div
                                className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                                style={{ width: `${daySummary.completion_rate}%` }}
                            />
                        </div>
                    </CardContent>
                </Card>

                {/* Date-Lock Banner */}
                {!is_editable_date && can_update && (
                    <div className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200">
                        <Lock aria-hidden="true" className="size-4 shrink-0" />
                        <span>
                            {isFutureDate
                                ? 'Tanggal masa depan terkunci — tugas rutin baru aktif pada hari pelaksanaannya.'
                                : 'Tanggal ini sudah terkunci (read-only). Tugas harian hanya dapat diisi pada hari pelaksanaan atau kemarin sebelum 09:00 WITA.'}
                        </span>
                    </div>
                )}

                {/* Filter bar */}
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <div className="relative sm:max-w-xs sm:flex-1">
                        <Search
                            aria-hidden="true"
                            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-subtle"
                        />
                        <Input
                            type="search"
                            aria-label="Cari judul tugas"
                            placeholder="Cari tugas…"
                            value={searchTerm}
                            onChange={(event) => setSearchTerm(event.target.value)}
                            className="h-8.5 pl-9"
                        />
                    </div>
                    <Select value={statusFilter} onValueChange={setStatusFilter}>
                        <SelectTrigger aria-label="Filter status" className="h-8.5 sm:w-52">
                            <SelectValue placeholder="Semua status" />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="all">Semua status</SelectItem>
                            <SelectItem value="pending">Belum Dikerjakan</SelectItem>
                            <SelectItem value="in_progress">Sedang Dikerjakan</SelectItem>
                            <SelectItem value="submitted">Menunggu Verifikasi</SelectItem>
                            <SelectItem value="verified">Terverifikasi / Selesai</SelectItem>
                            <SelectItem value="rejected">Perlu Revisi</SelectItem>
                            <SelectItem value="excused">Dikecualikan</SelectItem>
                        </SelectContent>
                    </Select>
                </div>

                {navigating ? (
                    <div className="flex flex-col gap-3" aria-busy="true">
                        <Skeleton className="h-28 w-full rounded-xl" />
                        <Skeleton className="h-28 w-full rounded-xl" />
                        <Skeleton className="h-28 w-full rounded-xl" />
                    </div>
                ) : hasItems ? (
                    <div className="flex flex-col gap-3">
                        {dailyWork.data.map((item) => (
                            <DailyWorkCard
                                key={item.id}
                                item={item}
                                canUpdate={can_update}
                                canCreateWo={can_create_wo}
                                isEditableDate={is_editable_date}
                                onOpenSubmit={setSubmittingItem}
                                onOpenEscalate={setEscalatingItem}
                                onOpenPhoto={setLightboxUrl}
                            />
                        ))}
                    </div>
                ) : (
                    <EmptyState
                        icon={CalendarDays}
                        title="Belum ada tugas untuk tanggal ini"
                        description={
                            isFutureDate
                                ? 'Tugas rutin tidak ditampilkan sebelum hari pelaksanaannya.'
                                : 'Template rutin dari atasan akan muncul otomatis di sini setiap harinya.'
                        }
                    />
                )}

                {dailyWork.last_page > 1 && (
                    <nav
                        aria-label="Paginasi daftar tugas"
                        className="flex items-center justify-between gap-3"
                    >
                        <Button
                            variant="outline"
                            size="sm"
                            disabled={dailyWork.current_page <= 1}
                            onClick={() => goTo({ page: String(dailyWork.current_page - 1) })}
                        >
                            <ChevronLeft aria-hidden="true" className="size-4" />
                            Sebelumnya
                        </Button>
                        <p aria-live="polite" className="text-xs text-ink-muted">
                            Halaman {dailyWork.current_page} dari {dailyWork.last_page}
                        </p>
                        <Button
                            variant="outline"
                            size="sm"
                            disabled={dailyWork.current_page >= dailyWork.last_page}
                            onClick={() => goTo({ page: String(dailyWork.current_page + 1) })}
                        >
                            Berikutnya
                            <ChevronRight aria-hidden="true" className="size-4" />
                        </Button>
                    </nav>
                )}
            </div>

            <SubmitDailyWorkDialog
                item={submittingItem}
                open={submittingItem !== null}
                onOpenChange={(open) => {
                    if (!open) {
                        setSubmittingItem(null);
                    }
                }}
            />

            <SelfLogDialog
                date={date}
                open={selfLogOpen}
                onOpenChange={setSelfLogOpen}
            />

            <EscalateToWoDialog
                item={escalatingItem}
                open={escalatingItem !== null}
                onOpenChange={(open) => {
                    if (!open) {
                        setEscalatingItem(null);
                    }
                }}
                departments={active_departments}
                targetBranches={target_branches}
                workTypes={work_types}
                defaultTargetTenantId={default_target_tenant_id}
                defaultDepartmentId={default_department_id}
                defaultDivisionId={default_division_id}
            />

            <ImageLightbox
                images={lightboxUrl ? [{ url: lightboxUrl, alt: 'Pratinjau foto bukti' }] : []}
                index={lightboxUrl ? 0 : null}
                onIndexChange={(next) => {
                    if (next === null) {
                        setLightboxUrl(null);
                    }
                }}
            />
        </>
    );
}

DailyWorkIndex.layout = {
    breadcrumbs: [{ title: 'Daily Work' }],
    title: 'Daily Work',
    description: 'Tugas harian rutin dan tambahan beserta bukti pelaksanaan',
};
