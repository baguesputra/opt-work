import { useMemo, useState } from 'react';
import { cn } from '@/lib/utils';

export type WeeklyTrendPoint = {
    date: string;
    label: string;
    fullLabel: string;
    opened: number;
    resolved: number;
};

export type DistributionRow = {
    id: string;
    name: string;
    count: number;
    active_count: number;
    percentage: number;
};

/**
 * Build a smooth cubic bezier SVG path through a list of (x, y) coordinates.
 */
function smoothPath(points: { x: number; y: number }[]): string {
    if (points.length === 0) return '';
    if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;

    let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
    for (let i = 0; i < points.length - 1; i++) {
        const p0 = points[Math.max(0, i - 1)];
        const p1 = points[i];
        const p2 = points[i + 1];
        const p3 = points[Math.min(points.length - 1, i + 2)];

        const cp1x = p1.x + (p2.x - p0.x) / 6;
        const cp1y = p1.y + (p2.y - p0.y) / 6;
        const cp2x = p2.x - (p3.x - p1.x) / 6;
        const cp2y = p2.y - (p3.y - p1.y) / 6;

        d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
    }
    return d;
}

export function WeeklyOperationalTrendChart({
    data,
}: {
    data: WeeklyTrendPoint[];
}) {
    const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

    const width = 620;
    const height = 220;
    const pad = { top: 18, right: 20, bottom: 30, left: 36 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;

    const { maxY, ticks, openedPts, resolvedPts, openedLine, resolvedLine, openedArea, resolvedArea } =
        useMemo(() => {
            const rawMax = Math.max(
                1,
                ...data.map((d) => Math.max(d.opened, d.resolved)),
            );
            const step =
                rawMax <= 4
                    ? 1
                    : rawMax <= 10
                      ? 2
                      : rawMax <= 25
                        ? 5
                        : Math.ceil(rawMax / 4 / 5) * 5;
            const computedMax = Math.max(step * 4, Math.ceil(rawMax / step) * step);
            const yTicks = [0, 1, 2, 3, 4].map((i) => Math.round((computedMax / 4) * i));

            const count = Math.max(1, data.length - 1);
            const mapPt = (val: number, idx: number) => ({
                x: pad.left + (plotW * idx) / count,
                y: pad.top + plotH - (val / computedMax) * plotH,
            });

            const oPts = data.map((d, i) => mapPt(d.opened, i));
            const rPts = data.map((d, i) => mapPt(d.resolved, i));

            const oLine = smoothPath(oPts);
            const rLine = smoothPath(rPts);

            const baselineY = (pad.top + plotH).toFixed(1);
            const oArea =
                oPts.length > 0
                    ? `${oLine} L ${oPts[oPts.length - 1].x.toFixed(1)} ${baselineY} L ${oPts[0].x.toFixed(1)} ${baselineY} Z`
                    : '';
            const rArea =
                rPts.length > 0
                    ? `${rLine} L ${rPts[rPts.length - 1].x.toFixed(1)} ${baselineY} L ${rPts[0].x.toFixed(1)} ${baselineY} Z`
                    : '';

            return {
                maxY: computedMax,
                ticks: yTicks,
                openedPts: oPts,
                resolvedPts: rPts,
                openedLine: oLine,
                resolvedLine: rLine,
                openedArea: oArea,
                resolvedArea: rArea,
            };
        }, [data, pad.left, pad.top, plotH, plotW]);

    const activeIdx = hoveredIndex;
    const activePoint = activeIdx !== null ? data[activeIdx] : null;
    const activeX = activeIdx !== null ? openedPts[activeIdx]?.x : null;

    const totalOpened = data.reduce((sum, d) => sum + d.opened, 0);
    const totalResolved = data.reduce((sum, d) => sum + d.resolved, 0);

    return (
        <section className="flex flex-col rounded-xl border border-border bg-card p-5 shadow-card">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <h2 className="text-sm font-semibold text-ink">
                        Tren Operasional Mingguan
                    </h2>
                    <p className="mt-0.5 text-xs text-ink-subtle">
                        7 hari terakhir · {totalOpened} WO dibuka, {totalResolved} WO selesai
                    </p>
                </div>

                <div className="flex items-center gap-4 text-xs font-medium">
                    <span className="inline-flex items-center gap-1.5 text-ink-muted">
                        <span className="size-2.5 rounded-full bg-[#1E3A8A] dark:bg-[#60A5FA]" />
                        Dibuka
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-ink-muted">
                        <span className="size-2.5 rounded-full bg-[#10B981]" />
                        Selesai
                    </span>
                </div>
            </div>

            <div className="relative mt-4 w-full">
                <svg
                    viewBox={`0 0 ${width} ${height}`}
                    className="h-[220px] w-full overflow-visible"
                    role="img"
                    aria-label="Grafik tren mingguan Work Order dibuka dibanding diselesaikan"
                    onMouseLeave={() => setHoveredIndex(null)}
                >
                    <defs>
                        <linearGradient id="wis-grad-opened" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#2563EB" stopOpacity="0.18" />
                            <stop offset="100%" stopColor="#2563EB" stopOpacity="0.0" />
                        </linearGradient>
                        <linearGradient id="wis-grad-resolved" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#10B981" stopOpacity="0.18" />
                            <stop offset="100%" stopColor="#10B981" stopOpacity="0.0" />
                        </linearGradient>
                    </defs>

                    {/* Horizontal gridlines + Y labels */}
                    {ticks.map((tick) => {
                        const y = pad.top + plotH - (tick / maxY) * plotH;
                        return (
                            <g key={tick}>
                                <line
                                    x1={pad.left}
                                    x2={width - pad.right}
                                    y1={y}
                                    y2={y}
                                    stroke="currentColor"
                                    className="text-border"
                                    strokeDasharray={tick === 0 ? undefined : '3 3'}
                                    strokeWidth={1}
                                />
                                <text
                                    x={pad.left - 8}
                                    y={y + 3.5}
                                    textAnchor="end"
                                    className="fill-ink-subtle font-mono text-[10px]"
                                >
                                    {tick}
                                </text>
                            </g>
                        );
                    })}

                    {/* Area fills */}
                    {openedArea && <path d={openedArea} fill="url(#wis-grad-opened)" />}
                    {resolvedArea && <path d={resolvedArea} fill="url(#wis-grad-resolved)" />}

                    {/* Smooth lines */}
                    {openedLine && (
                        <path
                            d={openedLine}
                            fill="none"
                            stroke="#1E3A8A"
                            className="dark:stroke-[#60A5FA]"
                            strokeWidth={2.25}
                            strokeLinecap="round"
                        />
                    )}
                    {resolvedLine && (
                        <path
                            d={resolvedLine}
                            fill="none"
                            stroke="#10B981"
                            strokeWidth={2.25}
                            strokeLinecap="round"
                        />
                    )}

                    {/* Active crosshair */}
                    {activeX !== null && (
                        <line
                            x1={activeX}
                            x2={activeX}
                            y1={pad.top}
                            y2={pad.top + plotH}
                            stroke="#94A3B8"
                            strokeDasharray="3 3"
                            strokeWidth={1}
                        />
                    )}

                    {/* Data points + X axis labels + wide hover hit targets */}
                    {data.map((d, i) => {
                        const oPt = openedPts[i];
                        const rPt = resolvedPts[i];
                        const isHovered = activeIdx === i;
                        const sliceW = plotW / Math.max(1, data.length);

                        return (
                            <g key={d.date}>
                                <text
                                    x={oPt.x}
                                    y={height - 8}
                                    textAnchor="middle"
                                    className={cn(
                                        'text-[10px] font-medium transition-colors',
                                        isHovered ? 'fill-ink font-semibold' : 'fill-ink-subtle',
                                    )}
                                >
                                    {d.label}
                                </text>

                                <circle
                                    cx={oPt.x}
                                    cy={oPt.y}
                                    r={isHovered ? 5 : 3}
                                    className="fill-[#1E3A8A] stroke-card dark:fill-[#60A5FA]"
                                    strokeWidth={2}
                                />
                                <circle
                                    cx={rPt.x}
                                    cy={rPt.y}
                                    r={isHovered ? 5 : 3}
                                    className="fill-[#10B981] stroke-card"
                                    strokeWidth={2}
                                />

                                <rect
                                    x={oPt.x - sliceW / 2}
                                    y={pad.top}
                                    width={sliceW}
                                    height={plotH + pad.bottom}
                                    fill="transparent"
                                    className="cursor-pointer"
                                    onMouseEnter={() => setHoveredIndex(i)}
                                />
                            </g>
                        );
                    })}
                </svg>

                {/* Interactive Floating Tooltip */}
                {activePoint && activeX !== null && (
                    <div
                        className="pointer-events-none absolute top-2 z-10 min-w-[164px] -translate-x-1/2 rounded-lg border border-border bg-card/98 px-3 py-2 text-xs shadow-popover backdrop-blur-sm"
                        style={{
                            left: `${Math.min(82, Math.max(18, (activeX / width) * 100))}%`,
                        }}
                    >
                        <p className="font-semibold text-ink">{activePoint.fullLabel}</p>
                        <div className="mt-1.5 space-y-1">
                            <div className="flex items-center justify-between gap-4">
                                <span className="inline-flex items-center gap-1.5 text-ink-muted">
                                    <span className="size-2 rounded-full bg-[#1E3A8A] dark:bg-[#60A5FA]" />
                                    WO Dibuka
                                </span>
                                <span className="font-mono font-semibold text-ink tabular-nums">
                                    {activePoint.opened}
                                </span>
                            </div>
                            <div className="flex items-center justify-between gap-4">
                                <span className="inline-flex items-center gap-1.5 text-ink-muted">
                                    <span className="size-2 rounded-full bg-[#10B981]" />
                                    WO Selesai
                                </span>
                                <span className="font-mono font-semibold text-emerald-700 tabular-nums dark:text-emerald-400">
                                    {activePoint.resolved}
                                </span>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </section>
    );
}

export function WorkOrderDistributionChart({
    byDepartment,
    byCategory,
    onSelectDepartment,
}: {
    byDepartment: DistributionRow[];
    byCategory: DistributionRow[];
    onSelectDepartment?: (departmentId: string) => void;
}) {
    const [mode, setMode] = useState<'department' | 'category'>('department');
    const rows = mode === 'department' ? byDepartment : byCategory;
    const maxCount = Math.max(1, ...rows.map((r) => r.count));

    const barTone = (row: DistributionRow, index: number) => {
        if (mode === 'category') {
            if (row.id === 'accident') return 'bg-red-500';
            if (row.id === 'owner') return 'bg-amber-500';
            return 'bg-[#2563EB]';
        }
        const shades = [
            'bg-[#1E3A8A]',
            'bg-[#1D4ED8]',
            'bg-[#2563EB]',
            'bg-[#3B82F6]',
            'bg-[#60A5FA]',
        ];
        return shades[index % shades.length];
    };

    return (
        <section className="flex flex-col rounded-xl border border-border bg-card p-5 shadow-card">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <h2 className="text-sm font-semibold text-ink">
                        Distribusi Work Order
                    </h2>
                    <p className="mt-0.5 text-xs text-ink-subtle">
                        {mode === 'department'
                            ? 'Sebaran beban kerja per departemen tujuan'
                            : 'Proporsi berdasarkan tingkat urgensi kategori'}
                    </p>
                </div>

                <div className="inline-flex rounded-lg border border-border bg-surface-sunken p-0.5 text-xs">
                    <button
                        type="button"
                        onClick={() => setMode('department')}
                        className={cn(
                            'cursor-pointer rounded-md px-2.5 py-1 font-medium transition-colors',
                            mode === 'department'
                                ? 'bg-card text-ink shadow-2xs'
                                : 'text-ink-muted hover:text-ink',
                        )}
                    >
                        Departemen
                    </button>
                    <button
                        type="button"
                        onClick={() => setMode('category')}
                        className={cn(
                            'cursor-pointer rounded-md px-2.5 py-1 font-medium transition-colors',
                            mode === 'category'
                                ? 'bg-card text-ink shadow-2xs'
                                : 'text-ink-muted hover:text-ink',
                        )}
                    >
                        Kategori
                    </button>
                </div>
            </div>

            {rows.length === 0 ? (
                <div className="flex flex-1 items-center justify-center py-12 text-xs text-ink-subtle">
                    Belum ada data distribusi Work Order di cabang ini.
                </div>
            ) : (
                <div className="mt-5 space-y-4">
                    {rows.map((row, idx) => {
                        const widthPct = Math.max(row.count > 0 ? 6 : 0, Math.round((row.count / maxCount) * 100));
                        const clickable = mode === 'department' && Boolean(onSelectDepartment);

                        return (
                            <div
                                key={row.id}
                                onClick={() => clickable && onSelectDepartment?.(row.id)}
                                className={cn(
                                    'group rounded-lg transition-colors',
                                    clickable && 'cursor-pointer hover:bg-surface-raised -mx-2 px-2 py-1',
                                )}
                            >
                                <div className="flex items-center justify-between gap-3 text-xs">
                                    <span className="truncate font-medium text-ink group-hover:text-brand">
                                        {row.name}
                                    </span>
                                    <span className="shrink-0 font-mono text-xs text-ink-muted tabular-nums">
                                        <strong className="font-semibold text-ink">{row.count}</strong>{' '}
                                        <span className="text-ink-subtle">({row.percentage}%)</span>
                                    </span>
                                </div>
                                <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-surface-sunken">
                                    <div
                                        className={cn(
                                            'h-full rounded-full transition-all duration-300',
                                            barTone(row, idx),
                                        )}
                                        style={{ width: `${widthPct}%` }}
                                    />
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}
        </section>
    );
}
