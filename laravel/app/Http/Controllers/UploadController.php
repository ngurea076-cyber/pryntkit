<?php

namespace App\Http\Controllers;

use App\Models\Upload;
use App\Services\ImageProcessor;
use App\Services\CloudinaryStorage;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class UploadController extends Controller
{
    public function __construct(private ImageProcessor $images, private CloudinaryStorage $cloudinary) {}

    public function cloudinarySign(Request $request): JsonResponse
    {
        if (! $this->cloudinary->enabled()) return response()->json(['enabled' => false]);
        $id = (string) Str::uuid();
        return response()->json(['id' => $id] + $this->cloudinary->credentials('customer-uploads', $id));
    }

    public function cloudinaryRegister(Request $request): JsonResponse
    {
        if (! $request->user()) $this->removeExpiredGuestUploads();
        $data = $request->validate([
            'id' => ['required', 'uuid'], 'public_id' => ['required', 'string'], 'version' => ['required', 'integer'],
            'signature' => ['required', 'string'], 'width' => ['required', 'integer', 'min:1', 'max:20000'],
            'height' => ['required', 'integer', 'min:1', 'max:20000'], 'bytes' => ['required', 'integer', 'min:1', 'max:8388608'],
            'format' => ['required', 'in:jpg,jpeg,png,webp'],
        ]);
        $uploaded = $this->cloudinary->uploaded($data, $data['id'], 'customer-uploads');
        $id = (string) Str::lower($data['id']);
        $upload = Upload::create([
            'id' => $id, 'user_id' => $request->user()?->id,
            'guest_expires_at' => $request->user() ? null : now()->addHours(24),
            'key' => "cloudinary/customer-uploads/{$id}", 'thumb_key' => "cloudinary/customer-uploads/thumbs/{$id}",
            'mime_type' => $uploaded['mime'], 'width' => $uploaded['width'], 'height' => $uploaded['height'], 'bytes' => $uploaded['bytes'],
            'cloudinary_public_id' => $uploaded['public_id'], 'cloudinary_url' => $uploaded['url'],
        ]);
        return response()->json($this->dto($upload), 201);
    }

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
            return redirect()->away($url)->header('Cache-Control', 'private, max-age=3600');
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
            $this->cloudinary->delete($upload->cloudinary_public_id);
            Storage::disk('local')->delete([$upload->key, $upload->thumb_key]);
            $upload->delete();
        }
    }
}
