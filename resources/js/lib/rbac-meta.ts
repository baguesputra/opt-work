import {
    AlarmClock,
    BriefcaseBusiness,
    Building2,
    CalendarClock,
    ClipboardList,
    FileClock,
    Gauge,
    KeyRound,
    LayoutGrid,
    Link2,
    MapPin,
    MessageSquareCode,
    Network,
    ShieldCheck,
    UserCog,
    Users,
    Wrench,
    type LucideIcon,
} from 'lucide-react';

export type MacroCategoryKey = 'operasional' | 'organisasi' | 'sistem';

export type RoleTier = 'platform' | 'manajemen' | 'operasional' | 'pengawas';

export type RoleMeta = {
    label: string;
    description: string;
    tier: RoleTier;
    rank: number;
};

export type GroupMeta = {
    label: string;
    description: string;
    macro: MacroCategoryKey;
    icon: LucideIcon;
    order: number;
};

export type PermissionMeta = {
    label: string;
    description: string;
    verb: string;
};

export const MACRO_CATEGORIES: Record<
    MacroCategoryKey,
    { label: string; description: string; order: number }
> = {
    operasional: {
        label: 'Operasional & Pekerjaan',
        description: 'Dashboard, Work Order, jadwal kerja, histori, dan tugas harian',
        order: 1,
    },
    organisasi: {
        label: 'Organisasi & Master Data',
        description: 'Struktur cabang, departemen, divisi, posisi jabatan, dan karyawan',
        order: 2,
    },
    sistem: {
        label: 'Sistem & Integrasi',
        description: 'Manajemen akun, gateway WhatsApp, OptiGate, peran, dan katalog izin',
        order: 3,
    },
};

export const ROLE_META: Record<string, RoleMeta> = {
    super_admin: {
        label: 'Super Admin',
        description: 'Administrator platform lintas cabang dengan bypass penuh seluruh gate.',
        tier: 'platform',
        rank: 1,
    },
    admin_tenant: {
        label: 'Admin Cabang',
        description: 'Administrator operasional & integrasi cabang (akun, WhatsApp, OptiGate, master data).',
        tier: 'manajemen',
        rank: 2,
    },
    general_manager: {
        label: 'General Manager',
        description: 'Pimpinan tertinggi cabang: pemantauan menyeluruh, review, verifikasi & approval jadwal.',
        tier: 'manajemen',
        rank: 3,
    },
    deputy_general_manager: {
        label: 'Deputy General Manager',
        description: 'Wakil pimpinan cabang: review, verifikasi WO, analitik, dan approval perpanjangan jadwal.',
        tier: 'manajemen',
        rank: 4,
    },
    hod: {
        label: 'Kepala Departemen (HOD)',
        description: 'Pimpinan departemen: approval permintaan lintas dept, review, penugasan, dan verifikasi WO.',
        tier: 'manajemen',
        rank: 5,
    },
    staf_admin_dept: {
        label: 'Staf Admin Departemen',
        description: 'Penerima WO masuk unit kerja, pendelegasi staf pelaksana, & pembuat WO.',
        tier: 'operasional',
        rank: 6,
    },
    team_leader: {
        label: 'Team Leader',
        description: 'Atasan divisi/lapangan: approval WO staf asal, terima & tugaskan WO, & approval extend.',
        tier: 'operasional',
        rank: 7,
    },
    karyawan: {
        label: 'Karyawan',
        description: 'Pengguna standar: buat work order, kerjakan & serahkan hasil WO, serta catat daily work.',
        tier: 'operasional',
        rank: 8,
    },
    field_staff: {
        label: 'Staf Lapangan',
        description: 'Peran pelaksana lapangan (berpasangan dengan karyawan) untuk mencatat dan menyerahkan daily work.',
        tier: 'operasional',
        rank: 9,
    },
    viewer: {
        label: 'Pengawas / Auditor',
        description: 'Akses baca-saja untuk seluruh modul operasional dan organisasi tanpa hak ubah.',
        tier: 'pengawas',
        rank: 10,
    },
    guest: {
        label: 'Akun Baru (Tamu)',
        description: 'Peran awal akun SSO baru tanpa izin akses hingga admin menetapkan peran resmi.',
        tier: 'pengawas',
        rank: 11,
    },
};

export const ROLE_TIER_BADGE: Record<
    RoleTier,
    { label: string; className: string }
