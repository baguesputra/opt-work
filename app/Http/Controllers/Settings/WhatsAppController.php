<?php

namespace App\Http\Controllers\Settings;

use App\Http\Controllers\Controller;
use App\Jobs\SendWaMessageJob;
use App\Models\AuditEvent;
use App\Models\Tenant;
use App\Models\TenantWaSession;
use App\Models\WaMessage;
use App\Services\WahaClient;
use App\Support\WhatsAppMessage;
use App\TenantWaSessionStatus;
use App\WaMessageStatus;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Str;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Pengaturan → Gateway WhatsApp per tenant (ADR-0009 amendmen slice 2).
 *
 * Satu baris `tenant_wa_sessions` per tenant (konvensi nama sesi `tw-{kode}`).
 * Aksi kelola (daftar nomor, mulai sesi, QR, putus) memakai Gate
 * `whatsapp.update`; tampilan memakai `whatsapp.read` — tanpa policy class,
 * mengikuti pola PermissionController (Gate::authorize di controller).
 *
 * QR pairing diambil on-demand (bukan dikirim otomatis) karena sifatnya
 * rahasia: siapa pun yang melihat QR bisa menautkan nomor.
 */
class WhatsAppController extends Controller
{
    public function index(Request $request): Response
    {
        Gate::authorize('whatsapp.read');

        $outboxFilter = (string) $request->query('outbox_status', 'all');
        if (! in_array($outboxFilter, ['all', 'sent', 'pending', 'failed', 'skipped'], true)) {
            $outboxFilter = 'all';
        }

        $tenant = Tenant::current();
        $outbox = [];
        $outboxSummary = [
            'all' => 0,
            'sent' => 0,
            'pending' => 0,
            'failed' => 0,
            'skipped' => 0,
        ];

        // WaMessage tidak memakai BelongsToTenant (dibaca worker tanpa konteks
        // tenant), jadi query outbox WAJIB fail-closed terhadap tenant aktif.
        if ($tenant !== null) {
            $baseQuery = WaMessage::query()->where('tenant_id', $tenant->getKey());

            $counts = (clone $baseQuery)
                ->selectRaw('status, COUNT(*) as aggregate')
                ->groupBy('status')
                ->pluck('aggregate', 'status');

            $outboxSummary = [
                'all' => (int) $counts->sum(),
                'sent' => (int) ($counts->get(WaMessageStatus::Sent->value) ?? 0),
                'pending' => (int) ($counts->get(WaMessageStatus::Pending->value) ?? 0),
                'failed' => (int) ($counts->get(WaMessageStatus::Failed->value) ?? 0),
                'skipped' => (int) ($counts->get(WaMessageStatus::Skipped->value) ?? 0),
            ];

            $listQuery = (clone $baseQuery)
                ->orderByDesc('created_at')
                ->limit(50);

            if ($outboxFilter !== 'all') {
                $listQuery->where('status', $outboxFilter);
            }

            $outbox = $listQuery->get()->map(fn (WaMessage $msg): array => [
                'id' => $msg->getKey(),
                'event' => $msg->event,
                'phone' => $msg->phone,
                'payload' => $msg->payload,
                'preview' => Str::limit(preg_replace('/\s+/', ' ', (string) $msg->payload) ?? '', 90),
                'status' => $msg->status->value,
                'status_label' => $msg->status->label(),
                'attempts' => (int) $msg->attempts,
                'last_error' => $msg->last_error,
                'sent_at' => $msg->sent_at?->toIso8601String(),
                'created_at' => $msg->created_at?->toIso8601String(),
            ])->values()->all();
        }

        return Inertia::render('settings/whatsapp', [
            'configured' => WahaClient::configured(),
            // Scope tenant otomatis (BelongsToTenant) — hanya milik tenant
            // aktif yang pernah terlihat, tanpa perlu filter manual.
            'session' => $this->currentSession(),
            'outbox' => $outbox,
            'outboxSummary' => $outboxSummary,
            'outboxFilter' => $outboxFilter,
        ]);
    }

