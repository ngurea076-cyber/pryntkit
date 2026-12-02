<?php

namespace App\Models;

use App\Support\Permissions;
use Illuminate\Contracts\Auth\MustVerifyEmail;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Laravel\Sanctum\HasApiTokens;

class User extends Authenticatable implements MustVerifyEmail
{
    use HasApiTokens, HasFactory, HasUuids, Notifiable;

    protected $fillable = [
        'name',
        'email',
        'password',
        'image',
        'google_id',
        'role',
        'phone',
        'account_type',
        'recently_viewed_enabled',
    ];

    protected $hidden = [
        'password',
        'remember_token',
        'google_id',
    ];

    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'ban_expires' => 'datetime',
            'password' => 'hashed',
            'banned' => 'boolean',
            'recently_viewed_enabled' => 'boolean',
        ];
    }

    // ── Roles & permissions ───────────────────────────────────────

    /** @return string[] */
    public function roles(): array
    {
        return Permissions::parseRoles($this->role);
    }

    public function isStaff(): bool
    {
        return Permissions::isStaff($this->role);
    }

    /** @param array<string, string[]> $request */
    public function hasPermission(array $request): bool
    {
        return Permissions::hasPermission($this->role, $request);
    }

    // ── Account type ──────────────────────────────────────────────

    public function isCreator(): bool
    {
        return $this->account_type === 'creator';
    }

    /** Creators and all staff may use the event poster features. */
    public function canUseEventFeatures(): bool
    {
        return $this->isCreator() || $this->isStaff();
    }

    // ── Relationships ─────────────────────────────────────────────

    public function designs(): HasMany
    {
        return $this->hasMany(Design::class);
    }

    public function orders(): HasMany
    {
        return $this->hasMany(Order::class);
    }

    public function entitlements(): HasMany
    {
        return $this->hasMany(Entitlement::class);
    }

    public function favorites(): HasMany
    {
        return $this->hasMany(Favorite::class);
    }

    public function uploads(): HasMany
    {
        return $this->hasMany(Upload::class);
    }

    public function designFolders(): HasMany
    {
        return $this->hasMany(DesignFolder::class);
    }
}
