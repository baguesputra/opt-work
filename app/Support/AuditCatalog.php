<?php

namespace App\Support;

use Illuminate\Support\Str;

/**
 * Katalog terpusat metadata aksi Log Audit (label Bahasa Indonesia, kategori,
 * severity, serta ringkasan User-Agent) untuk kebutuhan keamanan & investigasi.
 */
final class AuditCatalog
{
    /**
     * @var array<string, string>
     */
    public const CATEGORIES = [
        'auth' => 'Autentikasi & Sesi',
        'access' => 'Keamanan Akses',
        'rbac' => 'Hak Akses & Akun',
        'settings' => 'Pengaturan & Integrasi',
        'data' => 'Data & Ekspor',
    ];

    /**
     * @var array<string, string>
     */
    public const SEVERITIES = [
        'critical' => 'Kritis',
        'warning' => 'Peringatan',
        'info' => 'Info',
    ];

    /**
     * @var array<string, array{label: string, category: string, severity: string}>
     */
    private const ACTIONS = [
        // Keamanan Akses
        'access.denied' => ['label' => 'Akses Ditolak (403)', 'category' => 'access', 'severity' => 'critical'],

        // Autentikasi & Sesi
        'auth.login' => ['label' => 'Login Berhasil', 'category' => 'auth', 'severity' => 'info'],
        'auth.login.failed' => ['label' => 'Login Gagal', 'category' => 'auth', 'severity' => 'critical'],
        'auth.sso.denied' => ['label' => 'Login SSO Ditolak', 'category' => 'auth', 'severity' => 'critical'],
        'auth.logout' => ['label' => 'Logout', 'category' => 'auth', 'severity' => 'info'],
        'auth.password.updated' => ['label' => 'Ubah Kata Sandi', 'category' => 'auth', 'severity' => 'warning'],
        'tenant.switch' => ['label' => 'Pindah Cabang', 'category' => 'auth', 'severity' => 'info'],
        'impersonation.start' => ['label' => 'Mulai Impersonasi Cabang', 'category' => 'auth', 'severity' => 'warning'],
        'impersonation.stop' => ['label' => 'Akhiri Impersonasi Cabang', 'category' => 'auth', 'severity' => 'info'],

        // Hak Akses & Akun
        'employee.ban' => ['label' => 'Blokir Karyawan', 'category' => 'rbac', 'severity' => 'critical'],
        'employee.unban' => ['label' => 'Buka Blokir Karyawan', 'category' => 'rbac', 'severity' => 'warning'],
        'akun.link' => ['label' => 'Tautkan Akun Karyawan', 'category' => 'rbac', 'severity' => 'warning'],
        'akun.unlink' => ['label' => 'Lepas Tautan Akun', 'category' => 'rbac', 'severity' => 'warning'],
        'akun.roles.sync' => ['label' => 'Ubah Peran Akun', 'category' => 'rbac', 'severity' => 'critical'],
        'role.create' => ['label' => 'Buat Peran Baru', 'category' => 'rbac', 'severity' => 'warning'],
        'role.update' => ['label' => 'Ubah Peran', 'category' => 'rbac', 'severity' => 'warning'],
        'role.delete' => ['label' => 'Hapus Peran', 'category' => 'rbac', 'severity' => 'critical'],
        'role.permissions.sync' => ['label' => 'Ubah Matriks Izin Peran', 'category' => 'rbac', 'severity' => 'critical'],
        'permission.create' => ['label' => 'Tambah Definisi Izin', 'category' => 'rbac', 'severity' => 'warning'],
        'permission.update' => ['label' => 'Ubah Definisi Izin', 'category' => 'rbac', 'severity' => 'warning'],
        'permission.delete' => ['label' => 'Hapus Definisi Izin', 'category' => 'rbac', 'severity' => 'critical'],

        // Pengaturan & Integrasi
        'whatsapp.phone.update' => ['label' => 'Ubah Nomor WhatsApp', 'category' => 'settings', 'severity' => 'warning'],
        'whatsapp.session.start' => ['label' => 'Mulai Sesi WhatsApp', 'category' => 'settings', 'severity' => 'info'],
        'whatsapp.session.stop' => ['label' => 'Putuskan Sesi WhatsApp', 'category' => 'settings', 'severity' => 'warning'],
        'whatsapp.test' => ['label' => 'Uji Kirim WhatsApp', 'category' => 'settings', 'severity' => 'info'],
        'whatsapp.outbox.retry' => ['label' => 'Kirim Ulang Outbox WA', 'category' => 'settings', 'severity' => 'info'],
        'escalation.rule.create' => ['label' => 'Tambah Jenjang Eskalasi SLA', 'category' => 'settings', 'severity' => 'warning'],
        'escalation.rule.update' => ['label' => 'Ubah Jenjang Eskalasi SLA', 'category' => 'settings', 'severity' => 'warning'],
        'escalation.rule.delete' => ['label' => 'Hapus Jenjang Eskalasi SLA', 'category' => 'settings', 'severity' => 'warning'],
        'escalation.rule.copy' => ['label' => 'Salin Aturan Eskalasi', 'category' => 'settings', 'severity' => 'warning'],
        'work_type.create' => ['label' => 'Tambah Jenis Pekerjaan', 'category' => 'settings', 'severity' => 'info'],
        'work_type.update' => ['label' => 'Ubah Jenis Pekerjaan', 'category' => 'settings', 'severity' => 'info'],
        'work_type.delete' => ['label' => 'Hapus Jenis Pekerjaan', 'category' => 'settings', 'severity' => 'warning'],
        'gate.schedule.update' => ['label' => 'Ubah Jadwal Sync OptiGate', 'category' => 'settings', 'severity' => 'warning'],
        'gate.sync.trigger' => ['label' => 'Picu Sinkronisasi OptiGate', 'category' => 'settings', 'severity' => 'info'],
        'department.dispatch_mode.update' => ['label' => 'Ubah Mode Dispatch Unit', 'category' => 'settings', 'severity' => 'warning'],
        'location.create' => ['label' => 'Tambah Master Lokasi', 'category' => 'settings', 'severity' => 'info'],
        'location.update' => ['label' => 'Ubah Master Lokasi', 'category' => 'settings', 'severity' => 'info'],
        'location.delete' => ['label' => 'Hapus Master Lokasi', 'category' => 'settings', 'severity' => 'warning'],
        'location.seed_defaults' => ['label' => 'Muat Template Lokasi Mall', 'category' => 'settings', 'severity' => 'info'],

        // Data Destruktif & Ekspor
        'work_order.delete' => ['label' => 'Hapus Work Order', 'category' => 'data', 'severity' => 'critical'],
        'work_order.hold.approve' => ['label' => 'Setujui Kendala WO (On-Hold)', 'category' => 'data', 'severity' => 'warning'],
        'work_order.hold.reject' => ['label' => 'Tolak Kendala WO', 'category' => 'data', 'severity' => 'warning'],
        'report.export.work_orders' => ['label' => 'Ekspor CSV Work Order', 'category' => 'data', 'severity' => 'warning'],
        'report.export.daily_work' => ['label' => 'Ekspor CSV Daily Work', 'category' => 'data', 'severity' => 'warning'],
        'report.export.audit_logs' => ['label' => 'Ekspor CSV Log Audit', 'category' => 'data', 'severity' => 'warning'],
    ];

