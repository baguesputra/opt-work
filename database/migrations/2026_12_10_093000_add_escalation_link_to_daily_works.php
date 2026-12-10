<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Tautan eskalasi dua arah dari Daily Work -> Work Order untuk mendukung
 * alur Aktivitas Mandiri (self_log) & eskalasi temuan lapangan ke tiket WO.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('daily_works', function (Blueprint $table) {
            $table->foreignUuid('escalated_work_order_id')
                ->nullable()
                ->after('template_id')
                ->constrained('work_orders')
                ->nullOnDelete();
            $table->timestamp('escalated_at')->nullable()->after('escalated_work_order_id');
            $table->foreignId('escalated_by')
                ->nullable()
                ->after('escalated_at')
                ->constrained('users')
                ->nullOnDelete();

            $table->unique(['escalated_work_order_id'], 'daily_works_escalated_wo_unique');
        });
    }

    public function down(): void
    {
        Schema::table('daily_works', function (Blueprint $table) {
            $table->dropUnique('daily_works_escalated_wo_unique');
            $table->dropConstrainedForeignId('escalated_by');
            $table->dropConstrainedForeignId('escalated_work_order_id');
            $table->dropColumn('escalated_at');
        });
    }
};
