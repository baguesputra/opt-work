import { Form, Head, router, useForm, usePage, usePoll } from '@inertiajs/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
    CheckCircle2,
    Download,
    Loader2,
    Pause,
    Play,
    Power,
    PowerOff,
    QrCode,
    RefreshCw,
    RotateCcw,
    Send,
    Smartphone,
    TriangleAlert,
    Zap,
} from 'lucide-react';
import WhatsAppController from '@/actions/App/Http/Controllers/Settings/WhatsAppController';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import InputError from '@/components/input-error';
import { Label } from '@/components/ui/label';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table';
import { qr as qrRoute, index as indexRoute } from '@/routes/whatsapp';
import { cn } from '@/lib/utils';
import type { InertiaConfig } from '@inertiajs/core';

type WaSession = {
    session_name: string;
    phone_number: string | null;
    status: string;
    status_label: string;
    last_connected_at: string | null;
    last_synced_at: string | null;
};

type WaOutboxRow = {
    id: string;
    event: string;
    phone: string | null;
    payload: string;
    preview: string;
    status: 'pending' | 'sent' | 'failed' | 'skipped';
    status_label: string;
    attempts: number;
    last_error: string | null;
    sent_at: string | null;
    created_at: string | null;
};

type WaOutboxSummary = {
    all: number;
    sent: number;
    pending: number;
    failed: number;
    skipped: number;
};

type Props = {
    configured: boolean;
    session: WaSession | null;
    outbox?: WaOutboxRow[];
    outboxSummary?: WaOutboxSummary;
    outboxFilter?: 'all' | 'sent' | 'pending' | 'failed' | 'skipped';
};

const OUTBOX_TABS: {
    key: 'all' | 'sent' | 'pending' | 'failed' | 'skipped';
    label: string;
}[] = [
    { key: 'all', label: 'Semua' },
    { key: 'sent', label: 'Terkirim' },
    { key: 'pending', label: 'Antrean' },
    { key: 'failed', label: 'Gagal' },
    { key: 'skipped', label: 'Dilewati' },
];

const OUTBOX_BADGE: Record<WaOutboxRow['status'], string> = {
    sent: 'border-success/30 bg-success-subtle text-success-ink',
    pending: 'border-warning/30 bg-warning-subtle text-warning-ink',
    failed: 'border-danger/30 bg-danger-subtle text-danger',
    skipped: 'border-border bg-surface-sunken text-ink-muted',
};
type FlashProps = InertiaConfig['sharedPageProps'] & {
    flash?: { success?: string | null; error?: string | null };
};

const WAITING_QR = ['starting', 'scan_qr'];

const STATUS_META: Record<
    string,
    { label: string; icon: any; from: string; to: string }
> = {
    working: {
        label: 'Terhubung',
        icon: CheckCircle2,
        from: 'from-success/15',
        to: 'to-brand/10',
    },
    starting: {
        label: 'Menyiapkan',
        icon: Loader2,
        from: 'from-warning/15',
        to: 'to-warning-subtle/70',
    },
    scan_qr: {
        label: 'Menunggu Pindai QR',
        icon: QrCode,
        from: 'from-info/15',
        to: 'to-brand/10',
    },
    stopped: {
        label: 'Tidak Aktif',
        icon: PowerOff,
        from: 'from-ink-muted/10',
        to: 'to-surface-raised',
    },
    error: {
        label: 'Error',
        icon: TriangleAlert,
        from: 'from-danger/15',
        to: 'to-danger-subtle/40',
    },
    missing: {
        label: 'Belum Ada Sesi',
        icon: TriangleAlert,
        from: 'from-danger/15',
        to: 'to-danger-subtle/40',
    },
};

function formatWhen(iso: string | null) {
    if (!iso) return '-';
    return new Date(iso).toLocaleString(undefined, {
        dateStyle: 'medium',
        timeStyle: 'short',
    });
}

