<?php

namespace App\Services;

use App\Models\User;
use App\Models\WorkOrder;
use App\Models\WorkOrderEvent;
use App\Models\WorkOrderWorkLog;
use App\Models\WorkTimeLog;
use App\WorkOrderJobStatus;
use App\WorkOrderStatus;
use Carbon\CarbonInterface;
use Illuminate\Support\Facades\DB;

/**
 * Timer durasi kerja pelaksana (R16–R18): accept → start → pause/resume →
 * finish. Semua timestamp ditulis server dari request konteks (R17) dan
 * elapsed dihitung dari data tersimpan — aman setelah refresh atau dari
 * perangkat lain.
 *
 * Aturan:
 * - Hanya pelaksana yang tercantum di assigned_employees (R15) — 403 untuk
 *   yang lain, dipaksa di sini bukan cuma UI.
 * - Urutan wajib: terima → mulai → (jeda/lanjut) → selesai. Mulai mengubah
 *   WO ke InProgress (status enum lama yang kini terpakai).
 * - finish dipanggil otomatis oleh WorkOrderService::submit untuk pelaksana
 *   pengaju — menyerahkan hasil berarti mengakhiri timer.
 */
class WorkTimeLogService
{
    /**
     * R16: pelaksana menerima penugasan — timestamp diterima dicatat sekali.
     */
    public function accept(User $actor, WorkOrder $workOrder): WorkTimeLog
    {
        return DB::transaction(function () use ($actor, $workOrder): WorkTimeLog {
            $employeeId = $this->assertAssignee($actor, $workOrder);
            $this->assertExecutable($workOrder);

            $log = $this->firstOrNew($workOrder, $employeeId);

            if ($log->accepted_at !== null) {
                abort(409, 'Work Order ini sudah Anda terima.');
            }

            $log->accepted_at = now();
            $log->save();

            WorkOrderEvent::record($workOrder, $actor, 'accepted', null, null, [
                'employee_id' => $employeeId,
            ]);

            return $log;
        });
    }

    /**
     * Mulai bekerja — WO berpindah ke InProgress (sekali per pelaksana;
     * pelaksana kedua pada WO yang sama tidak mengubah status lagi).
     */
    public function start(User $actor, WorkOrder $workOrder): WorkTimeLog
    {
        return DB::transaction(function () use ($actor, $workOrder): WorkTimeLog {
            $employeeId = $this->assertAssignee($actor, $workOrder);
            $this->assertExecutable($workOrder);

            $log = $this->firstOrNew($workOrder, $employeeId);

            if ($log->accepted_at === null) {
                abort(409, 'Terima Work Order terlebih dahulu sebelum mulai bekerja.');
            }

            if ($log->started_at !== null) {
                abort(409, 'Timer Anda untuk Work Order ini sudah berjalan atau selesai.');
            }

            $log->started_at = now();
            $log->save();

            if ($workOrder->status === WorkOrderStatus::Assigned) {
                $workOrder->update(['status' => WorkOrderStatus::InProgress->value]);
            }

            WorkOrderEvent::record($workOrder, $actor, 'time_started', $workOrder->status->value, WorkOrderStatus::InProgress->value, [
                'employee_id' => $employeeId,
            ]);

            return $log;
        });
    }

    /**
     * Jeda — segmen terbuka dicatat; total jeda tertutup dihitung saat
     * resume (elapsed efektif selalu server-computed, R17).
     */
    public function pause(User $actor, WorkOrder $workOrder): WorkTimeLog
    {
        return DB::transaction(function () use ($actor, $workOrder): WorkTimeLog {
            $employeeId = $this->assertAssignee($actor, $workOrder);
            $this->assertExecutable($workOrder);

            $log = $this->existing($workOrder, $employeeId);

            if ($log->started_at === null || $log->finished_at !== null) {
                abort(409, 'Timer belum berjalan atau sudah selesai.');
            }

            if ($log->paused_at !== null) {
                abort(409, 'Timer sudah dalam keadaan dipause.');
            }

            $log->paused_at = now();
            $log->pause_log = [
                ...($log->pause_log ?? []),
                ['paused_at' => $log->paused_at->toIso8601String()],
            ];
            $log->save();

            WorkOrderEvent::record($workOrder, $actor, 'time_paused', null, null, [
                'employee_id' => $employeeId,
            ]);

            return $log;
        });
    }

