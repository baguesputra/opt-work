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
 * Dikirim ke rantai approver department PENGAJU saat permintaan WO
 * lintas-department masuk gerbang (R2/R11) — atau saat resubmit. Dept
 * tujuan TIDAK menerima apa pun sampai approve (R8). WA outbound wajib
 * untuk event ini (keputusan user, OQ-7 — pola ADR-0009).
 */
class WorkOrderRequestSubmitted extends Notification
{
    use Queueable;

    /**
     * @param  array<int, string>  $duplicateNumbers  nomor WO kandidat duplikat
     *                                                (penanda, keputusan tetap
     *                                                manusia — OQ-4b)
     */
    public function __construct(
        public WorkOrder $workOrder,
        public array $duplicateNumbers = [],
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
            'type' => 'work_order.request_submitted',
            'work_order_id' => $this->workOrder->getKey(),
            'nomor_wo' => $this->workOrder->nomor_wo,
            'title' => $this->workOrder->title,
            'category' => $this->workOrder->category->value,
            'requester_name' => $this->workOrder->requester?->name,
            'duplicate_numbers' => $this->duplicateNumbers,
            'message' => sprintf(
                'Permintaan WO baru "%s" (%s) dari %s menunggu persetujuan Anda.%s',
                $this->workOrder->title,
                $this->workOrder->nomor_wo,
                $this->workOrder->requester?->name ?? '-',
                $this->duplicateNumbers === []
                    ? ''
                    : ' Kemungkinan duplikat: '.implode(', ', $this->duplicateNumbers).'.',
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
            'Pengajuan Work Order — Perlu Persetujuan',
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
                WhatsAppMessage::joinNonEmpty([
                    'Pemohon: '.($this->workOrder->requester?->name ?? '-'),
                    'Tujuan: '.($targetLabel ?? '-'),
                ], ' | '),
                $this->duplicateNumbers !== []
                    ? 'Perhatian: Terindikasi duplikat dengan '.implode(', ', $this->duplicateNumbers).'.'
                    : null,
            ],
            $this->detailUrl($notifiable),
        );
    }

    public function waEvent(): string
    {
        return 'work_order.request_submitted';
    }

    private function detailUrl(object $notifiable): string
    {
        return $this->workOrder->urlForRecipient($notifiable instanceof User ? $notifiable : null);
    }
}
