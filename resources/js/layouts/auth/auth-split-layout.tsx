import { Link } from '@inertiajs/react';
import { home } from '@/routes';
import type { AuthLayoutProps } from '@/types';

const HIGHLIGHTS = [
    {
        title: 'Work Order Terstruktur',
        desc: 'Pengajuan lintas departemen, persetujuan HOD, dan penugasan pelaksana dalam satu alur kerja.',
    },
    {
        title: 'Terintegrasi OptiGate SSO',
        desc: 'Satu akun perusahaan dengan sinkronisasi otomatis cabang, divisi, jabatan, dan karyawan.',
    },
    {
        title: 'Kontrol SLA & Eskalasi Real-Time',
        desc: 'Pemantauan target kerja 3–6 hari kerja lengkap dengan timer aktivitas dan arsip Work Data.',
    },
];

function BrandWordmark({ dark = false }: { dark?: boolean }) {
    return (
        <div className="flex items-center gap-3">
            <img
                src="/images/ikon.png"
                alt="WIS 2.0"
                className={
                    dark
                        ? 'size-10 rounded-lg border border-white/15 bg-white object-contain p-1 shadow-2xs'
                        : 'size-10 rounded-lg border border-border bg-white object-contain p-1 shadow-2xs'
                }
            />
            <div className="leading-tight">
                <span
                    className={
                        dark
                            ? 'block text-[10px] font-semibold tracking-[0.16em] text-white/65 uppercase'
                            : 'block text-[10px] font-semibold tracking-[0.16em] text-ink-subtle uppercase'
                    }
                >
                    Work Information System
                </span>
                <span className="mt-0.5 flex items-center gap-1.5">
                    <span
                        className={
                            dark
                                ? 'text-base font-bold tracking-tight text-white'
                                : 'text-base font-bold tracking-tight text-ink'
                        }
                    >
                        WIS
                    </span>
                    <span
                        className={
                            dark
                                ? 'rounded-full border border-white/20 bg-white/10 px-1.5 py-0.5 font-mono text-[10px] leading-none font-semibold tracking-tight text-[#F5B749] tabular-nums'
                                : 'rounded-full border border-brand/25 bg-brand-soft px-1.5 py-0.5 font-mono text-[10px] leading-none font-semibold tracking-tight text-brand-deep tabular-nums dark:text-brand-strong'
                        }
                    >
                        2.0
                    </span>
                </span>
            </div>
        </div>
    );
}

/**
 * Auth chrome for guest screens (`auth/*` and `saml/*`).
 *
 * Single-level Enterprise Corporate split screen: deep executive pine-teal identity panel on
 * desktop left, focused form/status pane on the right.
 */
export default function AuthSplitLayout({ children }: AuthLayoutProps) {
    return (
        <div className="grid min-h-svh w-full bg-canvas lg:grid-cols-[1.05fr_1fr]">
            {/* Left Column: Corporate Identity Panel (Desktop) */}
            <aside
                aria-label="Tentang WIS 2.0"
                className="relative hidden flex-col justify-between overflow-hidden bg-linear-to-b from-[#0F4C3A] via-[#0D3B2E] to-[#092B21] px-12 py-12 text-white lg:flex xl:px-16"
            >
                <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 opacity-[0.07]"
                    style={{
                        backgroundImage:
                            'linear-gradient(rgba(255,255,255,0.4) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.4) 1px, transparent 1px)',
                        backgroundSize: '36px 36px',
                    }}
                />

                <div className="relative z-10">
                    <Link
                        href={home()}
                        className="inline-flex items-center rounded-lg focus-visible:ring-2 focus-visible:ring-white/40 focus-visible:outline-none"
                    >
                        <BrandWordmark dark />
                    </Link>
                </div>

                <div className="relative z-10 max-w-lg">
                    <span className="inline-flex items-center gap-2 rounded-md border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-semibold tracking-wider text-white/80 uppercase">
                        <span className="size-1.5 rounded-full bg-[#F5B749]" />
                        Portal Operasional Internal
                    </span>

                    <h2 className="mt-6 text-3xl leading-tight font-bold tracking-tight text-white xl:text-4xl">
                        Manajemen Work Order &amp; Aktivitas Harian Terpadu.
                    </h2>
                    <p className="mt-3 text-sm leading-relaxed text-white/75">
                        Menghubungkan permintaan kerja antar departemen, pemantauan
                        jadwal, verifikasi hasil lapangan, hingga arsip kinerja unit
                        bisnis secara akuntabel.
                    </p>

                    <ul className="mt-10 divide-y divide-white/10 border-y border-white/10">
                        {HIGHLIGHTS.map((item) => (
                            <li key={item.title} className="py-4">
                                <p className="text-sm font-semibold text-white">
                                    {item.title}
                                </p>
                                <p className="mt-1 text-xs leading-relaxed text-white/65">
                                    {item.desc}
                                </p>
                            </li>
                        ))}
                    </ul>
                </div>

                <div className="relative z-10 flex items-center justify-between border-t border-white/10 pt-5 text-xs text-white/60">
                    <span>PT Tata Optima Property · WIS 2.0</span>
                    <span className="font-mono text-[11px] text-white/45">
                        SAML 2.0 · OptiGate Ready
                    </span>
                </div>
            </aside>

            {/* Right Column: Focused Sign-In / Status Pane */}
            <main className="flex flex-col justify-center bg-canvas px-6 py-10 sm:px-12 lg:px-14">
                <div className="mx-auto w-full max-w-sm">
                    <Link
                        href={home()}
                        className="mb-8 inline-flex items-center rounded-lg focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:outline-none lg:hidden"
                    >
                        <BrandWordmark />
                    </Link>

                    {children}
                </div>
            </main>
        </div>
    );
}
