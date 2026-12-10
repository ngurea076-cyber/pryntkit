<?php

namespace App\Services;

use App\Models\AiUsage;
use App\Models\User;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;

/** AI text generation via an OpenAI-compatible endpoint (OpenRouter + Gemini by default). */
class AiService
{
    public function enabled(): bool
    {
        return (bool) config('services.ai.api_key');
    }

    public function dailyLimit(User $user): int
    {
        $base = (int) config('services.ai.daily_limit', 30);

        return $user->isStaff() ? $base * 10 : $base;
    }

    public function usageToday(User $user): int
    {
        return AiUsage::query()
            ->where('user_id', $user->id)
            ->where('created_at', '>=', now()->startOfDay())
            ->count();
    }

    /**
     * Generate text for a field. Returns ['text' => string, 'suggestions' => string[]].
     *
     * @throws \RuntimeException on provider failure
     */
    public function generate(User $user, string $purpose, string $prompt, ?string $context = null): array
    {
        $messages = [
            ['role' => 'system', 'content' => 'You write short, polished copy for Kenyan print and design templates. Reply with only the requested text, no preamble.'],
            ['role' => 'user', 'content' => trim($prompt.($context ? "\n\nContext: ".$context : ''))],
        ];

        $model = (string) config('services.ai.model');
        $success = false;
        $text = '';
        $promptTokens = 0;
        $completionTokens = 0;

        try {
            $res = Http::withToken((string) config('services.ai.api_key'))
                ->acceptJson()
                ->timeout(60)
                ->post(rtrim((string) config('services.ai.base_url'), '/').'/chat/completions', [
                    'model' => $model,
                    'messages' => $messages,
                    'max_tokens' => 400,
                    'temperature' => 0.8,
                ]);

            if (! $res->successful()) {
                $providerMessage = (string) ($res->json('error.message') ?? $res->json('message') ?? 'No provider error message returned');
                Log::warning('OpenRouter rejected a text generation request.', [
                    'status' => $res->status(),
                    'model' => $model,
                    'provider_message' => Str::limit($providerMessage, 500),
                ]);

                throw new \RuntimeException(match ($res->status()) {
                    401, 403 => 'OpenRouter rejected the API key. Recheck AI_API_KEY in .env.',
                    402 => 'OpenRouter requires billing or credits for this request. Check the model access and account billing settings.',
                    404 => 'OpenRouter could not find the configured AI model. Check AI_MODEL in .env.',
                    429 => 'The free AI model is rate-limited right now. Wait a little and try again.',
                    default => 'OpenRouter returned HTTP '.$res->status().'. Check the Laravel log for the provider response.',
                });
            }
            $text = trim((string) $res->json('choices.0.message.content', ''));
            if ($text === '' && $res->json('error.message')) {
                $providerMessage = (string) $res->json('error.message');
                Log::warning('OpenRouter returned an empty AI response.', [
                    'model' => $model,
                    'provider_message' => Str::limit($providerMessage, 500),
                    'request_id' => $res->header('x-openrouter-request-id'),
                ]);
                throw new \RuntimeException('The AI provider returned no text. Check the Laravel log for the provider response.');
            }
            $promptTokens = (int) $res->json('usage.prompt_tokens', 0);
            $completionTokens = (int) $res->json('usage.completion_tokens', 0);
            $success = $text !== '';
        } catch (ConnectionException $e) {
            Log::warning('Could not connect to OpenRouter.', [
                'model' => $model,
                'message' => Str::limit($e->getMessage(), 300),
            ]);
            throw new \RuntimeException('PryntKit could not connect to OpenRouter. Check the host connection and try again.');
        } finally {
            AiUsage::create([
                'user_id' => $user->id,
                'purpose' => $purpose,
                'model' => $model,
                'prompt_tokens' => $promptTokens,
                'completion_tokens' => $completionTokens,
                'success' => $success,
            ]);
        }

        if (! $success) {
            throw new \RuntimeException('The AI service did not return any text. Please try again.');
        }

        // Split multi-line replies into pickable suggestions.
        $lines = array_values(array_filter(array_map('trim', explode("\n", $text)), fn ($l) => $l !== ''));

        return ['text' => $text, 'suggestions' => array_slice($lines, 0, 5)];
    }
}
