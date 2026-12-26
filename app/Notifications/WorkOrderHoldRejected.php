<?php

namespace App\Notifications;

use App\Channels\WahaWhatsAppChannel;
use App\Models\User;
use App\Models\WorkOrder;
use App\Models\WorkOrderHold;
use App\Support\WhatsAppMessage;
use Illuminate\Bus\Queueable;
use Illuminate\Notifications\Messages\BroadcastMessage;
use Illuminate\Notifications\Notification;

/**
 * Notifikasi ke pengaju & penanggung jawab unit saat General Manager menolak
 * pengajuan kendala (On-Hold) sehingga WO wajib dilanjutkan.
 */
class WorkOrderHoldRejected extends Notification
{
    use Queueable;

    public function __construct(
        public WorkOrder $workOrder,
        public WorkOrderHold $hold,
        public User $approver,
        public string $reason,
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
        return [
            'type' => 'work_order.hold_rejected',
            'work_order_id' => $this->workOrder->getKey(),
            'nomor_wo' => $this->workOrder->nomor_wo,
            'title' => $this->workOrder->title,
            'hold_id' => $this->hold->getKey(),
            'approver_name' => $this->approver->name,
            'reason' => $this->reason,
            'message' => sprintf(
                'Pengajuan kendala WO %s ditolak oleh %s: "%s". Pengerjaan dan SLA tetap berjalan.',
                $this->workOrder->nomor_wo,
                $this->approver->name,
                $this->reason,
            ),
        ];
    }

    public function toBroadcast(object $notifiable): BroadcastMessage
    {
        return new BroadcastMessage($this->toArray($notifiable));
    }

    public function toWhatsApp(object $notifiable): string
    {
        return WhatsAppMessage::format(
            'Pengajuan Kendala WO Ditolak',
            [
                WhatsAppMessage::pair('No. WO', $this->workOrder->nomor_wo.' | '.WhatsAppMessage::limit($this->workOrder->title, 90)),
                WhatsAppMessage::pair('Oleh', $this->approver->name),
                WhatsAppMessage::pair('Alasan', WhatsAppMessage::limit($this->reason, 140)),
                'Pengerjaan dan SLA tetap berjalan.',
            ],
            $this->workOrder->urlForRecipient($notifiable instanceof User ? $notifiable : null),
        );
    }

    public function waEvent(): string
    {
        return 'work_order.hold_rejected';
    }
}
