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
 * Sent to each assigned karyawan pelaksana through their linked akun —
 * the in-app assign notification opti-work2 never implemented.
 */
class WorkOrderAssigned extends Notification
{
    use Queueable;

    public function __construct(
        public WorkOrder $workOrder,
        public ?string $handoverNote = null,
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
        $deadline = $this->workOrder->deadline_date?->isoFormat('D MMMM Y');

        return [
            'type' => 'work_order.assigned',
            'work_order_id' => $this->workOrder->getKey(),
            'nomor_wo' => $this->workOrder->nomor_wo,
            'title' => $this->workOrder->title,
            'category' => $this->workOrder->category->value,
            'target_department_id' => $this->workOrder->target_department_id,
            'message' => sprintf(
                'Anda ditugaskan pada WO %s ("%s")%s.%s',
                $this->workOrder->nomor_wo,
                $this->workOrder->title,
                $deadline === null ? '' : ' — deadline '.$deadline,
                filled($this->handoverNote)
                    ? ' Estafet shift sebelumnya: '.str((string) $this->handoverNote)->limit(100)
                    : '',
            ),
        ];
    }

    public function toBroadcast(object $notifiable): BroadcastMessage
    {
        return new BroadcastMessage($this->toArray($notifiable));
    }

    /**
     * Outbox WhatsApp (ADR-0009): penugasan ke karyawan pelaksana — memuat
     * deadline SLA (tanggal assign) karena itu aksi yang diharapkan dari penerima.
     */
    public function toWhatsApp(object $notifiable): string
    {
        $deadline = $this->workOrder->deadline_date?->isoFormat('D MMMM Y');

        return WhatsAppMessage::format(
            'Penugasan Work Order',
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
                    'Unit: '.$this->workOrder->targetUnitLabel(),
                    $deadline !== null ? 'Deadline: '.$deadline : null,
                ], ' | '),
                WhatsAppMessage::pair('Catatan', WhatsAppMessage::limit($this->workOrder->assignment_notes, 120)),
                WhatsAppMessage::pair('Estafet Shift', WhatsAppMessage::limit($this->handoverNote, 140)),
            ],
            $this->workOrder->urlForRecipient($notifiable instanceof User ? $notifiable : null),
        );
    }

    public function waEvent(): string
    {
        return 'work_order.assigned';
    }
}
