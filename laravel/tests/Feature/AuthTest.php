<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Route;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class AuthTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        // Test-only routes exercising the two guards.
        Route::middleware(['auth:sanctum', 'creator'])->get('/api/_test/events', fn () => response()->json(['ok' => true]));
        Route::middleware(['auth:sanctum', 'permission:template:create'])->get('/api/_test/make-template', fn () => response()->json(['ok' => true]));
    }

    public function test_register_creates_personal_account_and_signs_in(): void
    {
        $res = $this->postJson('/api/auth/register', [
            'name' => 'Amina',
            'email' => 'Amina@Example.com',
            'password' => 'correct horse battery',
        ]);

        $res->assertCreated()
            ->assertJsonPath('user.email', 'amina@example.com')
            ->assertJsonPath('user.accountType', 'personal')
            ->assertJsonPath('user.isStaff', false);

        $this->assertDatabaseHas('users', ['email' => 'amina@example.com', 'role' => 'customer']);
    }

    public function test_register_as_creator(): void
    {
        $this->postJson('/api/auth/register', [
            'name' => 'Brian',
            'email' => 'brian@example.com',
            'password' => 'correct horse battery',
            'account_type' => 'creator',
        ])->assertCreated()->assertJsonPath('user.accountType', 'creator');
    }

    public function test_login_with_correct_and_wrong_password(): void
    {
        User::factory()->create(['email' => 'carol@example.com', 'password' => 'correct horse battery']);

        $this->postJson('/api/auth/login', ['email' => 'carol@example.com', 'password' => 'wrong'])
            ->assertStatus(422);

        $this->postJson('/api/auth/login', ['email' => 'carol@example.com', 'password' => 'correct horse battery'])
            ->assertOk()->assertJsonPath('user.email', 'carol@example.com');
    }

    public function test_me_is_null_for_guests(): void
    {
        $this->getJson('/api/auth/me')->assertOk()->assertJsonPath('user', null);
    }

    public function test_account_type_switch_toggles_event_access(): void
    {
        $user = User::factory()->create(['account_type' => 'personal']);
        Sanctum::actingAs($user);

        // Personal: blocked from event features.
        $this->getJson('/api/_test/events')->assertForbidden();

        $this->patchJson('/api/account/type', ['account_type' => 'creator'])
            ->assertOk()->assertJsonPath('canUseEventFeatures', true);

        $this->getJson('/api/_test/events')->assertOk();
    }

    public function test_guest_hits_auth_before_creator_guard(): void
    {
        $this->getJson('/api/_test/events')->assertUnauthorized();
    }

    public function test_permission_guard_blocks_customer_allows_designer(): void
    {
        $customer = User::factory()->create(['role' => 'customer']);
        Sanctum::actingAs($customer);
        $this->getJson('/api/_test/make-template')->assertForbidden();

        $designer = User::factory()->create(['role' => 'template_designer']);
        Sanctum::actingAs($designer);
        $this->getJson('/api/_test/make-template')->assertOk();
    }

    public function test_staff_can_use_event_features_without_creator_type(): void
    {
        $staff = User::factory()->create(['role' => 'support_agent', 'account_type' => 'personal']);
        Sanctum::actingAs($staff);
        $this->getJson('/api/_test/events')->assertOk();
    }
}
