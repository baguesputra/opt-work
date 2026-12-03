import { BarChart3, TrendingUp } from 'lucide-react';
import { useMemo, useState } from 'react';
import { cn } from '@/lib/utils';

export type TrendPoint = {
    date: string;
    label: string;
    fullLabel: string;
    opened: number;
    resolved: number;
    net: number;
};

export type OperationalTrendData = {
    days: 7 | 14 | 30;
    series: TrendPoint[];
    summary: {
        totalOpened: number;
        totalResolved: number;
        resolutionRate: number;
        netBacklog: number;
        avgOpenedPerDay: number;
    };
};

/**
 * Build a monotone-clamped cubic bezier SVG path that never overshoots below
 * the zero baseline (`baselineY`) on sparse/zero-heavy operational series.
 */
function monotonePath(
    points: { x: number; y: number }[],
    minY: number,
    maxY: number,
): string {
    if (points.length === 0) return '';
    if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;

    const n = points.length;
    const dx: number[] = [];
    const dy: number[] = [];
    const slopes: number[] = [];

    for (let i = 0; i < n - 1; i++) {
        const ddx = Math.max(1e-6, points[i + 1].x - points[i].x);
        const ddy = points[i + 1].y - points[i].y;
        dx.push(ddx);
        dy.push(ddy);
        slopes.push(ddy / ddx);
    }

    const tangents: number[] = new Array(n).fill(0);
    tangents[0] = slopes[0];
    tangents[n - 1] = slopes[n - 2];

    for (let i = 1; i < n - 1; i++) {
        const m0 = slopes[i - 1];
        const m1 = slopes[i];
        if (m0 * m1 <= 0) {
            tangents[i] = 0;
        } else {
            tangents[i] = (m0 + m1) / 2;
        }
    }

    for (let i = 0; i < n - 1; i++) {
        const s = slopes[i];
        if (Math.abs(s) < 1e-6) {
            tangents[i] = 0;
            tangents[i + 1] = 0;
        } else {
            const a = tangents[i] / s;
            const b = tangents[i + 1] / s;
            const sumSq = a * a + b * b;
            if (sumSq > 9) {
                const scale = 3 / Math.sqrt(sumSq);
                tangents[i] = scale * a * s;
                tangents[i + 1] = scale * b * s;
            }
        }
    }

    const clampY = (val: number) => Math.max(minY, Math.min(maxY, val));

    let path = `M ${points[0].x.toFixed(1)} ${clampY(points[0].y).toFixed(1)}`;
    for (let i = 0; i < n - 1; i++) {
        const h = dx[i] / 3;
        const cp1x = points[i].x + h;
        const cp1y = clampY(points[i].y + h * tangents[i]);
        const cp2x = points[i + 1].x - h;
        const cp2y = clampY(points[i + 1].y - h * tangents[i + 1]);
        const endY = clampY(points[i + 1].y);

        path += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${points[i + 1].x.toFixed(1)} ${endY.toFixed(1)}`;
    }

    return path;
}

const PERIOD_OPTIONS: { days: 7 | 14 | 30; label: string }[] = [
    { days: 7, label: '7 Hari' },
    { days: 14, label: '14 Hari' },
    { days: 30, label: '30 Hari' },
];

export function OperationalTrendChart({
    trend,
    onChangeDays,
    loading = false,
}: {
    trend: OperationalTrendData;
    onChangeDays: (days: 7 | 14 | 30) => void;
    loading?: boolean;
}) {
    const [chartMode, setChartMode] = useState<'bar' | 'line'>('bar');
    const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

    const data = trend.series;
    const width = 960;
    const height = 240;
    const pad = { top: 20, right: 20, bottom: 32, left: 38 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;
    const baselineY = pad.top + plotH;

    const {
        maxY,
        ticks,
        slotW,
        openedPts,
        resolvedPts,
        openedLine,
        resolvedLine,
        openedArea,
        resolvedArea,
    } = useMemo(() => {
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
        const yTicks = [0, 1, 2, 3, 4].map((i) =>
            Math.round((computedMax / 4) * i),
        );

        const len = Math.max(1, data.length);
        const computedSlotW = plotW / len;
        const mapY = (val: number) =>
            pad.top + plotH - (val / computedMax) * plotH;

        const oPts = data.map((d, i) => ({
            x: pad.left + computedSlotW * i + computedSlotW / 2,
            y: mapY(d.opened),
        }));
        const rPts = data.map((d, i) => ({
            x: pad.left + computedSlotW * i + computedSlotW / 2,
            y: mapY(d.resolved),
        }));

        const oLine = monotonePath(oPts, pad.top, baselineY);
        const rLine = monotonePath(rPts, pad.top, baselineY);

        const oArea =
            oPts.length > 0
                ? `${oLine} L ${oPts[oPts.length - 1].x.toFixed(1)} ${baselineY.toFixed(1)} L ${oPts[0].x.toFixed(1)} ${baselineY.toFixed(1)} Z`
                : '';
        const rArea =
            rPts.length > 0
                ? `${rLine} L ${rPts[rPts.length - 1].x.toFixed(1)} ${baselineY.toFixed(1)} L ${rPts[0].x.toFixed(1)} ${baselineY.toFixed(1)} Z`
                : '';

        return {
            maxY: computedMax,
            ticks: yTicks,
            slotW: computedSlotW,
            openedPts: oPts,
            resolvedPts: rPts,
            openedLine: oLine,
            resolvedLine: rLine,
            openedArea: oArea,
            resolvedArea: rArea,
        };
    }, [baselineY, data, pad.left, pad.top, plotH, plotW]);

    const activeIdx =
        hoveredIndex !== null && hoveredIndex < data.length
            ? hoveredIndex
            : null;
    const activePoint = activeIdx !== null ? data[activeIdx] : null;
    const activeCenterX =
        activeIdx !== null ? (openedPts[activeIdx]?.x ?? null) : null;

    const labelStep = trend.days === 7 ? 1 : trend.days === 14 ? 2 : 5;
    const barPairGap = trend.days === 30 ? 2 : 4;
    const barW = Math.min(18, Math.max(4, (slotW * 0.56) / 2));

    const netBacklog = trend.summary.netBacklog;

    return (
        <section
            aria-label="Tren operasional Work Order"
            aria-busy={loading}
            className={cn(
                'overflow-hidden rounded-xl border border-border bg-card shadow-card transition-opacity duration-150',
                loading && 'opacity-70',
            )}
        >
            {/* Header + Switchers */}
            <div className="flex flex-col gap-3 border-b border-border/80 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
                <div>
                    <h2 className="text-[15px] font-semibold text-ink">
                        Tren Operasional Work Order
                    </h2>
                    <p className="mt-0.5 text-xs text-ink-muted">
                        Perbandingan WO masuk dan WO terselesaikan dalam{' '}
                        {trend.days} hari terakhir
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                    {/* Legend */}
                    <div className="mr-1 hidden items-center gap-3.5 text-xs text-ink-muted sm:flex">
                        <span className="inline-flex items-center gap-1.5">
                            <span className="size-2 rounded-full bg-[#1E3A8A] dark:bg-[#60A5FA]" />
                            WO Masuk
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                            <span className="size-2 rounded-full bg-[#10B981]" />
                            WO Selesai
                        </span>
                    </div>

                    {/* Period Switcher */}
                    <div
                        role="group"
                        aria-label="Pilih rentang hari tren"
                        className="inline-flex rounded-lg border border-border bg-surface-sunken/80 p-0.5"
                    >
                        {PERIOD_OPTIONS.map((opt) => {
                            const active = trend.days === opt.days;
                            return (
                                <button
                                    key={opt.days}
                                    type="button"
                                    onClick={() => onChangeDays(opt.days)}
                                    className={cn(
                                        'cursor-pointer rounded-md px-2.5 py-1 text-xs transition-colors',
                                        active
                                            ? 'bg-card font-semibold text-ink shadow-2xs'
                                            : 'font-medium text-ink-muted hover:text-ink',
                                    )}
                                >
                                    {opt.label}
                                </button>
                            );
                        })}
                    </div>

                    {/* Chart Mode Toggle */}
                    <div
                        role="group"
                        aria-label="Mode tampilan grafik"
                        className="inline-flex rounded-lg border border-border bg-surface-sunken/80 p-0.5"
                    >
                        <button
                            type="button"
                            onClick={() => setChartMode('bar')}
                            title="Grafik batang berkelompok"
                            className={cn(
                                'inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 text-xs transition-colors',
                                chartMode === 'bar'
                                    ? 'bg-card font-semibold text-ink shadow-2xs'
                                    : 'font-medium text-ink-muted hover:text-ink',
                            )}
                        >
                            <BarChart3 className="size-3.5" aria-hidden="true" />
                            <span>Batang</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => setChartMode('line')}
                            title="Grafik garis area"
                            className={cn(
                                'inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 text-xs transition-colors',
                                chartMode === 'line'
                                    ? 'bg-card font-semibold text-ink shadow-2xs'
                                    : 'font-medium text-ink-muted hover:text-ink',
                            )}
                        >
                            <TrendingUp className="size-3.5" aria-hidden="true" />
                            <span>Garis</span>
                        </button>
                    </div>
                </div>
            </div>

            {/* 4 Mini Executive Metric Chips */}
            <div className="grid grid-cols-2 gap-px border-b border-border/80 bg-border/70 sm:grid-cols-4">
                <div className="bg-surface-raised/50 px-5 py-3">
                    <p className="text-[11px] font-medium text-ink-muted">
                        Total WO Masuk
                    </p>
                    <p className="mt-0.5 font-mono text-lg font-semibold text-ink tabular-nums">
                        {trend.summary.totalOpened}
                        <span className="ml-1.5 text-[11px] font-normal text-ink-subtle">
                            ({trend.summary.avgOpenedPerDay}/hari)
                        </span>
                    </p>
                </div>

                <div className="bg-surface-raised/50 px-5 py-3">
                    <p className="text-[11px] font-medium text-ink-muted">
                        Total WO Selesai
                    </p>
                    <p className="mt-0.5 font-mono text-lg font-semibold text-emerald-700 tabular-nums dark:text-emerald-400">
                        {trend.summary.totalResolved}
                    </p>
                </div>

                <div className="bg-surface-raised/50 px-5 py-3">
                    <p className="text-[11px] font-medium text-ink-muted">
                        Rasio Penyelesaian
                    </p>
                    <p className="mt-0.5 font-mono text-lg font-semibold text-ink tabular-nums">
                        {trend.summary.resolutionRate}%
                    </p>
                </div>

                <div className="bg-surface-raised/50 px-5 py-3">
                    <p className="text-[11px] font-medium text-ink-muted">
                        Net Backlog
                    </p>
                    <p
                        className={cn(
                            'mt-0.5 font-mono text-lg font-semibold tabular-nums',
                            netBacklog > 0
                                ? 'text-warning'
                                : netBacklog < 0
                                  ? 'text-success'
                                  : 'text-ink-muted',
                        )}
                    >
                        {netBacklog > 0 ? `+${netBacklog}` : netBacklog}
                        <span className="ml-1.5 text-[11px] font-normal text-ink-subtle">
                            {netBacklog > 0
                                ? 'bertambah'
                                : netBacklog < 0
                                  ? 'terkurangi'
                                  : 'seimbang'}
                        </span>
                    </p>
                </div>
            </div>

            {/* Chart Canvas */}
            <div className="relative p-4 sm:px-5 sm:py-5">
                <svg
                    viewBox={`0 0 ${width} ${height}`}
                    className="h-[235px] w-full overflow-visible"
                    role="img"
                    aria-label="Grafik tren operasional Work Order masuk dibanding selesai"
                    onMouseLeave={() => setHoveredIndex(null)}
                >
                    <defs>
                        <linearGradient
                            id="wis-grad-opened"
                            x1="0"
                            y1="0"
                            x2="0"
                            y2="1"
                        >
                            <stop
                                offset="0%"
                                stopColor="#2563EB"
                                stopOpacity="0.14"
                            />
                            <stop
                                offset="100%"
                                stopColor="#2563EB"
                                stopOpacity="0.0"
                            />
                        </linearGradient>
                        <linearGradient
                            id="wis-grad-resolved"
                            x1="0"
                            y1="0"
                            x2="0"
                            y2="1"
                        >
                            <stop
                                offset="0%"
                                stopColor="#10B981"
                                stopOpacity="0.14"
                            />
                            <stop
                                offset="100%"
                                stopColor="#10B981"
                                stopOpacity="0.0"
                            />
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
                                    className="text-slate-100 dark:text-slate-800"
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

                    {/* Hover highlight band in bar mode */}
                    {chartMode === 'bar' && activeIdx !== null && (
                        <rect
                            x={pad.left + activeIdx * slotW}
                            y={pad.top}
                            width={slotW}
                            height={plotH}
                            rx={4}
                            className="fill-slate-100/80 dark:fill-slate-800/50"
                        />
                    )}

                    {/* Mode 1: Grouped Bars */}
                    {chartMode === 'bar' &&
                        data.map((d, i) => {
                            const centerX = openedPts[i]?.x ?? 0;
                            const openedH = Math.max(
                                d.opened > 0 ? 3 : 0,
                                (d.opened / maxY) * plotH,
                            );
                            const resolvedH = Math.max(
                                d.resolved > 0 ? 3 : 0,
                                (d.resolved / maxY) * plotH,
                            );
                            const xOpened = centerX - barPairGap / 2 - barW;
                            const xResolved = centerX + barPairGap / 2;

                            return (
                                <g key={d.date}>
                                    <rect
                                        x={xOpened}
                                        y={baselineY - openedH}
                                        width={barW}
                                        height={openedH}
                                        rx={2.5}
                                        className="fill-[#1E3A8A] transition-opacity dark:fill-[#60A5FA]"
                                        opacity={
                                            activeIdx === null ||
                                            activeIdx === i
                                                ? 1
                                                : 0.45
                                        }
                                    />
                                    <rect
                                        x={xResolved}
                                        y={baselineY - resolvedH}
                                        width={barW}
                                        height={resolvedH}
                                        rx={2.5}
                                        className="fill-[#10B981] transition-opacity"
                                        opacity={
                                            activeIdx === null ||
                                            activeIdx === i
                                                ? 1
                                                : 0.45
                                        }
                                    />
                                </g>
                            );
                        })}

                    {/* Mode 2: Clamped Monotone Lines + Areas */}
                    {chartMode === 'line' && (
                        <>
                            {openedArea && (
                                <path
                                    d={openedArea}
                                    fill="url(#wis-grad-opened)"
                                />
                            )}
                            {resolvedArea && (
                                <path
                                    d={resolvedArea}
                                    fill="url(#wis-grad-resolved)"
                                />
                            )}
                            {openedLine && (
                                <path
                                    d={openedLine}
                                    fill="none"
                                    stroke="#1E3A8A"
                                    className="dark:stroke-[#60A5FA]"
                                    strokeWidth={2}
                                    strokeLinecap="round"
                                />
                            )}
                            {resolvedLine && (
                                <path
                                    d={resolvedLine}
                                    fill="none"
                                    stroke="#10B981"
                                    strokeWidth={2}
                                    strokeLinecap="round"
                                />
                            )}

                            {activeCenterX !== null && (
                                <line
                                    x1={activeCenterX}
                                    x2={activeCenterX}
                                    y1={pad.top}
                                    y2={baselineY}
                                    stroke="#94A3B8"
                                    strokeDasharray="3 3"
                                    strokeWidth={1}
                                />
                            )}

                            {data.map((d, i) => {
                                const oPt = openedPts[i];
                                const rPt = resolvedPts[i];
                                const isHovered = activeIdx === i;

                                return (
                                    <g key={d.date}>
                                        <circle
                                            cx={oPt.x}
                                            cy={oPt.y}
                                            r={
                                                isHovered
                                                    ? 5
                                                    : trend.days <= 14
                                                      ? 3
                                                      : 2.2
                                            }
                                            className="fill-[#1E3A8A] stroke-card dark:fill-[#60A5FA]"
                                            strokeWidth={2}
                                        />
                                        <circle
                                            cx={rPt.x}
                                            cy={rPt.y}
                                            r={
                                                isHovered
                                                    ? 5
                                                    : trend.days <= 14
                                                      ? 3
                                                      : 2.2
                                            }
                                            className="fill-[#10B981] stroke-card"
                                            strokeWidth={2}
                                        />
                                    </g>
                                );
                            })}
                        </>
                    )}

                    {/* Adaptive X-axis labels + full-column hover targets */}
                    {data.map((d, i) => {
                        const centerX = openedPts[i]?.x ?? 0;
                        const isHovered = activeIdx === i;
                        const showLabel =
                            i === 0 ||
                            i === data.length - 1 ||
                            i % labelStep === 0;

                        return (
                            <g key={`x-${d.date}`}>
                                {showLabel && (
                                    <text
                                        x={centerX}
                                        y={height - 9}
                                        textAnchor="middle"
                                        className={cn(
                                            'text-[10px] font-medium transition-colors',
                                            isHovered
                                                ? 'fill-ink font-semibold'
                                                : 'fill-ink-subtle',
                                        )}
                                    >
                                        {d.label}
                                    </text>
                                )}

                                <rect
                                    x={pad.left + i * slotW}
                                    y={pad.top}
                                    width={slotW}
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
                {activePoint && activeCenterX !== null && (
                    <div
                        className="pointer-events-none absolute top-3 z-10 min-w-[180px] -translate-x-1/2 rounded-lg border border-border bg-card/98 px-3 py-2 text-xs shadow-popover backdrop-blur-sm"
                        style={{
                            left: `${Math.min(86, Math.max(14, (activeCenterX / width) * 100))}%`,
                        }}
                    >
                        <p className="font-semibold text-ink">
                            {activePoint.fullLabel}
                        </p>
                        <div className="mt-1.5 space-y-1">
                            <div className="flex items-center justify-between gap-4">
                                <span className="inline-flex items-center gap-1.5 text-ink-muted">
                                    <span className="size-2 rounded-full bg-[#1E3A8A] dark:bg-[#60A5FA]" />
                                    WO Masuk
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
                            <div className="flex items-center justify-between gap-4 border-t border-border/60 pt-1">
                                <span className="text-ink-subtle">Selisih</span>
                                <span
                                    className={cn(
                                        'font-mono font-semibold tabular-nums',
                                        activePoint.net > 0
                                            ? 'text-warning'
                                            : activePoint.net < 0
                                              ? 'text-success'
                                              : 'text-ink-muted',
                                    )}
                                >
                                    {activePoint.net > 0
                                        ? `+${activePoint.net}`
                                        : activePoint.net}
                                </span>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </section>
    );
}
