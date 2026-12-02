<?php

namespace Tests\Feature;

use App\Models\Category;
use App\Models\Template;
use App\Models\Upload;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/** The restored canvas builder, guest editing and the customer editor's save rules. */
class BuilderTest extends TestCase
{
    use RefreshDatabase;

    private function designer(): User
    {
        $user = User::factory()->create(['role' => 'template_designer']);
        Sanctum::actingAs($user);

        return $user;
    }

    /** A valid A4 document with a headline, a photo frame and a QR code. */
    private function document(string $headline = 'Rise & Worship', string $color = '#1c1917'): array
    {
        return [
            'schemaVersion' => 1,
            'canvas' => ['width' => 600, 'height' => 848.48],
            'physical' => ['width' => 210, 'height' => 297, 'unit' => 'mm'],
            'bleed' => 3,
            'pages' => [[
                'id' => 'page-1', 'background' => '#fbf3e4',
                'elements' => [
                    ['id' => 'headline', 'type' => 'text', 'x' => 60, 'y' => 300, 'width' => 480, 'height' => 80, 'text' => $headline,
                        'fontFamily' => 'sans', 'fontSize' => 64, 'fontWeight' => 800, 'italic' => false, 'color' => $color,
                        'align' => 'left', 'lineHeight' => 1.1, 'letterSpacing' => 0, 'uppercase' => false],
                    ['id' => 'photo-1', 'type' => 'image', 'x' => 60, 'y' => 420, 'width' => 200, 'height' => 200, 'src' => '', 'fit' => 'cover', 'placeholder' => 'Add your photo'],
                    ['id' => 'qr-1', 'type' => 'qr', 'x' => 420, 'y' => 700, 'width' => 120, 'height' => 120, 'content' => 'https://example.co.ke',
                        'foreground' => '#111111', 'background' => '#ffffff', 'errorCorrection' => 'M', 'quietZone' => 4],
                ],
            ]],
        ];
    }

    private function fields(): array
    {
        return [
            ['key' => 'headline', 'label' => 'Headline', 'type' => 'text', 'default' => 'Rise & Worship', 'required' => true, 'maxLength' => 40,
                'targets' => [['elementId' => 'headline', 'property' => 'text']]],
            ['key' => 'photo', 'label' => 'Photo', 'type' => 'image', 'default' => '', 'targets' => [['elementId' => 'photo-1', 'property' => 'src']]],
            ['key' => 'accent', 'label' => 'Text colour', 'type' => 'color', 'default' => '#1c1917', 'allowedColors' => ['#1c1917', '#c2410c'],
                'targets' => [['elementId' => 'headline', 'property' => 'color']]],
        ];
    }

    private function jpegDataUrl(): string
    {
        ob_start();
        imagejpeg(imagecreatetruecolor(40, 56));

        return 'data:image/jpeg;base64,'.base64_encode(ob_get_clean());
    }

