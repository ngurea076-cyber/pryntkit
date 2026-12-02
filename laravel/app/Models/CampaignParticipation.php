<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class CampaignParticipation extends Model
{
    use HasUuids;

    protected $fillable = ['campaign_id', 'name', 'email', 'values', 'token', 'status', 'finalized_at'];

    protected function casts(): array
    {
        return [
            'values' => 'array',
            'finalized_at' => 'datetime',
        ];
    }

    public function campaign(): BelongsTo
    {
        return $this->belongsTo(EventCampaign::class, 'campaign_id');
    }
}
