import {
    Building2,
    CalendarClock,
    CalendarRange,
    Clock,
    MapPin,
    Pencil,
    User,
    Users,
    Wrench,
    Zap,
} from 'lucide-react';
import { EmployeeAvatar } from '@/components/employees/employee-display';
import { Button } from '@/components/ui/button';
import {
    formatDamageType,
    formatDate,
    formatDateTime,
    type DeadlineState,
    type EmployeeOption,
    type WorkOrderDetail,
} from '@/components/work-orders/wo-types';
import { cn } from '@/lib/utils';

export function DeadlineChip({
    state,
    label,
}: {
    state: DeadlineState;
    label: string;
}) {
    const colors: Record<DeadlineState, string> = {
        on_track:
            'border-emerald-200 bg-success-subtle text-success dark:border-emerald-500/30',
        due_soon:
            'border-amber-200 bg-warning-subtle text-warning-ink dark:border-amber-500/30',
        overdue:
            'border-red-200 bg-danger-subtle text-danger dark:border-red-500/30',
        escalated:
            'border-red-300 bg-escalation-subtle text-escalation dark:border-red-500/40',
    };

    return (
        <span
            className={cn(
                'inline-flex items-center gap-1 rounded-sm border px-2 py-0.5 text-xs font-semibold whitespace-nowrap',
                colors[state],
            )}
        >
            <Clock className="size-3" aria-hidden="true" />
            {label}
        </span>
    );
}

/**
 * CMMS Right-Rail Properties Inspector:
 * Menyatukan seluruh properti routing, klasifikasi, SLA, pemohon, dan tim pelaksana
 * dalam format key-value padat agar selaras dengan halaman Create/Edit WO dan bebas sel kosong.
 */
