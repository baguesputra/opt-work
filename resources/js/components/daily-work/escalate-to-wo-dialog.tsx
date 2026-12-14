import { useForm } from '@inertiajs/react';
import { ArrowUpRight, Paperclip } from 'lucide-react';
import { useEffect, useState } from 'react';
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
import {
    PersonnelRequirementField,
    WorkOrderTargetPicker,
    WorkTypeSelector,
    type TargetBranchOption,
    type WorkTypeOption,
} from '@/components/work-orders/work-order-target-fields';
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
    parts.push(
        `Dieskalasi dari Daily Work${actor} (${formatDateId(item.work_date)}).`,
    );

    return parts.join('\n\n');
}

export function EscalateToWoDialog({
    open,
    onOpenChange,
    item,
    departments,
    targetBranches = [],
    workTypes = [],
    defaultTargetTenantId = null,
    defaultDepartmentId,
    defaultDivisionId = null,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    item: EscalatableDailyWork | null;
    departments: DepartmentOption[];
    targetBranches?: TargetBranchOption[];
    workTypes?: WorkTypeOption[];
    defaultTargetTenantId?: string | null;
    defaultDepartmentId?: string | null;
    defaultDivisionId?: string | null;
}) {
    const tenant = useRequiredTenant('daily-work.index');

    const initialBranchId =
        defaultTargetTenantId ?? targetBranches[0]?.id ?? '';
    const initialDeptId = defaultDepartmentId ?? departments[0]?.id ?? '';

    const [specifyPersonnel, setSpecifyPersonnel] = useState(false);
    const [personnelDraft, setPersonnelDraft] = useState(1);

    const form = useForm<{
        title: string;
        target_tenant_id: string;
        target_department_id: string;
        target_division_id: string;
        category: 'normal' | 'accident' | 'owner';
        work_type_id: string;
        damage_type: string;
        personnel_count: number | null;
        location: string;
        description: string;
        copy_attachments: boolean;
    }>({
        title: item?.title ?? '',
        target_tenant_id: initialBranchId,
        target_department_id: initialDeptId,
        target_division_id: defaultDivisionId ?? '',
        category: 'normal',
        work_type_id: '',
        damage_type: '',
        personnel_count: null,
        location: item?.location ?? '',
        description: item ? buildInitialDescription(item) : '',
        copy_attachments: true,
    });

    useEffect(() => {
        if (open && item) {
            setSpecifyPersonnel(false);
            setPersonnelDraft(1);
            form.setData({
                title: item.title,
                target_tenant_id:
                    defaultTargetTenantId ?? targetBranches[0]?.id ?? '',
                target_department_id:
                    defaultDepartmentId ?? departments[0]?.id ?? '',
                target_division_id: defaultDivisionId ?? '',
                category: 'normal',
                work_type_id: '',
                damage_type: '',
                personnel_count: null,
                location: item.location ?? '',
                description: buildInitialDescription(item),
                copy_attachments: true,
            });
            form.clearErrors();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, item?.id, defaultDepartmentId, defaultTargetTenantId]);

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
            <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
                <DialogHeader>
                    <DialogTitle>Eskalasi Daily Work ke Work Order</DialogTitle>
                    <DialogDescription>
                        Detail temuan & foto bukti disalin otomatis menjadi
                        tiket Work Order resmi sesuai alur approval & SLA unit
                        tujuan.
                    </DialogDescription>
                </DialogHeader>

                <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                    <div className="flex flex-col gap-1.5">
                        <Label htmlFor="escalate-title">Judul Work Order</Label>
                        <Input
                            id="escalate-title"
                            required
                            value={form.data.title}
                            onChange={(event) =>
                                form.setData('title', event.target.value)
                            }
                            aria-invalid={Boolean(form.errors.title)}
                        />
                        {form.errors.title && (
                            <p className="text-xs text-danger">
                                {form.errors.title}
                            </p>
                        )}
                    </div>

                    {targetBranches.length > 0 ? (
                        <WorkOrderTargetPicker
                            branches={targetBranches}
                            activeTenantId={defaultTargetTenantId}
                            targetTenantId={form.data.target_tenant_id}
                            targetDepartmentId={form.data.target_department_id}
                            targetDivisionId={form.data.target_division_id}
                            onChange={(next) =>
                                form.setData((prev) => ({ ...prev, ...next }))
                            }
                            errors={{
                                target_tenant_id: form.errors.target_tenant_id,
                                target_department_id:
                                    form.errors.target_department_id,
                                target_division_id:
                                    form.errors.target_division_id,
                            }}
                            idPrefix="escalate-target"
                            compact
                        />
                    ) : (
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="escalate-dept">
                                Departemen Tujuan
                            </Label>
                            <Select
                                value={form.data.target_department_id}
                                onValueChange={(value) =>
                                    form.setData('target_department_id', value)
                                }
                            >
                                <SelectTrigger
                                    id="escalate-dept"
                                    aria-invalid={Boolean(
                                        form.errors.target_department_id,
                                    )}
                                    className="w-full"
                                >
                                    <SelectValue placeholder="Pilih departemen" />
                                </SelectTrigger>
                                <SelectContent>
                                    {departments.map((dept) => (
                                        <SelectItem
                                            key={dept.id}
                                            value={dept.id}
                                        >
                                            {dept.nama_department}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                    )}

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="escalate-location">Lokasi</Label>
                            <Input
                                id="escalate-location"
                                placeholder="Mis. Lantai 2 Koridor Timur"
                                value={form.data.location}
                                onChange={(event) =>
                                    form.setData('location', event.target.value)
                                }
                            />
                            {form.errors.location && (
                                <p className="text-xs text-danger">
                                    {form.errors.location}
                                </p>
                            )}
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="escalate-category">
                                Tipe Prioritas
                            </Label>
                            <Select
                                value={form.data.category}
                                onValueChange={(value) =>
                                    form.setData(
                                        'category',
                                        value as
                                            | 'normal'
                                            | 'accident'
                                            | 'owner',
                                    )
                                }
                            >
                                <SelectTrigger
                                    id="escalate-category"
                                    className="w-full"
                                >
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="normal">
                                        Normal (6 HK)
                                    </SelectItem>
                                    <SelectItem value="accident">
                                        Urgent · Kecelakaan (3 HK)
                                    </SelectItem>
                                    <SelectItem value="owner">
                                        Urgent · Owner (3 HK)
                                    </SelectItem>
                                </SelectContent>
                            </Select>
                            {form.errors.category && (
                                <p className="text-xs text-danger">
                                    {form.errors.category}
                                </p>
                            )}
                        </div>

                        <WorkTypeSelector
                            workTypes={workTypes}
                            workTypeId={form.data.work_type_id}
                            customText={form.data.damage_type}
                            onChange={(next) =>
                                form.setData((prev) => ({
                                    ...prev,
                                    work_type_id: next.work_type_id,
                                    damage_type: next.damage_type,
                                }))
                            }
                            errorWorkTypeId={form.errors.work_type_id}
                            errorCustomText={form.errors.damage_type}
                            idPrefix="escalate-work-type"
                            compact
                        />
                    </div>

                    <div className="flex flex-col gap-1.5">
                        <Label htmlFor="escalate-desc">Keterangan</Label>
                        <Textarea
                            id="escalate-desc"
                            rows={4}
                            required
                            value={form.data.description}
                            onChange={(event) =>
                                form.setData('description', event.target.value)
                            }
                            aria-invalid={Boolean(form.errors.description)}
                        />
                        {form.errors.description && (
                            <p className="text-xs text-danger">
                                {form.errors.description}
                            </p>
                        )}
                    </div>

                    <PersonnelRequirementField
                        enabled={specifyPersonnel}
                        count={personnelDraft}
                        onToggle={(checked) => {
                            setSpecifyPersonnel(checked);
                            form.setData(
                                'personnel_count',
                                checked ? personnelDraft : null,
                            );
                        }}
                        onChangeCount={(nextCount) => {
                            setPersonnelDraft(nextCount);
                            form.setData('personnel_count', nextCount);
                        }}
                        error={form.errors.personnel_count}
                        idPrefix="escalate-personnel"
                    />

                    {item.attachments_count > 0 && (
                        <label className="flex items-center gap-2 rounded-lg border border-border bg-surface-sunken/50 p-3 text-xs font-medium text-ink">
                            <Checkbox
                                checked={form.data.copy_attachments}
                                onCheckedChange={(val) =>
                                    form.setData(
                                        'copy_attachments',
                                        Boolean(val),
                                    )
                                }
                            />
                            <Paperclip
                                aria-hidden="true"
                                className="size-3.5 text-ink-muted"
                            />
                            Lampirkan {item.attachments_count} foto bukti dari
                            Daily Work ke Work Order ini
                        </label>
                    )}

                    {(form.errors as Record<string, string | undefined>)
                        .daily_work && (
                        <p className="text-xs text-danger">
                            {
                                (
                                    form.errors as Record<
                                        string,
                                        string | undefined
                                    >
                                ).daily_work
                            }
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
                            <ArrowUpRight
                                aria-hidden="true"
                                className="size-4"
                            />
                            Buat Work Order
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
