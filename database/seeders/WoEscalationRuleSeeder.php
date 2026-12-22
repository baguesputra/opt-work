<?php

namespace Database\Seeders;

use App\Models\Tenant;
use App\Models\WoEscalationRule;
use Illuminate\Database\Seeder;

class WoEscalationRuleSeeder extends Seeder
{
    public function run(): void
    {
        Tenant::query()
            ->where('is_active', true)
            ->get()
            ->each(function (Tenant $tenant): void {
                WoEscalationRule::ensureDefaultsForTenant($tenant);
            });
    }
}
