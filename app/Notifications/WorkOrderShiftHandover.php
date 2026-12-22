<?php

namespace App\Notifications;

use App\Channels\WahaWhatsAppChannel;
use App\Models\User;
use App\Models\WorkOrder;
use App\Models\WorkOrderWorkLog;
use App\Support\WhatsAppMessage;
use Illuminate\Bus\Queueable;
use Illuminate\Notifications\Messages\BroadcastMessage;
use Illuminate\Notifications\Notification;

/**
 * Notifikasi ke Leader Pengawas, Admin/HOD unit tujuan, dan rekan tim
 * saat teknisi menyelesaikan shift & menandai kebutuhan estafet shift berikutnya.
 */
class WorkOrderShiftHandover extends Notification
{
    use Queueable;

    public function __construct(
        public WorkOrder $workOrder,
        public WorkOrderWorkLog $workLog,
        public User $actor,
        public bool $needsHandover = true,
        public ?string $nextShift = null,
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
        $shiftLabel = $this->shiftText($this->workLog->shift_label);
        $nextText = $this->nextShift ? ' ke Shift '.$this->shiftText($this->nextShift) : ' ke shift berikutnya';
        $progress = $this->workLog->progress_percent ?? $this->workOrder->progress_percent;
        $notePreview = str((string) ($this->workLog->handover_notes ?: $this->workLog->summary))->limit(120)->toString();

        $message = $this->needsHandover
            ? sprintf(
                '%s selesai %s pada WO %s (progres %d%%). Perlu estafet%s: %s',
                $this->actor->name,
                $shiftLabel !== '' ? 'Shift '.$shiftLabel : 'sesi kerja',
                $this->workOrder->nomor_wo,
                (int) $progress,
                $nextText,
                $notePreview,
            )
            : sprintf(
                '%s mencatat selesai %s pada WO %s (progres %d%%): %s',
                $this->actor->name,
                $shiftLabel !== '' ? 'Shift '.$shiftLabel : 'sesi kerja',
                $this->workOrder->nomor_wo,
                (int) $progress,
                $notePreview,
            );

        return [
            'type' => 'work_order.shift_handover',
            'work_order_id' => $this->workOrder->getKey(),
            'work_log_id' => $this->workLog->getKey(),
            'nomor_wo' => $this->workOrder->nomor_wo,
            'title' => $this->workOrder->title,
            'actor_name' => $this->actor->name,
            'shift_label' => $this->workLog->shift_label,
            'next_shift_label' => $this->nextShift,
            'needs_handover' => $this->needsHandover,
            'progress_percent' => (int) $progress,
            'message' => $message,
        ];
    }

    public function toBroadcast(object $notifiable): BroadcastMessage
    {
        return new BroadcastMessage($this->toArray($notifiable));
    }

    public function toWhatsApp(object $notifiable): string
    {
        $progress = (int) ($this->workLog->progress_percent ?? $this->workOrder->progress_percent);
        $shiftLabel = $this->shiftText($this->workLog->shift_label);

        return WhatsAppMessage::format(
            $this->needsHandover ? 'Estafet Shift Work Order' : 'Pembaruan Shift Work Order',
            [
                WhatsAppMessage::pair('No. WO', $this->workOrder->nomor_wo.' | '.WhatsAppMessage::limit($this->workOrder->title, 90)),
                WhatsAppMessage::joinNonEmpty([
                    'Teknisi: '.$this->actor->name.($shiftLabel !== '' ? ' (Shift '.$shiftLabel.')' : ''),
                    'Progres: '.$progress.'%',
                ], ' | '),
                $this->needsHandover
                    ? WhatsAppMessage::pair(
                        'Estafet',
                        'Menunggu dilanjutkan'.($this->nextShift ? ' (Shift '.$this->shiftText($this->nextShift).')' : ''),
                    )
                    : null,
                WhatsAppMessage::pair('Ringkasan', WhatsAppMessage::limit($this->workLog->summary, 140)),
                WhatsAppMessage::pair('Catatan Estafet', WhatsAppMessage::limit($this->workLog->handover_notes, 140)),
            ],
            $this->workOrder->urlForRecipient($notifiable instanceof User ? $notifiable : null),
        );
    }

    public function waEvent(): string
    {
        return 'work_order.shift_handover';
    }

    private function shiftText(?string $shift): string
    {
        return match ($shift) {
            'pagi' => 'Pagi',
            'siang' => 'Siang',
            'malam' => 'Malam',
            'non_shift' => 'Non-Shift',
            default => '',
        };
    }
}
