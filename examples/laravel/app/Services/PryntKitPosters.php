<?php

namespace App\Services;

use Illuminate\Http\Client\PendingRequest;
use Illuminate\Support\Facades\Http;
use RuntimeException;

/**
 * Server-side client for the PryntKit Studio event poster API.
 * The API key comes from config/services.php (environment variables) and never reaches a browser.
 */
class PryntKitPosters
{
    public function __construct(
        private readonly string $baseUrl,
        private readonly string $apiKey,
        private readonly string $integrationId,
    ) {
    }

    public static function fromConfig(): self
    {
        $c = config('services.pryntkit');

        return new self(rtrim($c['api_url'], '/'), $c['api_key'], $c['integration_id']);
    }

    private function http(?string $idempotencyKey = null): PendingRequest
    {
        $request = Http::baseUrl($this->baseUrl)
            ->withToken($this->apiKey)
            ->acceptJson()
            ->timeout(15);

        return $idempotencyKey ? $request->withHeaders(['Idempotency-Key' => $idempotencyKey]) : $request;
    }

    /**
     * Pushes tickets after every change. `version` must increase for each change to a ticket
     * (older versions are ignored, so retries and out-of-order jobs are safe).
     *
     * @param  array<int, array<string, mixed>>  $tickets
     */
    public function syncTickets(array $tickets): array
    {
        return $this->http()
            ->post("/integrations/{$this->integrationId}/tickets/batch", ['tickets' => $tickets])
            ->throw()
            ->json('data');
    }

    public function revokeTicket(string $eventId, string $ticketId, string $reason = 'REVOKED'): array
    {
        return $this->http()
            ->post("/integrations/{$this->integrationId}/tickets/".rawurlencode($ticketId).'/revoke', [
                'externalEventId' => $eventId,
                'reason' => $reason,
            ])
            ->throw()
            ->json();
    }

    /**
     * Single-use launch URL for the hosted poster editor (valid for `expiresIn` seconds).
     * Throws when the ticket isn't eligible or the campaign is closed (the message says why).
     */
    public function launchUrl(string $campaignId, string $eventId, string $ticketId, string $returnUrl): string
    {
        // One key per click (launch links work once); Http::retry() reuses it for retries of this request.
        $response = $this->http('launch-'.$ticketId.'-'.bin2hex(random_bytes(8)))
            ->post("/campaigns/{$campaignId}/launch-sessions", [
                'integrationId' => $this->integrationId,
                'externalEventId' => $eventId,
                'externalTicketId' => $ticketId,
                'returnUrl' => $returnUrl,
            ]);

        if ($response->status() !== 201) {
            throw new RuntimeException($response->json('message') ?? 'Poster unavailable for this ticket');
        }

        return $response->json('launchUrl');
    }

    /** Headless: submit a poster, then poll status() until it is "finalized". */
    public function submitPoster(string $campaignId, string $eventId, string $ticketId, array $values = []): array
    {
        return $this->http('poster-'.$ticketId)
            ->post("/campaigns/{$campaignId}/posters", [
                'externalEventId' => $eventId,
                'externalTicketId' => $ticketId,
                'values' => (object) $values,
            ])
            ->throw()
            ->json();
    }

    public function status(string $campaignId, string $posterId): array
    {
        return $this->http()->get("/campaigns/{$campaignId}/posters/{$posterId}")->throw()->json();
    }

    /** Short-lived download link. Downloads never use up campaign capacity. */
    public function downloadUrl(string $campaignId, string $posterId): string
    {
        return $this->http()->get("/campaigns/{$campaignId}/posters/{$posterId}/download")->throw()->json('url');
    }

    /**
     * Verifies `PryntKit-Signature: t=<unix>,v1=<hex HMAC-SHA256 of "<t>.<raw body>">`.
     */
    public static function verifySignature(string $rawBody, ?string $header, string $secret, int $tolerance = 300, ?int $now = null): bool
    {
        $parts = [];
        foreach (explode(',', (string) $header) as $pair) {
            [$k, $v] = array_pad(explode('=', $pair, 2), 2, '');
            $parts[$k] = $v;
        }
        $t = filter_var($parts['t'] ?? null, FILTER_VALIDATE_INT);
        if ($t === false || empty($parts['v1']) || abs(($now ?? time()) - $t) > $tolerance) {
            return false;
        }
        $expected = hash_hmac('sha256', $t.'.'.$rawBody, $secret);

        return hash_equals($expected, $parts['v1']);
    }
}
