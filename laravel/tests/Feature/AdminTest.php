<?php

namespace Tests\Feature;

use App\Models\Category;
use App\Models\Template;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class AdminTest extends TestCase
{
    use RefreshDatabase;

    public function test_patch_enforces_free_templates_are_zero_priced(): void
    {
        $template = Template::factory()->published()->create(['access' => 'PREMIUM', 'price_cents' => 50000]);
        Sanctum::actingAs(User::factory()->create(['role' => 'template_designer']));

        $this->patchJson("/api/admin/templates/{$template->id}", ['access' => 'FREE', 'price_cents' => 9999])
            ->assertOk()->assertJsonPath('access', 'FREE')->assertJsonPath('priceCents', 0);
    }

    public function test_permissions_block_the_wrong_roles(): void
    {
        $category = Category::factory()->create();

        // Marketing manager can read templates but not create them.
        Sanctum::actingAs(User::factory()->create(['role' => 'marketing_manager']));
        $this->getJson('/api/admin/templates')->assertOk();
        $this->postJson('/api/admin/templates', [
            'title' => 'X', 'category_id' => $category->id, 'width' => 1, 'height' => 1,
            'unit' => 'MM', 'size_label' => 'A4', 'orientation' => 'PORTRAIT',
        ])->assertForbidden();

        // A plain customer cannot reach the overview at all.
        Sanctum::actingAs(User::factory()->create(['role' => 'customer']));
        $this->getJson('/api/admin/overview')->assertForbidden();
    }

    public function test_super_admin_assigns_roles(): void
    {
        $admin = User::factory()->create(['role' => 'super_admin']);
        $target = User::factory()->create(['role' => 'customer']);
        Sanctum::actingAs($admin);

        $this->patchJson("/api/admin/users/{$target->id}/roles", ['roles' => ['support_agent', 'finance_manager']])
            ->assertOk()->assertJsonPath('role', 'support_agent,finance_manager');

        // A support agent may list users but not assign roles.
        Sanctum::actingAs(User::factory()->create(['role' => 'support_agent']));
        $this->getJson('/api/admin/users')->assertOk();
        $this->patchJson("/api/admin/users/{$target->id}/roles", ['roles' => ['customer']])->assertForbidden();
    }

    public function test_overview_counts(): void
    {
        Template::factory()->published()->count(2)->create();
        Template::factory()->create();   // draft
        Sanctum::actingAs(User::factory()->create(['role' => 'super_admin']));

        $this->getJson('/api/admin/overview')->assertOk()
            ->assertJsonPath('templates.published', 2)
            ->assertJsonPath('templates.total', 3);
    }
}
