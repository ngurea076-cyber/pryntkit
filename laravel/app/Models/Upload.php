<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class Upload extends Model
{
    use HasUuids;

    public $timestamps = false;

    protected $fillable = ['user_id', 'key', 'thumb_key', 'mime_type', 'width', 'height', 'bytes'];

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
