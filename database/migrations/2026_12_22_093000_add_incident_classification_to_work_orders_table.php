<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('work_orders', function (Blueprint $table): void {
            $table->string('incident_type', 20)->default('operational')->after('category')->index();
            $table->string('loss_impact_type', 40)->nullable()->after('incident_type');
            $table->unsignedBigInteger('estimated_loss_amount')->nullable()->after('loss_impact_type');
            $table->string('loss_impact_notes', 255)->nullable()->after('estimated_loss_amount');
        });
    }

    public function down(): void
    {
        Schema::table('work_orders', function (Blueprint $table): void {
            $table->dropIndex(['incident_type']);
            $table->dropColumn([
                'incident_type',
                'loss_impact_type',
                'estimated_loss_amount',
                'loss_impact_notes',
            ]);
        });
    }
};