    /**
     * @return array{label: string, category: string, category_label: string, severity: string, severity_label: string}
     */
    public static function describe(string $action): array
    {
        $entry = self::ACTIONS[$action] ?? [
            'label' => Str::headline(str_replace(['.', '_'], ' ', $action)),
            'category' => 'settings',
            'severity' => 'info',
        ];

        return [
            'label' => $entry['label'],
            'category' => $entry['category'],
            'category_label' => self::CATEGORIES[$entry['category']] ?? $entry['category'],
            'severity' => $entry['severity'],
            'severity_label' => self::SEVERITIES[$entry['severity']] ?? $entry['severity'],
        ];
    }

    /**
     * @return list<string>
     */
    public static function actionsForCategory(string $category): array
    {
        $actions = [];
        foreach (self::ACTIONS as $name => $meta) {
            if ($meta['category'] === $category) {
                $actions[] = $name;
            }
        }

        return $actions;
    }

    /**
     * @return list<string>
     */
    public static function actionsForSeverity(string $severity): array
    {
        $actions = [];
        foreach (self::ACTIONS as $name => $meta) {
            if ($meta['severity'] === $severity) {
                $actions[] = $name;
            }
        }

        return $actions;
    }

    /**
     * @return list<string>
     */
    public static function securityAlertActions(): array
    {
        return ['access.denied', 'auth.login.failed', 'auth.sso.denied'];
    }

    /**
     * @return list<array{value: string, label: string}>
     */
    public static function categoryOptions(): array
    {
        $options = [];
        foreach (self::CATEGORIES as $value => $label) {
            $options[] = ['value' => $value, 'label' => $label];
        }

        return $options;
    }

    /**
     * @return list<array{value: string, label: string}>
     */
    public static function severityOptions(): array
    {
        $options = [];
        foreach (self::SEVERITIES as $value => $label) {
            $options[] = ['value' => $value, 'label' => $label];
        }

        return $options;
    }

    public static function summarizeUserAgent(?string $ua): ?string
    {
        if (! is_string($ua) || trim($ua) === '') {
            return null;
        }

        $browser = match (true) {
            str_contains($ua, 'Edg/') || str_contains($ua, 'Edge/') => 'Edge',
            str_contains($ua, 'OPR/') || str_contains($ua, 'Opera') => 'Opera',
            str_contains($ua, 'Chrome/') && ! str_contains($ua, 'Edg/') => 'Chrome',
            str_contains($ua, 'Firefox/') => 'Firefox',
            str_contains($ua, 'Safari/') && ! str_contains($ua, 'Chrome/') => 'Safari',
            str_contains($ua, 'curl/') => 'cURL',
            str_contains($ua, 'Symfony') || str_contains($ua, 'Pest') => 'Automated Test',
            default => 'Browser',
        };

        $os = match (true) {
            str_contains($ua, 'Windows') => 'Windows',
            str_contains($ua, 'iPhone') || str_contains($ua, 'iPad') => 'iOS',
            str_contains($ua, 'Android') => 'Android',
            str_contains($ua, 'Mac OS X') || str_contains($ua, 'Macintosh') => 'macOS',
            str_contains($ua, 'Linux') => 'Linux',
            default => null,
        };

        return $os ? "{$browser} · {$os}" : $browser;
    }
}
