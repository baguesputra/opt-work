import NotificationController from '@/actions/App/Http/Controllers/NotificationController';
import { cn } from '@/lib/utils';
import type { AppNotificationItem } from '@/types';
import type { InertiaConfig } from '@inertiajs/core';
import { router, usePage } from '@inertiajs/react';
import {
    AlertTriangle,
    Bell,
    CalendarClock,
    Check,
    CheckCheck,
    ClipboardList,
    ListChecks,
    ShieldCheck,
    type LucideIcon,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';

type DomainMeta = {
    label: string;
    Icon: LucideIcon;
    iconCls: string;
    pillCls: string;
};

function resolveNotificationDomain(type: string): DomainMeta {
    const normalized = type.toLowerCase();

    if (normalized === 'work_order.escalated') {
        return {
            label: 'Eskalasi',
            Icon: AlertTriangle,
            iconCls:
                'border-red-200/90 bg-red-50 text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300',
            pillCls:
                'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300',
        };
    }

    if (normalized.startsWith('work_order.request_')) {
        return {
            label: 'Approval',
            Icon: ShieldCheck,
            iconCls:
                'border-violet-200/90 bg-violet-50 text-violet-700 dark:border-violet-900/60 dark:bg-violet-950/50 dark:text-violet-300',
            pillCls:
                'bg-violet-50 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300',
        };
    }

    if (normalized.includes('extend')) {
        return {
            label: 'Extend',
            Icon: CalendarClock,
            iconCls:
                'border-amber-200/90 bg-amber-50 text-amber-700 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-300',
            pillCls:
                'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300',
        };
    }

    if (normalized.startsWith('daily_work.')) {
        return {
            label: 'Tugas Harian',
            Icon: ListChecks,
            iconCls:
                'border-emerald-200/90 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-300',
            pillCls:
                'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
        };
    }

    if (normalized.startsWith('work_order.')) {
        return {
            label: 'Work Order',
            Icon: ClipboardList,
            iconCls:
                'border-sky-200/90 bg-sky-50 text-sky-700 dark:border-sky-900/60 dark:bg-sky-950/50 dark:text-sky-300',
            pillCls:
                'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300',
        };
    }

    return {
        label: 'Sistem',
        Icon: Bell,
        iconCls:
            'border-brand/20 bg-brand-soft text-brand dark:border-brand/30 dark:bg-brand/15 dark:text-brand',
        pillCls:
            'bg-brand-soft text-brand dark:bg-brand/15 dark:text-brand',
    };
}

function formatFullTimestamp(iso: string | null): string | undefined {
    if (!iso) {
        return undefined;
    }

    const parsed = new Date(iso);
    if (Number.isNaN(parsed.getTime())) {
        return undefined;
    }

    return parsed.toLocaleString('id-ID', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    });
}

type NotificationPopoverProps = {
    buttonClassName?: string;
    badgeRingClassName?: string;
};

/**
 * Popover pusat notifikasi yang menempel tepat di bawah ikon lonceng topbar:
 * tab Belum dibaca / Semua, ikon domain berwarna, tandai dibaca satuan,
 * navigasi langsung ke WO/Daily Work, dan tandai semua dibaca.
 */
