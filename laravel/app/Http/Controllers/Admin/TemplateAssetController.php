<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\TemplateAsset;
use App\Services\ImageProcessor;
use App\Services\CloudinaryStorage;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;

/**
 * Artwork used inside templates (logos, photos, textures). Staff share one library
 * (owner_id null); an event organizer has a private library of their own.
 * Files are cleaned (re-encoded, metadata removed) by ImageProcessor before they are stored.
 */
class TemplateAssetController extends Controller
{
    private const ORGANIZER_LIMIT = 200;

    public function __construct(private ImageProcessor $images, private CloudinaryStorage $cloudinary) {}

    public function cloudinarySign(): JsonResponse
    {
        if (! $this->cloudinary->enabled()) return response()->json(['enabled' => false]);
        $id = (string) Str::uuid();
        return response()->json(['id' => $id] + $this->cloudinary->credentials('template-assets', $id));
    }

    public function cloudinaryRegister(Request $request): JsonResponse
    {
        return $this->createCloudinary($request, null);
    }

    /** Staff library. */
    public function index(): JsonResponse
    {
        return $this->list(null);
    }

    public function store(Request $request): JsonResponse
    {
        return $this->create($request, null);
    }

    public function destroy(TemplateAsset $asset): JsonResponse
    {
        abort_if($asset->owner_id !== null, 404);

        return $this->remove($asset);
    }

    /** Organizer's own library (same behaviour, scoped to the signed-in user). */
    public function organizerIndex(Request $request): JsonResponse
    {
        return $this->list($request->user()->id);
    }

    public function organizerStore(Request $request): JsonResponse
    {
        abort_if(TemplateAsset::where('owner_id', $request->user()->id)->count() >= self::ORGANIZER_LIMIT, 422, 'Your image library is full. Delete some images first.');

        return $this->create($request, $request->user()->id);
    }

    public function organizerCloudinaryRegister(Request $request): JsonResponse
    {
        abort_if(TemplateAsset::where('owner_id', $request->user()->id)->count() >= self::ORGANIZER_LIMIT, 422, 'Your image library is full. Delete some images first.');
        return $this->createCloudinary($request, $request->user()->id);
    }

    public function organizerDestroy(Request $request, TemplateAsset $asset): JsonResponse
    {
        abort_if($asset->owner_id !== $request->user()->id, 404);

        return $this->remove($asset);
    }

    /** Public: template artwork is shown to every customer who opens the template. */
    public function content(Request $request, TemplateAsset $asset)
    {
        if ($asset->cloudinary_url) {
            $url = $request->query('size') === 'thumb'
                ? str_replace('/image/upload/', '/image/upload/c_limit,w_400,h_400,q_auto,f_auto/', $asset->cloudinary_url)
                : $asset->cloudinary_url;
            if ($request->boolean('inline')) {
                $image = Http::timeout(25)->get($url);
                abort_unless($image->successful(), 502, 'Template image could not be loaded from storage.');
                return response($image->body(), 200, [
                    'Content-Type' => $image->header('Content-Type') ?: $asset->mime_type,
                    'Cache-Control' => 'public, max-age=31536000, immutable',
                    'X-Content-Type-Options' => 'nosniff',
                ]);
            }
            return redirect()->away($url)->header('Cache-Control', 'public, max-age=31536000, immutable');
        }
        $key = $request->query('size') === 'thumb' ? $asset->thumb_key : $asset->key;
        abort_unless(Storage::disk('local')->exists($key), 404);

        return response(Storage::disk('local')->get($key), 200, [
            'Content-Type' => $asset->mime_type,
            'Cache-Control' => 'public, max-age=31536000, immutable',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    private function list(?string $owner): JsonResponse
    {
        $rows = TemplateAsset::query()->where('owner_id', $owner)->orderByDesc('created_at')->limit(500)->get();

        return response()->json(['data' => $rows->map(fn (TemplateAsset $a) => $this->dto($a))->all()]);
    }

    private function create(Request $request, ?string $owner): JsonResponse
    {
        $request->validate(['file' => ['required', 'file', 'mimes:jpg,jpeg,png,webp', 'max:10240']]);
        $file = $request->file('file');
        $result = $this->images->process(file_get_contents($file->getRealPath()), 4000, 400);

        $id = (string) Str::uuid();
        $key = "template-assets/{$id}.{$result['ext']}";
        $thumbKey = "template-assets/thumbs/{$id}.{$result['ext']}";
        Storage::disk('local')->put($key, $result['data']);
        Storage::disk('local')->put($thumbKey, $result['thumb']);

        // Display name only (never used as a path).
        $name = trim(preg_replace('/[^\w\- ]+/', ' ', pathinfo($file->getClientOriginalName() ?: 'image', PATHINFO_FILENAME))) ?: 'image';

        $asset = TemplateAsset::create([
            'id' => $id,
            'name' => mb_substr($name, 0, 80),
            'key' => $key,
            'thumb_key' => $thumbKey,
            'mime_type' => $result['mime'],
            'width' => $result['width'],
            'height' => $result['height'],
            'bytes' => strlen($result['data']),
            'uploaded_by_id' => $request->user()->id,
            'owner_id' => $owner,
        ]);

        return response()->json($this->dto($asset), 201);
    }

    private function remove(TemplateAsset $asset): JsonResponse
    {
        $this->cloudinary->delete($asset->cloudinary_public_id);
        Storage::disk('local')->delete([$asset->key, $asset->thumb_key]);
        $asset->delete();

        return response()->json(['deleted' => true]);
    }

    private function createCloudinary(Request $request, ?string $owner): JsonResponse
    {
        $data = $request->validate([
            'id' => ['required', 'uuid'], 'public_id' => ['required', 'string'], 'version' => ['required', 'integer'],
            'signature' => ['required', 'string'], 'width' => ['required', 'integer', 'min:1', 'max:20000'],
            'height' => ['required', 'integer', 'min:1', 'max:20000'], 'bytes' => ['required', 'integer', 'min:1', 'max:10485760'],
            'format' => ['required', 'in:jpg,jpeg,png,webp'], 'name' => ['required', 'string', 'max:160'],
        ]);
        $uploaded = $this->cloudinary->uploaded($data, $data['id'], 'template-assets');
        $id = Str::lower($data['id']);
        $name = trim(preg_replace('/[^\w\- ]+/', ' ', pathinfo($data['name'], PATHINFO_FILENAME))) ?: 'image';
        $asset = TemplateAsset::create([
            'id' => $id, 'name' => mb_substr($name, 0, 80),
            'key' => "cloudinary/template-assets/{$id}", 'thumb_key' => "cloudinary/template-assets/thumbs/{$id}",
            'mime_type' => $uploaded['mime'], 'width' => $uploaded['width'], 'height' => $uploaded['height'], 'bytes' => $uploaded['bytes'],
            'uploaded_by_id' => $request->user()->id, 'owner_id' => $owner,
            'cloudinary_public_id' => $uploaded['public_id'], 'cloudinary_url' => $uploaded['url'],
        ]);
        return response()->json($this->dto($asset), 201);
    }

    private function dto(TemplateAsset $a): array
    {
        return [
            'id' => $a->id,
            'name' => $a->name,
            'width' => $a->width,
            'height' => $a->height,
            'mimeType' => $a->mime_type,
            'bytes' => $a->bytes,
            'createdAt' => $a->created_at?->toIso8601String(),
            // Site path stored in designs (image src must be https, a site path or an upload).
            'url' => "/api/template-assets/{$a->id}/content",
        ];
    }
}
