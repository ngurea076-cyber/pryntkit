<?php

namespace Tests\Feature;

use App\Models\Template;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class AdminContentTest extends TestCase
{
    use RefreshDatabase;

    public function test_marketing_manager_manages_banners(): void
    {
        Sanctum::actingAs(User::factory()->create(['role' => 'marketing_manager']));

        $id = $this->postJson('/api/admin/banners', [
            'placement' => 'ANNOUNCEMENT_BAR', 'title' => 'Free delivery this week', 'is_active' => true,
        ])->assertCreated()->json('id');

        $this->getJson('/api/admin/banners')->assertOk()->assertJsonCount(1);
        $this->patchJson("/api/admin/banners/{$id}", ['placement' => 'HOME_PROMO', 'title' => 'Updated'])->assertOk();
        $this->getJson('/api/banners')->assertOk();   // public still works
        $this->deleteJson("/api/admin/banners/{$id}")->assertOk();
        $this->getJson('/api/admin/banners')->assertOk()->assertJsonCount(0);
    }

    public function test_bundle_admin_crud_and_items(): void
    {
        $templates = Template::factory()->published()->count(3)->create();
        Sanctum::actingAs(User::factory()->create(['role' => 'marketing_manager']));

        $id = $this->postJson('/api/admin/bundles', [
            'title' => 'Event Pack', 'description' => 'Everything for your event', 'price_cents' => 50000,
            'access_days' => 14, 'status' => 'PUBLISHED', 'template_ids' => $templates->pluck('id')->all(),
        ])->assertCreated()->json('id');

        $this->patchJson("/api/admin/bundles/{$id}", [
            'title' => 'Event Pack', 'description' => 'Updated', 'price_cents' => 60000, 'access_days' => 30, 'status' => 'PUBLISHED',
        ])->assertOk()->assertJsonPath('priceCents', 60000)->assertJsonPath('templateIds', fn ($ids) => count($ids) === 3);

        // Public bundle endpoint now shows it with its templates.
        $slug = \App\Models\TemplateBundle::find($id)->slug;
        $this->getJson("/api/bundles/{$slug}")->assertOk()->assertJsonCount(3, 'templates');
    }

    public function test_bundle_requires_permission(): void
    {
        Sanctum::actingAs(User::factory()->create(['role' => 'print_operator']));
        $this->postJson('/api/admin/bundles', ['title' => 'x', 'description' => 'y', 'price_cents' => 1, 'access_days' => 1, 'status' => 'DRAFT'])
            ->assertForbidden();
    }
}
