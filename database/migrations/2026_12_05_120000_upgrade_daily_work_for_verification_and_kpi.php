<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Upgrade Daily Work v2 untuk verifikasi berjenjang, bukti foto, excuse
 * cuti/libur, target jam selesai, dan akurasi KPI harian.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('daily_work_templates', function (Blueprint $table) {
            $table->string('default_location', 255)->nullable()->after('description');
            $table->time('due_time')->nullable()->after('weekdays');
            $table->boolean('require_photo')->default(false)->after('due_time');
            $table->boolean('require_verification')->default(true)->after('require_photo');
        });

        Schema::table('daily_works', function (Blueprint $table) {
            $table->time('due_time')->nullable()->after('location');
            $table->boolean('require_photo')->default(false)->after('due_time');
            $table->boolean('require_verification')->default(true)->after('require_photo');
            $table->text('result_notes')->nullable()->after('done_at');
            $table->json('attachments')->nullable()->after('result_notes');
            $table->timestamp('submitted_at')->nullable()->after('attachments');
            $table->foreignId('verified_by')->nullable()->after('submitted_at')->constrained('users')->nullOnDelete();
            $table->timestamp('verified_at')->nullable()->after('verified_by');
            $table->text('verification_notes')->nullable()->after('verified_at');
            $table->foreignId('rejected_by')->nullable()->after('verification_notes')->constrained('users')->nullOnDelete();
            $table->timestamp('rejected_at')->nullable()->after('rejected_by');
            $table->text('rejection_reason')->nullable()->after('rejected_at');
            $table->unsignedSmallInteger('rejection_count')->default(0)->after('rejection_reason');
            $table->foreignId('excused_by')->nullable()->after('rejection_count')->constrained('users')->nullOnDelete();
            $table->timestamp('excused_at')->nullable()->after('excused_by');
            $table->string('excuse_reason', 255)->nullable()->after('excused_at');

            $table->index(['tenant_id', 'work_date', 'status'], 'daily_works_tenant_date_status_idx');
        });
    }

    public function down(): void
    {
        Schema::table('daily_works', function (Blueprint $table) {
            $table->dropIndex('daily_works_tenant_date_status_idx');
            $table->dropConstrainedForeignId('excused_by');
            $table->dropConstrainedForeignId('rejected_by');
            $table->dropConstrainedForeignId('verified_by');
            $table->dropColumn([
                'due_time',
                'require_photo',
                'require_verification',
                'result_notes',
                'attachments',
                'submitted_at',
                'verified_at',
                'verification_notes',
                'rejected_at',
                'rejection_reason',
                'rejection_count',
                'excused_at',
                'excuse_reason',
            ]);
        });

        Schema::table('daily_work_templates', function (Blueprint $table) {
            $table->dropColumn([
                'default_location',
                'due_time',
                'require_photo',
                'require_verification',
            ]);
        });
    }
};
