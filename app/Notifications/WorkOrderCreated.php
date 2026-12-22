<?php

namespace App\Notifications;

use App\Channels\WahaWhatsAppChannel;
use App\Models\User;
use App\Models\WorkOrder;
use App\Support\WhatsAppMessage;
use Illuminate\Bus\Queueable;
use Illuminate\Notifications\Messages\BroadcastMessage;
use Illuminate\Notifications\Notification;

class WorkOrderCreated extends Notification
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
            'type' => 'work_order.created',
            'work_order_id' => $this->workOrder->getKey(),
            'nomor_wo' => $this->workOrder->nomor_wo,
            'title' => $this->workOrder->title,
            'category' => $this->workOrder->category->value,
            'target_department_id' => $this->workOrder->target_department_id,
            'message' => sprintf(
                'WO baru "%s" (%s) menunggu review Anda.',
                $this->workOrder->title,
                $this->workOrder->nomor_wo,
            ),
        ];
    }

    public function toBroadcast(object $notifiable): BroadcastMessage
    {
        return new BroadcastMessage($this->toArray($notifiable));
    }

    /**
     * Outbox WhatsApp (ADR-0009): permintaan review ke HOD. Template khusus
     * event ini — tanpa instruksi balasan perintah (command-bot = future work).
     */
    public function toWhatsApp(object $notifiable): string
    {
        return WhatsAppMessage::format(
            'Work Order Baru — Perlu Tinjauan',
            [
                WhatsAppMessage::pair('No. WO', $this->workOrder->nomor_wo.' | '.$this->workOrder->category->label()),
                WhatsAppMessage::pair('Judul', WhatsAppMessage::limit($this->workOrder->title, 100)),
                WhatsAppMessage::pair('Klasifikasi', $this->workOrder->incidentSummaryLabel()),
                WhatsAppMessage::pair(
                    'Jenis / Lokasi',
                    WhatsAppMessage::joinNonEmpty([
                        $this->workOrder->resolvedWorkTypeLabel(),
                        $this->workOrder->location,
                    ]),
                ),
                $this->workOrder->isCrossBranch()
                    ? WhatsAppMessage::pair('Unit Asal', $this->workOrder->tenant?->name)
                    : null,
                WhatsAppMessage::joinNonEmpty([
                    'Tujuan: '.$this->workOrder->targetUnitLabel(),
                    'Pemohon: '.($this->workOrder->requester?->name ?? '-'),
                ], ' | '),
            ],
            $this->detailUrl($notifiable),
        );
    }

    public function waEvent(): string
    {
        return 'work_order.created';
    }

    private function detailUrl(object $notifiable): string
    {
        return $this->workOrder->urlForRecipient($notifiable instanceof User ? $notifiable : null);
    }
}
