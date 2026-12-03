<?php

namespace App\Jobs;

use App\Models\User;
use App\Services\Gate\GateClient;
use App\Services\Gate\GateEmployeeSyncService;
use Illuminate\Contracts\Queue\ShouldBeUnique;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Log;

class SyncEmployeeFromGateJob implements ShouldQueue, ShouldBeUnique
{
    use Queueable;

    public int $tries = 1;

    public int $timeout = 20;

    public int $uniqueFor = 120;

    public function __construct(
        public int $userId,
        public string $email,
    ) {}

    public function uniqueId(): string
    {
        return 'gate-jit-user-'.$this->userId;
    }

    public function handle(GateClient $gate, GateEmployeeSyncService $employeeSync): void
    {
        $user = User::query()->find($this->userId);
        if (! $user) {
            return;
        }

        if ($user->gate_synced_at && $user->gate_synced_at->gt(now()->subMinutes(15))) {
            return;
        }

        $row = $gate->findUserByEmail($this->email, 3.0);
        if (! $row) {
            return;
        }

        $fallbackTenant = $user->tenant_id ? \App\Models\Tenant::query()->find($user->tenant_id) : null;
        $employee = $employeeSync->syncOneFromGateRow($row, $fallbackTenant);

        if ($employee && $user->employee_id === null) {
            $taken = User::query()
                ->where('employee_id', $employee->getKey())
                ->whereKeyNot($user->getKey())
                ->exists();

            if (! $taken) {
                $user->forceFill(['employee_id' => $employee->getKey()])->save();
            }
        }

        $user->forceFill(['gate_synced_at' => now()])->save();

        Log::info('Gate JIT sync berhasil.', ['user_id' => $user->id, 'email' => $this->email]);
    }

    public function failed(\Throwable $e): void
    {
        Log::warning('Gate JIT sync gagal.', ['user_id' => $this->userId, 'error' => $e->getMessage()]);
    }
}
