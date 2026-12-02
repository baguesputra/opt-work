import Echo from 'laravel-echo';
import Pusher from 'pusher-js';

// Browser-only module: the @inertiajs/vite dev SSR evaluates this import
// graph in Node, where `window` does not exist. Skip Echo instantiation when
// `VITE_REVERB_APP_KEY` is unset (e.g. local dev with BROADCAST_CONNECTION=log)
// so pusher-js does not crash the whole app before Inertia mounts.
const reverbAppKey = import.meta.env.VITE_REVERB_APP_KEY;

if (typeof window !== 'undefined' && reverbAppKey) {
    window.Pusher = Pusher;

    window.Echo = new Echo({
        broadcaster: 'reverb',
        key: reverbAppKey,
        wsHost: import.meta.env.VITE_REVERB_HOST,
        wsPort: import.meta.env.VITE_REVERB_PORT ?? 80,
        wssPort: import.meta.env.VITE_REVERB_PORT ?? 443,
        forceTLS: (import.meta.env.VITE_REVERB_SCHEME ?? 'https') === 'https',
        enabledTransports: ['ws', 'wss'],
    });
}
