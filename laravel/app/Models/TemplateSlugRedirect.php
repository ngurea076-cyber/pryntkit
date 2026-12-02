<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class TemplateSlugRedirect extends Model
{
    use HasUuids;

    public $timestamps = false;

    protected $fillable = ['slug', 'template_id'];

    protected function casts(): array
    {
        return [
            'created_at' => 'datetime',
        ];
    }
}
