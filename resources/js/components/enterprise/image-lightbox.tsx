import {
    ChevronLeft,
    ChevronRight,
    ExternalLink,
    ZoomIn,
    ZoomOut,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

export type LightboxImage = {
    url: string;
    alt?: string;
    caption?: string;
};

export function ImageLightbox({
    images,
    index,
    onIndexChange,
}: {
    images: LightboxImage[];
    index: number | null;
    onIndexChange: (next: number | null) => void;
}) {
    const [zoomed, setZoomed] = useState(false);
    const isOpen =
        index !== null && index >= 0 && index < images.length;
    const current = isOpen ? images[index] : null;
    const total = images.length;

    useEffect(() => {
        setZoomed(false);
    }, [index]);

    useEffect(() => {
        if (!isOpen || index === null || total <= 1) return;

        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'ArrowLeft') {
                onIndexChange((index - 1 + total) % total);
            } else if (event.key === 'ArrowRight') {
                onIndexChange((index + 1) % total);
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [isOpen, index, total, onIndexChange]);

    return (
        <Dialog
            open={isOpen}
            onOpenChange={(nextOpen) => {
                if (!nextOpen) {
                    onIndexChange(null);
                }
            }}
        >
            <DialogContent className="max-w-4xl gap-0 overflow-hidden p-0">
                <DialogTitle className="sr-only">
                    {current?.alt ?? 'Pratinjau foto bukti'}
                </DialogTitle>

                {current && index !== null && (
                    <div className="flex flex-col">
                        <div className="flex items-center justify-between gap-3 border-b border-border bg-surface-raised px-4 py-2.5 pr-11">
                            <div className="flex min-w-0 items-center gap-2.5 text-xs">
                                {total > 1 && (
                                    <span className="rounded border border-border bg-card px-1.5 py-0.5 font-mono text-[11px] font-medium text-ink tabular-nums">
                                        {index + 1} / {total}
                                    </span>
                                )}
                                <span className="truncate font-medium text-ink">
                                    {current.caption ?? current.alt ?? 'Foto bukti'}
                                </span>
                            </div>

                            <div className="flex shrink-0 items-center gap-1.5">
                                <button
                                    type="button"
                                    onClick={() => setZoomed((prev) => !prev)}
                                    aria-label={zoomed ? 'Perkecil' : 'Perbesar'}
                                    className="inline-flex h-7 cursor-pointer items-center gap-1 rounded border border-border bg-card px-2 text-xs font-medium text-ink-muted transition-colors hover:border-border-strong hover:text-ink"
                                >
                                    {zoomed ? (
                                        <ZoomOut className="size-3.5" aria-hidden="true" />
                                    ) : (
                                        <ZoomIn className="size-3.5" aria-hidden="true" />
                                    )}
                                    <span>{zoomed ? '1×' : '1.75×'}</span>
                                </button>
                                <a
                                    href={current.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex h-7 items-center gap-1 rounded border border-border bg-card px-2 text-xs font-medium text-ink-muted transition-colors hover:border-border-strong hover:text-ink"
                                >
                                    <ExternalLink className="size-3.5" aria-hidden="true" />
                                    <span>Buka asli</span>
                                </a>
                            </div>
                        </div>

                        <div className="relative flex max-h-[75vh] min-h-[300px] items-center justify-center overflow-auto bg-[#0d1117] p-4">
                            <img
                                src={current.url}
                                alt={current.alt ?? 'Foto bukti'}
                                onClick={() => setZoomed((prev) => !prev)}
                                className={cn(
                                    'max-h-[68vh] w-auto rounded object-contain transition-transform duration-200 select-none',
                                    zoomed
                                        ? 'scale-150 cursor-zoom-out'
                                        : 'cursor-zoom-in',
                                )}
                            />

                            {total > 1 && (
                                <>
                                    <button
                                        type="button"
                                        aria-label="Foto sebelumnya"
                                        onClick={() =>
                                            onIndexChange(
                                                (index - 1 + total) % total,
                                            )
                                        }
                                        className="absolute top-1/2 left-3 flex size-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-white/15 bg-black/60 text-white backdrop-blur-xs transition-colors hover:bg-black/80"
                                    >
                                        <ChevronLeft className="size-4" />
                                    </button>
                                    <button
                                        type="button"
                                        aria-label="Foto berikutnya"
                                        onClick={() =>
                                            onIndexChange((index + 1) % total)
                                        }
                                        className="absolute top-1/2 right-3 flex size-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-white/15 bg-black/60 text-white backdrop-blur-xs transition-colors hover:bg-black/80"
                                    >
                                        <ChevronRight className="size-4" />
                                    </button>
                                </>
                            )}
                        </div>
                    </div>
                )}
            </DialogContent>
        </Dialog>
    );
}
