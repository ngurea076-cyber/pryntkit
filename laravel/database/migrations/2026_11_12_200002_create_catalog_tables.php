<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('categories', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('slug')->unique();
            $table->string('name');
            $table->string('description')->nullable();
            $table->integer('sort_order')->default(0);
            $table->boolean('is_active')->default(true);
            $table->timestamps();

            $table->index(['is_active', 'sort_order']);
        });

        Schema::create('templates', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('slug')->unique();
            $table->string('title');
            $table->text('description');
            $table->uuid('category_id');
            $table->foreign('category_id')->references('id')->on('categories')->restrictOnDelete();

            $table->string('status')->default('DRAFT');   // DRAFT | PUBLISHED | ARCHIVED
            $table->string('access')->default('FREE');     // FREE | PREMIUM
            $table->integer('price_cents')->default(0);    // KES minor units; 0 for FREE
            $table->string('currency')->default('KES');

            $table->decimal('width', 10, 2);
            $table->decimal('height', 10, 2);
            $table->string('unit')->default('MM');         // MM | PX
            $table->string('size_label');
            $table->string('orientation');                 // PORTRAIT | LANDSCAPE | SQUARE
            $table->integer('page_count')->default(1);
            $table->json('tags');

            $table->string('preview_url');
            $table->string('thumbnail_key')->nullable();
            $table->json('draft_document')->nullable();
            $table->json('draft_fields')->nullable();
            $table->timestamp('draft_updated_at')->nullable();
            // App-enforced reference to the live template_versions row (no FK: avoids a cycle).
            $table->uuid('current_version_id')->nullable()->unique();

            $table->boolean('is_featured')->default(false);
            $table->integer('featured_rank')->nullable();
            $table->integer('view_count')->default(0);

            $table->boolean('is_private')->default(false);
            // Event organizer's private template (usable only in their campaigns).
            $table->uuid('owner_id')->nullable();
            $table->foreign('owner_id')->references('id')->on('users')->restrictOnDelete();

            $table->timestamp('published_at')->nullable();
            $table->timestamps();

            $table->index(['status', 'published_at']);
            $table->index(['category_id', 'status']);
            $table->index(['status', 'is_featured', 'featured_rank']);
            $table->index('size_label');
            $table->index('owner_id');
        });

        Schema::create('template_versions', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('template_id');
            $table->foreign('template_id')->references('id')->on('templates')->cascadeOnDelete();
            $table->integer('version');
            $table->json('document');
            $table->json('fields');
            $table->string('content_hash');     // SHA-256 of document+fields
            $table->timestamp('created_at')->useCurrent();

            $table->unique(['template_id', 'version']);
            $table->index(['template_id', 'content_hash']);
        });

        Schema::create('template_slug_redirects', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('slug')->unique();
            $table->uuid('template_id');
            $table->foreign('template_id')->references('id')->on('templates')->cascadeOnDelete();
            $table->timestamp('created_at')->useCurrent();

            $table->index('template_id');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('template_slug_redirects');
        Schema::dropIfExists('template_versions');
        Schema::dropIfExists('templates');
        Schema::dropIfExists('categories');
    }
};
