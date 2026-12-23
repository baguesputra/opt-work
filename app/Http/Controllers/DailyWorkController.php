<?php

namespace App\Http\Controllers;

use App\Models\AuditEvent;
use App\Models\DailyWork;
use App\Models\DailyWorkTemplate;
use App\Models\Department;
use App\Models\Employee;
use App\Models\User;
use App\Models\WorkType;
use App\Notifications\DailyWorkAssigned;
use App\Notifications\DailyWorkRejected;
use App\Services\DailyWorkService;
use App\Services\WorkOrderRequestService;
use App\Services\WorkOrderService;
use App\Support\CsvExport;
use App\WorkOrderCategory;
use Carbon\CarbonImmutable;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * FR-5.x Daily Work v2:
 * - Daftar harian karyawan + submit foto bukti/catatan dengan date-lock
 * - Template rutin (per karyawan, multi-karyawan, atau 1 divisi) + tugas ad-hoc
 * - Pantau tim harian (rekap 1 layar lintas divisi/departemen) & antrean
 *   verifikasi / revisi / excuse (cuti/libur/sakit).
 */
class DailyWorkController extends Controller
{
    private const ALL_STATUSES = 'pending,in_progress,submitted,verified,done,rejected,excused';

    public function __construct(
        private readonly DailyWorkService $dailyWorkService,
        private readonly WorkOrderService $workOrderService,
        private readonly WorkOrderRequestService $workOrderRequestService,
    ) {}

    public function index(Request $request): Response
    {
        Gate::authorize('daily-work.read');

        $validated = $request->validate([
            'date' => ['nullable', 'date_format:Y-m-d'],
            'search' => ['nullable', 'string', 'max:255'],
            'status' => ['nullable', 'in:'.self::ALL_STATUSES],
        ]);

        $tz = config('app.timezone', 'Asia/Makassar');
        $now = CarbonImmutable::now($tz);
        $today = $now->startOfDay();
        $date = isset($validated['date'])
            ? CarbonImmutable::parse($validated['date'], $tz)->startOfDay()
            : $today;

        $user = $request->user();
        $employee = $user->employee_id ? Employee::find($user->employee_id) : null;

        if ($employee !== null) {
            $this->dailyWorkService->materializeFor($employee, $date);
        }

        $baseQuery = DailyWork::query()
            ->when(
                $employee !== null,
                fn ($query) => $query->where('employee_id', $employee->getKey()),
                fn ($query) => $query->whereRaw('1 = 0'),
            )
            ->whereBetween('work_date', [$date->startOfDay(), $date->endOfDay()]);

        $allDayRows = (clone $baseQuery)->get(['status', 'source']);
        $daySummary = $this->summarizeRows($allDayRows);

        $dailyWork = (clone $baseQuery)
            ->with(['verifier', 'rejecter', 'excuser', 'escalatedWorkOrder:id,nomor_wo,status'])
            ->when($validated['search'] ?? null, fn ($query, $search) => $query->where('title', 'like', "%{$search}%"))
            ->when($validated['status'] ?? null, function ($query, $status): void {
                if ($status === DailyWork::STATUS_VERIFIED) {
                    $query->whereIn('status', [DailyWork::STATUS_VERIFIED, DailyWork::STATUS_DONE]);
                } else {
                    $query->where('status', $status);
                }
            })
            ->orderBy('created_at')
            ->paginate(20)
            ->withQueryString()
            ->through(fn (DailyWork $work) => $this->workEntry($work));

        $isEditableDate = $date->isSameDay($today)
            || ($date->isSameDay($today->subDay()) && $now->hour < 9);

        $canCreateWo = $user->can('work-order.create');

        return Inertia::render('daily-work/index', [
            'dailyWork' => $dailyWork,
            'daySummary' => $daySummary,
            'date' => $date->toDateString(),
            'today' => $today->toDateString(),
            'is_editable_date' => $employee !== null && $isEditableDate,
            'can_update' => $employee !== null && $user->can('daily-work.update'),
            'can_manage' => $user->can('daily-work.create'),
            'can_verify' => $user->can('daily-work.verify'),
            'can_create_wo' => $canCreateWo,
            'active_departments' => $canCreateWo ? $this->activeDepartmentsPayload() : [],
            'target_branches' => $canCreateWo ? $this->workOrderRequestService->targetBranchesPayload() : [],
            'work_types' => $canCreateWo ? $this->workOrderRequestService->activeWorkTypesPayload() : [],
            'default_target_tenant_id' => tenant()?->getTenantKey(),
            'default_department_id' => $employee?->department_id,
            'default_division_id' => $employee?->division_id,
            'filters' => [
                'search' => $validated['search'] ?? '',
                'status' => $validated['status'] ?? 'all',
            ],
        ]);
    }

    /**
     * Karyawan mencatat Aktivitas Mandiri (self_log) untuk pekerjaan cepat/insidental
     * di luar template rutin — dipisahkan dari skor kepatuhan SOP wajib.
     */
    public function selfLogStore(Request $request): RedirectResponse
    {
        Gate::authorize('daily-work.update');

        $user = $request->user();
        $employee = $user->employee_id ? Employee::find($user->employee_id) : null;
        abort_unless($employee !== null, 403);

        $validated = $request->validate([
            'work_date' => ['nullable', 'date_format:Y-m-d'],
            'title' => ['required', 'string', 'max:255'],
            'location' => ['nullable', 'string', 'max:255'],
            'description' => ['nullable', 'string', 'max:2000'],
            'result_notes' => ['nullable', 'string', 'max:2000'],
            'action' => ['nullable', 'in:in_progress,submit'],
            'attachments' => ['nullable', 'array', 'max:3'],
            'attachments.*' => ['image', 'mimes:jpg,jpeg,png,webp', 'max:4096'],
        ]);

        $tz = config('app.timezone', 'Asia/Makassar');
        $now = CarbonImmutable::now($tz);
        $workDate = isset($validated['work_date'])
            ? CarbonImmutable::parse($validated['work_date'], $tz)->startOfDay()
            : $now->startOfDay();

        $dateProbe = new DailyWork(['work_date' => $workDate]);
        if (! $dateProbe->isEditableDate($now)) {
            throw ValidationException::withMessages([
                'work_date' => 'Aktivitas mandiri hanya dapat dicatat untuk hari ini (atau kemarin sebelum pukul 09:00 WITA).',
            ]);
        }

        $action = (string) ($validated['action'] ?? 'submit');
        $isInProgress = $action === 'in_progress';

        $dailyWork = DailyWork::query()->create([
            'employee_id' => $employee->getKey(),
            'work_date' => $workDate->toDateString(),
            'title' => $validated['title'],
            'location' => $validated['location'] ?? null,
            'description' => $validated['description'] ?? null,
            'result_notes' => $validated['result_notes'] ?? null,
            'require_photo' => false,
            'require_verification' => true,
            'status' => $isInProgress ? DailyWork::STATUS_IN_PROGRESS : DailyWork::STATUS_SUBMITTED,
            'submitted_at' => $isInProgress ? null : $now,
            'done_at' => $isInProgress ? null : $now,
            'source' => DailyWork::SOURCE_SELF_LOG,
            'template_id' => null,
            'created_by' => $user->getKey(),
        ]);

        $paths = [];
        $disk = $this->dailyWorkService->attachmentDisk();
        $directory = 'daily-works/'.$dailyWork->tenant_id.'/'.$dailyWork->getKey();

        foreach ($request->file('attachments', []) as $file) {
            if (count($paths) >= 3) {
                break;
            }
            $stored = Storage::disk($disk)->putFile($directory, $file);
            if ($stored !== false) {
                $paths[] = $stored;
            }
        }

        if ($paths !== []) {
            $dailyWork->update(['attachments' => $paths]);
        }

        return $this->redirectToDate($dailyWork->work_date)
            ->with('flash.toast', [
                'type' => 'success',
                'message' => $isInProgress
                    ? 'Aktivitas mandiri disimpan sebagai Sedang Dikerjakan.'
                    : 'Aktivitas mandiri dicatat dan dikirim ke antrean verifikasi.',
            ]);
    }

