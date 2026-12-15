<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('departments', function (Blueprint $table): void {
            $table->string('default_dispatch_mode', 20)
                ->default('specific')
                ->after('is_active');
        });

        Schema::table('work_orders', function (Blueprint $table): void {
            $table->string('dispatch_mode', 20)
                ->default('specific')
                ->after('hod_action')
                ->index();
            $table->foreignUuid('target_position_id')
                ->nullable()
                ->after('target_division_id')
                ->constrained('positions')
                ->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('work_orders', function (Blueprint $table): void {
            $table->dropForeign(['target_position_id']);
            $table->dropIndex(['dispatch_mode']);
            $table->dropColumn(['dispatch_mode', 'target_position_id']);
        });

        Schema::table('departments', function (Blueprint $table): void {
            $table->dropColumn('default_dispatch_mode');
        });
    }
};
