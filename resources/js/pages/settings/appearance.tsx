import { Head } from '@inertiajs/react';
import { Check, ListChecks, Monitor, Moon, Sun } from 'lucide-react';
import Heading from '@/components/heading';
import { useAppearance, type Appearance as AppearanceMode } from '@/hooks/use-appearance';
import { cn } from '@/lib/utils';
import { edit as editAppearance } from '@/routes/appearance';

const themes: {
    value: AppearanceMode;
    icon: typeof Sun;
    label: string;
    desc: string;
}[] = [
    {
        value: 'light',
        icon: Sun,
        label: 'Terang',
        desc: 'Cerah untuk kantor dan lapangan siang hari.',
    },
    {
        value: 'dark',
        icon: Moon,
        label: 'Gelap',
        desc: 'Kontras rendah, nyaman untuk shift malam.',
    },
    {
        value: 'system',
        icon: Monitor,
        label: 'Sistem',
        desc: 'Mengikuti pengaturan tema perangkat Anda.',
    },
];

export default function Appearance() {
    return (
        <>
            <Head title="Pengaturan tampilan" />

            <h1 className="sr-only">Pengaturan tampilan</h1>

            <AppearanceShell />
        </>
    );
}

function AppearanceShell() {
    const { appearance, updateAppearance } = useAppearance();
    const active = themes.find((t) => t.value === appearance) ?? themes[0];

    return (
        <div className="space-y-6">
            <div className="rounded-xl border border-border bg-card p-6 shadow-card">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                        <h2 className="text-lg font-bold tracking-tight text-ink">
                            Tampilan Aplikasi
                        </h2>
                        <p className="text-sm text-ink-muted">
                            Atur tema antarmuka untuk kenyamanan ruang kerja Anda
                        </p>
                    </div>
                    <div className="inline-flex items-center gap-2 self-start rounded-full border border-border bg-surface-raised px-3 py-1 text-xs text-ink-muted">
                        <active.icon aria-hidden="true" className="size-3.5 text-brand" />
                        Aktif:{' '}
                        <span className="font-semibold text-ink">{active.label}</span>
                    </div>
                </div>
            </div>

            <div
                role="radiogroup"
                aria-label="Pilihan tema aplikasi"
                className="grid gap-4 md:grid-cols-3"
            >
                {themes.map(({ value, icon: Icon, label, desc }) => {
                    const selected = appearance === value;
                    return (
                        <button
                            key={value}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            onClick={() => updateAppearance(value)}
                            className={cn(
                                'cursor-pointer rounded-xl border bg-card p-5 text-left shadow-card transition-[border-color,background-color] duration-150 focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none',
                                selected
                                    ? 'border-brand bg-brand-soft/25 ring-1 ring-brand/30'
                                    : 'border-border hover:border-border-strong hover:bg-slate-50/60 dark:hover:bg-slate-800/40',
                            )}
                        >
                            <div className="flex items-start justify-between">
                                <div
                                    className={cn(
                                        'flex size-10 items-center justify-center rounded-lg border',
                                        selected
                                            ? 'border-brand/25 bg-brand-soft text-brand'
                                            : 'border-border bg-surface-raised text-ink-muted',
                                    )}
                                >
                                    <Icon aria-hidden="true" className="size-4.5" />
                                </div>
                                <div
                                    aria-hidden="true"
                                    className={cn(
                                        'flex size-5 items-center justify-center rounded-full border transition-colors duration-150',
                                        selected
                                            ? 'border-brand bg-brand text-white'
                                            : 'border-border text-transparent',
                                    )}
                                >
                                    <Check className="size-3" strokeWidth={2.5} />
                                </div>
                            </div>
                            <h3 className="mt-4 text-sm font-semibold text-ink">
                                {label}
                            </h3>
                            <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                                {desc}
                            </p>
                        </button>
                    );
                })}
            </div>

            <div className="rounded-xl border border-border bg-card p-6 shadow-card">
                <Heading
                    variant="small"
                    title="Pratinjau ruang kerja"
                    description="Contoh kartu operasional menggunakan token tema aktif."
                />
                <div className="mt-4 rounded-xl border border-border bg-surface-raised p-4">
                    <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                            <div className="flex size-9 items-center justify-center rounded-lg bg-[#1E3A8A] text-white">
                                <ListChecks aria-hidden="true" className="size-4.5" />
                            </div>
                            <div>
                                <div className="text-sm font-semibold text-ink">
                                    Work Order · WO-2026-1042
                                </div>
                                <div className="text-xs text-ink-muted">
                                    Perbaikan AC Lantai 3 · Normal
                                </div>
                            </div>
                        </div>
                        <span className="rounded-full bg-success-subtle px-2.5 py-0.5 text-xs font-semibold text-success">
                            On track
                        </span>
                    </div>
                    <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-surface-sunken">
                        <div className="h-full w-2/3 rounded-full bg-[#2563EB]" />
                    </div>
                </div>
            </div>
        </div>
    );
}

Appearance.layout = {
    breadcrumbs: [
        {
            title: 'Pengaturan tampilan',
            href: editAppearance(),
        },
    ],
};