    public function test_designer_creates_from_a_preset_builds_and_publishes(): void
    {
        Storage::fake('local');
        $category = Category::factory()->create();
        $this->designer();

        $this->getJson('/api/admin/builder/sizes')->assertOk()->assertJsonFragment(['key' => 'BUSINESS_CARD', 'width' => 85, 'height' => 55]);

        $id = $this->postJson('/api/admin/templates', ['title' => 'Gala Night Poster', 'categoryId' => $category->id, 'size' => 'A4', 'pages' => 2])
            ->assertCreated()->assertJsonPath('slug', 'gala-night-poster')->json('id');

        // Blank A4: 600 units across, paper proportions, 3 mm bleed, two pages.
        $this->getJson("/api/admin/templates/{$id}/builder")->assertOk()
            ->assertJsonPath('document.canvas.width', 600)
            ->assertJsonPath('document.canvas.height', 848.57)
            ->assertJsonPath('document.bleed', 3)
            ->assertJsonCount(2, 'document.pages')
            ->assertJsonPath('publishedVersion', null);

        // Empty strings (image src, defaults) are stored verbatim, not trimmed to null.
        $this->putJson("/api/admin/templates/{$id}/draft", ['document' => $this->document(), 'fields' => $this->fields()])
            ->assertOk()->assertJsonPath('problems', []);
        $this->assertSame('', Template::find($id)->draft_document['pages'][0]['elements'][1]['src']);
        $this->assertSame('', Template::find($id)->draft_fields[1]['default']);

        $this->postJson("/api/admin/templates/{$id}/publish", ['previewJpg' => $this->jpegDataUrl()])
            ->assertOk()->assertJsonPath('version', 1)->assertJsonPath('unchanged', false);

        $template = Template::find($id);
        $this->assertSame('PUBLISHED', $template->status);
        $this->assertSame("/api/templates/gala-night-poster/preview.jpg?v=1", $template->preview_url);
        $this->get('/api/templates/gala-night-poster/preview.jpg?v=1')->assertOk()->assertHeader('Content-Type', 'image/jpeg');
        $this->getJson('/api/templates/gala-night-poster')->assertOk()->assertJsonPath('version.version', 1)
            ->assertJsonPath('previewUrl', rtrim(config('app.url'), '/').'/api/templates/gala-night-poster/preview.jpg?v=1');

        // Nothing changed: publishing again reports "already up to date".
        $this->postJson("/api/admin/templates/{$id}/publish")->assertOk()->assertJsonPath('unchanged', true);
        $this->getJson("/api/admin/templates/{$id}/builder")->assertJsonPath('hasUnpublishedChanges', false);

        // An edit is pending until published.
        $this->putJson("/api/admin/templates/{$id}/draft", ['document' => $this->document('Gala Night'), 'fields' => $this->fields()])->assertOk();
        $this->getJson("/api/admin/templates/{$id}/builder")->assertJsonPath('hasUnpublishedChanges', true);
        $row = collect($this->getJson('/api/admin/templates?perPage=50')->json('data'))->firstWhere('id', $id);
        $this->assertTrue($row['hasUnpublishedChanges']);
        $this->postJson("/api/admin/templates/{$id}/publish")->assertOk()->assertJsonPath('version', 2);
    }

    public function test_preview_must_be_a_real_jpeg(): void
    {
        Storage::fake('local');
        $this->designer();
        $template = Template::factory()->create(['draft_document' => $this->document(), 'draft_fields' => $this->fields()]);

        $svg = 'data:image/jpeg;base64,'.base64_encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
        $this->postJson("/api/admin/templates/{$template->id}/publish", ['previewJpg' => $svg])->assertOk();

        Storage::disk('local')->assertMissing("previews/{$template->id}.jpg");
        $this->assertStringNotContainsString('preview.jpg', (string) $template->fresh()->preview_url);
    }

    public function test_unsafe_or_malformed_designs_are_rejected(): void
    {
        $this->designer();
        $template = Template::factory()->create();
        $doc = $this->document();
        $doc['pages'][0]['elements'][1]['src'] = 'data:image/svg+xml;base64,PHN2Zz4=';
        $doc['pages'][0]['elements'][0]['color'] = 'red';
        $doc['pages'][0]['elements'][2]['type'] = 'script';

        $this->putJson("/api/admin/templates/{$template->id}/draft", ['document' => $doc, 'fields' => []])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['pages.0.elements.1.src', 'pages.0.elements.0.color', 'pages.0.elements.2.type']);

