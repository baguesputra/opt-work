<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('work_orders', function (Blueprint $table) {
            $table->unsignedTinyInteger('progress_percent')->default(0)->after('status_pekerjaan');
            $table->timestamp('on_hold_at')->nullable()->after('progress_percent');
            $table->string('on_hold_previous_status', 32)->nullable()->after('on_hold_at');
            $table->unsignedInteger('total_hold_minutes')->default(0)->after('on_hold_previous_status');
        });

        Schema::create('work_order_work_logs', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('tenant_id');
            $table->foreignUuid('work_order_id')->constrained('work_orders')->cascadeOnDelete();
            $table->foreignUuid('employee_id')->nullable()->constrained('employees')->nullOnDelete();
            $table->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->date('work_date');
            $table->string('shift_label', 32)->nullable();
            $table->string('entry_type', 24)->default('shift_done');
            $table->timestamp('started_at')->nullable();
            $table->timestamp('ended_at')->nullable();
            $table->unsignedInteger('duration_minutes')->default(0);
            $table->unsignedTinyInteger('progress_percent')->nullable();
            $table->text('summary');
            $table->text('handover_notes')->nullable();
            $table->json('photos')->nullable();
            $table->timestamps();

            $table->index(['work_order_id', 'created_at']);
            $table->index(['tenant_id', 'employee_id', 'work_date']);
            $table->foreign('tenant_id')->references('id')->on('tenants')->cascadeOnDelete();
        });

        Schema::create('work_order_holds', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('tenant_id');
            $table->foreignUuid('work_order_id')->constrained('work_orders')->cascadeOnDelete();
            $table->foreignId('created_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('resolved_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('category', 32);
            $table->text('reason');
            $table->string('material_name', 255)->nullable();
            $table->string('material_qty', 64)->nullable();
            $table->string('pr_po_number', 100)->nullable();
            $table->string('vendor_name', 150)->nullable();
            $table->foreignUuid('notified_department_id')->nullable()->constrained('departments')->nullOnDelete();
            $table->foreignUuid('blocking_work_order_id')->nullable()->constrained('work_orders')->nullOnDelete();
            $table->date('eta_date')->nullable();
            $table->timestamp('started_at');
            $table->timestamp('resolved_at')->nullable();
            $table->unsignedInteger('duration_minutes')->default(0);
            $table->unsignedSmallInteger('sla_business_days_shifted')->default(0);
            $table->text('resolution_notes')->nullable();
            $table->timestamps();

            $table->index(['work_order_id', 'resolved_at']);
            $table->index(['blocking_work_order_id']);
            $table->index(['tenant_id', 'category', 'resolved_at']);
            $table->foreign('tenant_id')->references('id')->on('tenants')->cascadeOnDelete();
        });

        Schema::table('work_data', function (Blueprint $table) {
            $table->decimal('active_man_hours', 8, 2)->nullable()->after('jam_pengerjaan');
            $table->decimal('on_hold_hours', 8, 2)->default(0)->after('active_man_hours');
            $table->decimal('net_lead_hours', 8, 2)->nullable()->after('on_hold_hours');
        });
    }

    public function down(): void
    {
        Schema::table('work_data', function (Blueprint $table) {
            $table->dropColumn(['active_man_hours', 'on_hold_hours', 'net_lead_hours']);
        });

        Schema::dropIfExists('work_order_holds');
        Schema::dropIfExists('work_order_work_logs');

        Schema::table('work_orders', function (Blueprint $table) {
            $table->dropColumn([
                'progress_percent',
                'on_hold_at',
                'on_hold_previous_status',
                'total_hold_minutes',
            ]);
        });
    }
};
