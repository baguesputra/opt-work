<?php

namespace App\Services;

use App\Models\DailyWork;
use App\Models\DailyWorkTemplate;
use App\Models\Department;
use App\Models\Employee;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\QueryException;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

/**
 * FR-5.x Daily Work Service:
 * - Resolusi scope manajerial tim lintas role (Super Admin/GM/DGM/Admin, HOD, TL)
 * - Materialisasi template aktif per tanggal (scheduler & on-view anti-future)
 * - Resolusi disk lampiran foto yang aman untuk local maupun S3 produksi.
 */
class DailyWorkService
{
    public function hasBranchOversight(User $user): bool
    {
        return $user->isSuperAdmin()
            || $user->hasAnyRole(['admin_tenant', 'general_manager', 'deputy_general_manager', 'viewer']);
    }

    /**
     * Query karyawan aktif (tidak diblokir) dalam scope manajerial user di tenant aktif.
     */
    public function managedEmployeeQuery(User $user): Builder
    {
        if ($this->hasBranchOversight($user)) {
            return Employee::query()->whereNull('banned_at');
        }

        $departmentIds = Department::query()
            ->where(function (Builder $query) use ($user): void {
                $query->where('hod_user_id', $user->getKey())
                    ->orWhere('manager_user_id', $user->getKey());

                if ($user->employee_id !== null) {
                    $query->orWhere('hod_employee_id', $user->employee_id);
                }
            })
            ->pluck('id');

        if ($departmentIds->isNotEmpty()) {
            return Employee::query()
                ->whereNull('banned_at')
                ->whereIn('department_id', $departmentIds);
        }

        if ($user->hasRole('team_leader') && $user->employee_id !== null) {
            $leader = Employee::query()
                ->whereKey($user->employee_id)
                ->first(['id', 'department_id', 'division_id']);

            if ($leader?->division_id !== null) {
                return Employee::query()
                    ->whereNull('banned_at')
                    ->where('department_id', $leader->department_id)
                    ->where('division_id', $leader->division_id);
            }

            if ($leader?->department_id !== null) {
                return Employee::query()
                    ->whereNull('banned_at')
                    ->where('department_id', $leader->department_id);
            }
        }

        return Employee::query()->whereRaw('1 = 0');
    }

    public function canManageEmployee(User $user, ?string $employeeId): bool
    {
        if ($employeeId === null || $employeeId === '') {
            return false;
        }

        return $this->managedEmployeeQuery($user)->whereKey($employeeId)->exists();
    }

    /**
     * Materialize instance harian untuk satu karyawan pada satu tanggal.
     * Idempoten: kolom progres tidak pernah ditimpa. Tanggal masa depan diblokir
     * kecuali $allowFuture = true.
     */
    public function materializeFor(Employee $employee, CarbonImmutable $date, bool $allowFuture = false): int
    {
        return $this->materializeForEmployees(collect([$employee->getKey()]), $date, $allowFuture);
    }

    /**
     * Materialize batch untuk banyak karyawan dalam satu query cek eksistensi (tanpa N+1).
     *
     * @param  Collection<int, string>  $employeeIds
     */
    public function materializeForEmployees(Collection $employeeIds, CarbonImmutable $date, bool $allowFuture = false): int
    {
        $ids = $employeeIds->filter()->unique()->values();
        if ($ids->isEmpty()) {
            return 0;
        }

        $tz = config('app.timezone', 'Asia/Makassar');
        $targetDay = $date->setTimezone($tz)->startOfDay();
        $today = CarbonImmutable::today($tz)->startOfDay();

        if (! $allowFuture && $targetDay->gt($today)) {
            return 0;
        }

        $weekday = $targetDay->dayOfWeek;

        $matchingTemplates = DailyWorkTemplate::query()
            ->whereIn('employee_id', $ids)
            ->where('is_active', true)
            ->get()
            ->filter(fn (DailyWorkTemplate $tpl) => is_array($tpl->weekdays) && in_array($weekday, $tpl->weekdays, true))
            ->values();

        if ($matchingTemplates->isEmpty()) {
            return 0;
        }

        $existingTemplateIds = DailyWork::query()
            ->whereIn('template_id', $matchingTemplates->modelKeys())
            ->whereBetween('work_date', [$targetDay->startOfDay(), $targetDay->endOfDay()])
            ->pluck('template_id')
            ->filter()
            ->flip();

        $toCreate = $matchingTemplates->reject(
            fn (DailyWorkTemplate $tpl) => isset($existingTemplateIds[$tpl->getKey()])
        );

        if ($toCreate->isEmpty()) {
            return 0;
        }

        $created = 0;

        DB::transaction(function () use ($toCreate, $targetDay, &$created): void {
            foreach ($toCreate as $template) {
                try {
                    $instance = DailyWork::query()->firstOrCreate(
                        [
                            'template_id' => $template->getKey(),
                            'work_date' => $targetDay,
                        ],
                        [
                            'employee_id' => $template->employee_id,
                            'title' => $template->title,
                            'description' => $template->description,
                            'location' => $template->default_location,
                            'due_time' => $template->due_time,
                            'require_photo' => (bool) $template->require_photo,
                            'require_verification' => (bool) $template->require_verification,
                            'source' => 'template',
                            'created_by' => $template->created_by,
                        ],
                    );

                    if ($instance->wasRecentlyCreated) {
                        $created++;
                    }
                } catch (QueryException $exception) {
                    $sqlState = (string) ($exception->errorInfo[0] ?? '');
                    if ($sqlState !== '23000') {
                        throw $exception;
                    }
                }
            }
        });

        return $created;
    }

    public function materializeForTenant(CarbonImmutable $date): int
    {
        $employeeIds = Employee::query()
            ->whereNull('banned_at')
            ->pluck('id');

        return $this->materializeForEmployees($employeeIds, $date, allowFuture: false);
    }

    public function attachmentDisk(): string
    {
        $defaultDisk = (string) config('filesystems.default', 'local');

        if ($defaultDisk === 's3') {
            return filled(config('filesystems.disks.s3.bucket')) ? 's3' : 'local';
        }

        return $defaultDisk;
    }

    /**
     * Resolve disk untuk lampiran Work Order (produksi S3, Storage::fake('s3')
     * di test, atau fallback ke disk lokal saat bucket S3 belum dikonfigurasi).
     */
    public function workOrderAttachmentDisk(): string
    {
        if (filled(config('filesystems.disks.s3.bucket'))) {
            return 's3';
        }

        $s3RuntimeConfig = Storage::disk('s3')->getConfig();
        if (isset($s3RuntimeConfig['root']) && ($s3RuntimeConfig['driver'] ?? null) !== 's3') {
            return 's3';
        }

        return $this->attachmentDisk();
    }
}
