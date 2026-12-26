<?php

namespace App\Notifications;

use App\Channels\WahaWhatsAppChannel;
use App\Models\User;
use App\Models\WorkOrder;
use App\Support\WhatsAppMessage;
use App\WorkOrderStatus;
use Illuminate\Bus\Queueable;
use Illuminate\Notifications\Messages\BroadcastMessage;
use Illuminate\Notifications\Notification;

/**
 * Ke requester WO duplikat (3A + revisi 2A):
 * - Jika WO Induk masih aktif: otomatis menjadi Co-Requester / pemantau progres.
 * - Jika WO Induk sudah selesai (Closed): langsung memberitahu bahwa pekerjaan
 *   sudah selesai beserta tanggal selesai dan tautan bukti hasilnya.
 */
class WorkOrderConsolidated extends Notification
{
    use Queueable;

    public function __construct(
        public WorkOrder $workOrder,
        public WorkOrder $parentWorkOrder,
        public User $actor,
        public ?string $notes = null,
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
        $isClosed = $this->parentWorkOrder->status === WorkOrderStatus::Closed;
        $closedDate = $this->resolvedClosedDateLabel();

        $message = $isClosed
            ? sprintf(
                'Permintaan WO %s Anda digabungkan ke WO Induk %s ("%s") yang telah selesai dikerjakan%s. Buka tautan untuk melihat bukti hasil penyelesaiannya.',
                $this->workOrder->nomor_wo,
                $this->parentWorkOrder->nomor_wo,
                $this->parentWorkOrder->title,
                $closedDate ? ' pada '.$closedDate : '',
            )
            : sprintf(
                'Permintaan WO %s Anda dikonsolidasikan ke WO Induk %s ("%s"). Anda otomatis menjadi pemantau progresnya.',
                $this->workOrder->nomor_wo,
                $this->parentWorkOrder->nomor_wo,
                $this->parentWorkOrder->title,
            );

        return [
            'type' => 'work_order.consolidated',
            'work_order_id' => $this->parentWorkOrder->getKey(),
            'merged_work_order_id' => $this->workOrder->getKey(),
            'nomor_wo' => $this->parentWorkOrder->nomor_wo,
            'merged_nomor_wo' => $this->workOrder->nomor_wo,
            'title' => $this->parentWorkOrder->title,
            'parent_is_closed' => $isClosed,
            'closed_date' => $closedDate,
            'actor_name' => $this->actor->name,
            'notes' => $this->notes,
            'message' => $message,
        ];
    }

    public function toBroadcast(object $notifiable): BroadcastMessage
    {
        return new BroadcastMessage($this->toArray($notifiable));
    }

    public function toWhatsApp(object $notifiable): string
    {
        $isClosed = $this->parentWorkOrder->status === WorkOrderStatus::Closed;
        $closedDate = $this->resolvedClosedDateLabel();

        return WhatsAppMessage::format(
            $isClosed
                ? 'Work Order Digabungkan — Pekerjaan Sudah Selesai'
                : 'Work Order Digabungkan ke WO Induk',
            [
                WhatsAppMessage::pair('WO Anda', $this->workOrder->nomor_wo.' -> '.$this->parentWorkOrder->nomor_wo),
                WhatsAppMessage::pair('Judul', WhatsAppMessage::limit($this->parentWorkOrder->title, 90)),
                $isClosed
                    ? WhatsAppMessage::pair('Status Induk', 'Selesai'.($closedDate ? ' ('.$closedDate.')' : ''))
                    : null,
                WhatsAppMessage::pair('Oleh', $this->actor->name),
                WhatsAppMessage::pair('Catatan', WhatsAppMessage::limit($this->notes, 140)),
                $isClosed ? 'Buka tautan untuk melihat bukti penyelesaian.' : null,
            ],
            $this->detailUrl($notifiable),
        );
    }

    public function waEvent(): string
    {
        return 'work_order.consolidated';
    }

    private function resolvedClosedDateLabel(): ?string
    {
        if ($this->parentWorkOrder->status !== WorkOrderStatus::Closed) {
            return null;
        }

        $date = $this->parentWorkOrder->workData?->tgl_selesai_aktual
            ?? $this->parentWorkOrder->updated_at;

        return $date?->format('d M Y');
    }

    private function detailUrl(object $notifiable): string
    {
        return $this->parentWorkOrder->urlForRecipient($notifiable instanceof User ? $notifiable : null);
    }
}
