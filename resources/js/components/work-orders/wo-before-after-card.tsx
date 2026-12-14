import { Columns2 } from 'lucide-react';
import { show as showAttachment } from '@/routes/work-orders/attachments';

export function WoBeforeAfterCard({
    tenant,
    workOrderId,
    nomorWo,
    beforeAttachments,
    afterAttachments,
    onOpenLightbox,
    embedded = false,
}: {
    tenant: string;
    workOrderId: string;
    nomorWo: string;
    beforeAttachments: string[];
    afterAttachments: string[];
    onOpenLightbox: (url: string, alt: string) => void;
    embedded?: boolean;
}) {
    if (beforeAttachments.length === 0 && afterAttachments.length === 0) {
        return null;
    }

    const content = (
        <>
            {embedded ? (
                <h3 className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-ink-subtle uppercase">
                    <Columns2 aria-hidden="true" className="size-3.5" />
                    Bukti Foto Sebelum vs Sesudah
                </h3>
            ) : (
                <div className="flex items-center gap-2 border-b border-border pb-2.5">
                    <Columns2 aria-hidden="true" className="size-4 text-brand" />
                    <h2 className="text-sm font-semibold text-ink">
                        Perbandingan Foto Sebelum vs Sesudah
                    </h2>
                </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                    <p className="text-[11px] font-semibold tracking-wider text-ink-muted uppercase">
                        Sebelum (Laporan Awal · {beforeAttachments.length})
                    </p>
                    {beforeAttachments.length === 0 ? (
                        <div className="flex h-24 items-center justify-center rounded-lg border border-dashed border-border bg-surface-raised/60 text-xs text-ink-subtle">
                            Tidak ada foto awal
                        </div>
                    ) : (
                        <div className="grid grid-cols-2 gap-2">
                            {beforeAttachments.map((path, index) => {
                                const imgUrl = showAttachment.url({
                                    tenant,
                                    workOrder: workOrderId,
                                    index,
                                });
                                const alt = `Foto sebelum ${index + 1} ${nomorWo}`;
                                return (
                                    <button
                                        key={path}
                                        type="button"
                                        onClick={() => onOpenLightbox(imgUrl, alt)}
                                        className="group cursor-pointer overflow-hidden rounded-lg border border-border bg-surface-raised focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
                                    >
                                        <img
                                            src={imgUrl}
                                            alt={alt}
                                            loading="lazy"
                                            className="aspect-video w-full object-cover transition-transform duration-150 group-hover:scale-[1.03]"
                                        />
                                    </button>
                                );
                            })}
                        </div>
                    )}
                </div>

                <div className="space-y-2">
                    <p className="text-[11px] font-semibold tracking-wider text-success-ink uppercase">
                        Sesudah (Bukti Hasil · {afterAttachments.length})
                    </p>
                    {afterAttachments.length === 0 ? (
                        <div className="flex h-24 items-center justify-center rounded-lg border border-dashed border-border bg-surface-raised/60 text-xs text-ink-subtle">
                            Belum ada foto hasil
                        </div>
                    ) : (
                        <div className="grid grid-cols-2 gap-2">
                            {afterAttachments.map((path, index) => {
                                const imgUrl = showAttachment.url({
                                    tenant,
                                    workOrder: workOrderId,
                                    index,
                                    type: 'result',
                                });
                                const alt = `Foto hasil ${index + 1} ${nomorWo}`;
                                return (
                                    <button
                                        key={path}
                                        type="button"
                                        onClick={() => onOpenLightbox(imgUrl, alt)}
                                        className="group cursor-pointer overflow-hidden rounded-lg border border-emerald-200 bg-surface-raised focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none dark:border-emerald-500/30"
                                    >
                                        <img
                                            src={imgUrl}
                                            alt={alt}
                                            loading="lazy"
                                            className="aspect-video w-full object-cover transition-transform duration-150 group-hover:scale-[1.03]"
                                        />
                                    </button>
                                );
                            })}
                        </div>
                    )}
                </div>
            </div>
        </>
    );

    if (embedded) {
        return <div className="space-y-3">{content}</div>;
    }

    return (
        <section className="space-y-3 rounded-xl border border-border bg-card p-4 shadow-card sm:p-5">
            {content}
        </section>
    );
}
