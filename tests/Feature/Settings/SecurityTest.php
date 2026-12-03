<?php

use App\Models\User;
use Database\Seeders\RoleAndPermissionSeeder;
use Illuminate\Support\Facades\Hash;
use Inertia\Testing\AssertableInertia as Assert;

test('legacy security route redirects to unified profile page', function () {
    $user = User::factory()->create();

    $this->actingAs($user)
        ->get(route('security.edit'))
        ->assertRedirect(route('profile.edit'));
});

test('legacy appearance route redirects to unified profile page', function () {
    $user = User::factory()->create();

    $this->actingAs($user)
        ->get(route('appearance.edit'))
        ->assertRedirect(route('profile.edit'));
});

test('unified profile page includes security password rules and account metadata', function () {
    $user = User::factory()->create();

    $this->actingAs($user)
        ->get(route('profile.edit'))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('settings/profile')
            ->has('passwordRules')
            ->has('accountMeta.isSso')
            ->has('accountMeta.emailVerified'),
        );
});

test('settings index routes user to first permitted settings module or falls back to profile', function () {
    (new RoleAndPermissionSeeder)->run();

    $plainUser = User::factory()->create();
    $this->actingAs($plainUser)
        ->get(route('settings.index'))
        ->assertRedirect(route('profile.edit'));

    $permUser = User::factory()->create();
    $permUser->givePermissionTo('permission.read');
    $this->actingAs($permUser)
        ->get(route('settings.index'))
        ->assertRedirect(route('permissions.index'));

    $roleUser = User::factory()->create();
    $roleUser->givePermissionTo(['role.read', 'permission.read']);
    $this->actingAs($roleUser)
        ->get(route('settings.index'))
        ->assertRedirect(route('roles.index'));
});

test('password can be updated from unified profile page', function () {
    $user = User::factory()->create();

    $response = $this
        ->actingAs($user)
        ->from(route('profile.edit'))
        ->put(route('user-password.update'), [
            'current_password' => 'password',
            'password' => 'new-password',
            'password_confirmation' => 'new-password',
        ]);

    $response
        ->assertSessionHasNoErrors()
        ->assertRedirect(route('profile.edit'));

    expect(Hash::check('new-password', $user->refresh()->password))->toBeTrue();
});

test('correct password must be provided to update password', function () {
    $user = User::factory()->create();

    $response = $this
        ->actingAs($user)
        ->from(route('profile.edit'))
        ->put(route('user-password.update'), [
            'current_password' => 'wrong-password',
            'password' => 'new-password',
            'password_confirmation' => 'new-password',
        ]);

    $response
        ->assertSessionHasErrors('current_password')
        ->assertRedirect(route('profile.edit'));
});
