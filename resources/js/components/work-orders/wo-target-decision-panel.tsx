import { useForm } from '@inertiajs/react';
import {
    ArrowRightLeft,
    Calendar,
    ChevronDown,
    GitMerge,
    MoreHorizontal,
    Radio,
    Search,
    ShieldCheck,
    TriangleAlert,
    UserCheck,
    Users,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { EmployeeAvatar } from '@/components/employees/employee-display';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { DatePicker } from '@/components/ui/date-picker';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
    Sheet,
    SheetContent,
    SheetDescription,
    SheetHeader,
    SheetTitle,
} from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';
import {
    ConsolidateWorkOrderForm,
    type MergeCandidate,
} from '@/components/work-orders/consolidate-work-order-form';
import {
    WorkOrderTargetPicker,
    type TargetBranchOption,
} from '@/components/work-orders/work-order-target-fields';
import type {
    EmployeeOption,
    PositionOption,
    ShowPageProps,
} from '@/components/work-orders/wo-types';
import { useRequiredTenant } from '@/lib/tenant';
import { cn } from '@/lib/utils';
import {
    acceptAssign,
    dispatchLeader,
    openPool,
    reroute as rerouteWorkOrder,
    review,
} from '@/routes/work-orders';

type DecisionTab = 'assign' | 'team_pool' | 'dispatch_leader' | 'schedule';

/**
 * Contextual Action Ribbon Penerima Unit Tujuan (1A):
 * Semua mode penerimaan (Buka ke Tim / Delegasikan Staf / Ke Leader / Jadwalkan)
 * tersedia sebagai tombol horizontal penuh (12/12) yang membuka Slide-Over Sheet lega.
 * Pengecualian (Alihkan Unit / Gabung Duplikat) tersimpan rapi di menu Opsi Lain.
 */
