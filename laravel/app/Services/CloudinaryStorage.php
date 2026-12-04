<?php

namespace App\Services;

use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;

class CloudinaryStorage
{
    public function enabled(): bool
    {
        return (bool) (config('services.cloudinary.cloud_name') && config('services.cloudinary.api_key') && config('services.cloudinary.api_secret'));
    }

    public function credentials(string $folder, string $id): array
    {
        abort_unless($this->enabled(), 503, 'Cloudinary is not configured.');
        $publicId = $folder.'/'.Str::lower($id);
        $timestamp = time();
        $params = ['public_id' => $publicId, 'timestamp' => $timestamp];
        ksort($params);
        $query = implode('&', array_map(fn ($key) => $key.'='.$params[$key], array_keys($params)));

        return [
            'enabled' => true,
            'cloudName' => config('services.cloudinary.cloud_name'),
            'apiKey' => config('services.cloudinary.api_key'),
            'timestamp' => $timestamp,
            'publicId' => $publicId,
            'signature' => sha1($query.config('services.cloudinary.api_secret')),
        ];
    }

    /** Validate signed Cloudinary response and build its URL from trusted identifiers. */
    public function uploaded(array $data, string $expectedId, string $folder): array
    {
        abort_unless($this->enabled(), 503, 'Cloudinary is not configured.');
        $publicId = $folder.'/'.Str::lower($expectedId);
        abort_unless(hash_equals($publicId, (string) $data['public_id']), 422, 'Unexpected Cloudinary image identifier.');
        $version = (int) $data['version'];
        $responseSignature = (string) $data['signature'];
        $expectedSignature = sha1("public_id={$publicId}&version={$version}".config('services.cloudinary.api_secret'));
        abort_unless(hash_equals($expectedSignature, $responseSignature), 422, 'Cloudinary upload could not be verified.');

        $format = strtolower((string) $data['format']);
        abort_unless(in_array($format, ['jpg', 'jpeg', 'png', 'webp', 'avif'], true), 422, 'Unsupported image format.');
        $mime = match ($format) {
            'png' => 'image/png',
            'webp' => 'image/webp',
            'avif' => 'image/avif',
            default => 'image/jpeg',
        };
        $cloud = config('services.cloudinary.cloud_name');
        $url = "https://res.cloudinary.com/{$cloud}/image/upload/v{$version}/{$publicId}.{$format}";

        return [
            'public_id' => $publicId,
            'url' => $url,
            'mime' => $mime,
            'width' => max(1, (int) $data['width']),
            'height' => max(1, (int) $data['height']),
            'bytes' => max(0, (int) $data['bytes']),
            'format' => $format,
        ];
    }

    public function delete(?string $publicId): bool
    {
        if (! $publicId || ! $this->enabled()) return false;
        $timestamp = time();
        $signature = sha1("public_id={$publicId}&timestamp={$timestamp}".config('services.cloudinary.api_secret'));
        return Http::asForm()->timeout(10)->post('https://api.cloudinary.com/v1_1/'.config('services.cloudinary.cloud_name').'/image/destroy', [
            'public_id' => $publicId,
            'timestamp' => $timestamp,
            'api_key' => config('services.cloudinary.api_key'),
            'signature' => $signature,
            'invalidate' => 'true',
        ])->successful();
    }
}
