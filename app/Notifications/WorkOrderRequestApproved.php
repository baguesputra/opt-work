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
 * Ke requester (R11): permintaannya disetujui approver department-nya dan
 * dirilis ke department tujuan. WA outbound wajib (keputusan user, OQ-7).
 */
class WorkOrderRequestApproved extends Notification
{
    use Queueable;

    public function __construct(public WorkOrder $workOrder) {}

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
            'type' => 'work_order.request_approved',
            'work_order_id' => $this->workOrder->getKey(),
            'nomor_wo' => $this->workOrder->nomor_wo,
            'title' => $this->workOrder->title,
            'category' => $this->workOrder->category->value,
            'message' => sprintf(
                'Permintaan WO %s ("%s") disetujui — diteruskan ke %s.',
                $this->workOrder->nomor_wo,
                $this->workOrder->title,
                $this->workOrder->targetUnitLabel(),
            ),
        ];
    }

    public function toBroadcast(object $notifiable): BroadcastMessage
    {
        return new BroadcastMessage($this->toArray($notifiable));
    }

    public function toWhatsApp(object $notifiable): string
    {
        $targetLabel = WhatsAppMessage::joinNonEmpty([
            $this->workOrder->isCrossBranch() ? $this->workOrder->targetTenant?->name : null,
            $this->workOrder->targetUnitLabel(),
        ]);

        return WhatsAppMessage::format(
            'Pengajuan Work Order Disetujui Atasan',
            [
                WhatsAppMessage::pair('No. WO', $this->workOrder->nomor_wo.' | '.WhatsAppMessage::limit($this->workOrder->title, 90)),
                WhatsAppMessage::pair('Unit Tujuan', $targetLabel ?? '-'),
            ],
            $this->detailUrl($notifiable),
        );
    }

    public function waEvent(): string
    {
        return 'work_order.request_approved';
    }

    private function detailUrl(object $notifiable): string
    {
        return $this->workOrder->urlForRecipient($notifiable instanceof User ? $notifiable : null);
    }
}
