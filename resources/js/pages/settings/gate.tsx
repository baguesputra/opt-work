import { Head, useForm, usePage } from '@inertiajs/react';
import type { InertiaConfig } from '@inertiajs/core';
import {
    Building2,
    CheckCircle2,
    Clock,
    Database,
    KeyRound,
    Link2,
    RefreshCw,
    ShieldCheck,
    TriangleAlert,
    Users,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

type GateStatus = {
    adaToken: boolean;
    terhubung: boolean;
    baseUrl: string;
    error: string | null;
    pacuEnabled: boolean;
};

type SamlStatus = {
    authMode?: string;
    enabled: boolean;
    allowLocalLogin: boolean;
    metadataUrl: string | null;
    spEntityId: string | null;
    spAcsUrl: string;
    spMetadataUrl: string;
};

type Summary = {
    tenants: number;
    tenantsLinked: number;
    departments: number;
    divisions: number;
    positions: number;
    employees: number;
    employeesActive: number;
    users: number;
    usersSso: number;
};

type CompanyItem = {
    id: string;
    name: string;
    code: string | null;
    tenant_name: string | null;
    tenant_code: string | null;
    is_active: boolean;
};

type GateSyncSetting = {
    schedule_enabled: boolean;
    karyawan_interval_minutes: number;
    master_daily_at: string;
    jit_enabled: boolean;
    grace_miss_count: number;
};

type GateSyncLogItem = {
    id: number;
    kind: 'master' | 'karyawan' | 'semua' | string;
    source: 'manual' | 'jadwal' | 'login' | string;
    scope: string | null;
    is_dry_run: boolean;
    count_cabang: number;
    count_departemen: number;
    count_divisi: number;
    count_jabatan: number;
    count_baru: number;
    count_diperbarui: number;
    count_dilewati: number;
    count_nonaktif: number;
    count_gagal: number;
    error_summary: string | null;
    user: { id: number; name: string } | null;
    created_at: string | null;
};

type PageProps = {
    gateStatus: GateStatus;
    samlStatus: SamlStatus;
    summary: Summary;
    companies: CompanyItem[];
    setting: GateSyncSetting;
    history: GateSyncLogItem[];
};

type FlashProps = InertiaConfig['sharedPageProps'] & {
    flash?: { success?: string | null; error?: string | null };
};

type SyncScopeMode = 'semua' | 'master' | 'karyawan';

function formatTimestamp(iso: string | null): string {
    if (!iso) return '—';
    try {
        return new Date(iso).toLocaleString('id-ID', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
        });
    } catch {
        return iso;
    }
}

function summarizeLog(log: GateSyncLogItem): string {
    if (log.kind === 'master') {
        return `${log.count_cabang} cabang · ${log.count_departemen} dept · ${log.count_divisi} divisi · ${log.count_jabatan} jabatan`;
    }
    if (log.kind === 'karyawan') {
        return `${log.count_baru} baru · ${log.count_diperbarui} update${log.count_nonaktif ? ` · ${log.count_nonaktif} nonaktif` : ''}${log.count_dilewati ? ` · ${log.count_dilewati} dilewati` : ''}`;
    }
    return `${log.count_cabang} cabang · ${log.count_departemen} dept · ${log.count_baru} baru · ${log.count_diperbarui} update`;
}

function sourceLabel(source: string): string {
    if (source === 'jadwal') return 'Otomatis';
    if (source === 'login') return 'Login JIT';
    return 'Manual';
}

