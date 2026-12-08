<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class SiteBanner extends Model
{
    use HasUuids;

    protected $fillable = ['placement', 'title', 'body', 'cta_label', 'cta_href', 'background_color', 'text_color', 'image_url', 'action_type', 'coupon_code', 'audience', 'audience_days', 'starts_at', 'ends_at', 'is_active', 'sort_order'];

    protected function casts(): array
    {
        return [
            'is_active' => 'boolean',
            'sort_order' => 'integer',
            'audience_days' => 'integer',
            'starts_at' => 'datetime',
            'ends_at' => 'datetime',
        ];
    }
}
