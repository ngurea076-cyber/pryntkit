<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Socialite\Facades\Socialite;
use Laravel\Socialite\Two\User as SocialiteUser;
use Mockery;
use Tests\TestCase;

class GoogleAuthTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        config([
            'services.google.client_id' => 'test-client',
            'services.google.client_secret' => 'test-secret',
            'app.frontend_url' => 'http://localhost:5180',
            'session.driver' => 'file',
        ]);
    }

    private function fakeGoogle(string $id, string $email, string $name = 'Wanjiku Test'): void
    {
        $googleUser = (new SocialiteUser)->map(['id' => $id, 'email' => $email, 'name' => $name, 'avatar' => 'https://example.com/a.png']);
        $provider = Mockery::mock(\Laravel\Socialite\Two\GoogleProvider::class);
        $provider->shouldReceive('with')->andReturnSelf();
        $provider->shouldReceive('redirect')->andReturn(redirect()->away('https://accounts.google.com/o/oauth2/auth?state=x'));
        $provider->shouldReceive('user')->andReturn($googleUser);
        Socialite::shouldReceive('driver')->with('google')->andReturn($provider);
    }

    public function test_config_reports_google_enabled(): void
    {
        $this->getJson('/api/auth/config')->assertOk()->assertJsonPath('google', true);
    }

    public function test_redirect_sends_the_browser_to_google(): void
    {
        $this->fakeGoogle('g-1', 'new@example.com');

        $this->withHeader('Referer', 'http://localhost:5180/sign-in')
            ->get('/api/auth/google/redirect?next=/editor/x')
            ->assertRedirectContains('accounts.google.com');
    }

    public function test_callback_from_google_signs_up_and_logs_in_a_new_user(): void
    {
        $this->fakeGoogle('g-2', 'New.Person@Example.com');

        // Start on the SPA, then Google sends the browser back (Referer is Google, not the SPA).
        $this->withHeader('Referer', 'http://localhost:5180/sign-up')
            ->get('/api/auth/google/redirect?next=/editor/poster&account_type=creator');
        $response = $this->withHeader('Referer', 'https://accounts.google.com/')
            ->get('/api/auth/google/callback?code=abc&state=x');

        $response->assertRedirect('http://localhost:5180/editor/poster');
        $user = User::where('email', 'new.person@example.com')->firstOrFail();
        $this->assertSame('g-2', $user->google_id);
        $this->assertSame('creator', $user->account_type);
        $this->assertNotNull($user->email_verified_at);
        $this->assertAuthenticatedAs($user);
    }

    public function test_callback_links_google_to_an_existing_email_account(): void
    {
        $existing = User::factory()->create(['email' => 'me@example.com', 'google_id' => null, 'email_verified_at' => null]);
        $this->fakeGoogle('g-3', 'me@example.com');

        $this->withHeader('Referer', 'https://accounts.google.com/')
            ->get('/api/auth/google/callback?code=abc&state=x')
            ->assertRedirect('http://localhost:5180/dashboard');

        $this->assertSame('g-3', $existing->fresh()->google_id);
        $this->assertNotNull($existing->fresh()->email_verified_at);
        $this->assertAuthenticatedAs($existing->fresh());
        $this->assertSame(1, User::count());
    }

    public function test_hidden_when_not_configured(): void
    {
        config(['services.google.client_id' => null]);
        $this->getJson('/api/auth/config')->assertJsonPath('google', false);
        $this->get('/api/auth/google/redirect')->assertNotFound();
    }
}
