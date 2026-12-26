import {
    Building2,
    CalendarClock,
    CalendarRange,
    Clock,
    MapPin,
    Pencil,
    Radio,
    ShieldCheck,
    User,
    Users,
    Wrench,
    Zap,
} from 'lucide-react';
import { EmployeeAvatar } from '@/components/employees/employee-display';
import { IncidentTypeBadge } from '@/components/incident-type-badge';
import { Button } from '@/components/ui/button';
import {
    formatCurrency,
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
    picLeader = null,
    targetPositionName = null,
    hasLeaders = false,
    canManageTeam = false,
    onOpenManageTeam,
}: {
    workOrder: WorkOrderDetail;
    requesterDepartmentName?: string | null;
    assignees: EmployeeOption[];
    picLeader?: EmployeeOption | null;
    targetPositionName?: string | null;
    hasLeaders?: boolean;
    canManageTeam?: boolean;
    onOpenManageTeam?: () => void;
}) {
    const liveStatusBadge = (
        state?: EmployeeOption['live_state'],
    ): { label: string; cls: string } | null => {
        switch (state) {
            case 'running':
                return {
                    label: '● Bekerja',
                    cls: 'border-emerald-200 bg-success-subtle text-success dark:border-emerald-500/30',
                };
            case 'paused':
                return {
                    label: '⏸ Jeda',
                    cls: 'border-amber-200 bg-warning-subtle text-warning-ink dark:border-amber-500/30',
                };
            case 'shift_done':
                return {
                    label: '✓ Selesai Shift',
                    cls: 'border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-500/30 dark:bg-indigo-950/50 dark:text-indigo-200',
                };
            case 'accepted':
                return {
                    label: 'Diterima',
                    cls: 'border-blue-200 bg-info-subtle text-info dark:border-blue-500/30',
                };
            case 'finished':
                return {
                    label: 'Selesai',
                    cls: 'border-emerald-200 bg-success-subtle text-success dark:border-emerald-500/30',
                };
            case 'not_started':
                return {
                    label: 'Belum Mulai',
                    cls: 'border-border bg-card text-ink-subtle',
                };
            default:
                return null;
        }
    };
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
            <div className="flex items-center justify-between gap-2 border-b border-border bg-surface-raised/60 px-3.5 py-2">
                <h2 className="text-[11px] font-semibold tracking-wider text-ink-subtle uppercase">
                    Detail &amp; Properti Tiket
                </h2>
            </div>

            <dl className="divide-y divide-border/60 px-3.5 text-xs">
                {/* 1. Unit Tujuan (full-width) */}
                <div className="py-2">
                    <dt className="flex items-center gap-1.5 text-[10.5px] font-medium text-ink-muted">
                        <Building2 className="size-3 text-ink-subtle" aria-hidden="true" />
                        Unit Tujuan
                    </dt>
                    <dd className="mt-0.5 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                        <span className="font-semibold text-ink">{unitName}</span>
                        {unitSub && (
                            <span className="font-mono text-[10px] text-ink-subtle uppercase">
                                {unitSub}
                            </span>
                        )}
                    </dd>
                </div>

                {/* 2. Lokasi / Area & Jenis Pekerjaan (2-col mini-grid) */}
                <div className="grid grid-cols-2 gap-3 py-2">
                    <div className="min-w-0">
                        <dt className="flex items-center gap-1 text-[10.5px] font-medium text-ink-muted">
                            <MapPin className="size-3 shrink-0 text-ink-subtle" aria-hidden="true" />
                            <span className="truncate">Lokasi / Area</span>
                        </dt>
                        <dd className="mt-0.5 font-medium text-ink" title={workOrder.location?.trim() || undefined}>
                            {(() => {
                                const raw = workOrder.location?.trim() || '';
                                const detail = workOrder.location_detail?.trim() || '';
                                if (!raw) return '—';
                                if (detail && raw.includes(' — ')) {
                                    const pathPart = raw.split(' — ')[0];
                                    return (
                                        <span className="block space-y-0.5">
                                            <span className="block leading-snug">{pathPart}</span>
                                            <span className="block text-[10.5px] font-normal leading-snug text-ink-subtle">
                                                {detail}
                                            </span>
                                        </span>
                                    );
                                }
                                return <span className="block truncate">{raw}</span>;
                            })()}
                        </dd>
                    </div>
                    <div className="min-w-0">
                        <dt className="flex items-center gap-1 text-[10.5px] font-medium text-ink-muted">
                            <Wrench className="size-3 shrink-0 text-ink-subtle" aria-hidden="true" />
                            <span className="truncate">Jenis Pekerjaan</span>
                        </dt>
                        <dd className="mt-0.5 truncate font-medium text-ink" title={workTypeLabel}>
                            {workTypeLabel}
                        </dd>
                    </div>
                </div>

                {/* 2b. Klasifikasi Kejadian (hanya tampil bila Insiden / Accident) */}
                {(workOrder.incident_type === 'incident' ||
                    workOrder.incident_type === 'accident') && (
                    <div className="flex items-center justify-between gap-2 py-2">
                        <dt className="text-[10.5px] font-medium text-ink-muted">
                            Klasifikasi Kejadian
                        </dt>
                        <dd className="flex flex-wrap items-center justify-end gap-1.5">
                            <IncidentTypeBadge
                                type={workOrder.incident_type}
                            />
                            {workOrder.incident_type === 'accident' &&
                                workOrder.estimated_loss_amount !== null &&
                                workOrder.estimated_loss_amount !==
                                    undefined && (
                                    <span className="font-mono text-[10.5px] font-semibold text-rose-800 tabular-nums dark:text-rose-200">
                                        {formatCurrency(
                                            workOrder.estimated_loss_amount,
                                        )}
                                    </span>
                                )}
                        </dd>
                    </div>
                )}

                {/* 3. Pemohon & Waktu Dibuat (full-width) */}
                <div className="py-2">
                    <dt className="flex items-center gap-1.5 text-[10.5px] font-medium text-ink-muted">
                        <User className="size-3 text-ink-subtle" aria-hidden="true" />
                        Pemohon
                    </dt>
                    <dd className="mt-0.5 font-medium text-ink">
                        {workOrder.requester?.name ?? '—'}
                        {requesterDepartmentName ? (
                            <span className="font-normal text-ink-muted">
                                {' '}
                                ({requesterDepartmentName})
                            </span>
                        ) : null}
                    </dd>
                    <dd className="mt-0.5 text-[10.5px] text-ink-subtle tabular-nums">
                        Dibuat {formatDateTime(workOrder.created_at)}
                    </dd>
                </div>

                {/* 4. Target Deadline & Personel (2-col mini-grid) */}
                <div className="grid grid-cols-2 gap-3 py-2">
                    <div className="min-w-0">
                        <dt className="flex items-center gap-1 text-[10.5px] font-medium text-ink-muted">
                            <CalendarClock className="size-3 shrink-0 text-ink-subtle" aria-hidden="true" />
                            <span className="truncate">Target Deadline</span>
                        </dt>
                        <dd className="mt-0.5 font-semibold text-ink tabular-nums">
                            {workOrder.deadline_date
                                ? formatDate(workOrder.deadline_date)
                                : 'Belum ditetapkan'}
                        </dd>
                        {(workOrder.extend_count > 0 ||
                            workOrder.scheduled_date ||
                            workOrder.assigned_at) && (
                            <dd className="mt-0.5 space-y-0.5 text-[10.5px] text-ink-subtle tabular-nums">
                                {workOrder.extend_count > 0 && (
                                    <p>Extend {workOrder.extend_count}×</p>
                                )}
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
                    <div className="min-w-0">
                        <dt className="flex items-center gap-1 text-[10.5px] font-medium text-ink-muted">
                            <Users className="size-3 shrink-0 text-ink-subtle" aria-hidden="true" />
                            <span className="truncate">Personel</span>
                        </dt>
                        <dd className="mt-0.5 font-medium text-ink tabular-nums">
                            {workOrder.personnel_count
                                ? `${workOrder.personnel_count} orang`
                                : 'Oleh penerima'}
                        </dd>
                    </div>
                </div>

                {/* 5. Mode Penugasan & Leader Pengawas (conditional, 2-col when both present) */}
                {(() => {
                    const showMode =
                        workOrder.hod_action !== null ||
                        workOrder.dispatch_mode === 'team_pool';
                    const showLeader =
                        picLeader !== null ||
                        (hasLeaders && workOrder.assigned_at !== null);

                    if (!showMode && !showLeader) {
                        return null;
                    }

                    return (
                        <div
                            className={cn(
                                'py-2',
                                showMode && showLeader
                                    ? 'grid grid-cols-2 gap-3'
                                    : '',
                            )}
                        >
                            {showMode && (
                                <div className="min-w-0">
                                    <dt className="text-[10.5px] font-medium text-ink-muted">
                                        Mode Penugasan
                                    </dt>
                                    <dd className="mt-1 flex flex-wrap items-center gap-1">
                                        {workOrder.dispatch_mode ===
                                            'team_pool' && (
                                            <span className="inline-flex items-center gap-1 rounded-sm border border-brand/25 bg-brand-soft px-1.5 py-0.5 text-[10.5px] font-semibold text-brand-deep dark:text-brand-strong">
                                                <Radio
                                                    className="size-3 shrink-0"
                                                    aria-hidden="true"
                                                />
                                                Papan Tim / Shift
                                            </span>
                                        )}
                                        {workOrder.hod_action !== null && (
                                            <span className="inline-flex items-center gap-1 rounded-sm border border-info/25 bg-info-subtle px-1.5 py-0.5 text-[10.5px] font-semibold text-info">
                                                {workOrder.hod_action ===
                                                'schedule' ? (
                                                    <>
                                                        <CalendarRange
                                                            className="size-3 shrink-0"
                                                            aria-hidden="true"
                                                        />
                                                        Dijadwalkan
                                                    </>
                                                ) : (
                                                    <>
                                                        <Zap
                                                            className="size-3 shrink-0"
                                                            aria-hidden="true"
                                                        />
                                                        Eksekusi Langsung
                                                    </>
                                                )}
                                            </span>
                                        )}
                                    </dd>
                                    {targetPositionName && (
                                        <dd className="mt-0.5 truncate text-[10.5px] font-medium text-ink-muted">
                                            Target: {targetPositionName}
                                        </dd>
                                    )}
                                </div>
                            )}

                            {showLeader && (
                                <div className="min-w-0">
                                    <dt className="flex items-center gap-1 text-[10.5px] font-medium text-ink-muted">
                                        <ShieldCheck
                                            className="size-3 shrink-0 text-ink-subtle"
                                            aria-hidden="true"
                                        />
                                        <span className="truncate">
                                            Leader Pengawas
                                        </span>
                                    </dt>
                                    {picLeader ? (
                                        <dd className="mt-1 flex items-center gap-1.5">
                                            <EmployeeAvatar
                                                src={picLeader.photo_url}
                                                name={picLeader.nama_employee}
                                                size="size-4"
                                                textClass="text-[8px]"
                                            />
                                            <span
                                                className="truncate font-semibold text-ink"
                                                title={picLeader.nama_employee}
                                            >
                                                {picLeader.nama_employee}
                                            </span>
                                            <span className="shrink-0 rounded border border-brand/25 bg-brand-soft px-1 py-0.5 text-[9.5px] font-semibold leading-none text-brand-deep dark:text-brand-strong">
                                                PIC
                                            </span>
                                        </dd>
                                    ) : (
                                        <dd className="mt-1 text-[11px] font-medium text-ink-muted">
                                            Semua Leader Unit
                                        </dd>
                                    )}
                                </div>
                            )}
                        </div>
                    );
                })()}

                {/* 6. Tim Pelaksana + Live Status */}
                {showTeamSection && (
                    <div className="py-2">
                        <div className="flex items-center justify-between gap-2">
                            <dt className="text-[10.5px] font-medium text-ink-muted">
                                Tim Pelaksana ({assignees.length})
                            </dt>
                            {canManageTeam && onOpenManageTeam && (
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    onClick={onOpenManageTeam}
                                    className="h-6 px-1.5 text-[10.5px] font-semibold text-brand hover:text-brand-hover"
                                >
                                    <Pencil className="size-3" aria-hidden="true" />
                                    Ubah Tim
                                </Button>
                            )}
                        </div>
                        {assignees.length === 0 ? (
                            <dd className="mt-1 text-[11px] text-ink-subtle">
                                {workOrder.dispatch_mode === 'team_pool'
                                    ? 'Terbuka di Papan Unit (menunggu teknisi ambil)'
                                    : 'Belum ditugaskan'}
                            </dd>
                        ) : (
                            <dd className="mt-1.5 max-h-48 space-y-1 overflow-y-auto pr-0.5">
                                {assignees.map((assignee) => {
                                    const badge = liveStatusBadge(
                                        assignee.live_state,
                                    );
                                    return (
                                        <div
                                            key={assignee.id}
                                            className="flex items-center justify-between gap-2 rounded-md border border-border/80 bg-surface-raised/60 px-2 py-1"
                                        >
                                            <div className="flex min-w-0 items-center gap-1.5">
                                                <EmployeeAvatar
                                                    src={assignee.photo_url}
                                                    name={assignee.nama_employee}
                                                    size="size-5"
                                                    textClass="text-[9px]"
                                                />
                                                <span
                                                    className="truncate text-[11.5px] font-semibold text-ink"
                                                    title={
                                                        assignee.position_name
                                                            ? `${assignee.nama_employee} — ${assignee.position_name}`
                                                            : assignee.nama_employee
                                                    }
                                                >
                                                    {assignee.nama_employee}
                                                </span>
                                            </div>
                                            <div className="flex shrink-0 items-center gap-1">
                                                {assignee.is_banned && (
                                                    <span
                                                        title="Karyawan sudah nonaktif / diblokir di OptiGate"
                                                        className="shrink-0 rounded-sm border border-danger/30 bg-danger-subtle px-1.5 py-0.5 text-[9.5px] font-semibold leading-none whitespace-nowrap text-danger"
                                                    >
                                                        Nonaktif
                                                    </span>
                                                )}
                                                {badge && (
                                                    <span
                                                        className={cn(
                                                            'shrink-0 rounded-sm border px-1.5 py-0.5 text-[9.5px] font-semibold leading-none whitespace-nowrap',
                                                            badge.cls,
                                                        )}
                                                    >
                                                        {badge.label}
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                    );
                                })}
                            </dd>
                        )}
                    </div>
                )}
            </dl>
        </section>
    );
}
