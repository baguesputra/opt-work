import { useForm } from '@inertiajs/react';
import { GitMerge, LoaderCircle, MapPin, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { StatusBadge, type WoStatus } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useRequiredTenant } from '@/lib/tenant';
import { cn } from '@/lib/utils';
import { consolidate, mergeCandidates } from '@/routes/work-orders';

export type MergeCandidate = {
    id: string;
    nomor_wo: string;
    title: string;
    status: WoStatus;
    is_closed?: boolean;
    closed_at?: string | null;
    resolution_summary?: string | null;
    location?: string | null;
    requester_name?: string | null;
    target_unit_label?: string | null;
    target_tenant_name?: string | null;
    is_cross_branch?: boolean;
    created_at?: string | null;
};

export function ConsolidateWorkOrderForm({
    workOrderId,
    initialCandidates,
    submitLabel = 'Gabung ke WO Induk Ini',
}: {
    workOrderId: string;
    initialCandidates: MergeCandidate[];
    submitLabel?: string;
}) {
    const tenant = useRequiredTenant('work-orders.consolidate');
    const [search, setSearch] = useState('');
    const [candidates, setCandidates] = useState<MergeCandidate[]>(initialCandidates);
    const [loading, setLoading] = useState(false);

    const form = useForm<{
        target_work_order_id: string;
        notes: string;
    }>({
        target_work_order_id: '',
        notes: '',
    });

    useEffect(() => {
        setCandidates(initialCandidates);
    }, [initialCandidates]);

    useEffect(() => {
        const trimmed = search.trim();
        if (trimmed === '') {
            setCandidates(initialCandidates);
            setLoading(false);
            return;
        }

        const controller = new AbortController();
        const timer = window.setTimeout(async () => {
            setLoading(true);
            try {
                const url = mergeCandidates.url(
                    { tenant, workOrder: workOrderId },
                    { query: { q: trimmed } },
                );
                const res = await fetch(url, {
                    headers: { Accept: 'application/json' },
                    signal: controller.signal,
                });
                if (!res.ok) {
                    throw new Error(`HTTP ${res.status}`);
                }
                const payload = (await res.json()) as { data?: MergeCandidate[] };
                setCandidates(Array.isArray(payload.data) ? payload.data : []);
            } catch (error) {
                if (!controller.signal.aborted) {
                    console.error(error);
                }
            } finally {
                if (!controller.signal.aborted) {
                    setLoading(false);
                }
            }
        }, 280);

        return () => {
            window.clearTimeout(timer);
            controller.abort();
        };
    }, [search, tenant, workOrderId, initialCandidates]);

    const handleSubmit = (event: React.FormEvent) => {
        event.preventDefault();
        form.post(consolidate({ tenant, workOrder: workOrderId }).url, {
            preserveScroll: true,
        });
    };

    const selectedCandidate = candidates.find(
        (c) => c.id === form.data.target_work_order_id,
    );

    return (
        <form onSubmit={handleSubmit} className="space-y-3">
            <div className="rounded-lg border border-info/25 bg-info-subtle/60 px-3 py-2 text-[11px] leading-relaxed text-info">
                Gabungkan permintaan ini ke <strong>WO Induk</strong> (aktif{' '}
                <strong>maupun sudah selesai</strong>) agar tidak terjadi
                duplikasi. Pemohon otomatis menjadi{' '}
                <strong>Co-Requester</strong> dan menerima status serta bukti
                penyelesaian WO Induk.
            </div>

            <div className="space-y-1.5">
                <Label htmlFor="merge-search" className="text-xs">
                    Cari WO Induk (Aktif atau Sudah Selesai)
                </Label>
                <div className="relative">
                    <Search
                        className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-ink-subtle"
                        aria-hidden="true"
                    />
                    <Input
                        id="merge-search"
                        type="search"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Ketik nomor WO, judul, lokasi, atau unit..."
                        className="h-8 pr-8 pl-8 text-xs"
                    />
                    {loading && (
                        <LoaderCircle
                            className="absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 animate-spin text-ink-subtle"
                            aria-hidden="true"
                        />
                    )}
                </div>
            </div>

            <div className="max-h-52 space-y-1.5 overflow-y-auto rounded-lg border border-border p-1.5">
                {candidates.length === 0 ? (
                    <p className="px-2 py-4 text-center text-xs text-ink-muted">
                        {search.trim() !== ''
                            ? 'Tidak ada WO aktif atau selesai yang cocok dengan pencarian.'
                            : 'Belum ada kandidat WO aktif/selesai. Gunakan kolom cari di atas.'}
                    </p>
                ) : (
                    candidates.map((candidate) => {
                        const selected =
                            form.data.target_work_order_id === candidate.id;

                        return (
                            <label
                                key={candidate.id}
                                htmlFor={`merge-candidate-${candidate.id}`}
                                className={cn(
                                    'block cursor-pointer rounded-lg border p-2.5 transition-colors',
                                    selected
                                        ? 'border-brand bg-brand-soft/60'
                                        : 'border-border/70 bg-card hover:bg-surface-raised',
                                )}
                            >
                                <div className="flex items-start gap-2">
                                    <input
                                        type="radio"
                                        id={`merge-candidate-${candidate.id}`}
                                        name="target_work_order_id"
                                        checked={selected}
                                        onChange={() =>
                                            form.setData(
                                                'target_work_order_id',
                                                candidate.id,
                                            )
                                        }
                                        className="mt-0.5 accent-primary"
                                    />
                                    <div className="min-w-0 flex-1 space-y-1">
                                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                                            <span className="font-mono text-[11px] font-semibold text-brand-deep dark:text-brand-strong">
                                                {candidate.nomor_wo}
                                            </span>
                                            <div className="flex items-center gap-1">
                                                {candidate.is_closed && (
                                                    <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200">
                                                        Sudah Selesai
                                                        {candidate.closed_at
                                                            ? ` · ${new Date(
                                                                  candidate.closed_at,
                                                              ).toLocaleDateString('id-ID', {
                                                                  day: '2-digit',
                                                                  month: 'short',
                                                              })}`
                                                            : ''}
                                                    </span>
                                                )}
                                                <StatusBadge
                                                    status={candidate.status}
                                                    compact
                                                />
                                            </div>
                                        </div>
                                        <p className="truncate text-xs font-semibold text-ink">
                                            {candidate.title}
                                        </p>
                                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-ink-subtle">
                                            <span>
                                                {candidate.target_unit_label ?? '—'}
                                            </span>
                                            {candidate.location && (
                                                <span className="inline-flex items-center gap-0.5">
                                                    <MapPin className="size-2.5" aria-hidden="true" />
                                                    {candidate.location}
                                                </span>
                                            )}
                                            {candidate.requester_name && (
                                                <span>
                                                    · {candidate.requester_name}
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            </label>
                        );
                    })
                )}
            </div>

            {selectedCandidate?.is_closed && (
                <div className="rounded-lg border border-emerald-300 bg-emerald-50/80 px-3 py-2 text-[11px] leading-relaxed text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-950/30 dark:text-emerald-100">
                    <strong>WO Induk sudah selesai</strong>
                    {selectedCandidate.closed_at
                        ? ` pada ${new Date(selectedCandidate.closed_at).toLocaleDateString('id-ID', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                          })}`
                        : ''}
                    . Pemohon akan langsung menerima pemberitahuan bahwa pekerjaan
                    ini sudah ditangani beserta tautan bukti penyelesaiannya.
                </div>
            )}

            {form.errors.target_work_order_id && (
                <p className="text-xs text-danger">
                    {form.errors.target_work_order_id}
                </p>
            )}

            <div className="space-y-1.5">
                <Label htmlFor="merge-notes" className="text-xs">
                    Catatan Konsolidasi (opsional)
                </Label>
                <Textarea
                    id="merge-notes"
                    rows={2}
                    placeholder="Contoh: Lokasi & keluhan sama dengan laporan pagi ini."
                    value={form.data.notes}
                    onChange={(e) => form.setData('notes', e.target.value)}
                />
            </div>

            <Button
                type="submit"
                className="w-full"
                disabled={
                    form.processing || form.data.target_work_order_id === ''
                }
            >
                <GitMerge className="size-4" aria-hidden="true" />
                {form.processing ? 'Memproses…' : submitLabel}
            </Button>
        </form>
    );
}
