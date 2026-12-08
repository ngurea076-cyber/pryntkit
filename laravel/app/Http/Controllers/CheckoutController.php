<?php

namespace App\Http\Controllers;

use App\Models\Order;
use App\Models\Payment;
use App\Models\Template;
use App\Models\TemplateBundle;
use App\Services\AccessService;
use App\Services\CampaignPricing;
use App\Services\Paystack;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\Request;
use Illuminate\Http\Client\RequestException;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class CheckoutController extends Controller
{
    public function __construct(private Paystack $paystack, private AccessService $access, private CampaignPricing $campaignPricing) {}

    /** Buy the configured access period for a single premium template. */
    public function template(Request $request, Template $template): JsonResponse
    {
        $code = $request->validate(['code' => ['nullable', 'string', 'max:30']])['code'] ?? null;
        $next = $request->input('next', '/dashboard/purchases');
        if (! is_string($next) || ! str_starts_with($next, '/') || str_starts_with($next, '//') || str_contains($next, '\\')) {
            $next = '/dashboard/purchases';
        }
        abort_if($template->status !== 'PUBLISHED', 404, 'Template not available');

        if ($template->access !== 'PREMIUM') {
            abort(422, 'This template is free — no purchase needed.');
        }
        if ($template->is_private) {
            $user = $request->user();
            abort_if(
                ! $user->isStaff()
                    && $template->owner_id !== $user->id
                    && $this->access->sharePermission($user->email, $template->id) !== 'USE',
                403,
                'This premium template is only available to invited users.',
            );
        }

        return $this->startCheckout(
            $request,
            kind: 'DIGITAL',
            amountCents: (int) $template->price_cents,
            item: [
                'template_id' => $template->id,
                'description' => $template->title,
                'unit_price_cents' => (int) $template->price_cents,
                'quantity' => 1,
                'total_cents' => (int) $template->price_cents,
                'access_days' => max(1, (int) $template->access_days),
            ],
            returnPath: $next,
            couponCode: $code,
        );
    }

    /** Buy a bundle (access to every template in it for the bundle's window). */
    public function bundle(Request $request, TemplateBundle $bundle): JsonResponse
    {
        $code = $request->validate(['code' => ['nullable', 'string', 'max:30']])['code'] ?? null;
        abort_if($bundle->status !== 'PUBLISHED', 404, 'Bundle not available');

        return $this->startCheckout(
            $request,
            kind: 'BUNDLE',
            amountCents: (int) $bundle->price_cents,
            item: [
                'bundle_id' => $bundle->id,
                'description' => $bundle->title,
                'unit_price_cents' => (int) $bundle->price_cents,
                'quantity' => 1,
                'total_cents' => (int) $bundle->price_cents,
                'access_days' => (int) $bundle->access_days,
            ],
            couponCode: $code,
        );
    }

    private function startCheckout(Request $request, string $kind, int $amountCents, array $item, string $returnPath = '/dashboard/purchases', ?string $couponCode = null): JsonResponse
    {
        $user = $request->user();

        return DB::transaction(function () use ($request, $user, $kind, $amountCents, $item, $returnPath, $couponCode) {
            $isBundle = $kind === 'BUNDLE';
            $quote = $this->campaignPricing->quote(
                $isBundle ? 'bundle' : 'template',
                $isBundle ? $item['bundle_id'] : $item['template_id'],
                $amountCents,
                $user,
                $couponCode,
            );
            if ($quote['codeError']) {
                throw ValidationException::withMessages(['code' => [$quote['codeError']]]);
            }
            if ($quote['totalCents'] < 100) {
                throw ValidationException::withMessages(['code' => ['The discount leaves too little to process as a payment.']]);
            }

            $order = Order::create([
                'user_id' => $user->id,
                'kind' => $kind,
                'status' => 'PENDING',
                'currency' => 'KES',
                'subtotal_cents' => $amountCents,
                'discount_cents' => $quote['discountCents'],
                'total_cents' => $quote['totalCents'],
                'campaign_id' => $quote['campaign']?->id,
                'coupon_code' => $quote['campaign']?->code,
            ]);

            DB::table('order_items')->insert([
                'id' => (string) Str::uuid(),
                'order_id' => $order->id,
                'template_id' => $item['template_id'] ?? null,
                'bundle_id' => $item['bundle_id'] ?? null,
                'description' => $item['description'],
                'unit_price_cents' => $item['unit_price_cents'],
                'quantity' => $item['quantity'],
                'total_cents' => $item['total_cents'],
                'access_days' => $item['access_days'],
            ]);

            $reference = 'PK-'.Str::upper(Str::random(16));
            $payment = Payment::create([
                'order_id' => $order->id,
                'provider' => 'paystack',
                'reference' => $reference,
                'status' => 'INITIALIZED',
                'amount_cents' => $quote['totalCents'],
                'currency' => 'KES',
            ]);

            try {
                $callbackUrl = rtrim((string) config('app.frontend_url'), '/').'/checkout/callback?'.http_build_query([
                    'reference' => $reference,
                    'next' => $returnPath,
                ]);
                $init = $this->paystack->initialize(
                    reference: $reference,
                    amountCents: $quote['totalCents'],
                    email: $user->email,
                    callbackUrl: $callbackUrl,
                    metadata: ['order_id' => $order->id, 'user_id' => $user->id],
                );
            } catch (RequestException $e) {
                Log::error('Paystack rejected checkout initialization.', [
                    'http_status' => $e->response->status(),
                    'gateway_message' => $e->response->json('message'),
                ]);
                throw new HttpResponseException(response()->json([
                    'message' => $e->response->status() === 401
                        ? 'Paystack rejected the secret key. Check that the matching live or test keys are set on the server.'
                        : 'Paystack could not start this payment. Check the Paystack account and currency settings, then try again.',
                ], 502));
            } catch (\Throwable $e) {
                report($e);
                throw new HttpResponseException(response()->json([
                    'message' => 'Could not connect to Paystack to start this payment. Please try again shortly.',
                ], 502));
            }

            $payment->forceFill([
                'authorization_url' => $init['authorization_url'],
                'access_code' => $init['access_code'],
            ])->save();

            return response()->json([
                'reference' => $reference,
                'authorizationUrl' => $init['authorization_url'],
                'publicKey' => $this->paystack->publicKey(),
                'configured' => $this->paystack->configured(),
            ], 201);
        });
    }
}
