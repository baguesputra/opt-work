<?php

use LightSaml\SamlConstants;

return [

    /*
    |--------------------------------------------------------------------------
    | Third Party Services
    |--------------------------------------------------------------------------
    |
    | This file is for storing the credentials for third party services such
    | as Resend, Postmark, AWS and more. This file provides the de facto
    | location for this type of information, allowing packages to have a
    | conventional file to locate the various service credentials.
    |
    */

    'gate' => [
        'base_url' => env('GATE_BASE_URL', env('WEB_PORTAL_URL', 'https://gate.appdutamall.com')),
        'token' => env('GATE_TOKEN') ?: env('WEB_PORTAL_TOKEN'),
        'timeout' => (float) env('GATE_TIMEOUT', 15),
        'verify' => env('GATE_VERIFY_SSL', env('WEB_PORTAL_VERIFY_SSL', true)),
        // Fallback tanpa cron. Production yang sudah punya cron sebaiknya false.
        'pacu_enabled' => filter_var(env('GATE_PACU_ENABLED', true), FILTER_VALIDATE_BOOLEAN),
    ],

    'optigate_portal' => [
        'url' => env('WEB_PORTAL_URL', env('GATE_BASE_URL', 'https://gate.appdutamall.com')),
        'token' => env('WEB_PORTAL_TOKEN') ?: env('GATE_TOKEN'),
        'verify' => filter_var(env('WEB_PORTAL_VERIFY_SSL', env('GATE_VERIFY_SSL', true)), FILTER_VALIDATE_BOOLEAN),
    ],

    'saml2' => [
        // Prefer SAML_METADATA_URL unless static X.509 certificate + SSO URL are both supplied.
        // SocialiteProviders\Saml2 checks `acs` before `metadata`, so keep `acs` null when cert is absent.
        'metadata' => env('SAML_METADATA_URL') ?: null,
        'entityid' => env('SAML_IDP_ENTITYID') ?: env('SAML_METADATA_URL'),
        'certificate' => env('SAML_X509_CERT') ?: env('SAML_IDP_CERT'),
        'acs' => (env('SAML_X509_CERT') ?: env('SAML_IDP_CERT'))
            ? (env('SAML_IDP_SSO_URL') ?: env('SAML_SSO_URL'))
            : null,
        'slo' => env('SAML_IDP_SLO_URL') ?: env('SAML_SLO_URL'),

        /*
        | Service provider (this application) endpoints.
        |
        | sp_entityid & sp_acs must match what is registered in OptiGate portal.
        */
        'sp_entityid' => env('SAML_SPENTITY_ID')
            ?: env('SAML_SP_ENTITYID')
            ?: env('SSO_REDIRECT_URI')
            ?: rtrim((string) env('APP_URL', 'http://localhost:8003'), '/').'/auth/sso/callback',
        'sp_acs' => env('SAML_SP_ACS_URL')
            ?: env('SAML_SP_ACS')
            ?: env('SSO_REDIRECT_URI')
            ?: rtrim((string) env('APP_URL', 'http://localhost:8003'), '/').'/auth/sso/callback',
        'sp_sls' => env('SAML_SP_SLS_URL')
            ?: env('SAML_SP_SLS')
            ?: rtrim((string) env('APP_URL', 'http://localhost:8003'), '/').'/auth/sso/slo',
        'sp_name_id_format' => env('SAML_NAME_ID_FORMAT', 'urn:oasis:names:tc:SAML:2.0:nameid-format:persistent'),
        'sp_sign_assertions' => filter_var(env('SAML_SP_SIGN_ASSERTIONS', false), FILTER_VALIDATE_BOOLEAN),
        'sp_certificate' => env('SAML_SP_CERT'),
        'sp_private_key' => env('SAML_SP_PRIVATE_KEY'),
        'sp_private_key_passphrase' => env('SAML_SP_PRIVATE_KEY_PASSPHRASE'),

        // Both ACS bindings are advertised; initiate with HTTP-Redirect.
        'sp_default_binding_method' => SamlConstants::BINDING_SAML2_HTTP_REDIRECT,

        'validation' => [
            'clock_skew' => (int) env('SAML_CLOCK_SKEW', 600),
        ],

        'attribute_map' => [
            'email' => ['email', 'mail', 'userPrincipalName'],
            'name' => ['name', 'displayName', 'cn', 'givenName'],
        ],
    ],

];
