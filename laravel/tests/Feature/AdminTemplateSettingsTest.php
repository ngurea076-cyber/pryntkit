<?php

namespace Tests\Feature;

use App\Models\Template;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/** The restored full "Edit template" dialog: URL, status, rules, thumbnail. */
class AdminTemplateSettingsTest extends TestCase
{
    use RefreshDatabase;

    public function test_changing_the_url_keeps_the_old_one_working(): void
    {
        $t = Template::factory()->published()->create(['slug' => 'gala-poster', 'access' => 'FREE']);
        Sanctum::actingAs(User::factory()->create(['role' => 'template_designer']));

        $this->patchJson("/api/admin/templates/{$t->id}", ['slug' => 'gala-night-poster', 'tags' => [' Wedding ', 'GOLD', 'wedding']])
            ->assertOk()->assertJsonPath('slug', 'gala-night-poster')->assertJsonPath('tags', ['wedding', 'gold']);

        $this->getJson('/api/templates/gala-poster')->assertOk()->assertJsonPath('slug', 'gala-night-poster');
        $this->getJson('/api/templates/gala-night-poster')->assertOk();
        $this->patchJson("/api/admin/templates/{$t->id}", ['slug' => 'Bad Slug!'])->assertUnprocessable()->assertJsonValidationErrors('slug');
    }

    public function test_pricing_status_and_privacy_rules(): void
    {
        $t = Template::factory()->published()->create(['access' => 'FREE', 'is_featured' => true]);
        $draft = Template::factory()->create(['status' => 'DRAFT', 'current_version_id' => null]);
        Sanctum::actingAs(User::factory()->create(['role' => 'template_designer']));

        $this->patchJson("/api/admin/templates/{$t->id}", ['access' => 'PREMIUM', 'price_cents' => 0])->assertUnprocessable()->assertJsonValidationErrors('price_cents');
        $this->patchJson("/api/admin/templates/{$draft->id}", ['status' => 'PUBLISHED'])->assertUnprocessable()->assertJsonValidationErrors('status');

        // Private templates are invite-only, so they drop out of the featured row.
        $this->patchJson("/api/admin/templates/{$t->id}", ['is_private' => true, 'is_featured' => true])->assertOk()
            ->assertJsonPath('isPrivate', true)->assertJsonPath('isFeatured', false);
    }

    public function test_listing_thumbnail_is_cropped_square_and_served(): void
    {
        Storage::fake('local');
        $t = Template::factory()->published()->create(['access' => 'FREE']);
        Sanctum::actingAs(User::factory()->create(['role' => 'template_designer']));

        $r = $this->post("/api/admin/templates/{$t->id}/thumbnail", ['file' => UploadedFile::fake()->image('wide.png', 1600, 900)], ['Accept' => 'application/json'])
            ->assertOk()->assertJsonPath('cropped', true)->json();
        $path = parse_url($r['thumbnailUrl'], PHP_URL_PATH);
        $img = $this->get($path)->assertOk()->assertHeader('Content-Type', 'image/jpeg')->getContent();
        $this->assertSame([1200, 1200], array_slice(getimagesizefromstring($img), 0, 2));

        // Cards use it; deleting falls back to the design preview.
        $this->assertSame($r['thumbnailUrl'], $this->getJson("/api/templates/{$t->slug}")->json('thumbnailUrl'));
        $this->deleteJson("/api/admin/templates/{$t->id}/thumbnail")->assertOk();
        $this->get($path)->assertNotFound();
    }

    public function test_admin_list_leaves_out_organizer_templates(): void
    {
        $market = Template::factory()->create();
        $own = Template::factory()->create(['owner_id' => User::factory()->create(['account_type' => 'creator'])->id, 'is_private' => true]);
        Sanctum::actingAs(User::factory()->create(['role' => 'template_designer']));

        $ids = collect($this->getJson('/api/admin/templates?perPage=50')->json('data'))->pluck('id');
        $this->assertTrue($ids->contains($market->id));
        $this->assertFalse($ids->contains($own->id));
    }
}
