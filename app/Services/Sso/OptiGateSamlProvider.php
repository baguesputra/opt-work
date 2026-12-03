<?php

namespace App\Services\Sso;

use Carbon\Carbon;
use GuzzleHttp\Client;
use LightSaml\Validator\Model\Assertion\AssertionTimeValidator;
use SocialiteProviders\Saml2\Provider as Saml2Provider;

class OptiGateSamlProvider extends Saml2Provider
{
    public static function additionalConfigKeys(): array
    {
        return array_merge(parent::additionalConfigKeys(), ['validation']);
    }

    protected function validateTimestamps(): void
    {
        $clockSkew = (int) ($this->getConfig('validation.clock_skew') ?? config('services.saml2.validation.clock_skew', 600));

        (new AssertionTimeValidator)->validateTimeRestrictions(
            $this->getFirstAssertion(),
            Carbon::now()->timestamp,
            $clockSkew,
        );
    }

    protected function getHttpClient(): Client
    {
        $verifyConfig = config('services.gate.verify', true);
        $verify = (is_string($verifyConfig)
            && ! in_array(strtolower(trim($verifyConfig)), ['true', 'false', '1', '0'], true)
            && file_exists($verifyConfig))
            ? $verifyConfig
            : filter_var($verifyConfig, FILTER_VALIDATE_BOOLEAN);

        return new Client(array_merge(
            $this->guzzle,
            [
                'verify' => $verify,
                'timeout' => (float) config('services.gate.timeout', 15),
            ],
        ));
    }
}
