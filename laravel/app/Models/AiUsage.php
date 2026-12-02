<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class AiUsage extends Model
{
    use HasUuids;

    protected $table = 'ai_usage';

    public $timestamps = false;

    protected $fillable = ['user_id', 'purpose', 'model', 'prompt_tokens', 'completion_tokens', 'cost_usd', 'success'];

    protected function casts(): array
    {
        return [
            'prompt_tokens' => 'integer',
            'completion_tokens' => 'integer',
            'success' => 'boolean',
            'created_at' => 'datetime',
        ];
    }
}
