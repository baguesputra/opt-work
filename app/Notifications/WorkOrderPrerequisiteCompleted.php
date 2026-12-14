<?php

namespace App\Notifications;

use App\Channels\WahaWhatsAppChannel;
use App\Models\User;
use App\Models\WorkOrder;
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
        return implode("\n", [
            '✅ *WO PRASYARAT SELESAI*',
            '',
            '*WO Anda:* '.$this->workOrder->nomor_wo.' — '.$this->workOrder->title,
            '*WO Prasyarat Selesai:* '.$this->prerequisiteWorkOrder->nomor_wo.' — '.$this->prerequisiteWorkOrder->title,
            '*Diverifikasi oleh:* '.$this->actor->name,
            '',
            'Silakan buka WO Anda dan klik Lanjutkan Pengerjaan:',
            $this->workOrder->urlForRecipient($notifiable instanceof User ? $notifiable : null),
        ]);
    }

    public function waEvent(): string
    {
        return 'work_order.prerequisite_completed';
    }
}
