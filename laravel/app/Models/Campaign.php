<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class Campaign extends Model
{
    use HasUuids;

    protected $fillable = ['name', 'description', 'code', 'type', 'value', 'scope', 'template_ids', 'category_ids', 'bundle_ids', 'min_subtotal_cents', 'starts_at', 'ends_at', 'max_redemptions', 'per_customer_limit', 'budget_cents', 'first_purchase_only', 'show_on_site', 'status', 'promotion_email_sent_at'];

    protected function casts(): array
    {
        return [
            'template_ids' => 'array',
            'category_ids' => 'array',
            'bundle_ids' => 'array',
            'value' => 'integer',
            'min_subtotal_cents' => 'integer',
            'starts_at' => 'datetime',
            'ends_at' => 'datetime',
            'first_purchase_only' => 'boolean',
            'show_on_site' => 'boolean',
            'max_redemptions' => 'integer',
            'per_customer_limit' => 'integer',
            'budget_cents' => 'integer',
            'promotion_email_sent_at' => 'datetime',
        ];
    }

    /** Short description shown to customers, e.g. "10% off" or "KSh 200 off". */
    public function label(): string
    {
        return $this->type === 'PERCENT' ? $this->value.'% off' : 'KSh '.number_format($this->value / 100).' off';
    }
}
