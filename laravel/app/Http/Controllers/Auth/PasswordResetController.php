<?php

namespace App\Http\Controllers\Auth;

use App\Http\Controllers\Controller;
use App\Mail\PasswordResetOtpMail;
use App\Models\User;
use App\Support\Permissions;
use Illuminate\Auth\Events\PasswordReset;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class PasswordResetController extends Controller
{
    /**
     * Email a one-time reset code. Always answers the same way, whether or not the address has an
     * account, so the form cannot be used to find out who is registered.
     */
    public function sendLink(Request $request): JsonResponse
    {
        $data = $request->validate(['email' => ['required', 'string', 'email', 'max:255']]);
        $email = mb_strtolower($data['email']);

        $user = User::where('email', $email)->first();
        if ($user && ! $user->banned) {
            $recent = DB::table('password_reset_otps')->where('email', $email)
                ->where('created_at', '>', now()->subMinute())->exists();
            if (! $recent) {
                $code = (string) random_int(100000, 999999);
                DB::table('password_reset_otps')->updateOrInsert(
                    ['email' => $email],
                    ['token_hash' => Hash::make($code), 'attempts' => 0, 'expires_at' => now()->addMinutes(10), 'created_at' => now()],
                );
                try {
                    Mail::to($user->email)->send(new PasswordResetOtpMail($code));
                } catch (\Throwable $e) {
                    DB::table('password_reset_otps')->where('email', $email)->delete();
                    Log::error('Could not send a password reset code.', ['exception' => $e::class]);
                }
            }
        }

        return response()->json([
            'message' => 'If an account exists for that email, we have sent a password reset code. The code expires in 10 minutes.',
        ]);
    }

    /** Set a new password with the token from the email, then sign out every other session. */
    public function reset(Request $request): JsonResponse
    {
        $data = $request->validate([
            'token' => ['sometimes', 'nullable', 'required_without:otp', 'string'],
            'otp' => ['sometimes', 'nullable', 'required_without:token', 'digits:6'],
            'email' => ['required', 'string', 'email'],
            'password' => ['required', 'string', 'min:'.Permissions::MIN_PASSWORD_LENGTH, 'max:128', 'confirmed'],
        ]);

        if (! empty($data['token'])) {
            return $this->resetWithLegacyLink($request, $data);
        }

        $email = mb_strtolower($data['email']);
        $reset = DB::table('password_reset_otps')->where('email', $email)->first();
        if (! $reset || $reset->attempts >= 5 || Carbon::parse($reset->expires_at)->isPast()) {
            throw ValidationException::withMessages(['otp' => ['This code is invalid or expired. Request a new code.']]);
        }
        if (! Hash::check($data['otp'], $reset->token_hash)) {
            DB::table('password_reset_otps')->where('email', $email)->increment('attempts');
            throw ValidationException::withMessages(['otp' => ['That code is not correct. Check your email and try again.']]);
        }

        $user = User::query()->where('email', $email)->first();
        if (! $user || $user->banned) {
            DB::table('password_reset_otps')->where('email', $email)->delete();
            throw ValidationException::withMessages(['otp' => ['This code is invalid or expired. Request a new code.']]);
        }

        DB::transaction(function () use ($user, $email, $data) {
            $user->forceFill([
                'password' => $data['password'],
                'remember_token' => Str::random(60),
                'email_verified_at' => $user->email_verified_at ?? now(),
            ])->save();
            DB::table('password_reset_otps')->where('email', $email)->delete();
            if (config('session.driver') === 'database') {
                DB::table(config('session.table', 'sessions'))->where('user_id', $user->getAuthIdentifier())->delete();
            }
        });

        event(new PasswordReset($user));

        return response()->json(['message' => 'Your password has been reset. You can now sign in.']);
    }

    /** Existing reset links continue to work until they expire. */
    private function resetWithLegacyLink(Request $request, array $data): JsonResponse
    {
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
