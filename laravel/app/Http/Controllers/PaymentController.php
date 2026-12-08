<?php

namespace App\Http\Controllers;

use App\Models\Payment;
use App\Models\PaymentEvent;
use App\Models\Template;
use App\Models\TemplateBundle;
use App\Services\CampaignPricing;
use App\Services\PaymentService;
use App\Services\Paystack;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\DB;

class PaymentController extends Controller
{
    public function __construct(private Paystack $paystack, private PaymentService $payments, private CampaignPricing $campaignPricing) {}

    public function config(): JsonResponse
    {
        return response()->json([
            'publicKey' => $this->paystack->publicKey(),
            'configured' => $this->paystack->configured(),
            'enabled' => $this->paystack->configured(),
        ]);
    }

    /** Server-side price quote with optional coupon (checkout repeats the same calculation). */
    public function validateQuote(Request $request): JsonResponse
    {
        $data = $request->validate([
            'templateId' => ['nullable', 'uuid', 'required_without:bundleId'],
            'bundleId' => ['nullable', 'uuid', 'required_without:templateId'],
            'code' => ['sometimes', 'nullable', 'string', 'max:30'],
        ]);
        abort_if(! empty($data['templateId']) && ! empty($data['bundleId']), 422, 'Choose one item to price.');

        if (! empty($data['templateId'])) {
            $item = Template::query()->where('status', 'PUBLISHED')->findOrFail($data['templateId']);
            $quote = $this->campaignPricing->quote('template', $item->id, (int) $item->price_cents, $request->user(), $data['code'] ?? null);
        } else {
            $item = TemplateBundle::query()->where('status', 'PUBLISHED')->findOrFail($data['bundleId']);
            $quote = $this->campaignPricing->quote('bundle', $item->id, (int) $item->price_cents, $request->user(), $data['code'] ?? null);
        }

        return response()->json([
            ...$quote,
            'campaign' => $quote['campaign'] ? [
                'id' => $quote['campaign']->id,
                'name' => $quote['campaign']->name,
                'label' => $quote['campaign']->label(),
                'code' => $quote['campaign']->code,
            ] : null,
        ]);
    }

    /** Paystack server-to-server webhook. Verifies the signature and grants access once. */
    public function webhook(Request $request): JsonResponse
    {
        $raw = $request->getContent();
        $signature = $request->header('x-paystack-signature');
        $valid = $this->paystack->signatureValid($raw, $signature);

        $payload = json_decode($raw, true) ?: [];
        $reference = $payload['data']['reference'] ?? null;
        $hash = hash('sha256', $raw);

        // Idempotency: ignore duplicate deliveries.
        $event = PaymentEvent::query()->where('payload_hash', $hash)->first();
        if ($event) {
            return response()->json(['ok' => true]);
        }

        $event = PaymentEvent::create([
            'provider' => 'paystack',
            'event_type' => $payload['event'] ?? 'unknown',
            'reference' => $reference,
            'payload_hash' => $hash,
            'signature_valid' => $valid,
            'payload' => $payload,
            'processed_at' => null,
        ]);

        if ($valid && ($payload['event'] ?? null) === 'charge.success' && $reference) {
            $providerData = $payload['data'] ?? [];
            $payment = Payment::query()->where('reference', $reference)->first();
            if ($payment && $this->matchesPayment($payment, $providerData) && ($providerData['status'] ?? null) === 'success') {
                $this->payments->markPaidAndGrant($payment, $providerData);
                $event->forceFill(['processed_at' => now()])->save();
            } else {
                $event->forceFill(['error' => 'Payment reference, amount, currency, or status did not match.'])->save();
            }
        } elseif ($valid) {
            $event->forceFill(['processed_at' => now()])->save();
        }

        return response()->json(['ok' => true]);
    }

