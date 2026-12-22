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
 * Notifikasi otomatis saat WO Prasyarat (milik dept lain) telah selesai
 * sehingga WO yang menunggu dapat segera dilanjutkan.
 */
class WorkOrderPrerequisiteCompleted extends Notification
{
    use Queueable;

    public function __construct(
        public WorkOrder $workOrder,
        public WorkOrder $prerequisiteWorkOrder,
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
            'type' => 'work_order.prerequisite_completed',
            'work_order_id' => $this->workOrder->getKey(),
            'nomor_wo' => $this->workOrder->nomor_wo,
            'title' => $this->workOrder->title,
            'prerequisite_work_order_id' => $this->prerequisiteWorkOrder->getKey(),
            'prerequisite_nomor_wo' => $this->prerequisiteWorkOrder->nomor_wo,
            'message' => sprintf(
                'WO prasyarat %s ("%s") telah selesai. WO %s siap dilanjutkan dari status Tertunda.',
                $this->prerequisiteWorkOrder->nomor_wo,
                $this->prerequisiteWorkOrder->title,
                $this->workOrder->nomor_wo,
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
            'Work Order Prasyarat Selesai',
            [
                WhatsAppMessage::pair('No. WO', $this->workOrder->nomor_wo.' | '.WhatsAppMessage::limit($this->workOrder->title, 90)),
                WhatsAppMessage::pair('Prasyarat', $this->prerequisiteWorkOrder->nomor_wo.' — '.WhatsAppMessage::limit($this->prerequisiteWorkOrder->title, 70)),
                WhatsAppMessage::pair('Diverifikasi Oleh', $this->actor->name),
                'Pekerjaan dapat segera dilanjutkan.',
            ],
            $this->workOrder->urlForRecipient($notifiable instanceof User ? $notifiable : null),
        );
    }

    public function waEvent(): string
    {
        return 'work_order.prerequisite_completed';
    }
}
