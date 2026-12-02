<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // An organizer (creator) runs a campaign on a published template; attendees personalise it.
        Schema::create('event_campaigns', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('owner_id');
            $table->uuid('template_id');
            $table->uuid('template_version_id');
            $table->string('slug')->unique();
            $table->string('title');
            $table->string('description')->nullable();
            $table->string('status')->default('DRAFT');     // DRAFT | ACTIVE | PAUSED | ENDED
            // null = unlimited; otherwise the number of posters that may be finalised.
            $table->integer('capacity')->nullable();
            $table->integer('used')->default(0);
            // Per-field rules: which fields attendees may edit and any locked defaults.
            $table->json('field_policy')->nullable();
            $table->timestamp('starts_at')->nullable();
            $table->timestamp('ends_at')->nullable();
            $table->timestamps();

            $table->foreign('owner_id')->references('id')->on('users')->restrictOnDelete();
            $table->foreign('template_id')->references('id')->on('templates')->restrictOnDelete();
            $table->index(['owner_id', 'status']);
        });

        Schema::create('campaign_participations', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('campaign_id');
            $table->string('name')->nullable();
            $table->string('email')->nullable();
            $table->json('values');
            // Random token so an anonymous attendee can keep editing their own poster.
            $table->string('token');
            $table->string('status')->default('DRAFT');      // DRAFT | FINALIZED
            $table->timestamp('finalized_at')->nullable();
            $table->timestamps();

            $table->foreign('campaign_id')->references('id')->on('event_campaigns')->cascadeOnDelete();
            $table->index(['campaign_id', 'status']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('campaign_participations');
        Schema::dropIfExists('event_campaigns');
    }
};
