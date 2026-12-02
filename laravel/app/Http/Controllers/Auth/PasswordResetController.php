<?php

namespace App\Http\Controllers\Auth;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Support\Permissions;
use Illuminate\Auth\Events\PasswordReset;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class PasswordResetController extends Controller
{
    /**
     * Email a reset link. Always answers the same way, whether or not the address has an
     * account, so the form cannot be used to find out who is registered.
     */
    public function sendLink(Request $request): JsonResponse
    {
        $data = $request->validate(['email' => ['required', 'string', 'email', 'max:255']]);
        $email = mb_strtolower($data['email']);

        $user = User::where('email', $email)->first();
        if ($user && ! $user->banned) {
            // THROTTLED (one email per minute per address) is deliberately not reported either.
            Password::broker()->sendResetLink(['email' => $email]);
        }

        return response()->json([
            'message' => 'If an account exists for that email, we have sent a link to reset the password.',
        ]);
    }

    /** Set a new password with the token from the email, then sign out every other session. */
    public function reset(Request $request): JsonResponse
    {
        $data = $request->validate([
            'token' => ['required', 'string'],
            'email' => ['required', 'string', 'email'],
            'password' => ['required', 'string', 'min:'.Permissions::MIN_PASSWORD_LENGTH, 'max:128', 'confirmed'],
        ]);

        $status = Password::broker()->reset(
            [
                'email' => mb_strtolower($data['email']),
                'token' => $data['token'],
                'password' => $data['password'],
                'password_confirmation' => $request->input('password_confirmation'),
            ],
            function (User $user, string $password) {
                $user->forceFill([
                    'password' => $password,
                    'remember_token' => Str::random(60),
                    // Proving control of the inbox also verifies the address.
                    'email_verified_at' => $user->email_verified_at ?? now(),
                ])->save();

                // Existing sessions (e.g. on a lost or shared device) no longer stay signed in.
                if (config('session.driver') === 'database') {
                    DB::table(config('session.table', 'sessions'))->where('user_id', $user->getAuthIdentifier())->delete();
                }

                event(new PasswordReset($user));
            },
        );

        if ($status !== Password::PASSWORD_RESET) {
            throw ValidationException::withMessages([
                'token' => ['This reset link is invalid or has expired. Please request a new one.'],
            ]);
        }

        return response()->json(['message' => 'Your password has been reset. You can now sign in.']);
    }
}
