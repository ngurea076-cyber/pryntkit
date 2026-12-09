<?php

namespace App\Http\Controllers\Auth;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Support\Permissions;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class AuthController extends Controller
{
    /** Register a new account (personal or creator) and sign in. */
    public function register(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'email' => ['required', 'string', 'email', 'max:255', 'unique:users,email'],
            'password' => ['required', 'string', 'min:'.Permissions::MIN_PASSWORD_LENGTH, 'max:128'],
            'account_type' => ['sometimes', Rule::in(['personal', 'creator'])],
            'marketing_opt_in' => ['sometimes', 'boolean'],
        ]);

        $user = User::create([
            'name' => $data['name'],
            'email' => mb_strtolower($data['email']),
            'password' => $data['password'],
            'account_type' => $data['account_type'] ?? 'personal',
            'role' => 'customer',
            'marketing_opt_in' => (bool) ($data['marketing_opt_in'] ?? false),
        ]);

        event(new \Illuminate\Auth\Events\Registered($user));

        Auth::login($user);
        if ($request->hasSession()) {
            $request->session()->regenerate();
        }

        return response()->json(['user' => $this->profile($user)], 201);
    }

    /** Email + password sign-in (session cookie). */
    public function login(Request $request): JsonResponse
    {
        $data = $request->validate([
            'email' => ['required', 'string', 'email'],
            'password' => ['required', 'string'],
            'remember' => ['sometimes', 'boolean'],
        ]);

        $user = User::where('email', mb_strtolower($data['email']))->first();

        if (! $user || ! $user->password || ! Hash::check($data['password'], $user->password)) {
            throw ValidationException::withMessages([
                'email' => ['These credentials do not match our records.'],
            ]);
        }

        if ($user->banned) {
            throw ValidationException::withMessages([
                'email' => ['This account has been suspended.'],
            ]);
        }

        Auth::login($user, (bool) ($data['remember'] ?? false));
        if ($request->hasSession()) {
            $request->session()->regenerate();
        }

        return response()->json(['user' => $this->profile($user)]);
    }

    /** The current session user, or null. */
    public function me(Request $request): JsonResponse
    {
        $user = $request->user();

        return response()->json(['user' => $user ? $this->profile($user) : null]);
    }

    public function logout(Request $request): JsonResponse
    {
        Auth::guard('web')->logout();
        if ($request->hasSession()) {
            $request->session()->invalidate();
            $request->session()->regenerateToken();
        }

        return response()->json(['ok' => true]);
    }

    /** Change the signed-in user's password (requires the current one). */
    public function changePassword(Request $request): JsonResponse
    {
        $data = $request->validate([
            'currentPassword' => ['required', 'string'],
            'newPassword' => ['required', 'string', 'min:10', 'max:128'],
        ]);

        $user = $request->user();
        if (! $user->password || ! Hash::check($data['currentPassword'], $user->password)) {
            throw ValidationException::withMessages(['currentPassword' => ['That password is incorrect.']]);
        }

        $user->password = Hash::make($data['newPassword']);
        $user->save();

        return response()->json(['ok' => true]);
    }

    /** Permanently delete the signed-in user's account. */
    public function deleteAccount(Request $request): JsonResponse
    {
        $data = $request->validate([
            'password' => ['required', 'string'],
        ]);

        $user = $request->user();
        if (! $user->password || ! Hash::check($data['password'], $user->password)) {
            throw ValidationException::withMessages(['password' => ['That password is incorrect.']]);
        }

        Auth::guard('web')->logout();
        if ($request->hasSession()) {
            $request->session()->invalidate();
            $request->session()->regenerateToken();
        }
        $user->delete();

        return response()->json(['ok' => true]);
    }

    /** Shape the user for the frontend (no secrets). */
    private function profile(User $user): array
    {
        return [
            'id' => $user->id,
            'name' => $user->name,
            'username' => $user->username,
            'email' => $user->email,
            'emailVerified' => $user->hasVerifiedEmail(),
            'image' => $user->image,
            'role' => $user->role,
            'roles' => $user->roles(),
            'isStaff' => $user->isStaff(),
            'accountType' => $user->account_type,
            'phone' => $user->phone,
            'recentlyViewedEnabled' => $user->recently_viewed_enabled,
            'marketingOptIn' => $user->marketing_opt_in,
        ];
    }
}