        $this->putJson("/api/admin/templates/{$template->id}/draft", [
            'document' => $this->document(),
            'fields' => [['key' => 'Bad Key', 'label' => 'X', 'type' => 'hologram', 'default' => '', 'targets' => []]],
        ])->assertUnprocessable()->assertJsonValidationErrors(['fields.0.key', 'fields.0.type', 'fields.0.targets']);
    }

    public function test_broken_field_links_are_reported_and_block_publishing(): void
    {
        $this->designer();
        $template = Template::factory()->create();
        $fields = [['key' => 'title', 'label' => 'Title', 'type' => 'text', 'default' => 'x', 'targets' => [['elementId' => 'gone', 'property' => 'text']]],
            ['key' => 'code', 'label' => 'Code', 'type' => 'text', 'default' => 'x', 'targets' => [['elementId' => 'qr-1', 'property' => 'text']]]];

        $problems = $this->putJson("/api/admin/templates/{$template->id}/draft", ['document' => $this->document(), 'fields' => $fields])
            ->assertOk()->json('problems');
        $this->assertCount(2, $problems);

        $this->postJson("/api/admin/templates/{$template->id}/publish")->assertUnprocessable()->assertJsonPath('message', 'Fix these before publishing');
    }

    public function test_guest_editor_serves_free_templates_only(): void
    {
        $free = Template::factory()->published()->create(['access' => 'FREE']);
        $premium = Template::factory()->published()->create(['access' => 'PREMIUM', 'price_cents' => 20000]);

        $this->getJson("/api/templates/{$free->slug}/editor")->assertOk()->assertJsonPath('template.access', 'free')->assertJsonStructure(['document', 'fields']);
        $this->getJson("/api/templates/{$premium->slug}/editor")->assertForbidden();
    }

    public function test_customer_values_are_validated_on_save(): void
    {
        $this->designer();
        $template = Template::factory()->create(['access' => 'FREE', 'price_cents' => 0, 'draft_document' => $this->document(), 'draft_fields' => $this->fields()]);
        $this->postJson("/api/admin/templates/{$template->id}/publish")->assertOk();

        $customer = User::factory()->create();
        Sanctum::actingAs($customer);
        $design = $this->postJson('/api/designs', ['templateId' => $template->id, 'values' => ['headline' => 'Carried over'], 'title' => 'My poster'])
            ->assertCreated()->assertJsonPath('values.headline', 'Carried over')->assertJsonPath('template.access', 'free')
            ->assertJsonPath('access.canEdit', true)->assertJsonPath('access.canDownload', true)->json();

        $save = fn (array $values, int $revision) => $this->patchJson("/api/designs/{$design['id']}", ['values' => $values, 'revision' => $revision, 'title' => 'My poster']);

        $save(['headline' => 'Bad', 'injected' => 'x'], 1)->assertUnprocessable()->assertJsonValidationErrors(['injected']);
        $save(['accent' => '#00ff00'], 1)->assertUnprocessable()->assertJsonValidationErrors(['accent']);
        $save(['headline' => "Two\nlines"], 1)->assertUnprocessable()->assertJsonValidationErrors(['headline']);

        // Someone else's photo can't be placed in the design.
        $other = Upload::query()->create(['user_id' => User::factory()->create()->id, 'key' => 'uploads/a.jpg', 'thumb_key' => 'uploads/thumbs/a.jpg', 'mime_type' => 'image/jpeg', 'width' => 10, 'height' => 10, 'bytes' => 10]);
        $save(['photo' => json_encode(['upload' => $other->id, 'zoom' => 1, 'x' => 0, 'y' => 0, 'rotate' => 0, 'flipX' => false])], 1)->assertUnprocessable();

        $save(['headline' => 'Easter Sunday', 'accent' => '#c2410c'], 1)->assertOk()->assertJsonPath('revision', 2);
        $save(['headline' => 'Stale tab'], 1)->assertStatus(409);
    }

    public function test_template_artwork_library(): void
    {
        Storage::fake('local');
        $this->designer();

        $asset = $this->post('/api/admin/template-assets', ['file' => UploadedFile::fake()->image('Church Logo.png', 300, 200)], ['Accept' => 'application/json'])
            ->assertCreated()->assertJsonPath('name', 'Church Logo')->assertJsonPath('width', 300)->json();
        $this->assertSame("/api/template-assets/{$asset['id']}/content", $asset['url']);
        $this->getJson('/api/admin/template-assets')->assertOk()->assertJsonCount(1, 'data');

        // Template artwork is public (customers see it in every copy of the template).
        $this->app['auth']->forgetGuards();
        $this->get($asset['url'])->assertOk();

        Sanctum::actingAs(User::factory()->create(['role' => 'template_designer']));
        $this->deleteJson("/api/admin/template-assets/{$asset['id']}")->assertOk();
        $this->get($asset['url'])->assertNotFound();
    }
}
