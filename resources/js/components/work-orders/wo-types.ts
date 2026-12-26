import type { InertiaConfig } from '@inertiajs/core';
import type { IncidentType } from '@/components/incident-type-badge';
import type { WoStatus } from '@/components/status-badge';
import type { MergeCandidate } from '@/components/work-orders/consolidate-work-order-form';
import type {
    HoldView,
    PurchasingDeptOption,
} from '@/components/work-orders/hold-blocker-panel';
import type { CurrentLocationNode } from '@/components/work-orders/location-picker';
import type {
    ExecutionSummary,
    WorkLogItem,
} from '@/components/work-orders/shift-work-log-section';
import type {
    TargetBranchOption,
    WorkTypeOption,
} from '@/components/work-orders/work-order-target-fields';

export type DeadlineState = 'on_track' | 'due_soon' | 'overdue' | 'escalated';

export type WorkOrderDetail = {
    id: string;
    nomor_wo: string;
    title: string;
    description: string;
    category: 'normal' | 'accident' | 'owner';
    incident_type?: IncidentType;
    loss_impact_type?: string | null;
    estimated_loss_amount?: number | null;
    loss_impact_notes?: string | null;
    status: WoStatus;
    priority?: 'low' | 'medium' | 'high' | string | null;
    work_type_id?: string | null;
    work_type_label?: string | null;
    damage_type?: string | null;
    personnel_count?: number | null;
    requested_schedule_date: string | null;
    location: string | null;
    location_id?: string | null;
    location_detail?: string | null;
    target_tenant_id?: string;
    target_department_id: string | null;
    target_division_id?: string | null;
    target_unit_label?: string | null;
    is_cross_branch?: boolean;
    hod_action: 'execute_immediately' | 'immediate' | 'schedule' | null;
    dispatch_mode?: 'specific' | 'team_pool';
    target_position_id?: string | null;
    scheduled_date: string | null;
    assigned_at: string | null;
    hod_notes: string | null;
    assigned_employees: string[] | null;
    pic_leader_employee_id?: string | null;
    assignment_notes: string | null;
    awaiting_shift_handover?: boolean;
    handover_next_shift?: string | null;
    deadline_date: string | null;
    deadline_state: DeadlineState;
    deadline_label: string;
    extend_count: number;
    extend_reason: string | null;
    extended_at: string | null;
    request_rejection_reason: string | null;
    attachments: string[] | null;
    result_notes: string | null;
    result_attachments: string[] | null;
    progress_percent?: number;
    total_hold_minutes?: number;
    requester: { name: string } | null;
    tenant?: { id: string; code: string; name: string } | null;
    target_tenant?: { id: string; code: string; name: string } | null;
    target_department: {
        kode_department?: string | null;
        nama_department: string | null;
    } | null;
    target_division?: {
        kode_division?: string | null;
        nama_division: string | null;
    } | null;
    created_at: string;
};

export type PositionOption = {
    id: string;
    nama_position: string;
    employees_count: number;
};

export type EmployeeOption = {
    id: string;
    nama_employee: string;
    nik_employee?: string | null;
    photo_url?: string | null;
    division_id?: string | null;
    division_name?: string | null;
    position_name?: string | null;
    is_leader?: boolean;
    in_target_division?: boolean;
    live_state?: 'not_started' | 'accepted' | 'running' | 'paused' | 'shift_done' | 'finished';
    elapsed_seconds?: number;
    last_shift_label?: string | null;
    last_progress_percent?: number | null;
    is_banned?: boolean;
    banned_at?: string | null;
};

export type WoEvent = {
    id: string;
    action: string;
    from_status: string | null;
    to_status: string | null;
    meta: Record<string, unknown> | null;
    user_name: string | null;
    created_at: string;
};

export type ExtendRequestView = {
    id: string;
    days: number;
    reason: string;
    status: 'pending_team_leader' | 'pending_hod' | 'approved' | 'rejected';
    requester_name: string | null;
    created_at: string;
};

