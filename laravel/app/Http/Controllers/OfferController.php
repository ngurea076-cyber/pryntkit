<?php

namespace App\Http\Controllers;

use App\Models\Campaign;
use Illuminate\Http\JsonResponse;

class OfferController extends Controller
{
    /** Public, automatic site offers (no coupon code) currently running. */
    public function index(): JsonResponse
    {
        $now = now();

        $rows = Campaign::query()
            ->whereNull('code')
            ->where('show_on_site', true)
            ->where('status', 'ACTIVE')
            ->where('starts_at', '<=', $now)
            ->where(fn ($q) => $q->whereNull('ends_at')->orWhere('ends_at', '>', $now))
            ->orderBy('starts_at', 'desc')
            ->get();

        $data = $rows->map(fn (Campaign $c) => [
            'id' => $c->id,
            'name' => $c->name,
            'description' => $c->description,
            'label' => $c->label(),
            'scope' => $c->scope,
            'endsAt' => optional($c->ends_at)->toIso8601String(),
            'minSubtotalCents' => (int) $c->min_subtotal_cents,
            'firstPurchaseOnly' => (bool) $c->first_purchase_only,
        ])->values();

        return response()->json(['data' => $data]);
    }

    private function describe(Campaign $c): string
    {
        if ($c->type === 'PERCENT') {
            return $c->value.'% off';
        }

        return 'KSh '.number_format($c->value / 100).' off';
    }
}
