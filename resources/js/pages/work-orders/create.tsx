import { Head, Link, useForm } from '@inertiajs/react';
import {
    AlertCircle,
    AlertTriangle,
    ArrowLeft,
    ArrowRight,
    Ban,
    Building2,
    Calendar,
    Check,
    CheckCircle2,
    ChevronDown,
    Circle,
    CircleAlert,
    GitPullRequestArrow,
    ImagePlus,
    MapPin,
    Minus,
    Plus,
    Search,
    Trash2,
    UploadCloud,
    UserRoundCheck,
    X,
    Zap,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import WorkOrderController from '@/actions/App/Http/Controllers/WorkOrderController';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { WorkOrderCategoryChoice } from '@/components/work-order-category-choice';
import { useRequiredTenant } from '@/lib/tenant';
import { cn } from '@/lib/utils';
import { index as workOrdersIndex } from '@/routes/work-orders';

/** Kategori tanpa opsi jadwal (PRD FR-1.2): Urgent by Accident. */
const NO_SCHEDULE_CATEGORIES = ['accident'];
const MAX_FILES = 3;
const MAX_FILE_SIZE_BYTES = 2 * 1024 * 1024;
const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

type DepartmentOption = {
    id: string;
    kode_department?: string | null;
    nama_department: string;
};

type CategoryOption = {
    value: string;
    label: string;
};

type RequesterDepartment = {
    id: string;
    nama_department: string;
} | null;

type PageProps = {
    departments: DepartmentOption[];
    categories: CategoryOption[];
    requesterDepartment?: RequesterDepartment;
};

type PriorityType = 'normal' | 'urgent';
type UrgentSubType = 'by_accident' | 'by_owner';
type PriorityLevel = 'low' | 'medium' | 'high';

const PRIORITY_TYPES: {
    value: PriorityType;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
}[] = [
    { value: 'normal', label: 'Normal', icon: Zap },
    { value: 'urgent', label: 'Urgent', icon: CircleAlert },
];

const URGENT_SUB_TYPES: {
    value: UrgentSubType;
    label: string;
    hint: string;
    icon: React.ComponentType<{ className?: string }>;
}[] = [
    {
        value: 'by_accident',
        label: 'Urgent by Accident',
        hint: 'HOD wajib eksekusi langsung — tanpa jadwal.',
        icon: CircleAlert,
    },
    {
        value: 'by_owner',
        label: 'Urgent Request by Owner',
        hint: 'Permintaan urgent atas nama owner.',
        icon: UserRoundCheck,
    },
];

const PRIORITY_LEVELS: {
    value: PriorityLevel;
    label: string;
    estimate: string;
    dotClass: string;
}[] = [
    {
        value: 'low',
        label: 'Low',
        estimate: '7–14 hari kerja',
        dotClass: 'bg-slate-400',
    },
    {
        value: 'medium',
        label: 'Medium',
        estimate: '3–7 hari kerja',
        dotClass: 'bg-amber-500',
    },
    {
        value: 'high',
        label: 'High',
        estimate: '1–3 hari kerja',
        dotClass: 'bg-red-500',
    },
];

const DAMAGE_TYPES = [
    { value: 'perabotan', label: 'Perabotan' },
    { value: 'elektris', label: 'Elektris' },
    { value: 'bangunan', label: 'Bangunan' },
    { value: 'transportasi', label: 'Transportasi' },
    { value: 'it_jaringan', label: 'IT / Jaringan' },
] as const;

type FilePreview = {
    id: string;
    file: File;
    url: string;
};

function formatDateLocal(offsetDays = 0): string {
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}

function formatFileSize(bytes: number): string {
    if (bytes >= 1024 * 1024) {
        return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    }
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export default function CreateWorkOrder({
    departments,
    categories,
    requesterDepartment = null,
}: PageProps) {
    const tenant = useRequiredTenant('work-orders.create');
    const formRef = useRef<HTMLFormElement>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const deptContainerRef = useRef<HTMLDivElement>(null);
    const deptSearchInputRef = useRef<HTMLInputElement>(null);

    const form = useForm<{
        title: string;
        category: string;
        target_department_id: string;
        description: string;
        location: string;
        requested_schedule_date: string;
        attachments: File[];
        priority: string;
        priority_type: PriorityType;
        urgent_sub_type: UrgentSubType | '';
        personnel_count: number;
        damage_type: string;
    }>({
        title: '',
        category: categories[0]?.value ?? 'normal',
        target_department_id: '',
        description: '',
        location: '',
        requested_schedule_date: '',
        attachments: [],
        priority: '',
        priority_type: 'normal',
        urgent_sub_type: '',
        personnel_count: 1,
        damage_type: '',
    });

    const [previews, setPreviews] = useState<FilePreview[]>([]);
    const previewsRef = useRef<FilePreview[]>([]);
    const [isDragging, setIsDragging] = useState(false);
    const [fileError, setFileError] = useState<string | null>(null);

    // Searchable non-modal Department Picker state (avoids Radix scroll-lock glitches)
    const [deptOpen, setDeptOpen] = useState(false);
    const [deptQuery, setDeptQuery] = useState('');
    const [deptActiveIndex, setDeptActiveIndex] = useState(0);

    // Damage type custom option support ('Lainnya...')
    const [isCustomDamage, setIsCustomDamage] = useState(false);

    const todayDate = useMemo(() => formatDateLocal(0), []);
    const tomorrowDate = useMemo(() => formatDateLocal(1), []);
    const plusThreeDate = useMemo(() => formatDateLocal(3), []);

    useEffect(() => {
        previewsRef.current = previews;
    }, [previews]);

    useEffect(() => {
        return () => {
            previewsRef.current.forEach((item) => URL.revokeObjectURL(item.url));
        };
    }, []);

    useEffect(() => {
        if (!deptOpen) return;

        const frame = requestAnimationFrame(() => {
            deptSearchInputRef.current?.focus();
        });

        const handleOutsideClick = (event: MouseEvent) => {
            if (
                deptContainerRef.current &&
                !deptContainerRef.current.contains(event.target as Node)
            ) {
                setDeptOpen(false);
            }
        };

        document.addEventListener('mousedown', handleOutsideClick);
        return () => {
            cancelAnimationFrame(frame);
            document.removeEventListener('mousedown', handleOutsideClick);
        };
    }, [deptOpen]);

    const filteredDepartments = useMemo(() => {
        const q = deptQuery.trim().toLowerCase();
        if (!q) return departments;
        return departments.filter(
            (dept) =>
                dept.nama_department.toLowerCase().includes(q) ||
                (dept.kode_department?.toLowerCase().includes(q) ?? false),
        );
    }, [departments, deptQuery]);

    useEffect(() => {
        setDeptActiveIndex(0);
    }, [deptQuery, deptOpen]);

    const selectedDepartment = useMemo(
        () =>
            departments.find(
                (dept) => dept.id === form.data.target_department_id,
            ) ?? null,
        [departments, form.data.target_department_id],
    );

    const allowsScheduling = !NO_SCHEDULE_CATEGORIES.includes(
        form.data.category,
    );
    const isUrgentCategory = form.data.category !== 'normal';
    const slaDaysLabel = isUrgentCategory ? '3 Hari Kerja' : '6 Hari Kerja';

    const selectedPriorityMeta = PRIORITY_LEVELS.find(
        (level) => level.value === form.data.priority,
    );

    const isCrossDepartment = Boolean(
        requesterDepartment &&
            selectedDepartment &&
            requesterDepartment.id !== selectedDepartment.id,
    );

    const handleCategoryChange = (value: string) => {
        form.setData((prev) => ({
            ...prev,
            category: value,
            requested_schedule_date: NO_SCHEDULE_CATEGORIES.includes(value)
                ? ''
                : prev.requested_schedule_date,
        }));
    };

    const addFiles = (incomingFiles: File[]) => {
        if (incomingFiles.length === 0) return;

        setFileError(null);
        const remainingSlots = MAX_FILES - previews.length;
        if (remainingSlots <= 0) {
            setFileError('Maksimal 3 gambar. Hapus lampiran lama untuk mengganti.');
            return;
        }

        const rejectedReasons: string[] = [];
        const validFiles: File[] = [];

        for (const file of incomingFiles) {
            if (!ALLOWED_MIME_TYPES.includes(file.type)) {
                rejectedReasons.push(`${file.name} (format harus JPG, PNG, atau WEBP)`);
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
            rejectedReasons.push(`hanya ${MAX_FILES} file pertama yang disimpan`);
        }

        if (rejectedReasons.length > 0) {
            setFileError(`Sebagian file dilewati: ${rejectedReasons.join('; ')}.`);
        }

        if (accepted.length > 0) {
            const addedPreviews: FilePreview[] = accepted.map((file, idx) => ({
                id: `${file.name}-${file.size}-${Date.now()}-${idx}`,
                file,
                url: URL.createObjectURL(file),
            }));
            const nextPreviews = [...previews, ...addedPreviews];
            setPreviews(nextPreviews);
            form.setData(
                'attachments',
                nextPreviews.map((item) => item.file),
            );
        }
    };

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

    const selectDepartment = (deptId: string) => {
        form.setData('target_department_id', deptId);
        setDeptOpen(false);
        setDeptQuery('');
    };

    const handleDeptKeyDown = (event: React.KeyboardEvent) => {
        if (!deptOpen) {
            if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                setDeptOpen(true);
            }
            return;
        }

        if (event.key === 'Escape') {
            event.preventDefault();
            setDeptOpen(false);
            return;
        }

        if (event.key === 'ArrowDown') {
            event.preventDefault();
            setDeptActiveIndex((prev) =>
                filteredDepartments.length === 0
                    ? 0
                    : (prev + 1) % filteredDepartments.length,
            );
            return;
        }

        if (event.key === 'ArrowUp') {
            event.preventDefault();
            setDeptActiveIndex((prev) =>
                filteredDepartments.length === 0
                    ? 0
                    : (prev - 1 + filteredDepartments.length) %
                      filteredDepartments.length,
            );
            return;
        }

        if (event.key === 'Enter' && filteredDepartments[deptActiveIndex]) {
            event.preventDefault();
            selectDepartment(filteredDepartments[deptActiveIndex].id);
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
    const hasDepartment = form.data.target_department_id.length > 0;
    const hasDescription = form.data.description.trim().length > 0;

    const damageSelectValue = isCustomDamage
        ? '__custom__'
        : DAMAGE_TYPES.some((item) => item.value === form.data.damage_type)
          ? form.data.damage_type
          : form.data.damage_type
            ? '__custom__'
            : '';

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
                            Lengkapi detail pekerjaan dan properti penugasan dalam satu lembar kerja
                        </p>
                    </div>
                    <Button asChild variant="outline" size="sm" className="h-8 text-xs">
                        <Link href={workOrdersIndex({ tenant })}>
                            <ArrowLeft className="size-3.5" aria-hidden="true" />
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
                        if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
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
                        {/* ── ZONA KIRI: Konten Pekerjaan & Tujuan (7/12) ── */}
                        <div className="space-y-3.5 p-4 sm:p-5 lg:col-span-7">
                            <div className="flex items-center justify-between border-b border-border/70 pb-2.5">
                                <span className="text-[11px] font-semibold tracking-wider text-ink-subtle uppercase">
                                    Detail Pekerjaan & Tujuan
                                </span>
                                <span className="text-[11px] text-ink-subtle">
                                    Kolom bertanda <span className="text-danger">*</span> wajib diisi
                                </span>
                            </div>

                            {/* Judul Work Order */}
                            <div className="space-y-1.5">
                                <div className="flex items-center justify-between gap-2">
                                    <Label htmlFor="title" className="text-xs font-medium text-ink">
                                        Judul Work Order <span className="text-danger">*</span>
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
                                    onChange={(e) => form.setData('title', e.target.value)}
                                    aria-invalid={Boolean(form.errors.title)}
                                />
                                {form.errors.title && (
                                    <p className="text-xs text-danger">{form.errors.title}</p>
                                )}
                            </div>

                            {/* Department Tujuan (Searchable Non-Modal Combobox) */}
                            <div className="space-y-1.5" ref={deptContainerRef}>
                                <Label
                                    htmlFor="target_department_id"
                                    className="text-xs font-medium text-ink"
                                >
                                    Department Tujuan <span className="text-danger">*</span>
                                </Label>

                                <div className="relative">
                                    <button
                                        id="target_department_id"
                                        type="button"
                                        role="combobox"
                                        aria-expanded={deptOpen}
                                        aria-controls="target-department-listbox"
                                        aria-invalid={Boolean(form.errors.target_department_id)}
                                        onClick={() => setDeptOpen((prev) => !prev)}
                                        onKeyDown={handleDeptKeyDown}
                                        className={cn(
                                            'flex h-9 w-full cursor-pointer items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 text-left text-sm shadow-2xs transition-[border-color,box-shadow] duration-150 outline-none hover:border-border-strong focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-brand/15',
                                            form.errors.target_department_id &&
                                                'border-destructive ring-destructive/20',
                                        )}
                                    >
                                        <span className="flex min-w-0 items-center gap-2">
                                            <Building2
                                                className="size-3.5 shrink-0 text-ink-subtle"
                                                aria-hidden="true"
                                            />
                                            {selectedDepartment ? (
                                                <span className="flex min-w-0 items-center gap-2">
                                                    {selectedDepartment.kode_department && (
                                                        <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-ink-muted dark:bg-slate-800">
                                                            {selectedDepartment.kode_department}
                                                        </span>
                                                    )}
                                                    <span className="truncate font-medium text-ink">
                                                        {selectedDepartment.nama_department}
                                                    </span>
                                                </span>
                                            ) : (
                                                <span className="truncate text-muted-foreground">
                                                    Pilih department tujuan...
                                                </span>
                                            )}
                                        </span>
                                        <ChevronDown
                                            className={cn(
                                                'size-4 shrink-0 text-ink-subtle transition-transform duration-150',
                                                deptOpen && 'rotate-180',
                                            )}
                                            aria-hidden="true"
                                        />
                                    </button>

                                    {deptOpen && (
                                        <div
                                            id="target-department-listbox"
                                            role="listbox"
                                            className="absolute z-30 mt-1.5 w-full overflow-hidden rounded-lg border border-border bg-popover shadow-popover"
                                        >
                                            <div className="flex items-center gap-2 border-b border-border px-2.5 py-1.5">
                                                <Search
                                                    className="size-3.5 shrink-0 text-ink-subtle"
                                                    aria-hidden="true"
                                                />
                                                <input
                                                    ref={deptSearchInputRef}
                                                    type="text"
                                                    value={deptQuery}
                                                    onChange={(e) =>
                                                        setDeptQuery(e.target.value)
                                                    }
                                                    onKeyDown={handleDeptKeyDown}
                                                    placeholder="Cari nama atau kode department..."
                                                    className="w-full bg-transparent text-xs text-ink outline-none placeholder:text-ink-subtle"
                                                />
                                                {deptQuery && (
                                                    <button
                                                        type="button"
                                                        onClick={() => setDeptQuery('')}
                                                        className="rounded p-0.5 text-ink-subtle hover:text-ink"
                                                        aria-label="Bersihkan pencarian"
                                                    >
                                                        <X className="size-3" />
                                                    </button>
                                                )}
                                            </div>

                                            <div className="max-h-52 overflow-y-auto p-1">
                                                {filteredDepartments.length === 0 ? (
                                                    <p className="px-2.5 py-3 text-center text-xs text-ink-muted">
                                                        Department tidak ditemukan.
                                                    </p>
                                                ) : (
                                                    filteredDepartments.map((dept, index) => {
                                                        const isSelected =
                                                            dept.id ===
                                                            form.data.target_department_id;
                                                        const isHighlighted =
                                                            index === deptActiveIndex;
                                                        const isOwnDept =
                                                            requesterDepartment?.id === dept.id;

                                                        return (
                                                            <button
                                                                key={dept.id}
                                                                type="button"
                                                                role="option"
                                                                aria-selected={isSelected}
                                                                onMouseEnter={() =>
                                                                    setDeptActiveIndex(index)
                                                                }
                                                                onClick={() =>
                                                                    selectDepartment(dept.id)
                                                                }
                                                                className={cn(
                                                                    'flex w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-xs transition-colors',
                                                                    isHighlighted
                                                                        ? 'bg-accent text-ink'
                                                                        : 'text-ink hover:bg-accent/70',
                                                                    isSelected && 'font-semibold',
                                                                )}
                                                            >
                                                                <span className="flex min-w-0 items-center gap-2">
                                                                    {dept.kode_department && (
                                                                        <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-medium text-ink-muted dark:bg-slate-800">
                                                                            {dept.kode_department}
                                                                        </span>
                                                                    )}
                                                                    <span className="truncate">
                                                                        {dept.nama_department}
                                                                    </span>
                                                                    {isOwnDept && (
                                                                        <span className="shrink-0 rounded bg-brand-soft px-1.5 py-0.5 text-[10px] font-medium text-brand">
                                                                            Dept. Anda
                                                                        </span>
                                                                    )}
                                                                </span>
                                                                {isSelected && (
                                                                    <Check
                                                                        className="size-3.5 shrink-0 text-brand"
                                                                        aria-hidden="true"
                                                                    />
                                                                )}
                                                            </button>
                                                        );
                                                    })
                                                )}
                                            </div>
                                        </div>
                                    )}
                                </div>

                                {selectedDepartment && (
                                    <div
                                        className={cn(
                                            'flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] leading-snug',
                                            isCrossDepartment
                                                ? 'border-amber-200 bg-warning-subtle/70 text-warning dark:border-amber-500/30'
                                                : 'border-emerald-200 bg-success-subtle/70 text-success dark:border-emerald-500/30',
                                        )}
                                    >
                                        {isCrossDepartment ? (
                                            <>
                                                <GitPullRequestArrow
                                                    className="size-3.5 shrink-0"
                                                    aria-hidden="true"
                                                />
                                                <span className="truncate">
                                                    Lintas dept · Perlu persetujuan{' '}
                                                    <strong>
                                                        {requesterDepartment?.nama_department}
                                                    </strong>{' '}
                                                    dulu
                                                </span>
                                            </>
                                        ) : (
                                            <>
                                                <ArrowRight
                                                    className="size-3.5 shrink-0"
                                                    aria-hidden="true"
                                                />
                                                <span className="truncate">
                                                    Langsung masuk antrian review HOD{' '}
                                                    <strong>
                                                        {selectedDepartment.nama_department}
                                                    </strong>
                                                </span>
                                            </>
                                        )}
                                    </div>
                                )}

                                {form.errors.target_department_id && (
                                    <p className="text-xs text-danger">
                                        {form.errors.target_department_id}
                                    </p>
                                )}
                            </div>

                            {/* Lokasi & Jenis Kerusakan */}
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                <div className="space-y-1.5">
                                    <Label htmlFor="location" className="text-xs font-medium text-ink">
                                        Lokasi{' '}
                                        <span className="font-normal text-ink-subtle">
                                            (opsional)
                                        </span>
                                    </Label>
                                    <div className="relative">
                                        <MapPin
                                            className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-ink-subtle"
                                            aria-hidden="true"
                                        />
                                        <Input
                                            id="location"
                                            placeholder="mis. Lt. 2, Ruang 204"
                                            autoComplete="off"
                                            value={form.data.location}
                                            onChange={(e) =>
                                                form.setData('location', e.target.value)
                                            }
                                            className="pl-8"
                                            aria-invalid={Boolean(form.errors.location)}
                                        />
                                    </div>
                                    {form.errors.location && (
                                        <p className="text-xs text-danger">
                                            {form.errors.location}
                                        </p>
                                    )}
                                </div>

                                <div className="space-y-1.5">
                                    <Label htmlFor="damage_type" className="text-xs font-medium text-ink">
                                        Jenis Kerusakan
                                    </Label>
                                    <div className="relative">
                                        <select
                                            id="damage_type"
                                            value={damageSelectValue}
                                            onChange={(e) => {
                                                const val = e.target.value;
                                                if (val === '__custom__') {
                                                    setIsCustomDamage(true);
                                                    form.setData('damage_type', '');
                                                } else {
                                                    setIsCustomDamage(false);
                                                    form.setData('damage_type', val);
                                                }
                                            }}
                                            className="h-9 w-full cursor-pointer appearance-none rounded-lg border border-border bg-card pr-8 pl-3 text-sm text-ink shadow-2xs transition-[border-color,box-shadow] duration-150 outline-none hover:border-border-strong focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-brand/15"
                                            aria-invalid={Boolean(form.errors.damage_type)}
                                        >
                                            <option value="">Pilih jenis...</option>
                                            {DAMAGE_TYPES.map((item) => (
                                                <option key={item.value} value={item.value}>
                                                    {item.label}
                                                </option>
                                            ))}
                                            <option value="__custom__">Lainnya...</option>
                                        </select>
                                        <ChevronDown
                                            className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-ink-subtle"
                                            aria-hidden="true"
                                        />
                                    </div>

                                    {isCustomDamage && (
                                        <Input
                                            type="text"
                                            placeholder="Tuliskan jenis kerusakan..."
                                            value={form.data.damage_type}
                                            onChange={(e) =>
                                                form.setData('damage_type', e.target.value)
                                            }
                                            className="h-8 text-xs"
                                        />
                                    )}

                                    {form.errors.damage_type && (
                                        <p className="text-xs text-danger">
                                            {form.errors.damage_type}
                                        </p>
                                    )}
                                </div>
                            </div>

                            {/* Deskripsi Pekerjaan */}
                            <div className="space-y-1.5">
                                <Label htmlFor="description" className="text-xs font-medium text-ink">
                                    Deskripsi Pekerjaan <span className="text-danger">*</span>
                                </Label>
                                <Textarea
                                    id="description"
                                    required
                                    rows={4}
                                    placeholder="Jelaskan lokasi detail, gejala kerusakan, aset terdampak, atau kebutuhan khusus agar HOD dapat menindaklanjuti lebih cepat..."
                                    value={form.data.description}
                                    onChange={(e) => form.setData('description', e.target.value)}
                                    className="min-h-[112px] resize-y leading-relaxed"
                                    aria-invalid={Boolean(form.errors.description)}
                                />
                                {form.errors.description && (
                                    <p className="text-xs text-danger">
                                        {form.errors.description}
                                    </p>
                                )}
                            </div>

                            {/* Lampiran Foto (3 Slot Compact + Real Drag & Drop) */}
                            <div className="space-y-1.5" id="attachments">
                                <div className="flex items-center justify-between gap-2">
                                    <Label
                                        htmlFor="attachments-input"
                                        className="text-xs font-medium text-ink"
                                    >
                                        Lampiran Foto{' '}
                                        <span className="font-normal text-ink-subtle">
                                            (opsional · maks. {MAX_FILES} gambar)
                                        </span>
                                    </Label>
                                    {previews.length > 0 && (
                                        <span className="font-mono text-[11px] font-medium text-ink-muted">
                                            {previews.length}/{MAX_FILES} terlampir
                                        </span>
                                    )}
                                </div>

                                <input
                                    ref={fileInputRef}
                                    id="attachments-input"
                                    type="file"
                                    accept="image/jpeg,image/png,image/webp"
                                    multiple
                                    onChange={handleFileChange}
                                    className="sr-only"
                                    aria-invalid={Boolean(attachmentServerError || fileError)}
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
                                            : 'border-border-strong/75 bg-slate-50/60 dark:bg-slate-900/35',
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
                                                        Klik atau tarik foto ke sini
                                                    </p>
                                                    <p className="text-[11px] text-ink-subtle">
                                                        JPG, PNG, WEBP · maks. 2 MB per foto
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
                                                        <p className="truncate text-[10px] font-medium leading-tight">
                                                            {item.file.name}
                                                        </p>
                                                        <p className="font-mono text-[9px] text-slate-300">
                                                            {formatFileSize(item.file.size)}
                                                        </p>
                                                    </div>
                                                    <button
                                                        type="button"
                                                        onClick={() => removeFile(item.id)}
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
                                                        Tambah ({previews.length}/{MAX_FILES})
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

                        {/* ── ZONA KANAN: Klasifikasi, Prioritas & Jadwal (5/12) ── */}
                        <div className="space-y-3.5 bg-slate-50/45 p-4 sm:p-5 lg:col-span-5 dark:bg-slate-900/25">
                            <div className="flex items-center justify-between border-b border-border/70 pb-2.5">
                                <span className="text-[11px] font-semibold tracking-wider text-ink-subtle uppercase">
                                    Klasifikasi & Prioritas
                                </span>
                                <span className="font-mono text-[11px] text-ink-subtle">
                                    SLA: {slaDaysLabel}
                                </span>
                            </div>

                            {/* Kategori */}
                            <WorkOrderCategoryChoice
                                value={form.data.category}
                                onChange={handleCategoryChange}
                                categories={categories}
                                error={form.errors.category}
                            />

                            {/* Tipe Prioritas & Sub-tipe Urgent */}
                            <div className="space-y-2" id="priority_type">
                                <Label className="text-xs font-medium text-ink">
                                    Tipe Prioritas
                                </Label>

                                <div
                                    role="radiogroup"
                                    aria-label="Tipe Prioritas"
                                    className="grid h-9 grid-cols-2 gap-0.5 rounded-lg border border-border bg-card p-0.5 shadow-2xs"
                                >
                                    {PRIORITY_TYPES.map((option) => {
                                        const Icon = option.icon;
                                        const checked =
                                            form.data.priority_type === option.value;
                                        return (
                                            <button
                                                key={option.value}
                                                type="button"
                                                role="radio"
                                                aria-checked={checked}
                                                onClick={() => {
                                                    form.setData((prev) => ({
                                                        ...prev,
                                                        priority_type: option.value,
                                                        urgent_sub_type:
                                                            option.value === 'urgent'
                                                                ? prev.urgent_sub_type
                                                                : '',
                                                    }));
                                                }}
                                                className={cn(
                                                    'inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-md px-2 text-xs font-medium transition-colors duration-150',
                                                    checked
                                                        ? option.value === 'urgent'
                                                            ? 'bg-danger-subtle text-danger ring-1 ring-danger/25'
                                                            : 'bg-brand-soft text-brand ring-1 ring-brand/25'
                                                        : 'text-ink-muted hover:bg-slate-100 hover:text-ink dark:hover:bg-slate-800',
                                                )}
                                            >
                                                <Icon
                                                    className="size-3.5 shrink-0"
                                                    aria-hidden="true"
                                                />
                                                <span>{option.label}</span>
                                            </button>
                                        );
                                    })}
                                </div>

                                {form.errors.priority_type && (
                                    <p className="text-xs text-danger">
                                        {form.errors.priority_type}
                                    </p>
                                )}

                                {form.data.priority_type === 'urgent' && (
                                    <div className="space-y-2 pt-0.5" id="urgent_sub_type">
                                        <Label className="text-xs font-medium text-ink">
                                            Sub-tipe Urgent
                                        </Label>
                                        <div
                                            role="radiogroup"
                                            aria-label="Sub-tipe Urgent"
                                            className="grid grid-cols-1 gap-2 sm:grid-cols-2"
                                        >
                                            {URGENT_SUB_TYPES.map((option) => {
                                                const Icon = option.icon;
                                                const checked =
                                                    form.data.urgent_sub_type ===
                                                    option.value;
                                                const activeTone =
                                                    option.value === 'by_accident'
                                                        ? 'border-danger bg-danger-subtle/80 ring-1 ring-danger/20'
                                                        : 'border-warning bg-warning-subtle/85 ring-1 ring-warning/20';

                                                return (
                                                    <label
                                                        key={option.value}
                                                        data-state={
                                                            checked ? 'checked' : 'unchecked'
                                                        }
                                                        className={cn(
                                                            'flex cursor-pointer items-start gap-2 rounded-lg border border-border bg-card p-2.5 transition-[border-color,background-color] duration-150 select-none hover:border-border-strong',
                                                            checked && activeTone,
                                                        )}
                                                    >
                                                        <input
                                                            type="radio"
                                                            name="urgent_sub_type"
                                                            value={option.value}
                                                            checked={checked}
                                                            onChange={(e) =>
                                                                form.setData(
                                                                    'urgent_sub_type',
                                                                    e.target
                                                                        .value as UrgentSubType,
                                                                )
                                                            }
                                                            className="sr-only"
                                                        />
                                                        <Icon
                                                            className={cn(
                                                                'mt-0.5 size-3.5 shrink-0',
                                                                checked
                                                                    ? option.value ===
                                                                      'by_accident'
                                                                        ? 'text-danger'
                                                                        : 'text-warning'
                                                                    : 'text-ink-muted',
                                                            )}
                                                            aria-hidden="true"
                                                        />
                                                        <div className="min-w-0 flex-1">
                                                            <p className="text-[11px] leading-tight font-semibold text-ink">
                                                                {option.label}
                                                            </p>
                                                            <p className="mt-0.5 text-[10px] leading-snug text-ink-muted">
                                                                {option.hint}
                                                            </p>
                                                        </div>
                                                    </label>
                                                );
                                            })}
                                        </div>

                                        {form.data.urgent_sub_type === 'by_accident' && (
                                            <div className="flex items-start gap-2 rounded-md border border-danger/25 bg-danger-subtle/75 px-2.5 py-1.5 text-[11px] leading-snug text-danger">
                                                <AlertTriangle
                                                    className="mt-0.5 size-3.5 shrink-0"
                                                    aria-hidden="true"
                                                />
                                                <span>
                                                    <strong>Eksekusi Langsung Wajib</strong> — HOD harus
                                                    mengeksekusi pekerjaan ini segera tanpa penjadwalan.
                                                </span>
                                            </div>
                                        )}

                                        {form.errors.urgent_sub_type && (
                                            <p className="text-xs text-danger">
                                                {form.errors.urgent_sub_type}
                                            </p>
                                        )}
                                    </div>
                                )}
                            </div>

                            {/* Tingkat Prioritas & Jumlah Personel */}
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                                <div className="space-y-1.5 sm:col-span-7" id="priority">
                                    <div className="flex items-center justify-between gap-2">
                                        <Label className="text-xs font-medium text-ink">
                                            Tingkat Prioritas
                                        </Label>
                                        {selectedPriorityMeta && (
                                            <span className="text-[10px] text-ink-muted">
                                                Est. {selectedPriorityMeta.estimate}
                                            </span>
                                        )}
                                    </div>

                                    <div
                                        role="group"
                                        aria-label="Tingkat Prioritas"
                                        className="grid h-9 grid-cols-3 gap-0.5 rounded-lg border border-border bg-card p-0.5 shadow-2xs"
                                    >
                                        {PRIORITY_LEVELS.map((level) => {
                                            const active = form.data.priority === level.value;
                                            return (
                                                <button
                                                    key={level.value}
                                                    type="button"
                                                    aria-pressed={active}
                                                    title={`${level.label} (${level.estimate})`}
                                                    onClick={() =>
                                                        form.setData(
                                                            'priority',
                                                            active ? '' : level.value,
                                                        )
                                                    }
                                                    className={cn(
                                                        'inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-md px-1.5 text-xs font-medium transition-colors duration-150',
                                                        active
                                                            ? 'bg-brand-soft text-brand shadow-2xs ring-1 ring-brand/25'
                                                            : 'text-ink-muted hover:bg-slate-100 hover:text-ink dark:hover:bg-slate-800',
                                                    )}
                                                >
                                                    <span
                                                        className={cn(
                                                            'size-1.5 rounded-full',
                                                            level.dotClass,
                                                        )}
                                                        aria-hidden="true"
                                                    />
                                                    <span className="truncate">{level.label}</span>
                                                </button>
                                            );
                                        })}
                                    </div>
                                    {form.errors.priority && (
                                        <p className="text-xs text-danger">
                                            {form.errors.priority}
                                        </p>
                                    )}
                                </div>

                                <div className="space-y-1.5 sm:col-span-5">
                                    <Label
                                        htmlFor="personnel_count"
                                        className="text-xs font-medium text-ink"
                                    >
                                        Personel
                                    </Label>
                                    <div className="flex h-9 items-center overflow-hidden rounded-lg border border-border bg-card shadow-2xs focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/15">
                                        <button
                                            type="button"
                                            disabled={form.data.personnel_count <= 1}
                                            onClick={() =>
                                                form.setData(
                                                    'personnel_count',
                                                    Math.max(1, form.data.personnel_count - 1),
                                                )
                                            }
                                            aria-label="Kurangi personel"
                                            className="flex h-full w-9 shrink-0 cursor-pointer items-center justify-center border-r border-border text-ink-muted transition-colors hover:bg-slate-50 hover:text-ink disabled:cursor-not-allowed disabled:opacity-40 dark:hover:bg-slate-800"
                                        >
                                            <Minus className="size-3.5" aria-hidden="true" />
                                        </button>
                                        <input
                                            id="personnel_count"
                                            type="number"
                                            min={1}
                                            value={form.data.personnel_count}
                                            onChange={(e) => {
                                                const parsed = Number.parseInt(
                                                    e.target.value,
                                                    10,
                                                );
                                                form.setData(
                                                    'personnel_count',
                                                    Number.isNaN(parsed) || parsed < 1
                                                        ? 1
                                                        : parsed,
                                                );
                                            }}
                                            className="h-full w-full min-w-0 [appearance:textfield] bg-transparent text-center text-sm font-semibold tabular-nums text-ink outline-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                                            aria-invalid={Boolean(form.errors.personnel_count)}
                                        />
                                        <button
                                            type="button"
                                            onClick={() =>
                                                form.setData(
                                                    'personnel_count',
                                                    form.data.personnel_count + 1,
                                                )
                                            }
                                            aria-label="Tambah personel"
                                            className="flex h-full w-9 shrink-0 cursor-pointer items-center justify-center border-l border-border text-ink-muted transition-colors hover:bg-slate-50 hover:text-ink dark:hover:bg-slate-800"
                                        >
                                            <Plus className="size-3.5" aria-hidden="true" />
                                        </button>
                                    </div>
                                    {form.errors.personnel_count && (
                                        <p className="text-xs text-danger">
                                            {form.errors.personnel_count}
                                        </p>
                                    )}
                                </div>
                            </div>

                            {/* Jadwal yang Diminta */}
                            <div className="space-y-1.5" id="requested_schedule_date_wrapper">
                                <Label
                                    htmlFor="requested_schedule_date"
                                    className="text-xs font-medium text-ink"
                                >
                                    Jadwal yang Diminta{' '}
                                    <span className="font-normal text-ink-subtle">
                                        (opsional)
                                    </span>
                                </Label>

                                {allowsScheduling ? (
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        <div className="relative min-w-[148px] flex-1">
                                            <Calendar
                                                className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-ink-subtle"
                                                aria-hidden="true"
                                            />
                                            <Input
                                                id="requested_schedule_date"
                                                type="date"
                                                min={todayDate}
                                                value={form.data.requested_schedule_date}
                                                onChange={(e) =>
                                                    form.setData(
                                                        'requested_schedule_date',
                                                        e.target.value,
                                                    )
                                                }
                                                className="pl-8"
                                                aria-invalid={Boolean(
                                                    form.errors.requested_schedule_date,
                                                )}
                                            />
                                        </div>

                                        <div className="flex items-center gap-1">
                                            {[
                                                { label: 'Hari ini', date: todayDate },
                                                { label: 'Besok', date: tomorrowDate },
                                                { label: '+3H', date: plusThreeDate },
                                            ].map((preset) => {
                                                const active =
                                                    form.data.requested_schedule_date ===
                                                    preset.date;
                                                return (
                                                    <button
                                                        key={preset.label}
                                                        type="button"
                                                        onClick={() =>
                                                            form.setData(
                                                                'requested_schedule_date',
                                                                preset.date,
                                                            )
                                                        }
                                                        className={cn(
                                                            'h-9 cursor-pointer rounded-lg border px-2 text-[11px] font-medium whitespace-nowrap transition-colors',
                                                            active
                                                                ? 'border-brand bg-brand-soft text-brand'
                                                                : 'border-border bg-card text-ink-muted hover:border-border-strong hover:text-ink',
                                                        )}
                                                    >
                                                        {preset.label}
                                                    </button>
                                                );
                                            })}

                                            {form.data.requested_schedule_date && (
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        form.setData(
                                                            'requested_schedule_date',
                                                            '',
                                                        )
                                                    }
                                                    title="Hapus tanggal"
                                                    aria-label="Hapus tanggal"
                                                    className="inline-flex size-9 cursor-pointer items-center justify-center rounded-lg border border-border bg-card text-ink-subtle transition-colors hover:border-border-strong hover:text-danger"
                                                >
                                                    <X className="size-3.5" aria-hidden="true" />
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                ) : (
                                    <div className="flex h-9 items-center gap-2 rounded-lg border border-danger/25 bg-danger-subtle/60 px-3 text-xs text-danger">
                                        <Ban className="size-3.5 shrink-0" aria-hidden="true" />
                                        <span className="truncate">
                                            Eksekusi langsung — penjadwalan dinonaktifkan
                                        </span>
                                    </div>
                                )}

                                {form.errors.requested_schedule_date && (
                                    <p className="text-xs text-danger">
                                        {form.errors.requested_schedule_date}
                                    </p>
                                )}
                            </div>
                        </div>
                    </div>

                    {/* ── UNIFIED ACTION FOOTER BAR ── */}
                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-slate-50/75 px-4 py-3 sm:px-5 dark:bg-slate-900/40">
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
                            <span className="text-[11px] font-medium text-ink-subtle">
                                Kelengkapan:
                            </span>
                            {[
                                { label: 'Judul', done: hasTitle },
                                { label: 'Dept. Tujuan', done: hasDepartment },
                                { label: 'Deskripsi', done: hasDescription },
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
                                        <Circle className="size-3.5" aria-hidden="true" />
                                    )}
                                    {item.label}
                                </span>
                            ))}
                        </div>

                        <div className="flex items-center gap-2">
                            <Button asChild variant="outline" size="sm">
                                <Link href={workOrdersIndex({ tenant })}>Batal</Link>
                            </Button>
                            <Button
                                type="submit"
                                size="sm"
                                disabled={form.processing}
                                data-test="create-work-order-button"
                                title="Shortcut: Ctrl + Enter"
                            >
                                {form.processing ? 'Menyimpan…' : 'Buat Work Order'}
                            </Button>
                        </div>
                    </div>
                </form>
            </div>
        </>
    );
}
