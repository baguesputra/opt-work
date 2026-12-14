<?php

use App\Models\User;

return [

    /*
    |--------------------------------------------------------------------------
    | Authentication Defaults
    |--------------------------------------------------------------------------
    |
    | This option defines the default authentication "guard" and password
    | reset "broker" for your application. You may change these values
    | as required, but they're a perfect start for most applications.
    |
    */

    'defaults' => [
        'guard' => env('AUTH_GUARD', 'web'),
        'passwords' => env('AUTH_PASSWORD_BROKER', 'users'),
    ],

    /*
    |--------------------------------------------------------------------------
    | Platform Super Admin
    |--------------------------------------------------------------------------
    |
    | The seed account allowed to access any unit bisnis without being tied
    | to the company in its SAML assertion. Kept in exactly one place so the
    | check can be replaced by Spatie Permission later. The is_super_admin
    | user flag grants the same bypass.
    |
    */

    'super_admin_email' => env('SUPER_ADMIN_EMAIL', 'superadmin@appdutamall.com'),

    /*
    |--------------------------------------------------------------------------
    | Authentication Mode (local | sso)
    |--------------------------------------------------------------------------
    |
    | - "local": guests land on /login (local email/password + optional SSO button).
    | - "sso":   guests are sent straight to OptiGate SAML SSO; /login is blocked
    |            unless ALLOW_LOCAL_LOGIN=true and ?local=1 break-glass is passed.
    |
    */

    'mode' => env('AUTH_MODE', 'local'),
    'allow_local_login' => filter_var(env('ALLOW_LOCAL_LOGIN', true), FILTER_VALIDATE_BOOLEAN),

    /*
    |--------------------------------------------------------------------------
    | Dev Master Password for SSO Employee Accounts (Non-Production Only)
    |--------------------------------------------------------------------------
    |
    | Optional single password (min 8 chars) allowing developers to sign in
    | locally as any Gate-synced SSO employee (by Email or NIK) without storing
    | weak passwords in the database. Ignored in production, in SSO mode, or
    | when ALLOW_LOCAL_LOGIN is false. Leave empty/unset in production .env.
    |
    */
    'dev_local_password' => env('DEV_LOCAL_PASSWORD') ?: null,

    'sso' => [
        'enabled' => filter_var(env('AUTH_SSO_ENABLED', true), FILTER_VALIDATE_BOOLEAN),
        'allow_local_login' => filter_var(env('ALLOW_LOCAL_LOGIN', true), FILTER_VALIDATE_BOOLEAN),
    ],

    /*
    |--------------------------------------------------------------------------
    | Authentication Guards
    |--------------------------------------------------------------------------
    |
    | Next, you may define every authentication guard for your application.
    | Of course, a great default configuration has been defined for you
    | which utilizes session storage plus the Eloquent user provider.
    |
    | All authentication guards have a user provider, which defines how the
    | users are actually retrieved out of your database or other storage
    | system used by the application. Typically, Eloquent is utilized.
    |
    | Supported: "session"
    |
    */

    'guards' => [
        'web' => [
            'driver' => 'session',
            'provider' => 'users',
        ],
    ],

    /*
    |--------------------------------------------------------------------------
    | User Providers
    |--------------------------------------------------------------------------
    |
    | All authentication guards have a user provider, which defines how the
    | users are actually retrieved out of your database or other storage
    | system used by the application. Typically, Eloquent is utilized.
    |
    | If you have multiple user tables or models you may configure multiple
    | providers to represent the model / table. These providers may then
    | be assigned to any extra authentication guards you have defined.
    |
    | Supported: "database", "eloquent"
    |
    */

    'providers' => [
        'users' => [
            'driver' => 'eloquent',
            'model' => env('AUTH_MODEL', User::class),
        ],

        // 'users' => [
        //     'driver' => 'database',
        //     'table' => 'users',
        // ],
    ],

    /*
    |--------------------------------------------------------------------------
    | Resetting Passwords
    |--------------------------------------------------------------------------
    |
    | These configuration options specify the behavior of Laravel's password
    | reset functionality, including the table utilized for token storage
    | and the user provider that is invoked to actually retrieve users.
    |
    | The expiry time is the number of minutes that each reset token will be
    | considered valid. This security feature keeps tokens short-lived so
    | they have less time to be guessed. You may change this as needed.
    |
    | The throttle setting is the number of seconds a user must wait before
    | generating more password reset tokens. This prevents the user from
    | quickly generating a very large amount of password reset tokens.
    |
    */

    'passwords' => [
        'users' => [
            'provider' => 'users',
            'table' => env('AUTH_PASSWORD_RESET_TOKEN_TABLE', 'password_reset_tokens'),
            'expire' => 60,
            'throttle' => 60,
        ],
    ],

    /*
    |--------------------------------------------------------------------------
    | Password Confirmation Timeout
    |--------------------------------------------------------------------------
    |
    | Here you may define the number of seconds before a password confirmation
    | window expires and users are asked to re-enter their password via the
    | confirmation screen. By default, the timeout lasts for three hours.
    |
    */

    'password_timeout' => env('AUTH_PASSWORD_TIMEOUT', 10800),

];
