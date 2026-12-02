<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Payment extends Model
{
    use HasUuids;

    public function order(): BelongsTo
    {
        return $this->belongsTo(Order::class);
    }

    protected $fillable = ['order_id', 'provider', 'reference', 'status', 'amount_cents', 'currency', 'authorization_url', 'access_code', 'provider_tx_id', 'channel', 'fees_cents', 'paid_at', 'verified_at', 'failure_reason'];

    protected function casts(): array
    {
        return [
            'amount_cents' => 'integer',
            'fees_cents' => 'integer',
            'paid_at' => 'datetime',
            'verified_at' => 'datetime',
        ];
    }
}
