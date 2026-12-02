<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('design_folders', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('user_id');
            $table->string('name');
            $table->timestamps();
            $table->foreign('user_id')->references('id')->on('users')->cascadeOnDelete();

            $table->unique(['user_id', 'name']);
        });

        Schema::create('designs', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('user_id');
            $table->uuid('template_id');
            $table->uuid('template_version_id');
            $table->uuid('folder_id')->nullable();
            $table->string('title');
            $table->json('values');
            // Optimistic concurrency: every save must send the revision it was based on.
            $table->integer('revision')->default(1);
            $table->timestamps();

            $table->foreign('user_id')->references('id')->on('users')->cascadeOnDelete();
            $table->foreign('template_id')->references('id')->on('templates')->restrictOnDelete();
            $table->foreign('template_version_id')->references('id')->on('template_versions')->restrictOnDelete();
            $table->foreign('folder_id')->references('id')->on('design_folders')->nullOnDelete();

            $table->index(['user_id', 'updated_at']);
            $table->index('folder_id');
        });

        Schema::create('design_revisions', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('design_id');
            $table->integer('revision');
            $table->json('values');
            $table->timestamp('created_at')->useCurrent();
            $table->foreign('design_id')->references('id')->on('designs')->cascadeOnDelete();

            $table->unique(['design_id', 'revision']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('design_revisions');
        Schema::dropIfExists('designs');
        Schema::dropIfExists('design_folders');
    }
};
