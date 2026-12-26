import { Link, router } from '@inertiajs/react';
import {
    AlertTriangle,
    ArrowRight,
    CalendarClock,
    CalendarDays,
    CheckCircle2,
    ChevronLeft,
    ChevronRight,
    Clock,
    Pause,
    Plus,
    ShieldAlert,
    User,
    X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { cn } from '@/lib/utils';
import { dashboard } from '@/routes';
import {
    assignPage as workOrdersAssignPage,
    create as workOrdersCreate,
    hodReview as workOrdersHodReview,
    index as workOrdersIndex,
    show as workOrdersShow,
    submitResults as workOrdersSubmitResults,
    verifyPage as workOrdersVerifyPage,
} from '@/routes/work-orders';

export type CalendarBucket = 'pending' | 'in_progress' | 'completed';

export type CalendarVisualTier =
    | 'completed'
    | 'open'
    | 'escalation_1'
    | 'escalation_2'
    | 'escalation_final';

export type CalendarWorkOrderEvent = {
    id: string;
    nomor_wo: string;
    title: string;
    location: string | null;
    category: 'accident' | 'owner' | 'normal';
    category_label: string;
    status: string;
    status_label: string;
    bucket: CalendarBucket;
    visual_tier?: CalendarVisualTier;
    escalation_level_label?: string | null;
    is_on_hold?: boolean;
    days_late?: number;
    is_urgent: boolean;
    calendar_date: string;
    scheduled_date: string | null;
    deadline_date: string | null;
    scheduled_time: string | null;
    department: { id: string; name: string; code: string } | null;
    assignees: { names: string[]; count: number };
    sla_state:
        | 'on_track'
        | 'due_soon'
        | 'overdue'
        | 'escalated'
        | 'scheduled'
        | 'completed'
        | 'none';
    sla_label: string;
    can_review: boolean;
    can_assign: boolean;
    can_verify: boolean;
    can_submit: boolean;
};

export type DashboardCalendarData = {
    month: string;
    today: string;
    events: CalendarWorkOrderEvent[];
    tier_labels?: {
        escalation_1?: string;
        escalation_2?: string;
        escalation_final?: string;
    };
    counts: {
        all: number;
        pending: number;
        in_progress: number;
        completed: number;
        urgent: number;
        open?: number;
        escalation_1?: number;
        escalation_2?: number;
        escalation_final?: number;
    };
};

type CalendarFilter = 'all' | CalendarVisualTier;

const WEEKDAYS_SHORT = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

function toLocalYmd(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');

    return `${year}-${month}-${day}`;
}

function parseLocalYmd(ymd: string): Date {
    const [y, m, d] = ymd.split('-').map(Number);

    return new Date(y, (m || 1) - 1, d || 1);
}

function shiftLocalYmd(ymd: string, deltaDays: number): string {
    const d = parseLocalYmd(ymd);
    d.setDate(d.getDate() + deltaDays);

    return toLocalYmd(d);
}

function formatMonthYear(year: number, monthIdx: number): string {
    return new Date(year, monthIdx, 1).toLocaleDateString('id-ID', {
        month: 'long',
        year: 'numeric',
    });
}

function formatRelativeDayLabel(ymd: string, todayYmd: string): string | null {
    const diff = Math.round(
        (parseLocalYmd(ymd).getTime() - parseLocalYmd(todayYmd).getTime()) /
            86400000,
    );

    if (diff === 0) return 'Hari ini';
    if (diff === 1) return 'Besok';
    if (diff === -1) return 'Kemarin';
    if (diff > 1 && diff <= 7) return `${diff} hari lagi`;
    if (diff < -1 && diff >= -7) return `${Math.abs(diff)} hari lalu`;

    return null;
}

function buildMonthCells(year: number, monthIdx: number): Date[] {
    const first = new Date(year, monthIdx, 1);
    const startOffset = (first.getDay() + 6) % 7; // Monday = 0
    const start = new Date(year, monthIdx, 1 - startOffset);

    const last = new Date(year, monthIdx + 1, 0);
    const totalDays = startOffset + last.getDate();
    const rowCount = Math.ceil(totalDays / 7);
    const cellCount = rowCount * 7;

    return Array.from(
        { length: cellCount },
        (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i),
    );
}

function resolveVisualTier(ev: CalendarWorkOrderEvent): CalendarVisualTier {
    if (ev.visual_tier) {
        return ev.visual_tier;
    }
    return ev.bucket === 'completed' ? 'completed' : 'open';
}

const VISUAL_TIER_SEVERITY: Record<CalendarVisualTier, number> = {
    escalation_final: 4,
    escalation_2: 3,
    escalation_1: 2,
    open: 1,
    completed: 0,
};

function eventChipStyle(ev: CalendarWorkOrderEvent): string {
    switch (resolveVisualTier(ev)) {
        case 'completed':
            return 'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-900/70 dark:text-slate-400';
        case 'escalation_1':
            return 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/50 dark:bg-amber-950/60 dark:text-amber-200';
        case 'escalation_2':
            return 'border-red-300 bg-red-100 text-red-800 dark:border-red-500/50 dark:bg-red-950/70 dark:text-red-200';
        case 'escalation_final':
            return 'border-[#450a0a] bg-[#450a0a] text-red-50 dark:border-red-900 dark:bg-[#450a0a] dark:text-red-50';
        case 'open':
        default:
            return 'border-emerald-200/90 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-300';
    }
}

function eventDotColor(ev: CalendarWorkOrderEvent): string {
    switch (resolveVisualTier(ev)) {
        case 'completed':
            return 'bg-slate-400';
        case 'escalation_1':
            return 'bg-amber-500';
        case 'escalation_2':
            return 'bg-red-600';
        case 'escalation_final':
            return 'bg-[#450a0a] ring-1 ring-red-400/50';
        case 'open':
        default:
            return 'bg-emerald-500';
    }
}

function worstDayBadgeClass(dayEvents: CalendarWorkOrderEvent[]): string {
    let worst: CalendarVisualTier = 'completed';
    for (const ev of dayEvents) {
        const tier = resolveVisualTier(ev);
        if (VISUAL_TIER_SEVERITY[tier] > VISUAL_TIER_SEVERITY[worst]) {
            worst = tier;
        }
    }

    switch (worst) {
        case 'escalation_final':
            return 'bg-[#450a0a] text-red-50';
        case 'escalation_2':
            return 'bg-red-100 text-red-800 dark:bg-red-950/80 dark:text-red-200';
        case 'escalation_1':
            return 'bg-amber-100 text-amber-900 dark:bg-amber-950/80 dark:text-amber-200';
        case 'open':
            return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-200';
        default:
            return 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300';
    }
}

function slaTextStyle(slaState: CalendarWorkOrderEvent['sla_state']): {
    cls: string;
    Icon: typeof Clock;
} {
    switch (slaState) {
        case 'escalated':
            return { cls: 'text-danger font-medium', Icon: ShieldAlert };
        case 'overdue':
            return { cls: 'text-danger font-medium', Icon: AlertTriangle };
        case 'due_soon':
            return { cls: 'text-warning font-medium', Icon: Clock };
        case 'completed':
            return { cls: 'text-success font-medium', Icon: CheckCircle2 };
        case 'scheduled':
            return { cls: 'text-brand font-medium', Icon: CalendarClock };
        case 'on_track':
            return { cls: 'text-success', Icon: CheckCircle2 };
        default:
            return { cls: 'text-ink-subtle', Icon: Clock };
    }
}

type Props = {
    tenant: string;
    calendar: DashboardCalendarData;
    departmentFilter: { id: string; name: string } | null;
    onClearDepartmentFilter: () => void;
};

export function WorkOrderCalendar({
    tenant,
    calendar,
    departmentFilter,
    onClearDepartmentFilter,
}: Props) {
    const [bucketFilter, setBucketFilter] = useState<CalendarFilter>('all');
    const [onlyUrgent, setOnlyUrgent] = useState(false);
    const [selectedDate, setSelectedDate] = useState<string>(calendar.today);
    const [monthLoading, setMonthLoading] = useState(false);

    const [year, monthNum] = calendar.month.split('-').map(Number);
    const monthIdx = (monthNum || 1) - 1;
    const viewedMonthKey = `${year}-${String(monthIdx + 1).padStart(2, '0')}`;
    const currentMonthKey = calendar.today.slice(0, 7);

    useEffect(() => {
        const isCalendarVisit = (ev: { detail?: { visit?: { only?: string[] } } }) =>
            Boolean(ev.detail?.visit?.only?.includes('calendar'));

        const offs = [
            router.on('start', (ev) => {
                if (isCalendarVisit(ev)) setMonthLoading(true);
            }),
            router.on('finish', (ev) => {
                if (isCalendarVisit(ev)) setMonthLoading(false);
            }),
        ];

        return () => offs.forEach((off) => off());
    }, []);

    const visitMonth = (targetMonthKey: string, nextSelectedDate?: string) => {
        if (nextSelectedDate) {
            setSelectedDate(nextSelectedDate);
        } else if (targetMonthKey === currentMonthKey) {
            setSelectedDate(calendar.today);
        } else {
            setSelectedDate(`${targetMonthKey}-01`);
        }

        const params: Record<string, string> = {};
        if (targetMonthKey !== currentMonthKey) {
            params.month = targetMonthKey;
        }
        if (typeof window !== 'undefined') {
            const trendDays = new URLSearchParams(window.location.search).get('trend_days');
            if (trendDays) {
                params.trend_days = trendDays;
            }
        }

        router.get(dashboard({ tenant }), params, {
            preserveState: true,
            preserveScroll: true,
            replace: true,
            only: ['calendar'],
        });
    };

    const goMonth = (delta: number, nextSelected?: string) => {
        const d = new Date(year, monthIdx + delta, 1);
        const mm = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        visitMonth(mm, nextSelected);
    };

    const goToday = () => {
        setSelectedDate(calendar.today);
        if (viewedMonthKey !== currentMonthKey) {
            visitMonth(currentMonthKey, calendar.today);
        }
    };

    const stepSelectedDay = (delta: number) => {
        const nextYmd = shiftLocalYmd(selectedDate, delta);
        const nextMonth = nextYmd.slice(0, 7);
        if (nextMonth !== viewedMonthKey) {
            visitMonth(nextMonth, nextYmd);
            return;
        }
        setSelectedDate(nextYmd);
    };

    const scopedEvents = useMemo(() => {
        if (!departmentFilter) {
            return calendar.events;
        }

        return calendar.events.filter(
            (ev) => ev.department?.id === departmentFilter.id,
        );
    }, [calendar.events, departmentFilter]);

    const filterCounts = useMemo(() => {
        return {
            all: scopedEvents.length,
            open: scopedEvents.filter((e) => resolveVisualTier(e) === 'open').length,
            escalation_1: scopedEvents.filter((e) => resolveVisualTier(e) === 'escalation_1').length,
            escalation_2: scopedEvents.filter((e) => resolveVisualTier(e) === 'escalation_2').length,
            escalation_final: scopedEvents.filter((e) => resolveVisualTier(e) === 'escalation_final').length,
            completed: scopedEvents.filter((e) => resolveVisualTier(e) === 'completed').length,
            urgent: scopedEvents.filter((e) => e.is_urgent).length,
        };
    }, [scopedEvents]);

    const filteredEvents = useMemo(() => {
        return scopedEvents.filter((ev) => {
            if (bucketFilter !== 'all' && resolveVisualTier(ev) !== bucketFilter) {
                return false;
            }
            if (onlyUrgent && !ev.is_urgent) {
                return false;
            }

            return true;
        });
    }, [scopedEvents, bucketFilter, onlyUrgent]);

    const eventsByDay = useMemo(() => {
        const map: Record<string, CalendarWorkOrderEvent[]> = {};
        for (const ev of filteredEvents) {
            (map[ev.calendar_date] ??= []).push(ev);
        }

        return map;
    }, [filteredEvents]);

    const cells = useMemo(() => buildMonthCells(year, monthIdx), [year, monthIdx]);
    const selectedEvents = eventsByDay[selectedDate] ?? [];

    const selectedDateObj = parseLocalYmd(selectedDate);
    const selectedDateLabel = selectedDateObj.toLocaleDateString('id-ID', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
    });
    const relLabel = formatRelativeDayLabel(selectedDate, calendar.today);

    const filterButtons: {
        key: CalendarFilter;
        label: string;
        count: number;
        dot?: string;
    }[] = [
        { key: 'all', label: 'Semua', count: filterCounts.all },
        {
            key: 'open',
            label: 'Open',
            count: filterCounts.open,
            dot: 'bg-emerald-500',
        },
        {
            key: 'escalation_1',
            label: calendar.tier_labels?.escalation_1 ?? 'Eskalasi Manager',
            count: filterCounts.escalation_1,
            dot: 'bg-amber-500',
        },
        {
            key: 'escalation_2',
            label: calendar.tier_labels?.escalation_2 ?? 'Eskalasi Lanjut',
            count: filterCounts.escalation_2,
            dot: 'bg-red-600',
        },
        {
            key: 'escalation_final',
            label: calendar.tier_labels?.escalation_final ?? 'Eskalasi Akhir',
            count: filterCounts.escalation_final,
            dot: 'bg-[#450a0a]',
        },
        {
            key: 'completed',
            label: 'Selesai',
            count: filterCounts.completed,
            dot: 'bg-slate-400',
        },
    ];

    return (
        <section
            aria-label="Kalender operasional Work Order"
            className="flex flex-col overflow-hidden rounded-xl border border-border bg-card shadow-card"
        >
            {/* 1. Toolbar Header */}
            <div className="flex flex-col gap-3 border-b border-border/80 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-3">
                    <div className="flex items-center gap-2">
                        <CalendarDays
                            className="size-4.5 text-brand"
                            aria-hidden="true"
                        />
                        <h2 className="text-[15px] font-semibold text-ink">
                            Kalender Work Order
                        </h2>
                    </div>

                    <div className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface-raised/70 p-0.5">
                        <button
                            type="button"
                            onClick={() => goMonth(-1)}
                            aria-label="Bulan sebelumnya"
                            className="inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-card hover:text-ink"
                        >
                            <ChevronLeft className="size-3.5" aria-hidden="true" />
                        </button>
                        <span className="min-w-[126px] px-2 text-center text-xs font-semibold text-ink capitalize">
                            {formatMonthYear(year, monthIdx)}
                        </span>
                        <button
                            type="button"
                            onClick={() => goMonth(1)}
                            aria-label="Bulan berikutnya"
                            className="inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-card hover:text-ink"
                        >
                            <ChevronRight className="size-3.5" aria-hidden="true" />
                        </button>
                    </div>

                    {viewedMonthKey !== currentMonthKey && (
                        <button
                            type="button"
                            onClick={goToday}
                            className="inline-flex h-7 cursor-pointer items-center rounded-md border border-border bg-card px-2.5 text-xs font-medium text-brand transition-colors hover:bg-brand-soft/60"
                        >
                            Hari Ini
                        </button>
                    )}
                </div>

                <Link
                    href={workOrdersIndex({ tenant })}
                    className="inline-flex items-center gap-1 self-start text-xs font-medium text-brand hover:underline sm:self-center"
                >
                    <span>Semua Work Order</span>
                    <ArrowRight className="size-3.5" aria-hidden="true" />
                </Link>
            </div>

            {/* 2. Filter Status + Urgent Toggle + Dept Cross-filter Chip */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-border/60 bg-surface-raised/40 px-5 py-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                    {filterButtons.map((btn) => {
                        const active = bucketFilter === btn.key;
                        return (
                            <button
                                key={btn.key}
                                type="button"
                                onClick={() => setBucketFilter(btn.key)}
                                className={cn(
                                    'inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs transition-colors',
                                    active
                                        ? 'border-brand/30 bg-brand-soft font-semibold text-brand'
                                        : 'border-transparent bg-transparent font-medium text-ink-muted hover:bg-card hover:text-ink',
                                )}
                            >
                                {btn.dot && (
                                    <span
                                        aria-hidden="true"
                                        className={cn('size-1.5 rounded-full', btn.dot)}
                                    />
                                )}
                                <span>{btn.label}</span>
                                <span className="font-mono text-[11px] tabular-nums opacity-75">
                                    {btn.count}
                                </span>
                            </button>
                        );
                    })}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    {departmentFilter && (
                        <button
                            type="button"
                            onClick={onClearDepartmentFilter}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-brand/30 bg-brand-soft px-2.5 py-0.5 text-[11px] font-medium text-brand transition-colors hover:bg-brand/15"
                        >
                            <span>Dept: {departmentFilter.name}</span>
                            <X className="size-3" aria-hidden="true" />
                        </button>
                    )}

                    <button
                        type="button"
                        onClick={() => setOnlyUrgent((prev) => !prev)}
                        aria-pressed={onlyUrgent}
                        className={cn(
                            'inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs transition-colors',
                            onlyUrgent
                                ? 'border-red-300 bg-red-50 font-semibold text-red-700 dark:border-red-800 dark:bg-red-950/60 dark:text-red-300'
                                : 'border-border bg-card font-medium text-ink-muted hover:text-ink',
                        )}
                    >
                        <span
                            aria-hidden="true"
                            className="size-1.5 rounded-full bg-red-500"
                        />
                        <span>Urgent / Telat</span>
                        <span className="font-mono text-[11px] tabular-nums opacity-80">
                            {filterCounts.urgent}
                        </span>
                    </button>
                </div>
            </div>

            {/* 3. Month Grid */}
            <div
                aria-busy={monthLoading}
                className={cn(
                    'p-4 transition-opacity duration-150 sm:px-5',
                    monthLoading && 'pointer-events-none opacity-60',
                )}
            >
                <div className="grid grid-cols-7 pb-2 text-center text-[11px] font-semibold tracking-wider text-ink-subtle uppercase">
                    {WEEKDAYS_SHORT.map((dayName) => (
                        <span key={dayName}>{dayName}</span>
                    ))}
                </div>

                <div className="grid grid-cols-7 overflow-hidden rounded-lg border border-border bg-border gap-px">
                    {cells.map((cellDate) => {
                        const ymd = toLocalYmd(cellDate);
                        const inMonth = cellDate.getMonth() === monthIdx;
                        const isToday = ymd === calendar.today;
                        const isSelected = ymd === selectedDate;
                        const dayEvents = eventsByDay[ymd] ?? [];

                        return (
                            <button
                                key={ymd}
                                type="button"
                                onClick={() => {
                                    if (!inMonth) {
                                        const targetMonth = ymd.slice(0, 7);
                                        visitMonth(targetMonth, ymd);
                                        return;
                                    }
                                    setSelectedDate(ymd);
                                }}
                                className={cn(
                                    'group relative flex min-h-[58px] cursor-pointer flex-col items-stretch justify-start p-1.5 text-left transition-colors focus-visible:z-10 focus-visible:ring-2 focus-visible:ring-brand focus-visible:outline-none sm:min-h-[84px]',
                                    isSelected
                                        ? 'bg-brand-soft/45 ring-2 ring-inset ring-brand/45 dark:bg-brand/15'
                                        : !inMonth
                                          ? 'bg-surface-sunken/70 text-ink-subtle hover:bg-surface-raised'
                                          : 'bg-card hover:bg-surface-raised/80',
                                )}
                            >
                                <div className="flex items-center justify-between gap-1">
                                    <span
                                        className={cn(
                                            'inline-flex size-5.5 items-center justify-center rounded-full font-mono text-[11px] font-semibold tabular-nums',
                                            isToday
                                                ? 'bg-brand text-white'
                                                : inMonth
                                                  ? 'text-ink'
                                                  : 'text-ink-subtle',
                                        )}
                                    >
                                        {cellDate.getDate()}
                                    </span>

                                    {dayEvents.length > 0 && (
                                        <span
                                            className={cn(
                                                'rounded px-1 font-mono text-[10px] font-semibold tabular-nums',
                                                worstDayBadgeClass(dayEvents),
                                            )}
                                        >
                                            {dayEvents.length}
                                        </span>
                                    )}
                                </div>

                                {/* Desktop compact WO chips */}
                                {dayEvents.length > 0 && (
                                    <div className="mt-1 hidden space-y-0.5 sm:block">
                                        {dayEvents.slice(0, 2).map((ev) => (
                                            <div
                                                key={ev.id}
                                                className={cn(
                                                    'flex items-center gap-1 truncate rounded border px-1 py-px text-[10px] leading-tight font-medium',
                                                    eventChipStyle(ev),
                                                )}
                                            >
                                                {ev.is_on_hold ? (
                                                    <Pause
                                                        aria-hidden="true"
                                                        className="size-2.5 shrink-0"
                                                    />
                                                ) : (
                                                    <span
                                                        aria-hidden="true"
                                                        className={cn(
                                                            'size-1.5 shrink-0 rounded-full',
                                                            eventDotColor(ev),
                                                        )}
                                                    />
                                                )}
                                                <span className="truncate">
                                                    {ev.nomor_wo.replace(/^WO-/, '')} · {ev.title}
                                                </span>
                                            </div>
                                        ))}
                                        {dayEvents.length > 2 && (
                                            <p className="px-0.5 font-mono text-[10px] font-medium text-ink-subtle">
                                                +{dayEvents.length - 2} lainnya
                                            </p>
                                        )}
                                    </div>
                                )}

                                {/* Mobile dot indicators */}
                                {dayEvents.length > 0 && (
                                    <div className="mt-1.5 flex items-center gap-0.5 sm:hidden">
                                        {dayEvents.slice(0, 3).map((ev) => (
                                            <span
                                                key={ev.id}
                                                aria-hidden="true"
                                                className={cn(
                                                    'size-1.5 rounded-full',
                                                    eventDotColor(ev),
                                                )}
                                            />
                                        ))}
                                    </div>
                                )}
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* 4. Inline Selected Day Agenda (Option 2A) */}
            <div className="border-t border-border bg-surface-raised/40">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 px-5 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-xs font-semibold text-ink capitalize">
                            Agenda {selectedDateLabel}
                        </h3>
                        {relLabel && (
                            <span className="rounded-full bg-brand-soft px-2 py-0.5 text-[10px] font-semibold text-brand">
                                {relLabel}
                            </span>
                        )}
                        <span className="font-mono text-[11px] text-ink-muted tabular-nums">
                            ({selectedEvents.length} WO)
                        </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                        <div className="inline-flex items-center rounded-md border border-border bg-card">
                            <button
                                type="button"
                                onClick={() => stepSelectedDay(-1)}
                                aria-label="Tanggal sebelumnya"
                                className="inline-flex size-7 cursor-pointer items-center justify-center rounded-l-md text-ink-muted hover:bg-surface-raised hover:text-ink"
                            >
                                <ChevronLeft className="size-3.5" aria-hidden="true" />
                            </button>
                            <button
                                type="button"
                                onClick={() => stepSelectedDay(1)}
                                aria-label="Tanggal berikutnya"
                                className="inline-flex size-7 cursor-pointer items-center justify-center rounded-r-md border-l border-border text-ink-muted hover:bg-surface-raised hover:text-ink"
                            >
                                <ChevronRight className="size-3.5" aria-hidden="true" />
                            </button>
                        </div>

                        <Link
                            href={workOrdersCreate({ tenant })}
                            className="inline-flex h-7 items-center gap-1 rounded-md border border-border bg-card px-2.5 text-xs font-medium text-ink transition-colors hover:border-border-strong hover:bg-surface-raised"
                        >
                            <Plus className="size-3" aria-hidden="true" />
                            <span>Buat WO</span>
                        </Link>
                    </div>
                </div>

                {selectedEvents.length === 0 ? (
                    <div className="px-5 py-6 text-center">
                        <p className="text-xs font-medium text-ink-muted">
                            Tidak ada Work Order terjadwal atau tercatat pada tanggal ini.
                        </p>
                    </div>
                ) : (
                    <ul className="max-h-[260px] divide-y divide-border/70 overflow-y-auto bg-card">
                        {selectedEvents.map((ev) => {
                            const sla = slaTextStyle(ev.sla_state);
                            const SlaIcon = sla.Icon;

                            const primaryAction = ev.can_review
                                ? {
                                      label: 'Review',
                                      href: workOrdersHodReview({
                                          tenant,
                                          work_order: ev.id,
                                      }),
                                  }
                                : ev.can_assign
                                  ? {
                                        label: 'Tugaskan',
                                        href: workOrdersAssignPage({
                                            tenant,
                                            work_order: ev.id,
                                        }),
                                    }
                                  : ev.can_verify
                                    ? {
                                          label: 'Verifikasi',
                                          href: workOrdersVerifyPage({
                                              tenant,
                                              work_order: ev.id,
                                          }),
                                      }
                                    : ev.can_submit
                                      ? {
                                            label: 'Kerjakan',
                                            href: workOrdersSubmitResults({
                                                tenant,
                                                work_order: ev.id,
                                            }),
                                        }
                                      : null;

                            return (
                                <li
                                    key={ev.id}
                                    className="flex flex-col gap-2.5 px-5 py-3 transition-colors hover:bg-surface-raised/60 sm:flex-row sm:items-center sm:justify-between"
                                >
                                    <div className="flex min-w-0 items-start gap-3">
                                        <span
                                            aria-hidden="true"
                                            className={cn(
                                                'mt-1.5 size-2 shrink-0 rounded-full',
                                                eventDotColor(ev),
                                            )}
                                        />
                                        <div className="min-w-0 space-y-0.5">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <Link
                                                    href={workOrdersShow({
                                                        tenant,
                                                        workOrder: ev.id,
                                                    })}
                                                    className="font-mono text-xs font-semibold text-ink hover:text-brand"
                                                >
                                                    {ev.nomor_wo}
                                                </Link>
                                                <span
                                                    className={cn(
                                                        'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold',
                                                        eventChipStyle(ev),
                                                    )}
                                                >
                                                    {ev.is_on_hold && (
                                                        <Pause className="size-2.5" aria-hidden="true" />
                                                    )}
                                                    {ev.is_on_hold
                                                        ? 'Tertunda (SLA Jeda)'
                                                        : ev.status_label}
                                                </span>
                                                {ev.escalation_level_label && (
                                                    <span className="inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-semibold text-danger bg-danger-subtle">
                                                        {ev.escalation_level_label}
                                                    </span>
                                                )}
                                                <span className="text-[11px] font-medium text-ink-subtle">
                                                    {ev.category_label}
                                                </span>
                                            </div>

                                            <Link
                                                href={workOrdersShow({
                                                    tenant,
                                                    workOrder: ev.id,
                                                })}
                                                className="block truncate text-[13px] font-medium text-ink hover:text-brand"
                                            >
                                                {ev.title}
                                            </Link>

                                            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-ink-muted">
                                                {ev.department?.name && (
                                                    <span>{ev.department.name}</span>
                                                )}
                                                {ev.location && (
                                                    <span>· {ev.location}</span>
                                                )}
                                                {ev.scheduled_time && (
                                                    <span className="font-mono">
                                                        · {ev.scheduled_time}
                                                    </span>
                                                )}
                                                <span className="inline-flex items-center gap-1">
                                                    <User
                                                        className="size-3 text-ink-subtle"
                                                        aria-hidden="true"
                                                    />
                                                    {ev.assignees.count > 0
                                                        ? ev.assignees.names[0] +
                                                          (ev.assignees.count > 1
                                                              ? ` (+${ev.assignees.count - 1})`
                                                              : '')
                                                        : 'Belum ditugaskan'}
                                                </span>
                                            </div>
                                        </div>
                                    </div>

                                    <div className="flex shrink-0 items-center justify-between gap-2.5 sm:justify-end">
                                        <span
                                            className={cn(
                                                'inline-flex items-center gap-1 text-[11px]',
                                                sla.cls,
                                            )}
                                        >
                                            <SlaIcon
                                                className="size-3.5 shrink-0"
                                                aria-hidden="true"
                                            />
                                            {ev.sla_label}
                                        </span>

                                        <div className="flex items-center gap-1.5">
                                            {primaryAction && (
                                                <Link
                                                    href={primaryAction.href}
                                                    className="inline-flex h-7 items-center rounded-md border border-brand/30 bg-brand-soft px-2.5 text-xs font-semibold text-brand transition-colors hover:bg-brand/15"
                                                >
                                                    {primaryAction.label}
                                                </Link>
                                            )}
                                            <Link
                                                href={workOrdersShow({
                                                    tenant,
                                                    workOrder: ev.id,
                                                })}
                                                className="inline-flex h-7 items-center rounded-md border border-border bg-card px-2.5 text-xs font-medium text-ink-muted transition-colors hover:border-border-strong hover:text-ink"
                                            >
                                                Detail
                                            </Link>
                                        </div>
                                    </div>
                                </li>
                            );
                        })}
                    </ul>
                )}
            </div>
        </section>
    );
}
