<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class PrintOrder extends Model
{
    use HasUuids;

    protected $fillable = [
        'user_id', 'reference', 'design_title', 'print_size', 'quantity', 'instructions',
        'status', 'quote_cents', 'staff_note', 'attachment_path',
    ];

    protected function casts(): array
    {
        return [
            'quantity' => 'integer',
            'quote_cents' => 'integer',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
