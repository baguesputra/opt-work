import { Head, Link, router, useForm } from '@inertiajs/react';
import type { InertiaConfig } from '@inertiajs/core';
import {
    AlertCircle,
    Building2,
    Camera,
    CheckCircle2,
    ChevronLeft,
    ChevronRight,
    Clock,
    MapPin,
    Search,
    TriangleAlert,
    UserCheck,
    Wrench,
    X,
} from 'lucide-react';
import React, { useState } from 'react';
import { CategoryBadge } from '@/components/category-badge';
import { ConfirmDialog } from '@/components/confirm-dialog';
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
    { key: 'accident', label: 'Urgent Kecelakaan' },
    { key: 'owner', label: 'Instruksi Owner' },
];

const formatDate = (value: string): string =>
    new Date(value).toLocaleDateString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
    });

function DuplicateHint({ numbers }: { numbers: string[] }) {
    if (numbers.length === 0) return null;

    return (
        <p className="flex items-start gap-1.5 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-warning-ink">
            <TriangleAlert aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
            <span>
                Kemungkinan duplikat:{' '}
                <span className="font-mono font-semibold">{numbers.join(', ')}</span> —
                buka detail bila ingin menggabungkan ke WO Induk.
            </span>
        </p>
    );
}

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

function ApprovalCard({
    request,
    tenant,
    onReject,
}: {
    request: ApprovalRequest;
    tenant: string;
    onReject: (request: ApprovalRequest) => void;
}) {
    const [confirmingApprove, setConfirmingApprove] = useState(false);

    const approve = () => {
        router.post(
            approveRequest({ tenant, workOrder: request.id }).url,
            {},
            { preserveScroll: true },
        );
    };

    return (
        <article className="rounded-xl border border-border bg-card p-4 shadow-card transition-colors hover:border-border-strong sm:p-5">
            <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center rounded-sm border border-border bg-surface-raised px-2 py-0.5 font-mono text-xs font-semibold text-ink">
                            {request.nomor_wo}
                        </span>
                        <CategoryBadge category={request.category} />
                        {request.is_cross_branch && request.target_tenant_code && (
                            <span className="inline-flex items-center rounded-sm border border-brand/25 bg-brand-soft px-2 py-0.5 font-mono text-[10px] font-semibold text-brand-deep uppercase dark:text-brand-strong">
                                Lintas Unit · {request.target_tenant_code}
                            </span>
                        )}
                    </div>
                    <time className="text-xs text-ink-subtle tabular-nums">
                        {formatDate(request.created_at)}
                    </time>
                </div>

                <div>
                    <Link
                        href={showWorkOrder({ tenant, workOrder: request.id })}
                        className="text-sm font-bold leading-snug text-ink hover:text-brand focus-visible:ring-2 focus-visible:ring-brand focus-visible:outline-none sm:text-base"
                    >
                        {request.title}
                    </Link>
                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-ink-muted">
                        {request.description}
                    </p>
                </div>

                <dl className="grid grid-cols-1 gap-x-4 gap-y-1.5 text-xs text-ink-subtle sm:grid-cols-2 lg:grid-cols-4">
                    <div className="flex items-center gap-1.5 truncate">
                        <UserCheck className="size-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">
                            Pemohon:{' '}
                            <strong className="font-medium text-ink">
                                {request.requester_name ?? '—'}
                            </strong>
                        </span>
                    </div>
                    <div className="flex items-center gap-1.5 truncate">
                        <Building2 className="size-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">
                            Tujuan:{' '}
                            <strong className="font-medium text-ink">
                                {request.is_cross_branch && request.target_tenant_name
                                    ? `${request.target_tenant_name} · `
                                    : ''}
                                {request.target_unit_label ?? request.target_department ?? '—'}
                            </strong>
                        </span>
                    </div>
                    {request.work_type_label && (
                        <div className="flex items-center gap-1.5 truncate">
                            <Wrench className="size-3.5 shrink-0" aria-hidden="true" />
                            <span className="truncate font-medium text-ink-muted">
                                {request.work_type_label}
                            </span>
                        </div>
                    )}
                    {request.location && (
                        <div className="flex items-center gap-1.5 truncate">
                            <MapPin className="size-3.5 shrink-0" aria-hidden="true" />
                            <span className="truncate font-medium text-ink-muted">
                                {request.location}
                            </span>
                        </div>
                    )}
                </dl>

                <DuplicateHint numbers={request.duplicate_numbers} />

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                    <div className="flex flex-wrap items-center gap-2">
                        <Button
                            size="sm"
                            className="h-9"
                            onClick={() => setConfirmingApprove(true)}
                        >
                            Setujui &amp; Teruskan
                        </Button>
                        <Button
                            size="sm"
                            variant="destructive"
                            className="h-9"
                            onClick={() => onReject(request)}
                        >
                            Tolak
                        </Button>
                        <Button asChild size="sm" variant="outline" className="h-9">
                            <Link href={showWorkOrder({ tenant, workOrder: request.id })}>
                                Ubah Tujuan / Split / Gabung
                            </Link>
                        </Button>
                    </div>

                    {(request.attachments_count ?? 0) > 0 && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-ink-subtle tabular-nums">
                            <Camera className="size-3.5" aria-hidden="true" />
                            {request.attachments_count} foto
                        </span>
                    )}
                </div>
            </div>

            <ConfirmDialog
                title="Setujui permintaan ini?"
                description={`Permintaan "${request.title}" akan dirilis ke ${request.target_unit_label ?? request.target_department ?? 'unit tujuan'} dan masuk antrian penerimaan di sana.`}
                confirmLabel="Setujui"
                open={confirmingApprove}
                onOpenChange={setConfirmingApprove}
                onConfirm={() => {
                    setConfirmingApprove(false);
                    approve();
                }}
            />
        </article>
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

    const kpis = [
        { label: 'Menunggu Keputusan', value: stats.total, tone: 'text-ink' },
        {
            label: 'Urgent / Owner',
            value: stats.urgent,
            tone: stats.urgent > 0 ? 'text-danger' : 'text-ink-muted',
        },
        { label: 'Lintas Cabang', value: stats.crossBranch, tone: 'text-brand-deep dark:text-brand-strong' },
        {
            label: 'Terindikasi Duplikat',
            value: stats.withDuplicates,
            tone: stats.withDuplicates > 0 ? 'text-warning-ink' : 'text-ink-muted',
        },
    ];

    return (
        <>
            <Head title="Persetujuan Atasan" />

            <div className="mx-auto w-full max-w-[1280px] space-y-3">
                {flash?.success && (
                    <div
                        role="status"
                        className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-success-subtle px-4 py-2.5 text-xs font-medium text-success"
                    >
                        <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
                        <span>{flash.success}</span>
                    </div>
                )}
                {flash?.error && (
                    <div
                        role="alert"
                        className="flex items-center gap-2 rounded-lg border border-red-200 bg-danger-subtle px-4 py-2.5 text-xs font-medium text-danger"
                    >
                        <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
                        <span>{flash.error}</span>
                    </div>
                )}

                {/* Slim 1-Row Horizontal KPI Strip */}
                <section className="grid grid-cols-2 divide-x divide-y divide-border overflow-hidden rounded-lg border border-border bg-card shadow-card sm:grid-cols-4 sm:divide-y-0">
                    {kpis.map((item) => (
                        <div
                            key={item.label}
                            className="flex items-center justify-between gap-2 px-3.5 py-2"
                        >
                            <p className="truncate text-[11.5px] font-medium text-ink-muted">
                                {item.label}
                            </p>
                            <p
                                className={cn(
                                    'shrink-0 font-mono text-base font-bold tabular-nums',
                                    item.tone,
                                )}
                            >
                                {item.value}
                            </p>
                        </div>
                    ))}
                </section>

                {/* Filter Toolbar */}
                <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-3 shadow-card">
                    <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="Filter Kategori">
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
                                        'cursor-pointer rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors',
                                        isActive
                                            ? 'bg-brand text-brand-foreground shadow-2xs'
                                            : 'text-ink-muted hover:bg-surface-raised hover:text-ink',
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
                                className="h-8 pl-8 text-xs"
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
                </section>

                {/* List */}
                {requests.data.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-border bg-card p-10 text-center">
                        <Clock className="mx-auto size-8 text-ink-subtle" aria-hidden="true" />
                        <p className="mt-2 text-sm font-medium text-ink">
                            Tidak ada permintaan Work Order yang menunggu persetujuan atasan.
                        </p>
                        <p className="mt-0.5 text-xs text-ink-muted">
                            Pengajuan baru dari staf unit Anda akan muncul di sini sebelum diteruskan ke unit tujuan.
                        </p>
                    </div>
                ) : (
                    <>
                        <div className="space-y-3">
                            {requests.data.map((request) => (
                                <ApprovalCard
                                    key={request.id}
                                    request={request}
                                    tenant={tenant}
                                    onReject={setRejectTarget}
                                />
                            ))}
                        </div>

                        <Pagination
                            currentPage={requests.current_page}
                            lastPage={requests.last_page}
                            onPageChange={(page) => navigateWith({ page })}
                        />
                    </>
                )}
            </div>

            <RejectDialog
                request={rejectTarget}
                onClose={() => setRejectTarget(null)}
            />
        </>
    );
}

WorkOrderApprovals.layout = {
    breadcrumbs: [{ title: 'Work Order' }, { title: 'Persetujuan Atasan' }],
    title: 'Persetujuan Atasan',
    description:
        'Pengajuan Work Order tim Anda yang menunggu otorisasi, penyesuaian tujuan, multi-unit split, atau konsolidasi sebelum diteruskan ke unit pelaksana',
};
