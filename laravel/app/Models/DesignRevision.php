<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class DesignRevision extends Model
{
    use HasUuids;

    public $timestamps = false;

    protected $fillable = ['design_id', 'revision', 'values'];

    protected function casts(): array
    {
        return [
            'values' => 'array',
            'revision' => 'integer',
            'created_at' => 'datetime',
        ];
    }
}