    public function resume(User $actor, WorkOrder $workOrder): WorkTimeLog
    {
        return DB::transaction(function () use ($actor, $workOrder): WorkTimeLog {
            $employeeId = $this->assertAssignee($actor, $workOrder);
            $this->assertExecutable($workOrder);

            $log = $this->existing($workOrder, $employeeId);

            if ($log->paused_at === null) {
                abort(409, 'Timer tidak sedang dipause.');
            }

            $pausedAt = $log->paused_at;
            $log->paused_seconds += (int) $pausedAt->diffInSeconds(now());
            $log->paused_at = null;

            $entries = $log->pause_log ?? [];
            $last = count($entries) - 1;

            if ($last >= 0) {
                $entries[$last]['resumed_at'] = now()->toIso8601String();
            }

            $log->pause_log = $entries;
            $log->save();

            WorkOrderEvent::record($workOrder, $actor, 'time_resumed', null, null, [
                'employee_id' => $employeeId,
            ]);

            return $log;
        });
    }

    /**
     * Akhiri timer pelaksana — dipanggil otomatis dari submit (Selesai).
     * Idempoten: baris yang belum ada / sudah selesai diabaikan.
     */
    public function finish(WorkOrder $workOrder, string $employeeId): void
    {
        $log = WorkTimeLog::withoutGlobalScope('tenant')
            ->where('work_order_id', $workOrder->getKey())
            ->where('employee_id', $employeeId)
            ->first();

        if ($log === null || $log->finished_at !== null || $log->started_at === null) {
            return;
        }

        if ($log->paused_at !== null) {
            $log->paused_seconds += (int) $log->paused_at->diffInSeconds(now());

            $entries = $log->pause_log ?? [];
            $last = count($entries) - 1;

            if ($last >= 0 && ! isset($entries[$last]['resumed_at'])) {
                $entries[$last]['resumed_at'] = now()->toIso8601String();
            }

            $log->pause_log = $entries;
            $log->paused_at = null;
        }

        $log->finished_at = now();
        $log->save();
    }

    /**
     * Hentikan seluruh timer aktif pelaksana saat WO diserahkan final atau masuk
     * status Tertunda (On-Hold). Saat masuk On-Hold ($recordHoldLogs = true), sesi
     * berjalan diarsipkan ke WorkOrderWorkLog agar pelaksana bisa mulai shift baru
     * setelah kendala selesai.
     */
    public function finishAllActive(
        WorkOrder $workOrder,
        ?CarbonInterface $endedAt = null,
        bool $recordHoldLogs = false,
        ?User $actor = null,
        ?string $holdReason = null,
    ): void {
        $resolvedEnd = $endedAt ?? now();

        $activeLogs = WorkTimeLog::withoutGlobalScope('tenant')
            ->where('work_order_id', $workOrder->getKey())
            ->whereNotNull('started_at')
            ->whereNull('finished_at')
            ->get();

        foreach ($activeLogs as $log) {
            $elapsedSeconds = $log->elapsedSeconds($resolvedEnd);
            $startedAt = $log->started_at;

            if ($recordHoldLogs) {
                $minutes = max(1, (int) round($elapsedSeconds / 60));
                $summaryText = 'Sesi kerja dijeda otomatis karena kendala'
                    .(filled($holdReason) ? ': '.str((string) $holdReason)->limit(180)->toString() : '.');

                $entry = new WorkOrderWorkLog([
                    'work_order_id' => $workOrder->getKey(),
                    'employee_id' => $log->employee_id,
                    'user_id' => $actor?->getKey(),
                    'work_date' => $resolvedEnd->copy()->timezone(config('app.timezone', 'Asia/Makassar'))->toDateString(),
                    'shift_label' => null,
                    'entry_type' => 'hold_pause',
                    'started_at' => $startedAt,
                    'ended_at' => $resolvedEnd,
                    'duration_minutes' => $minutes,
                    'progress_percent' => $workOrder->progress_percent ?: null,
                    'summary' => $summaryText,
                ]);
                $entry->forceFill([
                    'tenant_id' => $workOrder->target_tenant_id ?: $workOrder->tenant_id,
                ]);
                $entry->save();

                $log->forceFill([
                    'started_at' => null,
                    'paused_at' => null,
                    'paused_seconds' => 0,
                    'pause_log' => null,
                    'finished_at' => null,
                ])->save();
            } else {
                if ($log->paused_at !== null) {
                    $log->paused_seconds += (int) $log->paused_at->diffInSeconds($resolvedEnd);

                    $entries = $log->pause_log ?? [];
                    $last = count($entries) - 1;

                    if ($last >= 0 && ! isset($entries[$last]['resumed_at'])) {
                        $entries[$last]['resumed_at'] = $resolvedEnd->toIso8601String();
                    }

                    $log->pause_log = $entries;
                    $log->paused_at = null;
                }

                $log->finished_at = $resolvedEnd;
                $log->save();
            }
        }
    }