    /**
     * Eskalasi temuan Daily Work (rutin / ad-hoc / self_log) menjadi Work Order
     * resmi dengan tautan dua arah dan penyalinan foto bukti.
     */
    public function escalateToWorkOrder(Request $request): RedirectResponse
    {
        Gate::authorize('work-order.create');

        $dailyWork = $this->resolveDailyWorkFromRoute($request);
        $user = $request->user();

        $isAuthorized = $dailyWork->employee_id === $user->employee_id
            || $this->dailyWorkService->canManageEmployee($user, $dailyWork->employee_id);
        abort_unless($isAuthorized, 403);

        if ($dailyWork->status === DailyWork::STATUS_EXCUSED) {
            throw ValidationException::withMessages([
                'status' => 'Tugas yang dikecualikan tidak dapat dieskalasi ke Work Order.',
            ]);
        }

        $validated = $request->validate([
            'title' => ['required', 'string', 'max:255'],
            'description' => ['required', 'string', 'max:5000'],
            'location' => ['nullable', 'string', 'max:255'],
            'target_tenant_id' => ['nullable', 'string', Rule::exists('tenants', 'id')],
            'target_department_id' => ['nullable', 'uuid'],
            'target_division_id' => ['nullable', 'uuid'],
            'category' => ['required', Rule::enum(WorkOrderCategory::class)],
            'work_type_id' => ['nullable', 'uuid', Rule::exists('work_types', 'id')],
            'damage_type' => ['nullable', 'string', 'max:120'],
            'personnel_count' => ['nullable', 'integer', 'min:1', 'max:500'],
            'copy_attachments' => ['nullable', 'boolean'],
        ]);

        [$targetTenant, $targetDepartment, $targetDivision] = $this->workOrderRequestService->resolveAndValidateTarget(
            $validated['target_tenant_id'] ?? null,
            $validated['target_department_id'] ?? null,
            $validated['target_division_id'] ?? null,
        );

        $damageType = $validated['damage_type'] ?? null;
        if (filled($validated['work_type_id'] ?? null)) {
            $workType = WorkType::query()->where('is_active', true)->find($validated['work_type_id']);
            if ($workType === null) {
                throw ValidationException::withMessages([
                    'work_type_id' => 'Jenis pekerjaan yang dipilih tidak aktif.',
                ]);
            }
            if ($workType->is_other && ! filled($damageType)) {
                throw ValidationException::withMessages([
                    'damage_type' => 'Tuliskan rincian jenis pekerjaan saat memilih Lain-lain.',
                ]);
            }
            if (! $workType->is_other) {
                $damageType = null;
            }
        }

        $workOrder = DB::transaction(function () use ($dailyWork, $user, $targetTenant, $targetDepartment, $targetDivision, $damageType, $validated) {
            $locked = DailyWork::query()
                ->whereKey($dailyWork->getKey())
                ->lockForUpdate()
                ->firstOrFail();

            if ($locked->escalated_work_order_id !== null) {
                throw ValidationException::withMessages([
                    'daily_work' => 'Tugas harian ini sudah pernah dieskalasi ke Work Order.',
                ]);
            }

            $copiedAttachments = [];
            $shouldCopy = filter_var($validated['copy_attachments'] ?? true, FILTER_VALIDATE_BOOLEAN);

            if ($shouldCopy && is_array($locked->attachments) && $locked->attachments !== []) {
                $sourceDisk = $this->dailyWorkService->attachmentDisk();
                $targetDisk = $this->dailyWorkService->workOrderAttachmentDisk();

                foreach (array_slice($locked->attachments, 0, 3) as $sourcePath) {
                    if (! is_string($sourcePath) || $sourcePath === '' || ! Storage::disk($sourceDisk)->exists($sourcePath)) {
                        continue;
                    }
                    $ext = pathinfo($sourcePath, PATHINFO_EXTENSION) ?: 'jpg';
                    $destPath = 'work-orders/'.tenant()?->getTenantKey().'/'.Str::uuid().'.'.$ext;
                    $contents = Storage::disk($sourceDisk)->get($sourcePath);
                    if ($contents !== null && Storage::disk($targetDisk)->put($destPath, $contents)) {
                        $copiedAttachments[] = $destPath;
                    }
                }
            }

            $createdWo = $this->workOrderService->create(
                $user,
                $targetDepartment,
                [
                    'title' => $validated['title'],
                    'description' => $validated['description'],
                    'location' => $validated['location'] ?? null,
                    'category' => $validated['category'],
                    'work_type_id' => $validated['work_type_id'] ?? null,
                    'damage_type' => $damageType,
                    'personnel_count' => $validated['personnel_count'] ?? null,
                ],
                $copiedAttachments,
                $targetTenant,
                $targetDivision,
            );

            $now = now();
            $updateAttrs = [
                'escalated_work_order_id' => $createdWo->getKey(),
                'escalated_at' => $now,
                'escalated_by' => $user->getKey(),
            ];

            if (in_array($locked->status, [DailyWork::STATUS_PENDING, DailyWork::STATUS_IN_PROGRESS], true)) {
                $requiresVerification = (bool) $locked->require_verification;
                $updateAttrs['status'] = $requiresVerification ? DailyWork::STATUS_SUBMITTED : DailyWork::STATUS_VERIFIED;
                $updateAttrs['submitted_at'] = $now;
                $updateAttrs['done_at'] = $locked->done_at ?? $now;
                if (! $requiresVerification) {
                    $updateAttrs['verified_at'] = $now;
                }
            }

            $locked->update($updateAttrs);

            return $createdWo;
        });

        return back()->with('flash.toast', [
            'type' => 'success',
            'message' => "Berhasil dieskalasi ke {$workOrder->nomor_wo}.",
        ]);
    }

    public function update(Request $request): RedirectResponse
    {
        Gate::authorize('daily-work.update');

        $dailyWork = $this->resolveDailyWorkFromRoute($request);

        abort_unless($dailyWork->employee_id === $request->user()->employee_id, 403);

        $this->ensureOwnerCanMutate($dailyWork);

        $validated = $request->validate([
            'status' => ['required', 'in:pending,in_progress,done'],
            'location' => ['nullable', 'string', 'max:255'],
            'result_notes' => ['nullable', 'string', 'max:2000'],
        ]);

        $nextLocation = array_key_exists('location', $validated)
            ? $validated['location']
            : $dailyWork->location;

        if ($validated['status'] === 'done') {
            if ($dailyWork->require_photo && empty($dailyWork->attachments)) {
                throw ValidationException::withMessages([
                    'attachments' => 'Foto bukti wajib dilampirkan untuk tugas ini. Gunakan tombol Serahkan Hasil.',
                ]);
            }

            $now = now();
            $requiresVerification = (bool) $dailyWork->require_verification;

            $dailyWork->update([
                'status' => $requiresVerification ? DailyWork::STATUS_SUBMITTED : DailyWork::STATUS_VERIFIED,
                'location' => $nextLocation,
                'result_notes' => $validated['result_notes'] ?? $dailyWork->result_notes,
                'done_at' => $now,
                'submitted_at' => $now,
                'verified_at' => $requiresVerification ? null : $now,
                'verified_by' => null,
                'rejection_reason' => null,
            ]);
        } else {
            $dailyWork->update([
                'status' => $validated['status'],
                'location' => $nextLocation,
                'done_at' => null,
                'submitted_at' => $validated['status'] === DailyWork::STATUS_PENDING ? null : $dailyWork->submitted_at,
            ]);
        }

        return $this->redirectToDate($dailyWork->work_date);
    }

