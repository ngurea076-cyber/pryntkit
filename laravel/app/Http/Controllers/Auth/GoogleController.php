<?php

namespace App\Http\Controllers\Auth;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Str;
use Laravel\Socialite\Facades\Socialite;

class GoogleController extends Controller
{
    /** Whether Google sign-in is configured (frontend hides the button when false). */
    public static function configured(): bool
    {
        return (bool) (config('services.google.client_id') && config('services.google.client_secret'));
    }

    /** Begin the OAuth flow. Remembers where to return and the chosen account type. */
    public function redirect(Request $request): RedirectResponse
    {
        abort_unless(self::configured(), 404);

        $request->session()->put('oauth_next', $this->safeNext($request->query('next')));
        $request->session()->put('oauth_account_type', $request->query('account_type') === 'creator' ? 'creator' : 'personal');

        return Socialite::driver('google')
            ->with(['prompt' => 'select_account'])
            ->redirect();
    }

    /** OAuth callback: find or create the user, sign in, return to the frontend. */
    public function callback(Request $request): RedirectResponse
    {
        abort_unless(self::configured(), 404);

        $frontend = rtrim((string) config('app.frontend_url'), '/');
        $next = $this->safeNext($request->session()->pull('oauth_next'));
        $accountType = $request->session()->pull('oauth_account_type', 'personal');

        try {
            $googleUser = Socialite::driver('google')->user();
        } catch (\Throwable $e) {
            return redirect()->away($frontend.'/sign-in?error=google');
        }

        $email = mb_strtolower((string) $googleUser->getEmail());
        if (! $email) {
            return redirect()->away($frontend.'/sign-in?error=google_no_email');
        }

        $user = User::where('google_id', $googleUser->getId())->orWhere('email', $email)->first();

        if (! $user) {
            $user = new User([
                'name' => $googleUser->getName() ?: Str::before($email, '@'),
                'email' => $email,
                'google_id' => $googleUser->getId(),
                'image' => $googleUser->getAvatar(),
                'account_type' => $accountType,
                'role' => 'customer',
            ]);
            // Google verified the address (not mass-assignable, so set it directly).
            $user->forceFill(['email_verified_at' => now()])->save();
        } elseif (! $user->google_id) {
            // Link Google to an existing email/password account.
            $user->google_id = $googleUser->getId();
            $user->image = $user->image ?: $googleUser->getAvatar();
            if (! $user->email_verified_at) {
                $user->email_verified_at = now();
            }
            $user->save();
        }

        if ($user->banned) {
            return redirect()->away($frontend.'/sign-in?error=suspended');
        }

        Auth::login($user, true);
        $request->session()->regenerate();

        return redirect()->away($frontend.$next);
    }

    private function safeNext(?string $next): string
    {
        // Only allow same-site relative paths (no protocol-relative "//host").
        if (is_string($next) && str_starts_with($next, '/') && ! str_starts_with($next, '//')) {
            return $next;
        }

        return '/dashboard';
    }
}
