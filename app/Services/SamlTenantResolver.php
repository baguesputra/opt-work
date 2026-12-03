<?php

namespace App\Services;

use App\Models\Employee;
use App\Models\Tenant;
use App\Models\User;
use Illuminate\Support\Facades\Log;
use LightSaml\Model\Assertion\Attribute;
use SocialiteProviders\Saml2\User as Saml2User;

/**
 * Resolves the unit bisnis (tenant) for a SAML-authenticated user.
 *
 * Prioritizes immutable `company_id` SAML claim -> `tenants.optigate_company_id`,
 * then trimmed case-insensitive `company` name -> `tenants.name`, then the
 * linked/synced Employee's `tenant_id`.
 */
class SamlTenantResolver
{
    protected const COMPANY_ID_ATTRIBUTE = 'company_id';

    protected const COMPANY_ATTRIBUTE = 'company';

    public const REASON_NO_COMPANY_DATA = 'no_company_data';

    public const REASON_NO_MATCH = 'no_match';

    public const REASON_MULTIPLE_MATCHES = 'multiple_matches';

    public const REASON_INACTIVE = 'inactive';

    public function canAccessAnyTenant(User $user): bool
    {
        return $user->isSuperAdmin();
    }

    public function resolve(Saml2User $samlUser, ?Employee $employee = null): SamlTenantResolution
    {
        $companyId = $this->attributeFrom($samlUser, self::COMPANY_ID_ATTRIBUTE);
        $companyName = $this->attributeFrom($samlUser, self::COMPANY_ATTRIBUTE);

        // Strategy 1: Match by immutable optigate_company_id when provided.
        if ($companyId !== null) {
            $tenant = Tenant::query()
                ->where('optigate_company_id', $companyId)
                ->first();

            if ($tenant) {
                return $this->checkTenantStatus($tenant, $samlUser, $companyId);
            }
        }

        // Strategy 2: Match by company name (trimmed, case-insensitive).
        if ($companyName !== null) {
            $matches = Tenant::query()
                ->whereRaw('LOWER(TRIM(name)) = LOWER(TRIM(?))', [$companyName])
                ->get();

            if ($matches->count() > 1) {
                Log::error('SAML tenant resolution: multiple tenants match the company name.', [
                    'name_id' => $samlUser->getId(),
                    'company' => $companyName,
                    'matched_tenant_ids' => $matches->pluck('id')->all(),
                ]);

                return SamlTenantResolution::denied(self::REASON_MULTIPLE_MATCHES);
            }

            if ($tenant = $matches->first()) {
                return $this->checkTenantStatus($tenant, $samlUser, $companyName);
            }
        }

        // Strategy 3: Fallback to the synced/linked employee's tenant_id.
        if ($employee !== null && filled($employee->tenant_id)) {
            $tenant = Tenant::query()->find($employee->tenant_id);
            if ($tenant) {
                return $this->checkTenantStatus($tenant, $samlUser, $employee->tenant_id);
            }
        }

        if ($companyId === null && $companyName === null) {
            Log::warning('SAML tenant resolution: assertion carries no company data.', [
                'name_id' => $samlUser->getId(),
            ]);

            return SamlTenantResolution::denied(self::REASON_NO_COMPANY_DATA);
        }

        Log::warning('SAML tenant resolution: no tenant matches the company claim.', [
            'name_id' => $samlUser->getId(),
            'company_id' => $companyId,
            'company' => $companyName,
        ]);

        return SamlTenantResolution::denied(self::REASON_NO_MATCH);
    }

    protected function checkTenantStatus(Tenant $tenant, Saml2User $samlUser, string $identifier): SamlTenantResolution
    {
        if (! $tenant->is_active || $tenant->deactivated_at !== null) {
            Log::warning('SAML tenant resolution: the matching tenant is inactive.', [
                'name_id' => $samlUser->getId(),
                'identifier' => $identifier,
                'tenant_id' => $tenant->id,
            ]);

            return SamlTenantResolution::denied(self::REASON_INACTIVE);
        }

        return SamlTenantResolution::found($tenant);
    }

    protected function attributeFrom(Saml2User $samlUser, string $name): ?string
    {
        foreach ($samlUser->getRaw() as $attribute) {
            if (! $attribute instanceof Attribute) {
                continue;
            }

            if (strcasecmp($attribute->getName(), $name) !== 0) {
                continue;
            }

            foreach ($attribute->getAllAttributeValues() as $value) {
                $trimmed = trim((string) $value);

                if ($trimmed !== '') {
                    return $trimmed;
                }
            }
        }

        return null;
    }
}
