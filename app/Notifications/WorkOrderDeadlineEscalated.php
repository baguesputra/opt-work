<?php

namespace App\Notifications;

use App\Channels\WahaWhatsAppChannel;
use App\Models\User;
use App\Models\WorkOrder;
use App\Support\WhatsAppMessage;
use Illuminate\Bus\Queueable;
use Illuminate\Notifications\Messages\BroadcastMessage;
use Illuminate\Notifications\Notification;

/**
 * Sent when a work order deadline has passed.
 * Structural tiers: H+3 → Team Leader, H+5 → HOD.
 * Configurable tiers per branch: default H+7, H+10, H+12 (or legacy H+6 fallback).
 */
class WorkOrderDeadlineEscalated extends Notification
{
    use Queueable;

    public function __construct(
        public WorkOrder $workOrder,
        public string $level, // 'h3', 'h5', 'h6', 'h7', 'h10', 'h12', ...
        public ?string $ruleLabel = null,
        public ?int $daysLate = null,
    ) {}

    /**
     * @return array<int, string>
     */
    public function via(object $notifiable): array
    {
        return ['database', 'broadcast', WahaWhatsAppChannel::class];
    }

    /**
     * @return array<string, mixed>
     */
    public function toArray(object $notifiable): array
    {
        $levelCode = $this->levelCode();
        $levelLabel = $this->levelLabel();
        $deadline = $this->workOrder->deadline_date?->isoFormat('D MMMM Y');
        $daysSuffix = $this->daysLate !== null ? " (terlambat {$this->daysLate} hari)" : '';

        return [
            'type' => 'work_order.escalated',
            'work_order_id' => $this->workOrder->getKey(),
            'nomor_wo' => $this->workOrder->nomor_wo,
            'title' => $this->workOrder->title,
            'category' => $this->workOrder->category->value,
            'escalation_level' => $this->level,
            'escalation_code' => $levelCode,
            'escalation_target' => $levelLabel,
            'days_late' => $this->daysLate,
            'target_department_id' => $this->workOrder->target_department_id,
            'message' => sprintf(
                'WO %s ("%s") melewati deadline%s — segera tindak lanjuti. Eskalasi ke %s.%s',
                $this->workOrder->nomor_wo,
                $this->workOrder->title,
                $daysSuffix,
                $levelLabel,
                $deadline === null ? '' : ' Deadline: '.$deadline,
            ),
        ];
    }

    public function toBroadcast(object $notifiable): BroadcastMessage
    {
        return new BroadcastMessage($this->toArray($notifiable));
    }

    /**
     * Outbox WhatsApp (ADR-0009): eskalasi keterlambatan berjenjang.
     */
    public function toWhatsApp(object $notifiable): string
    {
        $levelCode = $this->levelCode();
        $levelLabel = $this->levelLabel();
        $deadline = $this->workOrder->deadline_date?->isoFormat('D MMMM Y');

        return WhatsAppMessage::format(
            'Eskalasi Keterlambatan '.$levelCode.' — '.$levelLabel,
            [
                WhatsAppMessage::pair('No. WO', $this->workOrder->nomor_wo.' | '.$this->workOrder->category->label()),
                WhatsAppMessage::pair('Judul', WhatsAppMessage::limit($this->workOrder->title, 100)),
                WhatsAppMessage::pair('Klasifikasi', $this->workOrder->incidentSummaryLabel()),
                WhatsAppMessage::pair('Unit Tujuan', $this->workOrder->targetUnitLabel()),
                WhatsAppMessage::pair(
                    'Status',
                    WhatsAppMessage::joinNonEmpty([
                        $this->daysLate !== null ? "Terlambat {$this->daysLate} hari" : null,
                        $deadline !== null ? "Deadline {$deadline}" : null,
                    ]),
                ),
                'Mohon segera ditindaklanjuti.',
            ],
            $this->workOrder->urlForRecipient($notifiable instanceof User ? $notifiable : null),
        );
    }

    public function waEvent(): string
    {
        return 'work_order.escalated';
    }

    private function levelCode(): string
    {
        if (preg_match('/^h(\d+)$/i', $this->level, $matches) === 1) {
            return 'H+'.$matches[1];
        }

        return strtoupper($this->level);
    }

    private function levelLabel(): string
    {
        if (filled($this->ruleLabel)) {
            return (string) $this->ruleLabel;
        }

        return match ($this->level) {
            'h3' => 'Team Leader',
            'h5' => 'HOD',
            'h6' => 'DGM/GM',
            default => 'Eskalasi',
        };
    }
}
