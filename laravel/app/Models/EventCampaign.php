<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class EventCampaign extends Model
{
    use HasUuids;

    protected $fillable = [
        'owner_id', 'template_id', 'template_version_id', 'slug', 'title', 'description',
        'status', 'access_mode', 'invited_emails', 'capacity', 'used', 'field_policy', 'starts_at', 'ends_at',
    ];

    protected function casts(): array
    {
        return [
            'field_policy' => 'array',
            'invited_emails' => 'array',
            'capacity' => 'integer',
            'used' => 'integer',
            'starts_at' => 'datetime',
            'ends_at' => 'datetime',
        ];
    }

    /** INVITE mode: is this email on the allow-list? */
    public function emailAllowed(?string $email): bool
    {
        if ($this->access_mode !== 'INVITE') {
            return true;   // LINK mode: anyone with the link is allowed
        }
        if (! $email) {
            return false;
        }

        return in_array(mb_strtolower($email), array_map('mb_strtolower', $this->invited_emails ?? []), true);
    }

    public function template(): BelongsTo
    {
        return $this->belongsTo(Template::class);
    }

    public function templateVersion(): BelongsTo
    {
        return $this->belongsTo(TemplateVersion::class);
    }

    public function participations(): HasMany
    {
        return $this->hasMany(CampaignParticipation::class, 'campaign_id');
    }

    public function isLive(): bool
    {
        $now = now();

        return $this->status === 'ACTIVE'
            && (! $this->starts_at || $this->starts_at <= $now)
            && (! $this->ends_at || $this->ends_at >= $now);
    }

    public function hasCapacity(): bool
    {
        return $this->capacity === null || $this->used < $this->capacity;
    }
}
