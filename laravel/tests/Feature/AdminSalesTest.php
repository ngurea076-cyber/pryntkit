<?php

namespace Tests\Feature;

use App\Models\Template;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/** Restored admin sales tools: overview, reports + CSV, orders, promotions, reconcile. */
class AdminSalesTest extends TestCase
{
    use RefreshDatabase;

    private function order(User $user, string $status, int $total, ?string $paidAt, string $item, ?string $templateId = null, string $channel = 'mobile_money'): string
    {
        $id = (string) Str::uuid();
        DB::table('orders')->insert([
            'id' => $id, 'user_id' => $user->id, 'kind' => 'DIGITAL', 'status' => $status, 'currency' => 'KES',
            'subtotal_cents' => $total, 'discount_cents' => 0, 'total_cents' => $total, 'paid_at' => $paidAt,
            'created_at' => $paidAt ?? now(), 'updated_at' => now(),
        ]);
        DB::table('order_items')->insert([
            'id' => (string) Str::uuid(), 'order_id' => $id, 'template_id' => $templateId, 'description' => $item,
            'unit_price_cents' => $total, 'quantity' => 1, 'total_cents' => $total, 'access_days' => 7,
        ]);
        DB::table('payments')->insert([
            'id' => (string) Str::uuid(), 'order_id' => $id, 'reference' => 'PK-'.Str::random(8), 'status' => $status === 'PAID' ? 'SUCCESS' : 'INITIALIZED',
            'amount_cents' => $total, 'currency' => 'KES', 'channel' => $status === 'PAID' ? $channel : null, 'fees_cents' => $status === 'PAID' ? 300 : null,
            'paid_at' => $paidAt, 'created_at' => $paidAt ?? now(), 'updated_at' => now(),
        ]);

        return $id;
    }

    public function test_overview_reports_and_orders(): void
    {
        $template = Template::factory()->published()->create(['access' => 'PREMIUM', 'price_cents' => 20000, 'title' => 'Gala Poster']);
        $amina = User::factory()->create(['name' => 'Amina', 'email' => 'amina@example.com']);
        $this->order($amina, 'PAID', 20000, now()->subDays(2)->toDateTimeString(), 'Gala Poster (7 days)', $template->id);
        $this->order($amina, 'PAID', 15000, now()->subDays(1)->toDateTimeString(), '=HYPERLINK("http://evil")', $template->id, 'card');
        $this->order(User::factory()->create(['email' => 'kip@example.com']), 'PENDING', 9000, null, 'Wedding card');

        Sanctum::actingAs(User::factory()->create(['role' => 'super_admin']));

        $this->getJson('/api/admin/overview')->assertOk()
            ->assertJsonPath('revenue30dCents', 35000)->assertJsonPath('paidOrders30d', 2)->assertJsonPath('pendingCheckouts24h', 1);

        $r = $this->getJson('/api/admin/reports')->assertOk()
            ->assertJsonPath('summary.revenueCents', 35000)->assertJsonPath('summary.paidOrders', 2)
            ->assertJsonPath('summary.feesCents', 600)->assertJsonPath('summary.averageOrderCents', 17500)
            ->assertJsonPath('range.days', 30)->assertJsonCount(30, 'series')->json();
        $this->assertSame(35000, array_sum(array_column($r['series'], 'revenueCents')));
        $this->assertSame('Gala Poster', $r['templates'][0]['title']);
        $this->assertEqualsCanonicalizing(['mobile_money', 'card'], array_column($r['byChannel'], 'channel'));
        $this->assertSame('amina@example.com', $r['topCustomers'][0]['email']);

        $this->getJson('/api/admin/reports?from=2026-12-10&to=2026-12-01')->assertUnprocessable();

        // CSV: formula-looking cells are neutralised.
        $csv = $this->get('/api/admin/reports/export?type=orders')->assertOk()->assertHeader('Content-Type', 'text/csv; charset=utf-8')->getContent();
        $this->assertStringContainsString("'=HYPERLINK", $csv);
        $this->get('/api/admin/reports/export?type=daily')->assertOk();

        $this->getJson('/api/admin/orders')->assertOk()->assertJsonPath('pagination.total', 3);
        $this->getJson('/api/admin/orders?status=PENDING')->assertOk()->assertJsonPath('pagination.total', 1)->assertJsonPath('data.0.user.email', 'kip@example.com');
        $this->getJson('/api/admin/orders?q=AMINA@')->assertOk()->assertJsonPath('pagination.total', 2);
        $this->getJson('/api/admin/orders?q=wedding')->assertOk()->assertJsonPath('pagination.total', 1);
    }

