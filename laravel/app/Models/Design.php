<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Design extends Model
{
    use HasUuids;

    protected $fillable = [
        'user_id', 'template_id', 'template_version_id', 'folder_id', 'title', 'values', 'revision',
    ];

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
