import { MapPin } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
    Select,
    SelectContent,
    SelectGroup,
    SelectItem,
    SelectLabel,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import type { LocationOption } from '@/components/work-orders/work-order-target-fields';

/**
 * Pemilih lokasi fisik hierarkis mengikuti cabang tujuan WO:
 * - Jika cabang tujuan punya >= 1 lokasi master aktif → Select terkelompok + input detail titik.
 * - Jika cabang tujuan belum dikonfigurasi master lokasinya → fallback input teks bebas.
 */
export function LocationPicker({
    locations = [],
    branchName,
    locationId,
    locationDetail,
    locationText,
    onChange,
    errors = {},
}: {
    locations?: LocationOption[];
    branchName?: string | null;
    locationId: string;
    locationDetail: string;
    locationText: string;
    onChange: (next: {
        location_id: string;
        location_detail: string;
        location: string;
    }) => void;
    errors?: {
        location_id?: string;
        location_detail?: string;
        location?: string;
    };
}) {
    const [search, setSearch] = useState('');
    const hasMasterLocations = locations.length > 0;

    const grouped = useMemo(() => {
        const needle = search.trim().toLowerCase();
        const filtered =
            needle === ''
                ? locations
                : locations.filter(
                      (loc) =>
                          loc.full_path.toLowerCase().includes(needle) ||
                          loc.name.toLowerCase().includes(needle) ||
                          (loc.code ?? '').toLowerCase().includes(needle),
                  );

        const groups = new Map<string, LocationOption[]>();
        for (const loc of filtered) {
            const rootName = loc.full_path.split(' › ')[0] || 'Lokasi';
            const list = groups.get(rootName) ?? [];
            list.push(loc);
            groups.set(rootName, list);
        }

        return Array.from(groups.entries());
    }, [locations, search]);

    if (!hasMasterLocations) {
        return (
            <div className="space-y-1.5">
                <Label htmlFor="location" className="text-xs font-medium text-ink">
                    Lokasi Kejadian / Area{' '}
                    <span className="font-normal text-ink-subtle">(opsional)</span>
                </Label>
                <div className="relative">
                    <MapPin
                        className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-ink-subtle"
                        aria-hidden="true"
                    />
                    <Input
                        id="location"
                        placeholder="mis. Lt. 2, Ruang Rapat Utama / Unit Tenant A-12"
                        autoComplete="off"
                        value={locationText}
                        onChange={(e) =>
                            onChange({
                                location_id: '',
                                location_detail: locationDetail,
                                location: e.target.value,
                            })
                        }
                        className="h-9 pl-8 text-sm"
                        aria-invalid={Boolean(errors.location)}
                    />
                </div>
                {errors.location && (
                    <p className="text-xs text-danger">{errors.location}</p>
                )}
            </div>
        );
    }

    return (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5" id="location_id">
                <Label htmlFor="location-master" className="text-xs font-medium text-ink">
                    Lokasi / Penempatan <span className="text-danger">*</span>
                    {branchName && (
                        <span className="ml-1 font-normal text-ink-subtle">
                            ({branchName})
                        </span>
                    )}
                </Label>
                <Select
                    value={locationId || undefined}
                    onValueChange={(nextId) => {
                        const selected = locations.find((l) => l.id === nextId);
                        onChange({
                            location_id: nextId,
                            location_detail: locationDetail,
                            location: selected
                                ? locationDetail.trim() !== ''
                                    ? `${selected.full_path} — ${locationDetail.trim()}`
                                    : selected.full_path
                                : '',
                        });
                    }}
                >
                    <SelectTrigger
                        id="location-master"
                        className="h-9 w-full bg-card text-sm"
                        aria-invalid={Boolean(errors.location_id)}
                    >
                        <SelectValue placeholder="Pilih gedung, lantai, atau area parkir..." />
                    </SelectTrigger>
                    <SelectContent className="max-h-72">
                        {locations.length > 8 && (
                            <div
                                className="sticky top-0 z-10 border-b border-border bg-popover p-1.5"
                                onKeyDown={(e) => e.stopPropagation()}
                            >
                                <Input
                                    type="search"
                                    value={search}
                                    onChange={(e) => setSearch(e.target.value)}
                                    placeholder="Cari DM1, P2, Parkir Timur..."
                                    className="h-7 text-xs"
                                />
                            </div>
                        )}
                        {grouped.length === 0 ? (
                            <p className="px-2 py-3 text-center text-xs text-ink-muted">
                                Lokasi tidak ditemukan
                            </p>
                        ) : (
                            grouped.map(([groupLabel, items]) => (
                                <SelectGroup key={groupLabel}>
                                    <SelectLabel className="text-[10px] font-semibold tracking-wider text-ink-subtle uppercase">
                                        {groupLabel}
                                    </SelectLabel>
                                    {items.map((loc) => (
                                        <SelectItem key={loc.id} value={loc.id}>
                                            <span className="truncate">{loc.full_path}</span>
                                        </SelectItem>
                                    ))}
                                </SelectGroup>
                            ))
                        )}
                    </SelectContent>
                </Select>
                {errors.location_id && (
                    <p className="text-xs text-danger">{errors.location_id}</p>
                )}
            </div>

            <div className="space-y-1.5">
                <Label htmlFor="location-detail" className="text-xs font-medium text-ink">
                    Detail Titik / Ruangan{' '}
                    <span className="font-normal text-ink-subtle">(opsional)</span>
                </Label>
                <Input
                    id="location-detail"
                    maxLength={160}
                    placeholder="mis. Dekat lift timur / Unit A-12"
                    value={locationDetail}
                    onChange={(e) => {
                        const nextDetail = e.target.value;
                        const selected = locations.find((l) => l.id === locationId);
                        onChange({
                            location_id: locationId,
                            location_detail: nextDetail,
                            location: selected
                                ? nextDetail.trim() !== ''
                                    ? `${selected.full_path} — ${nextDetail.trim()}`
                                    : selected.full_path
                                : locationText,
                        });
                    }}
                    className="h-9 text-sm"
                    aria-invalid={Boolean(errors.location_detail)}
                />
                {errors.location_detail && (
                    <p className="text-xs text-danger">{errors.location_detail}</p>
                )}
            </div>
        </div>
    );
}
