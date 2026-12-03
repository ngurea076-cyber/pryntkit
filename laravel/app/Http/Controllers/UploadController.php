<?php

namespace App\Http\Controllers;

use App\Models\Upload;
use App\Services\ImageProcessor;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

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

    /** Temporary photo upload for signed-out visitors editing a free template. */
    public function guestStore(Request $request): JsonResponse
    {
        $this->removeExpiredGuestUploads();
        $request->validate(['file' => ['required', 'file', 'image', 'max:8192']]);

        $binary = file_get_contents($request->file('file')->getRealPath());
        $result = $this->images->process($binary);
        $id = (string) Str::uuid();
        $key = "uploads/{$id}.{$result['ext']}";
        $thumbKey = "uploads/thumbs/{$id}.{$result['ext']}";
        Storage::disk('local')->put($key, $result['data']);
        Storage::disk('local')->put($thumbKey, $result['thumb']);

        $upload = Upload::create([
            'id' => $id,
            'user_id' => null,
            'guest_expires_at' => now()->addHours(24),
            'key' => $key,
            'thumb_key' => $thumbKey,
            'mime_type' => $result['mime'],
            'width' => $result['width'],
            'height' => $result['height'],
            'bytes' => strlen($result['data']),
        ]);

        return response()->json($this->dto($upload), 201);
    }

    /** Attach temporary guest photos to the signed-in account when a draft is claimed. */
    public function claimGuests(Request $request): JsonResponse
    {
        $data = $request->validate([
            'ids' => ['required', 'array', 'max:20'],
            'ids.*' => ['required', 'uuid'],
        ]);
        $ids = array_values(array_unique($data['ids']));
        $uploads = Upload::query()->whereNull('user_id')->whereIn('id', $ids)
            ->where('guest_expires_at', '>', now())->get();
        if ($uploads->count() !== count($ids)) {
            throw ValidationException::withMessages(['ids' => ['Some guest photos have expired. Please upload them again.']]);
        }

        Upload::query()->whereIn('id', $ids)->whereNull('user_id')->update([
            'user_id' => $request->user()->id,
            'guest_expires_at' => null,
        ]);

        return response()->json(['data' => $uploads->map(fn (Upload $u) => $this->dto($u))->all()]);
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
        if ($upload->user_id === null) {
            abort_if(! $upload->guest_expires_at || $upload->guest_expires_at->isPast(), 404);
        } else {
            abort_if(! $request->user() || $upload->user_id !== $request->user()->id, 404);
        }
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

    private function removeExpiredGuestUploads(): void
    {
        $expired = Upload::query()->whereNull('user_id')->where('guest_expires_at', '<=', now())->limit(100)->get();
        foreach ($expired as $upload) {
            Storage::disk('local')->delete([$upload->key, $upload->thumb_key]);
            $upload->delete();
        }
    }
}
