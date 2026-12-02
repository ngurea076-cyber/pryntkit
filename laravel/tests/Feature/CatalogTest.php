<?php

namespace Tests\Feature;

use App\Models\Category;
use App\Models\Template;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class CatalogTest extends TestCase
{
    use RefreshDatabase;

    public function test_lists_only_published_public_templates(): void
    {
        $cat = Category::factory()->create();
        Template::factory()->for($cat)->published()->create(['title' => 'Live One']);
        Template::factory()->for($cat)->create(['title' => 'Draft One']);               // draft
        Template::factory()->for($cat)->published()->create(['is_private' => true]);     // private

        $res = $this->getJson('/api/templates')->assertOk();
        $titles = collect($res->json('data'))->pluck('title');

        $this->assertTrue($titles->contains('Live One'));
        $this->assertFalse($titles->contains('Draft One'));
        $this->assertEquals(1, $res->json('meta.total'));
    }

    public function test_filters_by_category_access_and_search(): void
    {
        $a = Category::factory()->create(['slug' => 'flyers', 'name' => 'Flyers']);
        $b = Category::factory()->create(['slug' => 'cards', 'name' => 'Cards']);
        Template::factory()->for($a)->published()->create(['title' => 'Blue Flyer', 'access' => 'FREE', 'price_cents' => 0]);
        Template::factory()->for($b)->published()->premium()->create(['title' => 'Gold Card']);

        $this->getJson('/api/templates?category=flyers')->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.title', 'Blue Flyer');
        $this->getJson('/api/templates?access=PREMIUM')->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.title', 'Gold Card');
        $this->getJson('/api/templates?q=gold')->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.title', 'Gold Card');
    }

    public function test_categories_count_published_templates(): void
    {
        $cat = Category::factory()->create(['slug' => 'posters', 'name' => 'Posters']);
        Template::factory()->for($cat)->published()->count(2)->create();
        Template::factory()->for($cat)->create();      // draft, not counted

        $res = $this->getJson('/api/categories')->assertOk();
        $posters = collect($res->json())->firstWhere('slug', 'posters');
        $this->assertEquals(2, $posters['templateCount']);
    }

    public function test_featured_endpoint_returns_featured_only(): void
    {
        $cat = Category::factory()->create();
        Template::factory()->for($cat)->published()->featured()->create(['title' => 'Star']);
        Template::factory()->for($cat)->published()->create(['title' => 'Plain']);

        $res = $this->getJson('/api/templates/featured')->assertOk();
        $this->assertEquals(['Star'], collect($res->json())->pluck('title')->all());
    }

    public function test_single_template_returns_version_fields(): void
    {
        $t = Template::factory()->published()->create(['slug' => 'wedding-invite']);

        $this->getJson('/api/templates/wedding-invite')->assertOk()
            ->assertJsonPath('slug', 'wedding-invite')
            ->assertJsonPath('version.version', 1)
            ->assertJsonPath('version.fields.0.key', 'title');

        $this->getJson('/api/templates/does-not-exist')->assertNotFound();
    }

    public function test_favorites_and_recently_viewed_flow(): void
    {
        $user = User::factory()->create();
        $t = Template::factory()->published()->create();
        Sanctum::actingAs($user);

        $this->postJson("/api/templates/{$t->id}/favorite")->assertOk();
        $this->getJson('/api/me/favorites')->assertOk()->assertJsonCount(1)->assertJsonPath('0.id', $t->id);
        $this->deleteJson("/api/templates/{$t->id}/favorite")->assertOk();
        $this->getJson('/api/me/favorites')->assertOk()->assertJsonCount(0);

        $this->postJson("/api/templates/{$t->id}/view")->assertOk();
        $this->postJson("/api/templates/{$t->id}/view")->assertOk();   // repeat view
        $this->getJson('/api/me/recently-viewed')->assertOk()->assertJsonCount(1)->assertJsonPath('0.id', $t->id);
        $this->assertDatabaseHas('templates', ['id' => $t->id, 'view_count' => 2]);

        $this->deleteJson("/api/me/recently-viewed/{$t->id}")->assertOk();
        $this->getJson('/api/me/recently-viewed')->assertOk()->assertJsonCount(0);
    }

    public function test_recently_viewed_respects_privacy_toggle(): void
    {
        $user = User::factory()->create(['recently_viewed_enabled' => false]);
        $t = Template::factory()->published()->create();
        Sanctum::actingAs($user);

        $this->postJson("/api/templates/{$t->id}/view")->assertOk();
        $this->getJson('/api/me/recently-viewed')->assertOk()->assertJsonCount(0);
    }
}
