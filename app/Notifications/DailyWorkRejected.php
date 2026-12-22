<?php

namespace App\Notifications;

use App\Channels\WahaWhatsAppChannel;
use App\Models\DailyWork;
use App\Support\WhatsAppMessage;
use Illuminate\Bus\Queueable;
use Illuminate\Notifications\Messages\BroadcastMessage;
use Illuminate\Notifications\Notification;

/**
 * Notifikasi ke karyawan ketika hasil Daily Work ditolak oleh atasan untuk revisi.
 */
class DailyWorkRejected extends Notification
{
    use Queueable;

    public function __construct(public DailyWork $dailyWork) {}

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
            'type' => 'daily_work.rejected',
            'daily_work_id' => $this->dailyWork->getKey(),
            'work_date' => $this->dailyWork->work_date->toDateString(),
            'title' => $this->dailyWork->title,
            'rejection_reason' => $this->dailyWork->rejection_reason,
            'message' => sprintf(
                'Tugas harian "%s" (%s) perlu diperbaiki: %s',
                $this->dailyWork->title,
                $this->dailyWork->work_date->translatedFormat('d M Y'),
                str((string) $this->dailyWork->rejection_reason)->limit(120),
            ),
        ];
    }

    public function toBroadcast(object $notifiable): BroadcastMessage
    {
        return new BroadcastMessage($this->toArray($notifiable));
    }

    public function toWhatsApp(object $notifiable): string
    {
        return WhatsAppMessage::format(
            'Daily Work Perlu Perbaikan',
            [
                WhatsAppMessage::pair('Tugas', WhatsAppMessage::limit($this->dailyWork->title, 100)),
                WhatsAppMessage::pair('Tanggal', $this->dailyWork->work_date->translatedFormat('d M Y')),
                WhatsAppMessage::pair('Catatan Atasan', WhatsAppMessage::limit($this->dailyWork->rejection_reason, 140)),
            ],
            route('daily-work.index', [
                'tenant' => $this->dailyWork->tenant?->code,
                'date' => $this->dailyWork->work_date->toDateString(),
            ]),
        );
    }

    public function waEvent(): string
    {
        return 'daily_work.rejected';
    }
}
