<?php

namespace App\Services;

use Illuminate\Support\Facades\Http;

/** Thin Paystack client. Falls back to a stub URL when no secret key is configured (local dev). */
class Paystack
{
    public function configured(): bool
    {
        return (bool) config('services.paystack.secret_key');
    }

    public function publicKey(): ?string
    {
        return config('services.paystack.public_key');
    }

    /**
     * Initialize a transaction.
     *
     * @return array{authorization_url:string, access_code:?string, reference:string}
     */
    public function initialize(string $reference, int $amountCents, string $email, string $callbackUrl, array $metadata = []): array
    {
        if (! $this->configured()) {
            // Offline/dev stub so the checkout flow is usable without live keys.
            return [
                'authorization_url' => rtrim((string) config('app.frontend_url'), '/')."/checkout/mock?reference={$reference}",
                'access_code' => null,
                'reference' => $reference,
            ];
        }

        $res = Http::withToken(config('services.paystack.secret_key'))
            ->acceptJson()
            ->post('https://api.paystack.co/transaction/initialize', [
                'reference' => $reference,
                'amount' => $amountCents,
                'currency' => 'KES',
                'email' => $email,
                'callback_url' => $callbackUrl,
                'metadata' => $metadata,
            ]);

        $res->throw();
        $data = $res->json('data');

        return [
            'authorization_url' => $data['authorization_url'],
            'access_code' => $data['access_code'] ?? null,
            'reference' => $data['reference'] ?? $reference,
        ];
    }

    /** Verify a transaction by reference (used by the client-side confirm step). */
    public function verify(string $reference): ?array
    {
        if (! $this->configured()) {
            return null;
        }

        $res = Http::withToken(config('services.paystack.secret_key'))->acceptJson()
            ->connectTimeout(4)
            ->timeout(10)
            ->get("https://api.paystack.co/transaction/verify/{$reference}");

        return $res->ok() ? $res->json('data') : null;
    }

    /** Validate a webhook signature (HMAC-SHA512 of the raw body with the secret key). */
    public function signatureValid(string $rawBody, ?string $signature): bool
    {
        $secret = config('services.paystack.secret_key');
        if (! $secret || ! $signature) {
            return false;
        }

        return hash_equals(hash_hmac('sha512', $rawBody, $secret), $signature);
    }
}
