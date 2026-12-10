<?php

namespace App\Http\Controllers;

use App\Services\AiService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Arr;
use Illuminate\Validation\Rule;
use Throwable;

class AiController extends Controller
{
    public function __construct(private AiService $ai) {}

    public function config(Request $request): JsonResponse
    {
        $user = $request->user();

        return response()->json([
            'enabled' => $this->ai->enabled(),
            'dailyLimit' => $this->ai->dailyLimit($user),
            'usedToday' => $this->ai->usageToday($user),
            'model' => config('services.ai.model'),
        ]);
    }

    public function text(Request $request): JsonResponse
    {
        if (! $this->ai->enabled()) {
            abort(503, 'AI writing is not configured.');
        }

        $data = $request->validate([
            'purpose' => ['sometimes', Rule::in(['field', 'builder', 'description'])],
            'templateTitle' => ['sometimes', 'nullable', 'string', 'max:160'],
            'category' => ['sometimes', 'nullable', 'string', 'max:80'],
            'fieldLabel' => ['required', 'string', 'max:80'],
            'currentValue' => ['sometimes', 'nullable', 'string', 'max:2000'],
            'instruction' => ['sometimes', 'nullable', 'string', 'max:300'],
            'language' => ['sometimes', Rule::in(['en', 'sw'])],
            'maxLength' => ['sometimes', 'nullable', 'integer', 'min:1', 'max:2000'],
            'maxLines' => ['sometimes', 'nullable', 'integer', 'min:1', 'max:40'],
            'otherFields' => ['sometimes', 'array', 'max:12'],
            'otherFields.*' => ['string', 'max:300'],
        ]);

        $user = $request->user();
        if ($this->ai->usageToday($user) >= $this->ai->dailyLimit($user)) {
            abort(429, "You've reached today's AI writing limit. Try again tomorrow.");
        }

        $language = ($data['language'] ?? 'en') === 'sw' ? 'Kiswahili' : 'English';
        $constraints = [];
        if (! empty($data['maxLength'])) $constraints[] = 'Each suggestion must be no more than '.$data['maxLength'].' characters.';
        if (! empty($data['maxLines'])) $constraints[] = 'Each suggestion must use no more than '.$data['maxLines'].' lines.';
        $prompt = implode("\n", array_filter([
            'Write 3 distinct, ready-to-use options for the customer field "'.$data['fieldLabel'].'" in '.$language.'.',
            ! empty($data['templateTitle']) ? 'Design: '.$data['templateTitle'].'.' : null,
            ! empty($data['category']) ? 'Design category: '.$data['category'].'.' : null,
            ! empty($data['instruction']) ? 'Customer direction: '.$data['instruction'] : null,
            ! empty($data['currentValue']) ? 'Improve or use this existing text as a reference: '.$data['currentValue'] : null,
            $constraints ? implode(' ', $constraints) : null,
            'Use the related values only to keep names, dates and details consistent. Do not invent contact details, prices, dates or promises.',
            'Return exactly 3 options, one option per line, without bullets, numbering, quotes or explanations.',
        ]));
        $context = collect(Arr::get($data, 'otherFields', []))
            ->map(fn ($value, $label) => mb_substr((string) $label, 0, 80).': '.mb_substr((string) $value, 0, 300))
            ->implode("\n");

        try {
            $result = $this->ai->generate($user, $data['purpose'] ?? 'field', $prompt, $context ?: null);
        } catch (Throwable $e) {
            report($e);
            abort(502, $e instanceof \RuntimeException ? $e->getMessage() : 'AI writing is temporarily unavailable. Please try again.');
        }

        // Treat model output as suggestions, then enforce the same bounds as the destination field.
        $maxLength = (int) ($data['maxLength'] ?? 2000);
        $maxLines = (int) ($data['maxLines'] ?? 1);
        $suggestions = collect($result['suggestions'] ?? [])
            ->map(function ($suggestion) use ($maxLength, $maxLines) {
                $lines = preg_split('/\R/u', trim((string) $suggestion)) ?: [];
                $text = implode("\n", array_slice($lines, 0, $maxLines));
                $text = preg_replace('/^\s*(?:[-*•]|\d+[.)])\s*/u', '', $text) ?? $text;

                return mb_substr(trim($text), 0, $maxLength);
            })
            ->filter(fn ($suggestion) => $suggestion !== '')
            ->values()
            ->all();

        return response()->json(array_merge($result, [
            'suggestions' => $suggestions,
            'remainingToday' => max(0, $this->ai->dailyLimit($user) - $this->ai->usageToday($user)),
        ]));
    }
}