    /** Client-side confirm after redirect back from Paystack. */
    public function verify(Request $request): JsonResponse
    {
        $data = $request->validate(['reference' => ['required', 'string']]);

        $payment = Payment::query()->where('reference', $data['reference'])->with('order')->first();
        abort_if(! $payment, 404, 'Payment not found');
        abort_if($payment->order?->user_id !== $request->user()->id, 403, 'Not your payment');

        // A webhook may have completed the purchase while the customer was still on Paystack.
        // Trust our already-verified terminal state and avoid a second, slower gateway request.
        if (in_array($payment->status, ['SUCCESS', 'FAILED', 'ABANDONED'], true)) {
            return response()->json([
                'status' => $payment->status,
                'orderStatus' => $payment->order?->status,
            ]);
        }

        if ($this->paystack->configured()) {
            try {
                $result = $this->paystack->verify($data['reference']);
            } catch (ConnectionException $e) {
                report($e);

                return response()->json([
                    'status' => $payment->status,
                    'orderStatus' => $payment->order?->status,
                    'verificationPending' => true,
                ]);
            }
            if ($result && ! $this->matchesPayment($payment, $result)) {
                abort(422, 'The verified transaction details do not match this order.');
            }
            if (($result['status'] ?? null) === 'success') {
                $this->payments->markPaidAndGrant($payment, $result);
            } elseif (in_array($result['status'] ?? null, ['failed', 'abandoned'], true)) {
                $payment->forceFill([
                    'status' => ($result['status'] ?? null) === 'abandoned' ? 'ABANDONED' : 'FAILED',
                    'failure_reason' => $result['gateway_response'] ?? $result['status'],
                ])->save();
                $payment->order()->where('status', 'PENDING')->update([
                    'status' => ($result['status'] ?? null) === 'abandoned' ? 'CANCELLED' : 'FAILED',
                ]);
            }
        } else {
            // Dev mode (no Paystack keys): treat the confirm as success.
            $this->payments->markPaidAndGrant($payment);
        }

        return response()->json([
            'status' => $payment->fresh()->status,
            'orderStatus' => $payment->order()->first()?->status,
        ]);
    }

    /** Ensure provider confirmation matches the exact server-created order. */
    private function matchesPayment(Payment $payment, array $providerData): bool
    {
        return ($providerData['reference'] ?? null) === $payment->reference
            && (int) ($providerData['amount'] ?? -1) === $payment->amount_cents
            && strtoupper((string) ($providerData['currency'] ?? '')) === strtoupper($payment->currency);
    }

    /**
     * Admin: re-check a payment with Paystack (e.g. a webhook was missed) and fulfil it if paid.
     * Never marks anything paid without Paystack's confirmation.
     */
    public function reconcile(string $reference): JsonResponse
    {
        $payment = Payment::query()->where('reference', $reference)->with('order')->first();
        abort_if(! $payment, 404, 'Payment not found');
        abort_unless($this->paystack->configured(), 422, 'Paystack is not configured, so payments cannot be checked.');

        $result = $this->paystack->verify($reference);
        if ($result && ! $this->matchesPayment($payment, $result)) {
            abort(422, 'The verified transaction details do not match this order.');
        }
        if (($result['status'] ?? null) === 'success') {
            $this->payments->markPaidAndGrant($payment, $result);
        }

        return response()->json([
            'status' => $payment->fresh()->status,
            'orderStatus' => $payment->order()->first()?->status,
            'paystackStatus' => $result['status'] ?? null,
        ]);
    }

    public function myOrders(Request $request): JsonResponse
    {
        $orders = DB::table('orders')
            ->leftJoin('payments', 'payments.order_id', '=', 'orders.id')
            ->where('orders.user_id', $request->user()->id)
            ->orderByDesc('orders.created_at')->limit(50)
            ->get(['orders.*', 'payments.reference as payment_reference', 'payments.status as payment_status']);

        return response()->json($orders->map(fn ($o) => [
            'id' => $o->id,
            'kind' => $o->kind,
            'status' => $o->status,
            'totalCents' => (int) $o->total_cents,
            'currency' => $o->currency,
            'createdAt' => $o->created_at,
            'paidAt' => $o->paid_at,
            'paymentReference' => $o->payment_reference,
            'paymentStatus' => $o->payment_status,
        ])->all());
    }

    public function myEntitlements(Request $request): JsonResponse
    {
        $now = now();

        // Latest grant per template (active or expired), with template details for the Purchases page.
        $rows = DB::table('entitlements')
            ->where('user_id', $request->user()->id)
            ->orderByDesc('expires_at')
            ->get()
            ->groupBy('template_id')
            ->map(fn ($grants) => $grants->first());

        $templates = \App\Models\Template::query()
            ->whereIn('id', $rows->keys())
            ->get()
            ->keyBy('id');

        $data = $rows->values()->map(function ($e) use ($templates, $now) {
            $t = $templates->get($e->template_id);

            return [
                'templateId' => $e->template_id,
                'template' => $t ? [
                    'slug' => $t->slug,
                    'title' => $t->title,
                    'previewUrl' => \App\Models\Template::apiUrl($t->preview_url),
                    'sizeLabel' => $t->size_label,
                ] : null,
                'source' => $e->source,
                'expiresAt' => $e->expires_at,
                'active' => $e->expires_at > $now,
            ];
        })->filter(fn ($r) => $r['template'] !== null)->values();

        return response()->json(['data' => $data]);
    }

    public function entitlementFor(Request $request, string $templateId): JsonResponse
    {
        $now = now();
        $row = DB::table('entitlements')
            ->where('user_id', $request->user()->id)
            ->where('template_id', $templateId)
            ->where('expires_at', '>', $now)
            ->orderByDesc('expires_at')->first();

        return response()->json([
            'active' => (bool) $row,
            'expiresAt' => $row->expires_at ?? null,
        ]);
    }
}