    /**
     * Karyawan menyerahkan hasil Daily Work beserta lokasi, catatan, dan
     * hingga 3 foto bukti. Menuju `submitted` (jika perlu verifikasi) atau
     * langsung `verified` (jika require_verification = false).
     */
    public function submit(Request $request): RedirectResponse
    {
        Gate::authorize('daily-work.update');

        $dailyWork = $this->resolveDailyWorkFromRoute($request);

        abort_unless($dailyWork->employee_id === $request->user()->employee_id, 403);

        $this->ensureOwnerCanMutate($dailyWork);

        $validated = $request->validate([
            'location' => ['nullable', 'string', 'max:255'],
            'result_notes' => ['nullable', 'string', 'max:2000'],
            'attachments' => ['nullable', 'array', 'max:3'],
            'attachments.*' => ['image', 'mimes:jpg,jpeg,png,webp', 'max:4096'],
            'keep_existing' => ['nullable', 'boolean'],
        ]);

        $keepExisting = filter_var($validated['keep_existing'] ?? true, FILTER_VALIDATE_BOOLEAN);
        $paths = $keepExisting && is_array($dailyWork->attachments)
            ? array_values($dailyWork->attachments)
            : [];

        $disk = $this->dailyWorkService->attachmentDisk();
        $directory = 'daily-works/'.$dailyWork->tenant_id.'/'.$dailyWork->getKey();

        foreach ($request->file('attachments', []) as $file) {
            if (count($paths) >= 3) {
                break;
            }

            $stored = Storage::disk($disk)->putFile($directory, $file);
            if ($stored !== false) {
                $paths[] = $stored;
            }
        }

        if ($dailyWork->require_photo && $paths === []) {
            throw ValidationException::withMessages([
                'attachments' => 'Minimal 1 foto bukti wajib diunggah untuk tugas ini.',
            ]);
        }

        $now = now();
        $requiresVerification = (bool) $dailyWork->require_verification;

        $dailyWork->update([
            'status' => $requiresVerification ? DailyWork::STATUS_SUBMITTED : DailyWork::STATUS_VERIFIED,
            'location' => array_key_exists('location', $validated) ? $validated['location'] : $dailyWork->location,
            'result_notes' => $validated['result_notes'] ?? $dailyWork->result_notes,
            'attachments' => $paths,
            'done_at' => $dailyWork->done_at ?? $now,
            'submitted_at' => $now,
            'verified_at' => $requiresVerification ? null : $now,
            'verified_by' => null,
            'rejection_reason' => null,
        ]);

        return $this->redirectToDate($dailyWork->work_date)
            ->with('flash.toast', [
                'type' => 'success',
                'message' => $requiresVerification
                    ? 'Tugas harian diserahkan untuk verifikasi atasan.'
                    : 'Tugas harian selesai dicatat.',
            ]);
    }

    public function verify(Request $request): RedirectResponse
    {
        Gate::authorize('daily-work.verify');

        $dailyWork = $this->resolveDailyWorkFromRoute($request);
        $user = $request->user();

        abort_unless($this->dailyWorkService->canManageEmployee($user, $dailyWork->employee_id), 403);

        if ($dailyWork->status !== DailyWork::STATUS_SUBMITTED) {
            throw ValidationException::withMessages([
                'status' => 'Hanya tugas berstatus Menunggu Verifikasi yang dapat disetujui.',
            ]);
        }

        $validated = $request->validate([
            'verification_notes' => ['nullable', 'string', 'max:1000'],
        ]);

        $now = now();
        $dailyWork->update([
            'status' => DailyWork::STATUS_VERIFIED,
            'verified_by' => $user->getKey(),
            'verified_at' => $now,
            'done_at' => $dailyWork->done_at ?? $now,
            'verification_notes' => $validated['verification_notes'] ?? null,
            'rejection_reason' => null,
        ]);

        return back()->with('flash.toast', [
            'type' => 'success',
            'message' => 'Tugas harian diverifikasi selesai.',
        ]);
    }

    public function reject(Request $request): RedirectResponse
    {
        Gate::authorize('daily-work.verify');

        $dailyWork = $this->resolveDailyWorkFromRoute($request);
        $user = $request->user();

        abort_unless($this->dailyWorkService->canManageEmployee($user, $dailyWork->employee_id), 403);

        if ($dailyWork->status !== DailyWork::STATUS_SUBMITTED) {
            throw ValidationException::withMessages([
                'status' => 'Hanya tugas berstatus Menunggu Verifikasi yang dapat ditolak.',
            ]);
        }

        $validated = $request->validate([
            'rejection_reason' => ['required', 'string', 'max:1000'],
        ]);

        $dailyWork->update([
            'status' => DailyWork::STATUS_REJECTED,
            'rejected_by' => $user->getKey(),
            'rejected_at' => now(),
            'rejection_reason' => $validated['rejection_reason'],
            'rejection_count' => $dailyWork->rejection_count + 1,
        ]);

        $recipient = $dailyWork->employee?->user;
        if ($recipient !== null) {
            $recipient->notify(new DailyWorkRejected($dailyWork->fresh()));
        }

        return back()->with('flash.toast', [
            'type' => 'success',
            'message' => 'Tugas dikembalikan ke karyawan untuk diperbaiki.',
        ]);
    }

    public function bulkVerify(Request $request): RedirectResponse
    {
        Gate::authorize('daily-work.verify');

        $validated = $request->validate([
            'ids' => ['required', 'array', 'min:1', 'max:100'],
            'ids.*' => ['uuid'],
        ]);

        $user = $request->user();
        $managedEmployeeIds = $this->dailyWorkService->managedEmployeeQuery($user)->select('id');

        $updated = DailyWork::query()
            ->whereIn('id', $validated['ids'])
            ->where('status', DailyWork::STATUS_SUBMITTED)
            ->whereIn('employee_id', $managedEmployeeIds)
            ->update([
                'status' => DailyWork::STATUS_VERIFIED,
                'verified_by' => $user->getKey(),
                'verified_at' => now(),
                'rejection_reason' => null,
            ]);

        return back()->with('flash.toast', [
            'type' => 'success',
            'message' => "{$updated} tugas harian berhasil diverifikasi sekaligus.",
        ]);
    }

    public function excuse(Request $request): RedirectResponse
    {
        Gate::authorize('daily-work.verify');

        $dailyWork = $this->resolveDailyWorkFromRoute($request);
        $user = $request->user();

        abort_unless($this->dailyWorkService->canManageEmployee($user, $dailyWork->employee_id), 403);

        if ($dailyWork->isCompleted()) {
            throw ValidationException::withMessages([
                'status' => 'Tugas yang sudah selesai tidak dapat dikecualikan.',
            ]);
        }

        $validated = $request->validate([
            'excuse_reason' => ['required', 'string', 'max:255'],
        ]);

        $dailyWork->update([
            'status' => DailyWork::STATUS_EXCUSED,
            'excused_by' => $user->getKey(),
            'excused_at' => now(),
            'excuse_reason' => $validated['excuse_reason'],
        ]);

        return back()->with('flash.toast', [
            'type' => 'success',
            'message' => 'Tugas ditandai dikecualikan (tidak memotong KPI).',
        ]);
    }

