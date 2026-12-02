<?php

namespace Tests\Feature;

use App\Models\Category;
use App\Models\Template;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/** Organizers' own poster templates (design studio). */
class OrganizerTemplateTest extends TestCase
{
    use RefreshDatabase;

    private function poster(): array
    {
        return [
            'schemaVersion' => 1,
            'canvas' => ['width' => 600, 'height' => 600],
            'physical' => ['width' => 1080, 'height' => 1080, 'unit' => 'px'],
            'bleed' => 0,
            'pages' => [['id' => 'page-1', 'background' => '#0b1020', 'elements' => [
                ['id' => 'name', 'type' => 'text', 'x' => 40, 'y' => 260, 'width' => 520, 'height' => 60, 'text' => 'Your name',
                    'fontFamily' => 'sans', 'fontSize' => 48, 'fontWeight' => 700, 'italic' => false, 'color' => '#ffffff',
                    'align' => 'center', 'lineHeight' => 1.2, 'letterSpacing' => 0, 'uppercase' => false],
            ]]],
        ];
    }

    public function test_organizer_builds_a_private_template_and_uses_it_in_a_campaign(): void
    {
        Category::factory()->create();
        $organizer = User::factory()->create(['account_type' => 'creator']);
        Sanctum::actingAs($organizer);

        $id = $this->postJson('/api/organizer/my-templates', ['title' => 'Summit 2027 Attending', 'size' => 'INSTAGRAM_POST'])->assertCreated()->json('id');
        $template = Template::find($id);
        $this->assertTrue($template->is_private);
        $this->assertSame($organizer->id, $template->owner_id);

        $this->getJson("/api/organizer/my-templates/{$id}/builder")->assertOk()->assertJsonPath('document.physical.unit', 'px');
        $fields = [['key' => 'name', 'label' => 'Your name', 'type' => 'text', 'default' => 'Your name', 'targets' => [['elementId' => 'name', 'property' => 'text']]]];
        $this->putJson("/api/organizer/my-templates/{$id}/draft", ['document' => $this->poster(), 'fields' => $fields])->assertOk();
        $this->postJson("/api/organizer/my-templates/{$id}/publish")->assertOk()->assertJsonPath('version', 1);

        // Listed for the organizer, usable in their campaigns, never in the marketplace.
        $this->getJson('/api/organizer/my-templates')->assertOk()->assertJsonPath('data.0.publishedVersion', 1);
        $this->assertContains($id, collect($this->getJson('/api/organizer/usable-templates')->json())->pluck('id')->all());
        $this->assertNotContains($id, collect($this->getJson('/api/templates')->json('data'))->pluck('id')->all());

        $this->postJson('/api/organizer/campaigns', ['template_id' => $id, 'title' => 'Summit 2027'])->assertCreated();
        // An open campaign keeps the template from being archived.
        $this->postJson("/api/organizer/my-templates/{$id}/archive")->assertStatus(409);
    }

    public function test_other_organizers_cannot_see_or_edit_it(): void
    {
        Category::factory()->create();
        Sanctum::actingAs(User::factory()->create(['account_type' => 'creator']));
        $id = $this->postJson('/api/organizer/my-templates', ['title' => 'Private poster'])->assertCreated()->json('id');

        Sanctum::actingAs(User::factory()->create(['account_type' => 'creator']));
        $this->getJson("/api/organizer/my-templates/{$id}/builder")->assertNotFound();
        $this->putJson("/api/organizer/my-templates/{$id}/draft", ['document' => $this->poster(), 'fields' => []])->assertNotFound();
        $this->postJson("/api/organizer/my-templates/{$id}/publish")->assertNotFound();
        $this->getJson('/api/organizer/my-templates')->assertOk()->assertJsonCount(0, 'data');

        // Marketplace templates aren't reachable through the organizer routes either.
        $market = Template::factory()->published()->create();
        $this->getJson("/api/organizer/my-templates/{$market->id}/builder")->assertNotFound();
    }

    public function test_personal_accounts_are_refused(): void
    {
        Sanctum::actingAs(User::factory()->create(['account_type' => 'personal']));
        $this->getJson('/api/organizer/my-templates')->assertForbidden();
    }
}
