<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Customer uploads (photos, logos) — re-encoded on upload, stored privately.
        Schema::create('uploads', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('user_id');
            $table->string('key')->unique();
            $table->string('thumb_key')->unique();
            $table->string('mime_type');
            $table->integer('width');
            $table->integer('height');
            $table->integer('bytes');
            $table->timestamp('created_at')->useCurrent();
            $table->foreign('user_id')->references('id')->on('users')->cascadeOnDelete();

            $table->index(['user_id', 'created_at']);
        });

        // Staff artwork used inside templates (public by design).
        Schema::create('template_assets', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('name');
            $table->string('key')->unique();
            $table->string('thumb_key')->unique();
            $table->string('mime_type');
            $table->integer('width');
            $table->integer('height');
            $table->integer('bytes');
            $table->uuid('uploaded_by_id')->nullable();
            // Set for an organizer's own artwork; null = the staff library.
            $table->uuid('owner_id')->nullable();
            $table->timestamp('created_at')->useCurrent();

            $table->foreign('uploaded_by_id')->references('id')->on('users')->nullOnDelete();
            $table->foreign('owner_id')->references('id')->on('users')->cascadeOnDelete();

            $table->index('created_at');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('template_assets');
        Schema::dropIfExists('uploads');
    }
};
