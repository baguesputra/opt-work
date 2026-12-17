<!DOCTYPE html>
<html lang="{{ str_replace('_', '-', app()->getLocale()) }}" @class(['dark'=> ($appearance ?? 'system') == 'dark'])>

<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="csrf-token" content="{{ csrf_token() }}">

    {{-- Inline script to detect system dark mode preference and apply it immediately --}}
    <script>
        (function() {
            const appearance = '{{ $appearance ?? "system" }}';

            if (appearance === 'system') {
                const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;

                if (prefersDark) {
                    document.documentElement.classList.add('dark');
                }
            }
        })();
    </script>

    {{-- Inline style to set the HTML background color based on our theme in app.css --}}
    <style>
        html {
            background-color: #f3f4f5;
        }

        html.dark {
            background-color: #0d1117;
        }
    </style>

    <link rel="icon" href="/images/ikon.png" type="image/png">
    <link rel="apple-touch-icon" href="/images/ikon.png">

    {{-- WIS 2.0 typefaces (IBM Plex Sans & IBM Plex Mono) are self-hosted via laravel-vite-plugin/fonts in vite.config.ts --}}

    @viteReactRefresh
    @vite(['resources/css/app.css', 'resources/js/app.tsx', "resources/js/pages/{$page['component']}.tsx"])
    @php
        $rawAppTitle = trim((string) config('app.name', 'WIS 2.0'));
        $appTitle = $rawAppTitle === '' || preg_match('/^(laravel|opti[-_\s]?works?)$/i', $rawAppTitle)
            ? 'WIS 2.0'
            : $rawAppTitle;
    @endphp
    <x-inertia::head>
        <title>{{ $appTitle }}</title>
    </x-inertia::head>
</head>

<body class="font-sans antialiased">
    <x-inertia::app />
</body>

</html>