export function NotificationPopover({
    buttonClassName,
    badgeRingClassName = 'ring-card',
}: NotificationPopoverProps) {
    const { notifications = [], unreadNotificationsCount = 0 } =
        usePage<InertiaConfig['sharedPageProps']>().props;

    const unread = Number(unreadNotificationsCount ?? 0);
    const items = useMemo(
        () => (Array.isArray(notifications) ? notifications : []),
        [notifications],
    );

    const [open, setOpen] = useState(false);
    const [tab, setTab] = useState<'unread' | 'all'>('unread');
    const [markingAll, setMarkingAll] = useState(false);
    const [markingId, setMarkingId] = useState<string | null>(null);

    const containerRef = useRef<HTMLDivElement>(null);
    const buttonRef = useRef<HTMLButtonElement>(null);

    useEffect(() => {
        if (open) {
            setTab(unread > 0 ? 'unread' : 'all');
        }
    }, [open, unread]);

    useEffect(() => {
        if (!open) {
            return;
        }

        const handleMouseDown = (event: globalThis.MouseEvent) => {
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
                buttonRef.current?.focus();
            }
        };

        document.addEventListener('mousedown', handleMouseDown);
        document.addEventListener('keydown', handleKeyDown);

        return () => {
            document.removeEventListener('mousedown', handleMouseDown);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [open]);

    useEffect(() => {
        const removeListener = router.on('navigate', () => setOpen(false));

        return () => {
            removeListener();
        };
    }, []);

    const unreadItems = useMemo(
        () => items.filter((item) => !item.read_at),
        [items],
    );
    const visibleItems = tab === 'unread' ? unreadItems : items;
    const remainingUnreadBeyondLimit = Math.max(0, unread - unreadItems.length);

    const handleOpenItem = (item: AppNotificationItem) => {
        if (!item.read_at) {
            if (item.url) {
                const targetUrl = item.url;
                setOpen(false);
                router.post(
                    NotificationController.markAsRead.url({ id: item.id }),
                    {},
                    {
                        preserveScroll: true,
                        preserveState: true,
                        only: ['notifications', 'unreadNotificationsCount'],
                        onFinish: () => {
                            router.visit(targetUrl);
                        },
                    },
                );
                return;
            }

            setMarkingId(item.id);
            router.post(
                NotificationController.markAsRead.url({ id: item.id }),
                {},
                {
                    preserveScroll: true,
                    preserveState: true,
                    only: ['notifications', 'unreadNotificationsCount'],
                    onFinish: () => setMarkingId(null),
                },
            );
            return;
        }

        if (item.url) {
            setOpen(false);
            router.visit(item.url);
        }
    };

    const handleMarkReadOnly = (
        event: MouseEvent<HTMLButtonElement>,
        item: AppNotificationItem,
    ) => {
        event.stopPropagation();
        if (markingId === item.id) {
            return;
        }

        setMarkingId(item.id);
        router.post(
            NotificationController.markAsRead.url({ id: item.id }),
            {},
            {
                preserveScroll: true,
                preserveState: true,
                only: ['notifications', 'unreadNotificationsCount'],
                onFinish: () => setMarkingId(null),
            },
        );
    };

    const handleMarkAllRead = () => {
        if (markingAll || unread === 0) {
            return;
        }

        setMarkingAll(true);
        router.post(
            NotificationController.markAllAsRead.url(),
            {},
            {
                preserveScroll: true,
                preserveState: true,
                only: ['notifications', 'unreadNotificationsCount'],
                onFinish: () => setMarkingAll(false),
            },
        );
    };

    return (
        <div className="relative" ref={containerRef}>
            <button
                ref={buttonRef}
                type="button"
                onClick={() => setOpen((prev) => !prev)}
                aria-label={
                    unread > 0
                        ? `Notifikasi (${unread} belum dibaca)`
                        : 'Notifikasi'
                }
                aria-expanded={open}
                aria-haspopup="dialog"
                className={cn(
                    'relative inline-flex size-9 cursor-pointer items-center justify-center rounded-lg transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none',
                    open
                        ? 'bg-slate-100 text-ink dark:bg-slate-800'
                        : 'text-ink-muted hover:bg-slate-100 hover:text-ink dark:hover:bg-slate-800',
                    buttonClassName,
                )}
            >
                <Bell className="size-[18px]" aria-hidden="true" />
                {unread > 0 && (
                    <span
                        aria-hidden="true"
                        className={cn(
                            'absolute -top-0.5 -right-0.5 flex h-[17px] min-w-[17px] items-center justify-center rounded-full bg-danger px-1 font-mono text-[10px] leading-none font-bold text-white shadow-xs ring-2',
                            badgeRingClassName,
                        )}
                    >
                        {unread > 9 ? '9+' : unread}
                    </span>
                )}
            </button>

            {open && (
                <div
                    role="dialog"
                    aria-label="Pusat notifikasi"
                    className="animate-in fade-in-0 zoom-in-95 absolute right-0 z-50 mt-2 w-[396px] max-w-[calc(100vw-1.5rem)] origin-top-right overflow-hidden rounded-xl border border-border bg-popover text-popover-foreground shadow-popover ring-1 ring-black/5 duration-150 dark:ring-white/10"
                >
                    {/* Header Strip */}
                    <div className="border-b border-border bg-surface-raised/80 px-4 pt-3.5 pb-2.5">
                        <div className="flex items-center justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-2">
                                <h2 className="text-sm font-bold text-ink">
                                    Notifikasi
                                </h2>
                                {unread > 0 && (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-danger/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-danger tabular-nums">
                                        <span
                                            aria-hidden="true"
                                            className="size-1.5 rounded-full bg-danger"
                                        />
                                        {unread} baru
                                    </span>
                                )}
                            </div>

                            {unread > 0 && (
                                <button
                                    type="button"
                                    disabled={markingAll}
                                    onClick={handleMarkAllRead}
                                    data-test="mark-all-read-button"
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold text-brand transition-colors hover:bg-brand-soft disabled:cursor-not-allowed disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
                                >
                                    <CheckCheck
                                        className="size-3.5"
                                        aria-hidden="true"
                                    />
                                    <span>
                                        {markingAll
                                            ? 'Menyimpan…'
                                            : 'Tandai semua dibaca'}
                                    </span>
                                </button>
                            )}
                        </div>

                        {/* Segmented Tabs */}
                        <div
                            role="tablist"
                            aria-label="Filter notifikasi"
                            className="mt-2.5 grid grid-cols-2 gap-1 rounded-lg border border-border bg-surface-sunken/80 p-0.5"
                        >
                            {[
                                {
                                    key: 'unread' as const,
                                    label: 'Belum dibaca',
                                    count: unread,
                                },
                                {
                                    key: 'all' as const,
                                    label: 'Semua',
                                    count: items.length,
                                },
                            ].map((t) => {
                                const selected = tab === t.key;
                                return (
                                    <button
                                        key={t.key}
                                        type="button"
                                        role="tab"
                                        aria-selected={selected}
                                        onClick={() => setTab(t.key)}
                                        className={cn(
                                            'inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-md px-2.5 py-1 text-xs transition-all focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none',
                                            selected
                                                ? 'bg-card font-semibold text-ink shadow-2xs'
                                                : 'font-medium text-ink-muted hover:text-ink',
                                        )}
                                    >
                                        <span>{t.label}</span>
                                        <span
                                            className={cn(
                                                'rounded-full px-1.5 py-px font-mono text-[10px] leading-tight tabular-nums',
                                                selected
                                                    ? 'bg-brand-soft text-brand'
                                                    : 'bg-border/70 text-ink-muted',
                                            )}
                                        >
                                            {t.count}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    {/* Daftar Notifikasi */}
                    <div className="max-h-[380px] overflow-y-auto">
                        {visibleItems.length === 0 ? (
                            <div className="px-6 py-10 text-center">
                                {tab === 'unread' ? (
                                    <>
                                        <span className="mx-auto flex size-11 items-center justify-center rounded-xl border border-emerald-200/80 bg-emerald-50 text-emerald-600 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-300">
                                            <Check
                                                className="size-5"
                                                strokeWidth={2.2}
                                                aria-hidden="true"
                                            />
                                        </span>
                                        <p className="mt-3 text-sm font-semibold text-ink">
                                            Semua notifikasi sudah terbaca
                                        </p>
                                        <p className="mt-1 text-xs text-ink-muted">
                                            Tidak ada pembaruan baru yang menunggu perhatian Anda saat ini.
                                        </p>
                                        {items.length > 0 && (
                                            <button
                                                type="button"
                                                onClick={() => setTab('all')}
                                                className="mt-3 inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-semibold text-brand shadow-2xs transition-colors hover:bg-surface-raised"
                                            >
                                                <span>
                                                    Lihat riwayat ({items.length})
                                                </span>
                                            </button>
                                        )}
                                    </>
                                ) : (
                                    <>
                                        <span className="mx-auto flex size-11 items-center justify-center rounded-xl bg-surface-sunken text-ink-subtle">
                                            <Bell
                                                className="size-5"
                                                aria-hidden="true"
                                            />
                                        </span>
                                        <p className="mt-3 text-sm font-semibold text-ink">
                                            Belum ada notifikasi
                                        </p>
                                        <p className="mt-1 text-xs text-ink-muted">
                                            Pembaruan Work Order, approval, extend, dan tugas harian akan muncul di sini.
                                        </p>
                                    </>
                                )}
                            </div>
                        ) : (
                            <ul className="divide-y divide-border/70">
                                {visibleItems.map((item) => {
                                    const isUnread = !item.read_at;
                                    const domain = resolveNotificationDomain(
                                        item.type,
                                    );
                                    const DomainIcon = domain.Icon;
                                    const fullTime = formatFullTimestamp(
                                        item.created_at_iso,
                                    );
                                    const interactive =
                                        Boolean(item.url) || isUnread;

                                    return (
                                        <li
                                            key={item.id}
                                            data-test="notification-item"
                                            className="group relative"
                                        >
                                            <div
                                                role={
                                                    interactive
                                                        ? 'button'
                                                        : undefined
                                                }
                                                tabIndex={
                                                    interactive ? 0 : undefined
                                                }
                                                onClick={() =>
                                                    interactive &&
                                                    handleOpenItem(item)
                                                }
                                                onKeyDown={(event) => {
                                                    if (
                                                        interactive &&
                                                        (event.key === 'Enter' ||
                                                            event.key === ' ')
                                                    ) {
                                                        event.preventDefault();
                                                        handleOpenItem(item);
                                                    }
                                                }}
                                                className={cn(
                                                    'flex items-start gap-3 px-4 py-3 text-left transition-colors focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none focus-visible:ring-inset',
                                                    interactive &&
                                                        'cursor-pointer hover:bg-surface-raised/90',
                                                    isUnread
                                                        ? 'bg-brand-soft/35 dark:bg-brand/10'
                                                        : 'bg-popover',
                                                )}
                                            >
                                                <span
                                                    aria-hidden="true"
                                                    className={cn(
                                                        'mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg border',
                                                        isUnread
                                                            ? domain.iconCls
                                                            : 'border-border bg-surface-raised text-ink-subtle',
                                                    )}
                                                >
                                                    <DomainIcon className="size-4" />
                                                </span>

                                                <div className="min-w-0 flex-1">
                                                    <div className="flex items-center justify-between gap-2">
                                                        <div className="flex min-w-0 items-center gap-1.5">
                                                            <span
                                                                className={cn(
                                                                    'inline-flex shrink-0 items-center rounded px-1.5 py-px text-[10px] font-semibold',
                                                                    isUnread
                                                                        ? domain.pillCls
                                                                        : 'bg-surface-sunken text-ink-muted',
                                                                )}
                                                            >
                                                                {domain.label}
                                                            </span>
                                                            {item.nomor_wo && (
                                                                <span className="truncate font-mono text-[10px] font-medium text-ink-subtle">
                                                                    {
                                                                        item.nomor_wo
                                                                    }
                                                                </span>
                                                            )}
                                                        </div>

                                                        <div className="flex shrink-0 items-center gap-1.5">
                                                            {item.created_at && (
                                                                <time
                                                                    dateTime={
                                                                        item.created_at_iso ??
                                                                        undefined
                                                                    }
                                                                    title={
                                                                        fullTime
                                                                    }
                                                                    className="text-[11px] font-medium text-ink-subtle"
                                                                >
                                                                    {
                                                                        item.created_at
                                                                    }
                                                                </time>
                                                            )}
                                                            {isUnread && (
                                                                <span
                                                                    aria-label="Belum dibaca"
                                                                    className="size-2 shrink-0 rounded-full bg-danger"
                                                                />
                                                            )}
                                                        </div>
                                                    </div>

                                                    <p
                                                        className={cn(
                                                            'mt-1 line-clamp-2 text-[13px] leading-snug',
                                                            isUnread
                                                                ? 'font-semibold text-ink group-hover:text-brand'
                                                                : 'font-medium text-ink-muted',
                                                        )}
                                                    >
                                                        {item.title}
                                                    </p>
                                                    {item.message && (
                                                        <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-ink-muted">
                                                            {item.message}
                                                        </p>
                                                    )}
                                                </div>

                                                {isUnread && (
                                                    <button
                                                        type="button"
                                                        disabled={
                                                            markingId ===
                                                            item.id
                                                        }
                                                        onClick={(e) =>
                                                            handleMarkReadOnly(
                                                                e,
                                                                item,
                                                            )
                                                        }
                                                        title="Tandai sudah dibaca"
                                                        aria-label={`Tandai "${item.title}" sudah dibaca`}
                                                        className="mt-0.5 flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md border border-transparent text-ink-subtle opacity-0 transition-all group-hover:opacity-100 hover:border-border hover:bg-card hover:text-brand focus:opacity-100 focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none max-sm:opacity-100"
                                                    >
                                                        <Check
                                                            className="size-3.5"
                                                            strokeWidth={2.2}
                                                        />
                                                    </button>
                                                )}
                                            </div>
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
                    </div>

                    {/* Footer Strip */}
                    <div className="flex items-center justify-between gap-2 border-t border-border bg-surface-raised/80 px-4 py-2 text-[11px] text-ink-muted">
                        <span className="font-mono tabular-nums">
                            {items.length > 0
                                ? `Menampilkan ${items.length} notifikasi terbaru`
                                : 'Riwayat kosong'}
                        </span>
                        {remainingUnreadBeyondLimit > 0 ? (
                            <span className="font-mono text-danger tabular-nums">
                                +{remainingUnreadBeyondLimit} belum dibaca lainnya
                            </span>
                        ) : (
                            items.length > 0 &&
                            unread === 0 && (
                                <span className="inline-flex items-center gap-1 font-medium text-emerald-600 dark:text-emerald-400">
                                    <Check
                                        className="size-3"
                                        aria-hidden="true"
                                    />
                                    Semua terbaca
                                </span>
                            )
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
