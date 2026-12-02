<?php

namespace Tests\Feature;

use App\Models\Template;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class DesignTest extends TestCase
{
    use RefreshDatabase;

    public function test_create_save_list_delete_from_free_template(): void
    {
        $user = User::factory()->create();
        $template = Template::factory()->published()->create(['access' => 'FREE', 'price_cents' => 0]);
        Sanctum::actingAs($user);

        $create = $this->postJson('/api/designs', ['template_id' => $template->id])->assertCreated();
        $id = $create->json('id');
        $this->assertEquals(1, $create->json('revision'));

        // Save with the correct revision.
        $this->putJson("/api/designs/{$id}", ['values' => ['title' => 'Hello'], 'revision' => 1])
            ->assertOk()->assertJsonPath('revision', 2)->assertJsonPath('values.title', 'Hello');

        // Stale revision is rejected.
        $this->putJson("/api/designs/{$id}", ['values' => ['title' => 'x'], 'revision' => 1])->assertStatus(409);

        $this->getJson('/api/me/designs')->assertOk()->assertJsonCount(1)->assertJsonPath('0.id', $id);
        $this->deleteJson("/api/designs/{$id}")->assertOk();
        $this->getJson('/api/me/designs')->assertOk()->assertJsonCount(0);
    }

    public function test_premium_template_requires_entitlement(): void
    {
        $user = User::factory()->create();
        $template = Template::factory()->published()->premium()->create();
        Sanctum::actingAs($user);

        $this->postJson('/api/designs', ['template_id' => $template->id])->assertForbidden();

        // Grant access, then it works.
        DB::table('entitlements')->insert([
            'id' => (string) Str::uuid(),
            'user_id' => $user->id,
            'template_id' => $template->id,
            'source' => 'PURCHASE',
            'starts_at' => now()->subMinute(),
            'expires_at' => now()->addDays(7),
            'created_at' => now(),
        ]);

        $this->postJson('/api/designs', ['template_id' => $template->id])->assertCreated();
    }

    public function test_cannot_touch_another_users_design(): void
    {
        $owner = User::factory()->create();
        $template = Template::factory()->published()->create(['access' => 'FREE']);
        Sanctum::actingAs($owner);
        $id = $this->postJson('/api/designs', ['template_id' => $template->id])->json('id');

        Sanctum::actingAs(User::factory()->create());
        $this->getJson("/api/designs/{$id}")->assertNotFound();
        $this->deleteJson("/api/designs/{$id}")->assertNotFound();
    }
}
