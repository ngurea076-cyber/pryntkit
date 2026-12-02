<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class Entitlement extends Model
{
    use HasUuids;

    public $timestamps = false;

    protected $fillable = ['user_id', 'template_id', 'source', 'order_item_id', 'starts_at', 'expires_at'];

    protected function casts(): array
    {
        return [
            'starts_at' => 'datetime',
            'expires_at' => 'datetime',
            'created_at' => 'datetime',
        ];
    }
}
