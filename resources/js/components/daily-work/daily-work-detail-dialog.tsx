import { Link } from '@inertiajs/react';
import {
    AlertTriangle,
    ArrowUpRight,
    CalendarDays,
    CalendarOff,
    Camera,
    Clock,
    MapPin,
    PenLine,
    RefreshCw,
    ShieldCheck,
    Sparkles,
    UserRound,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import {
    DAILY_WORK_STATUS_META,
    type DailyWorkStatus,
    formatDateId,
    formatTimeShort,
} from '@/lib/daily-work-date';
import { useRequiredTenant } from '@/lib/tenant';
import { cn } from '@/lib/utils';
import { show as workOrdersShow } from '@/routes/work-orders';

export type DailyWorkListItem = {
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

export type DailyWorkEmployeeContext = {
    name: string;
    department_name?: string | null;
    division_name?: string | null;
};

export function DailyWorkSourceBadge({
    source,
    className,
}: {
    source: 'template' | 'adhoc' | 'self_log';
    className?: string;
}) {
    if (source === 'adhoc') {
        return (
            <Badge
                className={cn(
                    'gap-1 border-transparent bg-owner-urgent-subtle px-1.5 py-0 text-[11px] font-medium text-owner-urgent',
                    className,
                )}
            >
                <Sparkles aria-hidden="true" className="size-3" />
                Tambahan
            </Badge>
        );
    }

    if (source === 'self_log') {
        return (
            <Badge
                className={cn(
                    'gap-1 border-violet-500/25 bg-violet-500/10 px-1.5 py-0 text-[11px] font-medium text-violet-700 dark:text-violet-300',
                    className,
                )}
            >
                <PenLine aria-hidden="true" className="size-3" />
                Mandiri
            </Badge>
        );
    }

    return (
        <Badge
            className={cn(
                'gap-1 border-transparent bg-info-subtle px-1.5 py-0 text-[11px] font-medium text-info',
                className,
            )}
        >
            <RefreshCw aria-hidden="true" className="size-3" />
            Rutin
        </Badge>
    );
}

export function DailyWorkStatusBadge({
    status,
    short = true,
    className,
}: {
    status: DailyWorkStatus;
    short?: boolean;
    className?: string;
}) {
    const meta = DAILY_WORK_STATUS_META[status] ?? DAILY_WORK_STATUS_META.pending;
    const Icon = meta.icon;

    return (
        <span
            className={cn(
                'inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap',
                meta.badge,
                className,
            )}
        >
            <Icon aria-hidden="true" className="size-3" />
            {short ? meta.shortLabel : meta.label}
        </span>
    );
}

export function DailyWorkPhotoThumbnails({
    urls,
    title,
    requirePhoto,
    isCompleted,
    onOpenLightbox,
}: {
    urls: string[];
    title: string;
    requirePhoto: boolean;
    isCompleted: boolean;
    onOpenLightbox: (urls: string[], index: number, title: string) => void;
}) {
    if (urls.length > 0) {
        const visible = urls.slice(0, 2);
        const remaining = urls.length - visible.length;

        return (
            <div className="flex shrink-0 items-center gap-1">
                {visible.map((url, idx) => (
                    <button
                        key={url}
                        type="button"
                        onClick={(event) => {
                            event.stopPropagation();
                            onOpenLightbox(urls, idx, title);
                        }}
                        title={`Lihat foto ${idx + 1} dari ${urls.length}`}
                        aria-label={`Lihat foto bukti ${idx + 1} untuk ${title}`}
                        className="group relative size-8 shrink-0 cursor-pointer overflow-hidden rounded border border-border bg-surface-sunken focus-visible:ring-2 focus-visible:ring-brand/50"
                    >
                        <img
                            src={url}
                            alt={`Bukti ${idx + 1} - ${title}`}
                            className="size-full object-cover transition-transform duration-150 group-hover:scale-110"
                        />
                    </button>
                ))}
                {remaining > 0 && (
                    <button
                        type="button"
                        onClick={(event) => {
                            event.stopPropagation();
                            onOpenLightbox(urls, 2, title);
                        }}
                        aria-label={`Lihat ${remaining} foto lainnya untuk ${title}`}
                        className="inline-flex h-8 min-w-7 cursor-pointer items-center justify-center rounded border border-border bg-surface-raised px-1 font-mono text-[10px] font-semibold text-ink-muted tabular-nums hover:border-border-strong hover:text-ink"
                    >
                        +{remaining}
                    </button>
                )}
            </div>
        );
    }

    if (requirePhoto && !isCompleted) {
        return (
            <span className="inline-flex shrink-0 items-center gap-1 rounded border border-border bg-surface-raised px-1.5 py-0.5 text-[10px] font-medium whitespace-nowrap text-ink-muted">
                <Camera aria-hidden="true" className="size-3" />
                Wajib Foto
            </span>
        );
    }

    return <span className="text-xs text-ink-subtle">—</span>;
}

export function DailyWorkDetailDialog({
    item,
    employee,
    open,
    onOpenChange,
    onOpenLightbox,
    footer,
}: {
    item: DailyWorkListItem | null;
    employee?: DailyWorkEmployeeContext | null;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onOpenLightbox: (urls: string[], index: number, title: string) => void;
    footer?: ReactNode;
}) {
    const tenant = useRequiredTenant('daily-work.detail');

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
                {item && (
                    <>
                        <DialogHeader className="gap-2 pr-6 text-left">
                            <div className="flex flex-wrap items-center gap-1.5">
                                <DailyWorkStatusBadge status={item.status} short={false} />
                                <DailyWorkSourceBadge source={item.source} />
                                {item.due_time && item.submitted_at && (
                                    <Badge
                                        className={cn(
                                            'border-transparent px-1.5 py-0 text-[11px]',
                                            item.is_late
                                                ? 'bg-red-500/10 text-red-700 dark:text-red-300'
                                                : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
                                        )}
                                    >
                                        {item.is_late ? `Lewat ${item.due_time}` : 'Tepat waktu'}
                                    </Badge>
                                )}
                            </div>
                            <DialogTitle className="text-base leading-snug font-semibold text-ink">
                                {item.title}
                            </DialogTitle>
                            <DialogDescription asChild>
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted">
                                    {employee && (
                                        <span className="inline-flex items-center gap-1 font-medium text-ink">
                                            <UserRound
                                                aria-hidden="true"
                                                className="size-3.5 text-ink-subtle"
                                            />
                                            {employee.name}
                                            {employee.department_name
                                                ? ` · ${employee.department_name}`
                                                : ''}
                                            {employee.division_name
                                                ? ` · Div. ${employee.division_name}`
                                                : ''}
                                        </span>
                                    )}
                                    <span className="inline-flex items-center gap-1">
                                        <CalendarDays aria-hidden="true" className="size-3.5" />
                                        {formatDateId(item.work_date)}
                                    </span>
                                    {item.due_time && (
                                        <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                                            <Clock aria-hidden="true" className="size-3.5" />
                                            Target {item.due_time}
                                        </span>
                                    )}
                                </div>
                            </DialogDescription>
                        </DialogHeader>

                        <div className="flex flex-col gap-3">
                            {/* Metadata pills */}
                            <div className="flex flex-wrap items-center gap-1.5 text-xs text-ink-muted">
                                {item.location && (
                                    <span className="inline-flex items-center gap-1 rounded-md border border-border bg-surface-raised px-2 py-0.5 text-ink">
                                        <MapPin aria-hidden="true" className="size-3 text-ink-subtle" />
                                        {item.location}
                                    </span>
                                )}
                                <span className="inline-flex items-center gap-1 rounded-md border border-border bg-surface-raised px-2 py-0.5">
                                    <Camera aria-hidden="true" className="size-3 text-ink-subtle" />
                                    {item.require_photo ? 'Wajib Foto' : 'Foto Opsional'}
                                </span>
                                <span className="inline-flex items-center gap-1 rounded-md border border-border bg-surface-raised px-2 py-0.5">
                                    <ShieldCheck
                                        aria-hidden="true"
                                        className="size-3 text-ink-subtle"
                                    />
                                    {item.require_verification
                                        ? 'Perlu Verifikasi'
                                        : 'Langsung Selesai'}
                                </span>
                                {item.escalated_work_order && (
                                    <Link
                                        href={workOrdersShow({
                                            tenant,
                                            workOrder: item.escalated_work_order.id,
                                        })}
                                        className="inline-flex items-center gap-1 rounded-md border border-brand/30 bg-brand-soft px-2 py-0.5 font-mono text-[11px] font-semibold text-brand hover:underline"
                                    >
                                        {item.escalated_work_order.nomor_wo}
                                        <ArrowUpRight aria-hidden="true" className="size-3" />
                                    </Link>
                                )}
                            </div>

                            {/* Deskripsi */}
                            {item.description && (
                                <div className="space-y-1">
                                    <p className="text-[11px] font-semibold tracking-wider text-ink-subtle uppercase">
                                        Deskripsi Tugas
                                    </p>
                                    <p className="rounded-lg border border-border/80 bg-surface-raised/50 p-3 text-sm leading-relaxed whitespace-pre-line text-ink">
                                        {item.description}
                                    </p>
                                </div>
                            )}

                            {/* Rejection alert */}
                            {item.status === 'rejected' && item.rejection_reason && (
                                <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-700 dark:text-red-300">
                                    <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
                                        <span className="inline-flex items-center gap-1">
                                            <AlertTriangle aria-hidden="true" className="size-3.5" />
                                            Dikembalikan untuk Revisi
                                            {item.rejection_count > 1
                                                ? ` (Revisi ke-${item.rejection_count})`
                                                : ''}
                                        </span>
                                        {item.rejecter_name && <span>oleh {item.rejecter_name}</span>}
                                    </div>
                                    <p className="mt-1 whitespace-pre-line">{item.rejection_reason}</p>
                                </div>
                            )}

                            {/* Excused alert */}
                            {item.status === 'excused' && (
                                <div className="flex items-start gap-2 rounded-lg border border-border bg-surface-sunken p-3 text-xs text-ink-muted">
                                    <CalendarOff aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                                    <span>
                                        Dikecualikan dari KPI:{' '}
                                        <strong className="text-ink">{item.excuse_reason}</strong>
                                        {item.excuser_name ? ` (oleh ${item.excuser_name})` : ''}
                                    </span>
                                </div>
                            )}

                            {/* Hasil & Bukti Lapangan */}
                            <div className="space-y-1.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <p className="text-[11px] font-semibold tracking-wider text-ink-subtle uppercase">
                                        Hasil &amp; Bukti Lapangan
                                    </p>
                                    {item.submitted_at && (
                                        <span className="text-[11px] text-ink-muted">
                                            Diserahkan {formatTimeShort(item.submitted_at)}
                                        </span>
                                    )}
                                </div>

                                {item.result_notes || item.attachments_urls.length > 0 ? (
                                    <div className="flex flex-col gap-2.5 rounded-lg border border-border/80 bg-surface-sunken/60 p-3">
                                        {item.result_notes && (
                                            <p className="text-sm leading-relaxed whitespace-pre-line text-ink">
                                                {item.result_notes}
                                            </p>
                                        )}
                                        {item.attachments_urls.length > 0 && (
                                            <div className="flex flex-wrap gap-2">
                                                {item.attachments_urls.map((url, idx) => (
                                                    <button
                                                        key={url}
                                                        type="button"
                                                        onClick={() =>
                                                            onOpenLightbox(
                                                                item.attachments_urls,
                                                                idx,
                                                                item.title,
                                                            )
                                                        }
                                                        className="group cursor-pointer overflow-hidden rounded-lg border border-border bg-card focus-visible:ring-2 focus-visible:ring-brand/50"
                                                    >
                                                        <img
                                                            src={url}
                                                            alt={`Bukti ${idx + 1} - ${item.title}`}
                                                            className="size-20 object-cover transition-transform duration-150 group-hover:scale-105"
                                                        />
                                                    </button>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                ) : (
                                    <p className="rounded-lg border border-dashed border-border bg-surface-raised/40 px-3 py-2.5 text-xs text-ink-subtle">
                                        Belum ada catatan hasil atau foto bukti.
                                    </p>
                                )}
                            </div>

                            {/* Verifikasi */}
                            {item.verified_at && (
                                <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2.5 text-xs text-emerald-800 dark:text-emerald-200">
                                    <p className="flex flex-wrap items-center gap-1.5 font-medium">
                                        <ShieldCheck aria-hidden="true" className="size-3.5 shrink-0" />
                                        {item.verifier_name
                                            ? `Diverifikasi oleh ${item.verifier_name} (${formatTimeShort(item.verified_at)})`
                                            : `Selesai otomatis (${formatTimeShort(item.verified_at)})`}
                                    </p>
                                    {item.verification_notes && (
                                        <p className="mt-1 whitespace-pre-line">
                                            {item.verification_notes}
                                        </p>
                                    )}
                                </div>
                            )}
                        </div>

                        {footer && (
                            <DialogFooter className="border-t border-border pt-3">
                                {footer}
                            </DialogFooter>
                        )}
                    </>
                )}
            </DialogContent>
        </Dialog>
    );
}