> = {
    platform: {
        label: 'Platform',
        className:
            'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300',
    },
    manajemen: {
        label: 'Manajemen',
        className:
            'border-brand/25 bg-brand-soft text-brand-deep dark:text-brand-strong',
    },
    operasional: {
        label: 'Operasional',
        className:
            'border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
    },
    pengawas: {
        label: 'Read-Only / Tamu',
        className:
            'border-border bg-surface-sunken text-ink-muted',
    },
};

export const GROUP_META: Record<string, GroupMeta> = {
    dashboard: {
        label: 'Dashboard Operasional',
        description: 'Ringkasan KPI, kalender work order, dan tren SLA cabang',
        macro: 'operasional',
        icon: Gauge,
        order: 1,
    },
    'work-order': {
        label: 'Work Order',
        description: 'Siklus lengkap pengajuan, review HOD, penugasan, pelaksanaan, & verifikasi WO',
        macro: 'operasional',
        icon: ClipboardList,
        order: 2,
    },
    'work-planning': {
        label: 'Perencanaan Jadwal WO',
        description: 'Detail rencana kerja terjadwal dan persetujuan perubahan tanggal jadwal',
        macro: 'operasional',
        icon: CalendarClock,
        order: 3,
    },
    'daily-work': {
        label: 'Daily Work',
        description: 'Checklist tugas harian karyawan, template rutin, tugas ad-hoc, dan pantau tim',
        macro: 'operasional',
        icon: LayoutGrid,
        order: 5,
    },
    department: {
        label: 'Departemen',
        description: 'Daftar departemen cabang, kepala departemen (HOD), dan sinkronisasi OptiGate',
        macro: 'organisasi',
        icon: Building2,
        order: 6,
    },
    division: {
        label: 'Divisi',
        description: 'Daftar divisi unit kerja dan sinkronisasi dari OptiGate',
        macro: 'organisasi',
        icon: Network,
        order: 7,
    },
    position: {
        label: 'Posisi & Struktur Jabatan',
        description: 'Master jabatan operasional, hierarki organisasi, dan sinkronisasi OptiGate',
        macro: 'organisasi',
        icon: BriefcaseBusiness,
        order: 8,
    },
    employee: {
        label: 'Karyawan',
        description: 'Direktori pelaksana, profil karyawan, dan sinkronisasi data dari OptiGate',
        macro: 'organisasi',
        icon: Users,
        order: 9,
    },
    tenant: {
        label: 'Unit Bisnis (Cabang)',
        description: 'Informasi cabang terdaftar dan sinkronisasi daftar perusahaan dari OptiGate',
        macro: 'organisasi',
        icon: Building2,
        order: 10,
    },
    'work-type': {
        label: 'Master Jenis Pekerjaan',
        description: 'Katalog global jenis pekerjaan Work Order pada Pengaturan Sistem',
        macro: 'organisasi',
        icon: Wrench,
        order: 10,
    },
    location: {
        label: 'Master Penempatan / Lokasi',
        description: 'Hierarki gedung, lantai, zona parkir, dan area fisik per cabang',
        macro: 'organisasi',
        icon: MapPin,
        order: 10,
    },
    escalation: {
        label: 'Eskalasi Keterlambatan SLA',
        description: 'Aturan jenjang dan penerima eskalasi Work Order lewat deadline (H+7, H+10, H+12)',
        macro: 'operasional',
        icon: AlarmClock,
        order: 5,
    },
    akun: {
        label: 'Akun & Penetapan Peran',
        description: 'Penetapan peran pengguna pada akun karyawan yang tertaut',
        macro: 'sistem',
        icon: UserCog,
        order: 11,
    },
    whatsapp: {
        label: 'WhatsApp Gateway',
        description: 'Pemantauan status sesi WhatsApp cabang dan kelola koneksi WAHA',
        macro: 'sistem',
        icon: MessageSquareCode,
        order: 12,
    },
    gate: {
        label: 'OptiGate & Sinkronisasi',
        description: 'Status integrasi OptiGate dan pemicu sinkronisasi master data',
        macro: 'sistem',
        icon: Link2,
        order: 13,
    },
    audit: {
        label: 'Log Audit',
        description: 'Riwayat perubahan data sensitif dan aktivitas administratif',
        macro: 'sistem',
        icon: FileClock,
        order: 14,
    },
    role: {
        label: 'Manajemen Peran',
        description: 'Pengelolaan peran sistem/kustom dan matriks izin per peran',
        macro: 'sistem',
        icon: ShieldCheck,
        order: 14,
    },
    permission: {
        label: 'Katalog Izin',
        description: 'Penambahan, penamaan ulang, dan penghapusan definisi izin',
        macro: 'sistem',
        icon: KeyRound,
        order: 15,
    },
};

