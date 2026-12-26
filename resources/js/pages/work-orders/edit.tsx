import { Head, Link, useForm } from '@inertiajs/react';
import { AlertCircle, ArrowLeft } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import WorkOrderController from '@/actions/App/Http/Controllers/WorkOrderController';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { WorkOrderCategoryChoice } from '@/components/work-order-category-choice';
import { IncidentClassificationField } from '@/components/work-orders/incident-classification-field';
import {
    LocationPicker,
    type CurrentLocationNode,
} from '@/components/work-orders/location-picker';
import type { IncidentType } from '@/components/incident-type-badge';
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
    tenant_id?: string;
    nomor_wo: string;
    title: string;
    description: string;
    location?: string | null;
    location_id?: string | null;
    location_detail?: string | null;
    category: 'normal' | 'accident' | 'owner';
    incident_type?: IncidentType;
    loss_impact_type?: string | null;
    estimated_loss_amount?: number | null;
    loss_impact_notes?: string | null;
    personnel_count: number | null;
    work_type_id?: string | null;
    damage_type: string | null;
    target_tenant_id: string;
    target_department_id: string | null;
    target_division_id: string | null;
};

type PageProps = {
    workOrder: WorkOrder;
    currentLocationNode?: CurrentLocationNode | null;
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
    currentLocationNode = null,
    targetBranches = [],
    workTypes = [],
    categories,
}: PageProps) {
    const tenant = useRequiredTenant('work-orders.edit');
    const formRef = useRef<HTMLFormElement>(null);

    const [specifyPersonnel, setSpecifyPersonnel] = useState(
        workOrder.personnel_count !== null,
    );
    const [personnelDraft, setPersonnelDraft] = useState(
        workOrder.personnel_count ?? 1,
    );

    const form = useForm<{
        title: string;
        category: string;
        incident_type: IncidentType;
        loss_impact_type: string;
        estimated_loss_amount: string;
        loss_impact_notes: string;
        target_tenant_id: string;
        target_department_id: string;
        target_division_id: string;
        work_type_id: string;
        damage_type: string;
        location: string;
        location_id: string;
        location_detail: string;
        description: string;
        personnel_count: number | null;
    }>({
        title: workOrder.title,
        category: workOrder.category,
        incident_type: workOrder.incident_type ?? 'operational',
        loss_impact_type: workOrder.loss_impact_type ?? '',
        estimated_loss_amount:
            workOrder.estimated_loss_amount !== null &&
            workOrder.estimated_loss_amount !== undefined
                ? String(workOrder.estimated_loss_amount)
                : '',
        loss_impact_notes: workOrder.loss_impact_notes ?? '',
        target_tenant_id: workOrder.target_tenant_id ?? '',
        target_department_id: workOrder.target_department_id ?? '',
        target_division_id: workOrder.target_division_id ?? '',
        work_type_id: workOrder.work_type_id ?? '',
        damage_type: workOrder.damage_type ?? '',
        location: workOrder.location ?? '',
        location_id: workOrder.location_id ?? '',
        location_detail: workOrder.location_detail ?? '',
        description: workOrder.description,
        personnel_count: workOrder.personnel_count ?? null,
    });

    const selectedBranch = useMemo(
        () =>
            targetBranches.find((b) => b.id === form.data.target_tenant_id) ??
            null,
        [targetBranches, form.data.target_tenant_id],
    );

    const activeTenantId = useMemo(
        () =>
            workOrder.tenant_id ??
            targetBranches.find(
                (branch) => branch.code.toLowerCase() === tenant.toLowerCase(),
            )?.id ??
            null,
        [workOrder.tenant_id, targetBranches, tenant],
    );

    const originBranch = useMemo(
        () =>
            targetBranches.find((b) => b.id === activeTenantId) ?? null,
        [targetBranches, activeTenantId],
    );

    const isUrgentCategory = form.data.category !== 'normal';
    const slaDaysLabel = isUrgentCategory ? '3 Hari Kerja' : '6 Hari Kerja';

    const errorEntries = useMemo(
        () => Object.entries(form.errors),
        [form.errors],
    );

    const detailUrl = show({ tenant, workOrder: workOrder.id }).url;

    return (
        <>
            <Head title={`Edit — ${workOrder.nomor_wo}`} />

            <div className="mx-auto w-full max-w-[1360px] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <Button
                        asChild
                        variant="outline"
                        size="sm"
                        className="h-8 text-xs"
                    >
                        <Link href={detailUrl}>
                            <ArrowLeft
                                className="size-3.5"
                                aria-hidden="true"
                            />
                            Kembali ke {workOrder.nomor_wo}
                        </Link>
                    </Button>
                </div>

                {errorEntries.length > 0 && (
                    <div
                        role="alert"
                        className="flex flex-wrap items-start gap-2.5 rounded-lg border border-danger/30 bg-danger-subtle px-3.5 py-2.5 text-xs text-danger"
                    >
                        <AlertCircle
                            className="mt-0.5 size-4 shrink-0"
                            aria-hidden="true"
                        />
                        <div className="min-w-0 flex-1">
                            <p className="font-semibold">
                                Terdapat {errorEntries.length} kolom yang perlu
                                diperbaiki:
                            </p>
                            <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
                                {errorEntries.map(([field, message]) => (
                                    <li key={field}>
                                        <a
                                            href={`#${field.split('.')[0]}`}
                                            className="underline decoration-danger/50 underline-offset-2 hover:decoration-danger"
                                        >
                                            {message}
                                        </a>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    </div>
                )}

                <form
                    ref={formRef}
                    action={
                        WorkOrderController.update({
                            tenant,
                            workOrder: workOrder.id,
                        }).url
                    }
                    method="post"
                    onKeyDown={(event) => {
                        if (
                            (event.ctrlKey || event.metaKey) &&
                            event.key === 'Enter'
                        ) {
                            event.preventDefault();
                            formRef.current?.requestSubmit();
                        }
                    }}
                    onSubmit={(event) => {
                        event.preventDefault();
                        form.put(
                            WorkOrderController.update({
                                tenant,
                                workOrder: workOrder.id,
                            }).url,
                        );
                    }}
                    className="overflow-hidden rounded-xl border border-border bg-card shadow-card"
                >
                    <div className="grid grid-cols-1 lg:grid-cols-12 lg:divide-x lg:divide-border">
                        {/* ── ZONA KIRI: Tujuan & Detail Pekerjaan (7/12) ── */}
                        <div className="space-y-4 p-4 sm:p-5 lg:col-span-7">
                            <div className="flex items-center justify-between border-b border-border/70 pb-2">
                                <span className="text-[11px] font-semibold tracking-wider text-ink-subtle uppercase">
                                    1. Tujuan &amp; Detail Pekerjaan
                                </span>
                                <span className="font-mono text-[11px] text-ink-subtle">
                                    {workOrder.nomor_wo}
                                </span>
                            </div>

                            <div
                                id="target_department_id"
                                className="border-b border-border/60 pb-3.5"
                            >
                                <WorkOrderTargetPicker
                                    compact
                                    branches={targetBranches}
                                    activeTenantId={activeTenantId}
                                    targetTenantId={form.data.target_tenant_id}
                                    targetDepartmentId={
                                        form.data.target_department_id
                                    }
                                    targetDivisionId={
                                        form.data.target_division_id
                                    }
                                    onChange={(next) =>
                                        form.setData((prev) => ({
                                            ...prev,
                                            ...next,
                                            ...(next.target_tenant_id !== prev.target_tenant_id
                                                ? { location_id: '', location_detail: '', location: '' }
                                                : {}),
                                        }))
                                    }
                                    errors={{
                                        target_tenant_id:
                                            form.errors.target_tenant_id,
                                        target_department_id:
                                            form.errors.target_department_id,
                                        target_division_id:
                                            form.errors.target_division_id,
                                    }}
                                />
                            </div>

                            <div className="space-y-1.5">
                                <Label
                                    htmlFor="title"
                                    className="text-xs font-medium text-ink"
                                >
                                    Judul Work Order{' '}
                                    <span className="text-danger">*</span>
                                </Label>
                                <Input
                                    id="title"
                                    required
                                    maxLength={255}
                                    placeholder="mis. Perbaikan AC ruang rapat"
                                    autoComplete="off"
                                    value={form.data.title}
                                    onChange={(e) =>
                                        form.setData('title', e.target.value)
                                    }
                                    className="h-10 font-medium"
                                    aria-invalid={Boolean(form.errors.title)}
                                />
                                {form.errors.title && (
                                    <p className="text-xs text-danger">
                                        {form.errors.title}
                                    </p>
                                )}
                            </div>

                            <LocationPicker
                                originBranch={originBranch}
                                targetBranch={selectedBranch}
                                branchName={selectedBranch?.code?.toUpperCase()}
                                locationId={form.data.location_id}
                                locationDetail={form.data.location_detail}
                                locationText={form.data.location}
                                currentLocationNode={currentLocationNode}
                                legacyFallbackText={
                                    !workOrder.location_id
                                        ? workOrder.location
                                        : null
                                }
                                onChange={(next) =>
                                    form.setData((prev) => ({
                                        ...prev,
                                        ...next,
                                    }))
                                }
                                errors={{
                                    location_id: form.errors.location_id,
                                    location_detail: form.errors.location_detail,
                                    location: form.errors.location,
                                }}
                            />

                            <div className="space-y-1.5">
                                <Label
                                    htmlFor="description"
                                    className="text-xs font-medium text-ink"
                                >
                                    Keterangan Pekerjaan{' '}
                                    <span className="text-danger">*</span>
                                </Label>
                                <Textarea
                                    id="description"
                                    required
                                    rows={6}
                                    placeholder="Jelaskan pekerjaan yang diminta..."
                                    value={form.data.description}
                                    onChange={(e) =>
                                        form.setData(
                                            'description',
                                            e.target.value,
                                        )
                                    }
                                    className="min-h-[160px] resize-y leading-relaxed"
                                    aria-invalid={Boolean(
                                        form.errors.description,
                                    )}
                                />
                                {form.errors.description && (
                                    <p className="text-xs text-danger">
                                        {form.errors.description}
                                    </p>
                                )}
                            </div>
                        </div>

                        {/* ── ZONA KANAN: Klasifikasi, Prioritas & SLA (5/12) ── */}
                        <div className="space-y-3.5 bg-surface-raised/45 p-4 sm:p-5 lg:col-span-5">
                            <div className="flex items-center justify-between border-b border-border/70 pb-2">
                                <span className="text-[11px] font-semibold tracking-wider text-ink-subtle uppercase">
                                    2. Klasifikasi, Prioritas &amp; SLA
                                </span>
                                <span className="rounded border border-border bg-card px-2 py-0.5 font-mono text-[11px] font-semibold text-ink tabular-nums">
                                    SLA {slaDaysLabel}
                                </span>
                            </div>

                            <div id="work_type_id">
                                <WorkTypeSelector
                                    compact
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

                            <IncidentClassificationField
                                compact
                                value={{
                                    incident_type: form.data.incident_type,
                                    loss_impact_type: form.data.loss_impact_type,
                                    estimated_loss_amount:
                                        form.data.estimated_loss_amount,
                                    loss_impact_notes:
                                        form.data.loss_impact_notes,
                                }}
                                onChange={(next) =>
                                    form.setData((prev) => ({
                                        ...prev,
                                        ...next,
                                    }))
                                }
                                errors={{
                                    incident_type: form.errors.incident_type,
                                    loss_impact_type:
                                        form.errors.loss_impact_type,
                                    estimated_loss_amount:
                                        form.errors.estimated_loss_amount,
                                    loss_impact_notes:
                                        form.errors.loss_impact_notes,
                                }}
                            />

                            <div id="personnel_count">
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
                                        form.setData(
                                            'personnel_count',
                                            nextCount,
                                        );
                                    }}
                                    error={form.errors.personnel_count}
                                />
                            </div>
                        </div>
                    </div>

                    {/* ── UNIFIED ACTION FOOTER BAR ── */}
                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-surface-raised/80 px-4 py-2.5 sm:px-5">
                        <span className="text-[11px] text-ink-subtle">
                            <kbd className="rounded border border-border bg-card px-1 py-0.5 font-mono text-[10px]">
                                Ctrl+Enter
                            </kbd>{' '}
                            untuk menyimpan perubahan
                        </span>

                        <div className="flex items-center gap-2">
                            <Button asChild variant="outline" size="sm">
                                <Link href={detailUrl}>Batal</Link>
                            </Button>
                            <Button
                                type="submit"
                                size="sm"
                                disabled={form.processing}
                                data-test="update-work-order-button"
                            >
                                {form.processing
                                    ? 'Menyimpan…'
                                    : 'Simpan Perubahan'}
                            </Button>
                        </div>
                    </div>
                </form>
            </div>
        </>
    );
}
