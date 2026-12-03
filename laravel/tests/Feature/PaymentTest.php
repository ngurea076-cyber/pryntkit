<?php

namespace Tests\Feature;

use App\Models\Template;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class PaymentTest extends TestCase
{
    use RefreshDatabase;

    public function test_cannot_checkout_a_free_template(): void
    {
        $user = User::factory()->create();
        $template = Template::factory()->published()->create(['access' => 'FREE', 'price_cents' => 0]);
        $this->actingAs($user);

        $this->postJson("/api/checkout/templates/{$template->id}")->assertStatus(422);
    }

    public function test_checkout_then_dev_verify_grants_access(): void
    {
        $user = User::factory()->create();
        $template = Template::factory()->published()->premium(200000)->create();
        $this->actingAs($user);

        // No Paystack key configured → stub checkout.
        $checkout = $this->postJson("/api/checkout/templates/{$template->id}")->assertCreated();
        $reference = $checkout->json('reference');
        $this->assertNotEmpty($reference);
        $this->assertDatabaseHas('orders', ['user_id' => $user->id, 'status' => 'PENDING', 'total_cents' => 200000]);

        // Before paying: no access.
        $this->getJson("/api/me/entitlements/{$template->id}")->assertOk()->assertJsonPath('active', false);

        // Dev verify (no keys) marks it paid and grants access.
        $this->postJson('/api/payments/verify', ['reference' => $reference])
            ->assertOk()->assertJsonPath('status', 'SUCCESS')->assertJsonPath('orderStatus', 'PAID');

        $this->getJson("/api/me/entitlements/{$template->id}")->assertOk()->assertJsonPath('active', true);
        $this->assertDatabaseHas('entitlements', ['user_id' => $user->id, 'template_id' => $template->id, 'source' => 'PURCHASE']);
    }

    public function test_webhook_grants_once_and_is_idempotent(): void
    {
        config(['services.paystack.secret_key' => 'sk_test_secret']);
        Http::fake(['api.paystack.co/*' => Http::response(['data' => ['authorization_url' => 'https://paystack.test/pay', 'access_code' => 'ac_1']], 200)]);

        $user = User::factory()->create();
        $template = Template::factory()->published()->premium(150000)->create();
        $this->actingAs($user);

        $reference = $this->postJson("/api/checkout/templates/{$template->id}")->json('reference');

        $payload = json_encode([
            'event' => 'charge.success',
            'data' => ['reference' => $reference, 'id' => 99, 'channel' => 'card', 'status' => 'success', 'amount' => 150000, 'currency' => 'KES'],
        ]);
        $signature = hash_hmac('sha512', $payload, 'sk_test_secret');

        $deliver = fn () => $this->call(
            'POST', '/api/payments/paystack/webhook', [], [], [],
            ['CONTENT_TYPE' => 'application/json', 'HTTP_X_PAYSTACK_SIGNATURE' => $signature], $payload,
        );

        $deliver()->assertOk();
        $deliver()->assertOk();   // duplicate delivery

        $this->assertDatabaseHas('orders', ['user_id' => $user->id, 'status' => 'PAID']);
        $this->assertEquals(1, DB::table('entitlements')
            ->where('user_id', $user->id)->where('template_id', $template->id)->count());
    }

    public function test_webhook_with_bad_signature_does_not_grant(): void
    {
        config(['services.paystack.secret_key' => 'sk_test_secret']);
        Http::fake(['api.paystack.co/*' => Http::response(['data' => ['authorization_url' => 'https://paystack.test/pay', 'access_code' => 'ac_1']], 200)]);

        $user = User::factory()->create();
        $template = Template::factory()->published()->premium()->create();
        $this->actingAs($user);
        $reference = $this->postJson("/api/checkout/templates/{$template->id}")->json('reference');

        $payload = json_encode(['event' => 'charge.success', 'data' => ['reference' => $reference]]);

        $this->call('POST', '/api/payments/paystack/webhook', [], [], [],
            ['CONTENT_TYPE' => 'application/json', 'HTTP_X_PAYSTACK_SIGNATURE' => 'wrong'], $payload)->assertOk();

        $this->assertDatabaseHas('orders', ['user_id' => $user->id, 'status' => 'PENDING']);
        $this->assertEquals(0, DB::table('entitlements')->where('user_id', $user->id)->count());
    }
}