    public function excuseDay(Request $request): RedirectResponse
    {
        Gate::authorize('daily-work.verify');

        $validated = $request->validate([
            'employee_id' => ['required', 'uuid'],
            'work_date' => ['required', 'date_format:Y-m-d'],
            'excuse_reason' => ['required', 'string', 'max:255'],
        ]);

        $user = $request->user();
        $employee = Employee::query()->findOrFail($validated['employee_id']);

        abort_unless($this->dailyWorkService->canManageEmployee($user, $employee->getKey()), 403);

        $tz = config('app.timezone', 'Asia/Makassar');
        $date = CarbonImmutable::parse($validated['work_date'], $tz)->startOfDay();

        $this->dailyWorkService->materializeFor($employee, $date);

        $affected = DailyWork::query()
            ->where('employee_id', $employee->getKey())
            ->whereBetween('work_date', [$date->startOfDay(), $date->endOfDay()])
            ->whereIn('status', [
                DailyWork::STATUS_PENDING,
                DailyWork::STATUS_IN_PROGRESS,
                DailyWork::STATUS_REJECTED,
            ])
            ->update([
                'status' => DailyWork::STATUS_EXCUSED,
                'excused_by' => $user->getKey(),
                'excused_at' => now(),
                'excuse_reason' => $validated['excuse_reason'],
            ]);

        return back()->with('flash.toast', [
            'type' => 'success',
            'message' => "{$affected} tugas {$employee->nama_employee} pada {$date->toDateString()} dikecualikan ({$validated['excuse_reason']}).",
        ]);
    }

    public function attachment(Request $request, string $index)
    {
        Gate::authorize('daily-work.read');

        $dailyWork = $this->resolveDailyWorkFromRoute($request);
        $user = $request->user();

        $isAuthorized = $dailyWork->employee_id === $user->employee_id
            || $this->dailyWorkService->canManageEmployee($user, $dailyWork->employee_id);

        abort_unless($isAuthorized, 403);

        $path = $dailyWork->attachments[(int) $index] ?? null;
        abort_if(! is_string($path) || $path === '', 404);

        $disk = $this->dailyWorkService->attachmentDisk();
        abort_if(! Storage::disk($disk)->exists($path), 404);

        if ($disk === 's3') {
            return redirect(Storage::disk('s3')->url($path));
        }

        return Storage::disk($disk)->response($path);
    }

    /**
     * FR-5.1 — daftar template rutin dalam scope manajerial (Super Admin/GM/DGM/HOD/TL).
     */
    public function templatesIndex(Request $request): Response
    {
        Gate::authorize('daily-work.read');

        $validated = $request->validate([
            'employee_id' => ['nullable', 'uuid'],
            'division_id' => ['nullable', 'uuid'],
            'search' => ['nullable', 'string', 'max:255'],
            'is_active' => ['nullable', 'in:0,1'],
        ]);

        $user = $request->user();

        if (isset($validated['employee_id'])) {
            abort_unless($this->dailyWorkService->canManageEmployee($user, $validated['employee_id']), 403);
        }

        $managedQuery = $this->dailyWorkService->managedEmployeeQuery($user);

        $templates = DailyWorkTemplate::query()
            ->with(['employee.department', 'employee.division'])
            ->whereIn('employee_id', (clone $managedQuery)->select('id'))
            ->when($validated['employee_id'] ?? null, fn ($query, $employeeId) => $query->where('employee_id', $employeeId))
            ->when($validated['division_id'] ?? null, function ($query, $divisionId): void {
                $query->whereHas('employee', fn ($emp) => $emp->where('division_id', $divisionId));
            })
            ->when(isset($validated['is_active']), fn ($query) => $query->where('is_active', (bool) $validated['is_active']))
            ->when($validated['search'] ?? null, fn ($query, $search) => $query->where('title', 'like', "%{$search}%"))
            ->orderByDesc('created_at')
            ->paginate(20)
            ->withQueryString()
            ->through(fn (DailyWorkTemplate $template) => $this->templateEntry($template));

        $employees = (clone $managedQuery)
            ->with(['department', 'division'])
            ->orderBy('nama_employee')
            ->limit(300)
            ->get()
            ->map(fn (Employee $employee) => [
                'id' => $employee->getKey(),
                'nama_employee' => $employee->nama_employee,
                'department_id' => $employee->department_id,
                'department_name' => $employee->department?->nama_department,
                'division_id' => $employee->division_id,
                'division_name' => $employee->division?->nama_division,
            ]);

        $divisions = $employees
            ->filter(fn (array $e) => filled($e['division_id']))
            ->groupBy('division_id')
            ->map(fn (Collection $group, string $divisionId) => [
                'id' => $divisionId,
                'name' => (string) $group->first()['division_name'],
                'employee_count' => $group->count(),
            ])
            ->sortBy('name')
            ->values();

        return Inertia::render('daily-work/templates', [
            'templates' => $templates,
            'employees' => $employees,
            'divisions' => $divisions,
            'filters' => [
                'search' => $validated['search'] ?? '',
                'employee_id' => $validated['employee_id'] ?? 'all',
                'division_id' => $validated['division_id'] ?? 'all',
                'is_active' => $validated['is_active'] ?? 'all',
            ],
        ]);
    }

