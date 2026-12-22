<?php

namespace App\Notifications;

use App\Channels\WahaWhatsAppChannel;
use App\Models\User;
use App\Models\WorkPlanning;
use App\Support\WhatsAppMessage;
use Illuminate\Bus\Queueable;
use Illuminate\Notifications\Messages\BroadcastMessage;
use Illuminate\Notifications\Notification;

/**
 * Dikirim ke pengaju (HOD) setelah DGM/GM memutuskan Extend Work
 * Schedule — disetujui (jadwal resmi bergeser) atau ditolak.
 */
class WorkScheduleExtendDecided extends Notification
{
    use Queueable;

    public function __construct(
        public WorkPlanning $planning,
        public bool $approved,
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
        $workOrder = $this->planning->workOrder;

        return [
            'type' => 'work_planning.extend_decided',
            'work_planning_id' => $this->planning->getKey(),
            'work_order_id' => $workOrder->getKey(),
            'nomor_wo' => $workOrder->nomor_wo,
            'title' => $workOrder->title,
            'approved' => $this->approved,
            'tgl_jadwal' => $this->planning->tgl_jadwal?->toDateString(),
            'message' => $this->approved
                ? sprintf(
                    'Extend jadwal WO %s disetujui — jadwal baru %s.',
                    $workOrder->nomor_wo,
                    $this->planning->tgl_jadwal?->toDateString() ?? '-',
                )
                : sprintf(
                    'Extend jadwal WO %s ditolak — jadwal tetap %s.',
                    $workOrder->nomor_wo,
                    $this->planning->tgl_jadwal?->toDateString() ?? '-',
                ),
        ];
    }

    public function toBroadcast(object $notifiable): BroadcastMessage
    {
        return new BroadcastMessage($this->toArray($notifiable));
    }

    /**
     * Outbox WhatsApp (ADR-0009: event menyusul bersama fiturnya).
     */
    public function toWhatsApp(object $notifiable): string
    {
        $workOrder = $this->planning->workOrder;

        return WhatsAppMessage::format(
            $this->approved ? 'Perubahan Jadwal WO Disetujui' : 'Perubahan Jadwal WO Ditolak',
            [
                WhatsAppMessage::pair('No. WO', ($workOrder?->nomor_wo ?? '-').' | '.(WhatsAppMessage::limit($workOrder?->title, 90) ?? '-')),
                WhatsAppMessage::pair('Jadwal Berlaku', $this->planning->tgl_jadwal?->toDateString() ?? '-'),
                WhatsAppMessage::pair('Catatan', WhatsAppMessage::limit($this->planning->extend_approval_notes, 140)),
            ],
            $workOrder?->urlForRecipient($notifiable instanceof User ? $notifiable : null),
        );
    }

    public function waEvent(): string
    {
        return 'work_planning.extend_decided';
    }
}
