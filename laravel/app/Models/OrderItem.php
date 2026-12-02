<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class OrderItem extends Model
{
    use HasUuids;

    public $timestamps = false;

    protected $fillable = ['order_id', 'template_id', 'bundle_id', 'description', 'unit_price_cents', 'quantity', 'total_cents', 'access_days', 'event_campaign_id', 'capacity_units'];

    protected function casts(): array
    {
        return [
            'unit_price_cents' => 'integer',
            'quantity' => 'integer',
            'total_cents' => 'integer',
            'access_days' => 'integer',
        ];
    }
}