export function WoTargetDecisionPanel({
    workOrder,
    employees,
    leaderCandidates = [],
    targetPositions = [],
    defaultDispatchMode = 'specific',
    currentPicLeaderId = null,
    isAccident,
    canAssign,
    canReview,
    targetBranches,
    rerouteState,
    duplicateCandidates,
}: {
    workOrder: ShowPageProps['workOrder'];
    employees: EmployeeOption[];
    leaderCandidates?: EmployeeOption[];
    targetPositions?: PositionOption[];
    defaultDispatchMode?: 'specific' | 'team_pool';
    currentPicLeaderId?: string | null;
    isAccident: boolean;
    canAssign: boolean;
    canReview: boolean;
    targetBranches: TargetBranchOption[];
    rerouteState?: ShowPageProps['reroute_state'];
    duplicateCandidates: MergeCandidate[];
}) {
    const tenant = useRequiredTenant('work-orders.show');
    const isRevision = workOrder.status === 'assigned';
    const isWaitingHod = workOrder.status === 'waiting_hod';
    const canTeamPoolOption = !isRevision && (canAssign || canReview);
    const canDispatchLeaderOption =
        canReview && isWaitingHod && leaderCandidates.length > 0;
    const canScheduleOption =
        canReview &&
        !isAccident &&
        (workOrder.status === 'waiting_hod' ||
            workOrder.status === 'hod_approved' ||
            workOrder.status === 'scheduled');
    const canRerouteOption = isWaitingHod && targetBranches.length > 0;
    const canMergeOption =
        isWaitingHod ||
        (workOrder.status === 'hod_approved' &&
            (workOrder.assigned_employees?.length ?? 0) === 0);

    const preferPool =
        canTeamPoolOption &&
        (workOrder.dispatch_mode === 'team_pool' ||
            defaultDispatchMode === 'team_pool');

    const initialTab = (): DecisionTab => {
        if (preferPool) return 'team_pool';
        if (canAssign) return 'assign';
        if (canTeamPoolOption) return 'team_pool';
        if (canDispatchLeaderOption) return 'dispatch_leader';
        return 'schedule';
    };

    const [activeTab, setActiveTab] = useState<DecisionTab>(initialTab);
    const [sheetOpen, setSheetOpen] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [rerouteOpen, setRerouteOpen] = useState(false);
    const [mergeOpen, setMergeOpen] = useState(false);

    const openTab = (tab: DecisionTab) => {
        setActiveTab(tab);
        setSheetOpen(true);
    };

    const assignForm = useForm<{
        employees: string[];
        pic_leader_employee_id: string;
        assignment_notes: string;
        hod_notes: string;
    }>({
        employees: isRevision ? (workOrder.assigned_employees ?? []) : [],
        pic_leader_employee_id: currentPicLeaderId ?? '',
        assignment_notes: workOrder.assignment_notes ?? '',
        hod_notes: workOrder.hod_notes ?? '',
    });

    const dispatchLeaderForm = useForm<{
        pic_leader_employee_id: string;
        hod_notes: string;
    }>({
        pic_leader_employee_id:
            currentPicLeaderId ?? leaderCandidates[0]?.id ?? '',
        hod_notes: workOrder.hod_notes ?? '',
    });

    const poolForm = useForm<{
        target_position_id: string;
        pic_leader_employee_id: string;
        assignment_notes: string;
        hod_notes: string;
    }>({
        target_position_id: workOrder.target_position_id ?? '',
        pic_leader_employee_id: currentPicLeaderId ?? '',
        assignment_notes: workOrder.assignment_notes ?? '',
        hod_notes: workOrder.hod_notes ?? '',
    });

    const scheduleForm = useForm<{
        action: 'execute_immediately' | 'schedule';
        scheduled_date: string;
        hod_notes: string;
    }>({
        action: 'schedule',
        scheduled_date: workOrder.scheduled_date ?? '',
        hod_notes: workOrder.hod_notes ?? '',
    });

    const rerouteForm = useForm<{
        target_tenant_id: string;
        target_department_id: string;
        target_division_id: string;
        reason: string;
    }>({
        target_tenant_id:
            workOrder.target_tenant_id ?? targetBranches[0]?.id ?? '',
        target_department_id: workOrder.target_department_id ?? '',
        target_division_id: workOrder.target_division_id ?? '',
        reason: '',
    });

    const rerouteSameUnit =
        rerouteForm.data.target_tenant_id ===
            (workOrder.target_tenant_id ?? targetBranches[0]?.id ?? '') &&
        (rerouteForm.data.target_department_id || null) ===
            (workOrder.target_department_id ?? null) &&
        (rerouteForm.data.target_division_id || null) ===
            (workOrder.target_division_id ?? null);

    const rerouteCount = rerouteState?.count ?? 0;
    const rerouteMax = rerouteState?.max ?? 2;
    const rerouteLocked = Boolean(rerouteState?.locked_by_limit);

    const filteredEmployees = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        if (!q) return employees;
        return employees.filter(
            (e) =>
                e.nama_employee.toLowerCase().includes(q) ||
                (e.nik_employee ?? '').toLowerCase().includes(q) ||
                (e.division_name ?? '').toLowerCase().includes(q) ||
                (e.position_name ?? '').toLowerCase().includes(q),
        );
    }, [employees, searchQuery]);

    const toggleEmployee = (id: string, checked: boolean): void => {
        const next = checked
            ? Array.from(new Set([...assignForm.data.employees, id]))
            : assignForm.data.employees.filter((existing) => existing !== id);

        assignForm.setData('employees', next);
    };

    const panelTitle = isRevision
        ? 'Revisi Delegasi Pelaksana'
        : isWaitingHod
          ? 'Terima & Delegasikan WO'
          : 'Delegasikan Pelaksana';

    const panelSubtitle = isRevision
        ? 'Ubah daftar pelaksana tanpa mengubah tenggat SLA.'
        : isWaitingHod
          ? 'Pilih mode penerimaan unit tujuan atau jadwalkan kerja.'
          : 'Pilih minimal 1 staf pelaksana cabang tujuan.';

    const enabledTabCount = [
        canAssign,
        canTeamPoolOption,
        canDispatchLeaderOption,
        canScheduleOption,
    ].filter(Boolean).length;

    return (
        <>
            {/* Contextual Action Ribbon (12/12 full-width) */}
            <section
                aria-label={panelTitle}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand/30 bg-card px-4 py-2.5 shadow-card"
            >
                <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand">
                        <UserCheck aria-hidden="true" className="size-4" />
                    </span>
                    <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                            <h2 className="text-[13px] font-semibold text-ink">
                                {panelTitle}
                            </h2>
                            {workOrder.personnel_count !== null &&
                                workOrder.personnel_count !== undefined && (
                                    <span className="inline-flex items-center gap-1 rounded-sm border border-info/25 bg-info-subtle px-1.5 py-0.5 text-[10.5px] font-semibold text-info tabular-nums">
                                        <Users
                                            className="size-3"
                                            aria-hidden="true"
                                        />
                                        Saran: {workOrder.personnel_count} orang
                                    </span>
                                )}
                            {isAccident && isWaitingHod && (
                                <span className="rounded-sm border border-danger/25 bg-danger-subtle px-1.5 py-0.5 text-[10.5px] font-semibold text-danger">
                                    Urgent · wajib langsung
                                </span>
                            )}
                            {canMergeOption && duplicateCandidates.length > 0 && (
                                <button
                                    type="button"
                                    onClick={() => setMergeOpen(true)}
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-sm border border-warning/35 bg-warning-subtle px-1.5 py-0.5 text-[10.5px] font-semibold text-warning-ink transition-colors hover:bg-warning/20"
                                >
                                    <TriangleAlert
                                        aria-hidden="true"
                                        className="size-3"
                                    />
                                    {duplicateCandidates.length} WO serupa
                                </button>
                            )}
                        </div>
                        <p className="truncate text-xs text-ink-muted">
                            {panelSubtitle}
                        </p>
                    </div>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    {canTeamPoolOption && (
                        <Button
                            type="button"
                            size="sm"
                            variant={preferPool ? 'default' : 'outline'}
                            className="h-8 text-xs"
                            onClick={() => openTab('team_pool')}
                        >
                            <Radio className="size-3.5" aria-hidden="true" />
                            Buka ke Tim
                        </Button>
                    )}
                    {canAssign && (
                        <Button
                            type="button"
                            size="sm"
                            variant={!preferPool ? 'default' : 'outline'}
                            className="h-8 text-xs"
                            onClick={() => openTab('assign')}
                        >
                            <UserCheck className="size-3.5" aria-hidden="true" />
                            {isRevision
                                ? 'Revisi Pelaksana'
                                : isWaitingHod
                                  ? 'Delegasikan Staf'
                                  : 'Tugaskan Staf'}
                        </Button>
                    )}
                    {canDispatchLeaderOption && (
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-8 text-xs"
                            onClick={() => openTab('dispatch_leader')}
                        >
                            <ShieldCheck
                                className="size-3.5"
                                aria-hidden="true"
                            />
                            Ke Leader
                        </Button>
                    )}
                    {canScheduleOption && (
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-8 text-xs"
                            onClick={() => openTab('schedule')}
                        >
                            <Calendar className="size-3.5" aria-hidden="true" />
                            Jadwalkan
                        </Button>
                    )}
                    {(canRerouteOption || canMergeOption) && (
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    className="h-8 gap-1 text-xs"
                                >
                                    <MoreHorizontal
                                        className="size-3.5"
                                        aria-hidden="true"
                                    />
                                    Opsi Lain
                                    <ChevronDown
                                        className="size-3 opacity-70"
                                        aria-hidden="true"
                                    />
                                </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-56">
                                {canRerouteOption && (
                                    <DropdownMenuItem
                                        onSelect={() => setRerouteOpen(true)}
                                    >
                                        <ArrowRightLeft
                                            className="size-3.5"
                                            aria-hidden="true"
                                        />
                                        <span>
                                            Alihkan Unit ({rerouteCount}/
                                            {rerouteMax})
                                        </span>
                                    </DropdownMenuItem>
                                )}
                                {canMergeOption && (
                                    <DropdownMenuItem
                                        onSelect={() => setMergeOpen(true)}
                                    >
                                        <GitMerge
                                            className="size-3.5"
                                            aria-hidden="true"
                                        />
                                        <span className="flex-1">
                                            Gabung Duplikat
                                        </span>
                                        {duplicateCandidates.length > 0 && (
                                            <span className="rounded-full bg-warning-subtle px-1.5 py-0.5 font-mono text-[10px] font-semibold text-warning-ink">
                                                {duplicateCandidates.length}
                                            </span>
                                        )}
                                    </DropdownMenuItem>
                                )}
                            </DropdownMenuContent>
                        </DropdownMenu>
                    )}
                </div>
            </section>

            {/* Slide-Over Sheet for Penerimaan & Delegasi */}
            <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
                <SheetContent
                    side="right"
                    className="w-full gap-0 p-0 sm:max-w-lg"
                >
                    <SheetHeader className="border-b border-border px-5 py-4 pr-11">
                        <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                                <SheetTitle className="flex items-center gap-2 text-sm">
                                    <UserCheck
                                        className="size-4 shrink-0 text-brand"
                                        aria-hidden="true"
                                    />
                                    {panelTitle}
                                </SheetTitle>
                                <SheetDescription className="mt-1 text-xs">
                                    {panelSubtitle}
                                </SheetDescription>
                            </div>
                            {activeTab === 'assign' && canAssign && (
                                <span className="shrink-0 rounded-full bg-brand-soft px-2 py-0.5 font-mono text-[11px] font-semibold text-brand tabular-nums">
                                    {assignForm.data.employees.length} dipilih
                                </span>
                            )}
                        </div>
                    </SheetHeader>

                    <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
                        {enabledTabCount > 1 && (
                            <div
                                role="tablist"
                                aria-label="Mode Penerimaan Work Order"
                                className={cn(
                                    'grid gap-1 rounded-lg border border-border bg-surface-raised p-1',
                                    enabledTabCount === 3
                                        ? 'grid-cols-3'
                                        : 'grid-cols-2',
                                )}
                            >
                                {canTeamPoolOption && (
                                    <button
                                        type="button"
                                        role="tab"
                                        aria-selected={
                                            activeTab === 'team_pool'
                                        }
                                        onClick={() =>
                                            setActiveTab('team_pool')
                                        }
                                        className={cn(
                                            'inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition-colors',
                                            activeTab === 'team_pool'
                                                ? 'bg-card font-semibold text-ink shadow-2xs'
                                                : 'text-ink-muted hover:text-ink',
                                        )}
                                    >
                                        <Radio
                                            className="size-3.5 shrink-0"
                                            aria-hidden="true"
                                        />
                                        <span className="truncate">
                                            Buka ke Tim
                                        </span>
                                    </button>
                                )}
                                {canAssign && (
                                    <button
                                        type="button"
                                        role="tab"
                                        aria-selected={activeTab === 'assign'}
                                        onClick={() => setActiveTab('assign')}
                                        className={cn(
                                            'inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition-colors',
                                            activeTab === 'assign'
                                                ? 'bg-card font-semibold text-ink shadow-2xs'
                                                : 'text-ink-muted hover:text-ink',
                                        )}
                                    >
                                        <UserCheck
                                            className="size-3.5 shrink-0"
                                            aria-hidden="true"
                                        />
                                        <span className="truncate">
                                            {isWaitingHod
                                                ? 'Delegasikan'
                                                : 'Tugaskan'}
                                        </span>
                                    </button>
                                )}
                                {canDispatchLeaderOption && (
                                    <button
                                        type="button"
                                        role="tab"
                                        aria-selected={
                                            activeTab === 'dispatch_leader'
                                        }
                                        onClick={() =>
                                            setActiveTab('dispatch_leader')
                                        }
                                        className={cn(
                                            'inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition-colors',
                                            activeTab === 'dispatch_leader'
                                                ? 'bg-card font-semibold text-ink shadow-2xs'
                                                : 'text-ink-muted hover:text-ink',
                                        )}
                                    >
                                        <ShieldCheck
                                            className="size-3.5 shrink-0"
                                            aria-hidden="true"
                                        />
                                        <span className="truncate">
                                            Ke Leader
                                        </span>
                                    </button>
                                )}
                                {canScheduleOption && (
                                    <button
                                        type="button"
                                        role="tab"
                                        aria-selected={activeTab === 'schedule'}
                                        onClick={() => setActiveTab('schedule')}
                                        className={cn(
                                            'inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition-colors',
                                            activeTab === 'schedule'
                                                ? 'bg-card font-semibold text-ink shadow-2xs'
                                                : 'text-ink-muted hover:text-ink',
                                        )}
                                    >
                                        <Calendar
                                            className="size-3.5 shrink-0"
                                            aria-hidden="true"
                                        />
                                        <span className="truncate">
                                            Jadwalkan
                                        </span>
                                    </button>
                                )}
                            </div>
                        )}

                        {isAccident && isWaitingHod && (
                            <p className="rounded-md border border-danger/25 bg-danger-subtle/75 px-3 py-2 text-xs text-danger">
                                Work Order Urgent wajib dieksekusi langsung —
                                penjadwalan dinonaktifkan.
                            </p>
                        )}

                        {activeTab === 'team_pool' && canTeamPoolOption && (
                            <form
                                className="space-y-4"
                                onSubmit={(event) => {
                                    event.preventDefault();
                                    poolForm.post(
                                        openPool({
                                            tenant,
                                            workOrder: workOrder.id,
                                        }).url,
                                        {
                                            preserveScroll: true,
                                            onSuccess: () =>
                                                setSheetOpen(false),
                                        },
                                    );
                                }}
                            >
                                <p className="rounded-lg border border-brand/25 bg-brand-soft/60 px-3 py-2 text-xs leading-relaxed text-ink">
                                    WO akan masuk ke{' '}
                                    <strong>Papan Unit (Open Pool)</strong>.
                                    Semua teknisi aktif pada unit tujuan yang
                                    sedang bertugas dapat langsung mengambil
                                    &amp; mengerjakan tanpa Admin memilih nama
                                    satu per satu.
                                </p>

                                {targetPositions.length > 0 && (
                                    <div className="space-y-1.5">
                                        <Label
                                            htmlFor="pool_target_position"
                                            className="text-xs"
                                        >
                                            Target Keahlian / Jabatan (opsional)
                                        </Label>
                                        <select
                                            id="pool_target_position"
                                            value={
                                                poolForm.data.target_position_id
                                            }
                                            onChange={(e) =>
                                                poolForm.setData(
                                                    'target_position_id',
                                                    e.target.value,
                                                )
                                            }
                                            className="h-9 w-full rounded-lg border border-border bg-card px-2.5 text-xs text-ink"
                                        >
                                            <option value="">
                                                Semua Jabatan / Teknisi Unit
                                            </option>
                                            {targetPositions.map((pos) => (
                                                <option
                                                    key={pos.id}
                                                    value={pos.id}
                                                >
                                                    {pos.nama_position} (
                                                    {pos.employees_count} staf)
                                                </option>
                                            ))}
                                        </select>
                                        <p className="text-[11px] text-ink-subtle">
                                            Diprioritaskan ke teknisi jabatan
                                            ini, tetapi teknisi lain tetap bisa
                                            membantu saat shift darurat/malam.
                                        </p>
                                        {poolForm.errors.target_position_id && (
                                            <p className="text-xs text-danger">
                                                {
                                                    poolForm.errors
                                                        .target_position_id
                                                }
                                            </p>
                                        )}
                                    </div>
                                )}

                                {leaderCandidates.length > 0 && (
                                    <div className="space-y-1.5">
                                        <Label
                                            htmlFor="pool_pic_leader"
                                            className="text-xs"
                                        >
                                            Leader Pengawas / Pantauan Shift
                                            (opsional)
                                        </Label>
                                        <select
                                            id="pool_pic_leader"
                                            value={
                                                poolForm.data
                                                    .pic_leader_employee_id
                                            }
                                            onChange={(e) =>
                                                poolForm.setData(
                                                    'pic_leader_employee_id',
                                                    e.target.value,
                                                )
                                            }
                                            className="h-9 w-full rounded-lg border border-border bg-card px-2.5 text-xs text-ink"
                                        >
                                            <option value="">
                                                Otomatis semua Leader unit
                                                tujuan
                                            </option>
                                            {leaderCandidates.map((leader) => (
                                                <option
                                                    key={leader.id}
                                                    value={leader.id}
                                                >
                                                    {leader.nama_employee}
                                                    {leader.position_name
                                                        ? ` (${leader.position_name})`
                                                        : ''}
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                )}

                                <div className="space-y-1.5">
                                    <Label
                                        htmlFor="pool_assignment_notes"
                                        className="text-xs"
                                    >
                                        Instruksi Kerja / Catatan Shift
                                        (opsional)
                                    </Label>
                                    <Textarea
                                        id="pool_assignment_notes"
                                        rows={2}
                                        placeholder="Arahan teknis untuk teknisi shift yang mengambil tugas..."
                                        value={poolForm.data.assignment_notes}
                                        onChange={(e) =>
                                            poolForm.setData(
                                                'assignment_notes',
                                                e.target.value,
                                            )
                                        }
                                    />
                                </div>

                                {isWaitingHod && (
                                    <div className="space-y-1.5">
                                        <Label
                                            htmlFor="pool_hod_notes"
                                            className="text-xs"
                                        >
                                            Catatan Penerima / HOD (opsional)
                                        </Label>
                                        <Input
                                            id="pool_hod_notes"
                                            placeholder="Arahan singkat (bila perlu)..."
                                            value={poolForm.data.hod_notes}
                                            onChange={(e) =>
                                                poolForm.setData(
                                                    'hod_notes',
                                                    e.target.value,
                                                )
                                            }
                                        />
                                    </div>
                                )}

                                <div className="flex justify-end gap-2 pt-2">
                                    <Button
                                        type="button"
                                        variant="secondary"
                                        onClick={() => setSheetOpen(false)}
                                    >
                                        Batal
                                    </Button>
                                    <Button
                                        type="submit"
                                        disabled={poolForm.processing}
                                    >
                                        <Radio
                                            className="size-4"
                                            aria-hidden="true"
                                        />
                                        {poolForm.processing
                                            ? 'Membuka ke Papan Tim…'
                                            : 'Buka ke Papan Tim / Shift'}
                                    </Button>
                                </div>
                            </form>
                        )}

                        {activeTab === 'assign' && canAssign && (
                            <form
                                className="space-y-4"
                                onSubmit={(event) => {
                                    event.preventDefault();
                                    assignForm.post(
                                        acceptAssign({
                                            tenant,
                                            workOrder: workOrder.id,
                                        }).url,
                                        {
                                            preserveScroll: true,
                                            onSuccess: () => {
                                                if (!isRevision) {
                                                    assignForm.reset(
                                                        'assignment_notes',
                                                        'hod_notes',
                                                    );
                                                }
                                                setSheetOpen(false);
                                            },
                                        },
                                    );
                                }}
                            >
                                {workOrder.personnel_count !== null &&
                                    workOrder.personnel_count !== undefined && (
                                        <div className="flex items-center gap-2 rounded-lg border border-info/25 bg-info-subtle/60 px-3 py-2 text-xs text-info">
                                            <Users
                                                className="size-3.5 shrink-0"
                                                aria-hidden="true"
                                            />
                                            <span>
                                                Pemohon menyarankan kebutuhan{' '}
                                                <strong>
                                                    {workOrder.personnel_count}{' '}
                                                    personel
                                                </strong>{' '}
                                                (opsional — penerima bebas
                                                menyesuaikan).
                                            </span>
                                        </div>
                                    )}

                                <div className="space-y-2">
                                    {employees.length > 5 && (
                                        <div className="relative">
                                            <Search
                                                className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-ink-subtle"
                                                aria-hidden="true"
                                            />
                                            <Input
                                                type="search"
                                                placeholder="Cari nama, jabatan (mis. AC/Listrik), atau NIK..."
                                                value={searchQuery}
                                                onChange={(e) =>
                                                    setSearchQuery(
                                                        e.target.value,
                                                    )
                                                }
                                                className="h-9 pl-8 text-xs"
                                            />
                                        </div>
                                    )}

                                    <div className="max-h-72 space-y-1 overflow-y-auto rounded-lg border border-border p-1.5">
                                        {employees.length === 0 ? (
                                            <p className="px-2 py-4 text-center text-xs text-ink-muted">
                                                Belum ada karyawan aktif pada
                                                unit tujuan.
                                            </p>
                                        ) : filteredEmployees.length === 0 ? (
                                            <p className="px-2 py-4 text-center text-xs text-ink-muted">
                                                Tidak ada karyawan yang cocok.
                                            </p>
                                        ) : (
                                            filteredEmployees.map(
                                                (employee) => {
                                                    const checked =
                                                        assignForm.data.employees.includes(
                                                            employee.id,
                                                        );
                                                    return (
                                                        <label
                                                            key={employee.id}
                                                            htmlFor={`employee-${employee.id}`}
                                                            className={cn(
                                                                'flex cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-1.5 transition-colors',
                                                                checked
                                                                    ? 'bg-brand-soft/60'
                                                                    : 'hover:bg-surface-raised',
                                                            )}
                                                        >
                                                            <Checkbox
                                                                id={`employee-${employee.id}`}
                                                                checked={
                                                                    checked
                                                                }
                                                                onCheckedChange={(
                                                                    value,
                                                                ) =>
                                                                    toggleEmployee(
                                                                        employee.id,
                                                                        value ===
                                                                            true,
                                                                    )
                                                                }
                                                            />
                                                            <EmployeeAvatar
                                                                src={
                                                                    employee.photo_url
                                                                }
                                                                name={
                                                                    employee.nama_employee
                                                                }
                                                                size="size-6"
                                                                textClass="text-[10px]"
                                                            />
                                                            <div className="min-w-0 flex-1">
                                                                <div className="flex items-center gap-1.5">
                                                                    <span className="truncate text-xs font-medium text-ink">
                                                                        {
                                                                            employee.nama_employee
                                                                        }
                                                                    </span>
                                                                    {employee.is_leader && (
                                                                        <span className="shrink-0 rounded border border-indigo-200 bg-indigo-50 px-1 py-0.5 text-[9px] font-semibold text-indigo-700 dark:border-indigo-500/30 dark:bg-indigo-950/50 dark:text-indigo-200">
                                                                            Leader
                                                                        </span>
                                                                    )}
                                                                    {employee.in_target_division && (
                                                                        <span className="shrink-0 rounded bg-brand-soft px-1 py-0.5 text-[9px] font-semibold text-brand-deep dark:text-brand-strong">
                                                                            Divisi
                                                                            Tujuan
                                                                        </span>
                                                                    )}
                                                                </div>
                                                                {(employee.position_name ||
                                                                    employee.division_name ||
                                                                    employee.nik_employee) && (
                                                                    <span className="block truncate text-[10.5px] text-ink-subtle">
                                                                        {[
                                                                            employee.position_name,
                                                                            employee.division_name,
                                                                            employee.nik_employee,
                                                                        ]
                                                                            .filter(
                                                                                Boolean,
                                                                            )
                                                                            .join(
                                                                                ' · ',
                                                                            )}
                                                                    </span>
                                                                )}
                                                            </div>
                                                        </label>
                                                    );
                                                },
                                            )
                                        )}
                                    </div>

                                    {assignForm.errors.employees && (
                                        <p className="text-xs text-danger">
                                            {assignForm.errors.employees}
                                        </p>
                                    )}
                                </div>

                                {leaderCandidates.length > 0 && (
                                    <div className="space-y-1.5">
                                        <Label
                                            htmlFor="assign_pic_leader"
                                            className="text-xs"
                                        >
                                            Leader Pengawas / Pantauan Shift
                                            (opsional)
                                        </Label>
                                        <select
                                            id="assign_pic_leader"
                                            value={
                                                assignForm.data
                                                    .pic_leader_employee_id
                                            }
                                            onChange={(e) =>
                                                assignForm.setData(
                                                    'pic_leader_employee_id',
                                                    e.target.value,
                                                )
                                            }
                                            className="h-9 w-full rounded-lg border border-border bg-card px-2.5 text-xs text-ink"
                                        >
                                            <option value="">
                                                Otomatis semua Leader unit
                                                tujuan
                                            </option>
                                            {leaderCandidates.map((leader) => (
                                                <option
                                                    key={leader.id}
                                                    value={leader.id}
                                                >
                                                    {leader.nama_employee}
                                                    {leader.position_name
                                                        ? ` (${leader.position_name})`
                                                        : ''}
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                )}

                                <div className="space-y-1.5">
                                    <Label
                                        htmlFor="assignment_notes"
                                        className="text-xs"
                                    >
                                        Catatan Penugasan (opsional)
                                    </Label>
                                    <Textarea
                                        id="assignment_notes"
                                        rows={2}
                                        placeholder="Instruksi kerja untuk pelaksana..."
                                        value={assignForm.data.assignment_notes}
                                        onChange={(event) =>
                                            assignForm.setData(
                                                'assignment_notes',
                                                event.target.value,
                                            )
                                        }
                                    />
                                </div>

                                {isWaitingHod && (
                                    <div className="space-y-1.5">
                                        <Label
                                            htmlFor="accept_hod_notes"
                                            className="text-xs"
                                        >
                                            Catatan Penerima / HOD (opsional)
                                        </Label>
                                        <Input
                                            id="accept_hod_notes"
                                            placeholder="Arahan singkat (bila perlu)..."
                                            value={assignForm.data.hod_notes}
                                            onChange={(event) =>
                                                assignForm.setData(
                                                    'hod_notes',
                                                    event.target.value,
                                                )
                                            }
                                        />
                                    </div>
                                )}

                                <div className="flex justify-end gap-2 pt-2">
                                    <Button
                                        type="button"
                                        variant="secondary"
                                        onClick={() => setSheetOpen(false)}
                                    >
                                        Batal
                                    </Button>
                                    <Button
                                        type="submit"
                                        disabled={
                                            assignForm.processing ||
                                            assignForm.data.employees.length ===
                                                0
                                        }
                                    >
                                        {assignForm.processing
                                            ? 'Memproses…'
                                            : isRevision
                                              ? 'Simpan Revisi Penugasan'
                                              : isWaitingHod
                                                ? 'Terima & Delegasikan Staf'
                                                : 'Tugaskan Pelaksana'}
                                    </Button>
                                </div>
                            </form>
                        )}

                        {activeTab === 'dispatch_leader' &&
                            canDispatchLeaderOption && (
                                <form
                                    className="space-y-4"
                                    onSubmit={(event) => {
                                        event.preventDefault();
                                        dispatchLeaderForm.post(
                                            dispatchLeader({
                                                tenant,
                                                workOrder: workOrder.id,
                                            }).url,
                                            {
                                                preserveScroll: true,
                                                onSuccess: () =>
                                                    setSheetOpen(false),
                                            },
                                        );
                                    }}
                                >
                                    <p className="rounded-lg border border-indigo-200 bg-indigo-50/70 px-3 py-2 text-xs leading-relaxed text-indigo-900 dark:border-indigo-500/30 dark:bg-indigo-950/40 dark:text-indigo-200">
                                        WO akan diteruskan ke{' '}
                                        <strong>Leader Pengawas</strong>{' '}
                                        terlebih dahulu agar Leader dapat
                                        membagi teknisi sesuai jadwal shift yang
                                        sedang bertugas.
                                    </p>

                                    <div className="space-y-1.5">
                                        <Label
                                            htmlFor="dispatch_leader_id"
                                            className="text-xs"
                                        >
                                            Pilih Leader Pengawas{' '}
                                            <span className="text-danger">
                                                *
                                            </span>
                                        </Label>
                                        <select
                                            id="dispatch_leader_id"
                                            required
                                            value={
                                                dispatchLeaderForm.data
                                                    .pic_leader_employee_id
                                            }
                                            onChange={(e) =>
                                                dispatchLeaderForm.setData(
                                                    'pic_leader_employee_id',
                                                    e.target.value,
                                                )
                                            }
                                            className="h-9 w-full rounded-lg border border-border bg-card px-2.5 text-xs text-ink"
                                        >
                                            {leaderCandidates.map((leader) => (
                                                <option
                                                    key={leader.id}
                                                    value={leader.id}
                                                >
                                                    {leader.nama_employee}
                                                    {leader.position_name
                                                        ? ` — ${leader.position_name}`
                                                        : ''}
                                                </option>
                                            ))}
                                        </select>
                                        {dispatchLeaderForm.errors
                                            .pic_leader_employee_id && (
                                            <p className="text-xs text-danger">
                                                {
                                                    dispatchLeaderForm.errors
                                                        .pic_leader_employee_id
                                                }
                                            </p>
                                        )}
                                    </div>

                                    <div className="space-y-1.5">
                                        <Label
                                            htmlFor="dispatch_hod_notes"
                                            className="text-xs"
                                        >
                                            Arahan untuk Leader (opsional)
                                        </Label>
                                        <Textarea
                                            id="dispatch_hod_notes"
                                            rows={3}
                                            placeholder="Mis. Prioritaskan dicek oleh teknisi AC shift siang..."
                                            value={
                                                dispatchLeaderForm.data
                                                    .hod_notes
                                            }
                                            onChange={(e) =>
                                                dispatchLeaderForm.setData(
                                                    'hod_notes',
                                                    e.target.value,
                                                )
                                            }
                                        />
                                    </div>

                                    <div className="flex justify-end gap-2 pt-2">
                                        <Button
                                            type="button"
                                            variant="secondary"
                                            onClick={() => setSheetOpen(false)}
                                        >
                                            Batal
                                        </Button>
                                        <Button
                                            type="submit"
                                            disabled={
                                                dispatchLeaderForm.processing ||
                                                !dispatchLeaderForm.data
                                                    .pic_leader_employee_id
                                            }
                                        >
                                            <ShieldCheck
                                                className="size-4"
                                                aria-hidden="true"
                                            />
                                            {dispatchLeaderForm.processing
                                                ? 'Meneruskan…'
                                                : 'Teruskan ke Leader Pengawas'}
                                        </Button>
                                    </div>
                                </form>
                            )}

                        {activeTab === 'schedule' && canScheduleOption && (
                            <form
                                className="space-y-4"
                                onSubmit={(event) => {
                                    event.preventDefault();
                                    scheduleForm.post(
                                        review({
                                            tenant,
                                            workOrder: workOrder.id,
                                        }).url,
                                        {
                                            preserveScroll: true,
                                            onSuccess: () =>
                                                setSheetOpen(false),
                                        },
                                    );
                                }}
                            >
                                <div className="space-y-1.5">
                                    <Label
                                        htmlFor="scheduled_date"
                                        className="text-xs"
                                    >
                                        Tanggal Jadwal Rencana Kerja{' '}
                                        <span className="text-danger">*</span>
                                    </Label>
                                    <DatePicker
                                        id="scheduled_date"
                                        min={(() => {
                                            const d = new Date();
                                            return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
                                        })()}
                                        value={scheduleForm.data.scheduled_date}
                                        onChange={(nextDate) =>
                                            scheduleForm.setData(
                                                'scheduled_date',
                                                nextDate,
                                            )
                                        }
                                        aria-invalid={Boolean(
                                            scheduleForm.errors.scheduled_date,
                                        )}
                                    />
                                    {scheduleForm.errors.scheduled_date && (
                                        <p className="text-xs text-danger">
                                            {scheduleForm.errors.scheduled_date}
                                        </p>
                                    )}
                                </div>

                                <div className="space-y-1.5">
                                    <Label
                                        htmlFor="schedule_hod_notes"
                                        className="text-xs"
                                    >
                                        Catatan Penjadwalan (opsional)
                                    </Label>
                                    <Textarea
                                        id="schedule_hod_notes"
                                        rows={3}
                                        placeholder="Alasan penjadwalan atau koordinasi khusus..."
                                        value={scheduleForm.data.hod_notes}
                                        onChange={(event) =>
                                            scheduleForm.setData(
                                                'hod_notes',
                                                event.target.value,
                                            )
                                        }
                                    />
                                </div>

                                <div className="flex justify-end gap-2 pt-2">
                                    <Button
                                        type="button"
                                        variant="secondary"
                                        onClick={() => setSheetOpen(false)}
                                    >
                                        Batal
                                    </Button>
                                    <Button
                                        type="submit"
                                        disabled={
                                            scheduleForm.processing ||
                                            !scheduleForm.data.scheduled_date
                                        }
                                    >
                                        {scheduleForm.processing
                                            ? 'Menyimpan…'
                                            : 'Simpan sebagai Terjadwal'}
                                    </Button>
                                </div>
                            </form>
                        )}
                    </div>
                </SheetContent>
            </Sheet>

            <Dialog open={rerouteOpen} onOpenChange={setRerouteOpen}>
                <DialogContent className="sm:max-w-lg">
                    <DialogHeader>
                        <DialogTitle>
                            Alihkan Unit Tujuan (Re-Route)
                        </DialogTitle>
                        <DialogDescription>
                            Gunakan bila WO ini seharusnya ditangani unit atau
                            cabang lain. Batas pengalihan antar-unit maksimal{' '}
                            {rerouteMax}x ({rerouteCount}/{rerouteMax} terpakai).
                        </DialogDescription>
                    </DialogHeader>

                    {rerouteLocked ? (
                        <div className="rounded-lg border border-danger/30 bg-danger-subtle px-3 py-2.5 text-xs text-danger">
                            Batas pengalihan antar-departemen ({rerouteMax}x)
                            telah tercapai. Hubungi{' '}
                            <strong>GM / DGM / Admin Cabang</strong> untuk
                            penentuan unit pelaksana final.
                        </div>
                    ) : (
                        <form
                            className="space-y-3.5"
                            onSubmit={(event) => {
                                event.preventDefault();
                                rerouteForm.post(
                                    rerouteWorkOrder({
                                        tenant,
                                        workOrder: workOrder.id,
                                    }).url,
                                    {
                                        preserveScroll: true,
                                        onSuccess: () => setRerouteOpen(false),
                                    },
                                );
                            }}
                        >
                            <WorkOrderTargetPicker
                                branches={targetBranches}
                                activeTenantId={workOrder.tenant?.id ?? null}
                                targetTenantId={
                                    rerouteForm.data.target_tenant_id
                                }
                                targetDepartmentId={
                                    rerouteForm.data.target_department_id
                                }
                                targetDivisionId={
                                    rerouteForm.data.target_division_id
                                }
                                onChange={(next) =>
                                    rerouteForm.setData({
                                        ...rerouteForm.data,
                                        target_tenant_id: next.target_tenant_id,
                                        target_department_id:
                                            next.target_department_id,
                                        target_division_id:
                                            next.target_division_id,
                                    })
                                }
                                errors={{
                                    target_tenant_id:
                                        rerouteForm.errors.target_tenant_id,
                                    target_department_id:
                                        rerouteForm.errors.target_department_id,
                                    target_division_id:
                                        rerouteForm.errors.target_division_id,
                                }}
                                idPrefix="wo-reroute"
                                compact
                            />

                            {rerouteSameUnit && (
                                <p className="text-[11px] text-warning-ink">
                                    Pilih unit atau cabang yang berbeda dari
                                    tujuan saat ini.
                                </p>
                            )}

                            <div className="space-y-1.5">
                                <Label
                                    htmlFor="reroute_reason"
                                    className="text-xs"
                                >
                                    Alasan Pengalihan Unit{' '}
                                    <span className="text-danger">*</span>
                                </Label>
                                <Textarea
                                    id="reroute_reason"
                                    rows={3}
                                    required
                                    minLength={5}
                                    placeholder="Contoh: Pekerjaan ini menyangkut instalasi jaringan CCTV, bukan kelistrikan Engineering."
                                    value={rerouteForm.data.reason}
                                    onChange={(e) =>
                                        rerouteForm.setData(
                                            'reason',
                                            e.target.value,
                                        )
                                    }
                                    aria-invalid={Boolean(
                                        rerouteForm.errors.reason,
                                    )}
                                />
                                {rerouteForm.errors.reason && (
                                    <p className="text-xs text-danger">
                                        {rerouteForm.errors.reason}
                                    </p>
                                )}
                            </div>

                            <div className="flex justify-end gap-2">
                                <Button
                                    type="button"
                                    variant="secondary"
                                    onClick={() => setRerouteOpen(false)}
                                >
                                    Batal
                                </Button>
                                <Button
                                    type="submit"
                                    disabled={
                                        rerouteForm.processing ||
                                        rerouteSameUnit ||
                                        rerouteForm.data.reason.trim().length <
                                            5
                                    }
                                >
                                    <ArrowRightLeft
                                        className="size-4"
                                        aria-hidden="true"
                                    />
                                    {rerouteForm.processing
                                        ? 'Mengalihkan…'
                                        : 'Alihkan ke Unit Ini'}
                                </Button>
                            </div>
                        </form>
                    )}
                </DialogContent>
            </Dialog>

            <Dialog open={mergeOpen} onOpenChange={setMergeOpen}>
                <DialogContent className="sm:max-w-lg">
                    <DialogHeader>
                        <DialogTitle>
                            Konsolidasi Duplikat ke WO Induk
                        </DialogTitle>
                        <DialogDescription>
                            Gabungkan tiket ini ke Work Order aktif yang sama.
                            Pemohon otomatis menjadi Co-Requester dan menerima
                            notifikasi penyelesaian WO induk.
                        </DialogDescription>
                    </DialogHeader>
                    <ConsolidateWorkOrderForm
                        workOrderId={workOrder.id}
                        initialCandidates={duplicateCandidates}
                    />
                </DialogContent>
            </Dialog>
        </>
    );
}
