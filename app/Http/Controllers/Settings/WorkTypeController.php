<?php

namespace App\Http\Controllers\Settings;

use App\Http\Controllers\Controller;
use App\Models\AuditEvent;
use App\Models\WorkType;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Pengaturan Sistem — Master Global Jenis Pekerjaan Work Order (A5).
 */
class WorkTypeController extends Controller
{
    public function index(): Response
    {
        Gate::authorize('work-type.read');

        $workTypes = WorkType::query()
            ->ordered()
            ->withCount(['workOrders' => fn ($q) => $q->withoutGlobalScope('tenant')])
            ->get()
            ->map(fn (WorkType $type): array => [
                'id' => $type->getKey(),
                'code' => $type->code,
                'name' => $type->name,
                'description' => $type->description,
                'sort_order' => $type->sort_order,
                'is_other' => $type->is_other,
                'is_active' => $type->is_active,
                'work_orders_count' => (int) $type->work_orders_count,
            ]);

        return Inertia::render('settings/work-types/index', [
            'workTypes' => $workTypes,
        ]);
    }

    public function store(Request $request): RedirectResponse
    {
        Gate::authorize('work-type.create');

        $validated = $request->validate([
            'name' => ['required', 'string', 'max:100'],
            'code' => ['nullable', 'string', 'max:50', 'alpha_dash', Rule::unique('work_types', 'code')],
            'description' => ['nullable', 'string', 'max:255'],
            'sort_order' => ['nullable', 'integer', 'min:0', 'max:9999'],
            'is_other' => ['nullable', 'boolean'],
            'is_active' => ['nullable', 'boolean'],
        ]);

        $code = filled($validated['code'] ?? null)
            ? Str::snake(Str::lower((string) $validated['code']))
            : $this->uniqueCodeFromName($validated['name']);

        $workType = DB::transaction(function () use ($request, $validated, $code): WorkType {
            $workType = WorkType::create([
                'code' => $code,
                'name' => trim($validated['name']),
                'description' => filled($validated['description'] ?? null) ? trim((string) $validated['description']) : null,
                'sort_order' => (int) ($validated['sort_order'] ?? ((int) WorkType::query()->max('sort_order') + 10)),
                'is_other' => (bool) ($validated['is_other'] ?? false),
                'is_active' => (bool) ($validated['is_active'] ?? true),
            ]);

            AuditEvent::record(
                $workType,
                $request->user(),
                'work_type.create',
                null,
                [
                    'code' => $workType->code,
                    'name' => $workType->name,
                    'is_active' => (bool) $workType->is_active,
                ],
            );

            return $workType;
        });

        return redirect()
            ->route('work-types.index')
            ->with('success', 'Jenis pekerjaan "'.$workType->name.'" berhasil ditambahkan.');
    }

    public function update(Request $request, WorkType $workType): RedirectResponse
    {
        Gate::authorize('work-type.update');

        $validated = $request->validate([
            'name' => ['required', 'string', 'max:100'],
            'code' => ['nullable', 'string', 'max:50', 'alpha_dash', Rule::unique('work_types', 'code')->ignore($workType->getKey())],
            'description' => ['nullable', 'string', 'max:255'],
            'sort_order' => ['nullable', 'integer', 'min:0', 'max:9999'],
            'is_other' => ['nullable', 'boolean'],
            'is_active' => ['nullable', 'boolean'],
        ]);

        DB::transaction(function () use ($request, $workType, $validated): void {
            $before = [
                'code' => $workType->code,
                'name' => $workType->name,
                'is_other' => (bool) $workType->is_other,
                'is_active' => (bool) $workType->is_active,
            ];

            $workType->update([
                'name' => trim($validated['name']),
                'code' => filled($validated['code'] ?? null)
                    ? Str::snake(Str::lower((string) $validated['code']))
                    : $workType->code,
                'description' => filled($validated['description'] ?? null) ? trim((string) $validated['description']) : null,
                'sort_order' => (int) ($validated['sort_order'] ?? $workType->sort_order),
                'is_other' => array_key_exists('is_other', $validated) ? (bool) $validated['is_other'] : $workType->is_other,
                'is_active' => array_key_exists('is_active', $validated) ? (bool) $validated['is_active'] : $workType->is_active,
            ]);

            AuditEvent::record(
                $workType,
                $request->user(),
                'work_type.update',
                $before,
                [
                    'code' => $workType->code,
                    'name' => $workType->name,
                    'is_other' => (bool) $workType->is_other,
                    'is_active' => (bool) $workType->is_active,
                ],
            );
        });

        return redirect()
            ->route('work-types.index')
            ->with('success', 'Jenis pekerjaan "'.$workType->name.'" diperbarui.');
    }

    public function destroy(WorkType $workType): RedirectResponse
    {
        Gate::authorize('work-type.delete');

        if ($workType->workOrders()->exists()) {
            return back()->with('error', 'Jenis pekerjaan ini sudah dipakai pada Work Order. Nonaktifkan saja agar histori WO lama tetap utuh.');
        }

        $name = $workType->name;
        DB::transaction(function () use ($request, $workType): void {
            AuditEvent::record(
                $workType,
                $request->user(),
                'work_type.delete',
                ['code' => $workType->code, 'name' => $workType->name],
                null,
            );
            $workType->delete();
        });

        return redirect()
            ->route('work-types.index')
            ->with('success', 'Jenis pekerjaan "'.$name.'" dihapus.');
    }

    private function uniqueCodeFromName(string $name): string
    {
        $base = Str::slug(Str::ascii($name), '_') ?: 'jenis';
        $base = Str::limit($base, 42, '');

        $candidate = $base;
        $suffix = 2;

        while (WorkType::query()->where('code', $candidate)->exists()) {
            $candidate = Str::limit($base, 40, '').'_'.$suffix;
            $suffix++;
        }

        return $candidate;
    }
}