    /**
     * Daftarkan/ganti nomor: membuat baris `tw-{kode}` bila belum ada,
     * atau memperbarui nomor bila sudah ada. Proses pemindaian QR tetap
     * terpisah (Mulai Sesi → Tampilkan QR).
     */
    public function store(Request $request): RedirectResponse
    {
        Gate::authorize('whatsapp.update');

        $validated = $request->validate([
            'phone_number' => [
                'required',
                'string',
                'regex:/^\+?[0-9][0-9\s\-]{6,18}$/',
            ],
        ], [
            'phone_number.required' => 'Nomor WhatsApp tenant wajib diisi.',
            'phone_number.regex' => 'Format nomor tidak valid — hanya angka, spasi, tanda minus/plus (8–20 digit).',
        ]);

        $tenant = Tenant::current();

        if ($tenant === null) {
            abort(404, 'Tidak ada konteks tenant untuk pengaturan ini.');
        }

        $phone = preg_replace('/\D/', '', $validated['phone_number']);
        $previousPhone = TenantWaSession::where('tenant_id', $tenant->getKey())->value('phone_number');

        $session = TenantWaSession::updateOrCreate(
            ['tenant_id' => $tenant->getKey()],
            [
                // Nama sesi berlaku se-instance WAHA; konvensi tetap walau
                // nomor berganti (ganti nomor = putus lalu pasang ulang).
                'session_name' => 'tw-'.$tenant->code,
                'phone_number' => $phone,
            ],
        );

        AuditEvent::recordSystem(
            subjectType: 'whatsapp_session',
            subjectId: (string) $session->getKey(),
            actor: $request->user(),
            action: 'whatsapp.phone.update',
            before: $previousPhone !== null ? ['phone_number' => $previousPhone] : null,
            after: ['phone_number' => $phone, 'session_name' => $session->session_name],
            tenantId: (string) $tenant->getKey(),
        );

        return back()->with('success', 'Nomor WhatsApp tersimpan. Lanjutkan dengan "Mulai Sesi" lalu pindai QR.');
    }

    /**
     * Nyalakan/buat sesi di WAHA (start → fallback create, pola blueprint
     * opti-work2). Status final diverifikasi oleh cron sinkronisasi.
     */
    public function start(): RedirectResponse
    {
        Gate::authorize('whatsapp.update');

        $session = TenantWaSession::first(); // scope: tenant aktif

        if ($session === null) {
            return back()->withErrors(['session' => 'Daftarkan nomor WhatsApp terlebih dahulu.']);
        }

        if (! WahaClient::configured()) {
            return back()->withErrors(['session' => 'WAHA belum dikonfigurasi (WAHA_URL kosong di .env).']);
        }

        try {
            $started = app(WahaClient::class)->startOrCreateSession($session->session_name);
        } catch (\Throwable $exception) {
            return back()->withErrors(['session' => 'Gateway tidak terjangkau: '.$exception->getMessage()]);
        }

        if (! $started) {
            return back()->withErrors(['session' => 'WAHA menolak permintaan start/create sesi.']);
        }

        // Optimistik: cron app:waha-sync-sessions (tiap menit) membetulkan ke
        // scan_qr / working / error sesuai kenyataan di WAHA.
        $session->forceFill([
            'status' => TenantWaSessionStatus::Starting,
            'last_synced_at' => now(),
        ])->save();

        AuditEvent::recordSystem(
            subjectType: 'whatsapp_session',
            subjectId: (string) $session->getKey(),
            actor: request()->user(),
            action: 'whatsapp.session.start',
            after: ['session_name' => $session->session_name, 'status' => 'starting'],
            tenantId: (string) $session->tenant_id,
        );

        return back()->with('success', 'Sesi dimulai — buka "Tampilkan QR" lalu pindai dengan WhatsApp di HP tujuan.');
    }