export type PlanningView = {
    id: string;
    tgl_jadwal: string | null;
    original_tgl_jadwal: string | null;
    proposed_tgl_jadwal: string | null;
    jam_mulai: string | null;
    jam_selesai: string | null;
    jenis_pekerjaan: string | null;
    lama_pekerjaan_hari: number | null;
    budget: number | null;
    status_jadwal: 'planned' | 'pending_extend_approval' | 'rescheduled';
    catatan: string | null;
    extend_count: number;
    extend_reason: string | null;
    requester_name: string | null;
    pending: boolean;
};

export type WorkDataView = {
    id: string;
    no_kerja: string;
    tgl_mulai_aktual: string | null;
    tgl_selesai_aktual: string | null;
    jam_pengerjaan: string | null;
    active_man_hours?: string | null;
    on_hold_hours?: string | null;
    net_lead_hours?: string | null;
    prediksi_penyebab: string | null;
    tindakan: string | null;
    hasil_kesimpulan: string | null;
    saran_solusi: string | null;
    finalized_at: string | null;
    pic_lead_name: string | null;
    pekerja: { id: string; nama_employee: string; role_pekerja: string }[];
};

export type ShowPageProps = InertiaConfig['sharedPageProps'] & {
    flash?: { success?: string | null; error?: string | null };
    workOrder: WorkOrderDetail;
    current_location_node?: CurrentLocationNode | null;
    requester_department_name?: string | null;
    employees: EmployeeOption[];
    assignees: EmployeeOption[];
    events: WoEvent[];
    extend_requests: ExtendRequestView[];
    can_request_extend: boolean;
    can_decide_extend: boolean;
    planning: PlanningView | null;
    work_data: WorkDataView | null;
    can_finalize_post_mortem: boolean;
    can_update_planning: boolean;
    can_decide_schedule: boolean;
    can_decide_request: boolean;
    can_cancel_request: boolean;
    can_edit_request: boolean;
    can_resubmit_request: boolean;
    can_cancel_duplicate: boolean;
    is_requester: boolean;
    duplicate_candidates: MergeCandidate[];
    departments: { id: string; nama_department: string | null }[];
    targetBranches?: TargetBranchOption[];
    workTypes?: WorkTypeOption[];
    can_handle_target?: boolean;
    can_assign_target?: boolean;
    can_review_target?: boolean;
    can_verify_target?: boolean;
    can_consolidate?: boolean;
    reroute_state?: {
        allowed: boolean;
        locked_by_limit: boolean;
        count: number;
        max: number;
    };
    merged_into?: {
        id: string;
        nomor_wo: string;
        title: string;
        status: WoStatus;
        is_closed?: boolean;
        closed_at?: string | null;
        resolution_summary?: string | null;
        target_unit_label?: string | null;
        target_tenant_name?: string | null;
        merged_at?: string | null;
        merged_by_name?: string | null;
        merge_notes?: string | null;
    } | null;
    merged_requests?: {
        id: string;
        nomor_wo: string;
        title: string;
        description: string;
        requester_name?: string | null;
        merged_at?: string | null;
        merge_notes?: string | null;
    }[];
    related_work_orders?: {
        id: string;
        nomor_wo: string;
        title: string;
        status: WoStatus;
        target_unit_label?: string | null;
        target_tenant_name?: string | null;
        is_cross_branch?: boolean;
        is_parent?: boolean;
    }[];
    is_assignee: boolean;
    my_time_log: {
        state: 'not_started' | 'accepted' | 'running' | 'paused' | 'finished';
        elapsed_seconds: number;
        accepted_at: string | null;
        started_at: string | null;
        finished_at: string | null;
    } | null;
    can_accept_time: boolean;
    can_start_time: boolean;
    can_pause_time: boolean;
    can_resume_time: boolean;
    can_log_work?: boolean;
    can_place_hold?: boolean;
    can_decide_hold?: boolean;
    can_cancel_pending_hold?: boolean;
    can_resume_hold?: boolean;
    can_manage_team?: boolean;
    can_submit_result?: boolean;
    work_logs?: WorkLogItem[];
    active_hold?: HoldView | null;
    pending_hold?: HoldView | null;
    hold_history?: HoldView[];
    execution_summary?: ExecutionSummary;
    purchasing_departments?: PurchasingDeptOption[];
    pic_leader?: EmployeeOption | null;
    leader_candidates?: EmployeeOption[];
    target_default_dispatch_mode?: 'specific' | 'team_pool';
    target_positions?: PositionOption[];
    target_position_name?: string | null;
    can_claim_pool?: boolean;
    can_join_pool?: boolean;
    can_take_handover?: boolean;
    pool_matches_position?: boolean;
    shift_handover?: {
        awaiting: boolean;
        requested_at: string | null;
        next_shift_label: string | null;
        notes: string | null;
        from_employee_name: string | null;
        from_employee_photo: string | null;
    };
    source_daily_work?: {
        id: string;
        title: string;
        work_date: string;
        source: string;
        employee_id: string;
        employee_name: string | null;
    } | null;
};

