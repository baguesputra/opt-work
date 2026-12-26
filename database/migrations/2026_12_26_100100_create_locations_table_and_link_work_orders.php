<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('locations', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->string('tenant_id');
            $table->uuid('parent_id')->nullable();
            $table->string('code', 40)->nullable();
            $table->string('name', 120);
            $table->string('type', 24)->default('area');
            $table->string('description', 255)->nullable();
            $table->unsignedSmallInteger('sort_order')->default(0);
            $table->boolean('is_active')->default(true);
            $table->timestamps();

            $table->foreign('tenant_id')->references('id')->on('tenants')->cascadeOnDelete();
            $table->index(['tenant_id', 'is_active', 'sort_order'], 'locations_tenant_active_sort_idx');
            $table->index(['tenant_id', 'parent_id'], 'locations_tenant_parent_idx');
        });

        Schema::table('locations', function (Blueprint $table): void {
            $table->foreign('parent_id')->references('id')->on('locations')->nullOnDelete();
        });

        Schema::table('work_orders', function (Blueprint $table): void {
            $table->uuid('location_id')->nullable()->after('location');
            $table->string('location_detail', 160)->nullable()->after('location_id');
            $table->foreign('location_id')->references('id')->on('locations')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('work_orders', function (Blueprint $table): void {
            $table->dropForeign(['location_id']);
            $table->dropColumn(['location_id', 'location_detail']);
        });

        Schema::dropIfExists('locations');
    }
};
