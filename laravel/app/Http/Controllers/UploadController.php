<?php

namespace App\Http\Controllers;

use App\Models\Upload;
use App\Services\ImageProcessor;
use App\Services\CloudinaryStorage;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;

class UploadController extends Controller
{
    public function __construct(private ImageProcessor $images, private CloudinaryStorage $cloudinary) {}

    public function index(Request $request): JsonResponse
    {
        $uploads = Upload::query()->where('user_id', $request->user()->id)->orderByDesc('created_at')->get();

        return response()->json($uploads->map(fn (Upload $u) => $this->dto($u))->all());
    }

    public function store(Request $request): JsonResponse
    {
        $this->removeExpiredGuestUploads();
        $request->validate([
            'file' => ['required', 'file', 'image', 'max:8192'],  // 8 MB
        ]);

        $binary = file_get_contents($request->file('file')->getRealPath());
        $result = $this->images->process($binary, 4000);

        $id = (string) Str::uuid();
        $storageName = hash('sha256', $request->user()->id.'|'.$id.'|'.$result['data']);
        $key = "uploads/{$storageName}.{$result['ext']}";
        $thumbKey = "uploads/thumbs/{$storageName}.{$result['ext']}";
        Storage::disk('local')->put($key, $result['data']);
        Storage::disk('local')->put($thumbKey, $result['thumb']);

        $upload = Upload::create([
            'id' => $id,
            'user_id' => $request->user()->id,
            'key' => $key,
            'thumb_key' => $thumbKey,
            'mime_type' => $result['mime'],
            'width' => $result['width'],
            'height' => $result['height'],
            'bytes' => strlen($result['data']),
        ]);

        return response()->json($this->dto($upload), 201);
    }

    public function destroy(Request $request, Upload $upload): JsonResponse
    {
        abort_if($upload->user_id !== $request->user()->id, 404);
        $this->cloudinary->delete($upload->cloudinary_public_id);
        Storage::disk('local')->delete([$upload->key, $upload->thumb_key]);
        $upload->delete();

        return response()->json(['ok' => true]);
    }

    /** Stream a private upload to its owner (full size or thumbnail). */
    public function content(Request $request, Upload $upload, string $variant = 'full')
    {
        if ($upload->user_id === null) {
            abort_if(! $upload->guest_expires_at || $upload->guest_expires_at->isPast(), 404);
        } else {
            abort_if(! $request->user() || $upload->user_id !== $request->user()->id, 404);
        }
        if ($upload->cloudinary_url) {
            $url = $variant === 'thumb'
                ? str_replace('/image/upload/', '/image/upload/c_limit,w_400,h_400,q_auto,f_auto/', $upload->cloudinary_url)
                : $upload->cloudinary_url;
            if ($request->boolean('inline')) {
                $image = Http::timeout(25)->get($url);
                abort_unless($image->successful(), 502, 'Your photo could not be loaded from storage.');
                return response($image->body(), 200, [
                    'Content-Type' => $image->header('Content-Type') ?: $upload->mime_type,
                    'Cache-Control' => 'private, no-store, no-cache, max-age=0',
                    'Pragma' => 'no-cache',
                    'X-Content-Type-Options' => 'nosniff',
                ]);
            }
            return redirect()->away($url)->header('Cache-Control', 'private, no-store, no-cache, max-age=0');
        }
        $key = $variant === 'thumb' ? $upload->thumb_key : $upload->key;
        abort_unless(Storage::disk('local')->exists($key), 404);

        return response(Storage::disk('local')->get($key), 200, [
            'Content-Type' => $upload->mime_type,
            'Cache-Control' => 'private, no-store, no-cache, max-age=0',
            'Pragma' => 'no-cache',
        ]);
    }

    private function dto(Upload $u): array
    {
        return [
            'id' => $u->id,
            'url' => "/api/uploads/{$u->id}/content",
            'thumbUrl' => "/api/uploads/{$u->id}/thumb",
            'width' => $u->width,
            'height' => $u->height,
            'mimeType' => $u->mime_type,
            'createdAt' => $u->created_at?->toIso8601String(),
        ];
    }

    private function removeExpiredGuestUploads(): void
    {
        $expired = Upload::query()->whereNull('user_id')->where('guest_expires_at', '<=', now())->limit(100)->get();
        foreach ($expired as $upload) {
            $this->cloudinary->delete($upload->cloudinary_public_id);
            Storage::disk('local')->delete([$upload->key, $upload->thumb_key]);
            $upload->delete();
        }
    }
}