export function WoPropertiesInspector({
    workOrder,
    requesterDepartmentName,
    assignees,
    canManageTeam = false,
    onOpenManageTeam,
}: {
    workOrder: WorkOrderDetail;
    requesterDepartmentName?: string | null;
    assignees: EmployeeOption[];
    canManageTeam?: boolean;
    onOpenManageTeam?: () => void;
}) {
    const unitName =
        workOrder.target_unit_label ??
        workOrder.target_department?.nama_department ??
        '—';
    const unitSub = workOrder.is_cross_branch
        ? (workOrder.target_tenant?.name ?? null)
        : (workOrder.target_department?.kode_department ?? null);

    const workTypeLabel =
        workOrder.work_type_label ?? formatDamageType(workOrder.damage_type);

    const showTeamSection =
        assignees.length > 0 ||
        workOrder.assigned_at !== null ||
        canManageTeam;

    return (
        <section
            aria-label="Detail dan Properti Tiket"
            className="overflow-hidden rounded-xl border border-border bg-card shadow-card"
        >
            <div className="flex items-center justify-between gap-2 border-b border-border bg-surface-raised/60 px-4 py-2.5">
                <h2 className="text-[11px] font-semibold tracking-wider text-ink-subtle uppercase">
                    Detail &amp; Properti Tiket
                </h2>
                {workOrder.is_cross_branch &&
                    workOrder.tenant &&
                    workOrder.target_tenant && (
                        <span className="inline-flex items-center rounded-sm border border-brand/25 bg-brand-soft px-1.5 py-0.5 font-mono text-[10px] font-semibold text-brand-deep uppercase dark:text-brand-strong">
                            {workOrder.tenant.code} →{' '}
                            {workOrder.target_tenant.code}
                        </span>
                    )}
            </div>

            <dl className="divide-y divide-border/60 px-4 text-xs">
                {/* 1. Unit Tujuan */}
                <div className="py-2.5">
                    <dt className="flex items-center gap-1.5 text-[11px] font-medium text-ink-muted">
                        <Building2 className="size-3 text-ink-subtle" aria-hidden="true" />
                        Unit Tujuan
                    </dt>
                    <dd className="mt-1 font-semibold text-ink">{unitName}</dd>
                    {unitSub && (
                        <dd className="mt-0.5 font-mono text-[10px] text-ink-subtle uppercase">
                            {unitSub}
                        </dd>
                    )}
                </div>

                {/* 2. Lokasi / Area */}
                <div className="flex items-start justify-between gap-3 py-2.5">
                    <dt className="flex shrink-0 items-center gap-1.5 text-[11px] font-medium text-ink-muted">
                        <MapPin className="size-3 text-ink-subtle" aria-hidden="true" />
                        Lokasi / Area
                    </dt>
                    <dd className="text-right font-medium text-ink">
                        {workOrder.location?.trim() || '—'}
                    </dd>
                </div>

                {/* 3. Jenis Pekerjaan */}
                <div className="flex items-start justify-between gap-3 py-2.5">
                    <dt className="flex shrink-0 items-center gap-1.5 text-[11px] font-medium text-ink-muted">
                        <Wrench className="size-3 text-ink-subtle" aria-hidden="true" />
                        Jenis Pekerjaan
                    </dt>
                    <dd className="text-right font-medium text-ink">
                        {workTypeLabel}
                    </dd>
                </div>

                {/* 4. Pemohon & Waktu Dibuat */}
                <div className="py-2.5">
                    <dt className="flex items-center gap-1.5 text-[11px] font-medium text-ink-muted">
                        <User className="size-3 text-ink-subtle" aria-hidden="true" />
                        Pemohon
                    </dt>
                    <dd className="mt-1 font-medium text-ink">
                        {workOrder.requester?.name ?? '—'}
                        {requesterDepartmentName ? (
                            <span className="font-normal text-ink-muted">
                                {' '}
                                ({requesterDepartmentName})
                            </span>
                        ) : null}
                    </dd>
                    <dd className="mt-0.5 text-[11px] text-ink-subtle tabular-nums">
                        Dibuat {formatDateTime(workOrder.created_at)}
                    </dd>
                </div>

                {/* 5. Target Deadline & SLA */}
                <div className="py-2.5">
                    <div className="flex items-center justify-between gap-2">
                        <dt className="flex items-center gap-1.5 text-[11px] font-medium text-ink-muted">
                            <CalendarClock className="size-3 text-ink-subtle" aria-hidden="true" />
                            Target Deadline
                        </dt>
                        <dd className="font-semibold text-ink tabular-nums">
                            {workOrder.deadline_date
                                ? formatDate(workOrder.deadline_date)
                                : 'Belum ditetapkan'}
                        </dd>
                    </div>
                    <dd className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                        <DeadlineChip
                            state={workOrder.deadline_state}
                            label={workOrder.deadline_label}
                        />
                        {workOrder.extend_count > 0 && (
                            <span className="text-[11px] text-ink-muted tabular-nums">
                                Diperpanjang {workOrder.extend_count}×
                            </span>
                        )}
                    </dd>
                    {(workOrder.scheduled_date || workOrder.assigned_at) && (
                        <dd className="mt-1.5 space-y-0.5 text-[11px] text-ink-subtle tabular-nums">
                            {workOrder.scheduled_date && (
                                <p>
                                    Jadwal:{' '}
                                    <span className="font-medium text-ink-muted">
                                        {formatDate(workOrder.scheduled_date)}
                                    </span>
                                </p>
                            )}
                            {workOrder.assigned_at && (
                                <p>
                                    Ditugaskan:{' '}
                                    <span className="font-medium text-ink-muted">
                                        {formatDate(workOrder.assigned_at)}
                                    </span>
                                </p>
                            )}
                        </dd>
                    )}
                </div>

                {/* 6. Kebutuhan Personel */}
                <div className="flex items-start justify-between gap-3 py-2.5">
                    <dt className="flex shrink-0 items-center gap-1.5 text-[11px] font-medium text-ink-muted">
                        <Users className="size-3 text-ink-subtle" aria-hidden="true" />
                        Personel
                    </dt>
                    <dd className="text-right font-medium text-ink tabular-nums">
                        {workOrder.personnel_count
                            ? `${workOrder.personnel_count} orang (permintaan)`
                            : 'Ditentukan penerima WO'}
                    </dd>
                </div>

                {/* 7. Mode Eksekusi (jika sudah ditentukan HOD/penerima) */}
                {workOrder.hod_action !== null && (
                    <div className="flex items-center justify-between gap-3 py-2.5">
                        <dt className="text-[11px] font-medium text-ink-muted">
                            Mode Eksekusi
                        </dt>
                        <dd>
                            <span className="inline-flex items-center gap-1 rounded-sm border border-info/25 bg-info-subtle px-2 py-0.5 text-[11px] font-semibold text-info">
                                {workOrder.hod_action === 'schedule' ? (
                                    <>
                                        <CalendarRange className="size-3" aria-hidden="true" />
                                        Dijadwalkan
                                    </>
                                ) : (
                                    <>
                                        <Zap className="size-3" aria-hidden="true" />
                                        Eksekusi Langsung
                                    </>
                                )}
                            </span>
                        </dd>
                    </div>
                )}

                {/* 8. Tim Pelaksana */}
                {showTeamSection && (
                    <div className="py-2.5">
                        <div className="flex items-center justify-between gap-2">
                            <dt className="text-[11px] font-medium text-ink-muted">
                                Tim Pelaksana ({assignees.length})
                            </dt>
                            {canManageTeam && onOpenManageTeam && (
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    onClick={onOpenManageTeam}
                                    className="h-6 px-2 text-[11px] font-semibold text-brand hover:text-brand-hover"
                                >
                                    <Pencil className="size-3" aria-hidden="true" />
                                    Ubah Tim
                                </Button>
                            )}
                        </div>
                        {assignees.length === 0 ? (
                            <dd className="mt-1 text-[11px] text-ink-subtle">
                                Belum ditugaskan
                            </dd>
                        ) : (
                            <dd className="mt-2 flex flex-wrap gap-1.5">
                                {assignees.map((assignee) => (
                                    <span
                                        key={assignee.id}
                                        className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-raised py-0.5 pr-2.5 pl-1 text-[11px] font-medium text-ink"
                                    >
                                        <EmployeeAvatar
                                            src={assignee.photo_url}
                                            name={assignee.nama_employee}
                                            size="size-5"
                                            textClass="text-[9px]"
                                        />
                                        <span className="max-w-[160px] truncate">
                                            {assignee.nama_employee}
                                        </span>
                                    </span>
                                ))}
                            </dd>
                        )}
                    </div>
                )}
            </dl>
        </section>
    );
}
