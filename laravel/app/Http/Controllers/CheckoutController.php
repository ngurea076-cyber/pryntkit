<?php

namespace App\Http\Controllers;

use App\Models\Order;
use App\Models\Payment;
use App\Models\Template;
use App\Models\TemplateBundle;
use App\Services\AccessService;
use App\Services\Paystack;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class CheckoutController extends Controller
{
    public function __construct(private Paystack $paystack, private AccessService $access) {}

    /** Buy 7-day access to a single premium template. */
    public function template(Request $request, Template $template): JsonResponse
    {
        abort_if($template->status !== 'PUBLISHED', 404, 'Template not available');

        if ($template->access !== 'PREMIUM') {
            abort(422, 'This template is free — no purchase needed.');
        }
        if ($this->access->hasActiveEntitlement($request->user()->id, $template->id)) {
            abort(409, 'You already have access to this template.');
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
                'access_days' => 7,
            ],
        );
    }

    /** Buy a bundle (access to every template in it for the bundle's window). */
    public function bundle(Request $request, TemplateBundle $bundle): JsonResponse
    {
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
        );
    }

    private function startCheckout(Request $request, string $kind, int $amountCents, array $item): JsonResponse
    {
        $user = $request->user();

        return DB::transaction(function () use ($request, $user, $kind, $amountCents, $item) {
            $order = Order::create([
                'user_id' => $user->id,
                'kind' => $kind,
                'status' => 'PENDING',
                'currency' => 'KES',
                'subtotal_cents' => $amountCents,
                'discount_cents' => 0,
                'total_cents' => $amountCents,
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
                'amount_cents' => $amountCents,
                'currency' => 'KES',
            ]);

            $init = $this->paystack->initialize(
                reference: $reference,
                amountCents: $amountCents,
                email: $user->email,
                callbackUrl: rtrim((string) config('app.frontend_url'), '/').'/checkout/callback?reference='.$reference,
                metadata: ['order_id' => $order->id, 'user_id' => $user->id],
            );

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
