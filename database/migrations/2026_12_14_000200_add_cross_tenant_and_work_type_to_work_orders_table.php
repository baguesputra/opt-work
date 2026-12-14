<?php

use App\Models\WorkType;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('work_orders', function (Blueprint $table): void {
            // Cabang tujuan (default sama dengan tenant_id pengaju untuk WO lama)
            $table->string('target_tenant_id')->nullable()->after('tenant_id');
            // Izinkan divisi independen (tanpa departemen induk, mis. Asset / Sekretaris)
            $table->uuid('target_department_id')->nullable()->change();
            $table->foreignUuid('target_division_id')
                ->nullable()
                ->after('target_department_id')
                ->constrained('divisions')
                ->nullOnDelete();
            $table->foreignUuid('work_type_id')
                ->nullable()
                ->after('damage_type')
                ->constrained('work_types')
                ->nullOnDelete();
        });

        // Backfill target_tenant_id dari tenant_id (pembuat WO lama selalu se-cabang)
        DB::table('work_orders')
            ->whereNull('target_tenant_id')
            ->update(['target_tenant_id' => DB::raw('tenant_id')]);

        // Backfill best-effort work_type_id dari kolom legacy damage_type
        $workTypesByCode = WorkType::query()->pluck('id', 'code');
        $otherId = $workTypesByCode->get('lain_lain');

        if ($workTypesByCode->isNotEmpty()) {
            DB::table('work_orders')
                ->whereNull('work_type_id')
                ->whereNotNull('damage_type')
                ->where('damage_type', '!=', '')
                ->orderBy('id')
                ->select(['id', 'damage_type'])
                ->chunkById(100, function ($rows) use ($workTypesByCode, $otherId): void {
                    foreach ($rows as $row) {
                        $raw = mb_strtolower(trim((string) $row->damage_type));
                        $matchedCode = match (true) {
                            str_contains($raw, 'sipil') || str_contains($raw, 'bangunan') || str_contains($raw, 'plafon') => 'sipil',
                            str_contains($raw, 'electr') || str_contains($raw, 'listrik') || str_contains($raw, 'lampu') => 'electrical',
                            str_contains($raw, 'mechan') || str_contains($raw, 'mesin') || str_contains($raw, 'hvac') || $raw === 'ac' => 'mechanical',
                            str_contains($raw, 'plumb') || str_contains($raw, 'air') || str_contains($raw, 'pipa') => 'plumbing',
                            str_contains($raw, 'transport') || str_contains($raw, 'lift') || str_contains($raw, 'eskalator') => 'transportasi',
                            str_contains($raw, 'it') || str_contains($raw, 'jaringan') || str_contains($raw, 'cctv') || str_contains($raw, 'printer') => 'it_jaringan',
                            default => null,
                        };

                        $workTypeId = $matchedCode !== null
                            ? ($workTypesByCode->get($matchedCode) ?? $otherId)
                            : $otherId;

                        if ($workTypeId !== null) {
                            DB::table('work_orders')
                                ->where('id', $row->id)
                                ->update(['work_type_id' => $workTypeId]);
                        }
                    }
                });
        }

        Schema::table('work_orders', function (Blueprint $table): void {
            $table->string('target_tenant_id')->nullable(false)->change();
            $table->foreign('target_tenant_id')
                ->references('id')
                ->on('tenants')
                ->cascadeOnDelete();
            $table->index(['target_tenant_id', 'released_at', 'status'], 'work_orders_target_released_status_idx');
        });
    }

    public function down(): void
    {
        Schema::table('work_orders', function (Blueprint $table): void {
            $table->dropIndex('work_orders_target_released_status_idx');
            $table->dropForeign(['target_tenant_id']);
            $table->dropForeign(['target_division_id']);
            $table->dropForeign(['work_type_id']);
            $table->dropColumn(['target_tenant_id', 'target_division_id', 'work_type_id']);
        });
    }
};
