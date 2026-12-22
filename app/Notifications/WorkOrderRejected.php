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
 * Sent to the assigned pelaksana and the requester when the HOD sends the
 * submitted result back for revision, with the HOD's notes attached
 * (FR-1.8).
 */
class WorkOrderRejected extends Notification
{
    use Queueable;

    public function __construct(
        public WorkOrder $workOrder,
        public string $notes,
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
            'type' => 'work_order.rejected',
            'work_order_id' => $this->workOrder->getKey(),
            'nomor_wo' => $this->workOrder->nomor_wo,
            'title' => $this->workOrder->title,
            'category' => $this->workOrder->category->value,
            'target_department_id' => $this->workOrder->target_department_id,
            'message' => sprintf(
                'Hasil WO %s ("%s") dikembalikan untuk revisi. Catatan HOD: %s',
                $this->workOrder->nomor_wo,
                $this->workOrder->title,
                $this->notes,
            ),
        ];
    }

    public function toBroadcast(object $notifiable): BroadcastMessage
    {
        return new BroadcastMessage($this->toArray($notifiable));
    }

    /**
     * Outbox WhatsApp (ADR-0009): hasil dikembalikan untuk revisi —
     * memuat catatan HOD agar pelaksana bisa langsung mengerjakan ulang.
     */
    public function toWhatsApp(object $notifiable): string
    {
        return WhatsAppMessage::format(
            'Work Order Perlu Perbaikan',
            [
                WhatsAppMessage::pair('No. WO', $this->workOrder->nomor_wo.' | '.WhatsAppMessage::limit($this->workOrder->title, 90)),
                WhatsAppMessage::pair('Unit Tujuan', $this->workOrder->targetUnitLabel()),
                WhatsAppMessage::pair('Catatan', WhatsAppMessage::limit($this->notes, 160)),
            ],
            $this->workOrder->urlForRecipient($notifiable instanceof User ? $notifiable : null),
        );
    }

    public function waEvent(): string
    {
        return 'work_order.rejected';
    }
}
