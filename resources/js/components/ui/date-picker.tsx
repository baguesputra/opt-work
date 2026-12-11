import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

export interface DatePickerProps {
    id?: string;
    value: string;
    onChange: (value: string) => void;
    min?: string;
    max?: string;
    placeholder?: string;
    disabled?: boolean;
    required?: boolean;
    clearable?: boolean;
    align?: 'start' | 'end';
    className?: string;
    'aria-label'?: string;
    'aria-invalid'?: boolean;
}

const WEEKDAYS = ['Sn', 'Sl', 'Rb', 'Km', 'Jm', 'Sb', 'Mg'] as const;

function parseIsoDate(iso: string): { year: number; month: number; day: number } | null {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    const check = new Date(year, month - 1, day);
    if (
        check.getFullYear() !== year ||
        check.getMonth() !== month - 1 ||
        check.getDate() !== day
    ) {
        return null;
    }
    return { year, month, day };
}

function toIsoDate(year: number, month: number, day: number): string {
    return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function getLocalTodayIso(): string {
    const now = new Date();
    return toIsoDate(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

function formatDisplayLabel(iso: string): string | null {
    const parsed = parseIsoDate(iso);
    if (!parsed) return null;
    const localDate = new Date(parsed.year, parsed.month - 1, parsed.day);
    return new Intl.DateTimeFormat('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
    }).format(localDate);
}

function formatMonthTitle(year: number, month: number): string {
    const localDate = new Date(year, month - 1, 1);
    return new Intl.DateTimeFormat('id-ID', {
        month: 'long',
        year: 'numeric',
    }).format(localDate);
}

/**
 * Custom lightweight Indonesian calendar date picker (`YYYY-MM-DD` value contract).
 * Replaces browser-native `<input type="date">` across filters and forms.
 */
export function DatePicker({
    id,
    value,
    onChange,
    min,
    max,
    placeholder = 'Pilih tanggal',
    disabled = false,
    required = false,
    clearable = false,
    align = 'start',
    className,
    'aria-label': ariaLabel,
    'aria-invalid': ariaInvalid,
}: DatePickerProps) {
    const containerRef = useRef<HTMLDivElement>(null);
    const [open, setOpen] = useState(false);

    const todayIso = getLocalTodayIso();
    const initialAnchor = parseIsoDate(value) ?? parseIsoDate(todayIso)!;
    const [viewYear, setViewYear] = useState(initialAnchor.year);
    const [viewMonth, setViewMonth] = useState(initialAnchor.month);

    useEffect(() => {
        if (!open) return;

        const handlePointerDown = (event: MouseEvent) => {
            if (
                containerRef.current &&
                !containerRef.current.contains(event.target as Node)
            ) {
                setOpen(false);
            }
        };

        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                setOpen(false);
            }
        };

        document.addEventListener('mousedown', handlePointerDown);
        document.addEventListener('keydown', handleKeyDown);

        return () => {
            document.removeEventListener('mousedown', handlePointerDown);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [open]);

    const days = useMemo(() => {
        const firstDayOfMonth = new Date(viewYear, viewMonth - 1, 1);
        const startOffset = (firstDayOfMonth.getDay() + 6) % 7; // Monday = 0
        const daysInMonth = new Date(viewYear, viewMonth, 0).getDate();
        const totalCells = Math.ceil((startOffset + daysInMonth) / 7) * 7;

        const cells: Array<{ iso: string; day: number; inMonth: boolean }> = [];
        for (let i = 0; i < totalCells; i++) {
            const cellDate = new Date(
                viewYear,
                viewMonth - 1,
                1 - startOffset + i,
            );
            const y = cellDate.getFullYear();
            const m = cellDate.getMonth() + 1;
            const d = cellDate.getDate();
            cells.push({
                iso: toIsoDate(y, m, d),
                day: d,
                inMonth: y === viewYear && m === viewMonth,
            });
        }
        return cells;
    }, [viewYear, viewMonth]);

    const isOutOfBounds = (iso: string): boolean => {
        if (min && iso < min) return true;
        if (max && iso > max) return true;
        return false;
    };

    const handleToggleOpen = () => {
        if (disabled) return;
        if (!open) {
            const nextAnchor = parseIsoDate(value) ?? parseIsoDate(todayIso)!;
            setViewYear(nextAnchor.year);
            setViewMonth(nextAnchor.month);
        }
        setOpen((prev) => !prev);
    };

    const shiftMonth = (delta: number) => {
        const next = new Date(viewYear, viewMonth - 1 + delta, 1);
        setViewYear(next.getFullYear());
        setViewMonth(next.getMonth() + 1);
    };

    const handleSelect = (iso: string) => {
        if (isOutOfBounds(iso)) return;
        onChange(iso);
        setOpen(false);
    };

    const displayLabel = value ? formatDisplayLabel(value) : null;
    const todayAllowed = !isOutOfBounds(todayIso);

    return (
        <div ref={containerRef} className="relative w-full">
            {required && (
                <input
                    type="text"
                    tabIndex={-1}
                    aria-hidden="true"
                    required
                    value={value}
                    onChange={() => {}}
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-0 opacity-0"
                />
            )}

            <button
                id={id}
                type="button"
                disabled={disabled}
                aria-label={ariaLabel}
                aria-invalid={ariaInvalid}
                aria-expanded={open}
                aria-haspopup="dialog"
                onClick={handleToggleOpen}
                className={cn(
                    'inline-flex h-8.5 w-full cursor-pointer items-center justify-between gap-2 rounded-md border border-border bg-card px-2.5 text-left text-[13px] shadow-2xs transition-colors hover:border-border-strong focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-brand/20 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20',
                    className,
                )}
            >
                <span
                    className={cn(
                        'truncate tabular-nums',
                        displayLabel ? 'text-ink' : 'text-muted-foreground',
                    )}
                >
                    {displayLabel ?? placeholder}
                </span>

                <span className="flex shrink-0 items-center gap-1">
                    {clearable && value && !disabled && (
                        <span
                            role="button"
                            tabIndex={0}
                            aria-label="Hapus tanggal"
                            onClick={(event) => {
                                event.stopPropagation();
                                onChange('');
                            }}
                            onKeyDown={(event) => {
                                if (event.key === 'Enter' || event.key === ' ') {
                                    event.preventDefault();
                                    event.stopPropagation();
                                    onChange('');
                                }
                            }}
                            className="inline-flex size-4 cursor-pointer items-center justify-center rounded text-ink-subtle transition-colors hover:bg-accent hover:text-ink"
                        >
                            <X className="size-3" aria-hidden="true" />
                        </span>
                    )}
                    <Calendar
                        className="size-3.5 text-ink-subtle"
                        aria-hidden="true"
                    />
                </span>
            </button>

            {open && (
                <div
                    role="dialog"
                    aria-label="Pemilih tanggal"
                    className={cn(
                        'absolute z-50 mt-1.5 w-[268px] rounded-lg border border-border bg-popover p-2.5 text-popover-foreground shadow-popover',
                        align === 'end' ? 'right-0' : 'left-0',
                    )}
                >
                    {/* Header Month Navigation */}
                    <div className="mb-2 flex items-center justify-between gap-1">
                        <button
                            type="button"
                            aria-label="Bulan sebelumnya"
                            onClick={() => shiftMonth(-1)}
                            className="inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-accent hover:text-ink"
                        >
                            <ChevronLeft className="size-4" aria-hidden="true" />
                        </button>
                        <span className="text-xs font-semibold text-ink">
                            {formatMonthTitle(viewYear, viewMonth)}
                        </span>
                        <button
                            type="button"
                            aria-label="Bulan berikutnya"
                            onClick={() => shiftMonth(1)}
                            className="inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-accent hover:text-ink"
                        >
                            <ChevronRight className="size-4" aria-hidden="true" />
                        </button>
                    </div>

                    {/* Weekday Header */}
                    <div className="mb-1 grid grid-cols-7 text-center">
                        {WEEKDAYS.map((wd) => (
                            <span
                                key={wd}
                                className="py-1 text-[10.5px] font-semibold tracking-wide text-ink-subtle uppercase"
                            >
                                {wd}
                            </span>
                        ))}
                    </div>

                    {/* Day Grid */}
                    <div className="grid grid-cols-7 gap-0.5">
                        {days.map((cell) => {
                            const selected = value === cell.iso;
                            const isToday = todayIso === cell.iso;
                            const cellDisabled = isOutOfBounds(cell.iso);

                            return (
                                <button
                                    key={cell.iso}
                                    type="button"
                                    disabled={cellDisabled}
                                    onClick={() => handleSelect(cell.iso)}
                                    className={cn(
                                        'flex h-8 w-full cursor-pointer items-center justify-center rounded-md text-xs tabular-nums transition-colors outline-none focus-visible:ring-2 focus-visible:ring-brand/35 disabled:cursor-not-allowed disabled:opacity-35',
                                        selected
                                            ? 'bg-primary font-semibold text-primary-foreground'
                                            : isToday
                                              ? 'font-semibold text-brand ring-1 ring-brand/40 hover:bg-accent'
                                              : cell.inMonth
                                                ? 'text-ink hover:bg-accent'
                                                : 'text-ink-subtle/70 hover:bg-accent/60',
                                    )}
                                >
                                    {cell.day}
                                </button>
                            );
                        })}
                    </div>

                    {/* Footer Actions */}
                    <div className="mt-2 flex items-center justify-between border-t border-border pt-2">
                        <button
                            type="button"
                            disabled={!todayAllowed}
                            onClick={() => handleSelect(todayIso)}
                            className="cursor-pointer rounded px-2 py-1 text-[11px] font-medium text-brand-strong transition-colors hover:bg-brand-soft disabled:cursor-not-allowed disabled:opacity-40"
                        >
                            Hari ini
                        </button>
                        {clearable && value && (
                            <button
                                type="button"
                                onClick={() => {
                                    onChange('');
                                    setOpen(false);
                                }}
                                className="cursor-pointer rounded px-2 py-1 text-[11px] font-medium text-ink-muted transition-colors hover:bg-accent hover:text-ink"
                            >
                                Hapus
                            </button>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
