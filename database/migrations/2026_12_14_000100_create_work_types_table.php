<?php

use Database\Seeders\WorkTypeSeeder;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('work_types', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->string('code', 50)->unique();
            $table->string('name', 100);
            $table->string('description', 255)->nullable();
            $table->unsignedSmallInteger('sort_order')->default(0);
            $table->boolean('is_other')->default(false);
            $table->boolean('is_active')->default(true)->index();
            $table->timestamps();
        });

        // Seed 7 jenis pekerjaan default secara idempoten saat migrasi agar
        // environment produksi maupun testing langsung memiliki opsi standar.
        (new WorkTypeSeeder)->run();
    }

    public function down(): void
    {
        Schema::dropIfExists('work_types');
    }
};
