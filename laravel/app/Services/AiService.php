<?php

namespace App\Services;

use App\Models\AiUsage;
use App\Models\User;
use Illuminate\Support\Facades\Http;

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
                ->timeout(30)
                ->post(rtrim((string) config('services.ai.base_url'), '/').'/chat/completions', [
                    'model' => $model,
                    'messages' => $messages,
                    'max_tokens' => 400,
                    'temperature' => 0.8,
                ]);

            $res->throw();
            $text = trim((string) $res->json('choices.0.message.content', ''));
            $promptTokens = (int) $res->json('usage.prompt_tokens', 0);
            $completionTokens = (int) $res->json('usage.completion_tokens', 0);
            $success = $text !== '';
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