    /**
     * QR pairing on-demand (JSON data URI). Bukan halaman terpisah: QR
     * kadaluarsa cepat dan harus tampil di dalam alur Mulai Sesi → Pindai.
     */
    public function qr()
    {
        Gate::authorize('whatsapp.update');

        $session = TenantWaSession::first();

        if ($session === null) {
            return response()->json(['qr' => null, 'error' => 'Belum ada sesi — daftarkan nomor dulu.'], 404);
        }

        if (! WahaClient::configured()) {
            return response()->json(['qr' => null, 'error' => 'WAHA belum dikonfigurasi.'], 503);
        }

        try {
            $qr = app(WahaClient::class)->qrImage($session->session_name);
        } catch (\Throwable $exception) {
            return response()->json(['qr' => null, 'error' => 'Gateway tidak terjangkau: '.$exception->getMessage()], 502);
        }

        return response()->json(['qr' => $qr]);
    }

    /**
     * Putuskan sesi (stop; fallback logout bila endpoint stop tidak ada).
     * Tidak menghapus baris: nomor bisa dipasang ulang tanpa kehilangan
     * riwayat outbox per tenant.
     */
    public function stop(): RedirectResponse
    {
        Gate::authorize('whatsapp.update');

        $session = TenantWaSession::first();

        if ($session === null) {
            return back()->withErrors(['session' => 'Tidak ada sesi untuk diputus.']);
        }

        if (! WahaClient::configured()) {
            return back()->withErrors(['session' => 'WAHA belum dikonfigurasi (WAHA_URL kosong di .env).']);
        }

        try {
            $stopped = app(WahaClient::class)->stopSession($session->session_name);
        } catch (\Throwable $exception) {
            return back()->withErrors(['session' => 'Gateway tidak terjangkau: '.$exception->getMessage()]);
        }

        if (! $stopped) {
            return back()->withErrors(['session' => 'WAHA menolak permintaan putus sesi.']);
        }

        $session->forceFill([
            'status' => TenantWaSessionStatus::Stopped,
            'last_synced_at' => now(),
        ])->save();

        AuditEvent::recordSystem(
            subjectType: 'whatsapp_session',
            subjectId: (string) $session->getKey(),
            actor: request()->user(),
            action: 'whatsapp.session.stop',
            after: ['session_name' => $session->session_name, 'status' => 'stopped'],
            tenantId: (string) $session->tenant_id,
        );

        return back()->with('success', 'Sesi diputus. Pesan tenant berikutnya akan berstatus gagal sampai sesi diaktifkan lagi.');
    }

