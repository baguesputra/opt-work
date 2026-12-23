<?php

use App\Jobs\SendWaMessageJob;
use App\Models\Tenant;
use App\Models\TenantWaSession;
use App\Models\User;
use App\Models\WaMessage;
use App\TenantWaSessionStatus;
use App\WaMessageStatus;
use Database\Seeders\RoleAndPermissionSeeder;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Queue;
use Inertia\Testing\AssertableInertia as Assert;

beforeEach(function () {
    (new RoleAndPermissionSeeder)->run();
    config()->set('waha.url', 'https://waha.example.test');
    config()->set('waha.api_key', 'test-key');

    $this->t1 = createTestTenant(['optigate_company_id' => 201, 'code' => 'dmb', 'name' => 'Duta Mall BJM']);
    $this->t2 = createTestTenant(['optigate_company_id' => 202, 'code' => 'dmp', 'name' => 'Duta Mall PLK']);
});

afterEach(function () {
    Tenant::forgetCurrent();
});

it('shows only current tenant wa_messages in outbox history', function () {
    initTenant('dmb');
    $admin = User::factory()->create(['tenant_id' => $this->t1->id]);
    $admin->assignRole('admin_tenant');

    WaMessage::create([
        'tenant_id' => $this->t1->id,
        'event' => 'work_order.created',
        'phone' => '628111111111',
        'payload' => 'Pesan cabang DMB',
        'status' => WaMessageStatus::Sent,
        'attempts' => 1,
    ]);
    WaMessage::create([
        'tenant_id' => $this->t2->id,
        'event' => 'work_order.created',
        'phone' => '628222222222',
        'payload' => 'Pesan cabang DMP rahasia',
        'status' => WaMessageStatus::Failed,
        'attempts' => 3,
        'last_error' => 'Timeout',
    ]);

    $this->actingAs($admin)
        ->get('/settings/whatsapp')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('settings/whatsapp')
            ->has('outbox', 1)
            ->where('outbox.0.phone', '628111111111')
            ->where('outboxSummary.all', 1)
            ->where('outboxSummary.sent', 1)
            ->where('outboxSummary.failed', 0));
});

it('sends a synchronous test message via WAHA and records it in outbox', function () {
    Http::fake([
        'https://waha.example.test/api/sendText' => Http::response(['id' => 'msg-1'], 200),
    ]);

    initTenant('dmb');
    $admin = User::factory()->create(['tenant_id' => $this->t1->id]);
    $admin->assignRole('admin_tenant');

    TenantWaSession::create([
        'tenant_id' => $this->t1->id,
        'session_name' => 'tw-dmb',
        'phone_number' => '628123456789',
        'status' => TenantWaSessionStatus::Working,
    ]);

    $this->actingAs($admin)
        ->post('/settings/whatsapp/test', ['phone' => '081299998888'])
        ->assertRedirect()
        ->assertSessionHas('success');

    Http::assertSent(fn ($request) => str_ends_with($request->url(), '/api/sendText')
        && $request['session'] === 'tw-dmb'
        && $request['chatId'] === '6281299998888@c.us');

    $recorded = WaMessage::where('tenant_id', $this->t1->id)
        ->where('event', 'whatsapp.test')
        ->first();

    expect($recorded)->not->toBeNull()
        ->and($recorded->status)->toBe(WaMessageStatus::Sent);
});

it('retries a failed outbox message only within the current tenant', function () {
    Queue::fake();

    initTenant('dmb');
    $admin = User::factory()->create(['tenant_id' => $this->t1->id]);
    $admin->assignRole('admin_tenant');

    $failedMine = WaMessage::create([
        'tenant_id' => $this->t1->id,
        'event' => 'work_order.assigned',
        'phone' => '628111111111',
        'payload' => 'Ulangi pesan ini',
        'status' => WaMessageStatus::Failed,
        'attempts' => 3,
        'last_error' => '502 Bad Gateway',
    ]);

    $sentMine = WaMessage::create([
        'tenant_id' => $this->t1->id,
        'event' => 'work_order.assigned',
        'phone' => '628111111112',
        'payload' => 'Sudah terkirim',
        'status' => WaMessageStatus::Sent,
        'attempts' => 1,
    ]);

    $failedOther = WaMessage::create([
        'tenant_id' => $this->t2->id,
        'event' => 'work_order.assigned',
        'phone' => '628222222222',
        'payload' => 'Milik cabang lain',
        'status' => WaMessageStatus::Failed,
        'attempts' => 3,
    ]);

    $this->actingAs($admin)
        ->post("/settings/whatsapp/outbox/{$failedMine->id}/retry")
        ->assertRedirect()
        ->assertSessionHas('success');

    $failedMine->refresh();
    expect($failedMine->status)->toBe(WaMessageStatus::Pending)
        ->and($failedMine->last_error)->toBeNull();
    Queue::assertPushed(SendWaMessageJob::class, fn ($job) => $job->waMessageId === $failedMine->id);

    $this->actingAs($admin)
        ->post("/settings/whatsapp/outbox/{$sentMine->id}/retry")
        ->assertRedirect()
        ->assertSessionHas('error');

    $this->actingAs($admin)
        ->post("/settings/whatsapp/outbox/{$failedOther->id}/retry")
        ->assertNotFound();
});
