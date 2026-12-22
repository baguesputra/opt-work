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
 * Notifikasi 3 arah saat unit penerima mengalihkan (re-route) WO ke unit lain (4A).
 */
class WorkOrderRerouted extends Notification
{
    use Queueable;

    public function __construct(
        public WorkOrder $workOrder,
        public User $actor,
        public string $fromUnitLabel,
        public string $toUnitLabel,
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
            'type' => 'work_order.rerouted',
            'work_order_id' => $this->workOrder->getKey(),
            'nomor_wo' => $this->workOrder->nomor_wo,
            'title' => $this->workOrder->title,
            'from_unit' => $this->fromUnitLabel,
            'to_unit' => $this->toUnitLabel,
            'actor_name' => $this->actor->name,
            'reason' => $this->reason,
            'message' => sprintf(
                'WO %s ("%s") dialihkan dari %s ke %s oleh %s. Alasan: %s',
                $this->workOrder->nomor_wo,
                $this->workOrder->title,
                $this->fromUnitLabel,
                $this->toUnitLabel,
                $this->actor->name,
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
            'Work Order Dialihkan ke Unit Lain',
            [
                WhatsAppMessage::pair('No. WO', $this->workOrder->nomor_wo.' | '.WhatsAppMessage::limit($this->workOrder->title, 90)),
                WhatsAppMessage::pair('Pengalihan', $this->fromUnitLabel.' -> '.$this->toUnitLabel),
                WhatsAppMessage::pair('Oleh', $this->actor->name),
                WhatsAppMessage::pair('Alasan', WhatsAppMessage::limit($this->reason, 140)),
            ],
            $this->detailUrl($notifiable),
        );
    }

    public function waEvent(): string
    {
        return 'work_order.rerouted';
    }

    private function detailUrl(object $notifiable): string
    {
        return $this->workOrder->urlForRecipient($notifiable instanceof User ? $notifiable : null);
    }
}
