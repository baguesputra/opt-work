import type { InertiaConfig } from '@inertiajs/core';
import { Head, Link, router, useForm } from '@inertiajs/react';
import {
    AlertTriangle,
    ArrowLeft,
    ArrowUpRight,
    CalendarDays,
    CalendarOff,
    Check,
    CheckCheck,
    ChevronLeft,
    ChevronRight,
    Clock,
    Download,
    ListChecks,
    MapPin,
    Plus,
    Search,
    ShieldCheck,
    UserRound,
    Users,
    X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
    DailyWorkDetailDialog,
    type DailyWorkListItem,
    DailyWorkPhotoThumbnails,
    DailyWorkSourceBadge,
    DailyWorkStatusBadge,
} from '@/components/daily-work/daily-work-detail-dialog';
import {
    type DepartmentOption,
    type EscalatableDailyWork,
    EscalateToWoDialog,
} from '@/components/daily-work/escalate-to-wo-dialog';
import { ImageLightbox, type LightboxImage } from '@/components/enterprise/image-lightbox';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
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
    EXCUSE_PRESETS,
    formatDateId,
    formatTimeShort,
    shiftDateLocal,
} from '@/lib/daily-work-date';
import { useRequiredTenant } from '@/lib/tenant';
import { cn } from '@/lib/utils';
import {
    bulkVerify,
    excuse,
    index as dailyWorkIndex,
    reject,
    team,
    templates as templatesRoute,
    verify,
} from '@/routes/daily-work';
import { excuseDay } from '@/routes/daily-work/team';
import { show as workOrdersShow } from '@/routes/work-orders';

type DailyWorkItem = DailyWorkListItem;

type VerificationEntry = DailyWorkItem & {
    employee_id: string;
    employee_name: string;
    department_id: string | null;
    department_name: string | null;
    division_name: string | null;
};

