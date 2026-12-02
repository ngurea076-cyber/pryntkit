<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Campaign;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** Promotions & offers: automatic offers and coupon codes (port of the old admin campaigns). */
class AdminCampaignController extends Controller
{
    public function index(): JsonResponse
    {
        $rows = Campaign::query()->orderByDesc('created_at')->get();
        $stats = DB::table('campaign_redemptions')->groupBy('campaign_id')
            ->selectRaw('campaign_id, count(*) as n, coalesce(sum(discount_cents), 0) as given')->get()->keyBy('campaign_id');

        return response()->json(['data' => $rows->map(fn (Campaign $c) => [
            ...$this->dto($c),
            'redemptions' => (int) ($stats[$c->id]->n ?? 0),
            'discountGivenCents' => (int) ($stats[$c->id]->given ?? 0),
        ])->all()]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $this->validated($request);
        $campaign = Campaign::query()->create($data);

        return response()->json($this->dto($campaign), 201);
    }

    public function update(Request $request, Campaign $campaign): JsonResponse
    {
        $data = $this->validated($request, $campaign);
        $used = DB::table('campaign_redemptions')->where('campaign_id', $campaign->id)->exists();
        if ($used && ($campaign->type !== $data['type'] || $campaign->value !== $data['value'] || $campaign->code !== $data['code'])) {
            throw ValidationException::withMessages(['value' => ['This offer has been used already. Pause it and create a new one to change the discount or code.']]);
        }
        $campaign->update($data);

        return response()->json($this->dto($campaign->fresh()));
    }

    private function validated(Request $request, ?Campaign $existing = null): array
    {
        $in = $request->all();
        // Accept the old frontend's camelCase payload.
        $map = ['templateIds' => 'template_ids', 'categoryIds' => 'category_ids', 'bundleIds' => 'bundle_ids', 'minSubtotalCents' => 'min_subtotal_cents',
            'startsAt' => 'starts_at', 'endsAt' => 'ends_at', 'maxRedemptions' => 'max_redemptions', 'perCustomerLimit' => 'per_customer_limit',
            'budgetCents' => 'budget_cents', 'firstPurchaseOnly' => 'first_purchase_only', 'showOnSite' => 'show_on_site'];
        foreach ($map as $camel => $snake) {
            if (array_key_exists($camel, $in) && ! array_key_exists($snake, $in)) {
                $in[$snake] = $in[$camel];
            }
        }
        if (isset($in['code']) && is_string($in['code'])) {
            $in['code'] = strtoupper(trim($in['code'])) ?: null;
        }

        $data = validator($in, [
            'name' => ['required', 'string', 'min:3', 'max:100'],
            'description' => ['nullable', 'string', 'max:300'],
            'code' => ['nullable', 'string', 'regex:/^[A-Z0-9_-]{3,30}$/', Rule::unique('campaigns', 'code')->ignore($existing?->id)],
            'type' => ['required', Rule::in(['PERCENT', 'FIXED'])],
            'value' => ['required', 'integer', 'min:1'],
            'scope' => ['sometimes', Rule::in(['ALL', 'TEMPLATES', 'CATEGORIES', 'BUNDLES'])],
            'template_ids' => ['sometimes', 'array', 'max:500'],
            'template_ids.*' => ['uuid'],
            'category_ids' => ['sometimes', 'array', 'max:100'],
            'category_ids.*' => ['uuid'],
            'bundle_ids' => ['sometimes', 'array', 'max:100'],
            'bundle_ids.*' => ['uuid'],
            'min_subtotal_cents' => ['sometimes', 'integer', 'min:0'],
            'starts_at' => ['required', 'date'],
            'ends_at' => ['nullable', 'date', 'after:starts_at'],
            'max_redemptions' => ['nullable', 'integer', 'min:1'],
            'per_customer_limit' => ['sometimes', 'integer', 'min:1', 'max:100'],
            'budget_cents' => ['nullable', 'integer', 'min:100'],
            'first_purchase_only' => ['sometimes', 'boolean'],
            'show_on_site' => ['sometimes', 'boolean'],
            'status' => ['sometimes', Rule::in(['DRAFT', 'ACTIVE', 'PAUSED', 'ENDED'])],
        ], [
            'code.regex' => 'Codes use 3–30 letters, numbers, - or _',
            'code.unique' => 'That coupon code is already in use',
            'ends_at.after' => 'End must be after start',
        ])->validate();

        $data += ['scope' => 'ALL', 'template_ids' => [], 'category_ids' => [], 'bundle_ids' => [], 'min_subtotal_cents' => 0,
            'per_customer_limit' => 1, 'first_purchase_only' => false, 'show_on_site' => true, 'status' => 'DRAFT'];
        $data['code'] = $data['code'] ?? null;
        $data['description'] = $data['description'] ?? null;
        foreach (['ends_at', 'max_redemptions', 'budget_cents'] as $k) {
            $data[$k] = $data[$k] ?? null;
        }

        $errors = [];
        if ($data['type'] === 'PERCENT' && $data['value'] > 90) {
            $errors['value'] = ['Percentage discounts can be at most 90%'];
        }
        if ($data['scope'] === 'TEMPLATES' && ! $data['template_ids']) {
            $errors['template_ids'] = ['Choose at least one template'];
        }
        if ($data['scope'] === 'CATEGORIES' && ! $data['category_ids']) {
            $errors['category_ids'] = ['Choose at least one category'];
        }
        if ($errors) {
            throw ValidationException::withMessages($errors);
        }

        return $data;
    }

    private function dto(Campaign $c): array
    {
        return [
            'id' => $c->id, 'name' => $c->name, 'description' => $c->description, 'code' => $c->code,
            'type' => $c->type, 'value' => $c->value, 'label' => $c->label(), 'scope' => $c->scope,
            'templateIds' => $c->template_ids ?? [], 'categoryIds' => $c->category_ids ?? [], 'bundleIds' => $c->bundle_ids ?? [],
            'minSubtotalCents' => $c->min_subtotal_cents, 'startsAt' => $c->starts_at?->toIso8601String(), 'endsAt' => $c->ends_at?->toIso8601String(),
            'maxRedemptions' => $c->max_redemptions, 'perCustomerLimit' => $c->per_customer_limit, 'budgetCents' => $c->budget_cents,
            'firstPurchaseOnly' => $c->first_purchase_only, 'showOnSite' => $c->show_on_site, 'status' => $c->status,
            'createdAt' => $c->created_at?->toIso8601String(),
        ];
    }
}
