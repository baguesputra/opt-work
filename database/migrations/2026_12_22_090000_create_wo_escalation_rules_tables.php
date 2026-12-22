<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('wo_escalation_rules', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained('tenants')->cascadeOnDelete();
            $table->unsignedSmallInteger('days_overdue');
            $table->string('label', 120);
            $table->boolean('include_target_hod')->default(false);
            $table->boolean('is_active')->default(true);
            $table->unsignedSmallInteger('sort_order')->default(0);
            $table->timestamps();

            $table->unique(['tenant_id', 'days_overdue'], 'wo_esc_rules_tenant_days_unique');
        });

        Schema::create('wo_escalation_rule_employees', function (Blueprint $table): void {
            $table->foreignUuid('wo_escalation_rule_id')->constrained('wo_escalation_rules')->cascadeOnDelete();
            $table->foreignUuid('employee_id')->constrained('employees')->cascadeOnDelete();
            $table->timestamps();

            $table->primary(['wo_escalation_rule_id', 'employee_id'], 'wo_esc_rule_emp_primary');
        });

        Schema::create('wo_escalation_logs', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained('tenants')->cascadeOnDelete();
            $table->foreignUuid('work_order_id')->constrained('work_orders')->cascadeOnDelete();
            $table->foreignUuid('wo_escalation_rule_id')->nullable()->constrained('wo_escalation_rules')->nullOnDelete();
            $table->unsignedSmallInteger('days_overdue_snapshot');
            $table->string('rule_label_snapshot', 120);
            $table->unsignedSmallInteger('extend_cycle')->default(0);
            $table->json('recipients_snapshot')->nullable();
            $table->boolean('used_fallback')->default(false);
            $table->timestamp('sent_at');
            $table->timestamps();

            $table->unique(['work_order_id', 'wo_escalation_rule_id', 'extend_cycle'], 'wo_esc_logs_unique_cycle');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('wo_escalation_logs');
        Schema::dropIfExists('wo_escalation_rule_employees');
        Schema::dropIfExists('wo_escalation_rules');
    }
};
