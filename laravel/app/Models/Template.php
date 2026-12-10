<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Template extends Model
{
    use HasFactory, HasUuids, SoftDeletes;

    protected $fillable = [
        'slug', 'title', 'description', 'seo_title', 'seo_description', 'seo_keywords', 'category_id', 'status', 'access',
        'price_cents', 'currency', 'width', 'height', 'unit', 'size_label',
        'orientation', 'page_count', 'tags', 'preview_url', 'thumbnail_key',
        'draft_document', 'draft_fields', 'draft_updated_at', 'current_version_id',
        'is_featured', 'featured_rank', 'view_count', 'is_private', 'allow_guest_download', 'access_days', 'owner_id', 'published_at',
        'available_formats', 'available_sizes',
    ];

    protected function casts(): array
    {
        return [
            'tags' => 'array',
            'draft_document' => 'array',
            'draft_fields' => 'array',
            'price_cents' => 'integer',
            'width' => 'decimal:2',
            'height' => 'decimal:2',
            'page_count' => 'integer',
            'view_count' => 'integer',
            'featured_rank' => 'integer',
            'is_featured' => 'boolean',
            'is_private' => 'boolean',
            'allow_guest_download' => 'boolean',
            'access_days' => 'integer',
            'available_formats' => 'array',
            'available_sizes' => 'array',
            'draft_updated_at' => 'datetime',
            'published_at' => 'datetime',
        ];
    }

    public function category(): BelongsTo
    {
        return $this->belongsTo(Category::class);
    }

    public function owner(): BelongsTo
    {
        return $this->belongsTo(User::class, 'owner_id');
    }

    public function versions(): HasMany
    {
        return $this->hasMany(TemplateVersion::class);
    }

    public function currentVersion(): BelongsTo
    {
        return $this->belongsTo(TemplateVersion::class, 'current_version_id');
    }

    public function entitlements(): HasMany
    {
        return $this->hasMany(Entitlement::class);
    }

    public function shares(): HasMany
    {
        return $this->hasMany(TemplateShare::class);
    }

    public function scopePublished($query)
    {
        return $query->where('status', 'PUBLISHED')->where('is_private', false);
    }

    /** Templates an organizer may use in a campaign: public published ones and their own published ones. */
    public function scopeUsableBy($query, string $userId)
    {
        return $query->where('status', 'PUBLISHED')->whereNotNull('current_version_id')
            ->where(fn ($q) => $q->where('is_private', false)->orWhere('owner_id', $userId));
    }

    /** API-served images (previews) as absolute URLs: the SPA may run on another origin in development. */
    public static function apiUrl(?string $path): ?string
    {
        return $path && str_starts_with($path, '/api/') ? rtrim((string) config('app.url'), '/').$path : $path;
    }

    /** Uploaded listing thumbnail (absolute URL), or null. The key changes on every upload, so it caches forever. */
    public static function thumbnailUrl(self $t): ?string
    {
        return $t->thumbnail_key ? self::apiUrl("/api/template-thumbnails/{$t->id}/".basename($t->thumbnail_key)) : null;
    }

    /** Compact shape used on template cards across the app. */
    public function cardArray(): array
    {
        return [
            'id' => $this->id,
            'slug' => $this->slug,
            'title' => $this->title,
            'previewUrl' => self::apiUrl($this->preview_url),
            // Listing image: the uploaded square thumbnail when there is one, else the design preview.
            'thumbnailUrl' => self::thumbnailUrl($this) ?? self::apiUrl($this->preview_url),
            'thumbnailKey' => $this->thumbnail_key,
            'access' => $this->access,
            'priceCents' => (int) $this->price_cents,
            'accessDays' => (int) $this->access_days,
            'allowGuestDownload' => (bool) $this->allow_guest_download,
            'publishedAt' => $this->published_at?->toIso8601String(),
            'isFeatured' => (bool) $this->is_featured,
            'currency' => $this->currency,
            'sizeLabel' => $this->size_label,
            'orientation' => $this->orientation,
            'category' => $this->relationLoaded('category') && $this->category ? [
                'slug' => $this->category->slug,
                'name' => $this->category->name,
            ] : null,
            'availableFormats' => $this->downloadFormats(),
            'availableSizes' => $this->downloadSizes(),
        ];
    }

    /** @return list<string> */
    public function downloadFormats(): array
    {
        return array_values(array_intersect($this->available_formats ?: (strtoupper($this->unit) === 'MM' ? ['PDF_BLEED', 'PNG'] : ['PNG']), ['PDF', 'PDF_BLEED', 'PNG', 'DOCX']));
    }

    /** @return list<array{label:string,width:float,height:float,unit:string}> */
    public function downloadSizes(): array
    {
        $sizes = $this->available_sizes ?: [[
            'label' => $this->size_label,
            'width' => (float) $this->width,
            'height' => (float) $this->height,
            'unit' => strtolower($this->unit),
        ]];
        return array_values(array_filter($sizes, fn ($size) => is_array($size)
            && isset($size['label'], $size['width'], $size['height'], $size['unit'])
            && is_numeric($size['width']) && is_numeric($size['height'])
            && in_array($size['unit'], ['mm', 'px'], true)));
    }
}
