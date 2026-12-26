<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('work_order_holds', function (Blueprint $table): void {
            $table->string('approval_status', 24)->default('approved')->after('category');
            $table->foreignId('approved_by_user_id')->nullable()->after('resolved_by_user_id')->constrained('users')->nullOnDelete();
            $table->timestamp('decided_at')->nullable()->after('approved_by_user_id');
            $table->text('decision_notes')->nullable()->after('decided_at');
            $table->json('prerequisite_payload')->nullable()->after('blocking_work_order_id');
            $table->timestamp('started_at')->nullable()->change();

            $table->index(['tenant_id', 'approval_status', 'created_at'], 'wo_holds_tenant_approval_idx');
        });
    }

    public function down(): void
    {
        Schema::table('work_order_holds', function (Blueprint $table): void {
            $table->dropIndex('wo_holds_tenant_approval_idx');
            $table->dropConstrainedForeignId('approved_by_user_id');
            $table->dropColumn([
                'approval_status',
                'decided_at',
                'decision_notes',
                'prerequisite_payload',
            ]);
        });
    }
};