    /**
     * 3A: Catat histori pengerjaan per shift / update progres tanpa menutup WO.
     * Mendukung Mode Timer (Selesai Shift -> arsip sesi & reset timer agar besok/shift
     * lain bisa Mulai Bekerja lagi) maupun Mode Catat Cepat (+ Catat Progres).
     *
     * @param  array<string, mixed>  $data
     * @param  array<int, string>  $photoPaths
     */
    public function recordShiftLog(
        User $actor,
        WorkOrder $workOrder,
        array $data,
        array $photoPaths = [],
        bool $allowTargetHandler = false,
    ): WorkOrderWorkLog {
        return DB::transaction(function () use ($actor, $workOrder, $data, $photoPaths, $allowTargetHandler): WorkOrderWorkLog {
            $employeeId = $actor->employee_id !== null ? (string) $actor->employee_id : '';
            $isAssignee = $employeeId !== '' && in_array($employeeId, $workOrder->assigned_employees ?? [], true);

            if (! $isAssignee && ! $allowTargetHandler && ! $actor->isSuperAdmin()) {
                abort(403, 'Hanya pelaksana yang ditugaskan atau penanggung jawab unit tujuan yang dapat mencatat progres.');
            }

            if (! in_array($workOrder->status, [
                WorkOrderStatus::Assigned,
                WorkOrderStatus::InProgress,
                WorkOrderStatus::Revision,
            ], true)) {
                abort(409, 'Log pengerjaan hanya dapat dicatat saat Work Order aktif dikerjakan (bukan saat tertunda/selesai).');
            }

            $from = $workOrder->status;
            $now = now();

            if ($workOrder->status === WorkOrderStatus::Assigned) {
                $workOrder->status = WorkOrderStatus::InProgress;
                $workOrder->status_pekerjaan = WorkOrderJobStatus::InProgress;
            }

            $activeTimer = $employeeId !== ''
                ? WorkTimeLog::withoutGlobalScope('tenant')
                    ->where('work_order_id', $workOrder->getKey())
                    ->where('employee_id', $employeeId)
                    ->whereNotNull('started_at')
                    ->whereNull('finished_at')
                    ->first()
                : null;

            if ($activeTimer !== null) {
                $elapsedSeconds = $activeTimer->elapsedSeconds($now);
                $durationMinutes = max(1, (int) round($elapsedSeconds / 60));
                $startedAt = $activeTimer->started_at;
                $endedAt = $now;
                $entryType = 'shift_done';

                // Reset timer sesi aktif supaya karyawan sama dapat memulai shift baru keesokan harinya.
                $activeTimer->forceFill([
                    'started_at' => null,
                    'paused_at' => null,
                    'paused_seconds' => 0,
                    'pause_log' => null,
                    'finished_at' => null,
                ])->save();
            } else {
                $durationMinutes = max(0, (int) ($data['duration_minutes'] ?? 0));
                $startedAt = null;
                $endedAt = $now;
                $entryType = 'progress_update';

                if ($isAssignee) {
                    $timerRow = $this->firstOrNew($workOrder, $employeeId);
                    if ($timerRow->accepted_at === null) {
                        $timerRow->accepted_at = $now;
                        $timerRow->save();
                    }
                }
            }

            $progress = isset($data['progress_percent']) && $data['progress_percent'] !== null
                ? max(0, min(100, (int) $data['progress_percent']))
                : null;

            $workDate = isset($data['work_date']) && filled($data['work_date'])
                ? (string) $data['work_date']
                : $now->copy()->timezone(config('app.timezone', 'Asia/Makassar'))->toDateString();

            $workLog = new WorkOrderWorkLog([
                'work_order_id' => $workOrder->getKey(),
                'employee_id' => $employeeId !== '' ? $employeeId : null,
                'user_id' => $actor->getKey(),
                'work_date' => $workDate,
                'shift_label' => filled($data['shift_label'] ?? null) ? (string) $data['shift_label'] : null,
                'entry_type' => $entryType,
                'started_at' => $startedAt,
                'ended_at' => $endedAt,
                'duration_minutes' => $durationMinutes,
                'progress_percent' => $progress,
                'summary' => trim((string) $data['summary']),
                'handover_notes' => filled($data['handover_notes'] ?? null) ? trim((string) $data['handover_notes']) : null,
                'photos' => $photoPaths === [] ? null : $photoPaths,
            ]);
            $workLog->forceFill([
                'tenant_id' => $workOrder->target_tenant_id ?: $workOrder->tenant_id,
            ]);
            $workLog->save();

            if ($progress !== null) {
                $workOrder->progress_percent = $progress;
            }
            $workOrder->save();

            WorkOrderEvent::record(
                $workOrder,
                $actor,
                'work_logged',
                $from->value,
                $workOrder->status->value,
                [
                    'work_log_id' => $workLog->getKey(),
                    'shift_label' => $workLog->shift_label,
                    'entry_type' => $entryType,
                    'duration_minutes' => $durationMinutes,
                    'progress_percent' => $progress,
                    'summary_preview' => str($workLog->summary)->limit(120)->toString(),
                    'has_handover' => filled($workLog->handover_notes),
                ],
            );

            return $workLog;
        });
    }

