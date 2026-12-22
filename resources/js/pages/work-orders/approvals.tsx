import { Head, Link, router, useForm } from '@inertiajs/react';
import type { InertiaConfig } from '@inertiajs/core';
import {
    AlertCircle,
    ArrowUpRight,
    Camera,
    Check,
    CheckCircle2,
    ChevronLeft,
    ChevronRight,
    Clock,
    MapPin,
    Search,
    TriangleAlert,
    Wrench,
    X,
} from 'lucide-react';
import React, { useState } from 'react';
import { CategoryBadge } from '@/components/category-badge';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { ApprovalTabsHeader } from '@/components/work-orders/approval-tabs-header';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { useRequiredTenant } from '@/lib/tenant';
import { cn } from '@/lib/utils';
import {
    approvals as approvalsRoute,
    show as showWorkOrder,
} from '@/routes/work-orders';
import {
    approve as approveRequest,
    reject as rejectRequest,
} from '@/routes/work-orders/request';

type ApprovalRequest = {
    id: string;
    nomor_wo: string;
    title: string;
    description: string;
    location?: string | null;
    category: 'normal' | 'accident' | 'owner';
    requester_name: string | null;
    target_department: string | null;
    target_division?: string | null;
    target_unit_label?: string | null;
    target_tenant_code?: string | null;
    target_tenant_name?: string | null;
    is_cross_branch?: boolean;
    work_type_label?: string | null;
    attachments_count?: number;
    created_at: string;
    duplicate_numbers: string[];
};

type ApprovalSummary = {
    total: number;
    urgent: number;
    crossBranch: number;
    withDuplicates: number;
};

type PaginatedData = {
    data: ApprovalRequest[];
    current_page: number;
    last_page: number;
};

type PageProps = InertiaConfig['sharedPageProps'] & {
    flash?: { success?: string | null; error?: string | null };
    requests: PaginatedData;
    summary?: ApprovalSummary;
    filters?: {
        search?: string;
        category?: string | null;
    };
};

const CATEGORY_PILLS: { key: string; label: string }[] = [
    { key: '', label: 'Semua' },
    { key: 'normal', label: 'Normal' },
    { key: 'owner', label: 'Prioritas Owner' },
    { key: 'accident', label: 'Urgent' },
];

const formatDateShort = (value: string): string =>
    new Date(value).toLocaleDateString('id-ID', {
        day: '2-digit',
        month: 'short',
    });

function Pagination({
    currentPage,
    lastPage,
    onPageChange,
}: {
    currentPage: number;
    lastPage: number;
    onPageChange: (page: number) => void;
}) {
    if (lastPage <= 1) return null;

    const pages = Array.from({ length: lastPage }, (_, i) => i + 1);

    return (
        <nav
            className="flex items-center justify-center gap-1"
            aria-label="Halaman Persetujuan Atasan"
        >
            <Button
                variant="outline"
                size="sm"
                disabled={currentPage === 1}
                onClick={() => onPageChange(currentPage - 1)}
                aria-label="Halaman sebelumnya"
            >
                <ChevronLeft aria-hidden="true" className="size-4" />
            </Button>

            <div className="flex items-center gap-1" role="group" aria-label="Nomor halaman">
                {pages.map((page) => (
                    <Button
                        key={page}
                        variant={page === currentPage ? 'default' : 'outline'}
                        size="sm"
                        onClick={() => {
                            if (page !== currentPage) onPageChange(page);
                        }}
                        aria-label={`Halaman ${page}`}
                        aria-current={page === currentPage ? 'page' : undefined}
                    >
                        {page}
                    </Button>
                ))}
            </div>

            <Button
                variant="outline"
                size="sm"
                disabled={currentPage === lastPage}
                onClick={() => onPageChange(currentPage + 1)}
                aria-label="Halaman selanjutnya"
            >
                <ChevronRight aria-hidden="true" className="size-4" />
            </Button>
        </nav>
    );
}