    /**
     * FR-5.1 — buat template rutin (single employee, multi-employee, atau 1 divisi).
     */
    public function templateStore(Request $request): RedirectResponse
    {
        Gate::authorize('daily-work.create');

        $validated = $request->validate([
            'target_mode' => ['nullable', 'in:single,multiple,division'],
            'employee_id' => ['nullable', 'uuid'],
            'employee_ids' => ['nullable', 'array'],
            'employee_ids.*' => ['uuid'],
            'division_id' => ['nullable', 'uuid'],
            'title' => ['required', 'string', 'max:255'],
            'description' => ['nullable', 'string', 'max:2000'],
            'default_location' => ['nullable', 'string', 'max:255'],
            'weekdays' => ['required', 'array', 'min:1', 'max:7'],
            'weekdays.*' => ['integer', 'between:0,6'],
            'due_time' => ['nullable', 'date_format:H:i'],
            'require_photo' => ['nullable', 'boolean'],
            'require_verification' => ['nullable', 'boolean'],
            'is_active' => ['nullable', 'boolean'],
        ]);

        $user = $request->user();
        $mode = (string) ($validated['target_mode'] ?? 'single');
        $weekdays = array_values(array_unique(array_map('intval', $validated['weekdays'])));

        $targetIds = collect();

        if ($mode === 'division') {
            $divisionId = $validated['division_id'] ?? null;
            if (! filled($divisionId)) {
                throw ValidationException::withMessages(['division_id' => 'Pilih divisi tujuan.']);
            }

            $targetIds = $this->dailyWorkService->managedEmployeeQuery($user)
                ->where('division_id', $divisionId)
                ->pluck('id');

            if ($targetIds->isEmpty()) {
                throw ValidationException::withMessages([
                    'division_id' => 'Tidak ada karyawan aktif dalam scope manajerial pada divisi ini.',
                ]);
            }
        } elseif ($mode === 'multiple') {
            $ids = collect($validated['employee_ids'] ?? [])->filter()->unique()->values();
            if ($ids->isEmpty()) {
                throw ValidationException::withMessages(['employee_ids' => 'Pilih minimal 1 karyawan.']);
            }

            foreach ($ids as $id) {
                abort_unless($this->dailyWorkService->canManageEmployee($user, (string) $id), 403);
            }
            $targetIds = $ids;
        } else {
            $employeeId = $validated['employee_id'] ?? null;
            if (! filled($employeeId)) {
                throw ValidationException::withMessages(['employee_id' => 'Pilih karyawan.']);
            }
            abort_unless($this->dailyWorkService->canManageEmployee($user, (string) $employeeId), 403);
            $targetIds = collect([(string) $employeeId]);
        }

        $isActive = (bool) ($validated['is_active'] ?? true);
        $requirePhoto = (bool) ($validated['require_photo'] ?? false);
        $requireVerification = array_key_exists('require_verification', $validated)
            ? (bool) $validated['require_verification']
            : true;

        DB::transaction(function () use (
            $targetIds,
            $validated,
            $weekdays,
            $isActive,
            $requirePhoto,
            $requireVerification,
            $user
        ): void {
            foreach ($targetIds as $employeeId) {
                DailyWorkTemplate::query()->create([
                    'employee_id' => $employeeId,
                    'title' => $validated['title'],
                    'description' => $validated['description'] ?? null,
                    'default_location' => $validated['default_location'] ?? null,
                    'weekdays' => $weekdays,
                    'due_time' => $validated['due_time'] ?? null,
                    'require_photo' => $requirePhoto,
                    'require_verification' => $requireVerification,
                    'is_active' => $isActive,
                    'created_by' => $user->getKey(),
                ]);
            }
        });

        if ($isActive) {
            $tz = config('app.timezone', 'Asia/Makassar');
            $this->dailyWorkService->materializeForEmployees($targetIds, CarbonImmutable::today($tz));
        }

        $count = $targetIds->count();

        return redirect()
            ->route('daily-work.templates', ['tenant' => tenant()?->code])
            ->with('flash.toast', [
                'type' => 'success',
                'message' => $count > 1
                    ? "Template Daily Work dibuat untuk {$count} karyawan."
                    : 'Template Daily Work dibuat.',
            ]);
    }

    public function templateUpdate(Request $request): RedirectResponse
    {
        Gate::authorize('daily-work.update');

        $template = $this->resolveTemplateFromRoute($request);
        abort_unless($this->dailyWorkService->canManageEmployee($request->user(), $template->employee_id), 403);

        $validated = $request->validate([
            'title' => ['required', 'string', 'max:255'],
            'description' => ['nullable', 'string', 'max:2000'],
            'default_location' => ['nullable', 'string', 'max:255'],
            'weekdays' => ['required', 'array', 'min:1', 'max:7'],
            'weekdays.*' => ['integer', 'between:0,6'],
            'due_time' => ['nullable', 'date_format:H:i'],
            'require_photo' => ['nullable', 'boolean'],
            'require_verification' => ['nullable', 'boolean'],
            'is_active' => ['nullable', 'boolean'],
        ]);

        $template->update([
            'title' => $validated['title'],
            'description' => $validated['description'] ?? null,
            'default_location' => $validated['default_location'] ?? null,
            'weekdays' => array_values(array_unique(array_map('intval', $validated['weekdays']))),
            'due_time' => $validated['due_time'] ?? null,
            'require_photo' => $validated['require_photo'] ?? $template->require_photo,
            'require_verification' => $validated['require_verification'] ?? $template->require_verification,
            'is_active' => $validated['is_active'] ?? $template->is_active,
        ]);

        return redirect()
            ->route('daily-work.templates', ['tenant' => tenant()?->code])
            ->with('flash.toast', ['type' => 'success', 'message' => 'Template Daily Work diperbarui.']);
    }

    public function templateDestroy(Request $request): RedirectResponse
    {
        Gate::authorize('daily-work.delete');

        $template = $this->resolveTemplateFromRoute($request);
        abort_unless($this->dailyWorkService->canManageEmployee($request->user(), $template->employee_id), 403);

        $template->delete();

        return redirect()
            ->route('daily-work.templates', ['tenant' => tenant()?->code])
            ->with('flash.toast', ['type' => 'success', 'message' => 'Template Daily Work dihapus.']);
    }

    /**
     * FR-5.2 — tugas tambahan (ad-hoc) untuk 1 atau banyak karyawan pada tanggal tertentu.
     */
    public function adhocStore(Request $request): RedirectResponse
    {
        Gate::authorize('daily-work.create');

        $validated = $request->validate([
            'employee_id' => ['nullable', 'uuid', 'required_without:employee_ids'],
            'employee_ids' => ['nullable', 'array', 'min:1', 'required_without:employee_id'],
            'employee_ids.*' => ['uuid'],
            'work_date' => ['required', 'date_format:Y-m-d'],
            'title' => ['required', 'string', 'max:255'],
            'description' => ['nullable', 'string', 'max:2000'],
            'location' => ['nullable', 'string', 'max:255'],
            'due_time' => ['nullable', 'date_format:H:i'],
            'require_photo' => ['nullable', 'boolean'],
            'require_verification' => ['nullable', 'boolean'],
        ]);

        $user = $request->user();
        $ids = collect($validated['employee_ids'] ?? []);
        if ($ids->isEmpty() && filled($validated['employee_id'] ?? null)) {
            $ids = collect([(string) $validated['employee_id']]);
        }
        $ids = $ids->filter()->unique()->values();

        foreach ($ids as $id) {
            abort_unless($this->dailyWorkService->canManageEmployee($user, (string) $id), 403);
        }

        $employees = Employee::query()->with('user')->whereIn('id', $ids)->get();
        $requirePhoto = (bool) ($validated['require_photo'] ?? false);
        $requireVerification = array_key_exists('require_verification', $validated)
            ? (bool) $validated['require_verification']
            : true;

        foreach ($employees as $employee) {
            $dailyWork = DailyWork::query()->create([
                'employee_id' => $employee->getKey(),
                'work_date' => $validated['work_date'],
                'title' => $validated['title'],
                'description' => $validated['description'] ?? null,
                'location' => $validated['location'] ?? null,
                'due_time' => $validated['due_time'] ?? null,
                'require_photo' => $requirePhoto,
                'require_verification' => $requireVerification,
                'source' => 'adhoc',
                'created_by' => $user->getKey(),
            ]);

            $recipient = $employee->user;
            if ($recipient === null) {
                Log::warning('Daily Work adhoc assigned to an employee without a linked akun; no in-app notification possible.', [
                    'daily_work_id' => $dailyWork->getKey(),
                    'employee_id' => $employee->getKey(),
                ]);
            } else {
                $recipient->notify(new DailyWorkAssigned($dailyWork));
            }
        }

        if ($employees->count() === 1 && filled($validated['employee_id'] ?? null)) {
            return redirect()
                ->route('daily-work.team', [
                    'tenant' => tenant()?->code,
                    'employee' => $employees->first()->getKey(),
                    'date' => $validated['work_date'],
                ])
                ->with('flash.toast', ['type' => 'success', 'message' => 'Tugas tambahan dikirim ke karyawan.']);
        }

        return redirect()
            ->route('daily-work.team', [
                'tenant' => tenant()?->code,
                'date' => $validated['work_date'],
            ])
            ->with('flash.toast', [
                'type' => 'success',
                'message' => "Tugas tambahan dikirim ke {$employees->count()} karyawan.",
            ]);
    }

