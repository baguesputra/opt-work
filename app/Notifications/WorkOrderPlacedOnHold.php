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
 * Notifikasi saat Work Order ditempatkan pada status Tertunda (On-Hold).
 */
class WorkOrderPlacedOnHold extends Notification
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
        $detail = $this->extraSummary();

        return [
            'type' => 'work_order.placed_on_hold',
            'work_order_id' => $this->workOrder->getKey(),
            'nomor_wo' => $this->workOrder->nomor_wo,
            'title' => $this->workOrder->title,
            'hold_id' => $this->hold->getKey(),
            'category' => $this->hold->category->value,
            'category_label' => $this->hold->category->label(),
            'actor_name' => $this->actor->name,
            'reason' => $this->hold->reason,
            'message' => sprintf(
                'WO %s ("%s") ditunda oleh %s (%s). %sJam SLA dijeda sementara.',
                $this->workOrder->nomor_wo,
                $this->workOrder->title,
                $this->actor->name,
                $this->hold->category->label(),
                $detail !== '' ? $detail.' ' : '',
            ),
        ];
    }

    public function toBroadcast(object $notifiable): BroadcastMessage
    {
        return new BroadcastMessage($this->toArray($notifiable));
    }

    public function toWhatsApp(object $notifiable): string
    {
        $detail = WhatsAppMessage::joinNonEmpty([
            $this->hold->material_name
                ? 'Barang: '.$this->hold->material_name.($this->hold->material_qty ? ' ('.$this->hold->material_qty.')' : '')
                : null,
            $this->hold->pr_po_number ? 'PR/PO: '.$this->hold->pr_po_number : null,
            $this->hold->blockingWorkOrder ? 'Prasyarat: '.$this->hold->blockingWorkOrder->nomor_wo : null,
            $this->hold->eta_date ? 'ETA: '.$this->hold->eta_date->format('d M Y') : null,
        ]);

        return WhatsAppMessage::format(
            'Work Order Ditunda (Kendala)',
            [
                WhatsAppMessage::pair('No. WO', $this->workOrder->nomor_wo.' | '.WhatsAppMessage::limit($this->workOrder->title, 90)),
                WhatsAppMessage::joinNonEmpty([
                    'Kategori: '.$this->hold->category->label(),
                    'Pelapor: '.$this->actor->name,
                ], ' | '),
                WhatsAppMessage::pair('Keterangan', WhatsAppMessage::limit($this->hold->reason, 140)),
                $detail,
                'SLA dijeda sementara.',
            ],
            $this->workOrder->urlForRecipient($notifiable instanceof User ? $notifiable : null),
        );
    }

    public function waEvent(): string
    {
        return 'work_order.placed_on_hold';
    }

    private function extraSummary(): string
    {
        $parts = [];

        if ($this->hold->material_name) {
            $parts[] = 'Barang: '.$this->hold->material_name
                .($this->hold->material_qty ? ' ('.$this->hold->material_qty.')' : '');
        }
        if ($this->hold->pr_po_number) {
            $parts[] = 'PR/PO: '.$this->hold->pr_po_number;
        }
        if ($this->hold->blockingWorkOrder) {
            $parts[] = 'Menunggu '.$this->hold->blockingWorkOrder->nomor_wo;
        }
        if ($this->hold->eta_date) {
            $parts[] = 'ETA '.$this->hold->eta_date->format('d/m/Y');
        }

        return implode(' · ', $parts);
    }
}
