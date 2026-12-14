import { Building2, Minus, Plus, Users, Wrench } from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';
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
import { cn } from '@/lib/utils';

export type TargetDivisionOption = {
    id: string;
    kode_division: string | null;
    nama_division: string;
};

export type TargetDepartmentOption = {
    id: string;
    kode_department: string;
    nama_department: string;
    divisions: TargetDivisionOption[];
};

export type TargetBranchOption = {
    id: string;
    code: string;
    name: string;
    departments: TargetDepartmentOption[];
    standalone_divisions: TargetDivisionOption[];
};

export type WorkTypeOption = {
    id: string;
    code: string;
    name: string;
    description: string | null;
    is_other: boolean;
};

const STANDALONE_PREFIX = 'div:';

/**
 * Pemilih target bertingkat:
 * Unit Bisnis (Cabang) -> Departemen (atau Divisi Independen) -> Divisi (opsional).
 */
export function WorkOrderTargetPicker({
    branches,
    activeTenantId,
    targetTenantId,
    targetDepartmentId,
    targetDivisionId,
    onChange,
    errors = {},
    idPrefix = 'wo-target',
    compact = false,
}: {
    branches: TargetBranchOption[];
    activeTenantId?: string | null;
    targetTenantId: string;
    targetDepartmentId: string;
    targetDivisionId: string;
    onChange: (next: {
        target_tenant_id: string;
        target_department_id: string;
        target_division_id: string;
    }) => void;
    errors?: {
        target_tenant_id?: string;
        target_department_id?: string;
        target_division_id?: string;
    };
    idPrefix?: string;
    compact?: boolean;
}) {
    const selectedBranch =
        branches.find((b) => b.id === targetTenantId) ?? branches[0] ?? null;

    const isCrossBranch =
        Boolean(activeTenantId) &&
        Boolean(selectedBranch) &&
        selectedBranch.id !== activeTenantId;

    const selectedDepartment =
        selectedBranch?.departments.find((d) => d.id === targetDepartmentId) ??
        null;

    // Nilai tunggal untuk dropdown kedua: departemen id ATAU `div:<standalone_division_id>`.
    const unitSelectValue = targetDepartmentId
        ? targetDepartmentId
        : targetDivisionId &&
            selectedBranch?.standalone_divisions.some(
                (s) => s.id === targetDivisionId,
            )
          ? `${STANDALONE_PREFIX}${targetDivisionId}`
          : '';

    const subDivisions = selectedDepartment?.divisions ?? [];

    const handleBranchChange = (nextBranchId: string) => {
        const nextBranch = branches.find((b) => b.id === nextBranchId);
        const firstDept = nextBranch?.departments[0];
        const firstStandalone = nextBranch?.standalone_divisions[0];

        if (firstDept) {
            onChange({
                target_tenant_id: nextBranchId,
                target_department_id: firstDept.id,
                target_division_id: '',
            });
        } else if (firstStandalone) {
            onChange({
                target_tenant_id: nextBranchId,
                target_department_id: '',
                target_division_id: firstStandalone.id,
            });
        } else {
            onChange({
                target_tenant_id: nextBranchId,
                target_department_id: '',
                target_division_id: '',
            });
        }
    };

    const handleUnitChange = (val: string) => {
        if (val.startsWith(STANDALONE_PREFIX)) {
            onChange({
                target_tenant_id: selectedBranch?.id ?? targetTenantId,
                target_department_id: '',
                target_division_id: val.slice(STANDALONE_PREFIX.length),
            });
        } else {
            onChange({
                target_tenant_id: selectedBranch?.id ?? targetTenantId,
                target_department_id: val,
                target_division_id: '',
            });
        }
    };

    const triggerHeight = compact ? 'h-9 text-xs' : 'h-10 text-sm';

    return (
        <div className="space-y-3">
            <div
                className={cn(
                    'grid grid-cols-1 gap-3',
                    subDivisions.length > 0 ? 'sm:grid-cols-3' : 'sm:grid-cols-2',
                )}
            >
                {/* 1. Unit Bisnis (Cabang) */}
                <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                        <Label
                            htmlFor={`${idPrefix}-tenant`}
                            className="text-xs font-medium text-ink"
                        >
                            Unit Bisnis Tujuan <span className="text-danger">*</span>
                        </Label>
                        {isCrossBranch && (
                            <span className="inline-flex items-center gap-1 rounded border border-brand/25 bg-brand-soft px-1.5 py-0.5 text-[10px] font-semibold text-brand-deep dark:text-brand-strong">
                                Lintas Cabang
                            </span>
                        )}
                    </div>
                    <Select
                        value={selectedBranch?.id ?? ''}
                        onValueChange={handleBranchChange}
                    >
                        <SelectTrigger
                            id={`${idPrefix}-tenant`}
                            aria-invalid={Boolean(errors.target_tenant_id)}
                            className={cn(
                                'w-full rounded-lg border-border bg-surface-raised',
                                triggerHeight,
                            )}
                        >
                            <Building2
                                className="mr-1.5 size-3.5 shrink-0 text-ink-subtle"
                                aria-hidden="true"
                            />
                            <SelectValue placeholder="Pilih Unit Bisnis" />
                        </SelectTrigger>
                        <SelectContent>
                            {branches.map((branch) => (
                                <SelectItem key={branch.id} value={branch.id}>
                                    {branch.name} ({branch.code.toUpperCase()})
                                    {activeTenantId && branch.id === activeTenantId
                                        ? ' · Cabang ini'
                                        : ''}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                    {errors.target_tenant_id && (
                        <p className="text-xs text-danger">
                            {errors.target_tenant_id}
                        </p>
                    )}
                </div>

                {/* 2. Departemen atau Divisi Independen */}
                <div className="space-y-1.5">
                    <Label
                        htmlFor={`${idPrefix}-department`}
                        className="text-xs font-medium text-ink"
                    >
                        Departemen / Unit Tujuan{' '}
                        <span className="text-danger">*</span>
                    </Label>
                    <Select
                        value={unitSelectValue}
                        onValueChange={handleUnitChange}
                        disabled={!selectedBranch}
                    >
                        <SelectTrigger
                            id={`${idPrefix}-department`}
                            aria-invalid={Boolean(errors.target_department_id)}
                            className={cn(
                                'w-full rounded-lg border-border bg-surface-raised',
                                triggerHeight,
                            )}
                        >
                            <SelectValue placeholder="Pilih departemen / unit" />
                        </SelectTrigger>
                        <SelectContent>
                            {(selectedBranch?.departments.length ?? 0) > 0 && (
                                <SelectGroup>
                                    <SelectLabel>Departemen</SelectLabel>
                                    {selectedBranch?.departments.map((dept) => (
                                        <SelectItem key={dept.id} value={dept.id}>
                                            {dept.nama_department}
                                        </SelectItem>
                                    ))}
                                </SelectGroup>
                            )}
                            {(selectedBranch?.standalone_divisions.length ?? 0) >
                                0 && (
                                <SelectGroup>
                                    <SelectLabel>Divisi Independen</SelectLabel>
                                    {selectedBranch?.standalone_divisions.map(
                                        (div) => (
                                            <SelectItem
                                                key={div.id}
                                                value={`${STANDALONE_PREFIX}${div.id}`}
                                            >
                                                {div.nama_division} (Divisi)
                                            </SelectItem>
                                        ),
                                    )}
                                </SelectGroup>
                            )}
                        </SelectContent>
                    </Select>
                    {errors.target_department_id && (
                        <p className="text-xs text-danger">
                            {errors.target_department_id}
                        </p>
                    )}
                </div>

                {/* 3. Sub-Divisi (opsional, muncul jika departemen memiliki divisi) */}
                {subDivisions.length > 0 && (
                    <div className="space-y-1.5">
                        <Label
                            htmlFor={`${idPrefix}-division`}
                            className="text-xs font-medium text-ink"
                        >
                            Divisi Tujuan{' '}
                            <span className="font-normal text-ink-subtle">
                                (opsional)
                            </span>
                        </Label>
                        <Select
                            value={targetDivisionId || '__all__'}
                            onValueChange={(val) =>
                                onChange({
                                    target_tenant_id:
                                        selectedBranch?.id ?? targetTenantId,
                                    target_department_id: targetDepartmentId,
                                    target_division_id:
                                        val === '__all__' ? '' : val,
                                })
                            }
                        >
                            <SelectTrigger
                                id={`${idPrefix}-division`}
                                aria-invalid={Boolean(errors.target_division_id)}
                                className={cn(
                                    'w-full rounded-lg border-border bg-surface-raised',
                                    triggerHeight,
                                )}
                            >
                                <SelectValue placeholder="Semua divisi departemen" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="__all__">
                                    Semua divisi di departemen
                                </SelectItem>
                                {subDivisions.map((div) => (
                                    <SelectItem key={div.id} value={div.id}>
                                        {div.nama_division}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                        {errors.target_division_id && (
                            <p className="text-xs text-danger">
                                {errors.target_division_id}
                            </p>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
}

/**
 * Dropdown master Jenis Pekerjaan + input teks kustom otomatis apabila memilih "Lain-lain".
 */
export function WorkTypeSelector({
    workTypes,
    workTypeId,
    customText,
    onChange,
    errorWorkTypeId,
    errorCustomText,
    idPrefix = 'wo-work-type',
    compact = false,
}: {
    workTypes: WorkTypeOption[];
    workTypeId: string;
    customText: string;
    onChange: (next: { work_type_id: string; damage_type: string }) => void;
    errorWorkTypeId?: string;
    errorCustomText?: string;
    idPrefix?: string;
    compact?: boolean;
}) {
    const selectedType = workTypes.find((t) => t.id === workTypeId) ?? null;
    const isOther = Boolean(selectedType?.is_other);
    const triggerHeight = compact ? 'h-9 text-xs' : 'h-10 text-sm';

    return (
        <div className="space-y-1.5">
            <Label htmlFor={idPrefix} className="text-xs font-medium text-ink">
                Jenis Pekerjaan
            </Label>
            <Select
                value={workTypeId || '__none__'}
                onValueChange={(val) => {
                    if (val === '__none__') {
                        onChange({ work_type_id: '', damage_type: '' });
                        return;
                    }
                    const nextType = workTypes.find((t) => t.id === val);
                    onChange({
                        work_type_id: val,
                        damage_type: nextType?.is_other ? customText : '',
                    });
                }}
            >
                <SelectTrigger
                    id={idPrefix}
                    aria-invalid={Boolean(errorWorkTypeId)}
                    className={cn(
                        'w-full rounded-lg border-border bg-surface-raised',
                        triggerHeight,
                    )}
                >
                    <Wrench
                        className="mr-1.5 size-3.5 shrink-0 text-ink-subtle"
                        aria-hidden="true"
                    />
                    <SelectValue placeholder="Pilih jenis pekerjaan" />
                </SelectTrigger>
                <SelectContent>
                    <SelectItem value="__none__">
                        Pilih jenis pekerjaan
                    </SelectItem>
                    {workTypes.map((type) => (
                        <SelectItem key={type.id} value={type.id}>
                            {type.name}
                        </SelectItem>
                    ))}
                </SelectContent>
            </Select>

            {isOther && (
                <Input
                    id={`${idPrefix}-custom`}
                    required
                    placeholder="Tuliskan rincian jenis pekerjaan..."
                    value={customText}
                    onChange={(e) =>
                        onChange({
                            work_type_id: workTypeId,
                            damage_type: e.target.value,
                        })
                    }
                    aria-invalid={Boolean(errorCustomText)}
                    className="h-9 rounded-lg border-border bg-card text-sm"
                />
            )}

            {errorWorkTypeId && (
                <p className="text-xs text-danger">{errorWorkTypeId}</p>
            )}
            {errorCustomText && (
                <p className="text-xs text-danger">{errorCustomText}</p>
            )}
        </div>
    );
}

/**
 * Checkbox opsional kebutuhan personel: default unchecked (`personnel_count = null`),
 * stepper integer (>= 1) hanya aktif bila pemohon mencentang kebutuhan spesifik.
 */
export function PersonnelRequirementField({
    enabled,
    count,
    onToggle,
    onChangeCount,
    error,
    idPrefix = 'wo-personnel',
}: {
    enabled: boolean;
    count: number;
    onToggle: (checked: boolean) => void;
    onChangeCount: (nextCount: number) => void;
    error?: string;
    idPrefix?: string;
}) {
    const safeCount = Math.max(1, count || 1);

    return (
        <div className="space-y-2 rounded-lg border border-border/80 bg-surface-raised/60 p-3">
            <label
                htmlFor={`${idPrefix}-toggle`}
                className="flex cursor-pointer items-start gap-2.5 select-none"
            >
                <Checkbox
                    id={`${idPrefix}-toggle`}
                    checked={enabled}
                    onCheckedChange={(val) => onToggle(Boolean(val))}
                    className="mt-0.5"
                />
                <div className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 text-xs font-medium text-ink">
                        <Users
                            className="size-3.5 text-ink-subtle"
                            aria-hidden="true"
                        />
                        Tentukan jumlah personel yang dibutuhkan
                    </span>
                    <p className="mt-0.5 text-[11px] leading-snug text-ink-muted">
                        {enabled
                            ? 'Jumlah orang di bawah menjadi acuan bagi penerima WO.'
                            : 'Opsional — jika tidak dicentang, penerima WO yang akan menentukan personelnya.'}
                    </p>
                </div>
            </label>

            {enabled && (
                <div className="flex items-center gap-2 pt-1 pl-6">
                    <div className="flex h-9 items-center overflow-hidden rounded-lg border border-border bg-card">
                        <button
                            type="button"
                            onClick={() =>
                                onChangeCount(Math.max(1, safeCount - 1))
                            }
                            disabled={safeCount <= 1}
                            className="flex h-full w-9 cursor-pointer items-center justify-center text-ink-muted transition-colors hover:bg-surface-sunken hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
                            aria-label="Kurangi jumlah personel"
                        >
                            <Minus className="size-3.5" aria-hidden="true" />
                        </button>
                        <input
                            id={`${idPrefix}-count`}
                            type="number"
                            min={1}
                            max={500}
                            value={safeCount}
                            onChange={(e) => {
                                const next = parseInt(e.target.value, 10);
                                onChangeCount(
                                    Number.isNaN(next) ? 1 : Math.max(1, next),
                                );
                            }}
                            className="h-full w-14 border-x border-border bg-transparent text-center font-mono text-sm font-semibold text-ink tabular-nums outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                        />
                        <button
                            type="button"
                            onClick={() =>
                                onChangeCount(Math.min(500, safeCount + 1))
                            }
                            className="flex h-full w-9 cursor-pointer items-center justify-center text-ink-muted transition-colors hover:bg-surface-sunken hover:text-ink"
                            aria-label="Tambah jumlah personel"
                        >
                            <Plus className="size-3.5" aria-hidden="true" />
                        </button>
                    </div>
                    <span className="text-xs text-ink-muted">orang</span>
                </div>
            )}

            {error && <p className="text-xs text-danger pl-6">{error}</p>}
        </div>
    );
}
