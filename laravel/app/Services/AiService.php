<?php

namespace App\Services;

use App\Models\AiUsage;
use App\Models\User;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;

/** AI text generation through OpenAI-compatible endpoints such as OpenRouter. */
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

        $primaryModel = (string) config('services.ai.model');
        $models = array_values(array_unique(array_filter([$primaryModel, ...config('services.ai.fallback_models', [])])));
        $model = $primaryModel;
        $success = false;
        $text = '';
        $suggestions = [];
        $promptTokens = 0;
        $completionTokens = 0;

        try {
            $lastFailure = null;
            foreach ($models as $index => $candidate) {
                $model = $candidate;
                try {
                    $res = Http::withToken((string) config('services.ai.api_key'))
                        ->acceptJson()
                        ->timeout(60)
                        ->post(rtrim((string) config('services.ai.base_url'), '/').'/chat/completions', [
                            'model' => $candidate,
                            'messages' => $messages,
                            'max_tokens' => 400,
                            'temperature' => 0.8,
                        ]);
                } catch (ConnectionException $e) {
                    Log::warning('Could not connect to AI provider.', ['model' => $candidate, 'message' => Str::limit($e->getMessage(), 300)]);
                    $lastFailure = new \RuntimeException('PryntKit could not connect to OpenRouter. Check the host connection and try again.');
                    if ($index < count($models) - 1) continue;
                    throw $lastFailure;
                }

                if (! $res->successful()) {
                    $providerMessage = (string) ($res->json('error.message') ?? $res->json('message') ?? 'No provider error message returned');
                    Log::warning('AI provider rejected a text generation request.', ['status' => $res->status(), 'model' => $candidate, 'provider_message' => Str::limit($providerMessage, 500)]);
                    $lastFailure = new \RuntimeException(match ($res->status()) {
                        401, 403 => 'OpenRouter rejected the API key. Recheck AI_API_KEY in .env.',
                        402 => 'OpenRouter requires billing or credits for this request. Check the model access and account billing settings.',
                        404 => 'OpenRouter could not find an AI model. Check AI_MODEL and AI_FALLBACK_MODELS in .env.',
                        429 => 'All configured free AI models are rate-limited right now. Try again later.',
                        default => 'The AI provider returned HTTP '.$res->status().'. Check the Laravel log for details.',
                    });
                    if ($index < count($models) - 1 && in_array($res->status(), [402, 404, 429, 500, 502, 503, 504], true)) continue;
                    throw $lastFailure;
                }

                $candidateText = trim((string) $res->json('choices.0.message.content', ''));
                $candidateSuggestions = array_values(array_filter(array_map('trim', preg_split('/\R/u', $candidateText) ?: []), fn ($line) => $line !== ''));
                if ($candidateText === '' || count($candidateSuggestions) < 3) {
                    Log::warning('AI provider returned fewer than three suggestions.', ['model' => $candidate, 'suggestion_count' => count($candidateSuggestions), 'request_id' => $res->header('x-openrouter-request-id')]);
                    $lastFailure = new \RuntimeException('The AI provider returned fewer than 3 suggestions. Try generating again.');
                    if ($index < count($models) - 1) continue;
                    throw $lastFailure;
                }
                $text = $candidateText;
                $suggestions = array_slice($candidateSuggestions, 0, 3);
                $promptTokens = (int) $res->json('usage.prompt_tokens', 0);
                $completionTokens = (int) $res->json('usage.completion_tokens', 0);
                $success = true;
                break;
            }

            if (! $success) throw $lastFailure ?? new \RuntimeException('No AI model is configured.');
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

        return ['text' => $text, 'suggestions' => $suggestions];
    }
}