    /**
     * Pantau Tim Harian:
     * - Tanpa `?employee=`: Team Hub (rekap progres tim 1 layar + antrean verifikasi)
     * - Dengan `?employee=UUID`: detail tugas harian satu karyawan pada tanggal terpilih.
     */
    public function teamIndex(Request $request): Response
    {
        Gate::authorize('daily-work.read');

        $validated = $request->validate([
            'employee' => ['nullable', 'uuid'],
            'date' => ['nullable', 'date_format:Y-m-d'],
            'tab' => ['nullable', 'in:summary,verification'],
            'department_id' => ['nullable', 'uuid'],
            'division_id' => ['nullable', 'uuid'],
            'search' => ['nullable', 'string', 'max:255'],
            'status' => ['nullable', 'in:'.self::ALL_STATUSES],
            'verification_scope' => ['nullable', 'in:date,all'],
        ]);

        $tz = config('app.timezone', 'Asia/Makassar');
        $today = CarbonImmutable::today($tz);
        $date = isset($validated['date'])
            ? CarbonImmutable::parse($validated['date'], $tz)->startOfDay()
            : $today;

        $user = $request->user();
        $canVerify = $user->can('daily-work.verify');

        if (filled($validated['employee'] ?? null)) {
            $employee = Employee::query()->with(['department', 'division'])->findOrFail($validated['employee']);
            abort_unless($this->dailyWorkService->canManageEmployee($user, $employee->getKey()), 403);

            $this->dailyWorkService->materializeFor($employee, $date);

            $baseQuery = DailyWork::query()
                ->where('employee_id', $employee->getKey())
                ->whereBetween('work_date', [$date->startOfDay(), $date->endOfDay()]);

            $daySummary = $this->summarizeRows((clone $baseQuery)->get(['status', 'source']));

            $dailyWork = (clone $baseQuery)
                ->with(['verifier', 'rejecter', 'excuser', 'escalatedWorkOrder:id,nomor_wo,status'])
                ->when($validated['search'] ?? null, fn ($query, $search) => $query->where('title', 'like', "%{$search}%"))
                ->when($validated['status'] ?? null, function ($query, $status): void {
                    if ($status === DailyWork::STATUS_VERIFIED) {
                        $query->whereIn('status', [DailyWork::STATUS_VERIFIED, DailyWork::STATUS_DONE]);
                    } else {
                        $query->where('status', $status);
                    }
                })
                ->orderBy('created_at')
                ->paginate(20)
                ->withQueryString()
                ->through(fn (DailyWork $work) => $this->workEntry($work));

            $canCreateWo = $user->can('work-order.create');

            return Inertia::render('daily-work/team', [
                'mode' => 'detail',
                'dailyWork' => $dailyWork,
                'daySummary' => $daySummary,
                'employee' => [
                    'id' => $employee->getKey(),
                    'nama_employee' => $employee->nama_employee,
                    'department_id' => $employee->department_id,
                    'department_name' => $employee->department?->nama_department,
                    'division_name' => $employee->division?->nama_division,
                ],
                'date' => $date->toDateString(),
                'today' => $today->toDateString(),
                'can_verify' => $canVerify,
                'can_manage' => $user->can('daily-work.create'),
                'can_create_wo' => $canCreateWo,
                'active_departments' => $canCreateWo ? $this->activeDepartmentsPayload() : [],
                'filters' => [
                    'search' => $validated['search'] ?? '',
                    'status' => $validated['status'] ?? 'all',
                ],
            ]);
        }

        // Team Overview Mode
        $managedBaseQuery = $this->dailyWorkService->managedEmployeeQuery($user);

        $allManagedEmployees = (clone $managedBaseQuery)
            ->with(['department', 'division'])
            ->orderBy('nama_employee')
            ->get(['id', 'nama_employee', 'department_id', 'division_id']);

        $departments = $allManagedEmployees
            ->filter(fn (Employee $emp) => $emp->department_id !== null && $emp->department !== null)
            ->map(fn (Employee $emp) => [
                'id' => $emp->department_id,
                'name' => $emp->department->nama_department,
            ])
            ->unique('id')
            ->sortBy('name')
            ->values();

        $divisions = $allManagedEmployees
            ->when(
                filled($validated['department_id'] ?? null),
                fn (Collection $emps) => $emps->where('department_id', $validated['department_id']),
            )
            ->filter(fn (Employee $emp) => $emp->division_id !== null && $emp->division !== null)
            ->map(fn (Employee $emp) => [
                'id' => $emp->division_id,
                'name' => $emp->division->nama_division,
            ])
            ->unique('id')
            ->sortBy('name')
            ->values();

        $searchLower = mb_strtolower(trim((string) ($validated['search'] ?? '')));
        $filteredEmployees = $allManagedEmployees->filter(function (Employee $emp) use ($validated, $searchLower): bool {
            if (filled($validated['department_id'] ?? null) && $emp->department_id !== $validated['department_id']) {
                return false;
            }
            if (filled($validated['division_id'] ?? null) && $emp->division_id !== $validated['division_id']) {
                return false;
            }
            if ($searchLower !== '' && ! str_contains(mb_strtolower($emp->nama_employee), $searchLower)) {
                return false;
            }

            return true;
        })->values();

        $filteredIds = $filteredEmployees->pluck('id');
        $this->dailyWorkService->materializeForEmployees($filteredIds, $date);

        $rowsByEmployee = $filteredIds->isEmpty()
            ? collect()
            : DailyWork::query()
                ->whereIn('employee_id', $filteredIds)
                ->whereBetween('work_date', [$date->startOfDay(), $date->endOfDay()])
                ->get(['id', 'employee_id', 'status', 'source'])
                ->groupBy('employee_id');

        $employeeSummaries = $filteredEmployees->map(function (Employee $emp) use ($rowsByEmployee): array {
            $rows = $rowsByEmployee->get($emp->getKey(), collect());
            $summary = $this->summarizeRows($rows);

            return [
                'employee_id' => $emp->getKey(),
                'nama_employee' => $emp->nama_employee,
                'department_name' => $emp->department?->nama_department,
                'division_name' => $emp->division?->nama_division,
                ...$summary,
            ];
        })->values();

        $teamTotals = [
            'employees_count' => $filteredEmployees->count(),
            'total' => $employeeSummaries->sum('total'),
            'completed' => $employeeSummaries->sum('completed'),
            'submitted' => $employeeSummaries->sum('submitted'),
            'in_progress' => $employeeSummaries->sum('in_progress'),
            'pending' => $employeeSummaries->sum('pending'),
            'rejected' => $employeeSummaries->sum('rejected'),
            'excused' => $employeeSummaries->sum('excused'),
            'effective_total' => $employeeSummaries->sum('effective_total'),
            'self_log_total' => $employeeSummaries->sum('self_log_total'),
            'self_log_verified' => $employeeSummaries->sum('self_log_verified'),
            'self_log_submitted' => $employeeSummaries->sum('self_log_submitted'),
        ];
        $teamTotals['completion_rate'] = $teamTotals['effective_total'] > 0
            ? (int) round(($teamTotals['completed'] / $teamTotals['effective_total']) * 100)
            : 0;

        $verificationScope = (string) ($validated['verification_scope'] ?? 'all');
        $allManagedIds = $allManagedEmployees->pluck('id');
        $searchTermRaw = trim((string) ($validated['search'] ?? ''));

        $verificationQuery = DailyWork::query()
            ->with(['employee.department', 'employee.division', 'escalatedWorkOrder:id,nomor_wo,status'])
            ->where('status', DailyWork::STATUS_SUBMITTED)
            ->when(
                $allManagedIds->isNotEmpty(),
                fn ($query) => $query->whereIn('employee_id', $allManagedIds),
                fn ($query) => $query->whereRaw('1 = 0'),
            )
            ->when(filled($validated['department_id'] ?? null), function ($query) use ($validated): void {
                $query->whereHas('employee', fn ($emp) => $emp->where('department_id', $validated['department_id']));
            })
            ->when(filled($validated['division_id'] ?? null), function ($query) use ($validated): void {
                $query->whereHas('employee', fn ($emp) => $emp->where('division_id', $validated['division_id']));
            })
            ->when($searchTermRaw !== '', function ($query) use ($searchTermRaw): void {
                $query->where(function ($sub) use ($searchTermRaw): void {
                    $sub->where('title', 'like', "%{$searchTermRaw}%")
                        ->orWhereHas('employee', fn ($emp) => $emp->where('nama_employee', 'like', "%{$searchTermRaw}%"));
                });
            });

        $pendingVerificationAllTotal = (clone $verificationQuery)->count();

        $scopedVerificationQuery = (clone $verificationQuery)
            ->when($verificationScope === 'date', function ($query) use ($date): void {
                $query->whereBetween('work_date', [$date->startOfDay(), $date->endOfDay()]);
            })
            ->orderByDesc('work_date')
            ->orderBy('submitted_at');

        $verificationQueueTotal = (clone $scopedVerificationQuery)->count();
        $verificationQueue = $scopedVerificationQuery
            ->limit(100)
            ->get()
            ->map(fn (DailyWork $work) => $this->verificationEntry($work))
            ->values();

        $canCreateWo = $user->can('work-order.create');

        return Inertia::render('daily-work/team', [
            'mode' => 'overview',
            'tab' => $validated['tab'] ?? 'summary',
            'date' => $date->toDateString(),
            'today' => $today->toDateString(),
            'teamStats' => [
                ...$teamTotals,
                'pending_verifications' => $pendingVerificationAllTotal,
                'verification_queue_total' => $verificationQueueTotal,
            ],
            'employeeSummaries' => $employeeSummaries,
            'verificationQueue' => $verificationQueue,
            'departments' => $departments,
            'divisions' => $divisions,
            'can_verify' => $canVerify,
            'can_manage' => $user->can('daily-work.create'),
            'can_create_wo' => $canCreateWo,
            'active_departments' => $canCreateWo ? $this->activeDepartmentsPayload() : [],
            'filters' => [
                'search' => $validated['search'] ?? '',
                'department_id' => $validated['department_id'] ?? 'all',
                'division_id' => $validated['division_id'] ?? 'all',
                'verification_scope' => $verificationScope,
            ],
        ]);
    }

