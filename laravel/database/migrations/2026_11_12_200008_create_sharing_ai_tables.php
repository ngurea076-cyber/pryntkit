<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Private template shared by email invitation only.
        Schema::create('template_shares', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('template_id');
            $table->string('email');                       // lower-cased invited address
            $table->string('permission')->default('USE');  // VIEW | USE
            $table->uuid('invited_by_id')->nullable();
            $table->timestamp('expires_at')->nullable();
            $table->timestamp('revoked_at')->nullable();
            $table->timestamps();

            $table->foreign('template_id')->references('id')->on('templates')->cascadeOnDelete();
            $table->foreign('invited_by_id')->references('id')->on('users')->nullOnDelete();

            $table->unique(['template_id', 'email']);
            $table->index('email');
        });

        // One row per AI text-generation request (usage limits and cost logging).
        Schema::create('ai_usage', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('user_id')->nullable();
            $table->string('purpose');                     // field | builder | description
            $table->string('model');
            $table->integer('prompt_tokens')->default(0);
            $table->integer('completion_tokens')->default(0);
            $table->decimal('cost_usd', 12, 6)->nullable();
            $table->boolean('success');
            $table->timestamp('created_at')->useCurrent();
            $table->foreign('user_id')->references('id')->on('users')->nullOnDelete();

            $table->index(['user_id', 'created_at']);
            $table->index('created_at');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('ai_usage');
        Schema::dropIfExists('template_shares');
    }
};
