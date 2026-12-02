<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class CampaignRedemption extends Model
{
    use HasUuids;

    public $timestamps = false;

    protected $fillable = ['campaign_id', 'order_id', 'user_id', 'discount_cents'];

    protected function casts(): array
    {
        return [
            'discount_cents' => 'integer',
            'created_at' => 'datetime',
        ];
    }
}
