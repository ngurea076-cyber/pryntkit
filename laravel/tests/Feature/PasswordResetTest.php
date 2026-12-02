<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Password;
use Tests\TestCase;

class PasswordResetTest extends TestCase
{
    use RefreshDatabase;

    public function test_requesting_a_link_emails_a_reset_url_that_points_to_the_spa(): void
    {
        Notification::fake();
        config(['app.frontend_url' => 'http://localhost:5180']);
        $user = User::factory()->create(['email' => 'amina@example.com']);

        $this->postJson('/api/auth/forgot-password', ['email' => 'Amina@Example.com'])->assertOk();

        Notification::assertSentTo($user, ResetPassword::class, function (ResetPassword $n) use ($user) {
            $url = $n->toMail($user)->actionUrl;

            return str_starts_with($url, 'http://localhost:5180/reset-password?token=') && str_contains($url, 'email=amina%40example.com');
        });
    }

    public function test_unknown_and_banned_emails_get_the_same_answer_and_no_email(): void
    {
        Notification::fake();
        $banned = User::factory()->create(['email' => 'banned@example.com', 'banned' => true]);

        $unknown = $this->postJson('/api/auth/forgot-password', ['email' => 'nobody@example.com'])->assertOk()->json('message');
        $blocked = $this->postJson('/api/auth/forgot-password', ['email' => 'banned@example.com'])->assertOk()->json('message');

        $this->assertSame($unknown, $blocked);
        Notification::assertNothingSent();
    }

    public function test_a_valid_token_sets_the_new_password_and_verifies_the_email(): void
    {
        $user = User::factory()->create(['email' => 'kip@example.com', 'email_verified_at' => null]);
        $token = Password::broker()->createToken($user);

        $this->postJson('/api/auth/reset-password', [
            'token' => $token, 'email' => 'kip@example.com',
            'password' => 'brand-new-pass-1', 'password_confirmation' => 'brand-new-pass-1',
        ])->assertOk();

        $user->refresh();
        $this->assertTrue(Hash::check('brand-new-pass-1', $user->password));
        $this->assertNotNull($user->email_verified_at);

        // The new password signs in; the token cannot be reused.
        $this->postJson('/api/auth/login', ['email' => 'kip@example.com', 'password' => 'brand-new-pass-1'])->assertOk();
        $this->postJson('/api/auth/reset-password', [
            'token' => $token, 'email' => 'kip@example.com',
            'password' => 'another-pass-22', 'password_confirmation' => 'another-pass-22',
        ])->assertUnprocessable()->assertJsonValidationErrors('token');
    }

    public function test_bad_token_short_password_and_mismatch_are_rejected(): void
    {
        $user = User::factory()->create(['email' => 'zawadi@example.com']);
        $token = Password::broker()->createToken($user);

        $this->postJson('/api/auth/reset-password', ['token' => 'wrong', 'email' => 'zawadi@example.com', 'password' => 'long-enough-pw', 'password_confirmation' => 'long-enough-pw'])
            ->assertUnprocessable()->assertJsonValidationErrors('token');
        $this->postJson('/api/auth/reset-password', ['token' => $token, 'email' => 'zawadi@example.com', 'password' => 'short', 'password_confirmation' => 'short'])
            ->assertUnprocessable()->assertJsonValidationErrors('password');
        $this->postJson('/api/auth/reset-password', ['token' => $token, 'email' => 'zawadi@example.com', 'password' => 'long-enough-pw', 'password_confirmation' => 'different-pw-1'])
            ->assertUnprocessable()->assertJsonValidationErrors('password');
    }
}