    public function test_order_export_and_reconcile_need_their_permissions(): void
    {
        // Marketing can read analytics but not export customer emails or reconcile payments.
        Sanctum::actingAs(User::factory()->create(['role' => 'marketing_manager']));
        $this->get('/api/admin/reports/export?type=daily')->assertOk();
        $this->getJson('/api/admin/reports/export?type=orders')->assertForbidden();
        $this->postJson('/api/admin/payments/PK-x/reconcile')->assertForbidden();

        // Finance can reconcile, but never without Paystack's confirmation.
        Sanctum::actingAs(User::factory()->create(['role' => 'finance_manager']));
        $ref = DB::table('payments')->where('id', function ($q) {
            $q->select('id')->from('payments')->limit(1);
        })->value('reference') ?? $this->paymentRef();
        $this->postJson("/api/admin/payments/{$ref}/reconcile")->assertUnprocessable();
    }

    private function paymentRef(): string
    {
        $this->order(User::factory()->create(), 'PENDING', 5000, null, 'Card');

        return DB::table('payments')->value('reference');
    }

    public function test_promotions_validation_and_lock_after_use(): void
    {
        Sanctum::actingAs(User::factory()->create(['role' => 'super_admin']));
        $base = ['name' => 'December sale', 'type' => 'PERCENT', 'value' => 20, 'startsAt' => now()->toIso8601String(), 'status' => 'ACTIVE'];

        $this->postJson('/api/admin/campaigns', [...$base, 'value' => 95])->assertUnprocessable()->assertJsonValidationErrors('value');
        $this->postJson('/api/admin/campaigns', [...$base, 'scope' => 'TEMPLATES', 'templateIds' => []])->assertUnprocessable()->assertJsonValidationErrors('template_ids');
        $this->postJson('/api/admin/campaigns', [...$base, 'endsAt' => now()->subDay()->toIso8601String()])->assertUnprocessable()->assertJsonValidationErrors('ends_at');

        $c = $this->postJson('/api/admin/campaigns', [...$base, 'code' => 'karibu20'])->assertCreated()
            ->assertJsonPath('code', 'KARIBU20')->assertJsonPath('label', '20% off')->json();
        $this->postJson('/api/admin/campaigns', [...$base, 'code' => 'Karibu20'])->assertUnprocessable()->assertJsonValidationErrors('code');

        $this->getJson('/api/admin/campaigns')->assertOk()->assertJsonPath('data.0.redemptions', 0);

        // Once used, the discount and code are locked (pause and create a new one instead).
        $orderId = $this->order(User::factory()->create(), 'PAID', 8000, now()->toDateTimeString(), 'Template');
        DB::table('campaign_redemptions')->insert(['id' => (string) Str::uuid(), 'campaign_id' => $c['id'], 'order_id' => $orderId,
            'user_id' => DB::table('orders')->where('id', $orderId)->value('user_id'), 'discount_cents' => 2000]);
        $this->patchJson("/api/admin/campaigns/{$c['id']}", [...$base, 'code' => 'KARIBU20', 'value' => 30])->assertUnprocessable();
        $this->patchJson("/api/admin/campaigns/{$c['id']}", [...$base, 'code' => 'KARIBU20', 'status' => 'PAUSED'])->assertOk()->assertJsonPath('status', 'PAUSED');
        $this->getJson('/api/admin/campaigns')->assertJsonPath('data.0.discountGivenCents', 2000);
    }
}
