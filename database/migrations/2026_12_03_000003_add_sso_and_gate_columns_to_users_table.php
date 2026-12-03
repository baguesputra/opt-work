<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            if (! Schema::hasColumn('users', 'sso_id')) {
                $table->string('sso_id', 191)->nullable()->unique()->after('email');
            }

            if (! Schema::hasColumn('users', 'optigate_user_id')) {
                $table->string('optigate_user_id', 36)->nullable()->unique()->after('sso_id');
            }

            if (! Schema::hasColumn('users', 'auth_provider')) {
                $table->string('auth_provider', 20)->default('local')->after('optigate_user_id');
            }

            if (! Schema::hasColumn('users', 'is_active')) {
                $table->boolean('is_active')->default(true)->after('is_hod');
                $table->index('is_active');
            }

            if (! Schema::hasColumn('users', 'gate_synced_at')) {
                $table->timestamp('gate_synced_at')->nullable()->after('is_active');
            }
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            foreach (['sso_id', 'optigate_user_id'] as $uniqueCol) {
                if (Schema::hasColumn('users', $uniqueCol)) {
                    $table->dropUnique([$uniqueCol]);
                }
            }

            if (Schema::hasColumn('users', 'is_active')) {
                $table->dropIndex(['is_active']);
            }

            $cols = array_values(array_filter(
                ['sso_id', 'optigate_user_id', 'auth_provider', 'is_active', 'gate_synced_at'],
                fn (string $col) => Schema::hasColumn('users', $col),
            ));

            if ($cols !== []) {
                $table->dropColumn($cols);
            }
        });
    }
};
