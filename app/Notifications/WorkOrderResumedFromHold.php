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
 * Notifikasi saat kendala WO teratasi dan pengerjaan dilanjutkan kembali.
 */
class WorkOrderResumedFromHold extends Notification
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
        $shifted = (int) $this->hold->sla_business_days_shifted;
        $deadlineText = $this->workOrder->deadline_date?->format('d M Y') ?? '-';

        return [
            'type' => 'work_order.resumed_from_hold',
            'work_order_id' => $this->workOrder->getKey(),
            'nomor_wo' => $this->workOrder->nomor_wo,
            'title' => $this->workOrder->title,
            'hold_id' => $this->hold->getKey(),
            'sla_business_days_shifted' => $shifted,
            'actor_name' => $this->actor->name,
            'message' => sprintf(
                'WO %s ("%s") dilanjutkan kembali oleh %s.%s Deadline aktif: %s.',
                $this->workOrder->nomor_wo,
                $this->workOrder->title,
                $this->actor->name,
                $shifted > 0 ? " Deadline digeser +{$shifted} hari kerja." : '',
                $deadlineText,
            ),
        ];
    }

    public function toBroadcast(object $notifiable): BroadcastMessage
    {
        return new BroadcastMessage($this->toArray($notifiable));
    }

    public function toWhatsApp(object $notifiable): string
    {
        $shifted = (int) $this->hold->sla_business_days_shifted;

        return WhatsAppMessage::format(
            'Work Order Dilanjutkan Kembali',
            [
                WhatsAppMessage::pair('No. WO', $this->workOrder->nomor_wo.' | '.WhatsAppMessage::limit($this->workOrder->title, 90)),
                WhatsAppMessage::joinNonEmpty([
                    'Oleh: '.$this->actor->name,
                    $shifted > 0 ? "SLA +{$shifted} HK" : null,
                    $this->workOrder->deadline_date ? 'Deadline: '.$this->workOrder->deadline_date->format('d M Y') : null,
                ], ' | '),
                WhatsAppMessage::pair('Catatan', WhatsAppMessage::limit($this->hold->resolution_notes, 140)),
            ],
            $this->workOrder->urlForRecipient($notifiable instanceof User ? $notifiable : null),
        );
    }

    public function waEvent(): string
    {
        return 'work_order.resumed_from_hold';
    }
}