export const PERMISSION_META: Record<string, PermissionMeta> = {
    'dashboard.read': {
        label: 'Lihat Dashboard',
        description: 'Mengakses halaman dashboard operasional & ringkasan cabang.',
        verb: 'Lihat',
    },

    'work-order.read': {
        label: 'Lihat Work Order',
        description: 'Melihat daftar dan detail work order yang diizinkan.',
        verb: 'Lihat',
    },
    'work-order.create': {
        label: 'Buat Work Order',
        description: 'Mengajukan tiket work order baru ke departemen tujuan.',
        verb: 'Buat',
    },
    'work-order.update': {
        label: 'Ubah Work Order',
        description: 'Menyunting konten work order sebelum dikunci oleh alur kerja.',
        verb: 'Ubah',
    },
    'work-order.delete': {
        label: 'Batalkan / Hapus Work Order',
        description: 'Menghapus atau membatalkan tiket work order.',
        verb: 'Hapus',
    },
    'work-order.review': {
        label: 'Review HOD Work Order',
        description: 'Meninjau WO masuk, menjadwalkan, atau memutuskan kebutuhan delegasi.',
        verb: 'Review',
    },
    'work-order.assign': {
        label: 'Tugaskan Pelaksana',
        description: 'Menunjuk karyawan atau tim pelaksana beserta tenggat kerja WO.',
        verb: 'Tugaskan',
    },
    'work-order.submit': {
        label: 'Serahkan Hasil WO',
        description: 'Mengisi progres penyelesaian, waktu kerja, dan menyerahkan hasil ke HOD.',
        verb: 'Submit',
    },
    'work-order.verify': {
        label: 'Verifikasi Hasil WO',
        description: 'Menyetujui penutupan work order atau mengembalikan untuk revisi.',
        verb: 'Verifikasi',
    },
    'work-order.extend': {
        label: 'Ajukan Extend Deadline',
        description: 'Mengajukan perpanjangan tenggat SLA untuk work order terlambat.',
        verb: 'Ajukan Extend',
    },
    'work-order.extend-approve': {
        label: 'Setujui Extend Deadline',
        description: 'Menyetujui atau menolak pengajuan perpanjangan tenggat Team Leader/HOD.',
        verb: 'Putuskan Extend',
    },
    'work-order.approve-request': {
        label: 'Approval Permintaan WO',
        description: 'Menyetujui atau menolak pengajuan WO staf divisi/departemen sebelum dirilis ke tujuan.',
        verb: 'Approval Gate',
    },
    'work-order.finalize': {
        label: 'Finalisasi Analitik Post-Mortem',
        description: 'Mengisi dan mengunci permanen penyebab, tindakan, kesimpulan, dan saran solusi WO selesai.',
        verb: 'Finalisasi',
    },

    'work-planning.read': {
        label: 'Lihat Rencana Jadwal',
        description: 'Melihat detail perencanaan kerja pada WO terjadwal.',
        verb: 'Lihat',
    },
    'work-planning.update': {
        label: 'Kelola Detail & Ajukan Reschedule',
        description: 'Mengubah rincian jadwal (jam/budget) dan mengajukan perubahan tanggal jadwal.',
        verb: 'Ubah / Reschedule',
    },
    'work-planning.approve': {
        label: 'Setujui Perubahan Jadwal',
        description: 'Memutuskan pengajuan pergeseran tanggal WO terjadwal (tingkat GM/DGM).',
        verb: 'Setujui Jadwal',
    },

    'daily-work.read': {
        label: 'Lihat Daily Work',
        description: 'Mengakses daftar tugas harian pribadi dan histori penyelesaian.',
        verb: 'Lihat',
    },
    'daily-work.create': {
        label: 'Kelola Template & Tugas Ad-hoc',
        description: 'Membuat template tugas rutin, tugas ad-hoc, dan memantau tim harian.',
        verb: 'Buat / Kelola Tim',
    },
    'daily-work.update': {
        label: 'Perbarui Tugas Harian',
        description: 'Mengubah status, lokasi, dan catatan progres daily work.',
        verb: 'Perbarui',
    },
    'daily-work.delete': {
        label: 'Hapus Template Daily Work',
        description: 'Menghapus template tugas rutin harian karyawan.',
        verb: 'Hapus',
    },
    'daily-work.verify': {
        label: 'Verifikasi & Pantau Tim Daily Work',
        description: 'Menyetujui, menolak untuk revisi, atau mengecualikan (cuti/libur) tugas harian tim.',
        verb: 'Verifikasi',
    },

    'department.read': {
        label: 'Lihat Departemen',
        description: 'Melihat daftar departemen dan detail kepala departemen.',
        verb: 'Lihat',
    },
    'department.update': {
        label: 'Sinkronisasi Departemen',
        description: 'Menjalankan sinkronisasi data departemen dari OptiGate.',
        verb: 'Sinkronisasi',
    },

    'division.read': {
        label: 'Lihat Divisi',
        description: 'Melihat daftar divisi unit kerja dan keterkaitannya.',
        verb: 'Lihat',
    },
    'division.update': {
        label: 'Sinkronisasi Divisi',
        description: 'Menjalankan sinkronisasi data divisi dari OptiGate.',
        verb: 'Sinkronisasi',
    },

    'position.read': {
        label: 'Lihat Posisi & Struktur',
        description: 'Melihat daftar posisi jabatan dan pohon hierarki organisasi.',
        verb: 'Lihat',
    },
    'position.update': {
        label: 'Sinkronisasi Posisi',
        description: 'Menjalankan sinkronisasi posisi jabatan dari OptiGate.',
        verb: 'Sinkronisasi',
    },

    'employee.read': {
        label: 'Lihat Karyawan',
        description: 'Melihat direktori karyawan dan detail profil pelaksana.',
        verb: 'Lihat',
    },
    'employee.update': {
        label: 'Sinkronisasi Karyawan',
        description: 'Menjalankan sinkronisasi data karyawan cabang dari OptiGate.',
        verb: 'Sinkronisasi',
    },

    'tenant.read': {
        label: 'Lihat Unit Bisnis',
        description: 'Melihat daftar cabang/tenant terdaftar dan statistik penggunaannya.',
        verb: 'Lihat',
    },
    'tenant.update': {
        label: 'Sinkronisasi Unit Bisnis',
        description: 'Menjalankan sinkronisasi data perusahaan/cabang dari OptiGate.',
        verb: 'Sinkronisasi',
    },

    'work-type.read': {
        label: 'Lihat Jenis Pekerjaan',
        description: 'Mengakses daftar master jenis pekerjaan pada Pengaturan Sistem.',
        verb: 'Lihat',
    },
    'work-type.create': {
        label: 'Tambah Jenis Pekerjaan',
        description: 'Menambahkan opsi jenis pekerjaan baru untuk formulir Work Order.',
        verb: 'Buat',
    },
    'work-type.update': {
        label: 'Ubah Jenis Pekerjaan',
        description: 'Mengubah nama, urutan, atau status aktif master jenis pekerjaan.',
        verb: 'Ubah',
    },
    'work-type.delete': {
        label: 'Hapus Jenis Pekerjaan',
        description: 'Menghapus jenis pekerjaan yang belum digunakan pada Work Order.',
        verb: 'Hapus',
    },

    'location.read': {
        label: 'Lihat Master Lokasi',
        description: 'Mengakses hierarki penempatan dan area fisik cabang.',
        verb: 'Lihat',
    },
    'location.create': {
        label: 'Tambah Master Lokasi',
        description: 'Menambahkan gedung, lantai, zona parkir, atau titik lokasi baru.',
        verb: 'Buat',
    },
    'location.update': {
        label: 'Ubah Master Lokasi',
        description: 'Mengubah nama, induk hierarki, urutan, atau status aktif lokasi.',
        verb: 'Ubah',
    },
    'location.delete': {
        label: 'Hapus Master Lokasi',
        description: 'Menghapus lokasi yang tidak memiliki sub-lokasi dan belum dipakai WO.',
        verb: 'Hapus',
    },

    'escalation.read': {
        label: 'Lihat Pengaturan Eskalasi SLA',
        description: 'Melihat jenjang hari, penerima notifikasi, dan riwayat eskalasi Work Order.',
        verb: 'Lihat',
    },
    'escalation.update': {
        label: 'Kelola Pengaturan Eskalasi SLA',
        description: 'Menambah, mengubah, menghapus jenjang eskalasi serta menyalin aturan antar cabang.',
        verb: 'Kelola',
    },

    'akun.read': {
        label: 'Lihat Akun & Peran Karyawan',
        description: 'Melihat status tautan akun login dan peran pada direktori karyawan.',
        verb: 'Lihat',
    },
    'akun.update': {
        label: 'Ubah Peran Akun Karyawan',
        description: 'Menetapkan atau mencabut peran akses pada akun karyawan tertaut.',
        verb: 'Ubah Peran',
    },

    'whatsapp.read': {
        label: 'Lihat WhatsApp Gateway',
        description: 'Melihat status koneksi dan konfigurasi sesi WhatsApp cabang.',
        verb: 'Lihat',
    },
    'whatsapp.update': {
        label: 'Kelola Sesi WhatsApp',
        description: 'Menghubungkan ulang QR, restart, atau menghentikan sesi WAHA.',
        verb: 'Kelola',
    },

    'gate.read': {
        label: 'Lihat Integrasi OptiGate',
        description: 'Melihat status sinkronisasi OptiGate di pengaturan sistem.',
        verb: 'Lihat',
    },
    'gate.update': {
        label: 'Jalankan Sinkronisasi OptiGate',
        description: 'Memicu sinkronisasi master data OptiGate dari pengaturan sistem.',
        verb: 'Sinkronisasi',
    },

    'audit.read': {
        label: 'Lihat Log Audit',
        description: 'Membuka riwayat perubahan akun, peran, dan aksi administratif.',
        verb: 'Lihat',
    },

    'role.read': {
        label: 'Lihat Peran & Matriks Izin',
        description: 'Membuka tab Peran pada Pengaturan Peran & Izin.',
        verb: 'Lihat',
    },
    'role.create': {
        label: 'Buat Peran Baru',
        description: 'Menambahkan peran kustom baru ke dalam sistem.',
        verb: 'Buat',
    },
    'role.update': {
        label: 'Ubah Peran & Izinnya',
        description: 'Menyesuaikan daftar izin pada peran atau mengubah nama peran kustom.',
        verb: 'Ubah',
    },
    'role.delete': {
        label: 'Hapus Peran Kustom',
        description: 'Menghapus peran kustom yang sudah tidak memiliki pengguna.',
        verb: 'Hapus',
    },

    'permission.read': {
        label: 'Lihat Katalog Izin',
        description: 'Membuka tab Izin dan menelusuri daftar izin per modul.',
        verb: 'Lihat',
    },
    'permission.create': {
        label: 'Tambah Definisi Izin',
        description: 'Membuat grup izin resource baru beserta aksi CRUD-nya.',
        verb: 'Buat',
    },
    'permission.update': {
        label: 'Ubah Nama Izin',
        description: 'Mengubah identifier resource.aksi pada izin kustom.',
        verb: 'Ubah',
    },
    'permission.delete': {
        label: 'Hapus Definisi Izin',
        description: 'Menghapus izin yang sudah tidak terpasang pada peran mana pun.',
        verb: 'Hapus',
    },
};

