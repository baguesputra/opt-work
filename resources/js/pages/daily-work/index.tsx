import type { InertiaConfig } from '@inertiajs/core';
import { Head, Link, router, useForm } from '@inertiajs/react';
import {
    AlertTriangle,
    ArrowUpRight,
    CalendarDays,
    ChevronLeft,
    ChevronRight,
    Clock,
    ImagePlus,
    ListChecks,
    Lock,
    MapPin,
    Play,
    Plus,
    Search,
    Send,
    Trash2,
    Users,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
    DailyWorkDetailDialog,
    type DailyWorkListItem,
    DailyWorkPhotoThumbnails,
    DailyWorkSourceBadge,
    DailyWorkStatusBadge,
} from '@/components/daily-work/daily-work-detail-dialog';
import {
    type DepartmentOption,
    EscalateToWoDialog,
} from '@/components/daily-work/escalate-to-wo-dialog';
import type {
    TargetBranchOption,
    WorkTypeOption,
} from '@/components/work-orders/work-order-target-fields';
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
import { ImageLightbox, type LightboxImage } from '@/components/enterprise/image-lightbox';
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
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import {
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

type DailyWorkItem = DailyWorkListItem;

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
    const [detailItem, setDetailItem] = useState<DailyWorkItem | null>(null);
    const [selfLogOpen, setSelfLogOpen] = useState(false);
    const [escalatingItem, setEscalatingItem] = useState<DailyWorkItem | null>(null);
    const [lightbox, setLightbox] = useState<{ images: LightboxImage[]; index: number } | null>(
        null,
    );
    const [busyId, setBusyId] = useState<string | null>(null);
    const skipFirstQuery = useRef(true);

    const openLightbox = (urls: string[], startIndex: number, title: string) => {
        setLightbox({
            images: urls.map((url, idx) => ({
                url,
                alt: `Bukti ${idx + 1} - ${title}`,
                caption: title,
            })),
            index: startIndex,
        });
    };

    const isItemLocked = (item: DailyWorkItem) =>
        item.status === 'verified' || item.status === 'done' || item.status === 'excused';

    const canActOnItem = (item: DailyWorkItem) =>
        can_update && is_editable_date && !isItemLocked(item);

    const patchStatus = (item: DailyWorkItem, nextStatus: 'pending' | 'in_progress') => {
        setBusyId(item.id);
        router.patch(
            update.url({ tenant, dailyWork: item.id }),
            { status: nextStatus, location: item.location ?? '' },
            {
                preserveScroll: true,
                onFinish: () => setBusyId(null),
            },
        );
    };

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

                {/* Day Progress Strip (compact) */}
                <Card className="border-border py-2.5 shadow-card">
                    <CardContent className="flex flex-col gap-2 px-3.5">
                        <div className="flex flex-wrap items-center gap-2">
                            <div className="flex items-center gap-2">
                                <span className="text-xs font-medium text-ink-muted">
                                    Progres SOP Wajib
                                </span>
                                <span className="font-mono text-sm font-bold text-ink tabular-nums">
                                    {daySummary.completion_rate}%
                                </span>
                            </div>
                            <div className="ml-auto flex flex-wrap items-center gap-2.5 text-xs text-ink-muted">
                                <span>
                                    <strong className="text-emerald-600 dark:text-emerald-400">
                                        {daySummary.completed}
                                    </strong>{' '}
                                    / {daySummary.effective_total} selesai
                                </span>
                                {daySummary.submitted > 0 && (
                                    <span className="text-amber-600 dark:text-amber-400">
                                        {daySummary.submitted} menunggu
                                    </span>
                                )}
                                {daySummary.rejected > 0 && (
                                    <span className="font-medium text-danger">
                                        {daySummary.rejected} revisi
                                    </span>
                                )}
                                {daySummary.excused > 0 && (
                                    <span>{daySummary.excused} dikecualikan</span>
                                )}
                                {daySummary.self_log_total > 0 && (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-violet-500/10 px-2 py-0.5 text-[11px] font-medium text-violet-700 dark:text-violet-300">
                                        +{daySummary.self_log_total} Mandiri (
                                        {daySummary.self_log_verified} selesai)
                                    </span>
                                )}
                            </div>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-sunken">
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
                    <Card className="overflow-hidden border-border py-0 shadow-card" aria-busy="true">
                        <div className="divide-y divide-border p-3">
                            {Array.from({ length: 6 }).map((_, idx) => (
                                <div key={idx} className="flex items-center gap-3 py-2.5">
                                    <Skeleton className="h-4 flex-1" />
                                    <Skeleton className="h-4 w-24" />
                                    <Skeleton className="h-6 w-20 rounded-full" />
                                    <Skeleton className="h-7 w-24" />
                                </div>
                            ))}
                        </div>
                    </Card>
                ) : hasItems ? (
                    <>
                        {/* Desktop Dense Table */}
                        <Card className="hidden overflow-hidden border-border py-0 shadow-card md:block">
                            <Table>
                                <TableHeader>
                                    <TableRow className="bg-surface-raised/60 hover:bg-surface-raised/60">
                                        <TableHead className="min-w-[260px]">
                                            Tugas &amp; Lokasi
                                        </TableHead>
                                        <TableHead className="w-[165px]">
                                            Sumber &amp; Target
                                        </TableHead>
                                        <TableHead className="w-[210px]">
                                            Bukti &amp; Catatan
                                        </TableHead>
                                        <TableHead className="w-[130px]">Status</TableHead>
                                        <TableHead className="w-[200px] text-right">Aksi</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {dailyWork.data.map((item) => {
                                        const canAct = canActOnItem(item);
                                        const isCompleted = isItemLocked(item);
                                        const isRejected = item.status === 'rejected';
                                        const rowTime = item.verified_at
                                            ? `Ver. ${formatTimeShort(item.verified_at)}`
                                            : item.submitted_at
                                              ? `Kirim ${formatTimeShort(item.submitted_at)}`
                                              : null;

                                        return (
                                            <TableRow
                                                key={item.id}
                                                onClick={() => setDetailItem(item)}
                                                className={cn(
                                                    'cursor-pointer transition-colors hover:bg-surface-raised/60',
                                                    isRejected &&
                                                        'border-l-2 border-l-danger bg-red-500/[0.03] hover:bg-red-500/[0.06]',
                                                )}
                                            >
                                                <TableCell className="max-w-[380px] py-2.5 align-middle">
                                                    <div className="flex flex-col gap-0.5">
                                                        <div className="flex items-center gap-2">
                                                            <span className="truncate text-sm font-medium text-ink">
                                                                {item.title}
                                                            </span>
                                                            {item.escalated_work_order && (
                                                                <Link
                                                                    href={workOrdersShow({
                                                                        tenant,
                                                                        workOrder:
                                                                            item
                                                                                .escalated_work_order
                                                                                .id,
                                                                    })}
                                                                    onClick={(event) =>
                                                                        event.stopPropagation()
                                                                    }
                                                                    className="inline-flex shrink-0 items-center gap-0.5 rounded border border-brand/30 bg-brand-soft px-1.5 py-0 font-mono text-[10px] font-semibold text-brand hover:underline"
                                                                >
                                                                    {
                                                                        item.escalated_work_order
                                                                            .nomor_wo
                                                                    }
                                                                    <ArrowUpRight
                                                                        aria-hidden="true"
                                                                        className="size-2.5"
                                                                    />
                                                                </Link>
                                                            )}
                                                        </div>
                                                        {isRejected && item.rejection_reason ? (
                                                            <p className="flex items-center gap-1 truncate text-xs font-medium text-danger">
                                                                <AlertTriangle
                                                                    aria-hidden="true"
                                                                    className="size-3 shrink-0"
                                                                />
                                                                <span className="truncate">
                                                                    {item.rejection_reason}
                                                                </span>
                                                            </p>
                                                        ) : item.location || item.description ? (
                                                            <div className="flex items-center gap-2 text-xs text-ink-muted">
                                                                {item.location && (
                                                                    <span className="inline-flex shrink-0 items-center gap-1">
                                                                        <MapPin
                                                                            aria-hidden="true"
                                                                            className="size-3 text-ink-subtle"
                                                                        />
                                                                        <span className="max-w-[180px] truncate">
                                                                            {item.location}
                                                                        </span>
                                                                    </span>
                                                                )}
                                                                {item.description && (
                                                                    <span className="truncate text-ink-subtle">
                                                                        {item.location ? '· ' : ''}
                                                                        {item.description}
                                                                    </span>
                                                                )}
                                                            </div>
                                                        ) : null}
                                                    </div>
                                                </TableCell>

                                                <TableCell className="py-2.5 align-middle">
                                                    <div className="flex flex-col items-start gap-1">
                                                        <div className="flex items-center gap-1.5">
                                                            <DailyWorkSourceBadge
                                                                source={item.source}
                                                            />
                                                            {item.due_time && (
                                                                <span className="inline-flex items-center gap-0.5 font-mono text-[11px] font-medium text-ink tabular-nums">
                                                                    <Clock
                                                                        aria-hidden="true"
                                                                        className="size-3 text-ink-subtle"
                                                                    />
                                                                    {item.due_time}
                                                                </span>
                                                            )}
                                                        </div>
                                                        {!item.require_verification && (
                                                            <span className="text-[10px] text-ink-subtle">
                                                                Otomatis selesai
                                                            </span>
                                                        )}
                                                    </div>
                                                </TableCell>

                                                <TableCell className="max-w-[220px] py-2.5 align-middle">
                                                    <div className="flex items-center gap-2">
                                                        <DailyWorkPhotoThumbnails
                                                            urls={item.attachments_urls}
                                                            title={item.title}
                                                            requirePhoto={item.require_photo}
                                                            isCompleted={isCompleted}
                                                            onOpenLightbox={openLightbox}
                                                        />
                                                        {item.result_notes && (
                                                            <span className="truncate text-xs text-ink-muted">
                                                                {item.result_notes}
                                                            </span>
                                                        )}
                                                    </div>
                                                </TableCell>

                                                <TableCell className="py-2.5 align-middle">
                                                    <div className="flex flex-col items-start gap-0.5">
                                                        <DailyWorkStatusBadge
                                                            status={item.status}
                                                        />
                                                        {rowTime && (
                                                            <span className="font-mono text-[10px] text-ink-subtle tabular-nums">
                                                                {rowTime}
                                                            </span>
                                                        )}
                                                    </div>
                                                </TableCell>

                                                <TableCell
                                                    className="py-2.5 text-right align-middle"
                                                    onClick={(event) => event.stopPropagation()}
                                                >
                                                    <div className="inline-flex items-center justify-end gap-1">
                                                        {canAct ? (
                                                            <>
                                                                {item.status !== 'in_progress' &&
                                                                    item.status !== 'submitted' && (
                                                                        <Button
                                                                            type="button"
                                                                            size="sm"
                                                                            variant="outline"
                                                                            disabled={
                                                                                busyId === item.id
                                                                            }
                                                                            onClick={() =>
                                                                                patchStatus(
                                                                                    item,
                                                                                    'in_progress',
                                                                                )
                                                                            }
                                                                            className="h-7.5 px-2 text-xs"
                                                                        >
                                                                            <Play
                                                                                aria-hidden="true"
                                                                                className="size-3"
                                                                            />
                                                                            Mulai
                                                                        </Button>
                                                                    )}
                                                                <Button
                                                                    type="button"
                                                                    size="sm"
                                                                    variant={
                                                                        item.status === 'submitted'
                                                                            ? 'outline'
                                                                            : 'default'
                                                                    }
                                                                    disabled={busyId === item.id}
                                                                    onClick={() =>
                                                                        setSubmittingItem(item)
                                                                    }
                                                                    className="h-7.5 px-2.5 text-xs"
                                                                >
                                                                    {item.status === 'submitted'
                                                                        ? 'Perbarui'
                                                                        : item.status === 'rejected'
                                                                          ? 'Revisi'
                                                                          : 'Serahkan'}
                                                                </Button>
                                                                {can_create_wo &&
                                                                    !item.escalated_work_order && (
                                                                        <Button
                                                                            type="button"
                                                                            size="icon"
                                                                            variant="outline"
                                                                            title="Eskalasi ke Work Order"
                                                                            aria-label={`Eskalasi ${item.title} ke Work Order`}
                                                                            onClick={() =>
                                                                                setEscalatingItem(
                                                                                    item,
                                                                                )
                                                                            }
                                                                            className="size-7.5"
                                                                        >
                                                                            <ArrowUpRight
                                                                                aria-hidden="true"
                                                                                className="size-3.5"
                                                                            />
                                                                        </Button>
                                                                    )}
                                                            </>
                                                        ) : (
                                                            can_create_wo &&
                                                            !item.escalated_work_order &&
                                                            item.status !== 'excused' && (
                                                                <Button
                                                                    type="button"
                                                                    size="sm"
                                                                    variant="outline"
                                                                    onClick={() =>
                                                                        setEscalatingItem(item)
                                                                    }
                                                                    className="h-7.5 px-2 text-xs"
                                                                >
                                                                    <ArrowUpRight
                                                                        aria-hidden="true"
                                                                        className="size-3"
                                                                    />
                                                                    Eskalasi WO
                                                                </Button>
                                                            )
                                                        )}
                                                    </div>
                                                </TableCell>
                                            </TableRow>
                                        );
                                    })}
                                </TableBody>
                            </Table>
                        </Card>

                        {/* Mobile Compact List */}
                        <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card shadow-card md:hidden">
                            {dailyWork.data.map((item) => {
                                const canAct = canActOnItem(item);
                                const isCompleted = isItemLocked(item);
                                const isRejected = item.status === 'rejected';

                                return (
                                    <div
                                        key={item.id}
                                        onClick={() => setDetailItem(item)}
                                        className={cn(
                                            'flex cursor-pointer flex-col gap-2 px-3.5 py-2.5 transition-colors hover:bg-surface-raised/60',
                                            isRejected &&
                                                'border-l-2 border-l-danger bg-red-500/[0.03]',
                                        )}
                                    >
                                        <div className="flex items-start justify-between gap-2">
                                            <div className="min-w-0">
                                                <p className="truncate text-sm font-medium text-ink">
                                                    {item.title}
                                                </p>
                                                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-ink-muted">
                                                    <DailyWorkSourceBadge source={item.source} />
                                                    {item.due_time && (
                                                        <span className="font-mono tabular-nums">
                                                            {item.due_time}
                                                        </span>
                                                    )}
                                                    {item.location && (
                                                        <span className="inline-flex max-w-[160px] items-center gap-0.5 truncate">
                                                            <MapPin
                                                                aria-hidden="true"
                                                                className="size-3 shrink-0"
                                                            />
                                                            {item.location}
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                            <DailyWorkStatusBadge status={item.status} />
                                        </div>

                                        {isRejected && item.rejection_reason && (
                                            <p className="flex items-center gap-1 truncate text-xs font-medium text-danger">
                                                <AlertTriangle
                                                    aria-hidden="true"
                                                    className="size-3 shrink-0"
                                                />
                                                <span className="truncate">
                                                    {item.rejection_reason}
                                                </span>
                                            </p>
                                        )}

                                        <div
                                            className="flex items-center justify-between gap-2"
                                            onClick={(event) => event.stopPropagation()}
                                        >
                                            <div className="flex min-w-0 items-center gap-2">
                                                <DailyWorkPhotoThumbnails
                                                    urls={item.attachments_urls}
                                                    title={item.title}
                                                    requirePhoto={item.require_photo}
                                                    isCompleted={isCompleted}
                                                    onOpenLightbox={openLightbox}
                                                />
                                                {item.escalated_work_order && (
                                                    <Link
                                                        href={workOrdersShow({
                                                            tenant,
                                                            workOrder:
                                                                item.escalated_work_order.id,
                                                        })}
                                                        className="inline-flex shrink-0 items-center gap-0.5 rounded border border-brand/30 bg-brand-soft px-1.5 py-0 font-mono text-[10px] font-semibold text-brand"
                                                    >
                                                        {item.escalated_work_order.nomor_wo}
                                                    </Link>
                                                )}
                                            </div>

                                            <div className="flex shrink-0 items-center gap-1">
                                                {canAct ? (
                                                    <>
                                                        {item.status !== 'in_progress' &&
                                                            item.status !== 'submitted' && (
                                                                <Button
                                                                    type="button"
                                                                    size="sm"
                                                                    variant="outline"
                                                                    disabled={busyId === item.id}
                                                                    onClick={() =>
                                                                        patchStatus(
                                                                            item,
                                                                            'in_progress',
                                                                        )
                                                                    }
                                                                    className="h-7 px-2 text-xs"
                                                                >
                                                                    Mulai
                                                                </Button>
                                                            )}
                                                        <Button
                                                            type="button"
                                                            size="sm"
                                                            variant={
                                                                item.status === 'submitted'
                                                                    ? 'outline'
                                                                    : 'default'
                                                            }
                                                            disabled={busyId === item.id}
                                                            onClick={() => setSubmittingItem(item)}
                                                            className="h-7 px-2.5 text-xs"
                                                        >
                                                            {item.status === 'submitted'
                                                                ? 'Perbarui'
                                                                : item.status === 'rejected'
                                                                  ? 'Revisi'
                                                                  : 'Serahkan'}
                                                        </Button>
                                                    </>
                                                ) : (
                                                    can_create_wo &&
                                                    !item.escalated_work_order &&
                                                    item.status !== 'excused' && (
                                                        <Button
                                                            type="button"
                                                            size="sm"
                                                            variant="outline"
                                                            onClick={() => setEscalatingItem(item)}
                                                            className="h-7 px-2 text-xs"
                                                        >
                                                            <ArrowUpRight
                                                                aria-hidden="true"
                                                                className="size-3"
                                                            />
                                                            WO
                                                        </Button>
                                                    )
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </>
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

            <DailyWorkDetailDialog
                item={detailItem}
                open={detailItem !== null}
                onOpenChange={(open) => {
                    if (!open) {
                        setDetailItem(null);
                    }
                }}
                onOpenLightbox={openLightbox}
                footer={
                    detailItem && (
                        <>
                            {can_create_wo &&
                                !detailItem.escalated_work_order &&
                                detailItem.status !== 'excused' && (
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        onClick={() => {
                                            const target = detailItem;
                                            setDetailItem(null);
                                            setEscalatingItem(target);
                                        }}
                                    >
                                        <ArrowUpRight aria-hidden="true" className="size-3.5" />
                                        Eskalasi ke WO
                                    </Button>
                                )}
                            {canActOnItem(detailItem) &&
                                detailItem.status !== 'in_progress' &&
                                detailItem.status !== 'submitted' && (
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        disabled={busyId === detailItem.id}
                                        onClick={() => {
                                            const target = detailItem;
                                            setDetailItem(null);
                                            patchStatus(target, 'in_progress');
                                        }}
                                    >
                                        <Play aria-hidden="true" className="size-3.5" />
                                        Mulai
                                    </Button>
                                )}
                            {canActOnItem(detailItem) && (
                                <Button
                                    type="button"
                                    size="sm"
                                    onClick={() => {
                                        const target = detailItem;
                                        setDetailItem(null);
                                        setSubmittingItem(target);
                                    }}
                                >
                                    <Send aria-hidden="true" className="size-3.5" />
                                    {detailItem.status === 'submitted'
                                        ? 'Perbarui Bukti'
                                        : detailItem.status === 'rejected'
                                          ? 'Serahkan Ulang'
                                          : 'Serahkan Hasil'}
                                </Button>
                            )}
                        </>
                    )
                }
            />

            <ImageLightbox
                images={lightbox?.images ?? []}
                index={lightbox?.index ?? null}
                onIndexChange={(next) => {
                    if (next === null) {
                        setLightbox(null);
                    } else {
                        setLightbox((prev) => (prev ? { ...prev, index: next } : null));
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