export const DAMAGE_LABELS: Record<string, string> = {
    perabotan: 'Perabotan',
    elektris: 'Elektris',
    bangunan: 'Bangunan',
    transportasi: 'Transportasi',
    it_jaringan: 'IT / Jaringan',
};

export const actionLabel: Record<string, string> = {
    created: 'Work Order dibuat',
    escalated: 'Eskalasi keterlambatan terkirim',
    request_approved: 'Disetujui atasan — diteruskan ke unit tujuan',
    request_rejected: 'Ditolak atasan',
    request_updated: 'Revisi permintaan oleh pemohon',
    resubmitted: 'Diajukan ulang oleh pemohon',
    split_created: 'Dibuat sebagai WO Terkait (Multi-Unit Split)',
    split_spawned: 'Atasan menambahkan unit tujuan tambahan (Auto-Split)',
    merged_into: 'Dikonsolidasikan ke WO Induk',
    request_consolidated: 'Permintaan duplikat digabungkan ke WO ini',
    rerouted: 'Dialihkan ke unit tujuan lain',
    cancelled: 'Work Order dibatalkan',
    accepted: 'Pelaksana menerima penugasan',
    time_started: 'Pelaksana mulai bekerja',
    time_paused: 'Timer dijeda',
    time_resumed: 'Timer dilanjutkan',
    work_logged: 'Progres / histori shift dicatat',
    placed_on_hold: 'WO ditandai tertunda (kendala)',
    resumed_from_hold: 'Pengerjaan dilanjutkan dari status tertunda',
    reviewed: 'Keputusan penerimaan unit tujuan',
    dispatched_to_leader: 'Diteruskan ke Leader Pengawas untuk pembagian shift',
    opened_to_pool: 'Dibuka ke Papan Tim / Shift (Open Pool)',
    pool_claimed: 'Diambil teknisi dari Papan Unit',
    pool_joined: 'Teknisi bergabung membantu dari Papan Unit',
    shift_handover_claimed: 'Estafet shift diambil teknisi berikutnya',
    assigned: 'Penugasan pelaksana',
    shift_handed_over: 'Estafet dilanjutkan ke tim shift berikutnya',
    submitted: 'Hasil diserahkan',
    verified: 'Hasil terverifikasi — WO ditutup',
    rejected: 'Hasil dikembalikan untuk revisi',
    extend_requested: 'Pengajuan extend deadline',
    extend_tl_approved: 'Team Leader menyetujui extend',
    extend_approved: 'Extend disetujui — deadline bergeser',
    extend_rejected: 'Pengajuan extend ditolak',
    schedule_extend_requested: 'Pengajuan extend jadwal',
    schedule_extended: 'Extend jadwal disetujui DGM/GM — jadwal bergeser',
    schedule_extend_rejected: 'Extend jadwal ditolak DGM/GM',
    post_mortem_finalized: 'Analitik Post-Mortem difinalisasi & dikunci',
};

export const formatDate = (value: string): string =>
    new Date(value).toLocaleDateString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
    });

export const formatDateTime = (value: string): string =>
    new Date(value).toLocaleString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    });

export const formatCurrency = (amount: number): string =>
    new Intl.NumberFormat('id-ID', {
        style: 'currency',
        currency: 'IDR',
        maximumFractionDigits: 0,
    }).format(amount);

export const formatDamageType = (value: string | null | undefined): string => {
    if (!value) return '—';
    return DAMAGE_LABELS[value] ?? value.replaceAll('_', ' ');
};
