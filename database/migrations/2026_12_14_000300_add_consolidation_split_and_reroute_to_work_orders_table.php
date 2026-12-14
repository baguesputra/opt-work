<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('work_orders', function (Blueprint $table) {
            $table->uuid('parent_work_order_id')
                ->nullable()
                ->after('target_division_id')
                ->index();
            $table->uuid('merged_into_work_order_id')
                ->nullable()
                ->after('parent_work_order_id')
                ->index();
            $table->timestamp('merged_at')
                ->nullable()
                ->after('merged_into_work_order_id');
            $table->unsignedBigInteger('merged_by_user_id')
                ->nullable()
                ->after('merged_at');
            $table->text('merge_notes')
                ->nullable()
                ->after('merged_by_user_id');
            $table->unsignedTinyInteger('reroute_count')
                ->default(0)
                ->after('merge_notes');

            $table->foreign('parent_work_order_id', 'wo_parent_fk')
                ->references('id')
                ->on('work_orders')
                ->nullOnDelete();
            $table->foreign('merged_into_work_order_id', 'wo_merged_into_fk')
                ->references('id')
                ->on('work_orders')
                ->nullOnDelete();
            $table->foreign('merged_by_user_id', 'wo_merged_by_fk')
                ->references('id')
                ->on('users')
                ->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('work_orders', function (Blueprint $table) {
            $table->dropForeign('wo_parent_fk');
            $table->dropForeign('wo_merged_into_fk');
            $table->dropForeign('wo_merged_by_fk');
            $table->dropColumn([
                'parent_work_order_id',
                'merged_into_work_order_id',
                'merged_at',
                'merged_by_user_id',
                'merge_notes',
                'reroute_count',
            ]);
        });
    }
};
