<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class DesignFolder extends Model
{
    use HasUuids;

    protected $fillable = ['user_id', 'name'];
}
