import type { InertiaConfig } from '@inertiajs/core';
import { Head, Link, router, useForm, usePage } from '@inertiajs/react';
import {
    CalendarPlus,
    Camera,
    ChevronLeft,
    ChevronRight,
    Clock,
    ListChecks,
    MapPin,
    Pencil,
    Plus,
    Search,
    ShieldCheck,
    Trash2,
    UserRound,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { DatePicker } from '@/components/ui/date-picker';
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
import { todayLocal } from '@/lib/daily-work-date';
import { useRequiredTenant } from '@/lib/tenant';
import { cn } from '@/lib/utils';
import {
    index as dailyWorkIndex,
    team,
    templates as templatesIndex,
} from '@/routes/daily-work';
import { store as adhocStore } from '@/routes/daily-work/adhoc';
import {
    destroy as templateDestroy,
    store as templateStore,
    update as templateUpdate,
} from '@/routes/daily-work/templates';

type TemplateItem = {
    id: string;
    employee_id: string;
    employee_name: string | null;
    department_name: string | null;
    division_name: string | null;
    title: string;
    description: string | null;
    default_location: string | null;
    weekdays: number[];
    due_time: string | null;
    require_photo: boolean;
    require_verification: boolean;
    is_active: boolean;
};

type EmployeeOption = {
    id: string;
    nama_employee: string;
    department_id: string | null;
    department_name: string | null;
    division_id: string | null;
    division_name: string | null;
};

type DivisionOption = {
    id: string;
    name: string;
    employee_count: number;
};

type Pagination = {
    current_page: number;
    last_page: number;
    total: number;
    from: number | null;
    to: number | null;
};

type PageProps = InertiaConfig['sharedPageProps'] & {
    templates: Pagination & { data: TemplateItem[] };
    employees: EmployeeOption[];
    divisions: DivisionOption[];
    filters: {
        search: string;
        employee_id: string;
        division_id: string;
        is_active: string;
    };
};

const WEEKDAY_LABELS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

function weekdayOrder(weekdays: number[]): number[] {
    return [...weekdays].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
}

function WeekdayChips({ weekdays }: { weekdays: number[] }) {
    return (
        <span className="flex flex-wrap gap-1">
            {weekdayOrder(weekdays).map((day) => (
                <span
                    key={day}
                    className="rounded-sm bg-brand-soft px-1.5 py-0.5 text-xs font-semibold text-brand"
                >
                    {WEEKDAY_LABELS[(day + 6) % 7]}
                </span>
            ))}
        </span>
    );
}

function WeekdayPicker({
    value,
    onChange,
    error,
}: {
    value: number[];
    onChange: (next: number[]) => void;
    error?: string;
}) {
    const toggle = (day: number) => {
        onChange(
            value.includes(day)
                ? value.filter((d) => d !== day)
                : [...value, day].sort((a, b) => a - b),
        );
    };

    return (
        <div className="flex flex-col gap-1.5">
            <div role="group" aria-label="Hari berulang" className="flex flex-wrap gap-1.5">
                {WEEKDAY_LABELS.map((label, index) => {
                    const day = index === 6 ? 0 : index + 1;
                    const active = value.includes(day);
                    return (
                        <Button
                            key={day}
                            type="button"
                            size="sm"
                            variant={active ? 'default' : 'outline'}
                            aria-pressed={active}
                            onClick={() => toggle(day)}
                            className="min-h-9 w-12"
                        >
                            {label}
                        </Button>
                    );
                })}
            </div>
            {error && <p className="text-xs text-danger">{error}</p>}
        </div>
    );
}

function EmployeeMultiPicker({
    employees,
    selectedIds,
    onChange,
    error,
}: {
    employees: EmployeeOption[];
    selectedIds: string[];
    onChange: (next: string[]) => void;
    error?: string;
}) {
    const [query, setQuery] = useState('');
    const q = query.trim().toLowerCase();
    const filtered = employees.filter(
        (emp) =>
            !q ||
            emp.nama_employee.toLowerCase().includes(q) ||
            (emp.division_name ?? '').toLowerCase().includes(q) ||
            (emp.department_name ?? '').toLowerCase().includes(q),
    );

    return (
        <div className="flex flex-col gap-2">
            <Input
                placeholder="Cari karyawan / divisi…"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                className="h-9"
            />
            <div className="max-h-44 overflow-y-auto rounded-lg border border-border p-2">
                {filtered.length === 0 ? (
                    <p className="py-3 text-center text-xs text-ink-muted">
                        Tidak ada karyawan cocok.
                    </p>
                ) : (
                    <div className="flex flex-col gap-1.5">
                        {filtered.map((emp) => {
                            const checked = selectedIds.includes(emp.id);
                            return (
                                <label
                                    key={emp.id}
                                    className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-xs hover:bg-surface-sunken"
                                >
                                    <Checkbox
                                        checked={checked}
                                        onCheckedChange={(val) =>
                                            onChange(
                                                val
                                                    ? [...selectedIds, emp.id]
                                                    : selectedIds.filter((id) => id !== emp.id),
                                            )
                                        }
                                    />
                                    <span className="font-medium text-ink">
                                        {emp.nama_employee}
                                    </span>
                                    {emp.division_name && (
                                        <span className="text-ink-subtle">
                                            · {emp.division_name}
                                        </span>
                                    )}
                                </label>
                            );
                        })}
                    </div>
                )}
            </div>
            <p className="text-[11px] text-ink-muted">{selectedIds.length} karyawan dipilih</p>
            {error && <p className="text-xs text-danger">{error}</p>}
        </div>
    );
}

type TemplateFormState = {
    target_mode: 'single' | 'multiple' | 'division';
    employee_id: string;
    employee_ids: string[];
    division_id: string;
    title: string;
    description: string;
    default_location: string;
    weekdays: number[];
    due_time: string;
    require_photo: boolean;
    require_verification: boolean;
    is_active: boolean;
};

function TemplateDialog({
    open,
    onOpenChange,
    editing,
    employees,
    divisions,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    editing: TemplateItem | null;
    employees: EmployeeOption[];
    divisions: DivisionOption[];
}) {
    const tenant = useRequiredTenant('daily-work.templates');
    const form = useForm<TemplateFormState>({
        target_mode: 'single',
        employee_id: editing?.employee_id ?? '',
        employee_ids: [],
        division_id: '',
        title: editing?.title ?? '',
        description: editing?.description ?? '',
        default_location: editing?.default_location ?? '',
        weekdays: editing?.weekdays ?? [1, 2, 3, 4, 5],
        due_time: editing?.due_time ?? '',
        require_photo: editing?.require_photo ?? false,
        require_verification: editing?.require_verification ?? true,
        is_active: editing?.is_active ?? true,
    });

    useEffect(() => {
        if (open) {
            form.setData({
                target_mode: 'single',
                employee_id: editing?.employee_id ?? '',
                employee_ids: [],
                division_id: '',
                title: editing?.title ?? '',
                description: editing?.description ?? '',
                default_location: editing?.default_location ?? '',
                weekdays: editing?.weekdays ?? [1, 2, 3, 4, 5],
                due_time: editing?.due_time ?? '',
                require_photo: editing?.require_photo ?? false,
                require_verification: editing?.require_verification ?? true,
                is_active: editing?.is_active ?? true,
            });
            form.clearErrors();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, editing?.id]);

    const submit = (event: React.FormEvent) => {
        event.preventDefault();
        const options = {
            preserveScroll: true,
            onSuccess: () => {
                onOpenChange(false);
                form.reset();
                form.clearErrors();
            },
        };

        if (editing) {
            form.patch(templateUpdate.url({ tenant, template: editing.id }), options);
        } else {
            form.post(templateStore.url({ tenant }), options);
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle>{editing ? 'Ubah Template' : 'Template Baru'}</DialogTitle>
                    <DialogDescription>
                        Tugas rutin berulang — item aktif muncul otomatis setiap hari yang cocok.
                    </DialogDescription>
                </DialogHeader>

                <form onSubmit={submit} className="flex flex-col gap-4">
                    {!editing && (
                        <div className="flex flex-col gap-1.5">
                            <Label>Target Penerima Template</Label>
                            <div className="grid grid-cols-3 gap-1.5">
                                {(
                                    [
                                        { id: 'single', label: '1 Karyawan' },
                                        { id: 'multiple', label: 'Banyak Staf' },
                                        { id: 'division', label: '1 Divisi' },
                                    ] as const
                                ).map((mode) => (
                                    <Button
                                        key={mode.id}
                                        type="button"
                                        size="sm"
                                        variant={
                                            form.data.target_mode === mode.id
                                                ? 'default'
                                                : 'outline'
                                        }
                                        onClick={() => form.setData('target_mode', mode.id)}
                                    >
                                        {mode.label}
                                    </Button>
                                ))}
                            </div>
                        </div>
                    )}

                    {(editing || form.data.target_mode === 'single') && (
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="template-employee">Karyawan</Label>
                            <Select
                                value={form.data.employee_id}
                                onValueChange={(value) => form.setData('employee_id', value)}
                                disabled={Boolean(editing)}
                            >
                                <SelectTrigger
                                    id="template-employee"
                                    aria-invalid={Boolean(form.errors.employee_id)}
                                    className="w-full"
                                >
                                    <SelectValue placeholder="Pilih karyawan" />
                                </SelectTrigger>
                                <SelectContent>
                                    {employees.map((employee) => (
                                        <SelectItem key={employee.id} value={employee.id}>
                                            {employee.nama_employee}
                                            {employee.division_name
                                                ? ` · ${employee.division_name}`
                                                : employee.department_name
                                                  ? ` · ${employee.department_name}`
                                                  : ''}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            {form.errors.employee_id && (
                                <p className="text-xs text-danger">{form.errors.employee_id}</p>
                            )}
                        </div>
                    )}

                    {!editing && form.data.target_mode === 'multiple' && (
                        <div className="flex flex-col gap-1.5">
                            <Label>Pilih Karyawan</Label>
                            <EmployeeMultiPicker
                                employees={employees}
                                selectedIds={form.data.employee_ids}
                                onChange={(ids) => form.setData('employee_ids', ids)}
                                error={form.errors.employee_ids}
                            />
                        </div>
                    )}

                    {!editing && form.data.target_mode === 'division' && (
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="template-division">Divisi Tujuan</Label>
                            <Select
                                value={form.data.division_id}
                                onValueChange={(value) => form.setData('division_id', value)}
                            >
                                <SelectTrigger
                                    id="template-division"
                                    aria-invalid={Boolean(form.errors.division_id)}
                                    className="w-full"
                                >
                                    <SelectValue placeholder="Pilih divisi" />
                                </SelectTrigger>
                                <SelectContent>
                                    {divisions.map((div) => (
                                        <SelectItem key={div.id} value={div.id}>
                                            {div.name} ({div.employee_count} karyawan)
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            {form.errors.division_id && (
                                <p className="text-xs text-danger">{form.errors.division_id}</p>
                            )}
                        </div>
                    )}

                    <div className="flex flex-col gap-1.5">
                        <Label htmlFor="template-title">Judul tugas</Label>
                        <Input
                            id="template-title"
                            value={form.data.title}
                            onChange={(event) => form.setData('title', event.target.value)}
                            aria-invalid={Boolean(form.errors.title)}
                            required
                        />
                        {form.errors.title && (
                            <p className="text-xs text-danger">{form.errors.title}</p>
                        )}
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="template-location">Lokasi Default (opsional)</Label>
                            <Input
                                id="template-location"
                                placeholder="Mis. Ruang Panel Lt. 1"
                                value={form.data.default_location}
                                onChange={(event) =>
                                    form.setData('default_location', event.target.value)
                                }
                            />
                        </div>
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="template-due-time">Target Jam Selesai (opsional)</Label>
                            <Input
                                id="template-due-time"
                                type="time"
                                value={form.data.due_time}
                                onChange={(event) => form.setData('due_time', event.target.value)}
                            />
                        </div>
                    </div>

                    <div className="flex flex-col gap-1.5">
                        <Label htmlFor="template-description">Keterangan / SOP (opsional)</Label>
                        <Textarea
                            id="template-description"
                            rows={2}
                            value={form.data.description}
                            onChange={(event) => form.setData('description', event.target.value)}
                        />
                    </div>

                    <div className="flex flex-col gap-1.5">
                        <Label>Hari berulang</Label>
                        <WeekdayPicker
                            value={form.data.weekdays}
                            onChange={(weekdays) => form.setData('weekdays', weekdays)}
                            error={form.errors.weekdays}
                        />
                    </div>

                    <div className="flex flex-col gap-2 rounded-lg border border-border bg-surface-sunken/50 p-3">
                        <label className="flex items-center gap-2 text-sm text-ink">
                            <Checkbox
                                checked={form.data.require_photo}
                                onCheckedChange={(val) =>
                                    form.setData('require_photo', Boolean(val))
                                }
                            />
                            Wajib unggah foto bukti saat menyelesaikan tugas
                        </label>
                        <label className="flex items-center gap-2 text-sm text-ink">
                            <Checkbox
                                checked={form.data.require_verification}
                                onCheckedChange={(val) =>
                                    form.setData('require_verification', Boolean(val))
                                }
                            />
                            Perlu verifikasi atasan (HOD / Team Leader) untuk sah KPI
                        </label>
                        <label className="flex items-center gap-2 text-sm text-ink">
                            <Checkbox
                                checked={form.data.is_active}
                                onCheckedChange={(val) => form.setData('is_active', Boolean(val))}
                            />
                            Template aktif
                        </label>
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
                            {editing ? 'Simpan' : 'Buat Template'}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

function AdhocDialog({
    open,
    onOpenChange,
    employees,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    employees: EmployeeOption[];
}) {
    const tenant = useRequiredTenant('daily-work.templates');
    const [multiMode, setMultiMode] = useState(false);

    const form = useForm<{
        employee_id: string;
        employee_ids: string[];
        work_date: string;
        title: string;
        description: string;
        location: string;
        due_time: string;
        require_photo: boolean;
        require_verification: boolean;
    }>({
        employee_id: '',
        employee_ids: [],
        work_date: todayLocal(),
        title: '',
        description: '',
        location: '',
        due_time: '',
        require_photo: false,
        require_verification: true,
    });

    useEffect(() => {
        if (open) {
            setMultiMode(false);
            form.setData({
                employee_id: '',
                employee_ids: [],
                work_date: todayLocal(),
                title: '',
                description: '',
                location: '',
                due_time: '',
                require_photo: false,
                require_verification: true,
            });
            form.clearErrors();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);

    const submit = (event: React.FormEvent) => {
        event.preventDefault();
        form.post(adhocStore.url({ tenant }), {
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
                    <DialogTitle>Tugas Tambahan (Ad-hoc)</DialogTitle>
                    <DialogDescription>
                        Tugas di luar template rutin pada tanggal tertentu — karyawan menerima
                        notifikasi & WhatsApp.
                    </DialogDescription>
                </DialogHeader>

                <form onSubmit={submit} className="flex flex-col gap-4">
                    <div className="flex items-center justify-between">
                        <Label>Penerima Tugas</Label>
                        <button
                            type="button"
                            onClick={() => {
                                setMultiMode((v) => !v);
                                form.setData('employee_id', '');
                                form.setData('employee_ids', []);
                            }}
                            className="text-xs font-medium text-brand hover:underline"
                        >
                            {multiMode ? 'Pilih 1 karyawan saja' : 'Pilih banyak karyawan'}
                        </button>
                    </div>

                    {!multiMode ? (
                        <div className="flex flex-col gap-1.5">
                            <Select
                                value={form.data.employee_id}
                                onValueChange={(value) => form.setData('employee_id', value)}
                            >
                                <SelectTrigger
                                    id="adhoc-employee"
                                    aria-invalid={Boolean(form.errors.employee_id)}
                                    className="w-full"
                                >
                                    <SelectValue placeholder="Pilih karyawan" />
                                </SelectTrigger>
                                <SelectContent>
                                    {employees.map((employee) => (
                                        <SelectItem key={employee.id} value={employee.id}>
                                            {employee.nama_employee}
                                            {employee.division_name
                                                ? ` · ${employee.division_name}`
                                                : ''}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            {form.errors.employee_id && (
                                <p className="text-xs text-danger">{form.errors.employee_id}</p>
                            )}
                        </div>
                    ) : (
                        <EmployeeMultiPicker
                            employees={employees}
                            selectedIds={form.data.employee_ids}
                            onChange={(ids) => form.setData('employee_ids', ids)}
                            error={form.errors.employee_ids}
                        />
                    )}

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="adhoc-date">Tanggal</Label>
                            <DatePicker
                                id="adhoc-date"
                                value={form.data.work_date}
                                onChange={(nextDate) => form.setData('work_date', nextDate)}
                                aria-invalid={Boolean(form.errors.work_date)}
                                required
                            />
                            {form.errors.work_date && (
                                <p className="text-xs text-danger">{form.errors.work_date}</p>
                            )}
                        </div>
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="adhoc-due-time">Target Jam (opsional)</Label>
                            <Input
                                id="adhoc-due-time"
                                type="time"
                                value={form.data.due_time}
                                onChange={(event) => form.setData('due_time', event.target.value)}
                            />
                        </div>
                    </div>

                    <div className="flex flex-col gap-1.5">
                        <Label htmlFor="adhoc-title">Judul tugas</Label>
                        <Input
                            id="adhoc-title"
                            value={form.data.title}
                            onChange={(event) => form.setData('title', event.target.value)}
                            aria-invalid={Boolean(form.errors.title)}
                            required
                        />
                        {form.errors.title && (
                            <p className="text-xs text-danger">{form.errors.title}</p>
                        )}
                    </div>

                    <div className="flex flex-col gap-1.5">
                        <Label htmlFor="adhoc-location">Lokasi (opsional)</Label>
                        <Input
                            id="adhoc-location"
                            value={form.data.location}
                            onChange={(event) => form.setData('location', event.target.value)}
                        />
                    </div>

                    <div className="flex flex-col gap-1.5">
                        <Label htmlFor="adhoc-description">Keterangan (opsional)</Label>
                        <Textarea
                            id="adhoc-description"
                            rows={2}
                            value={form.data.description}
                            onChange={(event) => form.setData('description', event.target.value)}
                        />
                    </div>

                    <div className="flex flex-col gap-2 rounded-lg border border-border bg-surface-sunken/50 p-3">
                        <label className="flex items-center gap-2 text-sm text-ink">
                            <Checkbox
                                checked={form.data.require_photo}
                                onCheckedChange={(val) =>
                                    form.setData('require_photo', Boolean(val))
                                }
                            />
                            Wajib unggah foto bukti
                        </label>
                        <label className="flex items-center gap-2 text-sm text-ink">
                            <Checkbox
                                checked={form.data.require_verification}
                                onCheckedChange={(val) =>
                                    form.setData('require_verification', Boolean(val))
                                }
                            />
                            Perlu verifikasi atasan
                        </label>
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
                            Kirim Tugas
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

export default function DailyWorkTemplates({
    templates,
    employees,
    divisions,
    filters,
}: PageProps) {
    const tenant = useRequiredTenant('daily-work.templates');
    const [searchTerm, setSearchTerm] = useState(filters?.search ?? '');
    const [appliedSearch, setAppliedSearch] = useState(filters?.search ?? '');
    const [employeeFilter, setEmployeeFilter] = useState(filters?.employee_id ?? 'all');
    const [divisionFilter, setDivisionFilter] = useState(filters?.division_id ?? 'all');
    const [activeFilter, setActiveFilter] = useState(filters?.is_active ?? 'all');
    const [navigating, setNavigating] = useState(false);
    const skipFirstQuery = useRef(true);

    const [templateDialogOpen, setTemplateDialogOpen] = useState(false);
    const [adhocDialogOpen, setAdhocDialogOpen] = useState(false);
    const [editing, setEditing] = useState<TemplateItem | null>(null);
    const [deleteTarget, setDeleteTarget] = useState<TemplateItem | null>(null);

    useEffect(() => {
        const timer = setTimeout(() => setAppliedSearch(searchTerm), 300);
        return () => clearTimeout(timer);
    }, [searchTerm]);

    const buildParams = (
        overrides: Record<string, string | undefined> = {},
    ): Record<string, string | undefined> => ({
        search: appliedSearch || undefined,
        employee_id: employeeFilter !== 'all' ? employeeFilter : undefined,
        division_id: divisionFilter !== 'all' ? divisionFilter : undefined,
        is_active: activeFilter !== 'all' ? activeFilter : undefined,
        ...overrides,
    });

    useEffect(() => {
        if (skipFirstQuery.current) {
            skipFirstQuery.current = false;
            return;
        }
        router.get(templatesIndex.url({ tenant }), buildParams({ page: '1' }), {
            preserveState: true,
            preserveScroll: true,
            replace: true,
            onStart: () => setNavigating(true),
            onFinish: () => setNavigating(false),
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [appliedSearch, employeeFilter, divisionFilter, activeFilter]);

    const goTo = (overrides: Record<string, string | undefined>) => {
        setNavigating(true);
        router.get(templatesIndex.url({ tenant }), buildParams(overrides), {
            preserveState: true,
            preserveScroll: true,
            onStart: () => setNavigating(true),
            onFinish: () => setNavigating(false),
        });
    };

    const canManage = usePage<InertiaConfig['sharedPageProps']>().props.auth?.can?.[
        'daily-work.create'
    ];

    const hasItems = templates.data.length > 0;

    return (
        <>
            <Head title="Template Daily Work" />

            <div className="flex flex-col gap-4">
                {canManage && (
                    <div className="flex flex-wrap gap-2">
                        <Button variant="outline" onClick={() => setAdhocDialogOpen(true)}>
                            <CalendarPlus aria-hidden="true" className="size-4" />
                            Tugas Tambahan
                        </Button>
                        <Button
                            onClick={() => {
                                setEditing(null);
                                setTemplateDialogOpen(true);
                            }}
                        >
                            <Plus aria-hidden="true" className="size-4" />
                            Template Baru
                        </Button>
                    </div>
                )}

                {/* Filter bar */}
                <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
                    <div className="relative sm:max-w-xs sm:flex-1">
                        <Search
                            aria-hidden="true"
                            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-subtle"
                        />
                        <Input
                            type="search"
                            aria-label="Cari judul template"
                            placeholder="Cari template…"
                            value={searchTerm}
                            onChange={(event) => setSearchTerm(event.target.value)}
                            className="h-8.5 pl-9"
                        />
                    </div>
                    {divisions.length > 0 && (
                        <Select value={divisionFilter} onValueChange={setDivisionFilter}>
                            <SelectTrigger aria-label="Filter divisi" className="h-8.5 sm:w-48">
                                <SelectValue placeholder="Semua divisi" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="all">Semua divisi</SelectItem>
                                {divisions.map((div) => (
                                    <SelectItem key={div.id} value={div.id}>
                                        {div.name}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    )}
                    <Select value={employeeFilter} onValueChange={setEmployeeFilter}>
                        <SelectTrigger aria-label="Filter karyawan" className="h-8.5 sm:w-52">
                            <SelectValue placeholder="Semua karyawan" />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="all">Semua karyawan</SelectItem>
                            {employees.map((employee) => (
                                <SelectItem key={employee.id} value={employee.id}>
                                    {employee.nama_employee}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                    <Select value={activeFilter} onValueChange={setActiveFilter}>
                        <SelectTrigger aria-label="Filter status aktif" className="h-8.5 sm:w-40">
                            <SelectValue placeholder="Semua status" />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="all">Semua status</SelectItem>
                            <SelectItem value="1">Aktif</SelectItem>
                            <SelectItem value="0">Nonaktif</SelectItem>
                        </SelectContent>
                    </Select>
                </div>

                {navigating ? (
                    <div className="grid grid-cols-1 gap-3 lg:grid-cols-2" aria-busy="true">
                        <Skeleton className="h-32 w-full rounded-xl" />
                        <Skeleton className="h-32 w-full rounded-xl" />
                        <Skeleton className="h-32 w-full rounded-xl" />
                        <Skeleton className="h-32 w-full rounded-xl" />
                    </div>
                ) : hasItems ? (
                    <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                        {templates.data.map((template) => (
                            <Card key={template.id} className="gap-0 border-border py-4 shadow-card">
                                <CardContent className="flex flex-col gap-3 px-4">
                                    <div className="flex items-start justify-between gap-3">
                                        <div className="min-w-0">
                                            <p className="flex flex-wrap items-center gap-1.5 text-xs text-ink-muted">
                                                <UserRound
                                                    aria-hidden="true"
                                                    className="size-3.5"
                                                />
                                                <span className="font-medium text-ink">
                                                    {template.employee_name ?? '—'}
                                                </span>
                                                {template.division_name && (
                                                    <span>· Div. {template.division_name}</span>
                                                )}
                                            </p>
                                            <p className="mt-0.5 text-base leading-snug font-semibold text-ink">
                                                {template.title}
                                            </p>
                                        </div>
                                        <Badge
                                            className={cn(
                                                'shrink-0 border-transparent',
                                                template.is_active
                                                    ? 'bg-success-subtle text-success'
                                                    : 'bg-surface-raised text-ink-muted',
                                            )}
                                        >
                                            {template.is_active ? 'Aktif' : 'Nonaktif'}
                                        </Badge>
                                    </div>

                                    {template.description && (
                                        <p className="text-sm text-ink-muted">
                                            {template.description}
                                        </p>
                                    )}

                                    <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                                        <WeekdayChips weekdays={template.weekdays} />
                                        {template.due_time && (
                                            <span className="inline-flex items-center gap-1 rounded-md bg-surface-sunken px-2 py-0.5 font-mono text-[11px] text-ink">
                                                <Clock aria-hidden="true" className="size-3" />
                                                {template.due_time}
                                            </span>
                                        )}
                                        {template.default_location && (
                                            <span className="inline-flex items-center gap-1">
                                                <MapPin aria-hidden="true" className="size-3" />
                                                {template.default_location}
                                            </span>
                                        )}
                                        {template.require_photo && (
                                            <Badge variant="outline" className="gap-1 text-[11px]">
                                                <Camera aria-hidden="true" className="size-3" />
                                                Wajib Foto
                                            </Badge>
                                        )}
                                        {template.require_verification && (
                                            <Badge variant="outline" className="gap-1 text-[11px]">
                                                <ShieldCheck aria-hidden="true" className="size-3" />
                                                Verifikasi
                                            </Badge>
                                        )}
                                    </div>

                                    {canManage && (
                                        <div className="flex items-center justify-between gap-2 border-t border-border pt-3">
                                            <Button asChild variant="ghost" size="sm">
                                                <Link
                                                    href={
                                                        team(
                                                            { tenant },
                                                            {
                                                                query: {
                                                                    employee: template.employee_id,
                                                                },
                                                            },
                                                        ).url
                                                    }
                                                >
                                                    <ListChecks
                                                        aria-hidden="true"
                                                        className="size-4"
                                                    />
                                                    Lihat harian
                                                </Link>
                                            </Button>
                                            <div className="flex gap-1.5">
                                                <Button
                                                    variant="outline"
                                                    size="icon"
                                                    aria-label={`Ubah template ${template.title}`}
                                                    onClick={() => {
                                                        setEditing(template);
                                                        setTemplateDialogOpen(true);
                                                    }}
                                                >
                                                    <Pencil
                                                        aria-hidden="true"
                                                        className="size-4"
                                                    />
                                                </Button>
                                                <ConfirmDialog
                                                    title="Hapus template?"
                                                    description={`Template "${template.title}" akan dihapus. Riwayat harian yang sudah terisi tetap tersimpan.`}
                                                    confirmLabel="Hapus"
                                                    danger
                                                    open={deleteTarget?.id === template.id}
                                                    onOpenChange={(open) => {
                                                        if (open) {
                                                            setDeleteTarget(template);
                                                        } else {
                                                            setDeleteTarget(null);
                                                        }
                                                    }}
                                                    onConfirm={() => {
                                                        router.delete(
                                                            templateDestroy({
                                                                tenant,
                                                                template: template.id,
                                                            }),
                                                            {
                                                                preserveScroll: true,
                                                                onFinish: () =>
                                                                    setDeleteTarget(null),
                                                            },
                                                        );
                                                    }}
                                                >
                                                    <Trash2
                                                        aria-hidden="true"
                                                        className="size-4 text-danger"
                                                    />
                                                </ConfirmDialog>
                                            </div>
                                        </div>
                                    )}
                                </CardContent>
                            </Card>
                        ))}
                    </div>
                ) : (
                    <EmptyState
                        icon={ListChecks}
                        title="Belum ada template"
                        description="Buat template tugas rutin per karyawan atau per divisi — daftar harian akan mengisinya otomatis."
                    />
                )}

                {templates.last_page > 1 && (
                    <nav
                        aria-label="Paginasi daftar template"
                        className="flex items-center justify-between gap-3"
                    >
                        <Button
                            variant="outline"
                            size="sm"
                            disabled={templates.current_page <= 1}
                            onClick={() =>
                                goTo({ page: String(templates.current_page - 1) })
                            }
                        >
                            <ChevronLeft aria-hidden="true" className="size-4" />
                            Sebelumnya
                        </Button>
                        <p aria-live="polite" className="text-xs text-ink-muted">
                            Halaman {templates.current_page} dari {templates.last_page}
                        </p>
                        <Button
                            variant="outline"
                            size="sm"
                            disabled={templates.current_page >= templates.last_page}
                            onClick={() =>
                                goTo({ page: String(templates.current_page + 1) })
                            }
                        >
                            Berikutnya
                            <ChevronRight aria-hidden="true" className="size-4" />
                        </Button>
                    </nav>
                )}
            </div>

            <TemplateDialog
                key={editing?.id ?? 'new'}
                open={templateDialogOpen}
                onOpenChange={setTemplateDialogOpen}
                editing={editing}
                employees={employees}
                divisions={divisions}
            />
            <AdhocDialog
                open={adhocDialogOpen}
                onOpenChange={setAdhocDialogOpen}
                employees={employees}
            />
        </>
    );
}

DailyWorkTemplates.layout = (props: PageProps) => ({
    breadcrumbs: [
        {
            title: 'Daily Work',
            href: props.activeTenant
                ? dailyWorkIndex({ tenant: props.activeTenant }).url
                : undefined,
        },
        { title: 'Template' },
    ],
    title: 'Template Daily Work',
    description: 'Tugas rutin per karyawan/divisi dan tugas tambahan ad-hoc',
});