    /**
     * R15/R17: timer milik pelaksana pada WO itu — dipakai payload detail
     * (Stage 4) dan aksi pause/resume.
     */
    public function logFor(WorkOrder $workOrder, string $employeeId): ?WorkTimeLog
    {
        return WorkTimeLog::withoutGlobalScope('tenant')
            ->where('work_order_id', $workOrder->getKey())
            ->where('employee_id', $employeeId)
            ->first();
    }

    /**
     * 403 bila actor bukan pelaksana tercantum pada WO (R15 — server-side).
     *
     * @return string employee id pelaksana
     */
    private function assertAssignee(User $actor, WorkOrder $workOrder): string
    {
        $employeeId = (string) $actor->employee_id;

        if ($employeeId === ''
            || ! in_array($employeeId, $workOrder->assigned_employees ?? [], true)) {
            abort(403, 'Hanya pelaksana yang ditugaskan pada Work Order ini yang dapat melakukan aksi ini.');
        }

        return $employeeId;
    }

    /**
     * Aksi timer hanya bermakna saat WO sedang dieksekusi.
     */
    private function assertExecutable(WorkOrder $workOrder): void
    {
        if ($workOrder->status === WorkOrderStatus::OnHold) {
            abort(409, 'Work Order sedang tertunda (kendala). Lanjutkan pengerjaan terlebih dahulu.');
        }

        if (! in_array($workOrder->status, [
            WorkOrderStatus::Assigned,
            WorkOrderStatus::InProgress,
            WorkOrderStatus::Revision,
        ], true)) {
            abort(409, 'Work Order tidak dalam tahap eksekusi.');
        }
    }

    private function firstOrNew(WorkOrder $workOrder, string $employeeId): WorkTimeLog
    {
        $log = WorkTimeLog::withoutGlobalScope('tenant')
            ->firstOrNew([
                'work_order_id' => $workOrder->getKey(),
                'employee_id' => $employeeId,
            ]);

        if (! $log->exists) {
            $log->forceFill([
                'tenant_id' => $workOrder->target_tenant_id ?: $workOrder->tenant_id,
            ]);
        }

        return $log;
    }

    private function existing(WorkOrder $workOrder, string $employeeId): WorkTimeLog
    {
        $log = $this->firstOrNew($workOrder, $employeeId);

        if (! $log->exists) {
            abort(409, 'Timer belum dimulai untuk Work Order ini.');
        }

        return $log;
    }
}
