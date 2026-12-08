<?php

namespace App\Services;

use App\Models\Campaign;
use App\Models\Template;
use App\Models\TemplateBundle;
use App\Models\User;
use Illuminate\Support\Facades\DB;

class CampaignPricing
{
    /** @return array{subtotalCents:int,discountCents:int,totalCents:int,campaign:?Campaign,codeError:?string} */
    public function quote(string $kind, string $targetId, int $subtotalCents, ?User $user, ?string $code = null): array
    {
        $template = $kind === 'template' ? Template::query()->find($targetId) : null;
        $bundle = $kind === 'bundle' ? TemplateBundle::query()->find($targetId) : null;
        $categoryId = $template?->category_id;
        $normalizedCode = $code === null ? null : strtoupper(trim($code));

        $campaigns = Campaign::query()
            ->where('status', 'ACTIVE')
            ->where('starts_at', '<=', now())
            ->where(fn ($q) => $q->whereNull('ends_at')->orWhere('ends_at', '>', now()))
            ->when(
                $normalizedCode !== null && $normalizedCode !== '',
                fn ($q) => $q->where('code', $normalizedCode),
                fn ($q) => $q->whereNull('code')->where('show_on_site', true),
            )->get();

        $eligible = $campaigns->filter(fn (Campaign $campaign) => $this->eligible(
            $campaign,
            $kind,
            $targetId,
            $categoryId,
            $subtotalCents,
            $user,
        ));

        $chosen = $eligible->sortByDesc(fn (Campaign $campaign) => $this->discount($campaign, $subtotalCents))->first();
        $discount = $chosen ? min($subtotalCents, $this->discount($chosen, $subtotalCents)) : 0;
        if ($chosen && $chosen->budget_cents !== null) {
            $spent = (int) DB::table('campaign_redemptions')->where('campaign_id', $chosen->id)->sum('discount_cents');
            $discount = min($discount, max(0, (int) $chosen->budget_cents - $spent));
        }
        $codeError = null;

        if ($normalizedCode !== null && $normalizedCode !== '' && ! $chosen) {
            $codeError = $campaigns->isEmpty()
                ? 'This coupon code is invalid or no longer active.'
                : 'This coupon code is not eligible for this purchase.';
        }
        if ($chosen && $subtotalCents - $discount < 100) {
            if ($normalizedCode !== null && $normalizedCode !== '') {
                $codeError = 'This coupon cannot be used because the remaining amount is below the payment minimum.';
            }
            $chosen = null;
            $discount = 0;
        }

        return [
            'subtotalCents' => $subtotalCents,
            'discountCents' => $discount,
            'totalCents' => max(0, $subtotalCents - $discount),
            'campaign' => $chosen,
            'codeError' => $codeError,
        ];
    }

    private function eligible(Campaign $campaign, string $kind, string $targetId, ?string $categoryId, int $subtotalCents, ?User $user): bool
    {
        if ($subtotalCents < (int) $campaign->min_subtotal_cents) {
            return false;
        }

        $inScope = match ($campaign->scope) {
            'TEMPLATES' => $kind === 'template' && in_array($targetId, $campaign->template_ids ?? [], true),
            'CATEGORIES' => $kind === 'template' && $categoryId !== null && in_array($categoryId, $campaign->category_ids ?? [], true),
            'BUNDLES' => $kind === 'bundle' && in_array($targetId, $campaign->bundle_ids ?? [], true),
            default => true,
        };
        if (! $inScope) {
            return false;
        }

        $redemptions = DB::table('campaign_redemptions')->where('campaign_id', $campaign->id);
        if ($campaign->max_redemptions !== null && (clone $redemptions)->count() >= $campaign->max_redemptions) {
            return false;
        }
        if ($campaign->budget_cents !== null && (int) (clone $redemptions)->sum('discount_cents') >= $campaign->budget_cents) {
            return false;
        }
        if ($user) {
            if ($campaign->first_purchase_only && $user->orders()->where('status', 'PAID')->exists()) {
                return false;
            }
            if ((clone $redemptions)->where('user_id', $user->id)->count() >= max(1, (int) $campaign->per_customer_limit)) {
                return false;
            }
        }

        return true;
    }

    private function discount(Campaign $campaign, int $subtotalCents): int
    {
        return $campaign->type === 'PERCENT'
            ? intdiv($subtotalCents * (int) $campaign->value, 100)
            : min($subtotalCents, (int) $campaign->value);
    }
}
