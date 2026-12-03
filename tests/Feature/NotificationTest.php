<?php

use App\Models\Tenant;
use App\Models\User;
use App\Models\WorkOrder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Str;

beforeEach(function () {
    Tenant::query()->firstOrCreate(['code' => 'hq'], [
        'optigate_company_id' => 1,
        'name' => 'Headquarters',
        'is_active' => true,
    ]);
});

afterEach(function () {
    Tenant::forgetCurrent();
});

function createNotificationFor(User $user): string
{
    $id = Str::uuid()->toString();

    $user->notifications()->create([
        'id' => $id,
        'type' => 'work_order.created',
        'data' => [
            'type' => 'work_order.created',
            'message' => 'WO baru menunggu review Anda.',
        ],
    ]);

    return $id;
}

it('prevents marking another user notification as read', function () {
    $owner = createUser();
    $other = createUser();
    $notificationId = createNotificationFor($owner);

    $this
        ->actingAs($other)
        ->post('/notifications/'.$notificationId.'/read')
        ->assertNotFound();

    expect($owner->notifications()->whereKey($notificationId)->first()->read_at)->toBeNull();

    $this
        ->actingAs($owner)
        ->post('/notifications/'.$notificationId.'/read')
        ->assertRedirect();

    expect($owner->notifications()->whereKey($notificationId)->first()->read_at)->not->toBeNull();
});

it('marks all notifications as read', function () {
    $user = createUser();
    createNotificationFor($user);
    createNotificationFor($user);

    expect($user->unreadNotifications()->count())->toBe(2);

    $this
        ->actingAs($user)
        ->post('/notifications/read-all')
        ->assertRedirect();

    expect($user->unreadNotifications()->count())->toBe(0);
});

it('removes the standalone notifications page route', function () {
    $user = createUser();

    $this
        ->actingAs($user)
        ->get('/notifications')
        ->assertNotFound();
});

it('shares the unread notifications count via inertia', function () {
    Notification::fake();
    $user = createUser();
    createNotificationFor($user);

    $this
        ->actingAs($user)
        ->get('/settings/profile')
        ->assertOk()
        ->assertInertia(
            fn ($page) => $page
                ->where('unreadNotificationsCount', 1)
                ->etc(),
        );
});

it('lists shared notifications newest first with resolved fields', function () {
    $user = createUser();
    $first = createNotificationFor($user);
    $second = createNotificationFor($user);

    DB::table('notifications')->where('id', $first)->update([
        'created_at' => now()->subSeconds(2),
    ]);
    DB::table('notifications')->where('id', $second)->update([
        'created_at' => now()->subSecond(),
    ]);

    $this
        ->actingAs($user)
        ->get('/settings/profile')
        ->assertOk()
        ->assertInertia(
            fn ($page) => $page
                ->where('notifications.0.id', $second)
                ->where('notifications.0.type', 'work_order.created')
                ->where('notifications.0.title', 'Work Order Baru')
                ->where('notifications.0.message', 'WO baru menunggu review Anda.')
                ->where('notifications.0.read_at', null)
                ->etc(),
        );
});

it('resolves work order url in shared notifications across tenants', function () {
    $hq = initTenant('hq');
    $user = createUser(['tenant_id' => $hq->id]);
    $workOrder = WorkOrder::factory()->create(['requester_user_id' => $user->id]);

    $user->notifications()->create([
        'id' => Str::uuid()->toString(),
        'type' => 'work_order.created',
        'data' => [
            'type' => 'work_order.created',
            'work_order_id' => $workOrder->id,
            'nomor_wo' => $workOrder->nomor_wo,
            'title' => $workOrder->title,
            'message' => 'WO baru menunggu review Anda.',
        ],
    ]);

    $this
        ->actingAs($user)
        ->get('/hq/dashboard')
        ->assertOk()
        ->assertInertia(
            fn ($page) => $page
                ->where('notifications.0.nomor_wo', $workOrder->nomor_wo)
                ->where('notifications.0.url', '/hq/work-orders/'.$workOrder->id)
                ->etc(),
        );
});
