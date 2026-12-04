<?php

namespace App\Services;

use RuntimeException;

/**
 * Re-encodes uploaded images with GD (available on shared hosting; no Imagick needed).
 * Re-encoding strips EXIF/metadata and normalises the format. Produces a full-size
 * version (bounded) and a square-ish thumbnail.
 */
class ImageProcessor
{
    /**
     * @return array{data:string, thumb:string, mime:string, ext:string, width:int, height:int}
     */
    public function process(string $binary, int $maxDim = 2000, int $thumbDim = 400): array
    {
        $src = @imagecreatefromstring($binary);
        if ($src === false) {
            throw new RuntimeException('That file is not a readable image.');
        }

        // Preserve transparency for PNG and WebP images. Convert photos to JPEG.
        $format = $this->outputFormat($binary);
        $hasAlpha = in_array($format, ['png', 'webp'], true);

        [$full, $w, $h] = $this->resized($src, $maxDim, $hasAlpha);
        [$thumb] = $this->resized($src, $thumbDim, $hasAlpha);
        imagedestroy($src);

        $data = $this->encode($full, $format);
        $thumbData = $this->encode($thumb, $format);
        imagedestroy($full);
        imagedestroy($thumb);

        return [
            'data' => $data,
            'thumb' => $thumbData,
            'mime' => match ($format) { 'png' => 'image/png', 'webp' => 'image/webp', default => 'image/jpeg' },
            'ext' => $format === 'jpeg' ? 'jpg' : $format,
            'width' => $w,
            'height' => $h,
        ];
    }

    /** @return array{0:\GdImage,1:int,2:int} */
    private function resized(\GdImage $src, int $max, bool $alpha): array
    {
        $w = imagesx($src);
        $h = imagesy($src);
        $scale = min(1, $max / max($w, $h));
        $nw = max(1, (int) round($w * $scale));
        $nh = max(1, (int) round($h * $scale));

        $dst = imagecreatetruecolor($nw, $nh);
        if ($alpha) {
            imagealphablending($dst, false);
            imagesavealpha($dst, true);
            imagefill($dst, 0, 0, imagecolorallocatealpha($dst, 0, 0, 0, 127));
        } else {
            imagefill($dst, 0, 0, imagecolorallocate($dst, 255, 255, 255));
        }
        imagecopyresampled($dst, $src, 0, 0, 0, 0, $nw, $nh, $w, $h);

        return [$dst, $nw, $nh];
    }

    private function encode(\GdImage $img, string $format): string
    {
        ob_start();
        if ($format === 'png') {
            imagepng($img, null, 6);
        } elseif ($format === 'webp' && function_exists('imagewebp')) {
            imagewebp($img, null, 86);
        } else {
            imagejpeg($img, null, 86);
        }

        return (string) ob_get_clean();
    }

    private function outputFormat(string $binary): string
    {
        $info = @getimagesizefromstring($binary);
        return match ($info['mime'] ?? '') {
            'image/png' => 'png',
            'image/webp' => function_exists('imagewebp') ? 'webp' : 'jpeg',
            default => 'jpeg',
        };
    }
}
