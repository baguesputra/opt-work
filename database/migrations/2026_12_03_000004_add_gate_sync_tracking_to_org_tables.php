<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('employees', function (Blueprint $table) {
            if (! Schema::hasColumn('employees', 'is_active')) {
                $table->boolean('is_active')->default(true)->after('banned_at');
                $table->index('is_active');
            }

            if (! Schema::hasColumn('employees', 'gate_synced_at')) {
                $table->timestamp('gate_synced_at')->nullable()->after('is_active');
            }

            if (! Schema::hasColumn('employees', 'gate_miss_count')) {
                $table->unsignedTinyInteger('gate_miss_count')->default(0)->after('gate_synced_at');
            }
        });

        Schema::table('positions', function (Blueprint $table) {
            if (! Schema::hasColumn('positions', 'is_active')) {
                $table->boolean('is_active')->default(true)->after('is_vacant');
                $table->index('is_active');
            }
        });

        // Deduplicate any duplicate (tenant_id, optigate_position_id) rows before adding unique index.
        if (Schema::hasColumn('positions', 'optigate_position_id')) {
            $duplicates = DB::table('positions')
                ->select('tenant_id', 'optigate_position_id')
                ->whereNotNull('optigate_position_id')
                ->groupBy('tenant_id', 'optigate_position_id')
                ->havingRaw('COUNT(*) > 1')
                ->get();

            foreach ($duplicates as $dup) {
                $rows = DB::table('positions')
                    ->where('tenant_id', $dup->tenant_id)
                    ->where('optigate_position_id', $dup->optigate_position_id)
                    ->orderBy('created_at')
                    ->orderBy('id')
                    ->get(['id']);

                $keepId = $rows->first()?->id;
                $removeIds = $rows->skip(1)->pluck('id')->all();

                if ($keepId && $removeIds !== []) {
                    DB::table('employees')->whereIn('position_id', $removeIds)->update(['position_id' => $keepId]);
                    DB::table('positions')->whereIn('parent_position_id', $removeIds)->update(['parent_position_id' => $keepId]);
                    DB::table('positions')->whereIn('id', $removeIds)->delete();
                }
            }

            if (! Schema::hasIndex('positions', ['tenant_id', 'optigate_position_id'], 'unique')) {
                Schema::table('positions', function (Blueprint $table) {
                    $table->unique(['tenant_id', 'optigate_position_id']);
                });
            }
        }

        Schema::table('tenants', function (Blueprint $table) {
            if (! Schema::hasColumn('tenants', 'last_employee_synced_at')) {
                $table->timestamp('last_employee_synced_at')->nullable()->after('last_position_synced_at');
            }
        });
    }

    public function down(): void
    {
        Schema::table('tenants', function (Blueprint $table) {
            if (Schema::hasColumn('tenants', 'last_employee_synced_at')) {
                $table->dropColumn('last_employee_synced_at');
            }
        });

        if (Schema::hasIndex('positions', ['tenant_id', 'optigate_position_id'], 'unique')) {
            Schema::table('positions', function (Blueprint $table) {
                $table->dropUnique(['tenant_id', 'optigate_position_id']);
            });
        }

        Schema::table('positions', function (Blueprint $table) {
            if (Schema::hasColumn('positions', 'is_active')) {
                $table->dropIndex(['is_active']);
                $table->dropColumn('is_active');
            }
        });

        Schema::table('employees', function (Blueprint $table) {
            if (Schema::hasColumn('employees', 'is_active')) {
                $table->dropIndex(['is_active']);
            }

            $cols = array_values(array_filter(
                ['is_active', 'gate_synced_at', 'gate_miss_count'],
                fn (string $col) => Schema::hasColumn('employees', $col),
            ));

            if ($cols !== []) {
                $table->dropColumn($cols);
            }
        });
    }
};
