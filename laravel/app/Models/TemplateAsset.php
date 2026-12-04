<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class TemplateAsset extends Model
{
    use HasUuids;

    public $timestamps = false;

    protected $fillable = ['name', 'key', 'thumb_key', 'mime_type', 'width', 'height', 'bytes', 'uploaded_by_id', 'owner_id', 'cloudinary_public_id', 'cloudinary_url'];

    protected function casts(): array
    {
        return [
            'width' => 'integer',
            'height' => 'integer',
            'bytes' => 'integer',
            'created_at' => 'datetime',
        ];
    }
}
