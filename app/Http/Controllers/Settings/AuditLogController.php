<?php

namespace App\Http\Controllers\Settings;

use App\Http\Controllers\Controller;
use App\Models\AuditEvent;
use App\Models\Tenant;
use App\Models\User;
use App\Support\AuditCatalog;
use App\Support\CsvExport;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Gate;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Pembaca & Ekspor Log Audit sistem (FR-6.3, read-only / append-only).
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

        $validated = $this->validateFilters($request);
        $user = $request->user();
        $isSuperAdmin = (bool) $user?->isSuperAdmin();

        [$baseQuery, $selectedTenantId] = $this->buildTenantScopedQuery($isSuperAdmin, $validated['tenant_id'] ?? null);

        $actionsQuery = clone $baseQuery;
        $statsQuery = clone $baseQuery;
        $anomalyBaseQuery = clone $baseQuery;

        $query = $this->applyFilters(clone $baseQuery, $validated)
            ->orderByDesc('created_at');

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
            $meta = AuditCatalog::describe($event->action);

            return [
                'id' => $event->getKey(),
                'action' => $event->action,
                'action_label' => $meta['label'],
                'category' => $meta['category'],
                'category_label' => $meta['category_label'],
                'severity' => $meta['severity'],
                'severity_label' => $meta['severity_label'],
                'actor_name' => $actor?->name,
                'actor_email' => $event->actor_email ?? $actor?->email,
                'tenant_code' => $tenant?->code,
                'tenant_name' => $tenant?->name,
                'subject_type' => class_basename((string) $event->subject_type),
                'subject_id' => $event->subject_id,
                'ip_address' => $event->ip_address,
                'user_agent' => $event->user_agent,
                'user_agent_short' => AuditCatalog::summarizeUserAgent($event->user_agent),
                'before' => $event->before,
                'after' => $event->after,
                'context' => $event->context,
                'created_at' => $event->created_at?->toIso8601String(),
            ];
        });

        // MySQL strict-mode safe DISTINCT query: never order by created_at.
        $actions = $actionsQuery
            ->reorder('action')
            ->select('action')
            ->distinct()
            ->limit(100)
            ->pluck('action')
            ->values()
            ->all();

        $stats = [
            'total' => (clone $statsQuery)->count(),
            'securityAlerts24h' => (clone $statsQuery)
                ->whereIn('action', AuditCatalog::securityAlertActions())
                ->where('created_at', '>=', now()->subDay())
                ->count(),
            'accessChanges' => (clone $statsQuery)
                ->whereIn('action', AuditCatalog::actionsForCategory('rbac'))
                ->count(),
            'exportsAndDeletes' => (clone $statsQuery)
                ->whereIn('action', AuditCatalog::actionsForCategory('data'))
                ->count(),
        ];

        $anomalies = $this->detectAnomalies($anomalyBaseQuery);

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
            'categories' => AuditCatalog::categoryOptions(),
            'severities' => AuditCatalog::severityOptions(),
            'stats' => $stats,
            'anomalies' => $anomalies,
            'tenants' => $tenants,
            'isSuperAdmin' => $isSuperAdmin,
            'filters' => [
                'search' => $validated['search'] ?? '',
                'action' => $validated['action'] ?? null,
                'category' => $validated['category'] ?? null,
                'severity' => $validated['severity'] ?? null,
                'tenant_id' => $isSuperAdmin ? ($selectedTenantId ?? 'all') : null,
                'from' => $validated['from'] ?? null,
                'to' => $validated['to'] ?? null,
            ],
        ]);
    }

    /**
     * Ekspor CSV Log Audit (UTF-8 BOM) sesuai filter aktif; aksi ekspornya
     * sendiri otomatis dicatat ke `audit_events`.
     */
    public function export(Request $request): StreamedResponse
    {
        Gate::authorize('audit.read');

        $validated = $this->validateFilters($request);
        $user = $request->user();
        $isSuperAdmin = (bool) $user?->isSuperAdmin();

        [$baseQuery, $selectedTenantId] = $this->buildTenantScopedQuery($isSuperAdmin, $validated['tenant_id'] ?? null);
        $query = $this->applyFilters($baseQuery, $validated)->orderByDesc('created_at');

        AuditEvent::recordSystem(
            subjectType: 'report',
            subjectId: 'audit-logs',
            actor: $user,
            action: 'report.export.audit_logs',
            context: [
                'tenant_id' => $selectedTenantId,
                'filters' => array_filter($validated, fn ($v) => filled($v)),
            ],
        );

        $headers = [
            'Waktu',
            'Severity',
            'Kategori',
            'Aksi',
            'Label Aksi',
            'Email Aktor',
            'Objek',
            'ID Objek',
            'IP Address',
            'Browser / OS',
            'Cabang ID',
            'Before (JSON)',
            'After (JSON)',
            'Context (JSON)',
        ];

        $rows = (function () use ($query) {
            foreach ($query->limit(5000)->cursor() as $event) {
                $meta = AuditCatalog::describe($event->action);
                yield [
                    $event->created_at?->toDateTimeString(),
                    $meta['severity_label'],
                    $meta['category_label'],
                    $event->action,
                    $meta['label'],
                    $event->actor_email,
                    class_basename((string) $event->subject_type),
                    $event->subject_id,
                    $event->ip_address,
                    AuditCatalog::summarizeUserAgent($event->user_agent),
                    $event->tenant_id,
                    $event->before !== null ? json_encode($event->before, JSON_UNESCAPED_UNICODE) : null,
                    $event->after !== null ? json_encode($event->after, JSON_UNESCAPED_UNICODE) : null,
                    $event->context !== null ? json_encode($event->context, JSON_UNESCAPED_UNICODE) : null,
                ];
            }
        })();

        $suffix = Tenant::current()?->code ?? 'semua';

        return CsvExport::stream("audit-logs-{$suffix}-".now()->format('Ymd').'.csv', $headers, $rows);
    }

    /**
     * @return array<string, mixed>
     */
    private function validateFilters(Request $request): array
    {
        return $request->validate([
            'search' => ['nullable', 'string', 'max:255'],
            'action' => ['nullable', 'string', 'max:120'],
            'category' => ['nullable', 'in:'.implode(',', array_keys(AuditCatalog::CATEGORIES))],
            'severity' => ['nullable', 'in:'.implode(',', array_keys(AuditCatalog::SEVERITIES))],
            'tenant_id' => ['nullable', 'string', 'max:64'],
            'from' => ['nullable', 'date'],
            'to' => ['nullable', 'date'],
        ]);
    }

    /**
     * @return array{0: Builder<AuditEvent>, 1: string|null}
     */
    private function buildTenantScopedQuery(bool $isSuperAdmin, ?string $requestedTenantId): array
    {
        $activeTenant = Tenant::current();
        $selectedTenantId = $requestedTenantId;
        $query = AuditEvent::query();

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

        return [$query, $selectedTenantId];
    }

    /**
     * @param  Builder<AuditEvent>  $query
     * @param  array<string, mixed>  $validated
     * @return Builder<AuditEvent>
     */
    private function applyFilters(Builder $query, array $validated): Builder
    {
        if (filled($validated['action'] ?? null)) {
            $query->where('action', $validated['action']);
        }

        if (filled($validated['category'] ?? null)) {
            $catActions = AuditCatalog::actionsForCategory((string) $validated['category']);
            if ($catActions === []) {
                $query->whereRaw('1 = 0');
            } else {
                $query->whereIn('action', $catActions);
            }
        }

        if (filled($validated['severity'] ?? null)) {
            $sevActions = AuditCatalog::actionsForSeverity((string) $validated['severity']);
            if ($sevActions === []) {
                $query->whereRaw('1 = 0');
            } else {
                $query->whereIn('action', $sevActions);
            }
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

        return $query;
    }

    /**
     * Pilar 4 — Deteksi anomali ringan: lonjakan >= 5 kejadian login gagal,
     * SSO ditolak, atau 403 access.denied dari IP/email yang sama dalam 15 menit.
     *
     * @param  Builder<AuditEvent>  $baseQuery
     * @return list<array{type: 'ip'|'email', identifier: string, count: int, last_seen_at: string|null}>
     */
    private function detectAnomalies(Builder $baseQuery): array
    {
        $since = now()->subMinutes(15);
        $alertActions = AuditCatalog::securityAlertActions();

        $byIp = (clone $baseQuery)
            ->reorder()
            ->whereIn('action', $alertActions)
            ->where('created_at', '>=', $since)
            ->whereNotNull('ip_address')
            ->where('ip_address', '!=', '')
            ->selectRaw('ip_address as identifier, COUNT(*) as hits, MAX(created_at) as last_seen_at')
            ->groupBy('ip_address')
            ->havingRaw('COUNT(*) >= 5')
            ->orderByDesc('hits')
            ->limit(5)
            ->get()
            ->map(fn ($row): array => [
                'type' => 'ip',
                'identifier' => (string) $row->identifier,
                'count' => (int) $row->hits,
                'last_seen_at' => $row->last_seen_at ? Carbon::parse($row->last_seen_at)->toIso8601String() : null,
            ]);

        $byEmail = (clone $baseQuery)
            ->reorder()
            ->whereIn('action', $alertActions)
            ->where('created_at', '>=', $since)
            ->whereNotNull('actor_email')
            ->where('actor_email', '!=', '')
            ->selectRaw('actor_email as identifier, COUNT(*) as hits, MAX(created_at) as last_seen_at')
            ->groupBy('actor_email')
            ->havingRaw('COUNT(*) >= 5')
            ->orderByDesc('hits')
            ->limit(5)
            ->get()
            ->map(fn ($row): array => [
                'type' => 'email',
                'identifier' => (string) $row->identifier,
                'count' => (int) $row->hits,
                'last_seen_at' => $row->last_seen_at ? Carbon::parse($row->last_seen_at)->toIso8601String() : null,
            ]);

        return $byIp->concat($byEmail)->values()->all();
    }
}
