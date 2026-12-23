<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('audit_events', function (Blueprint $table): void {
            $table->string('action', 64)->change();

            $table->index(['action', 'created_at'], 'audit_events_action_created_idx');
            $table->index(['actor_user_id', 'created_at'], 'audit_events_actor_created_idx');
            $table->index(['ip_address', 'created_at'], 'audit_events_ip_created_idx');
        });
    }

    public function down(): void
    {
        Schema::table('audit_events', function (Blueprint $table): void {
            $table->dropIndex('audit_events_action_created_idx');
            $table->dropIndex('audit_events_actor_created_idx');
            $table->dropIndex('audit_events_ip_created_idx');
        });
    }
};
