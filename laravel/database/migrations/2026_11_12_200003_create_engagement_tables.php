<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('favorites', function (Blueprint $table) {
            $table->uuid('user_id');
            $table->uuid('template_id');
            $table->timestamp('created_at')->useCurrent();
            $table->foreign('user_id')->references('id')->on('users')->cascadeOnDelete();
            $table->foreign('template_id')->references('id')->on('templates')->cascadeOnDelete();

            $table->primary(['user_id', 'template_id']);
            $table->index(['user_id', 'created_at']);
        });

        Schema::create('recently_viewed_templates', function (Blueprint $table) {
            $table->uuid('user_id');
            $table->uuid('template_id');
            $table->timestamp('last_viewed_at')->useCurrent();
            $table->integer('view_count')->default(1);
            $table->foreign('user_id')->references('id')->on('users')->cascadeOnDelete();
            $table->foreign('template_id')->references('id')->on('templates')->cascadeOnDelete();

            $table->primary(['user_id', 'template_id']);
            $table->index(['user_id', 'last_viewed_at']);
        });

        Schema::create('template_collections', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('user_id');
            $table->string('name');
            $table->string('description')->nullable();
            $table->timestamps();
            $table->foreign('user_id')->references('id')->on('users')->cascadeOnDelete();

            $table->unique(['user_id', 'name']);
            $table->index(['user_id', 'updated_at']);
        });

        Schema::create('template_collection_items', function (Blueprint $table) {
            $table->uuid('collection_id');
            $table->uuid('template_id');
            $table->timestamp('added_at')->useCurrent();
            $table->foreign('collection_id')->references('id')->on('template_collections')->cascadeOnDelete();
            $table->foreign('template_id')->references('id')->on('templates')->cascadeOnDelete();

            $table->primary(['collection_id', 'template_id']);
            $table->index('template_id');
        });

        Schema::create('contact_messages', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('user_id')->nullable();
            $table->foreign('user_id')->references('id')->on('users')->nullOnDelete();
            $table->string('name');
            $table->string('email');
            $table->string('phone')->nullable();
            $table->string('topic');
            $table->text('message');
            $table->string('status')->default('NEW');   // NEW | READ | ARCHIVED
            $table->string('ip_address')->nullable();
            $table->timestamp('created_at')->useCurrent();

            $table->index(['status', 'created_at']);
            $table->index(['ip_address', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('contact_messages');
        Schema::dropIfExists('template_collection_items');
        Schema::dropIfExists('template_collections');
        Schema::dropIfExists('recently_viewed_templates');
        Schema::dropIfExists('favorites');
    }
};
