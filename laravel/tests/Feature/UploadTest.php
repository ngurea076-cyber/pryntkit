<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class UploadTest extends TestCase
{
    use RefreshDatabase;

    private function pngFile(): UploadedFile
    {
        // A real 40x30 PNG so GD can decode it.
        $img = imagecreatetruecolor(40, 30);
        imagefill($img, 0, 0, imagecolorallocate($img, 10, 80, 200));
        ob_start();
        imagepng($img);
        $binary = ob_get_clean();
        imagedestroy($img);

        $path = tempnam(sys_get_temp_dir(), 'png').'.png';
        file_put_contents($path, $binary);

        return new UploadedFile($path, 'photo.png', 'image/png', null, true);
    }

    public function test_upload_process_list_serve_delete(): void
    {
        Storage::fake('local');
        $user = User::factory()->create();
        Sanctum::actingAs($user);

        $res = $this->post('/api/uploads', ['file' => $this->pngFile()])->assertCreated();
        $id = $res->json('id');
        $this->assertDatabaseHas('uploads', ['id' => $id, 'user_id' => $user->id, 'mime_type' => 'image/png']);

        $this->getJson('/api/me/uploads')->assertOk()->assertJsonCount(1)->assertJsonPath('0.id', $id);
        $this->get("/api/uploads/{$id}/content")->assertOk()->assertHeader('Content-Type', 'image/png');
        $this->get("/api/uploads/{$id}/thumb")->assertOk();

        $this->deleteJson("/api/uploads/{$id}")->assertOk();
        $this->getJson('/api/me/uploads')->assertOk()->assertJsonCount(0);
    }

    public function test_cannot_access_another_users_upload(): void
    {
        Storage::fake('local');
        $owner = User::factory()->create();
        Sanctum::actingAs($owner);
        $id = $this->post('/api/uploads', ['file' => $this->pngFile()])->json('id');

        Sanctum::actingAs(User::factory()->create());
        $this->get("/api/uploads/{$id}/content")->assertNotFound();
        $this->deleteJson("/api/uploads/{$id}")->assertNotFound();
    }

    public function test_rejects_non_images(): void
    {
        $user = User::factory()->create();
        Sanctum::actingAs($user);
        $this->post('/api/uploads', ['file' => UploadedFile::fake()->create('doc.pdf', 20, 'application/pdf')])->assertStatus(422);
    }
}
