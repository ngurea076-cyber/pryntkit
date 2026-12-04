<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class Upload extends Model
{
    use HasUuids;

    public $timestamps = false;

    protected $fillable = ['user_id', 'guest_expires_at', 'key', 'thumb_key', 'mime_type', 'width', 'height', 'bytes', 'cloudinary_public_id', 'cloudinary_url'];

    protected function casts(): array
    {
        return [
            'width' => 'integer',
            'height' => 'integer',
            'bytes' => 'integer',
            'created_at' => 'datetime',
            'guest_expires_at' => 'datetime',
        ];
    }
}