type EmployeeSummary = {
    employee_id: string;
    nama_employee: string;
    department_name: string | null;
    division_name: string | null;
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

type FilterOption = { id: string; name: string };

type OverviewProps = InertiaConfig['sharedPageProps'] & {
    mode: 'overview';
    tab: 'summary' | 'verification';
    date: string;
    today: string;
    teamStats: {
        employees_count: number;
        total: number;
        completed: number;
        submitted: number;
        in_progress: number;
        pending: number;
        rejected: number;
        excused: number;
        effective_total: number;
        completion_rate: number;
        pending_verifications: number;
        self_log_total: number;
        self_log_verified: number;
        self_log_submitted: number;
        verification_queue_total?: number;
    };
    employeeSummaries: EmployeeSummary[];
    verificationQueue: VerificationEntry[];
    departments: FilterOption[];
    divisions: FilterOption[];
    can_verify: boolean;
    can_manage: boolean;
    can_create_wo: boolean;
    active_departments: DepartmentOption[];
    filters: {
        search: string;
        department_id: string;
        division_id: string;
        verification_scope: 'all' | 'date';
    };
};

type DetailProps = InertiaConfig['sharedPageProps'] & {
    mode: 'detail';
    dailyWork: {
        current_page: number;
        last_page: number;
        total: number;
        from: number | null;
        to: number | null;
        data: DailyWorkItem[];
    };
    daySummary: {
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
    employee: {
        id: string;
        nama_employee: string;
        department_id: string | null;
        department_name: string | null;
        division_name: string | null;
    };
    date: string;
    today: string;
    can_verify: boolean;
    can_manage: boolean;
    can_create_wo: boolean;
    active_departments: DepartmentOption[];
    filters: {
        search: string;
        status: string;
    };
};

type PageProps = OverviewProps | DetailProps;

function RejectDialog({
    target,
    open,
    onOpenChange,
}: {
    target: { id: string; title: string; employee_name?: string } | null;
    open: boolean;
    onOpenChange: (open: boolean) => void;
}) {
    const tenant = useRequiredTenant('daily-work.team');
    const form = useForm({ rejection_reason: '' });

    useEffect(() => {
        if (open) {
            form.setData('rejection_reason', '');
            form.clearErrors();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, target?.id]);

    if (!target) {
        return null;
    }

    const submit = (event: React.FormEvent) => {
        event.preventDefault();
        form.post(reject.url({ tenant, dailyWork: target.id }), {
            preserveScroll: true,
            onSuccess: () => onOpenChange(false),
        });
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>Tolak & Minta Revisi</DialogTitle>
                    <DialogDescription>
                        {target.title}
                        {target.employee_name ? ` — ${target.employee_name}` : ''}
                    </DialogDescription>
                </DialogHeader>
                <form onSubmit={submit} className="flex flex-col gap-4">
                    <div className="flex flex-col gap-1.5">
                        <Label htmlFor="reject-reason">Alasan Revisi (Wajib)</Label>
                        <Textarea
                            id="reject-reason"
                            rows={3}
                            required
                            placeholder="Mis. Foto terlalu buram / area koridor selatan belum dicek…"
                            value={form.data.rejection_reason}
                            onChange={(event) =>
                                form.setData('rejection_reason', event.target.value)
                            }
                        />
                        {form.errors.rejection_reason && (
                            <p className="text-xs text-danger">{form.errors.rejection_reason}</p>
                        )}
                    </div>
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                            Batal
                        </Button>
                        <Button type="submit" variant="destructive" disabled={form.processing}>
                            Kirim Revisi
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

function ExcuseDialog({
    target,
    date,
    open,
    onOpenChange,
}: {
    target:
        | { mode: 'day'; employee_id: string; employee_name: string }
        | { mode: 'item'; id: string; title: string }
        | null;
    date: string;
    open: boolean;
    onOpenChange: (open: boolean) => void;
}) {
    const tenant = useRequiredTenant('daily-work.team');
    const [reason, setReason] = useState<string>(EXCUSE_PRESETS[0]);
    const [processing, setProcessing] = useState(false);

    useEffect(() => {
        if (open) {
            setReason(EXCUSE_PRESETS[0]);
        }
    }, [open]);

    if (!target) {
        return null;
    }

    const handleSubmit = (event: React.FormEvent) => {
        event.preventDefault();
        setProcessing(true);

        if (target.mode === 'day') {
            router.post(
                excuseDay.url({ tenant }),
                {
                    employee_id: target.employee_id,
                    work_date: date,
                    excuse_reason: reason,
                },
                {
                    preserveScroll: true,
                    onSuccess: () => onOpenChange(false),
                    onFinish: () => setProcessing(false),
                },
            );
        } else {
            router.post(
                excuse.url({ tenant, dailyWork: target.id }),
                { excuse_reason: reason },
                {
                    preserveScroll: true,
                    onSuccess: () => onOpenChange(false),
                    onFinish: () => setProcessing(false),
                },
            );
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>
                        {target.mode === 'day'
                            ? `Kecualikan Tugas Sehari — ${target.employee_name}`
                            : 'Kecualikan Tugas dari KPI'}
                    </DialogTitle>
                    <DialogDescription>
                        {target.mode === 'day'
                            ? `Tugas tanggal ${formatDateId(date)} yang belum selesai akan ditandai dikecualikan agar tidak memotong KPI.`
                            : target.title}
                    </DialogDescription>
                </DialogHeader>
                <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                    <div className="flex flex-wrap gap-1.5">
                        {EXCUSE_PRESETS.map((preset) => (
                            <Button
                                key={preset}
                                type="button"
                                size="sm"
                                variant={reason === preset ? 'default' : 'outline'}
                                onClick={() => setReason(preset)}
                            >
                                {preset}
                            </Button>
                        ))}
                    </div>
                    <div className="flex flex-col gap-1.5">
                        <Label htmlFor="excuse-reason">Keterangan</Label>
                        <Input
                            id="excuse-reason"
                            required
                            value={reason}
                            onChange={(event) => setReason(event.target.value)}
                        />
                    </div>
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                            Batal
                        </Button>
                        <Button type="submit" disabled={processing || !reason.trim()}>
                            Simpan Pengecualian
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

function OverviewView(props: OverviewProps) {
    const tenant = useRequiredTenant('daily-work.team');
    const {
        tab,
        date,
        today,
        teamStats,
        employeeSummaries,
        verificationQueue,
        departments,
        divisions,
        can_verify,
        can_manage,
        can_create_wo,
        active_departments,
        filters,
    } = props;

    const [searchTerm, setSearchTerm] = useState(filters.search);
    const [appliedSearch, setAppliedSearch] = useState(filters.search);
    const [departmentId, setDepartmentId] = useState(filters.department_id);
    const [divisionId, setDivisionId] = useState(filters.division_id);
    const [selectedIds, setSelectedIds] = useState<string[]>([]);
    const [rejectTarget, setRejectTarget] = useState<{
        id: string;
        title: string;
        employee_name?: string;
    } | null>(null);
    const [excuseTarget, setExcuseTarget] = useState<{
        mode: 'day';
        employee_id: string;
        employee_name: string;
    } | null>(null);
    const [escalateTarget, setEscalateTarget] = useState<{
        item: EscalatableDailyWork;
        defaultDepartmentId: string | null;
    } | null>(null);
    const [detailItem, setDetailItem] = useState<VerificationEntry | null>(null);
    const [lightbox, setLightbox] = useState<{ images: LightboxImage[]; index: number } | null>(
        null,
    );
    const [busyId, setBusyId] = useState<string | null>(null);
    const [summaryFilter, setSummaryFilter] = useState<
        'all' | 'has_tasks' | 'needs_action' | 'completed' | 'no_schedule'
    >('all');
    const [summarySort, setSummarySort] = useState<'priority' | 'lowest_progress' | 'name_asc'>(
        'priority',
    );
    const [summaryPage, setSummaryPage] = useState(1);
    const skipFirstQuery = useRef(true);

    const SUMMARY_PAGE_SIZE = 25;

    const isNoSchedule = (emp: EmployeeSummary) => emp.total === 0 && emp.self_log_total === 0;
    const isNeedsAction = (emp: EmployeeSummary) =>
        emp.submitted > 0 ||
        emp.rejected > 0 ||
        emp.pending > 0 ||
        emp.in_progress > 0 ||
        emp.self_log_submitted > 0;
    const isFullyCompleted = (emp: EmployeeSummary) =>
        emp.total > 0 &&
        emp.effective_total > 0 &&
        emp.completed >= emp.effective_total &&
        emp.rejected === 0 &&
        emp.submitted === 0;

    const summaryCounts = useMemo(() => {
        let hasTasks = 0;
        let needsAction = 0;
        let completed = 0;
        let noSchedule = 0;

        for (const emp of employeeSummaries) {
            if (isNoSchedule(emp)) {
                noSchedule++;
            } else {
                hasTasks++;
                if (isNeedsAction(emp)) needsAction++;
                if (isFullyCompleted(emp)) completed++;
            }
        }

        return {
            all: employeeSummaries.length,
            has_tasks: hasTasks,
            needs_action: needsAction,
            completed,
            no_schedule: noSchedule,
        };
    }, [employeeSummaries]);

    const sortedSummaries = useMemo(() => {
        const filtered = employeeSummaries.filter((emp) => {
            switch (summaryFilter) {
                case 'has_tasks':
                    return !isNoSchedule(emp);
                case 'needs_action':
                    return isNeedsAction(emp);
                case 'completed':
                    return isFullyCompleted(emp);
                case 'no_schedule':
                    return isNoSchedule(emp);
                default:
                    return true;
            }
        });

        const getPriorityTier = (emp: EmployeeSummary): number => {
            if (emp.rejected > 0 || emp.submitted > 0 || emp.self_log_submitted > 0) return 0;
            if (!isNoSchedule(emp) && !isFullyCompleted(emp)) return 1;
            if (!isNoSchedule(emp)) return 2;
            return 3;
        };

        return [...filtered].sort((a, b) => {
            if (summarySort === 'name_asc') {
                return a.nama_employee.localeCompare(b.nama_employee, 'id');
            }

            if (summarySort === 'lowest_progress') {
                const aHas = a.total > 0 ? 0 : 1;
                const bHas = b.total > 0 ? 0 : 1;
                if (aHas !== bHas) return aHas - bHas;
                if (aHas === 0 && a.completion_rate !== b.completion_rate) {
                    return a.completion_rate - b.completion_rate;
                }
                return a.nama_employee.localeCompare(b.nama_employee, 'id');
            }

            const tierA = getPriorityTier(a);
            const tierB = getPriorityTier(b);
            if (tierA !== tierB) return tierA - tierB;

            if (tierA === 0) {
                const weightA = a.rejected * 2 + a.submitted + a.self_log_submitted;
                const weightB = b.rejected * 2 + b.submitted + b.self_log_submitted;
                if (weightA !== weightB) return weightB - weightA;
                if (a.completion_rate !== b.completion_rate) {
                    return a.completion_rate - b.completion_rate;
                }
            } else if (tierA === 1 && a.completion_rate !== b.completion_rate) {
                return a.completion_rate - b.completion_rate;
            }

            return a.nama_employee.localeCompare(b.nama_employee, 'id');
        });
    }, [employeeSummaries, summaryFilter, summarySort]);

    const totalSummaryPages = Math.max(1, Math.ceil(sortedSummaries.length / SUMMARY_PAGE_SIZE));
    const currentSummaryPage = Math.min(summaryPage, totalSummaryPages);
    const pagedSummaries = useMemo(() => {
        const start = (currentSummaryPage - 1) * SUMMARY_PAGE_SIZE;
        return sortedSummaries.slice(start, start + SUMMARY_PAGE_SIZE);
    }, [sortedSummaries, currentSummaryPage]);
    const summaryFrom =
        sortedSummaries.length === 0 ? 0 : (currentSummaryPage - 1) * SUMMARY_PAGE_SIZE + 1;
    const summaryTo = Math.min(
        currentSummaryPage * SUMMARY_PAGE_SIZE,
        sortedSummaries.length,
    );

    useEffect(() => {
        setSummaryPage(1);
    }, [summaryFilter, summarySort, employeeSummaries]);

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

    useEffect(() => {
        setSearchTerm(filters.search);
        setAppliedSearch(filters.search);
        setDepartmentId(filters.department_id);
        setDivisionId(filters.division_id);
    }, [filters.search, filters.department_id, filters.division_id]);

    useEffect(() => {
        const timer = setTimeout(() => setAppliedSearch(searchTerm), 300);
        return () => clearTimeout(timer);
    }, [searchTerm]);

    useEffect(() => {
        setSelectedIds((prev) =>
            prev.filter((id) => verificationQueue.some((entry) => entry.id === id)),
        );
    }, [verificationQueue]);

    const goTo = (overrides: Record<string, string | undefined> = {}) => {
        router.get(
            team.url({ tenant }),
            {
                tab,
                date: date !== today ? date : undefined,
                search: appliedSearch || undefined,
                department_id: departmentId !== 'all' ? departmentId : undefined,
                division_id: divisionId !== 'all' ? divisionId : undefined,
                verification_scope:
                    filters.verification_scope !== 'all' ? filters.verification_scope : undefined,
                ...overrides,
            },
            { preserveState: true, preserveScroll: true },
        );
    };

    useEffect(() => {
        if (skipFirstQuery.current) {
            skipFirstQuery.current = false;
            return;
        }
        if (
            appliedSearch === filters.search &&
            departmentId === filters.department_id &&
            divisionId === filters.division_id
        ) {
            return;
        }
        router.get(
            team.url({ tenant }),
            {
                tab,
                date: date !== today ? date : undefined,
                search: appliedSearch || undefined,
                department_id: departmentId !== 'all' ? departmentId : undefined,
                division_id: divisionId !== 'all' ? divisionId : undefined,
                verification_scope:
                    filters.verification_scope !== 'all' ? filters.verification_scope : undefined,
            },
            { preserveState: true, preserveScroll: true, replace: true },
        );
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [appliedSearch, departmentId, divisionId]);

    const handleVerifyOne = (id: string) => {
        setBusyId(id);
        router.post(
            verify.url({ tenant, dailyWork: id }),
            {},
            { preserveScroll: true, onFinish: () => setBusyId(null) },
        );
    };

    const handleBulkVerify = (ids: string[]) => {
        if (ids.length === 0) {
            return;
        }
        setBusyId('bulk');
        router.post(
            bulkVerify.url({ tenant }),
            { ids },
            {
                preserveScroll: true,
                onSuccess: () => setSelectedIds([]),
                onFinish: () => setBusyId(null),
            },
        );
    };

    const allQueueIds = verificationQueue.map((item) => item.id);
    const allSelected =
        allQueueIds.length > 0 && allQueueIds.every((id) => selectedIds.includes(id));

    return (
        <>
            <Head title="Pantau Tim Daily Work" />

            <div className="flex flex-col gap-4">
                {/* Date navigation + quick links */}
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

                    {can_manage && (
                        <Button asChild variant="outline" size="sm">
                            <Link href={templatesRoute({ tenant })}>
                                <ListChecks aria-hidden="true" className="size-4" />
                                Kelola Template & Ad-hoc
                            </Link>
                        </Button>
                    )}
                </div>

                {/* Unified Enterprise Card */}
                <div className="overflow-hidden rounded-xl border border-border bg-card shadow-card">
                    {/* Tab Bar + Inline KPI Summary Chips */}
                    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-border px-3">
                        <nav
                            aria-label="Tab Pantau Tim"
                            className="flex items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                        >
                            <button
                                type="button"
                                onClick={() => goTo({ tab: 'summary' })}
                                aria-current={tab === 'summary' ? 'page' : undefined}
                                className={cn(
                                    'relative inline-flex shrink-0 cursor-pointer items-center gap-1.5 px-3 py-2.5 text-xs whitespace-nowrap transition-colors',
                                    tab === 'summary'
                                        ? 'font-semibold text-ink'
                                        : 'font-medium text-ink-muted hover:text-ink',
                                )}
                            >
                                <Users
                                    aria-hidden="true"
                                    className={cn(
                                        'size-3.5 shrink-0',
                                        tab === 'summary' ? 'text-brand' : 'text-ink-subtle',
                                    )}
                                />
                                <span>Ringkasan Tim</span>
                                <span className="rounded-full bg-surface-sunken px-1.5 py-0.5 font-mono text-[10px] leading-none font-semibold text-ink-muted tabular-nums">
                                    {teamStats.employees_count}
                                </span>
                                {tab === 'summary' && (
                                    <span
                                        aria-hidden="true"
                                        className="absolute inset-x-0 -bottom-px h-[2.5px] bg-brand"
                                    />
                                )}
                            </button>

                            <button
                                type="button"
                                onClick={() => goTo({ tab: 'verification' })}
                                aria-current={tab === 'verification' ? 'page' : undefined}
                                className={cn(
                                    'relative inline-flex shrink-0 cursor-pointer items-center gap-1.5 px-3 py-2.5 text-xs whitespace-nowrap transition-colors',
                                    tab === 'verification'
                                        ? 'font-semibold text-ink'
                                        : 'font-medium text-ink-muted hover:text-ink',
                                )}
                            >
                                <ShieldCheck
                                    aria-hidden="true"
                                    className={cn(
                                        'size-3.5 shrink-0',
                                        tab === 'verification' ? 'text-brand' : 'text-ink-subtle',
                                    )}
                                />
                                <span>Antrean Verifikasi</span>
                                {teamStats.pending_verifications > 0 && (
                                    <span className="rounded-full bg-amber-500/20 px-1.5 py-0.5 font-mono text-[10px] leading-none font-bold text-amber-700 tabular-nums dark:text-amber-300">
                                        {teamStats.pending_verifications}
                                    </span>
                                )}
                                {tab === 'verification' && (
                                    <span
                                        aria-hidden="true"
                                        className="absolute inset-x-0 -bottom-px h-[2.5px] bg-brand"
                                    />
                                )}
                            </button>
                        </nav>

                        <div className="flex flex-wrap items-center gap-1.5 py-1.5 text-[11px] text-ink-muted">
                            <span className="inline-flex items-center gap-1 rounded-md border border-border bg-surface-raised px-2 py-0.5 text-ink">
                                SOP
                                <strong className="font-mono font-bold tabular-nums">
                                    {teamStats.completion_rate}%
                                </strong>
                                <span className="font-mono text-[10px] text-ink-subtle tabular-nums">
                                    ({teamStats.completed}/{teamStats.effective_total})
                                </span>
                            </span>
                            {teamStats.self_log_total > 0 && (
                                <span className="inline-flex items-center gap-1 rounded-md border border-violet-500/25 bg-violet-500/10 px-2 py-0.5 text-violet-700 dark:text-violet-300">
                                    +Mandiri
                                    <strong className="font-mono font-bold tabular-nums">
                                        {teamStats.self_log_verified}/{teamStats.self_log_total}
                                    </strong>
                                </span>
                            )}
                            {teamStats.rejected > 0 && (
                                <span className="inline-flex items-center gap-1 rounded-md border border-danger/25 bg-danger-subtle px-2 py-0.5 text-danger">
                                    Revisi
                                    <strong className="font-mono font-bold tabular-nums">
                                        {teamStats.rejected}
                                    </strong>
                                </span>
                            )}
                            {teamStats.excused > 0 && (
                                <span className="inline-flex items-center gap-1 rounded-md border border-border bg-surface-sunken px-2 py-0.5 text-ink-muted">
                                    Libur/Cuti
                                    <strong className="font-mono font-bold tabular-nums">
                                        {teamStats.excused}
                                    </strong>
                                </span>
                            )}
                        </div>
                    </div>

                    {/* Integrated Filter Toolbar */}
                    <div className="space-y-2 border-b border-border bg-surface-raised/40 px-3 py-2">
                        {tab === 'summary' && (
                            <div
                                className="flex flex-wrap items-center gap-1"
                                role="tablist"
                                aria-label="Filter kondisi karyawan"
                            >
                                {(
                                    [
                                        { key: 'all', label: 'Semua', count: summaryCounts.all },
                                        {
                                            key: 'has_tasks',
                                            label: 'Ada Tugas',
                                            count: summaryCounts.has_tasks,
                                        },
                                        {
                                            key: 'needs_action',
                                            label: 'Perlu Aksi',
                                            count: summaryCounts.needs_action,
                                        },
                                        {
                                            key: 'completed',
                                            label: 'Selesai',
                                            count: summaryCounts.completed,
                                        },
                                        {
                                            key: 'no_schedule',
                                            label: 'Tanpa Jadwal',
                                            count: summaryCounts.no_schedule,
                                        },
                                    ] as const
                                ).map((pill) => {
                                    const active = summaryFilter === pill.key;
                                    return (
                                        <button
                                            key={pill.key}
                                            type="button"
                                            role="tab"
                                            aria-selected={active}
                                            onClick={() => setSummaryFilter(pill.key)}
                                            className={cn(
                                                'inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                                                active
                                                    ? 'bg-brand text-brand-foreground shadow-2xs'
                                                    : 'text-ink-muted hover:bg-surface-sunken hover:text-ink',
                                            )}
                                        >
                                            <span>{pill.label}</span>
                                            <span
                                                className={cn(
                                                    'font-mono text-[10px] tabular-nums',
                                                    active
                                                        ? 'text-brand-foreground/85'
                                                        : 'text-ink-subtle',
                                                )}
                                            >
                                                {pill.count}
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-1 flex-wrap items-center gap-2">
                                <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
                                    <Search
                                        aria-hidden="true"
                                        className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-ink-subtle"
                                    />
                                    <Input
                                        type="search"
                                        aria-label={
                                            tab === 'verification'
                                                ? 'Cari karyawan atau judul tugas'
                                                : 'Cari karyawan'
                                        }
                                        placeholder={
                                            tab === 'verification'
                                                ? 'Cari karyawan atau judul tugas…'
                                                : 'Cari nama karyawan…'
                                        }
                                        value={searchTerm}
                                        onChange={(event) => setSearchTerm(event.target.value)}
                                        className="h-8 bg-card pl-8 text-xs"
                                    />
                                </div>
                                {departments.length > 1 && (
                                    <Select
                                        value={departmentId}
                                        onValueChange={(nextDept) => {
                                            setDepartmentId(nextDept);
                                            if (divisionId !== 'all') {
                                                setDivisionId('all');
                                            }
                                        }}
                                    >
                                        <SelectTrigger
                                            aria-label="Filter departemen"
                                            className="h-8 bg-card text-xs sm:w-48"
                                        >
                                            <SelectValue placeholder="Semua departemen" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="all">Semua departemen</SelectItem>
                                            {departments.map((dept) => (
                                                <SelectItem key={dept.id} value={dept.id}>
                                                    {dept.name}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                )}
                                {divisions.length > 0 && (
                                    <Select value={divisionId} onValueChange={setDivisionId}>
                                        <SelectTrigger
                                            aria-label="Filter divisi"
                                            className="h-8 bg-card text-xs sm:w-44"
                                        >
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
                                {tab === 'verification' && (
                                    <Select
                                        value={filters.verification_scope}
                                        onValueChange={(value) =>
                                            goTo({
                                                tab: 'verification',
                                                verification_scope: value,
                                            })
                                        }
                                    >
                                        <SelectTrigger className="h-8 bg-card text-xs sm:w-48">
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="all">
                                                Semua tanggal pending
                                            </SelectItem>
                                            <SelectItem value="date">
                                                Hanya tanggal terpilih
                                            </SelectItem>
                                        </SelectContent>
                                    </Select>
                                )}
                            </div>

                            {tab === 'summary' ? (
                                <div className="flex flex-wrap items-center gap-1.5">
                                    <Select
                                        value={summarySort}
                                        onValueChange={(val) =>
                                            setSummarySort(
                                                val as 'priority' | 'lowest_progress' | 'name_asc',
                                            )
                                        }
                                    >
                                        <SelectTrigger
                                            aria-label="Urutkan daftar karyawan"
                                            className="h-8 bg-card text-xs sm:w-44"
                                        >
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="priority">Urut: Prioritas</SelectItem>
                                            <SelectItem value="lowest_progress">
                                                Urut: Progres Terendah
                                            </SelectItem>
                                            <SelectItem value="name_asc">Urut: Nama A–Z</SelectItem>
                                        </SelectContent>
                                    </Select>
                                    <Button
                                        asChild
                                        variant="outline"
                                        size="sm"
                                        className="h-8 bg-card px-2.5 text-xs"
                                    >
                                        <a
                                            href={`/${tenant}/daily-work/team/export?${new URLSearchParams({
                                                date,
                                                ...(departmentId !== 'all'
                                                    ? { department_id: departmentId }
                                                    : {}),
                                                ...(divisionId !== 'all'
                                                    ? { division_id: divisionId }
                                                    : {}),
                                                ...(searchTerm.trim()
                                                    ? { search: searchTerm.trim() }
                                                    : {}),
                                            }).toString()}`}
                                            download
                                        >
                                            <Download aria-hidden="true" className="size-3.5" />
                                            Export CSV
                                        </a>
                                    </Button>
                                </div>
                            ) : (
                                can_verify &&
                                verificationQueue.length > 0 && (
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        <label className="flex items-center gap-1.5 pr-1 text-xs font-medium text-ink md:hidden">
                                            <Checkbox
                                                checked={allSelected}
                                                onCheckedChange={(checked) =>
                                                    setSelectedIds(checked ? allQueueIds : [])
                                                }
                                            />
                                            Semua
                                        </label>
                                        {selectedIds.length > 0 && (
                                            <Button
                                                size="sm"
                                                className="h-8 text-xs"
                                                disabled={busyId === 'bulk'}
                                                onClick={() => handleBulkVerify(selectedIds)}
                                            >
                                                <CheckCheck
                                                    aria-hidden="true"
                                                    className="size-3.5"
                                                />
                                                Setujui Terpilih ({selectedIds.length})
                                            </Button>
                                        )}
                                        <Button
                                            size="sm"
                                            variant="outline"
                                            className="h-8 bg-card text-xs"
                                            disabled={busyId === 'bulk'}
                                            onClick={() => handleBulkVerify(allQueueIds)}
                                        >
                                            Setujui Semua ({allQueueIds.length})
                                        </Button>
                                    </div>
                                )
                            )}
                        </div>
                    </div>

                    {/* Tab Content: Ringkasan Tim */}
                    {tab === 'summary' &&
                        (pagedSummaries.length > 0 ? (
                            <>
                                {/* Desktop Dense Table */}
                                <div className="hidden md:block">
                                    <Table>
                                        <TableHeader>
                                            <TableRow className="bg-surface-raised/60 hover:bg-surface-raised/60">
                                                <TableHead className="min-w-[210px]">
                                                    Karyawan &amp; Unit
                                                </TableHead>
                                                <TableHead className="w-[195px]">
                                                    Progres SOP
                                                </TableHead>
                                                <TableHead className="min-w-[200px]">
                                                    Rincian Status
                                                </TableHead>
                                                <TableHead className="w-[185px] text-right">
                                                    Aksi
                                                </TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {pagedSummaries.map((emp) => {
                                                const detailUrl = team(
                                                    { tenant },
                                                    {
                                                        query: {
                                                            employee: emp.employee_id,
                                                            date,
                                                        },
                                                    },
                                                ).url;
                                                const noSchedule = isNoSchedule(emp);
                                                const fullyDone = isFullyCompleted(emp);

                                                return (
                                                    <TableRow
                                                        key={emp.employee_id}
                                                        onClick={() => router.visit(detailUrl)}
                                                        className={cn(
                                                            'cursor-pointer transition-colors hover:bg-surface-raised/60',
                                                            emp.rejected > 0
                                                                ? 'border-l-2 border-l-danger bg-red-500/[0.02]'
                                                                : emp.submitted > 0
                                                                  ? 'border-l-2 border-l-warning bg-amber-500/[0.02]'
                                                                  : null,
                                                        )}
                                                    >
                                                        <TableCell className="max-w-[260px] py-2 align-middle">
                                                            <p className="truncate text-sm font-medium text-ink">
                                                                {emp.nama_employee}
                                                            </p>
                                                            <p className="truncate text-[11px] text-ink-muted">
                                                                {[
                                                                    emp.department_name,
                                                                    emp.division_name
                                                                        ? `Div. ${emp.division_name}`
                                                                        : null,
                                                                ]
                                                                    .filter(Boolean)
                                                                    .join(' · ') || '—'}
                                                            </p>
                                                        </TableCell>

                                                        <TableCell className="py-2 align-middle">
                                                            {emp.total > 0 &&
                                                            emp.effective_total > 0 ? (
                                                                <div className="space-y-0.5">
                                                                    <div className="flex items-center gap-2">
                                                                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-sunken">
                                                                            <div
                                                                                className={cn(
                                                                                    'h-full rounded-full transition-all',
                                                                                    emp.completion_rate >=
                                                                                        90
                                                                                        ? 'bg-emerald-500'
                                                                                        : emp.completion_rate >=
                                                                                            50
                                                                                          ? 'bg-blue-500'
                                                                                          : 'bg-slate-400',
                                                                                )}
                                                                                style={{
                                                                                    width: `${emp.completion_rate}%`,
                                                                                }}
                                                                            />
                                                                        </div>
                                                                        <span className="w-9 text-right font-mono text-xs font-semibold tabular-nums">
                                                                            {emp.completion_rate}%
                                                                        </span>
                                                                    </div>
                                                                    <p className="text-[11px] text-ink-subtle tabular-nums">
                                                                        {emp.completed}/
                                                                        {emp.effective_total}{' '}
                                                                        selesai
                                                                    </p>
                                                                </div>
                                                            ) : emp.total > 0 && emp.excused > 0 ? (
                                                                <span className="text-xs text-ink-muted">
                                                                    Dikecualikan ({emp.excused}{' '}
                                                                    tugas)
                                                                </span>
                                                            ) : emp.self_log_total > 0 ? (
                                                                <span className="text-xs text-violet-700 dark:text-violet-300">
                                                                    Aktivitas mandiri (+
                                                                    {emp.self_log_total})
                                                                </span>
                                                            ) : (
                                                                <span className="text-xs text-ink-subtle">
                                                                    — Tidak ada jadwal
                                                                </span>
                                                            )}
                                                        </TableCell>

                                                        <TableCell className="py-2 align-middle">
                                                            {noSchedule ? (
                                                                <span className="text-xs text-ink-subtle">
                                                                    —
                                                                </span>
                                                            ) : (
                                                                <div className="flex flex-wrap gap-1 text-[11px]">
                                                                    {emp.rejected > 0 && (
                                                                        <Badge className="border-red-500/30 bg-red-500/10 px-1.5 py-0 text-[10px] text-red-700 dark:text-red-300">
                                                                            {emp.rejected} revisi
                                                                        </Badge>
                                                                    )}
                                                                    {emp.submitted > 0 && (
                                                                        <Badge className="border-amber-500/30 bg-amber-500/10 px-1.5 py-0 text-[10px] text-amber-700 dark:text-amber-300">
                                                                            {emp.submitted} tunggu
                                                                        </Badge>
                                                                    )}
                                                                    {emp.in_progress > 0 && (
                                                                        <Badge className="border-blue-500/25 bg-blue-500/10 px-1.5 py-0 text-[10px] text-blue-700 dark:text-blue-300">
                                                                            {emp.in_progress}{' '}
                                                                            proses
                                                                        </Badge>
                                                                    )}
                                                                    {emp.pending > 0 && (
                                                                        <Badge
                                                                            variant="outline"
                                                                            className="px-1.5 py-0 text-[10px]"
                                                                        >
                                                                            {emp.pending} belum
                                                                        </Badge>
                                                                    )}
                                                                    {emp.excused > 0 && (
                                                                        <Badge className="border-border bg-surface-sunken px-1.5 py-0 text-[10px] text-ink-muted">
                                                                            {emp.excused}{' '}
                                                                            libur/cuti
                                                                        </Badge>
                                                                    )}
                                                                    {emp.self_log_total > 0 && (
                                                                        <Badge className="border-violet-500/25 bg-violet-500/10 px-1.5 py-0 text-[10px] text-violet-700 dark:text-violet-300">
                                                                            +{emp.self_log_total}{' '}
                                                                            mandiri
                                                                        </Badge>
                                                                    )}
                                                                    {fullyDone &&
                                                                        emp.in_progress === 0 &&
                                                                        emp.pending === 0 &&
                                                                        emp.self_log_total ===
                                                                            0 && (
                                                                            <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                                                                                Selesai
                                                                            </span>
                                                                        )}
                                                                </div>
                                                            )}
                                                        </TableCell>

                                                        <TableCell
                                                            className="py-2 text-right align-middle"
                                                            onClick={(event) =>
                                                                event.stopPropagation()
                                                            }
                                                        >
                                                            <div className="inline-flex items-center justify-end gap-1">
                                                                {noSchedule ? (
                                                                    <>
                                                                        {can_manage && (
                                                                            <Button
                                                                                asChild
                                                                                variant="outline"
                                                                                size="sm"
                                                                                className="h-7.5 px-2 text-xs"
                                                                            >
                                                                                <Link
                                                                                    href={templatesRoute(
                                                                                        { tenant },
                                                                                        {
                                                                                            query: {
                                                                                                employee_id:
                                                                                                    emp.employee_id,
                                                                                            },
                                                                                        },
                                                                                    )}
                                                                                >
                                                                                    <Plus
                                                                                        aria-hidden="true"
                                                                                        className="size-3"
                                                                                    />
                                                                                    Template
                                                                                </Link>
                                                                            </Button>
                                                                        )}
                                                                        <Button
                                                                            asChild
                                                                            variant="ghost"
                                                                            size="sm"
                                                                            className="h-7.5 px-2 text-xs text-ink-muted"
                                                                        >
                                                                            <Link href={detailUrl}>
                                                                                Detail
                                                                            </Link>
                                                                        </Button>
                                                                    </>
                                                                ) : (
                                                                    <>
                                                                        {can_verify &&
                                                                            emp.total >
                                                                                emp.completed +
                                                                                    emp.excused && (
                                                                                <Button
                                                                                    type="button"
                                                                                    variant="ghost"
                                                                                    size="sm"
                                                                                    className="h-7.5 px-2 text-xs"
                                                                                    onClick={() =>
                                                                                        setExcuseTarget(
                                                                                            {
                                                                                                mode: 'day',
                                                                                                employee_id:
                                                                                                    emp.employee_id,
                                                                                                employee_name:
                                                                                                    emp.nama_employee,
                                                                                            },
                                                                                        )
                                                                                    }
                                                                                >
                                                                                    <CalendarOff
                                                                                        aria-hidden="true"
                                                                                        className="size-3.5"
                                                                                    />
                                                                                    Libur
                                                                                </Button>
                                                                            )}
                                                                        <Button
                                                                            asChild
                                                                            variant="outline"
                                                                            size="sm"
                                                                            className="h-7.5 px-2.5 text-xs"
                                                                        >
                                                                            <Link href={detailUrl}>
                                                                                Detail
                                                                            </Link>
                                                                        </Button>
                                                                    </>
                                                                )}
                                                            </div>
                                                        </TableCell>
                                                    </TableRow>
                                                );
                                            })}
                                        </TableBody>
                                    </Table>
                                </div>

                                {/* Mobile Compact List */}
                                <div className="divide-y divide-border md:hidden">
                                    {pagedSummaries.map((emp) => {
                                        const detailUrl = team(
                                            { tenant },
                                            {
                                                query: {
                                                    employee: emp.employee_id,
                                                    date,
                                                },
                                            },
                                        ).url;
                                        const noSchedule = isNoSchedule(emp);

                                        return (
                                            <div
                                                key={emp.employee_id}
                                                onClick={() => router.visit(detailUrl)}
                                                className={cn(
                                                    'flex cursor-pointer flex-col gap-1.5 px-3.5 py-2.5 transition-colors hover:bg-surface-raised/60',
                                                    emp.rejected > 0
                                                        ? 'border-l-2 border-l-danger bg-red-500/[0.02]'
                                                        : emp.submitted > 0
                                                          ? 'border-l-2 border-l-warning bg-amber-500/[0.02]'
                                                          : null,
                                                )}
                                            >
                                                <div className="flex items-start justify-between gap-2">
                                                    <div className="min-w-0">
                                                        <p className="truncate text-sm font-medium text-ink">
                                                            {emp.nama_employee}
                                                        </p>
                                                        <p className="truncate text-[11px] text-ink-muted">
                                                            {[
                                                                emp.department_name,
                                                                emp.division_name
                                                                    ? `Div. ${emp.division_name}`
                                                                    : null,
                                                            ]
                                                                .filter(Boolean)
                                                                .join(' · ') || '—'}
                                                        </p>
                                                    </div>
                                                    {emp.total > 0 && emp.effective_total > 0 ? (
                                                        <span className="shrink-0 font-mono text-xs font-bold text-ink tabular-nums">
                                                            {emp.completion_rate}%{' '}
                                                            <span className="font-normal text-ink-subtle">
                                                                ({emp.completed}/
                                                                {emp.effective_total})
                                                            </span>
                                                        </span>
                                                    ) : noSchedule ? (
                                                        <span className="shrink-0 text-[11px] text-ink-subtle">
                                                            Tanpa jadwal
                                                        </span>
                                                    ) : null}
                                                </div>

                                                {emp.total > 0 && emp.effective_total > 0 && (
                                                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-sunken">
                                                        <div
                                                            className={cn(
                                                                'h-full rounded-full',
                                                                emp.completion_rate >= 90
                                                                    ? 'bg-emerald-500'
                                                                    : emp.completion_rate >= 50
                                                                      ? 'bg-blue-500'
                                                                      : 'bg-slate-400',
                                                            )}
                                                            style={{
                                                                width: `${emp.completion_rate}%`,
                                                            }}
                                                        />
                                                    </div>
                                                )}

                                                <div
                                                    className="flex items-center justify-between gap-2"
                                                    onClick={(event) => event.stopPropagation()}
                                                >
                                                    <div className="flex flex-wrap gap-1">
                                                        {emp.rejected > 0 && (
                                                            <Badge className="border-red-500/30 bg-red-500/10 px-1.5 py-0 text-[10px] text-red-700 dark:text-red-300">
                                                                {emp.rejected} revisi
                                                            </Badge>
                                                        )}
                                                        {emp.submitted > 0 && (
                                                            <Badge className="border-amber-500/30 bg-amber-500/10 px-1.5 py-0 text-[10px] text-amber-700 dark:text-amber-300">
                                                                {emp.submitted} tunggu
                                                            </Badge>
                                                        )}
                                                        {emp.pending > 0 && (
                                                            <Badge
                                                                variant="outline"
                                                                className="px-1.5 py-0 text-[10px]"
                                                            >
                                                                {emp.pending} belum
                                                            </Badge>
                                                        )}
                                                        {emp.self_log_total > 0 && (
                                                            <Badge className="border-violet-500/25 bg-violet-500/10 px-1.5 py-0 text-[10px] text-violet-700 dark:text-violet-300">
                                                                +{emp.self_log_total} mandiri
                                                            </Badge>
                                                        )}
                                                    </div>
                                                    {noSchedule && can_manage ? (
                                                        <Button
                                                            asChild
                                                            variant="outline"
                                                            size="sm"
                                                            className="h-7 px-2 text-xs"
                                                        >
                                                            <Link
                                                                href={templatesRoute(
                                                                    { tenant },
                                                                    {
                                                                        query: {
                                                                            employee_id:
                                                                                emp.employee_id,
                                                                        },
                                                                    },
                                                                )}
                                                            >
                                                                <Plus
                                                                    aria-hidden="true"
                                                                    className="size-3"
                                                                />
                                                                Template
                                                            </Link>
                                                        </Button>
                                                    ) : (
                                                        <Button
                                                            asChild
                                                            variant="outline"
                                                            size="sm"
                                                            className="h-7 px-2 text-xs"
                                                        >
                                                            <Link href={detailUrl}>Detail</Link>
                                                        </Button>
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>

                                {/* Pagination Footer */}
                                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-surface-raised/40 px-3.5 py-2 text-xs text-ink-muted">
                                    <span className="tabular-nums">
                                        Menampilkan {summaryFrom}–{summaryTo} dari{' '}
                                        {sortedSummaries.length} karyawan
                                    </span>
                                    {totalSummaryPages > 1 && (
                                        <div className="flex items-center gap-1.5">
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                className="h-7 px-2 text-xs"
                                                disabled={currentSummaryPage <= 1}
                                                onClick={() =>
                                                    setSummaryPage((prev) => Math.max(1, prev - 1))
                                                }
                                            >
                                                <ChevronLeft
                                                    aria-hidden="true"
                                                    className="size-3.5"
                                                />
                                                Sebelumnya
                                            </Button>
                                            <span className="px-1 font-mono text-[11px] tabular-nums">
                                                {currentSummaryPage}/{totalSummaryPages}
                                            </span>
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                className="h-7 px-2 text-xs"
                                                disabled={currentSummaryPage >= totalSummaryPages}
                                                onClick={() =>
                                                    setSummaryPage((prev) =>
                                                        Math.min(totalSummaryPages, prev + 1),
                                                    )
                                                }
                                            >
                                                Berikutnya
                                                <ChevronRight
                                                    aria-hidden="true"
                                                    className="size-3.5"
                                                />
                                            </Button>
                                        </div>
                                    )}
                                </div>
                            </>
                        ) : (
                            <div className="px-6 py-10 text-center">
                                <Users
                                    aria-hidden="true"
                                    className="mx-auto size-7 text-ink-subtle"
                                />
                                <p className="mt-2 text-sm font-medium text-ink">
                                    {summaryFilter === 'all'
                                        ? 'Tidak ada karyawan dalam scope'
                                        : 'Tidak ada karyawan sesuai filter ini'}
                                </p>
                                <p className="mt-0.5 text-xs text-ink-muted">
                                    {summaryFilter === 'all'
                                        ? 'Sesuaikan filter departemen/divisi atau pastikan Anda tercatat sebagai penanggung jawab tim.'
                                        : 'Ubah pill filter kondisi di atas untuk melihat karyawan lain.'}
                                </p>
                            </div>
                        ))}

                    {/* Tab Content: Antrean Verifikasi */}
                    {tab === 'verification' && (
                        <>
                            {(filters.verification_scope === 'date' ||
                                (teamStats.verification_queue_total ?? verificationQueue.length) >
                                    verificationQueue.length) && (
                                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface-sunken/60 px-3.5 py-1.5 text-xs text-ink-muted">
                                    <span>
                                        {filters.verification_scope === 'date'
                                            ? `Menampilkan ${verificationQueue.length} dari ${teamStats.verification_queue_total ?? verificationQueue.length} antrean pada ${formatDateId(date)} (total ${teamStats.pending_verifications} lintas semua tanggal).`
                                            : `Menampilkan 100 antrean pertama dari total ${teamStats.verification_queue_total} antrean. Gunakan filter atau verifikasi batch saat ini untuk memuat sisanya.`}
                                    </span>
                                    {filters.verification_scope === 'date' &&
                                        teamStats.pending_verifications >
                                            (teamStats.verification_queue_total ??
                                                verificationQueue.length) && (
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    goTo({
                                                        tab: 'verification',
                                                        verification_scope: 'all',
                                                    })
                                                }
                                                className="font-medium text-brand hover:underline"
                                            >
                                                Lihat semua tanggal
                                            </button>
                                        )}
                                </div>
                            )}

                            {verificationQueue.length > 0 ? (
                                <>
                                    {/* Desktop Dense Table */}
                                    <div className="hidden md:block">
                                        <Table>
                                        <TableHeader>
                                            <TableRow className="bg-surface-raised/60 hover:bg-surface-raised/60">
                                                {can_verify && (
                                                    <TableHead className="w-10 pr-0">
                                                        <Checkbox
                                                            aria-label="Pilih semua antrean"
                                                            checked={allSelected}
                                                            onCheckedChange={(checked) =>
                                                                setSelectedIds(
                                                                    checked ? allQueueIds : [],
                                                                )
                                                            }
                                                        />
                                                    </TableHead>
                                                )}
                                                <TableHead className="w-[200px]">
                                                    Karyawan &amp; Unit
                                                </TableHead>
                                                <TableHead className="min-w-[260px]">
                                                    Tugas &amp; Catatan
                                                </TableHead>
                                                <TableHead className="w-[155px]">
                                                    Tanggal &amp; Waktu
                                                </TableHead>
                                                <TableHead className="w-[110px]">Bukti</TableHead>
                                                <TableHead className="w-[180px] text-right">
                                                    Aksi
                                                </TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {verificationQueue.map((item) => {
                                                const checked = selectedIds.includes(item.id);
                                                return (
                                                    <TableRow
                                                        key={item.id}
                                                        onClick={() => setDetailItem(item)}
                                                        className={cn(
                                                            'cursor-pointer transition-colors hover:bg-surface-raised/60',
                                                            checked && 'bg-brand-soft/40',
                                                        )}
                                                    >
                                                        {can_verify && (
                                                            <TableCell
                                                                className="py-2 pr-0 align-middle"
                                                                onClick={(event) =>
                                                                    event.stopPropagation()
                                                                }
                                                            >
                                                                <Checkbox
                                                                    aria-label={`Pilih ${item.title}`}
                                                                    checked={checked}
                                                                    onCheckedChange={(val) =>
                                                                        setSelectedIds((prev) =>
                                                                            val
                                                                                ? [...prev, item.id]
                                                                                : prev.filter(
                                                                                      (id) =>
                                                                                          id !==
                                                                                          item.id,
                                                                                  ),
                                                                        )
                                                                    }
                                                                />
                                                            </TableCell>
                                                        )}
                                                        <TableCell className="max-w-[220px] py-2 align-middle">
                                                            <p className="truncate text-sm font-medium text-ink">
                                                                {item.employee_name}
                                                            </p>
                                                            <p className="truncate text-[11px] text-ink-muted">
                                                                {[
                                                                    item.department_name,
                                                                    item.division_name
                                                                        ? `Div. ${item.division_name}`
                                                                        : null,
                                                                ]
                                                                    .filter(Boolean)
                                                                    .join(' · ') || '—'}
                                                            </p>
                                                        </TableCell>

                                                        <TableCell className="max-w-[360px] py-2 align-middle">
                                                            <div className="flex flex-col gap-0.5">
                                                                <div className="flex items-center gap-1.5">
                                                                    <DailyWorkSourceBadge
                                                                        source={item.source}
                                                                        className="shrink-0"
                                                                    />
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
                                                                                item
                                                                                    .escalated_work_order
                                                                                    .nomor_wo
                                                                            }
                                                                        </Link>
                                                                    )}
                                                                </div>
                                                                {(item.result_notes ||
                                                                    item.location) && (
                                                                    <p className="truncate text-xs text-ink-muted">
                                                                        {item.result_notes
                                                                            ? `"${item.result_notes}"`
                                                                            : ''}
                                                                        {item.result_notes &&
                                                                        item.location
                                                                            ? ' · '
                                                                            : ''}
                                                                        {item.location && (
                                                                            <span className="inline-flex items-center gap-0.5 text-ink-subtle">
                                                                                <MapPin
                                                                                    aria-hidden="true"
                                                                                    className="inline size-3"
                                                                                />
                                                                                {item.location}
                                                                            </span>
                                                                        )}
                                                                    </p>
                                                                )}
                                                            </div>
                                                        </TableCell>

                                                        <TableCell className="py-2 align-middle">
                                                            <div className="flex flex-col items-start gap-0.5 text-xs">
                                                                <span className="font-mono text-[11px] whitespace-nowrap text-ink tabular-nums">
                                                                    {item.work_date}
                                                                    {item.submitted_at
                                                                        ? ` · ${formatTimeShort(item.submitted_at)}`
                                                                        : ''}
                                                                </span>
                                                                {item.due_time &&
                                                                item.submitted_at ? (
                                                                    <span
                                                                        className={cn(
                                                                            'rounded px-1.5 py-0 text-[10px] font-semibold',
                                                                            item.is_late
                                                                                ? 'bg-red-500/10 text-red-700 dark:text-red-300'
                                                                                : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
                                                                        )}
                                                                    >
                                                                        {item.is_late
                                                                            ? `Lewat ${item.due_time}`
                                                                            : 'Tepat waktu'}
                                                                    </span>
                                                                ) : item.due_time ? (
                                                                    <span className="inline-flex items-center gap-0.5 text-[10px] text-ink-subtle">
                                                                        <Clock
                                                                            aria-hidden="true"
                                                                            className="size-2.5"
                                                                        />
                                                                        Target {item.due_time}
                                                                    </span>
                                                                ) : null}
                                                            </div>
                                                        </TableCell>

                                                        <TableCell className="py-2 align-middle">
                                                            <DailyWorkPhotoThumbnails
                                                                urls={item.attachments_urls}
                                                                title={item.title}
                                                                requirePhoto={item.require_photo}
                                                                isCompleted={false}
                                                                onOpenLightbox={openLightbox}
                                                            />
                                                        </TableCell>

                                                        <TableCell
                                                            className="py-2 text-right align-middle"
                                                            onClick={(event) =>
                                                                event.stopPropagation()
                                                            }
                                                        >
                                                            <div className="inline-flex items-center justify-end gap-1">
                                                                {can_verify && (
                                                                    <>
                                                                        <Button
                                                                            type="button"
                                                                            size="sm"
                                                                            disabled={
                                                                                busyId === item.id
                                                                            }
                                                                            onClick={() =>
                                                                                handleVerifyOne(
                                                                                    item.id,
                                                                                )
                                                                            }
                                                                            className="h-7.5 px-2 text-xs"
                                                                        >
                                                                            <Check
                                                                                aria-hidden="true"
                                                                                className="size-3.5"
                                                                            />
                                                                            Setujui
                                                                        </Button>
                                                                        <Button
                                                                            type="button"
                                                                            size="icon"
                                                                            variant="outline"
                                                                            title="Tolak / Revisi"
                                                                            aria-label={`Tolak ${item.title}`}
                                                                            disabled={
                                                                                busyId === item.id
                                                                            }
                                                                            onClick={() =>
                                                                                setRejectTarget({
                                                                                    id: item.id,
                                                                                    title: item.title,
                                                                                    employee_name:
                                                                                        item.employee_name,
                                                                                })
                                                                            }
                                                                            className="size-7.5"
                                                                        >
                                                                            <X
                                                                                aria-hidden="true"
                                                                                className="size-3.5 text-danger"
                                                                            />
                                                                        </Button>
                                                                    </>
                                                                )}
                                                                {can_create_wo &&
                                                                    !item.escalated_work_order && (
                                                                        <Button
                                                                            type="button"
                                                                            size="icon"
                                                                            variant="outline"
                                                                            title="Eskalasi ke Work Order"
                                                                            aria-label={`Eskalasi ${item.title} ke Work Order`}
                                                                            onClick={() =>
                                                                                setEscalateTarget({
                                                                                    item,
                                                                                    defaultDepartmentId:
                                                                                        item.department_id,
                                                                                })
                                                                            }
                                                                            className="size-7.5"
                                                                        >
                                                                            <ArrowUpRight
                                                                                aria-hidden="true"
                                                                                className="size-3.5"
                                                                            />
                                                                        </Button>
                                                                    )}
                                                            </div>
                                                        </TableCell>
                                                    </TableRow>
                                                );
                                            })}
                                        </TableBody>
                                    </Table>
                                </div>

                                {/* Mobile Compact List */}
                                <div className="divide-y divide-border md:hidden">
                                    {verificationQueue.map((item) => {
                                        const checked = selectedIds.includes(item.id);
                                        return (
                                            <div
                                                key={item.id}
                                                onClick={() => setDetailItem(item)}
                                                className={cn(
                                                    'flex cursor-pointer flex-col gap-2 px-3.5 py-2.5 transition-colors hover:bg-surface-raised/60',
                                                    checked && 'bg-brand-soft/40',
                                                )}
                                            >
                                                <div className="flex items-start gap-2.5">
                                                    {can_verify && (
                                                        <Checkbox
                                                            checked={checked}
                                                            className="mt-0.5"
                                                            onClick={(event) =>
                                                                event.stopPropagation()
                                                            }
                                                            onCheckedChange={(val) =>
                                                                setSelectedIds((prev) =>
                                                                    val
                                                                        ? [...prev, item.id]
                                                                        : prev.filter(
                                                                              (id) =>
                                                                                  id !== item.id,
                                                                          ),
                                                                )
                                                            }
                                                        />
                                                    )}
                                                    <div className="min-w-0 flex-1">
                                                        <div className="flex items-center justify-between gap-2">
                                                            <p className="truncate text-xs font-medium text-ink-muted">
                                                                {item.employee_name}
                                                            </p>
                                                            <span className="shrink-0 font-mono text-[10px] text-ink-subtle tabular-nums">
                                                                {item.work_date}
                                                                {item.submitted_at
                                                                    ? ` · ${formatTimeShort(item.submitted_at)}`
                                                                    : ''}
                                                            </span>
                                                        </div>
                                                        <p className="truncate text-sm font-medium text-ink">
                                                            {item.title}
                                                        </p>
                                                        {item.result_notes && (
                                                            <p className="truncate text-xs text-ink-muted">
                                                                "{item.result_notes}"
                                                            </p>
                                                        )}
                                                    </div>
                                                </div>

                                                <div
                                                    className="flex items-center justify-between gap-2"
                                                    onClick={(event) => event.stopPropagation()}
                                                >
                                                    <div className="flex items-center gap-1.5">
                                                        <DailyWorkPhotoThumbnails
                                                            urls={item.attachments_urls}
                                                            title={item.title}
                                                            requirePhoto={item.require_photo}
                                                            isCompleted={false}
                                                            onOpenLightbox={openLightbox}
                                                        />
                                                        {item.due_time && item.submitted_at && (
                                                            <span
                                                                className={cn(
                                                                    'rounded px-1.5 py-0.5 text-[10px] font-semibold',
                                                                    item.is_late
                                                                        ? 'bg-red-500/10 text-red-700 dark:text-red-300'
                                                                        : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
                                                                )}
                                                            >
                                                                {item.is_late
                                                                    ? `Lewat ${item.due_time}`
                                                                    : 'Tepat waktu'}
                                                            </span>
                                                        )}
                                                    </div>
                                                    {can_verify && (
                                                        <div className="flex items-center gap-1">
                                                            <Button
                                                                type="button"
                                                                size="sm"
                                                                variant="outline"
                                                                disabled={busyId === item.id}
                                                                onClick={() =>
                                                                    setRejectTarget({
                                                                        id: item.id,
                                                                        title: item.title,
                                                                        employee_name:
                                                                            item.employee_name,
                                                                    })
                                                                }
                                                                className="h-7 px-2 text-xs"
                                                            >
                                                                <X
                                                                    aria-hidden="true"
                                                                    className="size-3.5 text-danger"
                                                                />
                                                                Tolak
                                                            </Button>
                                                            <Button
                                                                type="button"
                                                                size="sm"
                                                                disabled={busyId === item.id}
                                                                onClick={() =>
                                                                    handleVerifyOne(item.id)
                                                                }
                                                                className="h-7 px-2 text-xs"
                                                            >
                                                                <Check
                                                                    aria-hidden="true"
                                                                    className="size-3.5"
                                                                />
                                                                Setujui
                                                            </Button>
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </>
                            ) : (
                                <div className="px-6 py-10 text-center">
                                    <ShieldCheck
                                        aria-hidden="true"
                                        className="mx-auto size-7 text-ink-subtle"
                                    />
                                    <p className="mt-2 text-sm font-medium text-ink">
                                        Antrean verifikasi kosong
                                    </p>
                                    <p className="mt-0.5 text-xs text-ink-muted">
                                        Semua tugas harian yang sudah diserahkan telah selesai
                                        ditinjau.
                                    </p>
                                </div>
                            )}
                        </>
                    )}
                </div>
            </div>

            <RejectDialog
                target={rejectTarget}
                open={rejectTarget !== null}
                onOpenChange={(open) => !open && setRejectTarget(null)}
            />

            <ExcuseDialog
                target={excuseTarget}
                date={date}
                open={excuseTarget !== null}
                onOpenChange={(open) => !open && setExcuseTarget(null)}
            />

            <EscalateToWoDialog
                item={escalateTarget?.item ?? null}
                open={escalateTarget !== null}
                onOpenChange={(open) => !open && setEscalateTarget(null)}
                departments={active_departments}
                defaultDepartmentId={escalateTarget?.defaultDepartmentId ?? null}
            />

            <DailyWorkDetailDialog
                item={detailItem}
                employee={
                    detailItem
                        ? {
                              name: detailItem.employee_name,
                              department_name: detailItem.department_name,
                              division_name: detailItem.division_name,
                          }
                        : null
                }
                open={detailItem !== null}
                onOpenChange={(open) => !open && setDetailItem(null)}
                onOpenLightbox={openLightbox}
                footer={
                    detailItem && (
                        <>
                            {can_create_wo && !detailItem.escalated_work_order && (
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    onClick={() => {
                                        const target = detailItem;
                                        setDetailItem(null);
                                        setEscalateTarget({
                                            item: target,
                                            defaultDepartmentId: target.department_id,
                                        });
                                    }}
                                >
                                    <ArrowUpRight aria-hidden="true" className="size-3.5" />
                                    Eskalasi ke WO
                                </Button>
                            )}
                            {can_verify && (
                                <>
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        disabled={busyId === detailItem.id}
                                        onClick={() => {
                                            const target = detailItem;
                                            setDetailItem(null);
                                            setRejectTarget({
                                                id: target.id,
                                                title: target.title,
                                                employee_name: target.employee_name,
                                            });
                                        }}
                                    >
                                        <X aria-hidden="true" className="size-3.5 text-danger" />
                                        Tolak / Revisi
                                    </Button>
                                    <Button
                                        type="button"
                                        size="sm"
                                        disabled={busyId === detailItem.id}
                                        onClick={() => {
                                            const targetId = detailItem.id;
                                            setDetailItem(null);
                                            handleVerifyOne(targetId);
                                        }}
                                    >
                                        <Check aria-hidden="true" className="size-3.5" />
                                        Setujui Selesai
                                    </Button>
                                </>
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

function DetailView(props: DetailProps) {
    const tenant = useRequiredTenant('daily-work.team');
    const {
        dailyWork,
        daySummary,
        employee,
        date,
        today,
        can_verify,
        can_create_wo,
        active_departments,
        filters,
    } = props;
    const [searchTerm, setSearchTerm] = useState(filters.search);
    const [statusFilter, setStatusFilter] = useState(filters.status);
    const [navigating, setNavigating] = useState(false);
    const [rejectTarget, setRejectTarget] = useState<{
        id: string;
        title: string;
        employee_name?: string;
    } | null>(null);
    const [excuseTarget, setExcuseTarget] = useState<
        | { mode: 'day'; employee_id: string; employee_name: string }
        | { mode: 'item'; id: string; title: string }
        | null
    >(null);
    const [escalateItem, setEscalateItem] = useState<EscalatableDailyWork | null>(null);
    const [detailItem, setDetailItem] = useState<DailyWorkItem | null>(null);
    const [lightbox, setLightbox] = useState<{ images: LightboxImage[]; index: number } | null>(
        null,
    );
    const [busyId, setBusyId] = useState<string | null>(null);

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

    const goTo = (overrides: Record<string, string | undefined> = {}) => {
        setNavigating(true);
        router.get(
            team.url({ tenant }),
            {
                employee: employee.id,
                search: searchTerm || undefined,
                status: statusFilter !== 'all' ? statusFilter : undefined,
                date,
                ...overrides,
            },
            {
                preserveState: true,
                preserveScroll: true,
                onStart: () => setNavigating(true),
                onFinish: () => setNavigating(false),
            },
        );
    };

    const handleVerifyOne = (id: string) => {
        setBusyId(id);
        router.post(
            verify.url({ tenant, dailyWork: id }),
            {},
            { preserveScroll: true, onFinish: () => setBusyId(null) },
        );
    };

    const hasItems = dailyWork.data.length > 0;

    return (
        <>
            <Head title={`Harian — ${employee.nama_employee}`} />

            <div className="flex flex-col gap-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                        <Button asChild variant="outline" size="sm">
                            <Link href={team({ tenant }, { query: { date } })}>
                                <ArrowLeft aria-hidden="true" className="size-4" />
                                Kembali ke Tim
                            </Link>
                        </Button>
                        <p className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                            <UserRound aria-hidden="true" className="size-4 text-ink-muted" />
                            {employee.nama_employee}
                            {employee.department_name && (
                                <span className="text-ink-muted">· {employee.department_name}</span>
                            )}
                            {employee.division_name && (
                                <span className="text-ink-subtle">· Div. {employee.division_name}</span>
                            )}
                        </p>
                    </div>

                    {can_verify && daySummary.total > daySummary.completed + daySummary.excused && (
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() =>
                                setExcuseTarget({
                                    mode: 'day',
                                    employee_id: employee.id,
                                    employee_name: employee.nama_employee,
                                })
                            }
                        >
                            <CalendarOff aria-hidden="true" className="size-4" />
                            Tandai Libur / Cuti Hari Ini
                        </Button>
                    )}
                </div>

                {/* Date nav + summary */}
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
                                onClick={() => goTo({ date: today })}
                            >
                                Hari ini
                            </Button>
                        )}
                    </div>

                    <p className="text-xs text-ink-muted">
                        <strong>{daySummary.completion_rate}%</strong> ({daySummary.completed}/
                        {daySummary.effective_total} selesai)
                    </p>
                </div>

                {/* Filter */}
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
                            onKeyDown={(event) => {
                                if (event.key === 'Enter') {
                                    goTo({ page: '1' });
                                }
                            }}
                            className="h-8.5 pl-9"
                        />
                    </div>
                    <Select
                        value={statusFilter}
                        onValueChange={(value) => {
                            setStatusFilter(value);
                            goTo({
                                status: value === 'all' ? undefined : value,
                                page: '1',
                            });
                        }}
                    >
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
                            {Array.from({ length: 5 }).map((_, idx) => (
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
                                        <TableHead className="w-[210px] text-right">Aksi</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {dailyWork.data.map((item) => {
                                        const isCompleted =
                                            item.status === 'verified' ||
                                            item.status === 'done' ||
                                            item.status === 'excused';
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
                                                <TableCell className="max-w-[360px] py-2 align-middle">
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
                                                                        <span className="max-w-[160px] truncate">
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

                                                <TableCell className="py-2 align-middle">
                                                    <div className="flex items-center gap-1.5">
                                                        <DailyWorkSourceBadge
                                                            source={item.source}
                                                        />
                                                        {item.due_time && (
                                                            <span className="font-mono text-[11px] font-medium text-ink tabular-nums">
                                                                {item.due_time}
                                                            </span>
                                                        )}
                                                    </div>
                                                </TableCell>

                                                <TableCell className="max-w-[220px] py-2 align-middle">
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

                                                <TableCell className="py-2 align-middle">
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
                                                    className="py-2 text-right align-middle"
                                                    onClick={(event) => event.stopPropagation()}
                                                >
                                                    <div className="inline-flex items-center justify-end gap-1">
                                                        {can_verify &&
                                                            item.status === 'submitted' && (
                                                                <>
                                                                    <Button
                                                                        type="button"
                                                                        size="sm"
                                                                        disabled={
                                                                            busyId === item.id
                                                                        }
                                                                        onClick={() =>
                                                                            handleVerifyOne(item.id)
                                                                        }
                                                                        className="h-7.5 px-2 text-xs"
                                                                    >
                                                                        <Check
                                                                            aria-hidden="true"
                                                                            className="size-3.5"
                                                                        />
                                                                        Setujui
                                                                    </Button>
                                                                    <Button
                                                                        type="button"
                                                                        size="icon"
                                                                        variant="outline"
                                                                        title="Tolak / Revisi"
                                                                        aria-label={`Tolak ${item.title}`}
                                                                        disabled={
                                                                            busyId === item.id
                                                                        }
                                                                        onClick={() =>
                                                                            setRejectTarget({
                                                                                id: item.id,
                                                                                title: item.title,
                                                                                employee_name:
                                                                                    employee.nama_employee,
                                                                            })
                                                                        }
                                                                        className="size-7.5"
                                                                    >
                                                                        <X
                                                                            aria-hidden="true"
                                                                            className="size-3.5 text-danger"
                                                                        />
                                                                    </Button>
                                                                </>
                                                            )}
                                                        {can_verify && !isCompleted && (
                                                            <Button
                                                                type="button"
                                                                size="icon"
                                                                variant="ghost"
                                                                title="Kecualikan dari KPI"
                                                                aria-label={`Kecualikan ${item.title}`}
                                                                onClick={() =>
                                                                    setExcuseTarget({
                                                                        mode: 'item',
                                                                        id: item.id,
                                                                        title: item.title,
                                                                    })
                                                                }
                                                                className="size-7.5"
                                                            >
                                                                <CalendarOff
                                                                    aria-hidden="true"
                                                                    className="size-3.5 text-ink-muted"
                                                                />
                                                            </Button>
                                                        )}
                                                        {can_create_wo &&
                                                            !item.escalated_work_order &&
                                                            item.status !== 'excused' && (
                                                                <Button
                                                                    type="button"
                                                                    size="icon"
                                                                    variant="outline"
                                                                    title="Eskalasi ke Work Order"
                                                                    aria-label={`Eskalasi ${item.title} ke Work Order`}
                                                                    onClick={() =>
                                                                        setEscalateItem({
                                                                            ...item,
                                                                            employee_name:
                                                                                employee.nama_employee,
                                                                        })
                                                                    }
                                                                    className="size-7.5"
                                                                >
                                                                    <ArrowUpRight
                                                                        aria-hidden="true"
                                                                        className="size-3.5"
                                                                    />
                                                                </Button>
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
                                const isCompleted =
                                    item.status === 'verified' ||
                                    item.status === 'done' ||
                                    item.status === 'excused';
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
                                                        <span className="truncate">
                                                            · {item.location}
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                            <DailyWorkStatusBadge status={item.status} />
                                        </div>

                                        {isRejected && item.rejection_reason && (
                                            <p className="truncate text-xs font-medium text-danger">
                                                Revisi: {item.rejection_reason}
                                            </p>
                                        )}

                                        <div
                                            className="flex items-center justify-between gap-2"
                                            onClick={(event) => event.stopPropagation()}
                                        >
                                            <DailyWorkPhotoThumbnails
                                                urls={item.attachments_urls}
                                                title={item.title}
                                                requirePhoto={item.require_photo}
                                                isCompleted={isCompleted}
                                                onOpenLightbox={openLightbox}
                                            />
                                            <div className="flex items-center gap-1">
                                                {can_verify && item.status === 'submitted' && (
                                                    <>
                                                        <Button
                                                            type="button"
                                                            size="sm"
                                                            variant="outline"
                                                            disabled={busyId === item.id}
                                                            onClick={() =>
                                                                setRejectTarget({
                                                                    id: item.id,
                                                                    title: item.title,
                                                                    employee_name:
                                                                        employee.nama_employee,
                                                                })
                                                            }
                                                            className="h-7 px-2 text-xs"
                                                        >
                                                            Tolak
                                                        </Button>
                                                        <Button
                                                            type="button"
                                                            size="sm"
                                                            disabled={busyId === item.id}
                                                            onClick={() => handleVerifyOne(item.id)}
                                                            className="h-7 px-2 text-xs"
                                                        >
                                                            Setujui
                                                        </Button>
                                                    </>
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
                        description="Template rutin aktif karyawan ini akan muncul otomatis pada hari yang cocok."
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

            <RejectDialog
                target={rejectTarget}
                open={rejectTarget !== null}
                onOpenChange={(open) => !open && setRejectTarget(null)}
            />

            <ExcuseDialog
                target={excuseTarget}
                date={date}
                open={excuseTarget !== null}
                onOpenChange={(open) => !open && setExcuseTarget(null)}
            />

            <EscalateToWoDialog
                item={escalateItem}
                open={escalateItem !== null}
                onOpenChange={(open) => !open && setEscalateItem(null)}
                departments={active_departments}
                defaultDepartmentId={employee.department_id}
            />

            <DailyWorkDetailDialog
                item={detailItem}
                employee={{
                    name: employee.nama_employee,
                    department_name: employee.department_name,
                    division_name: employee.division_name,
                }}
                open={detailItem !== null}
                onOpenChange={(open) => !open && setDetailItem(null)}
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
                                            setEscalateItem({
                                                ...target,
                                                employee_name: employee.nama_employee,
                                            });
                                        }}
                                    >
                                        <ArrowUpRight aria-hidden="true" className="size-3.5" />
                                        Eskalasi ke WO
                                    </Button>
                                )}
                            {can_verify &&
                                detailItem.status !== 'verified' &&
                                detailItem.status !== 'done' &&
                                detailItem.status !== 'excused' && (
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="ghost"
                                        onClick={() => {
                                            const target = detailItem;
                                            setDetailItem(null);
                                            setExcuseTarget({
                                                mode: 'item',
                                                id: target.id,
                                                title: target.title,
                                            });
                                        }}
                                    >
                                        <CalendarOff aria-hidden="true" className="size-3.5" />
                                        Kecualikan
                                    </Button>
                                )}
                            {can_verify && detailItem.status === 'submitted' && (
                                <>
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        disabled={busyId === detailItem.id}
                                        onClick={() => {
                                            const target = detailItem;
                                            setDetailItem(null);
                                            setRejectTarget({
                                                id: target.id,
                                                title: target.title,
                                                employee_name: employee.nama_employee,
                                            });
                                        }}
                                    >
                                        <X aria-hidden="true" className="size-3.5 text-danger" />
                                        Tolak
                                    </Button>
                                    <Button
                                        type="button"
                                        size="sm"
                                        disabled={busyId === detailItem.id}
                                        onClick={() => {
                                            const targetId = detailItem.id;
                                            setDetailItem(null);
                                            handleVerifyOne(targetId);
                                        }}
                                    >
                                        <Check aria-hidden="true" className="size-3.5" />
                                        Setujui
                                    </Button>
                                </>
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

export default function DailyWorkTeam(props: PageProps) {
    if (props.mode === 'detail') {
        return <DetailView {...props} />;
    }

    return <OverviewView {...props} />;
}

DailyWorkTeam.layout = (props: PageProps & InertiaConfig['sharedPageProps']) => ({
    breadcrumbs: [
        {
            title: 'Daily Work',
            href: props.activeTenant
                ? dailyWorkIndex({ tenant: props.activeTenant }).url
                : undefined,
        },
        ...(props.mode === 'detail'
            ? [
                  {
                      title: 'Pantau Tim',
                      href: props.activeTenant
                          ? team({ tenant: props.activeTenant }).url
                          : undefined,
                  },
                  { title: props.employee.nama_employee },
              ]
            : [{ title: 'Pantau Tim' }]),
    ],
    title:
        props.mode === 'detail'
            ? `Harian — ${props.employee.nama_employee}`
            : 'Pantau Tim & Verifikasi Daily Work',
    description:
        props.mode === 'detail'
            ? 'Rincian tugas harian karyawan beserta bukti dan verifikasi'
            : 'Rekap progres harian tim per divisi serta antrean verifikasi atasan',
});
