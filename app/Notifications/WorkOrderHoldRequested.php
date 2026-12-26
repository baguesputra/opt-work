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
 * Notifikasi ke General Manager / Deputy GM cabang saat pelaksana atau unit
 * mengajukan kendala (On-Hold) yang memerlukan persetujuan pimpinan cabang.
 */
class WorkOrderHoldRequested extends Notification
{
    use Queueable;

    public function __construct(
        public WorkOrder $workOrder,
        public WorkOrderHold $hold,
        public User $actor,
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
            'type' => 'work_order.hold_requested',
            'work_order_id' => $this->workOrder->getKey(),
            'nomor_wo' => $this->workOrder->nomor_wo,
            'title' => $this->workOrder->title,
            'hold_id' => $this->hold->getKey(),
            'category' => $this->hold->category->value,
            'category_label' => $this->hold->category->label(),
            'actor_name' => $this->actor->name,
            'reason' => $this->hold->reason,
            'message' => sprintf(
                '%s mengajukan kendala pada WO %s ("%s") — %s. Menunggu persetujuan General Manager (jam SLA tetap berjalan).',
                $this->actor->name,
                $this->workOrder->nomor_wo,
                $this->workOrder->title,
                $this->hold->category->label(),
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
            'Pengajuan Kendala WO (Perlu Persetujuan GM)',
            [
                WhatsAppMessage::pair('No. WO', $this->workOrder->nomor_wo.' | '.WhatsAppMessage::limit($this->workOrder->title, 90)),
                WhatsAppMessage::joinNonEmpty([
                    'Kategori: '.$this->hold->category->label(),
                    'Pengaju: '.$this->actor->name,
                ], ' | '),
                WhatsAppMessage::pair('Alasan', WhatsAppMessage::limit($this->hold->reason, 140)),
                'SLA tetap berjalan hingga disetujui GM.',
            ],
            $this->workOrder->urlForRecipient($notifiable instanceof User ? $notifiable : null),
        );
    }

    public function waEvent(): string
    {
        return 'work_order.hold_requested';
    }
}