export default function GateSettingsPage({
    gateStatus,
    samlStatus,
    summary,
    companies,
    setting,
    history,
}: PageProps) {
    const { auth, flash } = usePage<FlashProps>().props;
    const canUpdate = Boolean(auth?.can?.['gate.update'] || auth?.isSuperAdmin);

    const syncForm = useForm<{
        scopeMode: SyncScopeMode;
        company_id: string;
        limit: string;
        dry_run: boolean;
    }>({
        scopeMode: 'semua',
        company_id: '',
        limit: '',
        dry_run: false,
    });

    const scheduleForm = useForm({
        schedule_enabled: setting.schedule_enabled ?? true,
        karyawan_interval_minutes: setting.karyawan_interval_minutes ?? 15,
        master_daily_at: (setting.master_daily_at ?? '02:00').slice(0, 5),
        jit_enabled: setting.jit_enabled ?? true,
        grace_miss_count: setting.grace_miss_count ?? 2,
    });

    const errors = syncForm.errors as Record<string, string | undefined>;

    const triggerSync = (dryRun: boolean) => {
        const endpoint =
            syncForm.data.scopeMode === 'master'
                ? '/settings/gate/sync-master'
                : syncForm.data.scopeMode === 'karyawan'
                  ? '/settings/gate/sync-employees'
                  : '/settings/gate/sync';

        syncForm.transform((data) => ({
            company_id: data.company_id || null,
            limit: data.scopeMode !== 'master' && data.limit ? Number(data.limit) : null,
            dry_run: dryRun,
        }));

        syncForm.post(endpoint, { preserveScroll: true });
    };

    const submitSchedule = (e: React.FormEvent) => {
        e.preventDefault();
        scheduleForm.post('/settings/gate/schedule', { preserveScroll: true });
    };

    return (
        <>
            <Head title="OptiGate & Sinkronisasi" />

            <div className="space-y-5">
                {/* Status Banner Header */}
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-5 shadow-card">
                    <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                            <h2 className="text-base font-semibold text-ink">
                                Integrasi OptiGate & SSO
                            </h2>
                            {!gateStatus.adaToken ? (
                                <Badge variant="destructive">Token belum diatur</Badge>
                            ) : gateStatus.terhubung ? (
                                <Badge className="border-success/25 bg-success-subtle text-success hover:bg-success-subtle">
                                    API Terhubung
                                </Badge>
                            ) : (
                                <Badge className="border-warning/25 bg-warning-subtle text-warning hover:bg-warning-subtle">
                                    API Tidak Terjangkau
                                </Badge>
                            )}
                            <Badge
                                variant="outline"
                                className={cn(
                                    samlStatus.enabled
                                        ? 'border-info/25 bg-info-subtle text-info'
                                        : 'text-ink-muted',
                                )}
                            >
                                {samlStatus.enabled ? 'SSO SAML 2.0 Aktif' : 'SSO Nonaktif'}
                            </Badge>
                        </div>
                        <p className="mt-1 text-xs text-ink-muted">
                            Sumber data otoritatif cabang, departemen, divisi, jabatan, dan karyawan dari{' '}
                            <span className="font-mono text-ink">{gateStatus.baseUrl}</span>
                        </p>
                        {gateStatus.error && (
                            <p className="mt-1.5 text-xs text-danger">{gateStatus.error}</p>
                        )}
                    </div>

                    <div className="flex items-center gap-2 text-xs text-ink-muted">
                        <span
                            className={cn(
                                'inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1',
                                gateStatus.pacuEnabled
                                    ? 'border-info/25 bg-info-subtle text-info'
                                    : 'border-border bg-surface-raised text-ink-muted',
                            )}
                        >
                            <Clock className="size-3.5" aria-hidden="true" />
                            {gateStatus.pacuEnabled
                                ? 'Mode Auto-Trigger Web Aktif'
                                : 'Mode Cron Server'}
                        </span>
                    </div>
                </div>

                {flash?.success && (
                    <div
                        role="status"
                        className="flex items-start gap-2.5 rounded-lg border border-success/25 bg-success-subtle px-4 py-3 text-xs font-medium text-success"
                    >
                        <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                        <span>{flash.success}</span>
                    </div>
                )}

                {(flash?.error || errors.gate) && (
                    <div
                        role="alert"
                        className="flex items-start gap-2.5 rounded-lg border border-danger/25 bg-danger-subtle px-4 py-3 text-xs font-medium text-danger"
                    >
                        <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                        <span>{flash?.error || errors.gate}</span>
                    </div>
                )}

                {/* 4-Cell Procore KPI Strip */}
                <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border shadow-card sm:grid-cols-4">
                    <div className="bg-card px-4 py-3.5">
                        <div className="flex items-center justify-between text-[11px] font-semibold tracking-[0.05em] text-ink-muted uppercase">
                            <span>Cabang Tertaut</span>
                            <Building2 className="size-3.5 text-ink-subtle" aria-hidden="true" />
                        </div>
                        <p className="mt-1.5 font-sans text-[22px] leading-none font-bold tracking-[-0.02em] text-ink tabular-nums">
                            {summary.tenantsLinked}/{summary.tenants}
                        </p>
                    </div>

                    <div className="bg-card px-4 py-3.5">
                        <div className="flex items-center justify-between text-[11px] font-semibold tracking-[0.05em] text-ink-muted uppercase">
                            <span>Dept · Div · Jabatan</span>
                            <Database className="size-3.5 text-ink-subtle" aria-hidden="true" />
                        </div>
                        <p className="mt-1.5 font-sans text-[22px] leading-none font-bold tracking-[-0.02em] text-ink tabular-nums">
                            {summary.departments} · {summary.divisions} · {summary.positions}
                        </p>
                    </div>

                    <div className="bg-card px-4 py-3.5">
                        <div className="flex items-center justify-between text-[11px] font-semibold tracking-[0.05em] text-ink-muted uppercase">
                            <span>Karyawan Aktif</span>
                            <Users className="size-3.5 text-ink-subtle" aria-hidden="true" />
                        </div>
                        <p className="mt-1.5 font-sans text-[22px] leading-none font-bold tracking-[-0.02em] text-ink tabular-nums">
                            {summary.employeesActive}/{summary.employees}
                        </p>
                    </div>

                    <div className="bg-card px-4 py-3.5">
                        <div className="flex items-center justify-between text-[11px] font-semibold tracking-[0.05em] text-ink-muted uppercase">
                            <span>Akun SSO Login</span>
                            <ShieldCheck className="size-3.5 text-ink-subtle" aria-hidden="true" />
                        </div>
                        <p className="mt-1.5 font-sans text-[22px] leading-none font-bold tracking-[-0.02em] text-ink tabular-nums">
                            {summary.usersSso}/{summary.users}
                        </p>
                    </div>
                </div>

                <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
                    {/* Left Column */}
                    <div className="min-w-0 space-y-5">
                        {/* Sinkron Manual */}
                        <section className="rounded-xl border border-border bg-card p-5 shadow-card">
                            <div className="border-b border-border pb-3">
                                <h3 className="text-sm font-semibold text-ink">
                                    Sinkronisasi Manual
                                </h3>
                                <p className="mt-0.5 text-xs text-ink-muted">
                                    Tarik pembaruan struktur organisasi & data karyawan terbaru dari
                                    OptiGate saat ini juga.
                                </p>
                            </div>

                            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-12">
                                <div className="space-y-1.5 sm:col-span-5">
                                    <Label htmlFor="scopeMode" className="text-xs font-medium text-ink">
                                        Jenis Sinkronisasi
                                    </Label>
                                    <select
                                        id="scopeMode"
                                        value={syncForm.data.scopeMode}
                                        onChange={(e) =>
                                            syncForm.setData('scopeMode', e.target.value as SyncScopeMode)
                                        }
                                        className="h-9 w-full rounded-lg border border-border bg-card px-3 text-sm text-ink outline-none focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-brand/15"
                                    >
                                        <option value="semua">Semua (Cabang + Master + Karyawan)</option>
                                        <option value="master">Master Organisasi Saja</option>
                                        <option value="karyawan">Karyawan Saja</option>
                                    </select>
                                </div>

                                <div className="space-y-1.5 sm:col-span-5">
                                    <Label htmlFor="company_id" className="text-xs font-medium text-ink">
                                        Perusahaan / Cabang
                                    </Label>
                                    <select
                                        id="company_id"
                                        value={syncForm.data.company_id}
                                        onChange={(e) => syncForm.setData('company_id', e.target.value)}
                                        className="h-9 w-full rounded-lg border border-border bg-card px-3 text-sm text-ink outline-none focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-brand/15"
                                    >
                                        <option value="">Semua Perusahaan</option>
                                        {companies.map((c) => (
                                            <option key={c.id} value={c.id}>
                                                {c.name} {c.code ? `(${c.code})` : ''}
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                <div className="space-y-1.5 sm:col-span-2">
                                    <Label htmlFor="limit" className="text-xs font-medium text-ink">
                                        Limit
                                    </Label>
                                    <Input
                                        id="limit"
                                        type="number"
                                        min={1}
                                        max={1000}
                                        disabled={syncForm.data.scopeMode === 'master'}
                                        placeholder="Semua"
                                        value={syncForm.data.limit}
                                        onChange={(e) => syncForm.setData('limit', e.target.value)}
                                    />
                                </div>
                            </div>

                            <div className="mt-4 flex flex-wrap items-center gap-2.5">
                                <Button
                                    type="button"
                                    size="sm"
                                    disabled={!canUpdate || syncForm.processing}
                                    onClick={() => triggerSync(false)}
                                >
                                    <RefreshCw
                                        className={cn('size-3.5', syncForm.processing && 'animate-spin')}
                                        aria-hidden="true"
                                    />
                                    {syncForm.processing ? 'Menyinkronkan…' : 'Sinkron Sekarang'}
                                </Button>

                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    disabled={!canUpdate || syncForm.processing}
                                    onClick={() => triggerSync(true)}
                                >
                                    Pratinjau (Dry Run)
                                </Button>

                                {!canUpdate && (
                                    <span className="text-xs text-warning">
                                        Memerlukan izin gate.update untuk menjalankan sinkronisasi.
                                    </span>
                                )}
                            </div>
                        </section>

                        {/* Jadwal Otomatis */}
                        <section className="rounded-xl border border-border bg-card p-5 shadow-card">
                            <div className="flex items-center justify-between gap-3 border-b border-border pb-3">
                                <div>
                                    <h3 className="text-sm font-semibold text-ink">
                                        Penarikan Data Berkala & Login JIT
                                    </h3>
                                    <p className="mt-0.5 text-xs text-ink-muted">
                                        Atur frekuensi sinkronisasi otomatis master organisasi dan karyawan.
                                    </p>
                                </div>
                                <Badge
                                    variant="outline"
                                    className={
                                        scheduleForm.data.schedule_enabled
                                            ? 'border-success/25 bg-success-subtle text-success'
                                            : 'text-ink-muted'
                                    }
                                >
                                    {scheduleForm.data.schedule_enabled ? 'Aktif' : 'Nonaktif'}
                                </Badge>
                            </div>

                            <form onSubmit={submitSchedule} className="mt-4 space-y-4">
                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                                    <div className="space-y-1.5">
                                        <Label
                                            htmlFor="karyawan_interval_minutes"
                                            className="text-xs font-medium text-ink"
                                        >
                                            Interval Karyawan (menit)
                                        </Label>
                                        <Input
                                            id="karyawan_interval_minutes"
                                            type="number"
                                            min={5}
                                            max={1440}
                                            disabled={!canUpdate}
                                            value={scheduleForm.data.karyawan_interval_minutes}
                                            onChange={(e) =>
                                                scheduleForm.setData(
                                                    'karyawan_interval_minutes',
                                                    Number(e.target.value),
                                                )
                                            }
                                        />
                                    </div>

                                    <div className="space-y-1.5">
                                        <Label
                                            htmlFor="master_daily_at"
                                            className="text-xs font-medium text-ink"
                                        >
                                            Jam Sync Master Harian
                                        </Label>
                                        <Input
                                            id="master_daily_at"
                                            type="time"
                                            disabled={!canUpdate}
                                            value={scheduleForm.data.master_daily_at}
                                            onChange={(e) =>
                                                scheduleForm.setData('master_daily_at', e.target.value)
                                            }
                                        />
                                    </div>

                                    <div className="space-y-1.5">
                                        <Label
                                            htmlFor="grace_miss_count"
                                            className="text-xs font-medium text-ink"
                                        >
                                            Toleransi Hilang (Grace)
                                        </Label>
                                        <Input
                                            id="grace_miss_count"
                                            type="number"
                                            min={1}
                                            max={10}
                                            disabled={!canUpdate}
                                            value={scheduleForm.data.grace_miss_count}
                                            onChange={(e) =>
                                                scheduleForm.setData(
                                                    'grace_miss_count',
                                                    Number(e.target.value),
                                                )
                                            }
                                        />
                                    </div>
                                </div>

                                <div className="flex flex-wrap gap-5 pt-1">
                                    <div className="flex items-center gap-2">
                                        <Checkbox
                                            id="schedule_enabled"
                                            disabled={!canUpdate}
                                            checked={Boolean(scheduleForm.data.schedule_enabled)}
                                            onCheckedChange={(checked) =>
                                                scheduleForm.setData('schedule_enabled', checked === true)
                                            }
                                        />
                                        <Label
                                            htmlFor="schedule_enabled"
                                            className="cursor-pointer text-xs font-medium text-ink"
                                        >
                                            Aktifkan jadwal sinkronisasi berkala
                                        </Label>
                                    </div>

                                    <div className="flex items-center gap-2">
                                        <Checkbox
                                            id="jit_enabled"
                                            disabled={!canUpdate}
                                            checked={Boolean(scheduleForm.data.jit_enabled)}
                                            onCheckedChange={(checked) =>
                                                scheduleForm.setData('jit_enabled', checked === true)
                                            }
                                        />
                                        <Label
                                            htmlFor="jit_enabled"
                                            className="cursor-pointer text-xs font-medium text-ink"
                                        >
                                            Sync JIT otomatis saat karyawan login SSO
                                        </Label>
                                    </div>
                                </div>

                                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
                                    <p className="text-[11px] text-ink-subtle">
                                        {gateStatus.pacuEnabled
                                            ? 'Dipacu otomatis dari traffic web (~tiap 60 dtk) tanpa perlu cron di Windows/dev.'
                                            : 'Mengikuti cron `php artisan schedule:run` pada server.'}
                                    </p>

                                    <Button
                                        type="submit"
                                        variant="secondary"
                                        size="sm"
                                        disabled={!canUpdate || scheduleForm.processing}
                                    >
                                        {scheduleForm.processing ? 'Menyimpan…' : 'Simpan Jadwal'}
                                    </Button>
                                </div>
                            </form>
                        </section>

                        {/* Perusahaan ↔ Unit Bisnis + Referensi SAML */}
                        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                            <section className="rounded-xl border border-border bg-card p-5 shadow-card">
                                <div className="flex items-center gap-2 border-b border-border pb-3">
                                    <Link2 className="size-4 text-ink-muted" aria-hidden="true" />
                                    <h3 className="text-sm font-semibold text-ink">
                                        Perusahaan OptiGate ↔ Cabang
                                    </h3>
                                </div>

                                <div className="mt-3 space-y-2">
                                    {companies.map((c) => (
                                        <div
                                            key={c.id}
                                            className="flex items-center justify-between gap-2 rounded-lg border border-border bg-surface-raised px-3 py-2 text-xs"
                                        >
                                            <div className="min-w-0">
                                                <p className="truncate font-medium text-ink">{c.name}</p>
                                                <p className="font-mono text-[10px] text-ink-subtle">
                                                    ID {c.id} · {c.code ?? '—'}
                                                </p>
                                            </div>
                                            {c.tenant_name ? (
                                                <Badge className="shrink-0 border-success/25 bg-success-subtle text-success hover:bg-success-subtle">
                                                    {c.tenant_code?.toUpperCase()}
                                                </Badge>
                                            ) : (
                                                <Badge variant="outline" className="shrink-0 text-ink-muted">
                                                    Belum tertaut
                                                </Badge>
                                            )}
                                        </div>
                                    ))}
                                    {companies.length === 0 && (
                                        <p className="py-4 text-center text-xs text-ink-muted">
                                            {gateStatus.terhubung
                                                ? 'Belum ada data perusahaan dari OptiGate.'
                                                : 'Tidak dapat memuat daftar perusahaan — periksa token & koneksi OptiGate.'}
                                        </p>
                                    )}
                                </div>
                            </section>

                            <section className="rounded-xl border border-border bg-card p-5 shadow-card">
                                <div className="flex items-center gap-2 border-b border-border pb-3">
                                    <KeyRound className="size-4 text-ink-muted" aria-hidden="true" />
                                    <h3 className="text-sm font-semibold text-ink">
                                        Endpoint SAML 2.0 (Service Provider)
                                    </h3>
                                </div>

                                <dl className="mt-3 space-y-2.5 text-xs">
                                    <div className="flex items-center justify-between gap-2 rounded bg-surface-sunken px-2.5 py-1.5">
                                        <dt className="text-[11px] font-medium text-ink-muted">
                                            Mode Autentikasi
                                        </dt>
                                        <dd className="flex items-center gap-1.5 font-mono text-[11px] text-ink">
                                            <span className="font-semibold uppercase">
                                                {samlStatus.authMode ?? 'local'}
                                            </span>
                                            <span className="text-ink-subtle">·</span>
                                            <span className="text-ink-muted">
                                                Login Lokal:{' '}
                                                {samlStatus.allowLocalLogin
                                                    ? 'Aktif'
                                                    : 'Nonaktif'}
                                            </span>
                                        </dd>
                                    </div>
                                    <div>
                                        <dt className="text-[11px] font-medium text-ink-muted">
                                            SP Entity ID
                                        </dt>
                                        <dd className="mt-0.5 truncate rounded bg-surface-sunken px-2 py-1 font-mono text-[11px] text-ink">
                                            {samlStatus.spEntityId ?? '—'}
                                        </dd>
                                    </div>
                                    <div>
                                        <dt className="text-[11px] font-medium text-ink-muted">
                                            ACS URL (Assertion Consumer Service)
                                        </dt>
                                        <dd className="mt-0.5 truncate rounded bg-surface-sunken px-2 py-1 font-mono text-[11px] text-ink">
                                            {samlStatus.spAcsUrl}
                                        </dd>
                                    </div>
                                    <div>
                                        <dt className="text-[11px] font-medium text-ink-muted">
                                            IdP Metadata URL
                                        </dt>
                                        <dd className="mt-0.5 truncate rounded bg-surface-sunken px-2 py-1 font-mono text-[11px] text-ink">
                                            {samlStatus.metadataUrl ?? 'Konfigurasi statis env'}
                                        </dd>
                                    </div>
                                    <div className="pt-1">
                                        <a
                                            href={samlStatus.spMetadataUrl}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="text-[11px] font-medium text-brand hover:underline"
                                        >
                                            Lihat XML Metadata SP (/auth/sso/metadata) →
                                        </a>
                                    </div>
                                </dl>
                            </section>
                        </div>
                    </div>

                    {/* Right Sticky Column: Sync History */}
                    <aside className="min-w-0 xl:sticky xl:top-6">
                        <section className="overflow-hidden rounded-xl border border-border bg-card shadow-card">
                            <div className="flex items-center justify-between border-b border-border px-4 py-3">
                                <h3 className="text-sm font-semibold text-ink">
                                    Riwayat Sinkronisasi
                                </h3>
                                <span className="font-mono text-xs text-ink-subtle">
                                    {history.length} terakhir
                                </span>
                            </div>

                            {history.length === 0 ? (
                                <p className="px-4 py-8 text-center text-xs text-ink-muted">
                                    Belum ada riwayat sinkronisasi.
                                </p>
                            ) : (
                                <div className="divide-y divide-border">
                                    {history.map((item) => (
                                        <div key={item.id} className="px-4 py-3 text-xs">
                                            <div className="flex items-center justify-between gap-2">
                                                <div className="flex min-w-0 items-center gap-1.5">
                                                    <span className="font-semibold text-ink capitalize">
                                                        {item.kind === 'semua'
                                                            ? 'Master + Karyawan'
                                                            : item.kind}
                                                    </span>
                                                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-ink-muted dark:bg-slate-800">
                                                        {sourceLabel(item.source)}
                                                    </span>
                                                    {item.is_dry_run && (
                                                        <span className="rounded bg-warning-subtle px-1.5 py-0.5 text-[10px] font-medium text-warning">
                                                            Dry Run
                                                        </span>
                                                    )}
                                                </div>

                                                <Badge
                                                    variant="outline"
                                                    className={cn(
                                                        'shrink-0 text-[10px]',
                                                        item.count_gagal > 0
                                                            ? 'border-warning/25 bg-warning-subtle text-warning'
                                                            : 'border-success/25 bg-success-subtle text-success',
                                                    )}
                                                >
                                                    {item.count_gagal > 0
                                                        ? `${item.count_gagal} gagal`
                                                        : 'OK'}
                                                </Badge>
                                            </div>

                                            <p className="mt-1 text-ink-muted tabular-nums">
                                                {summarizeLog(item)}
                                                {item.scope ? ` · ${item.scope}` : ''}
                                            </p>

                                            {item.error_summary && (
                                                <p className="mt-1 line-clamp-2 rounded bg-danger-subtle px-2 py-1 text-[11px] text-danger">
                                                    {item.error_summary}
                                                </p>
                                            )}

                                            <p className="mt-1 text-[11px] text-ink-subtle">
                                                {item.user?.name ?? 'Scheduler Sistem'} ·{' '}
                                                {formatTimestamp(item.created_at)}
                                            </p>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </section>
                    </aside>
                </div>
            </div>
        </>
    );
}
