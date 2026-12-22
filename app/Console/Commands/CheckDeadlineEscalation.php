<?php

namespace App\Console\Commands;

use App\Services\WorkOrderEscalationService;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;

#[Signature('app:check-deadline-escalation')]
#[Description('Cek Work Order terlambat dan kirim eskalasi berjenjang (H+3/H+5 otomatis + jenjang dinamis per cabang H+7/H+10/H+12)')]
class CheckDeadlineEscalation extends Command
{
    public function handle(WorkOrderEscalationService $service): int
    {
        $result = $service->processAll();

        if ($result['overdue_count'] === 0) {
            $this->info('Tidak ada Work Order terlambat.');

            return Command::SUCCESS;
        }

        $this->info("Ditemukan {$result['overdue_count']} WO terlambat — {$result['sent_count']} eskalasi terkirim.");

        return Command::SUCCESS;
    }
}
