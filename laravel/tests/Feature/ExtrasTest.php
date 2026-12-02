<?php

namespace Tests\Feature;

use App\Models\Template;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ExtrasTest extends TestCase
{
    use RefreshDatabase;

    public function test_ai_is_disabled_without_a_key(): void
    {
        config(['services.ai.api_key' => null]);
        Sanctum::actingAs(User::factory()->create());

        $this->getJson('/api/ai/config')->assertOk()->assertJsonPath('enabled', false);
        $this->postJson('/api/ai/text', ['prompt' => 'Write a tagline'])->assertStatus(503);
    }

    public function test_ai_generates_and_logs_usage(): void
    {
        config(['services.ai.api_key' => 'test-key', 'services.ai.base_url' => 'https://ai.test/v1']);
        Http::fake(['ai.test/*' => Http::response([
            'choices' => [['message' => ['content' => "Bright Futures Gala\nAn evening to remember"]]],
            'usage' => ['prompt_tokens' => 12, 'completion_tokens' => 8],
        ], 200)]);

        Sanctum::actingAs(User::factory()->create());

        $this->postJson('/api/ai/text', ['prompt' => 'Event name ideas', 'purpose' => 'field'])
            ->assertOk()
            ->assertJsonPath('suggestions.0', 'Bright Futures Gala');

        $this->assertDatabaseHas('ai_usage', ['purpose' => 'field', 'success' => true]);
    }

    public function test_contact_form_stores_message(): void
    {
        $this->postJson('/api/contact', [
            'name' => 'Jane', 'email' => 'jane@example.com', 'topic' => 'Printing', 'message' => 'Do you print banners?',
        ])->assertCreated();

        $this->assertDatabaseHas('contact_messages', ['email' => 'jane@example.com', 'status' => 'NEW']);
    }

    public function test_private_template_sharing_flow(): void
    {
        $designer = User::factory()->create(['role' => 'template_designer']);
        $template = Template::factory()->published()->create(['is_private' => true, 'title' => 'VIP Invite']);

        // Invite a customer by email.
        Sanctum::actingAs($designer);
        $this->postJson("/api/admin/templates/{$template->id}/shares", ['email' => 'guest@example.com', 'permission' => 'USE'])
            ->assertCreated();

        // The invited customer sees it and can open it.
        $guest = User::factory()->create(['email' => 'guest@example.com']);
        Sanctum::actingAs($guest);
        $this->getJson('/api/me/shared-templates')->assertOk()->assertJsonCount(1)->assertJsonPath('0.permission', 'USE');
        $this->postJson('/api/designs', ['template_id' => $template->id])->assertCreated();

        // A different user has no access.
        Sanctum::actingAs(User::factory()->create());
        $this->getJson('/api/me/shared-templates')->assertOk()->assertJsonCount(0);
        $this->postJson('/api/designs', ['template_id' => $template->id])->assertForbidden();
    }

    public function test_revoked_share_loses_access(): void
    {
        $designer = User::factory()->create(['role' => 'template_designer']);
        $template = Template::factory()->published()->create(['is_private' => true]);
        Sanctum::actingAs($designer);
        $share = $this->postJson("/api/admin/templates/{$template->id}/shares", ['email' => 'guest@example.com'])->json('id');

        $guest = User::factory()->create(['email' => 'guest@example.com']);
        Sanctum::actingAs($guest);
        $this->postJson('/api/designs', ['template_id' => $template->id])->assertCreated();

        Sanctum::actingAs($designer);
        $this->deleteJson("/api/admin/templates/{$template->id}/shares/{$share}")->assertOk();

        Sanctum::actingAs($guest);
        $this->getJson('/api/me/shared-templates')->assertOk()->assertJsonCount(0);
        $this->postJson('/api/designs', ['template_id' => $template->id])->assertForbidden();
    }
}
