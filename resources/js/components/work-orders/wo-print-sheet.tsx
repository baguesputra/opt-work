import type { HoldView } from '@/components/work-orders/hold-blocker-panel';
import {
    formatMinutesCompact,
    type ExecutionSummary,
    type WorkLogItem,
} from '@/components/work-orders/shift-work-log-section';
import { statusLabel } from '@/components/status-badge';
import {
    formatCurrency,
    formatDamageType,
    formatDate,
    formatDateTime,
    type EmployeeOption,
    type PlanningView,
    type WorkDataView,
    type WorkOrderDetail,
} from '@/components/work-orders/wo-types';

const CATEGORY_PRINT_LABEL: Record<WorkOrderDetail['category'], string> = {
    normal: 'Normal',
    accident: 'Urgent · Kecelakaan',
    owner: 'Urgent · Owner',
};

/**
 * Surat Perintah Kerja (SPK) — tampilan khusus cetak / Simpan PDF (`hidden print:block`).
 * Dirancang bersih monokrom slate 1-halaman/multi-halaman A4 untuk teknisi & arsip audit.
 */
export function WoPrintSheet({
    workOrder,
    requesterDepartmentName,
    assignees,
    workLogs,
    activeHold,
    holdHistory,
    planning,
    workData,
    executionSummary,
}: {
    workOrder: WorkOrderDetail;
    requesterDepartmentName?: string | null;
    assignees: EmployeeOption[];
    workLogs: WorkLogItem[];
    activeHold?: HoldView | null;
    holdHistory: HoldView[];
    planning: PlanningView | null;
    workData: WorkDataView | null;
    executionSummary?: ExecutionSummary;
}) {
    const allHolds = [
        ...(activeHold ? [activeHold] : []),
        ...holdHistory,
    ];

    const branchHeader =
        workOrder.tenant?.name ??
        workOrder.target_tenant?.name ??
        'OptiWorks Enterprise CMMS';

    const targetUnit =
        (workOrder.is_cross_branch && workOrder.target_tenant?.name
            ? `${workOrder.target_tenant.name} · `
            : '') +
        (workOrder.target_unit_label ??
            workOrder.target_department?.nama_department ??
            '—');

    return (
        <article className="wo-print-sheet hidden bg-white text-slate-900 print:block">
            {/* Kop Surat SPK */}
            <header className="flex items-start justify-between gap-4 border-b-2 border-slate-900 pb-3">
                <div>
                    <p className="text-[11px] font-semibold tracking-wider text-slate-600 uppercase">
                        {branchHeader}
                    </p>
                    <h1 className="mt-0.5 text-lg font-bold tracking-tight text-slate-950">
                        SURAT PERINTAH KERJA (WORK ORDER)
                    </h1>
                    <p className="mt-0.5 text-xs text-slate-600">
                        {workOrder.title}
                    </p>
                </div>
                <div className="shrink-0 text-right">
                    <p className="font-mono text-sm font-bold text-slate-950">
                        {workOrder.nomor_wo}
                    </p>
                    <p className="mt-0.5 text-xs font-semibold text-slate-800">
                        {statusLabel(workOrder.status)} ·{' '}
                        {CATEGORY_PRINT_LABEL[workOrder.category]}
                    </p>
                    <p className="mt-0.5 text-[10px] text-slate-500 tabular-nums">
                        Dicetak {new Date().toLocaleString('id-ID')}
                    </p>
                </div>
            </header>

            {/* Grid Metadata */}
            <section className="mt-4">
                <table className="w-full border-collapse border border-slate-300 text-xs">
                    <tbody>
                        <tr>
                            <th className="w-[18%] border border-slate-300 bg-slate-100 px-2.5 py-1.5 text-left font-semibold text-slate-700">
                                Unit Tujuan
                            </th>
                            <td className="w-[32%] border border-slate-300 px-2.5 py-1.5">
                                {targetUnit}
                            </td>
                            <th className="w-[18%] border border-slate-300 bg-slate-100 px-2.5 py-1.5 text-left font-semibold text-slate-700">
                                Pemohon
                            </th>
                            <td className="w-[32%] border border-slate-300 px-2.5 py-1.5">
                                {workOrder.requester?.name ?? '—'}
                                {requesterDepartmentName
                                    ? ` (${requesterDepartmentName})`
                                    : ''}
                            </td>
                        </tr>
                        <tr>
                            <th className="border border-slate-300 bg-slate-100 px-2.5 py-1.5 text-left font-semibold text-slate-700">
                                Lokasi / Area
                            </th>
                            <td className="border border-slate-300 px-2.5 py-1.5">
                                {workOrder.location?.trim() || '—'}
                            </td>
                            <th className="border border-slate-300 bg-slate-100 px-2.5 py-1.5 text-left font-semibold text-slate-700">
                                Tanggal Dibuat
                            </th>
                            <td className="border border-slate-300 px-2.5 py-1.5 tabular-nums">
                                {formatDateTime(workOrder.created_at)}
                            </td>
                        </tr>
                        <tr>
                            <th className="border border-slate-300 bg-slate-100 px-2.5 py-1.5 text-left font-semibold text-slate-700">
                                Jenis Pekerjaan
                            </th>
                            <td className="border border-slate-300 px-2.5 py-1.5">
                                {workOrder.work_type_label ??
                                    formatDamageType(workOrder.damage_type)}
                            </td>
                            <th className="border border-slate-300 bg-slate-100 px-2.5 py-1.5 text-left font-semibold text-slate-700">
                                Target Deadline
                            </th>
                            <td className="border border-slate-300 px-2.5 py-1.5 tabular-nums">
                                {workOrder.deadline_date
                                    ? `${formatDate(workOrder.deadline_date)} (${workOrder.deadline_label})`
                                    : 'Belum ditetapkan'}
                            </td>
                        </tr>
                        <tr>
                            <th className="border border-slate-300 bg-slate-100 px-2.5 py-1.5 text-left font-semibold text-slate-700">
                                Kebutuhan Personel
                            </th>
                            <td className="border border-slate-300 px-2.5 py-1.5">
                                {workOrder.personnel_count
                                    ? `${workOrder.personnel_count} orang`
                                    : 'Ditentukan penerima WO'}
                            </td>
                            <th className="border border-slate-300 bg-slate-100 px-2.5 py-1.5 text-left font-semibold text-slate-700">
                                Progres Lapangan
                            </th>
                            <td className="border border-slate-300 px-2.5 py-1.5 tabular-nums">
                                {executionSummary?.progress_percent ??
                                    workOrder.progress_percent ??
                                    0}
                                % (
                                {formatMinutesCompact(
                                    executionSummary?.total_logged_minutes ?? 0,
                                )}{' '}
                                · {executionSummary?.total_sessions ?? 0} sesi)
                            </td>
                        </tr>
                        <tr>
                            <th className="border border-slate-300 bg-slate-100 px-2.5 py-1.5 text-left font-semibold text-slate-700">
                                Tim Pelaksana
                            </th>
                            <td
                                colSpan={3}
                                className="border border-slate-300 px-2.5 py-1.5"
                            >
                                {assignees.length > 0
                                    ? assignees
                                          .map((a) =>
                                              a.nik_employee
                                                  ? `${a.nama_employee} (${a.nik_employee})`
                                                  : a.nama_employee,
                                          )
                                          .join(', ')
                                    : 'Belum ditugaskan'}
                            </td>
                        </tr>
                    </tbody>
                </table>
            </section>

            {/* Keterangan Pekerjaan */}
            <section className="wo-print-avoid-break mt-4 rounded border border-slate-300 p-3">
                <h2 className="text-[11px] font-bold tracking-wider text-slate-700 uppercase">
                    Keterangan Pekerjaan
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed whitespace-pre-line text-slate-900">
                    {workOrder.description}
                </p>
            </section>

            {/* Catatan Instruksi / Jadwal / Hasil */}
            {(workOrder.hod_notes ||
                workOrder.assignment_notes ||
                planning ||
                workOrder.result_notes) && (
                <section className="wo-print-avoid-break mt-3 space-y-2 rounded border border-slate-300 p-3 text-xs">
                    {workOrder.hod_notes && (
                        <div>
                            <p className="text-[11px] font-bold text-slate-700 uppercase">
                                Catatan HOD / Penerima Unit
                            </p>
                            <p className="mt-0.5 whitespace-pre-line">
                                {workOrder.hod_notes}
                            </p>
                        </div>
                    )}
                    {workOrder.assignment_notes && (
                        <div>
                            <p className="text-[11px] font-bold text-slate-700 uppercase">
                                Catatan Penugasan
                            </p>
                            <p className="mt-0.5 whitespace-pre-line">
                                {workOrder.assignment_notes}
                            </p>
                        </div>
                    )}
                    {planning && (
                        <div>
                            <p className="text-[11px] font-bold text-slate-700 uppercase">
                                Rincian Jadwal Terencana
                            </p>
                            <p className="mt-0.5 tabular-nums">
                                Tanggal:{' '}
                                {planning.tgl_jadwal
                                    ? formatDate(planning.tgl_jadwal)
                                    : '—'}{' '}
                                · Jam:{' '}
                                {planning.jam_mulai && planning.jam_selesai
                                    ? `${planning.jam_mulai}–${planning.jam_selesai}`
                                    : '—'}{' '}
                                · Durasi: {planning.lama_pekerjaan_hari ?? '—'}{' '}
                                hari · Anggaran:{' '}
                                {planning.budget !== null
                                    ? formatCurrency(planning.budget)
                                    : '—'}
                            </p>
                        </div>
                    )}
                    {workOrder.result_notes && (
                        <div className="border-t border-slate-200 pt-2">
                            <p className="text-[11px] font-bold text-slate-700 uppercase">
                                Ringkasan Hasil Pekerjaan
                            </p>
                            <p className="mt-0.5 whitespace-pre-line">
                                {workOrder.result_notes}
                            </p>
                        </div>
                    )}
                </section>
            )}

            {/* Ringkasan Log Shift */}
            {workLogs.length > 0 && (
                <section className="mt-4">
                    <h2 className="mb-1.5 text-[11px] font-bold tracking-wider text-slate-700 uppercase">
                        Log Shift &amp; Progres Lapangan ({workLogs.length})
                    </h2>
                    <table className="w-full border-collapse border border-slate-300 text-[11px]">
                        <thead>
                            <tr className="bg-slate-100 text-left text-slate-700">
                                <th className="border border-slate-300 px-2 py-1">
                                    Tanggal / Shift
                                </th>
                                <th className="border border-slate-300 px-2 py-1">
                                    Pelaksana
                                </th>
                                <th className="border border-slate-300 px-2 py-1">
                                    Progres
                                </th>
                                <th className="border border-slate-300 px-2 py-1">
                                    Ringkasan &amp; Estafet
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            {workLogs.slice(0, 8).map((log) => (
                                <tr key={log.id} className="align-top">
                                    <td className="border border-slate-300 px-2 py-1 whitespace-nowrap tabular-nums">
                                        {log.work_date
                                            ? formatDate(log.work_date)
                                            : '—'}
                                        {log.shift_label
                                            ? ` (${log.shift_label})`
                                            : ''}
                                    </td>
                                    <td className="border border-slate-300 px-2 py-1">
                                        {log.employee_name}
                                    </td>
                                    <td className="border border-slate-300 px-2 py-1 text-center font-mono tabular-nums">
                                        {log.progress_percent !== null
                                            ? `${log.progress_percent}%`
                                            : '—'}
                                    </td>
                                    <td className="border border-slate-300 px-2 py-1">
                                        <p className="whitespace-pre-line">
                                            {log.summary}
                                        </p>
                                        {log.handover_notes && (
                                            <p className="mt-0.5 text-slate-600">
                                                Estafet: {log.handover_notes}
                                            </p>
                                        )}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </section>
            )}

            {/* Kendala / Hold */}
            {allHolds.length > 0 && (
                <section className="wo-print-avoid-break mt-3">
                    <h2 className="mb-1 text-[11px] font-bold tracking-wider text-slate-700 uppercase">
                        Catatan Kendala / Hold ({allHolds.length})
                    </h2>
                    <ul className="space-y-1 border border-slate-300 p-2.5 text-[11px]">
                        {allHolds.map((h) => (
                            <li key={h.id}>
                                <strong>{h.category_label}</strong>:{' '}
                                {h.reason}
                                {h.material_name
                                    ? ` · Material: ${h.material_name}${h.material_qty ? ` (${h.material_qty})` : ''}`
                                    : ''}
                                {h.eta_date ? ` · ETA ${formatDate(h.eta_date)}` : ''}
                            </li>
                        ))}
                    </ul>
                </section>
            )}

            {/* Analitik Post-Mortem jika ada */}
            {workData && workData.finalized_at && (
                <section className="wo-print-avoid-break mt-3 rounded border border-slate-300 p-3 text-[11px]">
                    <h2 className="text-[11px] font-bold tracking-wider text-slate-700 uppercase">
                        Arsip Penyelesaian &amp; Post-Mortem ({workData.no_kerja})
                    </h2>
                    <p className="mt-1 tabular-nums">
                        Mulai:{' '}
                        {workData.tgl_mulai_aktual
                            ? formatDate(workData.tgl_mulai_aktual)
                            : '—'}{' '}
                        · Selesai:{' '}
                        {workData.tgl_selesai_aktual
                            ? formatDate(workData.tgl_selesai_aktual)
                            : '—'}{' '}
                        · Lead Bersih:{' '}
                        {workData.net_lead_hours ?? workData.jam_pengerjaan ?? '—'}{' '}
                        jam
                    </p>
                    <div className="mt-2 grid grid-cols-2 gap-2">
                        <div>
                            <p className="font-semibold">Prediksi Penyebab</p>
                            <p>{workData.prediksi_penyebab ?? '—'}</p>
                        </div>
                        <div>
                            <p className="font-semibold">Tindakan Diambil</p>
                            <p>{workData.tindakan ?? '—'}</p>
                        </div>
                    </div>
                </section>
            )}

            {/* Blok Tanda Tangan */}
            <footer className="wo-print-avoid-break mt-8 grid grid-cols-3 gap-6 text-center text-xs">
                <div>
                    <p className="font-semibold text-slate-700">Pemohon</p>
                    <div className="mt-14 border-b border-slate-400" />
                    <p className="mt-1 font-medium text-slate-900">
                        {workOrder.requester?.name ?? '___________________'}
                    </p>
                </div>
                <div>
                    <p className="font-semibold text-slate-700">
                        Pelaksana / Teknisi
                    </p>
                    <div className="mt-14 border-b border-slate-400" />
                    <p className="mt-1 font-medium text-slate-900">
                        {assignees[0]?.nama_employee ?? '___________________'}
                    </p>
                </div>
                <div>
                    <p className="font-semibold text-slate-700">
                        HOD / Verifikator
                    </p>
                    <div className="mt-14 border-b border-slate-400" />
                    <p className="mt-1 font-medium text-slate-900">
                        {workData?.pic_lead_name ?? '___________________'}
                    </p>
                </div>
            </footer>
        </article>
    );
}
