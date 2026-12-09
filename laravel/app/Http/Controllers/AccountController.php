<?php

namespace App\Http\Controllers;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class AccountController extends Controller
{
    /** Update profile fields (name, phone, recently-viewed privacy). */
    public function update(Request $request): JsonResponse
    {
        $user = $request->user();
        if (is_string($request->input('username'))) {
            $request->merge(['username' => mb_strtolower(trim($request->input('username')))]);
        }

        $data = $request->validate([
            'name' => ['sometimes', 'string', 'max:120'],
            'username' => ['sometimes', 'nullable', 'string', 'min:3', 'max:30', 'regex:/^[a-z0-9_]+$/', Rule::unique('users', 'username')->ignore($user->id)],
            'phone' => ['sometimes', 'nullable', 'string', 'max:40'],
            'recently_viewed_enabled' => ['sometimes', 'boolean'],
            'marketing_opt_in' => ['sometimes', 'boolean'],
        ]);

        $user->fill($data)->save();

        return response()->json(['ok' => true]);
    }

    /** Viewing-history preference. */
    public function preferences(Request $request): JsonResponse
    {
        return response()->json(['recentlyViewedEnabled' => (bool) $request->user()->recently_viewed_enabled]);
    }

    public function updatePreferences(Request $request): JsonResponse
    {
        $data = $request->validate([
            'recentlyViewedEnabled' => ['required', 'boolean'],
        ]);

        $user = $request->user();
        $user->recently_viewed_enabled = $data['recentlyViewedEnabled'];
        $user->save();

        return response()->json(['recentlyViewedEnabled' => (bool) $user->recently_viewed_enabled]);
    }

    /** Switch between personal and creator (applies immediately). */
    public function setAccountType(Request $request): JsonResponse
    {
        $data = $request->validate([
            'account_type' => ['required', Rule::in(['personal', 'creator'])],
        ]);

        $user = $request->user();
        $user->account_type = $data['account_type'];
        $user->save();

        return response()->json([
            'accountType' => $user->account_type,
            'canUseEventFeatures' => $user->canUseEventFeatures(),
        ]);
    }
}