export function getRoleMeta(name: string): RoleMeta {
    if (ROLE_META[name]) {
        return ROLE_META[name];
    }

    const label = name
        .replace(/[_-]+/g, ' ')
        .replace(/\b\w/g, (char) => char.toUpperCase());

    return {
        label,
        description: 'Peran kustom dengan kombinasi izin yang disesuaikan.',
        tier: 'operasional',
        rank: 99,
    };
}

export function getGroupMeta(group: string): GroupMeta {
    if (GROUP_META[group]) {
        return GROUP_META[group];
    }

    const label = group
        .replace(/[-.]+/g, ' ')
        .replace(/\b\w/g, (char) => char.toUpperCase());

    return {
        label,
        description: `Izin kustom untuk modul ${label}.`,
        macro: 'sistem',
        icon: KeyRound,
        order: 99,
    };
}

const VERB_LABELS: Record<string, string> = {
    read: 'Lihat',
    create: 'Buat',
    update: 'Ubah',
    delete: 'Hapus',
    review: 'Review',
    assign: 'Tugaskan',
    submit: 'Submit',
    verify: 'Verifikasi',
    extend: 'Ajukan Extend',
    'extend-approve': 'Setujui Extend',
    'approve-request': 'Approval Gate',
    finalize: 'Finalisasi',
    approve: 'Setujui',
};

export function getPermissionMeta(name: string): PermissionMeta {
    if (PERMISSION_META[name]) {
        return PERMISSION_META[name];
    }

    const lastDot = name.lastIndexOf('.');
    const resource = lastDot === -1 ? name : name.slice(0, lastDot);
    const verb = lastDot === -1 ? '' : name.slice(lastDot + 1);
    const verbLabel =
        VERB_LABELS[verb] ??
        verb
            .replace(/[-_]+/g, ' ')
            .replace(/\b\w/g, (char) => char.toUpperCase());
    const groupLabel = getGroupMeta(resource).label;

    return {
        label: verb ? `${verbLabel} ${groupLabel}` : groupLabel,
        description: `Hak akses "${verbLabel.toLowerCase()}" pada resource ${resource}.`,
        verb: verbLabel || name,
    };
}
