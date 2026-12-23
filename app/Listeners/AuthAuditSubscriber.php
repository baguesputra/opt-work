<?php

namespace App\Listeners;

use App\Models\AuditEvent;
use App\Models\User;
use Illuminate\Auth\Events\Failed;
use Illuminate\Auth\Events\Login;
use Illuminate\Auth\Events\Logout;
use Illuminate\Events\Dispatcher;

/**
 * Mencatat event autentikasi standar Laravel (Login, Failed, Logout) ke
 * `audit_events` secara fail-safe dan tanpa pernah menyimpan password.
 */
class AuthAuditSubscriber
{
    public function handleLogin(Login $event): void
    {
        $user = $event->user instanceof User ? $event->user : null;

        AuditEvent::recordSystem(
            subjectType: 'auth',
            subjectId: (string) $event->user->getAuthIdentifier(),
            actor: $user,
            action: 'auth.login',
            context: [
                'guard' => $event->guard,
                'provider' => $user?->auth_provider ?? 'local',
            ],
            tenantId: $user?->tenant_id,
        );
    }

    public function handleFailed(Failed $event): void
    {
        $user = $event->user instanceof User ? $event->user : null;
        $identifier = (string) (
            $event->credentials['email']
            ?? $event->credentials['username']
            ?? $event->credentials['login']
            ?? $user?->email
            ?? 'unknown'
        );

        AuditEvent::recordSystem(
            subjectType: 'auth',
            subjectId: $identifier,
            actor: $user,
            action: 'auth.login.failed',
            context: [
                'guard' => $event->guard,
            ],
            tenantId: $user?->tenant_id,
            actorEmail: $identifier,
        );
    }

    public function handleLogout(Logout $event): void
    {
        if (! $event->user instanceof User) {
            return;
        }

        AuditEvent::recordSystem(
            subjectType: 'auth',
            subjectId: (string) $event->user->getAuthIdentifier(),
            actor: $event->user,
            action: 'auth.logout',
            context: [
                'guard' => $event->guard,
            ],
            tenantId: $event->user->tenant_id,
        );
    }

    /**
     * @return array<class-string, string>
     */
    public function subscribe(Dispatcher $events): array
    {
        return [
            Login::class => 'handleLogin',
            Failed::class => 'handleFailed',
            Logout::class => 'handleLogout',
        ];
    }
}
