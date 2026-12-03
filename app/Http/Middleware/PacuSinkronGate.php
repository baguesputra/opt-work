<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Cache;
use Symfony\Component\HttpFoundation\Response;

/**
 * Fallback sinkronisasi berkala & antrean JIT berbasis traffic web
 * (digunakan ketika server/lingkungan lokal belum menjalankan cron & queue worker).
 * Matikan via GATE_PACU_ENABLED=false di production jika sudah ada cron.
 */
class PacuSinkronGate
{
    public function handle(Request $request, Closure $next): Response
    {
        $response = $next($request);

        if (app()->runningInConsole() || app()->runningUnitTests()) {
            return $response;
        }

        if (! config('services.gate.pacu_enabled', false)) {
            return $response;
        }

        // Hindari memicu schedule/queue pada endpoint auth/aset atau XHR polling notif.
        if ($request->is('up', 'login', 'logout', 'saml/*', 'auth/sso/*', 'notifications/*', 'broadcasting/*')) {
            return $response;
        }

        try {
            if (! Cache::add('gate_tick_at', now()->timestamp, 60)) {
                return $response;
            }

            Artisan::call('schedule:run');
            Artisan::call('queue:work', [
                '--once' => true,
                '--sleep' => 0,
                '--tries' => 1,
            ]);
        } catch (\Throwable $e) {
            report($e);
        }

        return $response;
    }
}
