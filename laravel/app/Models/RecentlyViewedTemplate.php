<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class RecentlyViewedTemplate extends Model
{
    public $timestamps = false;

    protected $fillable = ['user_id', 'template_id', 'last_viewed_at', 'view_count'];

    protected function casts(): array
    {
        return [
            'last_viewed_at' => 'datetime',
            'view_count' => 'integer',
        ];
    }
}
