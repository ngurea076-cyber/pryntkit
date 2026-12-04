<?php

namespace App\Console\Commands;

use App\Models\Upload;
use App\Services\CloudinaryStorage;
use App\Services\ImageProcessor;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Throwable;

class MigrateCustomerUploadsFromCloudinary extends Command
{
    protected $signature = 'uploads:migrate-cloudinary-to-local {--apply : Copy customer images locally, remove guest uploads and delete their Cloudinary copies}';

    protected $description = 'Move customer photos out of Cloudinary; template artwork is not affected.';

    public function handle(ImageProcessor $images, CloudinaryStorage $cloudinary): int
    {
        $uploads = Upload::query()->whereNotNull('user_id')->orWhereNotNull('guest_expires_at')->get()
            ->filter(fn (Upload $upload) => ! $upload->user_id
                || $upload->cloudinary_url
                || ! preg_match('/^[a-f0-9]{64}\./', basename($upload->key)))
            ->values();
        $this->info("Found {$uploads->count()} customer/guest photo records to process.");
        if (! $this->option('apply')) {
            $this->comment('Dry run only. Use --apply to migrate these photos.');
            return self::SUCCESS;
        }

        $migrated = 0;
        $failed = 0;
        foreach ($uploads as $upload) {
            try {
                if (! $upload->user_id) {
                    if ($upload->cloudinary_public_id && ! $cloudinary->delete($upload->cloudinary_public_id)) {
                        throw new \RuntimeException('Cloudinary could not delete the guest image.');
                    }
                    Storage::disk('local')->delete([$upload->key, $upload->thumb_key]);
                    $upload->delete();
                    $this->line("Removed temporary guest photo {$upload->id}.");
                    $migrated++;
                    continue;
                }

                if ($upload->cloudinary_url) {
                    $response = Http::timeout(30)->get($upload->cloudinary_url);
                    if (! $response->successful()) throw new \RuntimeException('Could not retrieve the image from Cloudinary.');
                    $source = $response->body();
                } else {
                    if (! Storage::disk('local')->exists($upload->key)) throw new \RuntimeException('The local source image is missing.');
                    $source = Storage::disk('local')->get($upload->key);
                }
                $result = $images->process($source);
                $storageName = hash('sha256', $upload->user_id.'|'.$upload->id.'|'.$result['data']);
                $key = "uploads/{$storageName}.{$result['ext']}";
                $thumbKey = "uploads/thumbs/{$storageName}.{$result['ext']}";
                Storage::disk('local')->put($key, $result['data']);
                Storage::disk('local')->put($thumbKey, $result['thumb']);

                $publicId = $upload->cloudinary_public_id;
                $oldKeys = [$upload->key, $upload->thumb_key];
                $upload->update([
                    'key' => $key,
                    'thumb_key' => $thumbKey,
                    'mime_type' => $result['mime'],
                    'width' => $result['width'],
                    'height' => $result['height'],
                    'bytes' => strlen($result['data']),
                    'cloudinary_public_id' => null,
                    'cloudinary_url' => null,
                ]);
                Storage::disk('local')->delete(array_values(array_diff($oldKeys, [$key, $thumbKey])));
                if ($publicId && ! $cloudinary->delete($publicId)) {
                    $this->warn("Copied {$upload->id} locally, but Cloudinary did not confirm deletion of its old copy.");
                } else {
                    $this->line("Moved customer photo {$upload->id} to local storage.");
                }
                $migrated++;
            } catch (Throwable $error) {
                $failed++;
                $this->error("{$upload->id}: {$error->getMessage()}");
            }
        }

        $this->info("Completed: {$migrated} migrated/removed, {$failed} failed.");
        return $failed ? self::FAILURE : self::SUCCESS;
    }
}
