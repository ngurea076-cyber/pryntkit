<?php

namespace App\Http\Controllers;

use App\Services\AiService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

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
            'prompt' => ['required', 'string', 'max:500'],
            'context' => ['sometimes', 'nullable', 'string', 'max:500'],
            'purpose' => ['sometimes', Rule::in(['field', 'builder', 'description'])],
        ]);

        $user = $request->user();
        if ($this->ai->usageToday($user) >= $this->ai->dailyLimit($user)) {
            abort(429, "You've reached today's AI writing limit. Try again tomorrow.");
        }

        try {
            $result = $this->ai->generate($user, $data['purpose'] ?? 'field', $data['prompt'], $data['context'] ?? null);
        } catch (\RuntimeException $e) {
            abort(502, $e->getMessage());
        }

        return response()->json($result);
    }
}
