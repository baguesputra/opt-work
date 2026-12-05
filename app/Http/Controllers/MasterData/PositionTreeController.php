<?php

namespace App\Http\Controllers\MasterData;

use App\Http\Controllers\Controller;
use App\Models\Position;
use App\Models\Tenant;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Inertia\Inertia;
use Inertia\Response;

class PositionTreeController extends Controller
{
    /**
     * Display the position hierarchy tree.
     */
    public function index(Request $request): Response
    {
        Gate::authorize('position.read');

        $tenant = tenant();

        // Get root positions (those without parent, or with is_direct=true)
        $rootPositions = Position::query()
            ->where('tenant_id', $tenant->id)
            ->where(function ($q) {
                $q->whereNull('parent_position_id')
                    ->orWhere('is_direct', true);
            })
            ->withCount('employees')
            ->with([
                'department',
                'division',
                'children' => function ($q) {
                    $q->withCount('employees')->with(['department', 'division', 'children' => function ($q2) {
                        $q2->withCount('employees')->with(['department', 'division', 'children' => function ($q3) {
                            $q3->withCount('employees')->with(['department', 'division', 'children' => function ($q4) {
                                $q4->withCount('employees')->with(['department', 'division']);
                            }]);
                        }]);
                    }]);
                },
            ])
            ->orderBy('level')
            ->orderBy('nama_position')
            ->get();

        return Inertia::render('positions/tree', [
            'rootPositions' => $rootPositions,
        ]);
    }

    /**
     * Get tree data for a specific root position (for AJAX loading).
     */
    public function show(Request $request, Position $position): Response
    {
        Gate::authorize('position.read');

        $tenant = tenant();

        // Verify position belongs to tenant
        abort_unless($position->tenant_id === $tenant->id, 404);

        $position->loadCount('employees');
        $position->load([
            'department',
            'division',
            'parentPosition',
            'children' => function ($q) {
                $q->withCount('employees')->with(['department', 'division', 'children' => function ($q2) {
                    $q2->withCount('employees')->with(['department', 'division', 'children' => function ($q3) {
                        $q3->withCount('employees')->with(['department', 'division', 'children' => function ($q4) {
                            $q4->withCount('employees')->with(['department', 'division']);
                        }]);
                    }]);
                }]);
            }]);

        return Inertia::render('positions/tree', [
            'rootPositions' => collect([$position]),
            'initialRoot' => $position->id,
        ]);
    }
}
