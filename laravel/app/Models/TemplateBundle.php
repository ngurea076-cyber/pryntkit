<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class TemplateBundle extends Model
{
    use HasUuids;

    protected $fillable = ['slug', 'title', 'description', 'cover_url', 'price_cents', 'access_days', 'status'];

    protected function casts(): array
    {
        return [
            'price_cents' => 'integer',
            'access_days' => 'integer',
        ];
    }
}
