<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Symfony\Component\HttpFoundation\Response;

class EnsureLocalLoginAllowed
{
    public function handle(Request $request, Closure $next): Response
    {
        if (! $request->is('login') || $request->user() !== null) {
            return $next($request);
        }

        $ssoConfigured = (bool) config('auth.sso.enabled', true)
            && (filled(config('services.saml2.metadata')) || filled(config('services.saml2.acs')));

        if (config('auth.mode', 'local') === 'sso' && $ssoConfigured) {
            $isLocalBypass = $request->query('local') === '1' || $request->input('local') === '1';

            if ($isLocalBypass && config('auth.allow_local_login', false)) {
                return $next($request);
            }

            if ($request->header('X-Inertia')) {
                return Inertia::location(route('saml.redirect'));
            }

            return redirect()->route('saml.redirect');
        }

        return $next($request);
    }
}
