<?php

namespace App\Http\Controllers;

use App\Services\PryntKitPosters;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Log;

/**
 * Receives signed PryntKit webhooks. Exclude this route from CSRF verification
 * (bootstrap/app.php: $middleware->validateCsrfTokens(except: ['webhooks/pryntkit'])).
 */
class PryntKitWebhookController extends Controller
{
    public function __invoke(Request $request): Response
    {
        $raw = $request->getContent();
        if (! PryntKitPosters::verifySignature($raw, $request->header('PryntKit-Signature'), config('services.pryntkit.webhook_secret'))) {
            return response('bad signature', 400);
        }

        $event = json_decode($raw, true, 512, JSON_THROW_ON_ERROR);

        // Retries and replays reuse the event id: process each one once.
        if (! Cache::add('pryntkit-webhook:'.$event['id'], true, now()->addDays(7))) {
            return response('duplicate', 200);
        }

        match ($event['type']) {
            'poster.finalized' => Log::info('Poster ready', $event['data']),
            'campaign.capacity_low', 'campaign.capacity_exhausted' => Log::warning('Poster capacity', $event['data']),
            default => Log::info('PryntKit event', ['type' => $event['type']]),
        };

        return response('ok', 200);
    }
}
