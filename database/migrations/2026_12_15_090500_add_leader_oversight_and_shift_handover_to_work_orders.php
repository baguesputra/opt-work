<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('work_orders', function (Blueprint $table): void {
            $table->foreignUuid('pic_leader_employee_id')
                ->nullable()
                ->after('assigned_employees')
                ->constrained('employees')
                ->nullOnDelete();

            $table->boolean('awaiting_shift_handover')
                ->default(false)
                ->after('progress_percent')
                ->index();

            $table->timestamp('handover_requested_at')
                ->nullable()
                ->after('awaiting_shift_handover');

            $table->string('handover_next_shift', 20)
                ->nullable()
                ->after('handover_requested_at');

            $table->text('handover_notes_latest')
                ->nullable()
                ->after('handover_next_shift');

            $table->foreignUuid('handover_from_employee_id')
                ->nullable()
                ->after('handover_notes_latest')
                ->constrained('employees')
                ->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('work_orders', function (Blueprint $table): void {
            $table->dropConstrainedForeignId('handover_from_employee_id');
            $table->dropConstrainedForeignId('pic_leader_employee_id');
            $table->dropIndex(['awaiting_shift_handover']);
            $table->dropColumn([
                'awaiting_shift_handover',
                'handover_requested_at',
                'handover_next_shift',
                'handover_notes_latest',
            ]);
        });
    }
};