function RejectDialog({
    request,
    onClose,
}: {
    request: ApprovalRequest | null;
    onClose: () => void;
}) {
    const tenant = useRequiredTenant('work-orders.request.reject');
    const form = useForm<{ reason: string }>({ reason: '' });

    const close = () => {
        form.reset();
        onClose();
    };

    return (
        <Dialog
            open={request !== null}
            onOpenChange={(open) => {
                if (!open) close();
            }}
        >
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>Tolak Permintaan {request?.nomor_wo}</DialogTitle>
                    <DialogDescription>
                        Alasan wajib diisi — pemohon menerima penjelasan ini dan dapat
                        merevisi lalu mengajukan ulang.
                    </DialogDescription>
                </DialogHeader>

                <form
                    className="space-y-4"
                    onSubmit={(event) => {
                        event.preventDefault();
                        if (request === null) return;
                        form.post(
                            rejectRequest({
                                tenant,
                                workOrder: request.id,
                            }).url,
                            {
                                preserveScroll: true,
                                onSuccess: close,
                            },
                        );
                    }}
                >
                    <div className="space-y-1.5">
                        <Label htmlFor="reject-reason">Alasan penolakan</Label>
                        <Textarea
                            id="reject-reason"
                            rows={3}
                            required
                            value={form.data.reason}
                            onChange={(event) =>
                                form.setData('reason', event.target.value)
                            }
                            aria-invalid={Boolean(form.errors.reason)}
                        />
                        {form.errors.reason && (
                            <p className="text-xs text-danger">
                                {form.errors.reason}
                            </p>
                        )}
                    </div>

                    <DialogFooter>
                        <Button type="button" variant="secondary" onClick={close}>
                            Batal
                        </Button>
                        <Button
                            type="submit"
                            variant="destructive"
                            disabled={form.processing}
                        >
                            Tolak Permintaan
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

export default function WorkOrderApprovals({
    requests,
    summary,
    filters,
    flash,
}: PageProps) {
    const tenant = useRequiredTenant('work-orders.approvals');
    const [rejectTarget, setRejectTarget] = useState<ApprovalRequest | null>(null);
    const [confirmApproveTarget, setConfirmApproveTarget] = useState<ApprovalRequest | null>(null);
    const activeCategory = filters?.category ?? '';
    const [searchDraft, setSearchDraft] = useState(filters?.search ?? '');

    const stats: ApprovalSummary = summary ?? {
        total: requests.data.length,
        urgent: 0,
        crossBranch: 0,
        withDuplicates: 0,
    };

    const navigateWith = (next: {
        category?: string;
        search?: string;
        page?: number;
    }) => {
        const categoryVal = next.category ?? activeCategory;
        const searchVal = (next.search ?? searchDraft).trim();
        router.get(
            approvalsRoute.url({ tenant }),
            {
                ...(categoryVal ? { category: categoryVal } : {}),
                ...(searchVal ? { search: searchVal } : {}),
                ...(next.page && next.page > 1 ? { page: String(next.page) } : {}),
            },
            { preserveState: true, preserveScroll: true },
        );
    };

    const inlineMeta = (
        <>
            <span className="inline-flex items-center gap-1 rounded-md border border-border bg-surface-raised px-2 py-0.5 text-ink">
                Menunggu
                <strong className="font-mono font-bold tabular-nums">{stats.total}</strong>
            </span>
            {stats.urgent > 0 && (
                <span className="inline-flex items-center gap-1 rounded-md border border-danger/25 bg-danger-subtle px-2 py-0.5 text-danger">
                    Urgent/Owner
                    <strong className="font-mono font-bold tabular-nums">{stats.urgent}</strong>
                </span>
            )}
            {stats.crossBranch > 0 && (
                <span className="inline-flex items-center gap-1 rounded-md border border-brand/25 bg-brand-soft px-2 py-0.5 text-brand-deep dark:text-brand-strong">
                    Lintas Cabang
                    <strong className="font-mono font-bold tabular-nums">{stats.crossBranch}</strong>
                </span>
            )}
            {stats.withDuplicates > 0 && (
                <span className="inline-flex items-center gap-1 rounded-md border border-warning/30 bg-warning/10 px-2 py-0.5 text-warning-ink">
                    Duplikat
                    <strong className="font-mono font-bold tabular-nums">{stats.withDuplicates}</strong>
                </span>
            )}
        </>
    );

    return (
        <>
            <Head title="Persetujuan — Pengajuan WO" />

            <div className="mx-auto w-full max-w-[1280px] space-y-3">
                {flash?.success && (
                    <div
                        role="status"
                        className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-success-subtle px-4 py-2 text-xs font-medium text-success"
                    >
                        <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
                        <span>{flash.success}</span>
                    </div>
                )}
                {flash?.error && (
                    <div
                        role="alert"
                        className="flex items-center gap-2 rounded-lg border border-red-200 bg-danger-subtle px-4 py-2 text-xs font-medium text-danger"
                    >
                        <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
                        <span>{flash.error}</span>
                    </div>
                )}

                <div className="overflow-hidden rounded-xl border border-border bg-card shadow-card">
                    {/* Tab Strip + Inline KPI Meta */}
                    <ApprovalTabsHeader activeTab="requests" className="px-3" meta={inlineMeta} />

                    {/* Compact Filter Toolbar */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface-raised/40 px-3 py-2">
                        <div
                            className="flex flex-wrap items-center gap-1"
                            role="tablist"
                            aria-label="Filter Kategori"
                        >
                            {CATEGORY_PILLS.map((pill) => {
                                const isActive = activeCategory === pill.key;
                                return (
                                    <button
                                        key={pill.key || 'all'}
                                        type="button"
                                        role="tab"
                                        aria-selected={isActive}
                                        onClick={() => navigateWith({ category: pill.key, page: 1 })}
                                        className={cn(
                                            'cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                                            isActive
                                                ? 'bg-brand text-brand-foreground shadow-2xs'
                                                : 'text-ink-muted hover:bg-surface-sunken hover:text-ink',
                                        )}
                                    >
                                        {pill.label}
                                    </button>
                                );
                            })}
                        </div>

                        <form
                            className="flex w-full items-center gap-1.5 sm:w-72"
                            onSubmit={(e) => {
                                e.preventDefault();
                                navigateWith({ search: searchDraft, page: 1 });
                            }}
                        >
                            <div className="relative flex-1">
                                <Search
                                    className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-ink-subtle"
                                    aria-hidden="true"
                                />
                                <Input
                                    value={searchDraft}
                                    onChange={(e) => setSearchDraft(e.target.value)}
                                    placeholder="Cari nomor, pemohon, unit..."
                                    className="h-8 bg-card pl-8 text-xs"
                                />
                            </div>
                            {filters?.search && (
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    className="h-8 px-2"
                                    onClick={() => {
                                        setSearchDraft('');
                                        navigateWith({ search: '', page: 1 });
                                    }}
                                    aria-label="Reset pencarian"
                                >
                                    <X className="size-3.5" />
                                </Button>
                            )}
                            <Button type="submit" size="sm" variant="outline" className="h-8 text-xs">
                                Cari
                            </Button>
                        </form>
                    </div>

                    {/* Dense Table / Mobile Compact List */}
                    {requests.data.length === 0 ? (
                        <div className="px-6 py-8 text-center">
                            <Clock className="mx-auto size-7 text-ink-subtle" aria-hidden="true" />
                            <p className="mt-2 text-sm font-medium text-ink">
                                Tidak ada permintaan Work Order yang menunggu persetujuan atasan.
                            </p>
                            <p className="mt-0.5 text-xs text-ink-muted">
                                Pengajuan baru dari staf unit Anda akan muncul di sini sebelum diteruskan ke unit tujuan.
                            </p>
                        </div>
                    ) : (
                        <>
                            {/* Desktop Dense Table */}
                            <div className="hidden md:block">
                                <Table>
                                    <TableHeader>
                                        <TableRow className="bg-surface-raised/60 hover:bg-surface-raised/60">
                                            <TableHead className="w-[195px]">
                                                No. WO &amp; Prioritas
                                            </TableHead>
                                            <TableHead className="min-w-[260px]">
                                                Pekerjaan &amp; Keterangan
                                            </TableHead>
                                            <TableHead className="w-[240px]">
                                                Pemohon &amp; Tujuan
                                            </TableHead>
                                            <TableHead className="w-[88px]">Tanggal</TableHead>
                                            <TableHead className="w-[168px] text-right">
                                                Aksi
                                            </TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {requests.data.map((request) => {
                                            const detailUrl = showWorkOrder({
                                                tenant,
                                                workOrder: request.id,
                                            }).url;
                                            const hasDuplicate =
                                                request.duplicate_numbers.length > 0;
                                            const targetLabel = [
                                                request.is_cross_branch &&
                                                request.target_tenant_code
                                                    ? request.target_tenant_code.toUpperCase()
                                                    : null,
                                                request.target_unit_label ??
                                                    request.target_department ??
                                                    '—',
                                            ]
                                                .filter(Boolean)
                                                .join(' · ');

                                            return (
                                                <TableRow
                                                    key={request.id}
                                                    onClick={() => router.visit(detailUrl)}
                                                    className={cn(
                                                        'cursor-pointer transition-colors hover:bg-surface-raised/60',
                                                        hasDuplicate &&
                                                            'border-l-2 border-l-warning bg-warning/[0.03] hover:bg-warning/[0.06]',
                                                    )}
                                                >
                                                    <TableCell className="py-2 align-middle">
                                                        <div className="flex flex-col items-start gap-1">
                                                            <span className="font-mono text-xs font-semibold text-ink">
                                                                {request.nomor_wo}
                                                            </span>
                                                            <div className="flex flex-wrap items-center gap-1">
                                                                <CategoryBadge
                                                                    category={request.category}
                                                                />
                                                                {request.is_cross_branch && (
                                                                    <span className="rounded border border-brand/25 bg-brand-soft px-1 py-0 font-mono text-[10px] font-semibold text-brand-deep dark:text-brand-strong">
                                                                        Lintas
                                                                    </span>
                                                                )}
                                                                {(request.attachments_count ?? 0) >
                                                                    0 && (
                                                                    <span className="inline-flex items-center gap-0.5 text-[10px] text-ink-subtle tabular-nums">
                                                                        <Camera
                                                                            className="size-3"
                                                                            aria-hidden="true"
                                                                        />
                                                                        {request.attachments_count}
                                                                    </span>
                                                                )}
                                                            </div>
                                                        </div>
                                                    </TableCell>

                                                    <TableCell className="max-w-[380px] py-2 align-middle">
                                                        <p className="truncate text-sm font-medium text-ink">
                                                            {request.title}
                                                        </p>
                                                        {hasDuplicate ? (
                                                            <p className="flex items-center gap-1 truncate text-[11px] font-medium text-warning-ink">
                                                                <TriangleAlert
                                                                    aria-hidden="true"
                                                                    className="size-3 shrink-0"
                                                                />
                                                                <span className="truncate">
                                                                    Duplikat:{' '}
                                                                    <span className="font-mono">
                                                                        {request.duplicate_numbers.join(
                                                                            ', ',
                                                                        )}
                                                                    </span>
                                                                </span>
                                                            </p>
                                                        ) : (
                                                            <p className="truncate text-xs text-ink-muted">
                                                                {request.description}
                                                            </p>
                                                        )}
                                                    </TableCell>

                                                    <TableCell className="max-w-[260px] py-2 align-middle">
                                                        <p className="truncate text-xs font-medium text-ink">
                                                            {request.requester_name ?? '—'}{' '}
                                                            <span className="font-normal text-ink-subtle">
                                                                →
                                                            </span>{' '}
                                                            <span className="text-ink-muted">
                                                                {targetLabel}
                                                            </span>
                                                        </p>
                                                        {(request.work_type_label ||
                                                            request.location) && (
                                                            <p className="flex items-center gap-1.5 truncate text-[11px] text-ink-subtle">
                                                                {request.work_type_label && (
                                                                    <span className="inline-flex shrink-0 items-center gap-0.5">
                                                                        <Wrench
                                                                            className="size-2.5"
                                                                            aria-hidden="true"
                                                                        />
                                                                        {request.work_type_label}
                                                                    </span>
                                                                )}
                                                                {request.location && (
                                                                    <span className="inline-flex truncate items-center gap-0.5">
                                                                        <MapPin
                                                                            className="size-2.5 shrink-0"
                                                                            aria-hidden="true"
                                                                        />
                                                                        <span className="truncate">
                                                                            {request.location}
                                                                        </span>
                                                                    </span>
                                                                )}
                                                            </p>
                                                        )}
                                                    </TableCell>

                                                    <TableCell className="py-2 align-middle">
                                                        <time className="font-mono text-xs whitespace-nowrap text-ink-muted tabular-nums">
                                                            {formatDateShort(request.created_at)}
                                                        </time>
                                                    </TableCell>

                                                    <TableCell
                                                        className="py-2 text-right align-middle"
                                                        onClick={(event) => event.stopPropagation()}
                                                    >
                                                        <div className="inline-flex items-center justify-end gap-1">
                                                            <Button
                                                                type="button"
                                                                size="sm"
                                                                className="h-7.5 px-2 text-xs"
                                                                onClick={() =>
                                                                    setConfirmApproveTarget(request)
                                                                }
                                                            >
                                                                <Check
                                                                    className="size-3.5"
                                                                    aria-hidden="true"
                                                                />
                                                                Setujui
                                                            </Button>
                                                            <Button
                                                                type="button"
                                                                size="icon"
                                                                variant="outline"
                                                                title="Tolak pengajuan"
                                                                aria-label={`Tolak ${request.nomor_wo}`}
                                                                className="size-7.5"
                                                                onClick={() =>
                                                                    setRejectTarget(request)
                                                                }
                                                            >
                                                                <X
                                                                    className="size-3.5 text-danger"
                                                                    aria-hidden="true"
                                                                />
                                                            </Button>
                                                            <Button
                                                                asChild
                                                                size="icon"
                                                                variant="outline"
                                                                title="Detail / Ubah Tujuan / Split / Gabung"
                                                                aria-label={`Detail ${request.nomor_wo}`}
                                                                className="size-7.5"
                                                            >
                                                                <Link href={detailUrl}>
                                                                    <ArrowUpRight
                                                                        className="size-3.5"
                                                                        aria-hidden="true"
                                                                    />
                                                                </Link>
                                                            </Button>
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
                                {requests.data.map((request) => {
                                    const detailUrl = showWorkOrder({
                                        tenant,
                                        workOrder: request.id,
                                    }).url;
                                    const hasDuplicate = request.duplicate_numbers.length > 0;

                                    return (
                                        <div
                                            key={request.id}
                                            onClick={() => router.visit(detailUrl)}
                                            className={cn(
                                                'flex cursor-pointer flex-col gap-2 px-3.5 py-2.5 transition-colors hover:bg-surface-raised/60',
                                                hasDuplicate &&
                                                    'border-l-2 border-l-warning bg-warning/[0.03]',
                                            )}
                                        >
                                            <div className="flex items-center justify-between gap-2">
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                    <span className="font-mono text-xs font-semibold text-ink">
                                                        {request.nomor_wo}
                                                    </span>
                                                    <CategoryBadge category={request.category} />
                                                    {request.is_cross_branch && (
                                                        <span className="rounded border border-brand/25 bg-brand-soft px-1 py-0 font-mono text-[10px] font-semibold text-brand-deep dark:text-brand-strong">
                                                            Lintas
                                                        </span>
                                                    )}
                                                </div>
                                                <time className="font-mono text-[11px] text-ink-subtle tabular-nums">
                                                    {formatDateShort(request.created_at)}
                                                </time>
                                            </div>

                                            <div>
                                                <p className="truncate text-sm font-medium text-ink">
                                                    {request.title}
                                                </p>
                                                <p className="truncate text-xs text-ink-muted">
                                                    {request.requester_name ?? '—'} →{' '}
                                                    {request.target_unit_label ??
                                                        request.target_department ??
                                                        '—'}
                                                </p>
                                                {hasDuplicate && (
                                                    <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] font-medium text-warning-ink">
                                                        <TriangleAlert
                                                            className="size-3 shrink-0"
                                                            aria-hidden="true"
                                                        />
                                                        Duplikat:{' '}
                                                        {request.duplicate_numbers.join(', ')}
                                                    </p>
                                                )}
                                            </div>

                                            <div
                                                className="flex items-center justify-end gap-1.5"
                                                onClick={(event) => event.stopPropagation()}
                                            >
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    variant="outline"
                                                    className="h-7 px-2 text-xs text-danger"
                                                    onClick={() => setRejectTarget(request)}
                                                >
                                                    Tolak
                                                </Button>
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    className="h-7 px-2.5 text-xs"
                                                    onClick={() => setConfirmApproveTarget(request)}
                                                >
                                                    <Check
                                                        className="size-3.5"
                                                        aria-hidden="true"
                                                    />
                                                    Setujui
                                                </Button>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>

                            {requests.last_page > 1 && (
                                <div className="border-t border-border bg-surface-raised/40 px-3 py-2">
                                    <Pagination
                                        currentPage={requests.current_page}
                                        lastPage={requests.last_page}
                                        onPageChange={(page) => navigateWith({ page })}
                                    />
                                </div>
                            )}
                        </>
                    )}
                </div>
            </div>

            <ConfirmDialog
                title="Setujui permintaan ini?"
                description={
                    confirmApproveTarget
                        ? `Permintaan "${confirmApproveTarget.title}" akan dirilis ke ${confirmApproveTarget.target_unit_label ?? confirmApproveTarget.target_department ?? 'unit tujuan'} dan masuk antrian penerimaan di sana.`
                        : ''
                }
                confirmLabel="Setujui"
                open={confirmApproveTarget !== null}
                onOpenChange={(open) => {
                    if (!open) setConfirmApproveTarget(null);
                }}
                onConfirm={() => {
                    if (!confirmApproveTarget) return;
                    const targetId = confirmApproveTarget.id;
                    setConfirmApproveTarget(null);
                    router.post(
                        approveRequest({ tenant, workOrder: targetId }).url,
                        {},
                        { preserveScroll: true },
                    );
                }}
            />

            <RejectDialog
                request={rejectTarget}
                onClose={() => setRejectTarget(null)}
            />
        </>
    );
}

WorkOrderApprovals.layout = {
    breadcrumbs: [{ title: 'Work Order' }, { title: 'Persetujuan' }],
    title: 'Persetujuan — Pengajuan WO',
    description:
        'Pengajuan Work Order tim Anda yang menunggu otorisasi, penyesuaian tujuan, multi-unit split, atau konsolidasi sebelum diteruskan ke unit pelaksana',
};
