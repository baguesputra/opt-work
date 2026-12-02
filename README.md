# OptiWorks (`opt-work`)

**OptiWorks** adalah *Work Management System* (WMS) internal multi-cabang berbasis web untuk mengoordinasikan **Work Order** lintas departemen, **Work Time Log** pelaksana, **Work Planning**, **Work Data** (arsip historis *append-only*), dan **Daily Work**, terintegrasi dengan portal **Optigate** (SAML2 SSO & sinkronisasi master data), **Laravel Reverb** (notifikasi real-time), serta **WAHA** (notifikasi WhatsApp outbound per cabang).

---

## Tech Stack

- **Backend:** PHP `^8.3`, Laravel `^13.17`, `inertiajs/inertia-laravel ^3.0`, `laravel/wayfinder`
- **Multi-Tenancy & RBAC:** `spatie/laravel-multitenancy ^4.0` (single-database, path-based `/{tenant}/...`), `spatie/laravel-permission ^8.3`
- **Auth:** `laravel/fortify ^1.37`, `laravel/socialite` + `socialiteproviders/saml2` (`AUTH_SSO_ENABLED` toggle)
- **Frontend:** React `19.2`, `@inertiajs/react ^3.0`, TypeScript `5.7`, Tailwind CSS `^4.0`, Radix UI / shadcn, FullCalendar v7, Vite `8` (`vite-plus`)
- **Real-time & Messaging:** `laravel/reverb`, `laravel-echo`, WAHA HTTP API (`WahaWhatsAppChannel`)
- **Quality & Testing:** Pest `^5.2`, Larastan/PHPStan `^3.9`, Laravel Pint `^1.27`

---

## Modul Utama

1. **Work Order & Cross-Department Approval Gate** — Pembuatan WO (`Normal` SLA 6 hari kerja, `Urgent · Kecelakaan` / `Urgent · Owner` SLA 3 hari kerja), gerbang persetujuan departemen pengaju (`released_at`), review HOD, penugasan pelaksana, submit hasil & foto, verifikasi, dan cancel-duplikat.
2. **Work Time Log** — Timer kerja pelaksana berbasis server (`accept → start → pause/resume → finish`).
3. **SLA, Eskalasi & Extend Deadline** — Kalkulator hari kerja (`config/holidays.php`), eskalasi harian H+3 / H+5 / H+6 (`app:check-deadline-escalation`), serta perpanjangan deadline berjenjang (`Team Leader → HOD`).
4. **Work Planning** — Penjadwalan WO terencana dan perpanjangan jadwal dengan persetujuan DGM/GM.
5. **Work Data** — Arsip otomatis pasca-WO selesai (`closed`) dengan finalisasi analitik post-mortem satu kali (*append-only*).
6. **Daily Work** — Template tugas rutin harian per karyawan (*materialize-on-view*) serta tugas tambahan (*adhoc*) oleh HOD.
7. **Master Data & Sinkronisasi Optigate** — Data cabang (`tenants`), departemen, divisi, posisi (termasuk pohon hierarki jabatan), karyawan, penautan akun, dan blokir karyawan.
8. **Hak Akses & Audit** — Manajemen peran (`/hak-akses`), izin (`/settings/permissions`), dan pencatatan audit sensitif (`audit_events`).
9. **Notifikasi & Gateway WhatsApp** — Notifikasi terpadu (`database`, `broadcast`, `WahaWhatsAppChannel`) dan manajemen sesi WAHA per cabang (`/settings/whatsapp`).

---

## Quick Start

```bash
# Setup awal (install composer & npm deps, .env, APP_KEY, migrate, build)
composer setup

# Jalankan environment pengembangan
composer dev

# Jalankan lint, static analysis (PHPStan), dan test suite (Pest)
composer test

# Jalankan full CI check (frontend check, tsc, lint, PHPStan, test)
composer ci:check

# Build aset produksi (Wayfinder + tsc + Vite)
npm run build
```

---

## Dokumentasi

Lihat [`docs/README.md`](docs/README.md) untuk daftar lengkap dokumentasi produk, desain, arsitektur, ADR, dan integrasi API Optigate.