    /**
     * Ekspor CSV rekap kepatuhan harian tim (UTF-8 BOM) sesuai filter aktif.
     */
    public function teamExport(Request $request): StreamedResponse
    {
        Gate::authorize('daily-work.read');

        $validated = $request->validate([
            'date' => ['nullable', 'date_format:Y-m-d'],
            'department_id' => ['nullable', 'uuid'],
            'division_id' => ['nullable', 'uuid'],
            'search' => ['nullable', 'string', 'max:255'],
        ]);

        $tz = config('app.timezone', 'Asia/Makassar');
        $date = isset($validated['date'])
            ? CarbonImmutable::parse($validated['date'], $tz)->startOfDay()
            : CarbonImmutable::today($tz);

        $user = $request->user();
        $managedBaseQuery = $this->dailyWorkService->managedEmployeeQuery($user);

        $searchLower = mb_strtolower(trim((string) ($validated['search'] ?? '')));
        $filteredEmployees = $managedBaseQuery
            ->with(['department', 'division'])
            ->orderBy('nama_employee')
            ->get(['id', 'nama_employee', 'department_id', 'division_id'])
            ->filter(function (Employee $emp) use ($validated, $searchLower): bool {
                if (filled($validated['department_id'] ?? null) && $emp->department_id !== $validated['department_id']) {
                    return false;
                }
                if (filled($validated['division_id'] ?? null) && $emp->division_id !== $validated['division_id']) {
                    return false;
                }
                if ($searchLower !== '' && ! str_contains(mb_strtolower($emp->nama_employee), $searchLower)) {
                    return false;
                }

                return true;
            })
            ->values();

        $filteredIds = $filteredEmployees->pluck('id');
        $this->dailyWorkService->materializeForEmployees($filteredIds, $date);

        $rowsByEmployee = $filteredIds->isEmpty()
            ? collect()
            : DailyWork::query()
                ->whereIn('employee_id', $filteredIds)
                ->whereBetween('work_date', [$date->startOfDay(), $date->endOfDay()])
                ->get(['id', 'employee_id', 'status', 'source'])
                ->groupBy('employee_id');

        $headers = [
            'Tanggal',
            'Nama Karyawan',
            'Departemen',
            'Divisi',
            'Total SOP',
            'Selesai/Terverifikasi',
            'Menunggu Verifikasi',
            'Sedang Dikerjakan',
            'Belum Dimulai',
            'Perlu Revisi',
            'Dikecualikan',
            'Target Efektif',
            'Kepatuhan (%)',
            'Aktivitas Mandiri (Total)',
            'Aktivitas Mandiri (Terverifikasi)',
        ];

        $dateString = $date->toDateString();
        $rows = $filteredEmployees->map(function (Employee $emp) use ($rowsByEmployee, $dateString): array {
            $summary = $this->summarizeRows($rowsByEmployee->get($emp->getKey(), collect()));

            return [
                $dateString,
                $emp->nama_employee,
                $emp->department?->nama_department,
                $emp->division?->nama_division,
                $summary['total'],
                $summary['completed'],
                $summary['submitted'],
                $summary['in_progress'],
                $summary['pending'],
                $summary['rejected'],
                $summary['excused'],
                $summary['effective_total'],
                $summary['completion_rate'],
                $summary['self_log_total'],
                $summary['self_log_verified'],
            ];
        });

        $tenantCode = tenant()?->code ?? 'semua';

        AuditEvent::recordSystem(
            subjectType: 'report',
            subjectId: 'daily-work-team',
            actor: $user,
            action: 'report.export.daily_work',
            context: [
                'date' => $dateString,
                'rows_count' => $filteredEmployees->count(),
                'filters' => array_filter($validated, fn ($v) => filled($v)),
            ],
        );

        return CsvExport::stream("daily-work-tim-{$tenantCode}-{$dateString}.csv", $headers, $rows);
    }

    public function verificationIndex(Request $request): RedirectResponse
    {
        Gate::authorize('daily-work.read');

        return redirect()->route('daily-work.team', [
            'tenant' => tenant()?->code,
            'tab' => 'verification',
            'date' => $request->query('date'),
        ]);
    }

    private function ensureOwnerCanMutate(DailyWork $dailyWork): void
    {
        if ($dailyWork->isLocked()) {
            throw ValidationException::withMessages([
                'status' => 'Tugas yang sudah diverifikasi atau dikecualikan tidak dapat diubah.',
            ]);
        }

        if (! $dailyWork->isEditableDate()) {
            throw ValidationException::withMessages([
                'work_date' => 'Tugas harian hanya dapat diisi untuk hari ini (atau kemarin sebelum pukul 09:00 WITA).',
            ]);
        }
    }

