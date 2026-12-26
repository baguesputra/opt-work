import { Head, Link, useForm } from '@inertiajs/react';
import {
    AlertCircle,
    ArrowLeft,
    ArrowRight,
    CheckCircle2,
    ChevronRight,
    Circle,
    ClipboardPaste,
    GitPullRequestArrow,
    ImagePlus,
    Trash2,
    UploadCloud,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import WorkOrderController from '@/actions/App/Http/Controllers/WorkOrderController';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { WorkOrderCategoryChoice } from '@/components/work-order-category-choice';
import { IncidentClassificationField } from '@/components/work-orders/incident-classification-field';
import { LocationPicker } from '@/components/work-orders/location-picker';
import type { IncidentType } from '@/components/incident-type-badge';
import {
    PersonnelRequirementField,
    WorkOrderTargetPicker,
    WorkTypeSelector,
    type TargetBranchOption,
    type WorkTypeOption,
} from '@/components/work-orders/work-order-target-fields';
import { useRequiredTenant } from '@/lib/tenant';
import { cn } from '@/lib/utils';
import { index as workOrdersIndex } from '@/routes/work-orders';

const MAX_FILES = 3;
const MAX_FILE_SIZE_BYTES = 2 * 1024 * 1024;
const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

type CategoryOption = {
    value: string;
    label: string;
};

type RequesterDepartment = {
    id: string;
    nama_department: string;
} | null;

type PageProps = {
    targetBranches: TargetBranchOption[];
    workTypes: WorkTypeOption[];
    defaultTargetTenantId?: string | null;
    willNeedOriginApproval?: boolean;
    categories: CategoryOption[];
    requesterDepartment?: RequesterDepartment;
};

type FilePreview = {
    id: string;
    file: File;
    url: string;
};

function formatFileSize(bytes: number): string {
    if (bytes >= 1024 * 1024) {
        return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    }
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export default function CreateWorkOrder({
    targetBranches = [],
    workTypes = [],
    defaultTargetTenantId = null,
    willNeedOriginApproval = false,
    categories,
}: PageProps) {
    const tenant = useRequiredTenant('work-orders.create');
    const formRef = useRef<HTMLFormElement>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);

    const initialBranchId =
        defaultTargetTenantId ?? targetBranches[0]?.id ?? '';

    const form = useForm<{
        title: string;
        category: string;
        incident_type: IncidentType;
        loss_impact_type: string;
        estimated_loss_amount: string;
        loss_impact_notes: string;
        target_tenant_id: string;
        target_department_id: string;
        target_division_id: string;
        work_type_id: string;
        damage_type: string;
        description: string;
        location: string;
        location_id: string;
        location_detail: string;
        personnel_count: number | null;
        attachments: File[];
    }>({
        title: '',
        category: categories[0]?.value ?? 'normal',
        incident_type: 'operational',
        loss_impact_type: '',
        estimated_loss_amount: '',
        loss_impact_notes: '',
        target_tenant_id: initialBranchId,
        target_department_id: '',
        target_division_id: '',
        work_type_id: '',
        damage_type: '',
        description: '',
        location: '',
        location_id: '',
        location_detail: '',
        personnel_count: null,
        attachments: [],
    });

    const [specifyPersonnel, setSpecifyPersonnel] = useState(false);
    const [personnelDraft, setPersonnelDraft] = useState(1);
    const [previews, setPreviews] = useState<FilePreview[]>([]);
    const previewsRef = useRef<FilePreview[]>([]);
    const [isDragging, setIsDragging] = useState(false);
    const [fileError, setFileError] = useState<string | null>(null);
    const [pasteFeedback, setPasteFeedback] = useState(false);

    useEffect(() => {
        previewsRef.current = previews;
    }, [previews]);

    useEffect(() => {
        return () => {
            previewsRef.current.forEach((item) => URL.revokeObjectURL(item.url));
        };
    }, []);

    const isUrgentCategory = form.data.category !== 'normal';
    const slaDaysLabel = isUrgentCategory ? '3 Hari Kerja' : '6 Hari Kerja';

    const selectedBranch = useMemo(
        () =>
            targetBranches.find((b) => b.id === form.data.target_tenant_id) ??
            null,
        [targetBranches, form.data.target_tenant_id],
    );

    const selectedDepartment = useMemo(
        () =>
            selectedBranch?.departments.find(
                (d) => d.id === form.data.target_department_id,
            ) ?? null,
        [selectedBranch, form.data.target_department_id],
    );

    const selectedStandaloneDivision = useMemo(
        () =>
            !selectedDepartment && form.data.target_division_id
                ? (selectedBranch?.standalone_divisions.find(
                      (d) => d.id === form.data.target_division_id,
                  ) ?? null)
                : null,
        [selectedBranch, selectedDepartment, form.data.target_division_id],
    );

    const targetUnitLabel = selectedDepartment
        ? selectedDepartment.nama_department
        : selectedStandaloneDivision
          ? `${selectedStandaloneDivision.nama_division} (Divisi)`
          : '';

    const isCrossBranch =
        Boolean(defaultTargetTenantId) &&
        Boolean(selectedBranch) &&
        selectedBranch?.id !== defaultTargetTenantId;

    const addFiles = (incomingFiles: File[], fromPaste = false): void => {
        if (incomingFiles.length === 0) return;

        setFileError(null);
        const currentPreviews = previewsRef.current;
        const remainingSlots = MAX_FILES - currentPreviews.length;
        if (remainingSlots <= 0) {
            setFileError(
                'Maksimal 3 gambar. Hapus lampiran lama untuk mengganti.',
            );
            return;
        }

        const rejectedReasons: string[] = [];
        const validFiles: File[] = [];

        for (const file of incomingFiles) {
            if (!ALLOWED_MIME_TYPES.includes(file.type)) {
                rejectedReasons.push(
                    `${file.name} (format harus JPG, PNG, atau WEBP)`,
                );
                continue;
            }
            if (file.size > MAX_FILE_SIZE_BYTES) {
                rejectedReasons.push(`${file.name} (melebihi batas 2 MB)`);
                continue;
            }
            validFiles.push(file);
        }

        const accepted = validFiles.slice(0, remainingSlots);
        if (validFiles.length > remainingSlots) {
            rejectedReasons.push(
                `hanya ${MAX_FILES} file pertama yang disimpan`,
            );
        }

        if (rejectedReasons.length > 0) {
            setFileError(
                `Sebagian file dilewati: ${rejectedReasons.join('; ')}.`,
            );
        }

        if (accepted.length > 0) {
            const addedPreviews: FilePreview[] = accepted.map((file, idx) => ({
                id: `${file.name}-${file.size}-${Date.now()}-${idx}`,
                file,
                url: URL.createObjectURL(file),
            }));
            const nextPreviews = [...currentPreviews, ...addedPreviews];
            setPreviews(nextPreviews);
            form.setData(
                'attachments',
                nextPreviews.map((item) => item.file),
            );
            if (fromPaste) {
                setPasteFeedback(true);
            }
        }
    };

    const addFilesRef = useRef(addFiles);
    addFilesRef.current = addFiles;

    useEffect(() => {
        if (!pasteFeedback) return;
        const timer = window.setTimeout(() => setPasteFeedback(false), 2500);
        return () => window.clearTimeout(timer);
    }, [pasteFeedback]);

    useEffect(() => {
        const handleWindowPaste = (event: ClipboardEvent) => {
            const items = Array.from(event.clipboardData?.items ?? []);
            const pastedImages = items
                .filter(
                    (item) =>
                        item.kind === 'file' &&
                        item.type.startsWith('image/'),
                )
                .map((item) => item.getAsFile())
                .filter((file): file is File => file !== null);

            if (pastedImages.length === 0) {
                return;
            }

            event.preventDefault();
            addFilesRef.current(pastedImages, true);
        };

        window.addEventListener('paste', handleWindowPaste);
        return () => window.removeEventListener('paste', handleWindowPaste);
    }, []);

    const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        const files = Array.from(event.target.files ?? []);
        addFiles(files);
        if (fileInputRef.current) {
            fileInputRef.current.value = '';
        }
    };

    const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
        event.preventDefault();
        event.stopPropagation();
        setIsDragging(false);
        addFiles(Array.from(event.dataTransfer.files ?? []));
    };

    const removeFile = (id: string) => {
        const target = previews.find((item) => item.id === id);
        if (target) {
            URL.revokeObjectURL(target.url);
        }
        const nextPreviews = previews.filter((item) => item.id !== id);
        setPreviews(nextPreviews);
        form.setData(
            'attachments',
            nextPreviews.map((item) => item.file),
        );
        setFileError(null);
        if (fileInputRef.current) {
            fileInputRef.current.value = '';
        }
    };

    const attachmentServerError = useMemo(() => {
        const entries = Object.entries(form.errors).filter(
            ([key]) => key === 'attachments' || key.startsWith('attachments.'),
        );
        return entries[0]?.[1] ?? null;
    }, [form.errors]);

    const errorEntries = useMemo(
        () => Object.entries(form.errors),
        [form.errors],
    );

    const hasTitle = form.data.title.trim().length > 0;
    const hasTargetUnit = Boolean(
        form.data.target_department_id || form.data.target_division_id,
    );
    const hasDescription = form.data.description.trim().length > 0;
    const originBranch = useMemo(
        () =>
            targetBranches.find((b) => b.id === defaultTargetTenantId) ?? null,
        [targetBranches, defaultTargetTenantId],
    );
    const requiresMasterLocation =
        (selectedBranch?.locations?.length ?? 0) > 0;
    const hasLocation = !requiresMasterLocation || Boolean(form.data.location_id);

    const targetDisplay = hasTargetUnit
        ? `${selectedBranch?.code ? `${selectedBranch.code.toUpperCase()} · ` : ''}${targetUnitLabel}`
        : 'Pilih unit tujuan';

    return (
        <>
            <Head title="Buat Work Order" />

            <div className="mx-auto w-full max-w-[1360px] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                        <h1 className="text-lg leading-tight font-bold tracking-[-0.015em] text-ink">
                            Buat Work Order
                        </h1>
                        <p className="mt-0.5 text-xs text-ink-muted">
                            Laporkan pekerjaan atau temuan di kiri, lalu tentukan unit tujuan dan prioritas di kanan
                        </p>
                    </div>
                    <Button
                        asChild
                        variant="outline"
                        size="sm"
                        className="h-8 text-xs"
                    >
                        <Link href={workOrdersIndex({ tenant })}>
                            <ArrowLeft
                                className="size-3.5"
                                aria-hidden="true"
                            />
                            Daftar Work Order
                        </Link>
                    </Button>
                </div>

                {errorEntries.length > 0 && (
                    <div
                        role="alert"
                        className="flex flex-wrap items-start gap-2.5 rounded-lg border border-danger/30 bg-danger-subtle px-3.5 py-2.5 text-xs text-danger"
                    >
                        <AlertCircle
                            className="mt-0.5 size-4 shrink-0"
                            aria-hidden="true"
                        />
                        <div className="min-w-0 flex-1">
                            <p className="font-semibold">
                                Terdapat {errorEntries.length} kolom yang perlu
                                diperbaiki:
                            </p>
                            <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
                                {errorEntries.map(([field, message]) => (
                                    <li key={field}>
                                        <a
                                            href={`#${field.split('.')[0]}`}
                                            className="underline decoration-danger/50 underline-offset-2 hover:decoration-danger"
                                        >
                                            {message}
                                        </a>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    </div>
                )}

                <form
                    ref={formRef}
                    action={WorkOrderController.store({ tenant }).url}
                    method="post"
                    onKeyDown={(event) => {
                        if (
                            (event.ctrlKey || event.metaKey) &&
                            event.key === 'Enter'
                        ) {
                            event.preventDefault();
                            formRef.current?.requestSubmit();
                        }
                    }}
                    onSubmit={(event) => {
                        event.preventDefault();
                        form.post(WorkOrderController.store({ tenant }).url);
                    }}
                    className="overflow-hidden rounded-xl border border-border bg-card shadow-card"
                >
                    <div className="grid grid-cols-1 lg:grid-cols-12 lg:divide-x lg:divide-border">
                        {/* ── ZONA KIRI: Tujuan & Detail Pekerjaan (7/12) ── */}
                        <div className="space-y-4 p-4 sm:p-5 lg:col-span-7">
                            <div className="flex items-center justify-between border-b border-border/70 pb-2">
                                <span className="text-[11px] font-semibold tracking-wider text-ink-subtle uppercase">
                                    1. Tujuan &amp; Detail Pekerjaan
                                </span>
                                <span className="text-[11px] text-ink-subtle">
                                    Kolom <span className="text-danger">*</span>{' '}
                                    wajib diisi
                                </span>
                            </div>

                            {/* Target Unit Bisnis -> Departemen -> Divisi (2 kolom horizontal lega) */}
                            <div
                                id="target_department_id"
                                className="border-b border-border/60 pb-3.5"
                            >
                                <WorkOrderTargetPicker
                                    compact
                                    branches={targetBranches}
                                    activeTenantId={defaultTargetTenantId}
                                    targetTenantId={form.data.target_tenant_id}
                                    targetDepartmentId={
                                        form.data.target_department_id
                                    }
                                    targetDivisionId={
                                        form.data.target_division_id
                                    }
                                    onChange={(next) =>
                                        form.setData((prev) => ({
                                            ...prev,
                                            ...next,
                                            ...(next.target_tenant_id !== prev.target_tenant_id &&
                                            prev.location_id &&
                                            !(
                                                originBranch?.locations?.some(
                                                    (l) => l.id === prev.location_id,
                                                ) ?? false
                                            )
                                                ? { location_id: '', location_detail: '', location: '' }
                                                : {}),
                                        }))
                                    }
                                    errors={{
                                        target_tenant_id:
                                            form.errors.target_tenant_id,
                                        target_department_id:
                                            form.errors.target_department_id,
                                        target_division_id:
                                            form.errors.target_division_id,
                                    }}
                                />
                            </div>

                            {/* Judul Work Order */}
                            <div className="space-y-1.5">
                                <div className="flex items-center justify-between gap-2">
                                    <Label
                                        htmlFor="title"
                                        className="text-xs font-medium text-ink"
                                    >
                                        Judul Work Order{' '}
                                        <span className="text-danger">*</span>
                                    </Label>
                                    {form.data.title.length >= 180 && (
                                        <span className="font-mono text-[11px] text-ink-subtle">
                                            {form.data.title.length}/255
                                        </span>
                                    )}
                                </div>
                                <Input
                                    id="title"
                                    required
                                    autoFocus
                                    maxLength={255}
                                    placeholder="mis. Perbaikan AC bocor di Ruang Rapat Lt. 2"
                                    autoComplete="off"
                                    value={form.data.title}
                                    onChange={(e) =>
                                        form.setData('title', e.target.value)
                                    }
                                    className="h-10 font-medium"
                                    aria-invalid={Boolean(form.errors.title)}
                                />
                                {form.errors.title && (
                                    <p className="text-xs text-danger">
                                        {form.errors.title}
                                    </p>
                                )}
                            </div>

                            {/* Lokasi (Searchable Combobox + Cross-Branch Switcher) */}
                            <LocationPicker
                                originBranch={originBranch}
                                targetBranch={selectedBranch}
                                branchName={selectedBranch?.code?.toUpperCase()}
                                locationId={form.data.location_id}
                                locationDetail={form.data.location_detail}
                                locationText={form.data.location}
                                onChange={(next) =>
                                    form.setData((prev) => ({
                                        ...prev,
                                        ...next,
                                    }))
                                }
                                errors={{
                                    location_id: form.errors.location_id,
                                    location_detail: form.errors.location_detail,
                                    location: form.errors.location,
                                }}
                            />

                            {/* Keterangan */}
                            <div className="space-y-1.5">
                                <Label
                                    htmlFor="description"
                                    className="text-xs font-medium text-ink"
                                >
                                    Keterangan Pekerjaan{' '}
                                    <span className="text-danger">*</span>
                                </Label>
                                <Textarea
                                    id="description"
                                    required
                                    rows={5}
                                    placeholder="Jelaskan kondisi di lapangan, aset terdampak, waktu kejadian, atau kebutuhan khusus agar penerima WO dapat menyiapkan teknisi & material dengan tepat..."
                                    value={form.data.description}
                                    onChange={(e) =>
                                        form.setData(
                                            'description',
                                            e.target.value,
                                        )
                                    }
                                    className="min-h-[132px] resize-y leading-relaxed"
                                    aria-invalid={Boolean(
                                        form.errors.description,
                                    )}
                                />
                                {form.errors.description && (
                                    <p className="text-xs text-danger">
                                        {form.errors.description}
                                    </p>
                                )}
                            </div>

                            {/* Lampiran Foto + Ctrl+V Clipboard Paste */}
                            <div className="space-y-1.5" id="attachments">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <Label
                                        htmlFor="attachments-input"
                                        className="text-xs font-medium text-ink"
                                    >
                                        Foto Bukti{' '}
                                        <span className="font-normal text-ink-subtle">
                                            (opsional · maks. {MAX_FILES}{' '}
                                            gambar)
                                        </span>
                                    </Label>
                                    <div className="flex items-center gap-2">
                                        {pasteFeedback && (
                                            <span className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-success-subtle px-2 py-0.5 text-[10px] font-semibold text-success">
                                                <ClipboardPaste
                                                    className="size-3"
                                                    aria-hidden="true"
                                                />
                                                Foto ditempel dari clipboard
                                            </span>
                                        )}
                                        {previews.length > 0 && (
                                            <span className="font-mono text-[11px] font-medium text-ink-muted tabular-nums">
                                                {previews.length}/{MAX_FILES}{' '}
                                                terlampir
                                            </span>
                                        )}
                                    </div>
                                </div>

                                <input
                                    ref={fileInputRef}
                                    id="attachments-input"
                                    type="file"
                                    accept="image/jpeg,image/png,image/webp"
                                    multiple
                                    onChange={handleFileChange}
                                    className="sr-only"
                                    aria-invalid={Boolean(
                                        attachmentServerError || fileError,
                                    )}
                                />

                                <div
                                    onDragOver={(e) => {
                                        e.preventDefault();
                                        setIsDragging(true);
                                    }}
                                    onDragLeave={(e) => {
                                        e.preventDefault();
                                        setIsDragging(false);
                                    }}
                                    onDrop={handleDrop}
                                    className={cn(
                                        'rounded-lg border border-dashed transition-colors duration-150',
                                        isDragging
                                            ? 'border-brand bg-brand-soft/60'
                                            : 'border-border-strong/75 bg-surface-raised/60',
                                    )}
                                >
                                    {previews.length === 0 ? (
                                        <label
                                            htmlFor="attachments-input"
                                            className="flex cursor-pointer items-center justify-between gap-3 px-3.5 py-3 text-xs"
                                        >
                                            <div className="flex min-w-0 items-center gap-2.5">
                                                <div className="flex size-8 shrink-0 items-center justify-center rounded-md border border-border bg-card text-ink-muted">
                                                    <UploadCloud
                                                        className="size-4"
                                                        aria-hidden="true"
                                                    />
                                                </div>
                                                <div className="min-w-0">
                                                    <p className="font-medium text-ink">
                                                        Klik, tarik foto, atau
                                                        tekan{' '}
                                                        <kbd className="rounded border border-border bg-card px-1 py-0.5 font-mono text-[10px] text-ink-muted">
                                                            Ctrl+V
                                                        </kbd>
                                                    </p>
                                                    <p className="text-[11px] text-ink-subtle">
                                                        JPG, PNG, WEBP · maks. 2
                                                        MB per foto
                                                    </p>
                                                </div>
                                            </div>
                                            <span className="hidden shrink-0 rounded-md border border-border bg-card px-2.5 py-1 text-[11px] font-medium text-ink-muted sm:inline-flex">
                                                Pilih File
                                            </span>
                                        </label>
                                    ) : (
                                        <div className="grid grid-cols-2 gap-2.5 p-2.5 sm:grid-cols-3">
                                            {previews.map((item) => (
                                                <div
                                                    key={item.id}
                                                    className="group relative h-22 overflow-hidden rounded-md border border-border bg-card"
                                                >
                                                    <img
                                                        src={item.url}
                                                        alt={item.file.name}
                                                        className="size-full object-cover"
                                                    />
                                                    <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/85 via-slate-950/45 to-transparent px-2 py-1.5 text-white">
                                                        <p className="truncate text-[10px] leading-tight font-medium">
                                                            {item.file.name}
                                                        </p>
                                                        <p className="font-mono text-[9px] text-slate-300">
                                                            {formatFileSize(
                                                                item.file.size,
                                                            )}
                                                        </p>
                                                    </div>
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            removeFile(item.id)
                                                        }
                                                        aria-label={`Hapus ${item.file.name}`}
                                                        className="absolute top-1.5 right-1.5 inline-flex size-6 cursor-pointer items-center justify-center rounded-md bg-slate-950/70 text-white transition-colors hover:bg-danger"
                                                    >
                                                        <Trash2
                                                            className="size-3.5"
                                                            aria-hidden="true"
                                                        />
                                                    </button>
                                                </div>
                                            ))}

                                            {previews.length < MAX_FILES && (
                                                <label
                                                    htmlFor="attachments-input"
                                                    className="flex h-22 cursor-pointer flex-col items-center justify-center gap-1 rounded-md border border-dashed border-border-strong bg-card/80 px-2 text-center text-[11px] font-medium text-ink-muted transition-colors hover:border-brand hover:bg-brand-soft/40 hover:text-brand"
                                                >
                                                    <ImagePlus
                                                        className="size-4"
                                                        aria-hidden="true"
                                                    />
                                                    <span>
                                                        Tambah ({previews.length}
                                                        /{MAX_FILES})
                                                    </span>
                                                </label>
                                            )}
                                        </div>
                                    )}
                                </div>

                                {(fileError || attachmentServerError) && (
                                    <p className="text-xs text-danger">
                                        {fileError || attachmentServerError}
                                    </p>
                                )}
                            </div>
                        </div>

                        {/* ── ZONA KANAN: Klasifikasi, Prioritas & SLA (5/12) ── */}
                        <div className="space-y-3.5 bg-surface-raised/45 p-4 sm:p-5 lg:col-span-5">
                            <div className="flex items-center justify-between border-b border-border/70 pb-2">
                                <span className="text-[11px] font-semibold tracking-wider text-ink-subtle uppercase">
                                    2. Klasifikasi, Prioritas &amp; SLA
                                </span>
                                <span className="rounded border border-border bg-card px-2 py-0.5 font-mono text-[11px] font-semibold text-ink tabular-nums">
                                    SLA {slaDaysLabel}
                                </span>
                            </div>

                            {/* Jenis Pekerjaan */}
                            <div id="work_type_id">
                                <WorkTypeSelector
                                    compact
                                    workTypes={workTypes}
                                    workTypeId={form.data.work_type_id}
                                    customText={form.data.damage_type}
                                    onChange={(next) =>
                                        form.setData((prev) => ({
                                            ...prev,
                                            work_type_id: next.work_type_id,
                                            damage_type: next.damage_type,
                                        }))
                                    }
                                    errorWorkTypeId={form.errors.work_type_id}
                                    errorCustomText={form.errors.damage_type}
                                />
                            </div>

                            {/* Tipe Prioritas */}
                            <WorkOrderCategoryChoice
                                value={form.data.category}
                                onChange={(val) =>
                                    form.setData('category', val)
                                }
                                categories={categories}
                                error={form.errors.category}
                            />

                            {/* Klasifikasi Kejadian (Operasional / Insiden / Accident) */}
                            <IncidentClassificationField
                                compact
                                value={{
                                    incident_type: form.data.incident_type,
                                    loss_impact_type: form.data.loss_impact_type,
                                    estimated_loss_amount:
                                        form.data.estimated_loss_amount,
                                    loss_impact_notes:
                                        form.data.loss_impact_notes,
                                }}
                                onChange={(next) =>
                                    form.setData((prev) => ({
                                        ...prev,
                                        ...next,
                                    }))
                                }
                                errors={{
                                    incident_type: form.errors.incident_type,
                                    loss_impact_type:
                                        form.errors.loss_impact_type,
                                    estimated_loss_amount:
                                        form.errors.estimated_loss_amount,
                                    loss_impact_notes:
                                        form.errors.loss_impact_notes,
                                }}
                            />

                            {/* Personel (Checkbox Opsional) */}
                            <div id="personnel_count">
                                <PersonnelRequirementField
                                    enabled={specifyPersonnel}
                                    count={personnelDraft}
                                    onToggle={(checked) => {
                                        setSpecifyPersonnel(checked);
                                        form.setData(
                                            'personnel_count',
                                            checked ? personnelDraft : null,
                                        );
                                    }}
                                    onChangeCount={(nextCount) => {
                                        setPersonnelDraft(nextCount);
                                        form.setData(
                                            'personnel_count',
                                            nextCount,
                                        );
                                    }}
                                    error={form.errors.personnel_count}
                                />
                            </div>

                            {/* Live Mini Routing Stepper */}
                            <div className="space-y-2 rounded-lg border border-border/80 bg-card px-3 py-2.5">
                                <div className="flex items-center justify-between gap-2">
                                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-ink-muted">
                                        {willNeedOriginApproval ? (
                                            <GitPullRequestArrow
                                                className="size-3.5 text-warning"
                                                aria-hidden="true"
                                            />
                                        ) : (
                                            <ArrowRight
                                                className="size-3.5 text-success"
                                                aria-hidden="true"
                                            />
                                        )}
                                        Alur Tiket Otomatis
                                    </span>
                                    {isCrossBranch && (
                                        <span className="rounded border border-brand/25 bg-brand-soft px-1.5 py-0.5 font-mono text-[10px] font-semibold text-brand-deep dark:text-brand-strong">
                                            Lintas Cabang
                                        </span>
                                    )}
                                </div>

                                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                                    <span className="inline-flex items-center rounded border border-border bg-surface-raised px-2 py-0.5 font-medium text-ink">
                                        1. Anda
                                    </span>
                                    <ChevronRight
                                        className="size-3 text-ink-subtle"
                                        aria-hidden="true"
                                    />
                                    {willNeedOriginApproval ? (
                                        <>
                                            <span className="inline-flex items-center rounded border border-amber-200 bg-warning-subtle/75 px-2 py-0.5 font-medium text-warning-ink dark:border-amber-500/30">
                                                2. Review Atasan / HOD
                                            </span>
                                            <ChevronRight
                                                className="size-3 text-ink-subtle"
                                                aria-hidden="true"
                                            />
                                            <span
                                                className={cn(
                                                    'inline-flex max-w-[190px] items-center truncate rounded border px-2 py-0.5 font-medium',
                                                    hasTargetUnit
                                                        ? 'border-brand/25 bg-brand-soft text-brand-deep dark:text-brand-strong'
                                                        : 'border-dashed border-border text-ink-subtle',
                                                )}
                                                title={targetDisplay}
                                            >
                                                3. {targetDisplay}
                                            </span>
                                        </>
                                    ) : (
                                        <span
                                            className={cn(
                                                'inline-flex max-w-[230px] items-center truncate rounded border px-2 py-0.5 font-medium',
                                                hasTargetUnit
                                                    ? 'border-emerald-200 bg-success-subtle text-success dark:border-emerald-500/30'
                                                    : 'border-dashed border-border text-ink-subtle',
                                            )}
                                            title={targetDisplay}
                                        >
                                            2. {targetDisplay}
                                        </span>
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* ── UNIFIED ACTION FOOTER BAR ── */}
                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-surface-raised/80 px-4 py-2.5 sm:px-5">
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
                            <span className="text-[11px] font-medium text-ink-subtle">
                                Kelengkapan:
                            </span>
                            {[
                                { label: 'Judul', done: hasTitle },
                                {
                                    label: 'Unit Tujuan',
                                    done: hasTargetUnit,
                                },
                                ...(requiresMasterLocation
                                    ? [{ label: 'Lokasi', done: hasLocation }]
                                    : []),
                                { label: 'Keterangan', done: hasDescription },
                            ].map((item) => (
                                <span
                                    key={item.label}
                                    className={cn(
                                        'inline-flex items-center gap-1 text-xs transition-colors',
                                        item.done
                                            ? 'font-medium text-success'
                                            : 'text-ink-subtle',
                                    )}
                                >
                                    {item.done ? (
                                        <CheckCircle2
                                            className="size-3.5"
                                            aria-hidden="true"
                                        />
                                    ) : (
                                        <Circle
                                            className="size-3.5"
                                            aria-hidden="true"
                                        />
                                    )}
                                    {item.label}
                                </span>
                            ))}
                        </div>

                        <div className="flex items-center gap-3">
                            <span className="hidden text-[11px] text-ink-subtle xl:inline">
                                <kbd className="rounded border border-border bg-card px-1 py-0.5 font-mono text-[10px]">
                                    Ctrl+Enter
                                </kbd>{' '}
                                kirim
                            </span>
                            <div className="flex items-center gap-2">
                                <Button asChild variant="outline" size="sm">
                                    <Link href={workOrdersIndex({ tenant })}>
                                        Batal
                                    </Link>
                                </Button>
                                <Button
                                    type="submit"
                                    size="sm"
                                    disabled={form.processing}
                                    data-test="create-work-order-button"
                                    title="Shortcut: Ctrl + Enter"
                                >
                                    {form.processing
                                        ? 'Menyimpan…'
                                        : 'Buat Work Order'}
                                </Button>
                            </div>
                        </div>
                    </div>
                </form>
            </div>
        </>
    );
}
