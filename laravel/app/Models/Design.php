<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Str;

class Design extends Model
{
    use HasUuids;

    protected $fillable = [
        'user_id', 'template_id', 'template_version_id', 'folder_id', 'title', 'values', 'revision',
    ];

    protected static function booted(): void
    {
        static::creating(function (Design $design): void {
            if (! $design->slug) {
                $design->slug = self::uniqueSlugFor($design->user_id, $design->title);
            }
        });
    }

    public static function uniqueSlugFor(string $userId, string $title): string
    {
        $base = Str::limit(Str::slug($title) ?: 'design', 140, '');
        $slug = $base;
        $suffix = 2;
        while (self::query()->where('user_id', $userId)->where('slug', $slug)->exists()) {
            $tail = '-'.$suffix++;
            $slug = Str::limit($base, 160 - strlen($tail), '').$tail;
        }

        return $slug;
    }

    protected function casts(): array
    {
        return [
            'values' => 'array',
            'revision' => 'integer',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function template(): BelongsTo
    {
        return $this->belongsTo(Template::class)->withTrashed();
    }

    public function templateVersion(): BelongsTo
    {
        return $this->belongsTo(TemplateVersion::class);
    }

    public function folder(): BelongsTo
    {
        return $this->belongsTo(DesignFolder::class);
    }

    public function revisions(): HasMany
    {
        return $this->hasMany(DesignRevision::class);
    }
}
