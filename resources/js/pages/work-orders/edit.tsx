import { Head, Link, useForm } from '@inertiajs/react';
import { useState } from 'react';
import WorkOrderController from '@/actions/App/Http/Controllers/WorkOrderController';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { WorkOrderCategoryChoice } from '@/components/work-order-category-choice';
import {
    PersonnelRequirementField,
    WorkOrderTargetPicker,
    WorkTypeSelector,
    type TargetBranchOption,
    type WorkTypeOption,
} from '@/components/work-orders/work-order-target-fields';
import { useRequiredTenant } from '@/lib/tenant';
import { show } from '@/routes/work-orders';

type CategoryOption = {
    value: string;
    label: string;
};

type WorkOrder = {
    id: string;
    nomor_wo: string;
    title: string;
    description: string;
    location?: string | null;
    category: 'normal' | 'accident' | 'owner';
    personnel_count: number | null;
    work_type_id?: string | null;
    damage_type: string | null;
    target_tenant_id: string;
    target_department_id: string | null;
    target_division_id: string | null;
};

type PageProps = {
    workOrder: WorkOrder;
    targetBranches: TargetBranchOption[];
    workTypes: WorkTypeOption[];
    categories: CategoryOption[];
};

EditWorkOrder.layout = {
    breadcrumbs: [{ title: 'Work Order' }, { title: 'Ubah' }],
    title: (workOrder: WorkOrder) => 'Edit — ' + workOrder.nomor_wo,
    description: (workOrder: WorkOrder) =>
        'Ubah detail work order ' + workOrder.nomor_wo,
};

export default function EditWorkOrder({
    workOrder,
    targetBranches = [],
    workTypes = [],
    categories,
}: PageProps) {
    const tenant = useRequiredTenant('work-orders.edit');

    const [specifyPersonnel, setSpecifyPersonnel] = useState(
        workOrder.personnel_count !== null,
    );
    const [personnelDraft, setPersonnelDraft] = useState(
        workOrder.personnel_count ?? 1,
    );

    const form = useForm<{
        title: string;
        category: string;
        target_tenant_id: string;
        target_department_id: string;
        target_division_id: string;
        work_type_id: string;
        damage_type: string;
        location: string;
        description: string;
        personnel_count: number | null;
    }>({
        title: workOrder.title,
        category: workOrder.category,
        target_tenant_id: workOrder.target_tenant_id ?? '',
        target_department_id: workOrder.target_department_id ?? '',
        target_division_id: workOrder.target_division_id ?? '',
        work_type_id: workOrder.work_type_id ?? '',
        damage_type: workOrder.damage_type ?? '',
        location: workOrder.location ?? '',
        description: workOrder.description,
        personnel_count: workOrder.personnel_count ?? null,
    });

    return (
        <>
            <Head title={`Edit — ${workOrder.nomor_wo}`} />

            <div className="mx-auto w-full max-w-3xl space-y-6">
                <div className="flex items-center gap-2">
                    <Link
                        href={show({ tenant, workOrder: workOrder.id }).url}
                        className="inline-flex items-center gap-1 text-sm text-ink-muted transition-colors hover:text-brand"
                    >
                        <span aria-hidden>←</span>
                        Kembali ke detail {workOrder.nomor_wo}
                    </Link>
                </div>

                <div className="rounded-2xl border border-border bg-card p-6 shadow-card">
                    <form
                        action={
                            WorkOrderController.update({
                                tenant,
                                workOrder: workOrder.id,
                            }).url
                        }
                        method="post"
                        className="space-y-5"
                        onSubmit={(event) => {
                            event.preventDefault();
                            form.put(
                                WorkOrderController.update({
                                    tenant,
                                    workOrder: workOrder.id,
                                }).url,
                            );
                        }}
                    >
                        <div className="space-y-1.5">
                            <Label htmlFor="title">
                                Judul Work Order{' '}
                                <span className="text-danger">*</span>
                            </Label>
                            <Input
                                id="title"
                                required
                                placeholder="mis. Perbaikan AC ruang rapat"
                                autoComplete="off"
                                value={form.data.title}
                                onChange={(e) =>
                                    form.setData('title', e.target.value)
                                }
                                aria-invalid={Boolean(form.errors.title)}
                            />
                            {form.errors.title && (
                                <p className="text-xs text-danger">
                                    {form.errors.title}
                                </p>
                            )}
                        </div>

                        <WorkOrderTargetPicker
                            branches={targetBranches}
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
                        />

                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <div className="space-y-1.5">
                                <Label htmlFor="location">Lokasi</Label>
                                <Input
                                    id="location"
                                    placeholder="mis. Lt. 2, Ruang 204"
                                    autoComplete="off"
                                    value={form.data.location}
                                    onChange={(e) =>
                                        form.setData('location', e.target.value)
                                    }
                                    aria-invalid={Boolean(form.errors.location)}
                                />
                                {form.errors.location && (
                                    <p className="text-xs text-danger">
                                        {form.errors.location}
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
                            />
                        </div>

                        <WorkOrderCategoryChoice
                            value={form.data.category}
                            onChange={(value) =>
                                form.setData('category', value)
                            }
                            categories={categories}
                            error={form.errors.category}
                        />

                        <div className="space-y-1.5">
                            <Label htmlFor="description">
                                Keterangan{' '}
                                <span className="text-danger">*</span>
                            </Label>
                            <Textarea
                                id="description"
                                required
                                rows={4}
                                placeholder="Jelaskan pekerjaan yang diminta"
                                value={form.data.description}
                                onChange={(e) =>
                                    form.setData('description', e.target.value)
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
                        />

                        <div className="border-t pt-4">
                            <Button
                                type="submit"
                                disabled={form.processing}
                                className="w-full"
                                data-test="update-work-order-button"
                            >
                                {form.processing
                                    ? 'Menyimpan…'
                                    : 'Simpan Perubahan'}
                            </Button>
                        </div>
                    </form>
                </div>
            </div>
        </>
    );
}
