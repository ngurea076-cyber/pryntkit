<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class ContactMessage extends Model
{
    use HasUuids;

    public $timestamps = false;

    protected $fillable = ['user_id', 'name', 'email', 'phone', 'topic', 'message', 'status', 'ip_address', 'attachment_path'];

    protected function casts(): array
    {
        return [
            'created_at' => 'datetime',
        ];
    }
}
