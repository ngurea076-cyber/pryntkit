<?php

namespace App\Http\Controllers;

use App\Models\Upload;
use App\Services\ImageProcessor;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

class UploadController extends Controller
{
    public function __construct(private ImageProcessor $images) {}

    public function index(Request $request): JsonResponse
    {
        $uploads = Upload::query()->where('user_id', $request->user()->id)->orderByDesc('created_at')->get();

        return response()->json($uploads->map(fn (Upload $u) => $this->dto($u))->all());
    }

    public function store(Request $request): JsonResponse
    {
        $request->validate([
            'file' => ['required', 'file', 'image', 'max:8192'],  // 8 MB
        ]);

        $binary = file_get_contents($request->file('file')->getRealPath());
        $result = $this->images->process($binary);

        $id = (string) Str::uuid();
        $key = "uploads/{$id}.{$result['ext']}";
        $thumbKey = "uploads/thumbs/{$id}.{$result['ext']}";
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
        Storage::disk('local')->delete([$upload->key, $upload->thumb_key]);
        $upload->delete();

        return response()->json(['ok' => true]);
    }

    /** Stream a private upload to its owner (full size or thumbnail). */
    public function content(Request $request, Upload $upload, string $variant = 'full')
    {
        abort_if($upload->user_id !== $request->user()->id, 404);
        $key = $variant === 'thumb' ? $upload->thumb_key : $upload->key;
        abort_unless(Storage::disk('local')->exists($key), 404);

        return response(Storage::disk('local')->get($key), 200, [
            'Content-Type' => $upload->mime_type,
            'Cache-Control' => 'private, max-age=3600',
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
}