function formatPhone(raw?: string | null) {
    if (!raw) return '-';
    const digits = raw.replace(/\D/g, '');
    if (digits.startsWith('62'))
        return (
            '+62 ' + digits.slice(2).replace(/(\d{3})(\d{4})(\d+)/, '$1 $2 $3')
        );
    if (digits.startsWith('0'))
        return (
            '+62 ' + digits.slice(1).replace(/(\d{3})(\d{4})(\d+)/, '$1 $2 $3')
        );
    return '+' + raw;
}

export default function WhatsApp({
    configured,
    session,
    outbox = [],
    outboxSummary = { all: 0, sent: 0, pending: 0, failed: 0, skipped: 0 },
    outboxFilter = 'all',
}: Props) {
    const { flash, auth } = usePage<FlashProps>().props;
    const canManage = Boolean(
        auth?.isSuperAdmin || auth?.can?.['whatsapp.update'],
    );
    const waitingQr = session !== null && WAITING_QR.includes(session.status);
    usePoll(15_000, { only: ['session', 'outbox', 'outboxSummary'] });

    const testForm = useForm({ phone: '' });
    const [retryingId, setRetryingId] = useState<string | null>(null);
    const [previewMessage, setPreviewMessage] = useState<WaOutboxRow | null>(null);

    const handleRetry = (id: string) => {
        setRetryingId(id);
        router.post(
            `/settings/whatsapp/outbox/${id}/retry`,
            {},
            {
                preserveScroll: true,
                onFinish: () => setRetryingId(null),
            },
        );
    };

    const switchOutboxFilter = (
        status: 'all' | 'sent' | 'pending' | 'failed' | 'skipped',
    ) => {
        router.get(
            '/settings/whatsapp',
            status === 'all' ? {} : { outbox_status: status },
            { preserveScroll: true, preserveState: true },
        );
    };

    const [qrSrc, setQrSrc] = useState<string | null>(null);
    const [qrError, setQrError] = useState<string | null>(null);
    const [qrOpen, setQrOpen] = useState(false);
    const [qrLoading, setQrLoading] = useState(false);
    const [autoRefresh, setAutoRefresh] = useState(true);
    const qrOpenRef = useRef(false);
    qrOpenRef.current = qrOpen;

    const fetchQr = useCallback(async () => {
        setQrLoading(true);
        try {
            const res = await fetch(qrRoute.url());
            const data = (await res.json()) as {
                qr?: string | null;
                error?: string | null;
            };
            setQrSrc(data.qr ?? null);
            setQrError(
                data.error ??
                    (data.qr
                        ? null
                        : 'QR belum tersedia. Pastikan sesi sudah dimulai.'),
            );
        } catch {
            setQrSrc(null);
            setQrError('Gagal mengambil QR dari gateway.');
        } finally {
            setQrLoading(false);
        }
    }, []);

    useEffect(() => {
        if (!qrOpen || !waitingQr) return;
        void fetchQr();
        if (!autoRefresh) return;
        const timer = setInterval(() => {
            if (qrOpenRef.current) void fetchQr();
        }, 5000);
        return () => clearInterval(timer);
    }, [qrOpen, waitingQr, autoRefresh, fetchQr]);

    const meta = session
        ? (STATUS_META[session.status] ?? STATUS_META.missing)
        : STATUS_META.missing;
    const Icon = meta.icon;
    const steps = [
        { label: 'Konfigurasi', done: configured },
        { label: 'Nomor', done: !!session?.phone_number },
        { label: 'Pairing', done: session?.status === 'working' },
    ];
    const progress = Math.round(
        (steps.filter((step) => step.done).length / steps.length) * 100,
    );

    const startDisabledReason = !configured
        ? 'WAHA belum dikonfigurasi di .env'
        : undefined;
    const qrDisabledReason = !configured
        ? 'WAHA belum dikonfigurasi di .env'
        : !session
          ? 'Mulai sesi terlebih dahulu untuk mendapatkan QR'
          : undefined;

    return (
        <>
            <Head title="Gateway WhatsApp" />

            <div className="space-y-6">
                <div className="rounded-xl border border-border bg-card p-6 shadow-card">
                    <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
                        <div className="flex items-center gap-4">
                            <div className="flex size-12 shrink-0 items-center justify-center rounded-xl border border-primary/20 bg-primary/8 text-primary">
                                <Icon
                                    aria-hidden="true"
                                    className={`size-6 ${session?.status === 'starting' ? 'animate-spin' : ''}`}
                                />
                            </div>
                            <div>
                                <h2 className="text-lg font-bold tracking-tight text-ink">
                                    Gateway WhatsApp
                                </h2>
                                <p className="text-sm text-ink-muted">
                                    Sesi pengirim WhatsApp unit bisnis
                                </p>
                            </div>
                        </div>

                        <div role="status" aria-live="polite" aria-atomic="true">
                            <Badge variant="outline" className="px-3 py-1 text-xs font-semibold text-ink">
                                <Icon aria-hidden="true" className="size-3.5" />
                                {meta.label}
                            </Badge>
                        </div>
                    </div>

                    <div className="mt-6">
                        <div className="mb-2 flex items-center justify-between text-xs font-semibold tracking-wide text-ink-muted uppercase">
                            <span>Progres aktivasi</span>
                            <span className="font-mono tabular-nums">{progress}%</span>
                        </div>
                        <div
                            role="progressbar"
                            aria-label="Progres aktivasi gateway WhatsApp"
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-valuenow={progress}
                            className="h-2 w-full overflow-hidden rounded-full bg-surface-sunken"
                        >
                            <div
                                className="h-full rounded-full bg-primary transition-[width] duration-300"
                                style={{ width: `${progress}%` }}
                            />
                        </div>

                        <ol className="mt-4 grid gap-3 sm:grid-cols-3">
                            {steps.map((step, index) => (
                                <li
                                    key={step.label}
                                    className={`rounded-lg border p-3 ${
                                        step.done
                                            ? 'border-success/25 bg-success-subtle/60'
                                            : 'border-border bg-surface-raised'
                                    }`}
                                >
                                    <div className="flex items-center gap-2.5">
                                        <div
                                            aria-hidden="true"
                                            className={`flex size-6 items-center justify-center rounded-md text-xs font-bold ${
                                                step.done
                                                    ? 'bg-success text-white'
                                                    : 'border border-border bg-card text-ink-muted'
                                            }`}
                                        >
                                            {index + 1}
                                        </div>
                                        <span
                                            className={`text-xs ${
                                                step.done
                                                    ? 'font-semibold text-ink'
                                                    : 'text-ink-muted'
                                            }`}
                                        >
                                            {step.label}
                                            {step.done ? ' · selesai' : ' · belum'}
                                        </span>
                                    </div>
                                </li>
                            ))}
                        </ol>
                    </div>

                    {session && (
                        <dl className="mt-6 grid gap-3 sm:grid-cols-3">
                            {[
                                {
                                    k: 'Nomor',
                                    v: formatPhone(session.phone_number),
                                },
                                {
                                    k: 'Terakhir tersambung',
                                    v: formatWhen(session.last_connected_at),
                                },
                                {
                                    k: 'Disinkronkan',
                                    v: formatWhen(session.last_synced_at),
                                },
                            ].map((item) => (
                                <div
                                    key={item.k}
                                    className="rounded-lg border border-border bg-surface-raised p-3.5"
                                >
                                    <dt className="text-[11px] font-semibold tracking-wider text-ink-subtle uppercase">
                                        {item.k}
                                    </dt>
                                    <dd className="mt-1 font-mono text-sm font-semibold break-words text-ink">
                                        {item.v}
                                    </dd>
                                </div>
                            ))}
                        </dl>
                    )}
                </div>

                {flash?.success && (
                    <Alert role="status">
                        <AlertDescription>{flash.success}</AlertDescription>
                    </Alert>
                )}
                {flash?.error && (
                    <Alert variant="destructive" role="alert">
                        <AlertDescription>{flash.error}</AlertDescription>
                    </Alert>
                )}
                {!configured && (
                    <Alert variant="destructive" role="alert">
                        <AlertDescription>
                            WAHA belum dikonfigurasi{' '}
                            <code className="rounded bg-surface-raised px-1 py-0.5 text-xs">
                                WAHA_URL
                            </code>{' '}
                            di <code className="text-xs">.env</code>
                        </AlertDescription>
                    </Alert>
                )}

                {canManage && (
                    <div className="grid gap-6 lg:grid-cols-2">
                        <div className="rounded-xl border border-border bg-card p-6 shadow-card">
                            <div className="mb-4 flex items-center gap-2">
                                <Smartphone
                                    aria-hidden="true"
                                    className="size-4 text-brand"
                                />
                                <h3 className="text-sm font-semibold text-ink">
                                    Nomor Pengirim
                                </h3>
                            </div>

                            <Form
                                {...WhatsAppController.store.form()}
                                options={{ preserveScroll: true }}
                                resetOnSuccess
                            >
                                {({ errors, processing }) => (
                                    <div className="space-y-4">
                                        <div>
                                            <Label htmlFor="phone_number">
                                                Nomor WhatsApp
                                            </Label>
                                            <Input
                                                id="phone_number"
                                                name="phone_number"
                                                key={`phone-${session?.phone_number ?? 'empty'}`}
                                                defaultValue={session?.phone_number ?? ''}
                                                placeholder="+62 812 3456 7890"
                                                autoComplete="tel"
                                                inputMode="tel"
                                                className="mt-2 h-9.5 w-full"
                                            />
                                            <InputError message={errors.phone_number} />
                                            {!session && (
                                                <p className="mt-2 text-xs text-ink-muted">
                                                    Nomor dicatat sebagai rencana; nomor asli terisi setelah pairing.
                                                </p>
                                            )}
                                        </div>
                                        <Button
                                            disabled={processing}
                                            className="h-9.5 w-full"
                                        >
                                            {processing ? (
                                                <Loader2
                                                    aria-hidden="true"
                                                    className="size-4 animate-spin"
                                                />
                                            ) : (
                                                <Zap
                                                    aria-hidden="true"
                                                    className="size-4"
                                                />
                                            )}
                                            {processing
                                                ? 'Menyimpan...'
                                                : session
                                                  ? 'Simpan nomor'
                                                  : 'Daftarkan nomor'}
                                        </Button>
                                    </div>
                                )}
                            </Form>
                        </div>

                        <div className="rounded-xl border border-border bg-card p-6 shadow-card">
                            <h3 className="mb-4 text-sm font-semibold text-ink">
                                Kontrol Sesi
                            </h3>
                            <div className="grid gap-2.5 sm:grid-cols-3">
                                <Form
                                    {...WhatsAppController.start.form()}
                                    options={{ preserveScroll: true }}
                                >
                                    {({ processing }) => (
                                        <Button
                                            variant="outline"
                                            disabled={processing || !configured}
                                            title={startDisabledReason}
                                            className="h-9.5 w-full"
                                        >
                                            {processing ? (
                                                <Loader2
                                                    aria-hidden="true"
                                                    className="size-4 animate-spin"
                                                />
                                            ) : (
                                                <Power
                                                    aria-hidden="true"
                                                    className="size-4"
                                                />
                                            )}
                                            {processing ? 'Memulai...' : 'Mulai sesi'}
                                        </Button>
                                    )}
                                </Form>
                                <Form
                                    {...WhatsAppController.stop.form()}
                                    options={{ preserveScroll: true }}
                                >
                                    {({ processing }) => (
                                        <Button
                                            variant="destructive"
                                            disabled={processing || !configured}
                                            title={startDisabledReason}
                                            className="h-9.5 w-full"
                                        >
                                            {processing ? (
                                                <Loader2
                                                    aria-hidden="true"
                                                    className="size-4 animate-spin"
                                                />
                                            ) : (
                                                <PowerOff
                                                    aria-hidden="true"
                                                    className="size-4"
                                                />
                                            )}
                                            {processing
                                                ? 'Memutuskan...'
                                                : 'Putuskan sesi'}
                                        </Button>
                                    )}
                                </Form>
                                <Button
                                    variant="outline"
                                    disabled={!configured || !session}
                                    title={qrDisabledReason}
                                    onClick={() => {
                                        setQrOpen(true);
                                        if (!qrSrc) void fetchQr();
                                    }}
                                    className="h-9.5 w-full"
                                >
                                    <QrCode aria-hidden="true" className="size-4" />
                                    Tampilkan QR
                                </Button>
                            </div>
                            <p className="mt-4 text-xs text-ink-muted">
                                {qrDisabledReason
                                    ? `QR nonaktif: ${qrDisabledReason}.`
                                    : 'Buka QR lalu pindai dari WhatsApp → Perangkat tertaut → Tautkan perangkat.'}
                            </p>
                        </div>
                    </div>
                )}

                {canManage && (
                    <div className="rounded-xl border border-border bg-card p-6 shadow-card">
                        <div className="mb-3 flex items-center gap-2">
                            <Send
                                aria-hidden="true"
                                className="size-4 text-brand"
                            />
                            <h3 className="text-sm font-semibold text-ink">
                                Uji Kirim Pesan
                            </h3>
                        </div>
                        <form
                            className="flex flex-col gap-3 sm:flex-row sm:items-end"
                            onSubmit={(e) => {
                                e.preventDefault();
                                testForm.post('/settings/whatsapp/test', {
                                    preserveScroll: true,
                                    onSuccess: () => testForm.reset('phone'),
                                });
                            }}
                        >
                            <div className="flex-1 space-y-1.5">
                                <Label htmlFor="test_phone">
                                    Nomor Tujuan Uji
                                </Label>
                                <Input
                                    id="test_phone"
                                    value={testForm.data.phone}
                                    onChange={(e) =>
                                        testForm.setData('phone', e.target.value)
                                    }
                                    placeholder="Contoh: 081234567890"
                                    autoComplete="tel"
                                    inputMode="tel"
                                    className="h-9.5"
                                />
                                <InputError message={testForm.errors.phone} />
                            </div>
                            <Button
                                type="submit"
                                disabled={
                                    testForm.processing ||
                                    !configured ||
                                    session?.status !== 'working'
                                }
                                className="h-9.5 shrink-0"
                            >
                                {testForm.processing ? (
                                    <Loader2
                                        aria-hidden="true"
                                        className="size-4 animate-spin"
                                    />
                                ) : (
                                    <Send
                                        aria-hidden="true"
                                        className="size-4"
                                    />
                                )}
                                {testForm.processing
                                    ? 'Mengirim…'
                                    : 'Kirim Pesan Uji'}
                            </Button>
                        </form>
                        {(!configured || session?.status !== 'working') && (
                            <p className="mt-2.5 text-xs text-ink-muted">
                                Uji kirim hanya aktif bila WAHA terkonfigurasi
                                dan status sesi{' '}
                                <strong className="text-ink">Terhubung</strong>.
                            </p>
                        )}
                    </div>
                )}

                {/* Outbox History Card */}
                <div className="overflow-hidden rounded-xl border border-border bg-card shadow-card">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
                        <div>
                            <h3 className="text-sm font-semibold text-ink">
                                Riwayat Pengiriman (Outbox)
                            </h3>
                            <p className="text-xs text-ink-muted">
                                50 pesan terakhir milik cabang aktif
                            </p>
                        </div>

                        <div
                            className="flex flex-wrap items-center gap-1"
                            role="tablist"
                            aria-label="Filter status outbox WhatsApp"
                        >
                            {OUTBOX_TABS.map((t) => {
                                const isActive = outboxFilter === t.key;
                                return (
                                    <button
                                        key={t.key}
                                        type="button"
                                        role="tab"
                                        aria-selected={isActive}
                                        onClick={() => switchOutboxFilter(t.key)}
                                        className={cn(
                                            'inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                                            isActive
                                                ? 'bg-brand text-brand-foreground shadow-2xs'
                                                : 'text-ink-muted hover:bg-surface-raised hover:text-ink',
                                        )}
                                    >
                                        <span>{t.label}</span>
                                        <span
                                            className={cn(
                                                'font-mono text-[10px] tabular-nums',
                                                isActive
                                                    ? 'text-brand-foreground/85'
                                                    : 'text-ink-subtle',
                                            )}
                                        >
                                            {outboxSummary[t.key]}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    {outbox.length === 0 ? (
                        <div className="px-6 py-10 text-center text-xs text-ink-muted">
                            Belum ada catatan pengiriman WhatsApp pada filter ini.
                        </div>
                    ) : (
                        <div className="overflow-x-auto">
                            <Table>
                                <TableHeader>
                                    <TableRow className="bg-surface-raised/60 hover:bg-surface-raised/60">
                                        <TableHead className="w-[140px]">Waktu</TableHead>
                                        <TableHead className="w-[130px]">Tujuan</TableHead>
                                        <TableHead className="min-w-[240px]">Pesan</TableHead>
                                        <TableHead className="w-[130px]">Status</TableHead>
                                        <TableHead className="w-[110px]">Percobaan</TableHead>
                                        {canManage && (
                                            <TableHead className="w-[120px] text-right">
                                                Aksi
                                            </TableHead>
                                        )}
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {outbox.map((row) => (
                                        <TableRow
                                            key={row.id}
                                            className="align-top text-xs"
                                        >
                                            <TableCell className="whitespace-nowrap font-mono text-[11px] text-ink-muted tabular-nums">
                                                {formatWhen(row.sent_at ?? row.created_at)}
                                            </TableCell>
                                            <TableCell className="whitespace-nowrap font-mono text-[11.5px] font-medium text-ink tabular-nums">
                                                {row.phone ? formatPhone(row.phone) : '—'}
                                            </TableCell>
                                            <TableCell className="max-w-[340px]">
                                                <button
                                                    type="button"
                                                    onClick={() => setPreviewMessage(row)}
                                                    className="block w-full cursor-pointer text-left hover:text-brand"
                                                >
                                                    <p className="truncate font-medium text-ink">
                                                        {row.preview || row.event}
                                                    </p>
                                                    <p className="mt-0.5 font-mono text-[10px] text-ink-subtle">
                                                        {row.event}
                                                    </p>
                                                </button>
                                                {row.last_error && (
                                                    <p className="mt-1 line-clamp-2 text-[11px] text-danger">
                                                        {row.last_error}
                                                    </p>
                                                )}
                                            </TableCell>
                                            <TableCell className="whitespace-nowrap">
                                                <span
                                                    className={cn(
                                                        'inline-flex items-center rounded-full border px-2 py-0.5 text-[10.5px] font-semibold',
                                                        OUTBOX_BADGE[row.status],
                                                    )}
                                                >
                                                    {row.status_label}
                                                </span>
                                            </TableCell>
                                            <TableCell className="whitespace-nowrap font-mono text-[11px] text-ink-muted tabular-nums">
                                                {row.attempts}×
                                            </TableCell>
                                            {canManage && (
                                                <TableCell className="text-right whitespace-nowrap">
                                                    {row.status === 'failed' && (
                                                        <Button
                                                            type="button"
                                                            size="sm"
                                                            variant="outline"
                                                            className="h-7 px-2 text-[11px]"
                                                            disabled={retryingId === row.id}
                                                            onClick={() => handleRetry(row.id)}
                                                        >
                                                            <RotateCcw
                                                                aria-hidden="true"
                                                                className="size-3"
                                                            />
                                                            {retryingId === row.id
                                                                ? 'Memproses…'
                                                                : 'Kirim Ulang'}
                                                        </Button>
                                                    )}
                                                </TableCell>
                                            )}
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </div>
                    )}
                </div>

                <Dialog
                    open={previewMessage !== null}
                    onOpenChange={(open) => {
                        if (!open) setPreviewMessage(null);
                    }}
                >
                    <DialogContent className="max-w-lg">
                        <DialogHeader>
                            <DialogTitle>Detail Pesan WhatsApp</DialogTitle>
                            <DialogDescription>
                                {previewMessage?.event} ·{' '}
                                {previewMessage?.phone
                                    ? formatPhone(previewMessage.phone)
                                    : '—'}
                            </DialogDescription>
                        </DialogHeader>
                        <div className="space-y-3 text-xs">
                            <pre className="max-h-72 overflow-auto rounded-lg border border-border bg-surface-raised p-3 font-mono text-[11.5px] whitespace-pre-wrap text-ink">
                                {previewMessage?.payload}
                            </pre>
                            {previewMessage?.last_error && (
                                <Alert variant="destructive">
                                    <AlertDescription className="text-xs">
                                        {previewMessage.last_error}
                                    </AlertDescription>
                                </Alert>
                            )}
                        </div>
                    </DialogContent>
                </Dialog>

                <Dialog open={qrOpen} onOpenChange={setQrOpen}>
                    <DialogContent className="max-w-lg rounded-xl border-border bg-card">
                        <DialogHeader>
                            <DialogTitle className="text-lg">
                                Pindai QR WhatsApp
                            </DialogTitle>
                            <DialogDescription>
                                Buka WhatsApp → Perangkat tertaut → Tautkan perangkat
                            </DialogDescription>
                        </DialogHeader>

                        <div className="flex flex-col items-center gap-5 py-4">
                            {qrLoading && !qrSrc && (
                                <Loader2
                                    aria-hidden="true"
                                    className="size-8 animate-spin text-ink-muted"
                                />
                            )}
                            {qrError && !qrSrc && (
                                <p role="alert" className="text-sm text-destructive">
                                    {qrError}
                                </p>
                            )}
                            {qrSrc && (
                                <div className="rounded-xl border border-border bg-white p-4 shadow-card">
                                    <img
                                        src={qrSrc}
                                        alt="Kode QR untuk menautkan sesi WhatsApp"
                                        className="h-72 w-72"
                                    />
                                </div>
                            )}

                            <div className="flex flex-wrap items-center justify-center gap-2">
                                <Button
                                    variant="ghost"
                                    onClick={() => void fetchQr()}
                                    disabled={qrLoading}
                                >
                                    <RefreshCw aria-hidden="true" className="size-4" />
                                    Muat ulang
                                </Button>
                                <Button
                                    variant="outline"
                                    onClick={() =>
                                        setAutoRefresh((value) => !value)
                                    }
                                    aria-pressed={!autoRefresh}
                                    className={cn(
                                        !autoRefresh && 'border-brand/30 text-brand',
                                    )}
                                >
                                    {autoRefresh ? (
                                        <Pause aria-hidden="true" className="size-4" />
                                    ) : (
                                        <Play aria-hidden="true" className="size-4" />
                                    )}
                                    {autoRefresh
                                        ? 'Jeda otomatis'
                                        : 'Lanjut otomatis'}
                                </Button>
                                {qrSrc && (
                                    <Button
                                        variant="ghost"
                                        onClick={() => {
                                            const link = document.createElement('a');
                                            link.href = qrSrc;
                                            link.download = 'whatsapp-qr.png';
                                            link.click();
                                        }}
                                    >
                                        <Download aria-hidden="true" className="size-4" />
                                        Unduh QR
                                    </Button>
                                )}
                            </div>
                        </div>
                    </DialogContent>
                </Dialog>
            </div>
        </>
    );
}

WhatsApp.layout = {
    breadcrumbs: [
        { title: 'Pengaturan', href: '/settings' },
        { title: 'WhatsApp Gateway', href: indexRoute() },
    ],
};
