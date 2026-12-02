<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class TemplateVersion extends Model
{
    use HasUuids;

    public $timestamps = false;

    protected $fillable = ['template_id', 'version', 'document', 'fields', 'content_hash'];

    protected function casts(): array
    {
        return [
            'document' => 'array',
            'fields' => 'array',
            'version' => 'integer',
            'created_at' => 'datetime',
        ];
    }
}
