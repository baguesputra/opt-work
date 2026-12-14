<?php

namespace App\Notifications;

use App\Channels\WahaWhatsAppChannel;
use App\Models\User;
use App\Models\WorkOrder;
use Illuminate\Bus\Queueable;
use Illuminate\Notifications\Messages\BroadcastMessage;
use Illuminate\Notifications\Notification;

/**
 * Ke requester WO duplikat (3A): permintaannya dikonsolidasikan ke WO Induk
 * aktif dan dirinya otomatis menjadi Co-Requester / pemantau progres.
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
        return [
            'type' => 'work_order.consolidated',
            'work_order_id' => $this->parentWorkOrder->getKey(),
            'merged_work_order_id' => $this->workOrder->getKey(),
            'nomor_wo' => $this->parentWorkOrder->nomor_wo,
            'merged_nomor_wo' => $this->workOrder->nomor_wo,
            'title' => $this->parentWorkOrder->title,
            'actor_name' => $this->actor->name,
            'notes' => $this->notes,
            'message' => sprintf(
                'Permintaan WO %s Anda dikonsolidasikan ke WO Induk %s ("%s"). Anda otomatis menjadi pemantau progresnya.',
                $this->workOrder->nomor_wo,
                $this->parentWorkOrder->nomor_wo,
                $this->parentWorkOrder->title,
            ),
        ];
    }

    public function toBroadcast(object $notifiable): BroadcastMessage
    {
        return new BroadcastMessage($this->toArray($notifiable));
    }

    public function toWhatsApp(object $notifiable): string
    {
        $lines = [
            '🔗 *PERMINTAAN WO DIKONSOLIDASIKAN*',
            '',
            '*WO Anda:* '.$this->workOrder->nomor_wo,
            '*Digabung ke:* '.$this->parentWorkOrder->nomor_wo,
            '*Judul:* '.$this->parentWorkOrder->title,
            '*Oleh:* '.$this->actor->name,
        ];

        if (filled($this->notes)) {
            $lines[] = '*Catatan:* '.$this->notes;
        }

        $lines[] = '';
        $lines[] = 'Pantau WO Induk:';
        $lines[] = $this->detailUrl($notifiable);

        return implode("\n", $lines);
    }

    public function waEvent(): string
    {
        return 'work_order.consolidated';
    }

    private function detailUrl(object $notifiable): string
    {
        return $this->parentWorkOrder->urlForRecipient($notifiable instanceof User ? $notifiable : null);
    }
}