    /**
     * Kirim pesan uji koneksi secara sinkron menggunakan sesi aktif tenant
     * dan catat hasilnya ke outbox `wa_messages` agar terlihat di riwayat.
     */
    public function test(Request $request): RedirectResponse
    {
        Gate::authorize('whatsapp.update');

        $validated = $request->validate([
            'phone' => [
                'required',
                'string',
                'regex:/^\+?[0-9][0-9\s\-]{6,18}$/',
            ],
        ], [
            'phone.required' => 'Nomor tujuan uji kirim wajib diisi.',
            'phone.regex' => 'Format nomor tujuan tidak valid (8–20 digit).',
        ]);

        $tenant = Tenant::current();

        if ($tenant === null) {
            return back()->with('error', 'Konteks unit bisnis tidak ditemukan.');
        }

        if (! WahaClient::configured()) {
            return back()->with('error', 'WAHA belum dikonfigurasi (WAHA_URL kosong di .env).');
        }

        $session = TenantWaSession::first();

        if ($session === null || $session->status !== TenantWaSessionStatus::Working) {
            return back()->with('error', 'Sesi WhatsApp belum aktif (harus berstatus Terhubung sebelum uji kirim).');
        }

        $digits = preg_replace('/\D/', '', $validated['phone']) ?? '';
        if (str_starts_with($digits, '0')) {
            $digits = '62'.substr($digits, 1);
        }

        $chatId = WahaClient::normalizeChatId($digits);

        if ($chatId === null) {
            return back()->withErrors(['phone' => 'Nomor tujuan tidak dapat dinormalisasi.']);
        }

        $body = WhatsAppMessage::format('Uji Koneksi WhatsApp', [
            WhatsAppMessage::pair('Cabang', $tenant->name),
            WhatsAppMessage::pair('Pengirim', $request->user()?->name),
            WhatsAppMessage::pair('Waktu', now(config('app.timezone', 'Asia/Makassar'))->format('d/m/Y H:i').' WITA'),
            'Koneksi notifikasi WhatsApp aktif dan siap digunakan.',
        ]);

        $message = WaMessage::create([
            'tenant_id' => $tenant->getKey(),
            'recipient_user_id' => $request->user()?->getKey(),
            'event' => 'whatsapp.test',
            'phone' => $digits,
            'chat_id' => $chatId,
            'session_name' => $session->session_name,
            'payload' => $body,
            'status' => WaMessageStatus::Pending,
            'attempts' => 1,
        ]);

        try {
            app(WahaClient::class)->send($chatId, $body, $session->session_name);
        } catch (\Throwable $exception) {
            $error = mb_substr($exception->getMessage(), 0, 2000);
            $message->forceFill([
                'status' => WaMessageStatus::Failed,
                'last_error' => $error,
            ])->save();

            AuditEvent::recordSystem(
                subjectType: 'wa_message',
                subjectId: (string) $message->getKey(),
                actor: $request->user(),
                action: 'whatsapp.test',
                context: ['phone' => $digits, 'status' => 'failed'],
                tenantId: (string) $tenant->getKey(),
            );

            return back()->with('error', 'Uji kirim gagal: '.$error);
        }

        $message->forceFill([
            'status' => WaMessageStatus::Sent,
            'sent_at' => now(),
            'last_error' => null,
        ])->save();

        AuditEvent::recordSystem(
            subjectType: 'wa_message',
            subjectId: (string) $message->getKey(),
            actor: $request->user(),
            action: 'whatsapp.test',
            context: ['phone' => $digits, 'status' => 'sent'],
            tenantId: (string) $tenant->getKey(),
        );

        return back()->with('success', "Pesan uji berhasil dikirim ke {$digits}.");
    }

    /**
     * Masukkan kembali pesan outbox berstatus `failed` milik tenant aktif ke
     * antrean pengiriman.
     */
    public function retry(WaMessage $waMessage): RedirectResponse
    {
        Gate::authorize('whatsapp.update');

        $tenant = Tenant::current();

        abort_if(
            $tenant === null || (string) $waMessage->tenant_id !== (string) $tenant->getKey(),
            404,
        );

        if ($waMessage->status !== WaMessageStatus::Failed) {
            return back()->with('error', 'Hanya pesan berstatus gagal yang dapat dikirim ulang.');
        }

        $waMessage->forceFill([
            'status' => WaMessageStatus::Pending,
            'last_error' => null,
        ])->save();

        SendWaMessageJob::dispatch($waMessage->getKey());

        AuditEvent::recordSystem(
            subjectType: 'wa_message',
            subjectId: (string) $waMessage->getKey(),
            actor: request()->user(),
            action: 'whatsapp.outbox.retry',
            context: ['phone' => $waMessage->phone, 'event' => $waMessage->event],
            tenantId: (string) $tenant->getKey(),
        );

        return back()->with('success', 'Pesan dimasukkan kembali ke antrean pengiriman WhatsApp.');
    }

    /**
     * @return array<string, mixed>|null
     */
    private function currentSession(): ?array
    {
        $session = TenantWaSession::first(); // scope tenant aktif

        if ($session === null) {
            return null;
        }

        return [
            'session_name' => $session->session_name,
            'phone_number' => $session->phone_number,
            'status' => $session->status->value,
            'status_label' => $session->status->label(),
            'last_connected_at' => $session->last_connected_at?->toIso8601String(),
            'last_synced_at' => $session->last_synced_at?->toIso8601String(),
        ];
    }
}
