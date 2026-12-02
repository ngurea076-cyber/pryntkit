<?php

namespace Tests\Feature;

use App\Models\BlogPost;
use App\Models\Category;
use App\Models\Template;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ContentTest extends TestCase
{
    use RefreshDatabase;

    public function test_settings_serve_defaults_until_saved(): void
    {
        $this->getJson('/api/settings/print.catalog')->assertOk()
            ->assertJsonPath('isDefault', true)
            ->assertJsonPath('value.designFee', 1500);

        $this->getJson('/api/settings/nav.tools')->assertOk()->assertJsonPath('value.tools.0.id', 'knockout');
        $this->getJson('/api/settings/unknown')->assertNotFound();
    }

    public function test_only_authorised_staff_can_save_a_setting(): void
    {
        // Print operator can read the catalog but not change it.
        $operator = User::factory()->create(['role' => 'print_operator']);
        Sanctum::actingAs($operator);
        $this->getJson('/api/admin/settings/print.catalog')->assertOk();

        $value = \App\Support\SiteSettings::default('print.catalog');
        $value['designFee'] = 2500;
        $this->putJson('/api/admin/settings/print.catalog', ['value' => $value])->assertForbidden();

        // Print manager can.
        Sanctum::actingAs(User::factory()->create(['role' => 'print_manager']));
        $this->putJson('/api/admin/settings/print.catalog', ['value' => $value])->assertOk()
            ->assertJsonPath('isDefault', false)->assertJsonPath('value.designFee', 2500);

        // Marketing manager cannot even read the price list.
        Sanctum::actingAs(User::factory()->create(['role' => 'marketing_manager']));
        $this->getJson('/api/admin/settings/print.catalog')->assertForbidden();
    }

    public function test_invalid_setting_value_is_rejected(): void
    {
        Sanctum::actingAs(User::factory()->create(['role' => 'super_admin']));
        $this->putJson('/api/admin/settings/nav.tools', ['value' => ['tools' => [['id' => 'Bad Id', 'label' => '']]]])
            ->assertStatus(422);
    }

    public function test_blog_hides_drafts_and_shows_published(): void
    {
        BlogPost::create(['slug' => 'draft', 'title' => 'Draft', 'excerpt' => 'x', 'category' => 'Tips', 'body' => 'body', 'status' => 'DRAFT']);
        BlogPost::create(['slug' => 'live', 'title' => 'Live', 'excerpt' => 'x', 'category' => 'Tips', 'body' => 'body', 'status' => 'PUBLISHED', 'published_at' => now()]);

        $this->getJson('/api/blog')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.slug', 'live');
        $this->getJson('/api/blog/live')->assertOk()->assertJsonPath('body', 'body');
        $this->getJson('/api/blog/draft')->assertNotFound();
    }

    public function test_admin_can_create_and_publish_a_post(): void
    {
        Sanctum::actingAs(User::factory()->create(['role' => 'marketing_manager']));

        $res = $this->postJson('/api/admin/blog', [
            'title' => 'Launch', 'slug' => 'launch', 'excerpt' => 'Hello', 'category' => 'News',
            'body' => 'Full body text', 'status' => 'PUBLISHED',
        ])->assertCreated();

        $this->assertNotNull($res->json('publishedAt'));
        $this->getJson('/api/blog/launch')->assertOk();
    }

    public function test_cannot_delete_category_with_templates(): void
    {
        $admin = User::factory()->create(['role' => 'super_admin']);
        $category = Category::factory()->create();
        Template::factory()->for($category)->create();
        Sanctum::actingAs($admin);

        $this->deleteJson("/api/admin/categories/{$category->id}")->assertStatus(409);
    }
}
