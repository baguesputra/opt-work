<?php

namespace App\Notifications;

use App\Channels\WahaWhatsAppChannel;
use App\Models\DailyWork;
use App\Support\WhatsAppMessage;
use Illuminate\Bus\Queueable;
use Illuminate\Notifications\Messages\BroadcastMessage;
use Illuminate\Notifications\Notification;

/**
 * Sent to the linked akun of a karyawan when the HOD assigns an extra
 * (adhoc) Daily Work for a specific date (FR-5.2). Template materialize
 * is NOT notified (not a new assignment — see .scratch/daily-work/design.md).
 */
class DailyWorkAssigned extends Notification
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
            'type' => 'daily_work.assigned',
            'daily_work_id' => $this->dailyWork->getKey(),
            'work_date' => $this->dailyWork->work_date->toDateString(),
            'title' => $this->dailyWork->title,
            'location' => $this->dailyWork->location,
            'message' => sprintf(
                'Tugas tambahan "%s" untuk %s ditambahkan HOD.',
                $this->dailyWork->title,
                $this->dailyWork->work_date->translatedFormat('d M Y'),
            ),
        ];
    }

    public function toBroadcast(object $notifiable): BroadcastMessage
    {
        return new BroadcastMessage($this->toArray($notifiable));
    }

    /**
     * Outbox WhatsApp (pola ADR-0009; no-op tanpa WAHA_URL): tugas tambahan
     * harian harus segera diketahui pelaksana di lapangan.
     */
    public function toWhatsApp(object $notifiable): string
    {
        return WhatsAppMessage::format(
            'Penugasan Daily Work',
            [
                WhatsAppMessage::pair('Tugas', WhatsAppMessage::limit($this->dailyWork->title, 100)),
                WhatsAppMessage::joinNonEmpty([
                    'Tanggal: '.$this->dailyWork->work_date->translatedFormat('d M Y'),
                    filled($this->dailyWork->due_time) ? 'Target: '.$this->dailyWork->due_time : null,
                ], ' | '),
                WhatsAppMessage::pair('Lokasi', $this->dailyWork->location),
                WhatsAppMessage::pair('Keterangan', WhatsAppMessage::limit($this->dailyWork->description, 120)),
            ],
            route('daily-work.index', [
                'tenant' => $this->dailyWork->tenant?->code,
                'date' => $this->dailyWork->work_date->toDateString(),
            ]),
        );
    }

    public function waEvent(): string
    {
        return 'daily_work.assigned';
    }
}
