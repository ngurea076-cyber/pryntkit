<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('site_banner_events', function (Blueprint $table) {
            $table->id();
            $table->uuid('banner_id')->index();
            $table->string('event_type', 16);
            $table->timestamp('created_at')->useCurrent();
            $table->index(['banner_id', 'event_type']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('site_banner_events');
    }
};
