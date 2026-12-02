<?php

namespace Tests\Feature;

use App\Models\Template;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class EventTest extends TestCase
{
    use RefreshDatabase;

    public function test_personal_account_cannot_use_organizer_tools(): void
    {
        Sanctum::actingAs(User::factory()->create(['account_type' => 'personal', 'role' => 'customer']));
        $this->getJson('/api/organizer/campaigns')->assertForbidden();
    }

    public function test_creator_runs_a_campaign_and_attendee_personalises_a_poster(): void
    {
        $creator = User::factory()->create(['account_type' => 'creator']);
        $template = Template::factory()->published()->create();
        Sanctum::actingAs($creator);

        // Create a campaign (starts as draft, then activate with a capacity of 2).
        $campaign = $this->postJson('/api/organizer/campaigns', [
            'template_id' => $template->id, 'title' => 'Church Conference 2026', 'capacity' => 2,
        ])->assertCreated()->json();
        $slug = $campaign['slug'];

        $this->patchJson("/api/organizer/campaigns/{$campaign['id']}", ['status' => 'ACTIVE'])->assertOk();

        // Attendee (no login) opens the event and submits a poster.
        $this->app['auth']->forgetGuards();
        $this->getJson("/api/events/{$slug}")->assertOk()->assertJsonPath('open', true)->assertJsonPath('title', 'Church Conference 2026');

        $part = $this->postJson("/api/events/{$slug}/participations", [
            'name' => 'Mary', 'email' => 'mary@example.com', 'values' => ['headline' => 'See you there!'],
        ])->assertCreated()->json();

        // Wrong token is rejected; correct token finalises and consumes capacity.
        $this->postJson("/api/events/{$slug}/participations/{$part['id']}/finalize", ['token' => 'wrong'])->assertForbidden();
        $this->postJson("/api/events/{$slug}/participations/{$part['id']}/finalize", ['token' => $part['token']])
            ->assertOk()->assertJsonPath('status', 'FINALIZED')->assertJsonPath('values.headline', 'See you there!');

        $this->assertDatabaseHas('event_campaigns', ['slug' => $slug, 'used' => 1]);

        // Organizer sees the participant.
        Sanctum::actingAs($creator);
        $this->getJson("/api/organizer/campaigns/{$campaign['id']}/participants")->assertOk()->assertJsonCount(1)->assertJsonPath('0.name', 'Mary');
    }

    public function test_capacity_is_enforced(): void
    {
        $creator = User::factory()->create(['account_type' => 'creator']);
        $template = Template::factory()->published()->create();
        Sanctum::actingAs($creator);
        $campaign = $this->postJson('/api/organizer/campaigns', ['template_id' => $template->id, 'title' => 'Tiny', 'capacity' => 1])->json();
        $this->patchJson("/api/organizer/campaigns/{$campaign['id']}", ['status' => 'ACTIVE'])->assertOk();
        $slug = $campaign['slug'];
        $this->app['auth']->forgetGuards();

        $p1 = $this->postJson("/api/events/{$slug}/participations", ['values' => ['headline' => 'a']])->json();
        $this->postJson("/api/events/{$slug}/participations/{$p1['id']}/finalize", ['token' => $p1['token']])->assertOk();

        // Capacity now full — new submissions are blocked.
        $this->postJson("/api/events/{$slug}/participations", ['values' => ['headline' => 'b']])->assertForbidden();
    }

    public function test_link_mode_lets_anyone_with_the_link_edit(): void
    {
        $creator = User::factory()->create(['account_type' => 'creator']);
        $template = Template::factory()->published()->create();
        Sanctum::actingAs($creator);
        $c = $this->postJson('/api/organizer/campaigns', ['template_id' => $template->id, 'title' => 'Open event'])->json();
        $this->assertEquals('LINK', $c['accessMode']);
        $this->assertEquals('/embed/events/'.$c['slug'], $c['embedUrl']);
        $this->patchJson("/api/organizer/campaigns/{$c['id']}", ['status' => 'ACTIVE'])->assertOk();
        $this->app['auth']->forgetGuards();

        // No email needed — anyone with the link can make a poster.
        $this->postJson("/api/events/{$c['slug']}/participations", ['values' => ['headline' => 'hi']])->assertCreated();
    }

    public function test_invite_mode_restricts_to_listed_emails(): void
    {
        $creator = User::factory()->create(['account_type' => 'creator']);
        $template = Template::factory()->published()->create();
        Sanctum::actingAs($creator);
        $c = $this->postJson('/api/organizer/campaigns', [
            'template_id' => $template->id, 'title' => 'VIP only',
            'access_mode' => 'INVITE', 'invited_emails' => ['Guest@Example.com', 'two@example.com'],
        ])->json();
        $this->assertEquals('INVITE', $c['accessMode']);
        $this->assertContains('guest@example.com', $c['invitedEmails']);   // lower-cased
        $this->patchJson("/api/organizer/campaigns/{$c['id']}", ['status' => 'ACTIVE'])->assertOk();
        $this->app['auth']->forgetGuards();

        $this->getJson("/api/events/{$c['slug']}")->assertOk()->assertJsonPath('requiresInvite', true);

        // Not invited / no email -> blocked. Invited email -> allowed.
        $this->postJson("/api/events/{$c['slug']}/participations", ['values' => ['headline' => 'x']])->assertForbidden();
        $this->postJson("/api/events/{$c['slug']}/participations", ['email' => 'stranger@example.com', 'values' => ['headline' => 'x']])->assertForbidden();
        $this->postJson("/api/events/{$c['slug']}/participations", ['email' => 'guest@example.com', 'values' => ['headline' => 'x']])->assertCreated();
    }

    public function test_draft_event_is_not_public(): void
    {
        $creator = User::factory()->create(['account_type' => 'creator']);
        $template = Template::factory()->published()->create();
        Sanctum::actingAs($creator);
        $campaign = $this->postJson('/api/organizer/campaigns', ['template_id' => $template->id, 'title' => 'Hidden'])->json();
        $this->app['auth']->forgetGuards();

        $this->getJson("/api/events/{$campaign['slug']}")->assertForbidden();
    }
}
