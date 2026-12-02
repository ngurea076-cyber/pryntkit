<?php

namespace App\Services;

use App\Models\Entitlement;
use App\Models\Order;
use App\Models\Payment;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/** Marks payments successful and grants the resulting entitlements (idempotently). */
class PaymentService
{
    /**
     * Mark the payment and its order paid, then grant entitlements.
     * Safe to call more than once for the same reference (duplicate webhooks).
     */
    public function markPaidAndGrant(Payment $payment, array $providerData = []): void
    {
        if ($payment->status === 'SUCCESS') {
            return;   // already processed
        }

        DB::transaction(function () use ($payment, $providerData) {
            $payment->forceFill([
                'status' => 'SUCCESS',
                'provider_tx_id' => $providerData['id'] ?? $payment->provider_tx_id,
                'channel' => $providerData['channel'] ?? null,
                'fees_cents' => $providerData['fees'] ?? null,
                'paid_at' => now(),
                'verified_at' => now(),
            ])->save();

            $order = $payment->order()->first();
            if ($order && $order->status !== 'PAID') {
                $order->forceFill(['status' => 'PAID', 'paid_at' => now()])->save();
                $this->grantEntitlements($order);
            }
        });
    }

    /** Create time-limited entitlements for every template in a paid order. */
    private function grantEntitlements(Order $order): void
    {
        $items = DB::table('order_items')->where('order_id', $order->id)->get();

        foreach ($items as $item) {
            $expires = Carbon::now()->addDays(max(1, (int) $item->access_days));

            $templateIds = [];
            if ($item->template_id) {
                $templateIds[] = $item->template_id;
            }
            if ($item->bundle_id) {
                $bundleTemplates = DB::table('template_bundle_items')
                    ->where('bundle_id', $item->bundle_id)->pluck('template_id')->all();
                $templateIds = array_merge($templateIds, $bundleTemplates);
            }

            foreach (array_unique($templateIds) as $templateId) {
                Entitlement::query()->firstOrCreate(
                    ['order_item_id' => $item->id, 'template_id' => $templateId],
                    [
                        'user_id' => $order->user_id,
                        'source' => $item->bundle_id ? 'BUNDLE' : 'PURCHASE',
                        'starts_at' => now(),
                        'expires_at' => $expires,
                    ],
                );
            }
        }
    }
}
