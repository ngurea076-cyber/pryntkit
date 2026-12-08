<?php

namespace App\Services;

use App\Models\Entitlement;
use App\Models\CampaignRedemption;
use App\Models\Order;
use App\Models\Payment;
use App\Mail\PaymentConfirmationMail;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;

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

        $sendReceipt = false;
        DB::transaction(function () use ($payment, $providerData, &$sendReceipt) {
            $payment->forceFill([
                'status' => 'SUCCESS',
                'provider_tx_id' => $providerData['id'] ?? $payment->provider_tx_id,
                'channel' => $providerData['channel'] ?? null,
                'fees_cents' => $providerData['fees'] ?? null,
                'paid_at' => now(),
                'verified_at' => now(),
            ])->save();

            $order = $payment->order()->lockForUpdate()->first();
            if ($order && $order->status !== 'PAID') {
                $order->forceFill(['status' => 'PAID', 'paid_at' => now()])->save();
                $this->grantEntitlements($order);
                if ($order->campaign_id && $order->discount_cents > 0) {
                    CampaignRedemption::query()->firstOrCreate(
                        ['order_id' => $order->id],
                        [
                            'campaign_id' => $order->campaign_id,
                            'user_id' => $order->user_id,
                            'discount_cents' => $order->discount_cents,
                        ],
                    );
                }
                $sendReceipt = true;
            }
        });

        if ($sendReceipt) {
            try {
                $order = $payment->order()->with('user')->first();
                if ($order?->user) {
                    $items = DB::table('order_items')->where('order_id', $order->id)->get()->map(function ($item) {
                        $expiresAt = DB::table('entitlements')->where('order_item_id', $item->id)->max('expires_at');

                        return [
                            'description' => $item->description,
                            'expiresAt' => $expiresAt ? Carbon::parse($expiresAt)->timezone('Africa/Nairobi')->format('j M Y, g:i a') : 'See your purchases page',
                        ];
                    })->all();
                    Mail::to($order->user->email)->send(new PaymentConfirmationMail($order, $items));
                }
            } catch (\Throwable $e) {
                Log::error('Could not send a payment confirmation email.', ['payment_id' => $payment->id, 'exception' => $e::class]);
            }
        }
    }

    /** Create time-limited entitlements for every template in a paid order. */
    private function grantEntitlements(Order $order): void
    {
        $items = DB::table('order_items')->where('order_id', $order->id)->get();

        foreach ($items as $item) {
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
                // A renewal starts after any current entitlement, so another purchase adds
                // the configured number of days instead of shortening the user's access.
                $now = Carbon::now();
                $currentExpiry = Entitlement::query()
                    ->where('user_id', $order->user_id)
                    ->where('template_id', $templateId)
                    ->where('expires_at', '>', $now)
                    ->max('expires_at');
                $startsAt = $currentExpiry ? Carbon::parse($currentExpiry) : $now;
                $expires = $startsAt->copy()->addDays(max(1, (int) $item->access_days));

                Entitlement::query()->firstOrCreate(
                    ['order_item_id' => $item->id, 'template_id' => $templateId],
                    [
                        'user_id' => $order->user_id,
                        'source' => $item->bundle_id ? 'BUNDLE' : 'PURCHASE',
                        'starts_at' => $startsAt,
                        'expires_at' => $expires,
                    ],
                );
            }
        }
    }
}
