<?php

namespace App\Http\Controllers\Settings;

use App\Http\Controllers\Controller;
use App\Models\AuditEvent;
use App\Models\Tenant;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Gate;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Pembaca Log Audit sistem (FR-6.3, read-only / append-only).
 *
 * Isolasi tenant: `audit_events` tidak memakai BelongsToTenant, sehingga
 * non-super-admin WAJIB dibatasi ke tenant aktif (fail-closed bila null).
 * Super admin dapat memantau lintas cabang dan memfilter per cabang.
 */
class AuditLogController extends Controller
{
    public function index(Request $request): Response
    {
        Gate::authorize('audit.read');

        $validated = $request->validate([
            'search' => ['nullable', 'string', 'max:255'],
            'action' => ['nullable', 'string', 'max:120'],
            'tenant_id' => ['nullable', 'string', 'max:64'],
            'from' => ['nullable', 'date'],
            'to' => ['nullable', 'date'],
        ]);

        $user = $request->user();
        $isSuperAdmin = (bool) $user?->isSuperAdmin();
        $activeTenant = Tenant::current();

        $selectedTenantId = $validated['tenant_id'] ?? null;

        $query = AuditEvent::query()->orderByDesc('created_at');

        if (! $isSuperAdmin) {
            if ($activeTenant === null) {
                $query->whereRaw('1 = 0');
            } else {
                $query->where('tenant_id', $activeTenant->getKey());
            }
        } elseif (filled($selectedTenantId) && $selectedTenantId !== 'all') {
            $query->where('tenant_id', $selectedTenantId);
        } elseif ($selectedTenantId === null && $activeTenant !== null) {
            $query->where('tenant_id', $activeTenant->getKey());
            $selectedTenantId = (string) $activeTenant->getKey();
        }

        $actionsQuery = clone $query;

        if (filled($validated['action'] ?? null)) {
            $query->where('action', $validated['action']);
        }

        if (filled($validated['search'] ?? null)) {
            $term = trim((string) $validated['search']);
            $query->where(function (Builder $sub) use ($term): void {
                $sub->where('actor_email', 'like', "%{$term}%")
                    ->orWhere('action', 'like', "%{$term}%")
                    ->orWhere('subject_type', 'like', "%{$term}%")
                    ->orWhere('subject_id', 'like', "%{$term}%")
                    ->orWhere('ip_address', 'like', "%{$term}%");
            });
        }

        if (filled($validated['from'] ?? null)) {
            $query->where('created_at', '>=', Carbon::parse($validated['from'])->startOfDay());
        }

        if (filled($validated['to'] ?? null)) {
            $query->where('created_at', '<=', Carbon::parse($validated['to'])->endOfDay());
        }

        $paginator = $query->paginate(25)->withQueryString();

        $actorIds = $paginator->getCollection()
            ->pluck('actor_user_id')
            ->filter()
            ->unique()
            ->values();

        $actorsById = $actorIds->isNotEmpty()
            ? User::query()
                ->whereIn('id', $actorIds->all())
                ->get(['id', 'name', 'email'])
                ->keyBy('id')
            : collect();

        $tenantIds = $paginator->getCollection()
            ->pluck('tenant_id')
            ->filter()
            ->unique()
            ->values();

        $tenantsById = $tenantIds->isNotEmpty()
            ? Tenant::query()
                ->whereIn('id', $tenantIds->all())
                ->get(['id', 'code', 'name'])
                ->keyBy('id')
            : collect();

        $events = $paginator->through(function (AuditEvent $event) use ($actorsById, $tenantsById): array {
            $actor = $event->actor_user_id ? $actorsById->get($event->actor_user_id) : null;
            $tenant = $event->tenant_id ? $tenantsById->get($event->tenant_id) : null;

            return [
                'id' => $event->getKey(),
                'action' => $event->action,
                'actor_name' => $actor?->name,
                'actor_email' => $event->actor_email ?? $actor?->email,
                'tenant_code' => $tenant?->code,
                'tenant_name' => $tenant?->name,
                'subject_type' => class_basename((string) $event->subject_type),
                'subject_id' => $event->subject_id,
                'ip_address' => $event->ip_address,
                'user_agent' => $event->user_agent,
                'before' => $event->before,
                'after' => $event->after,
                'context' => $event->context,
                'created_at' => $event->created_at?->toIso8601String(),
            ];
        });

        $actions = $actionsQuery
            ->select('action')
            ->distinct()
            ->orderBy('action')
            ->limit(100)
            ->pluck('action')
            ->values()
            ->all();

        $tenants = $isSuperAdmin
            ? Tenant::query()
                ->orderBy('name')
                ->get(['id', 'code', 'name'])
                ->map(fn (Tenant $t): array => [
                    'id' => (string) $t->getKey(),
                    'code' => $t->code,
                    'name' => $t->name,
                ])
                ->values()
                ->all()
            : [];

        return Inertia::render('settings/audit-logs/index', [
            'events' => $events,
            'actions' => $actions,
            'tenants' => $tenants,
            'isSuperAdmin' => $isSuperAdmin,
            'filters' => [
                'search' => $validated['search'] ?? '',
                'action' => $validated['action'] ?? null,
                'tenant_id' => $isSuperAdmin ? ($selectedTenantId ?? 'all') : null,
                'from' => $validated['from'] ?? null,
                'to' => $validated['to'] ?? null,
            ],
        ]);
    }
}
