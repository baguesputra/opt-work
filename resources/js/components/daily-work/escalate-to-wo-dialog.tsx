import { useForm } from '@inertiajs/react';
import { ArrowUpRight, Paperclip } from 'lucide-react';
import { useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { formatDateId } from '@/lib/daily-work-date';
import { useRequiredTenant } from '@/lib/tenant';
import { escalate } from '@/routes/daily-work';

export type DepartmentOption = {
    id: string;
    nama_department: string;
};

export type EscalatableDailyWork = {
    id: string;
    work_date: string;
    title: string;
    description: string | null;
    location: string | null;
    result_notes: string | null;
    attachments_count: number;
    employee_name?: string | null;
};

function buildInitialDescription(item: EscalatableDailyWork): string {
    const parts: string[] = [];

    if (item.description && item.description.trim() !== '') {
        parts.push(item.description.trim());
    }

    if (item.result_notes && item.result_notes.trim() !== '') {
        parts.push(`Temuan lapangan: ${item.result_notes.trim()}`);
    }

    const actor = item.employee_name ? ` oleh ${item.employee_name}` : '';
    parts.push(`Dieskalasi dari Daily Work${actor} (${formatDateId(item.work_date)}).`);

    return parts.join('\n\n');
}

export function EscalateToWoDialog({
    open,
    onOpenChange,
    item,
    departments,
    defaultDepartmentId,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    item: EscalatableDailyWork | null;
    departments: DepartmentOption[];
    defaultDepartmentId?: string | null;
}) {
    const tenant = useRequiredTenant('daily-work.index');

    const form = useForm<{
        title: string;
        target_department_id: string;
        category: 'normal' | 'accident' | 'owner';
        priority: 'low' | 'medium' | 'high';
        damage_type: string;
        location: string;
        description: string;
        copy_attachments: boolean;
    }>({
        title: item?.title ?? '',
        target_department_id: defaultDepartmentId ?? departments[0]?.id ?? '',
        category: 'normal',
        priority: 'medium',
        damage_type: '',
        location: item?.location ?? '',
        description: item ? buildInitialDescription(item) : '',
        copy_attachments: true,
    });

    useEffect(() => {
        if (open && item) {
            form.setData({
                title: item.title,
                target_department_id: defaultDepartmentId ?? departments[0]?.id ?? '',
                category: 'normal',
                priority: 'medium',
                damage_type: '',
                location: item.location ?? '',
                description: buildInitialDescription(item),
                copy_attachments: true,
            });
            form.clearErrors();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, item?.id, defaultDepartmentId]);

    if (!item) {
        return null;
    }

    const handleSubmit = (event: React.FormEvent) => {
        event.preventDefault();
        form.post(escalate.url({ tenant, dailyWork: item.id }), {
            preserveScroll: true,
            onSuccess: () => {
                onOpenChange(false);
                form.clearErrors();
            },
        });
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
                <DialogHeader>
                    <DialogTitle>Eskalasi Daily Work ke Work Order</DialogTitle>
                    <DialogDescription>
                        Detail temuan & foto bukti disalin otomatis menjadi tiket Work Order resmi
                        sesuai alur approval & SLA departemen tujuan.
                    </DialogDescription>
                </DialogHeader>

                <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                    <div className="flex flex-col gap-1.5">
                        <Label htmlFor="escalate-title">Judul Work Order</Label>
                        <Input
                            id="escalate-title"
                            required
                            value={form.data.title}
                            onChange={(event) => form.setData('title', event.target.value)}
                            aria-invalid={Boolean(form.errors.title)}
                        />
                        {form.errors.title && (
                            <p className="text-xs text-danger">{form.errors.title}</p>
                        )}
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="escalate-dept">Departemen Tujuan</Label>
                            <Select
                                value={form.data.target_department_id}
                                onValueChange={(value) =>
                                    form.setData('target_department_id', value)
                                }
                            >
                                <SelectTrigger
                                    id="escalate-dept"
                                    aria-invalid={Boolean(form.errors.target_department_id)}
                                    className="w-full"
                                >
                                    <SelectValue placeholder="Pilih departemen" />
                                </SelectTrigger>
                                <SelectContent>
                                    {departments.map((dept) => (
                                        <SelectItem key={dept.id} value={dept.id}>
                                            {dept.nama_department}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            {form.errors.target_department_id && (
                                <p className="text-xs text-danger">
                                    {form.errors.target_department_id}
                                </p>
                            )}
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="escalate-location">Lokasi</Label>
                            <Input
                                id="escalate-location"
                                placeholder="Mis. Lantai 2 Koridor Timur"
                                value={form.data.location}
                                onChange={(event) => form.setData('location', event.target.value)}
                            />
                            {form.errors.location && (
                                <p className="text-xs text-danger">{form.errors.location}</p>
                            )}
                        </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="escalate-category">Kategori WO</Label>
                            <Select
                                value={form.data.category}
                                onValueChange={(value) =>
                                    form.setData(
                                        'category',
                                        value as 'normal' | 'accident' | 'owner',
                                    )
                                }
                            >
                                <SelectTrigger id="escalate-category" className="w-full">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="normal">Normal</SelectItem>
                                    <SelectItem value="accident">Urgent · Kecelakaan</SelectItem>
                                    <SelectItem value="owner">Urgent · Owner</SelectItem>
                                </SelectContent>
                            </Select>
                            {form.errors.category && (
                                <p className="text-xs text-danger">{form.errors.category}</p>
                            )}
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="escalate-priority">Prioritas</Label>
                            <Select
                                value={form.data.priority}
                                onValueChange={(value) =>
                                    form.setData('priority', value as 'low' | 'medium' | 'high')
                                }
                            >
                                <SelectTrigger id="escalate-priority" className="w-full">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="low">Rendah (Low)</SelectItem>
                                    <SelectItem value="medium">Sedang (Medium)</SelectItem>
                                    <SelectItem value="high">Tinggi (High)</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="escalate-damage">Jenis Kerusakan</Label>
                            <Input
                                id="escalate-damage"
                                placeholder="Mis. Pipa bocor / Hardware"
                                value={form.data.damage_type}
                                onChange={(event) =>
                                    form.setData('damage_type', event.target.value)
                                }
                            />
                        </div>
                    </div>

                    <div className="flex flex-col gap-1.5">
                        <Label htmlFor="escalate-desc">Deskripsi & Temuan</Label>
                        <Textarea
                            id="escalate-desc"
                            rows={4}
                            required
                            value={form.data.description}
                            onChange={(event) => form.setData('description', event.target.value)}
                            aria-invalid={Boolean(form.errors.description)}
                        />
                        {form.errors.description && (
                            <p className="text-xs text-danger">{form.errors.description}</p>
                        )}
                    </div>

                    {item.attachments_count > 0 && (
                        <label className="flex items-center gap-2 rounded-lg border border-border bg-surface-sunken/50 p-3 text-xs font-medium text-ink">
                            <Checkbox
                                checked={form.data.copy_attachments}
                                onCheckedChange={(val) =>
                                    form.setData('copy_attachments', Boolean(val))
                                }
                            />
                            <Paperclip aria-hidden="true" className="size-3.5 text-ink-muted" />
                            Lampirkan {item.attachments_count} foto bukti dari Daily Work ke Work
                            Order ini
                        </label>
                    )}

                    {(form.errors as Record<string, string | undefined>).daily_work && (
                        <p className="text-xs text-danger">
                            {(form.errors as Record<string, string | undefined>).daily_work}
                        </p>
                    )}

                    <DialogFooter>
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => onOpenChange(false)}
                        >
                            Batal
                        </Button>
                        <Button type="submit" disabled={form.processing}>
                            <ArrowUpRight aria-hidden="true" className="size-4" />
                            Buat Work Order
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
