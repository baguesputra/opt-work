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
 * Notifikasi ke Leader Pengawas (PIC Lapangan):
 * - mode `dispatch_to_leader`: Admin/HOD meneruskan WO kepada Leader untuk membagi teknisi shift.
 * - mode `oversight`: WO didelegasikan langsung ke teknisi, dan Leader mendapat tembusan pantauan aktif.
 * - mode `pool_opened`: WO dibuka ke Papan Tim / Shift agar teknisi bertugas mengambil langsung.
 * - mode `pool_claimed`: Teknisi mengambil & mulai mengerjakan WO dari Papan Unit.
 * - mode `pool_joined`: Teknisi bergabung membantu pengerjaan WO dari Papan Unit.
 * - mode `handover_claimed`: Teknisi shift berikutnya mengambil estafet WO.
 */
class WorkOrderLeaderAssigned extends Notification
{
    use Queueable;

    /**
     * @param  list<string>  $assigneeNames
     */
    public function __construct(
        public WorkOrder $workOrder,
        public User $actor,
        public string $mode = 'oversight',
        public array $assigneeNames = [],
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
        $names = implode(', ', $this->assigneeNames);

        $message = match ($this->mode) {
            'dispatch_to_leader' => sprintf(
                'WO %s ("%s") diteruskan kepada Anda sebagai Leader Pengawas untuk pembagian teknisi shift.',
                $this->workOrder->nomor_wo,
                $this->workOrder->title,
            ),
            'pool_opened' => sprintf(
                'WO %s ("%s") dibuka ke Papan Tim / Shift%s. Menunggu teknisi mengambil tugas.',
                $this->workOrder->nomor_wo,
                $this->workOrder->title,
                $names !== '' ? " (keahlian: {$names})" : '',
            ),
            'pool_claimed' => sprintf(
                '%s mengambil WO %s ("%s") dari Papan Unit dan langsung mulai bekerja.',
                $names !== '' ? $names : $this->actor->name,
                $this->workOrder->nomor_wo,
                $this->workOrder->title,
            ),
            'pool_joined' => sprintf(
                '%s bergabung membantu pengerjaan WO %s ("%s").',
                $names !== '' ? $names : $this->actor->name,
                $this->workOrder->nomor_wo,
                $this->workOrder->title,
            ),
            'handover_claimed' => sprintf(
                '%s mengambil estafet shift untuk melanjutkan WO %s ("%s").',
                $names !== '' ? $names : $this->actor->name,
                $this->workOrder->nomor_wo,
                $this->workOrder->title,
            ),
            default => sprintf(
                'WO %s ("%s") didelegasikan ke %s. Anda tercatat sebagai Leader Pengawas.',
                $this->workOrder->nomor_wo,
                $this->workOrder->title,
                $names !== '' ? $names : 'tim pelaksana',
            ),
        };

        return [
            'type' => 'work_order.leader_assigned',
            'mode' => $this->mode,
            'work_order_id' => $this->workOrder->getKey(),
            'nomor_wo' => $this->workOrder->nomor_wo,
            'title' => $this->workOrder->title,
            'category' => $this->workOrder->category->value,
            'actor_name' => $this->actor->name,
            'assignee_names' => $this->assigneeNames,
            'message' => $message,
        ];
    }

    public function toBroadcast(object $notifiable): BroadcastMessage
    {
        return new BroadcastMessage($this->toArray($notifiable));
    }

    public function toWhatsApp(object $notifiable): string
    {
        $header = match ($this->mode) {
            'dispatch_to_leader' => 'Work Order Diteruskan ke Leader',
            'pool_opened' => 'Work Order Dibuka ke Papan Tim / Shift',
            'pool_claimed' => 'Work Order Diambil Teknisi',
            'pool_joined' => 'Teknisi Bergabung pada Work Order',
            'handover_claimed' => 'Estafet Shift Work Order Diambil',
            default => 'Pemberitahuan Leader Pengawas',
        };

        $detailLine = match ($this->mode) {
            'dispatch_to_leader' => 'Tindak Lanjut: Mohon delegasikan teknisi shift yang bertugas.',
            'pool_opened' => $this->assigneeNames !== []
                ? WhatsAppMessage::pair('Keahlian', implode(', ', $this->assigneeNames))
                : null,
            default => $this->assigneeNames !== []
                ? WhatsAppMessage::pair('Teknisi', implode(', ', $this->assigneeNames))
                : null,
        };

        $deadline = $this->mode !== 'dispatch_to_leader'
            ? $this->workOrder->deadline_date?->isoFormat('D MMMM Y')
            : null;

        return WhatsAppMessage::format(
            $header,
            [
                WhatsAppMessage::pair('No. WO', $this->workOrder->nomor_wo.' | '.WhatsAppMessage::limit($this->workOrder->title, 90)),
                WhatsAppMessage::joinNonEmpty([
                    'Unit: '.$this->workOrder->targetUnitLabel(),
                    'Oleh: '.$this->actor->name,
                ], ' | '),
                $detailLine,
                $deadline !== null ? WhatsAppMessage::pair('Deadline', $deadline) : null,
                WhatsAppMessage::pair('Arahan', WhatsAppMessage::limit($this->workOrder->hod_notes, 140)),
            ],
            $this->workOrder->urlForRecipient($notifiable instanceof User ? $notifiable : null),
        );
    }

    public function waEvent(): string
    {
        return 'work_order.leader_assigned';
    }
}