    private function redirectToDate($workDate): RedirectResponse
    {
        $tz = config('app.timezone', 'Asia/Makassar');
        $today = CarbonImmutable::today($tz);
        $itemDate = CarbonImmutable::instance($workDate)->setTimezone($tz);

        $parameters = ['tenant' => tenant()?->code];
        if (! $itemDate->isSameDay($today)) {
            $parameters['date'] = $itemDate->toDateString();
        }

        return redirect()->route('daily-work.index', $parameters);
    }

    private function resolveDailyWorkFromRoute(Request $request): DailyWork
    {
        return DailyWork::query()
            ->where('id', (string) $request->route('dailyWork'))
            ->firstOrFail();
    }

    private function resolveTemplateFromRoute(Request $request): DailyWorkTemplate
    {
        return DailyWorkTemplate::query()
            ->where('id', (string) $request->route('template'))
            ->firstOrFail();
    }

    /**
     * Ringkasan KPI harian memisahkan tugas wajib (`template`/`adhoc`) dari
     * Aktivitas Mandiri (`self_log`) sehingga catatan mandiri tidak dapat
     * menutupi SOP rutin yang terlewat.
     *
     * @param  Collection<int, DailyWork>  $rows
     * @return array<string, int>
     */
    private function summarizeRows(Collection $rows): array
    {
        $mandatory = $rows->filter(fn (DailyWork $row) => $row->source !== DailyWork::SOURCE_SELF_LOG);
        $selfLogs = $rows->filter(fn (DailyWork $row) => $row->source === DailyWork::SOURCE_SELF_LOG);

        $total = $mandatory->count();
        $completed = $mandatory->whereIn('status', [DailyWork::STATUS_VERIFIED, DailyWork::STATUS_DONE])->count();
        $submitted = $mandatory->where('status', DailyWork::STATUS_SUBMITTED)->count();
        $inProgress = $mandatory->where('status', DailyWork::STATUS_IN_PROGRESS)->count();
        $pending = $mandatory->where('status', DailyWork::STATUS_PENDING)->count();
        $rejected = $mandatory->where('status', DailyWork::STATUS_REJECTED)->count();
        $excused = $mandatory->where('status', DailyWork::STATUS_EXCUSED)->count();
        $effectiveTotal = max(0, $total - $excused);
        $completionRate = $effectiveTotal > 0 ? (int) round(($completed / $effectiveTotal) * 100) : 0;

        return [
            'total' => $total,
            'completed' => $completed,
            'submitted' => $submitted,
            'in_progress' => $inProgress,
            'pending' => $pending,
            'rejected' => $rejected,
            'excused' => $excused,
            'effective_total' => $effectiveTotal,
            'completion_rate' => $completionRate,
            'self_log_total' => $selfLogs->count(),
            'self_log_verified' => $selfLogs->whereIn('status', [DailyWork::STATUS_VERIFIED, DailyWork::STATUS_DONE])->count(),
            'self_log_submitted' => $selfLogs->where('status', DailyWork::STATUS_SUBMITTED)->count(),
            'self_log_in_progress' => $selfLogs->whereIn('status', [DailyWork::STATUS_IN_PROGRESS, DailyWork::STATUS_REJECTED])->count(),
        ];
    }

    /**
     * @return list<array{id: string, nama_department: string}>
     */
    private function activeDepartmentsPayload(): array
    {
        return Department::query()
            ->where('is_active', true)
            ->orderBy('nama_department')
            ->get(['id', 'nama_department'])
            ->map(fn (Department $dept) => [
                'id' => $dept->getKey(),
                'nama_department' => $dept->nama_department,
            ])
            ->values()
            ->all();
    }

    /**
     * @return list<string>
     */
    private function buildAttachmentUrls(DailyWork $work): array
    {
        $tenantCode = tenant()?->code;
        if (! is_array($work->attachments) || ! filled($tenantCode)) {
            return [];
        }

        return collect($work->attachments)
            ->values()
            ->map(fn ($path, int $index) => route('daily-work.attachment', [
                'tenant' => $tenantCode,
                'dailyWork' => $work->getKey(),
                'index' => $index,
            ], false))
            ->all();
    }

    private function formatDueTime(?string $dueTime): ?string
    {
        if (! filled($dueTime)) {
            return null;
        }

        return substr((string) $dueTime, 0, 5);
    }

    private function isSubmittedLate(DailyWork $work): bool
    {
        if (! filled($work->due_time) || $work->submitted_at === null) {
            return false;
        }

        $tz = config('app.timezone', 'Asia/Makassar');
        $dueStr = $work->work_date->toDateString().' '.substr((string) $work->due_time, 0, 5);
        $deadline = CarbonImmutable::parse($dueStr, $tz);

        return CarbonImmutable::instance($work->submitted_at)->setTimezone($tz)->gt($deadline);
    }

    /**
     * @return array<string, mixed>
     */
    private function workEntry(DailyWork $work): array
    {
        return [
            'id' => $work->id,
            'work_date' => $work->work_date->toDateString(),
            'title' => $work->title,
            'description' => $work->description,
            'location' => $work->location,
            'due_time' => $this->formatDueTime($work->due_time),
            'require_photo' => (bool) $work->require_photo,
            'require_verification' => (bool) $work->require_verification,
            'status' => $work->status,
            'done_at' => $work->done_at?->toIso8601String(),
            'result_notes' => $work->result_notes,
            'attachments_urls' => $this->buildAttachmentUrls($work),
            'attachments_count' => is_array($work->attachments) ? count($work->attachments) : 0,
            'submitted_at' => $work->submitted_at?->toIso8601String(),
            'verified_at' => $work->verified_at?->toIso8601String(),
            'verifier_name' => $work->verifier?->name,
            'verification_notes' => $work->verification_notes,
            'rejected_at' => $work->rejected_at?->toIso8601String(),
            'rejecter_name' => $work->rejecter?->name,
            'rejection_reason' => $work->rejection_reason,
            'rejection_count' => (int) $work->rejection_count,
            'excused_at' => $work->excused_at?->toIso8601String(),
            'excuser_name' => $work->excuser?->name,
            'excuse_reason' => $work->excuse_reason,
            'is_late' => $this->isSubmittedLate($work),
            'source' => $work->source,
            'template_id' => $work->template_id,
            'escalated_work_order' => $work->escalatedWorkOrder ? [
                'id' => $work->escalatedWorkOrder->getKey(),
                'nomor_wo' => $work->escalatedWorkOrder->nomor_wo,
                'status' => $work->escalatedWorkOrder->status instanceof \BackedEnum
                    ? $work->escalatedWorkOrder->status->value
                    : (string) $work->escalatedWorkOrder->status,
            ] : null,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function verificationEntry(DailyWork $work): array
    {
        return [
            ...$this->workEntry($work),
            'employee_id' => $work->employee_id,
            'employee_name' => $work->employee?->nama_employee ?? '—',
            'department_id' => $work->employee?->department_id,
            'department_name' => $work->employee?->department?->nama_department,
            'division_name' => $work->employee?->division?->nama_division,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function templateEntry(DailyWorkTemplate $template): array
    {
        return [
            'id' => $template->id,
            'employee_id' => $template->employee_id,
            'employee_name' => $template->employee?->nama_employee,
            'department_name' => $template->employee?->department?->nama_department,
            'division_name' => $template->employee?->division?->nama_division,
            'title' => $template->title,
            'description' => $template->description,
            'default_location' => $template->default_location,
            'weekdays' => $template->weekdays,
            'due_time' => $this->formatDueTime($template->due_time),
            'require_photo' => (bool) $template->require_photo,
            'require_verification' => (bool) $template->require_verification,
            'is_active' => $template->is_active,
        ];
    }
}
