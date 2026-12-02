<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('users', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('name');
            $table->string('email')->unique();
            $table->timestamp('email_verified_at')->nullable();
            // Nullable: Google-only accounts have no local password.
            $table->string('password')->nullable();

            $table->string('image')->nullable();
            // Socialite: the provider account id for Google sign-in.
            $table->string('google_id')->nullable()->unique();

            // Admin roles: comma-separated list, e.g. "customer" or "print_manager,support_agent".
            $table->string('role')->default('customer')->index();
            $table->boolean('banned')->default(false);
            $table->string('ban_reason')->nullable();
            $table->timestamp('ban_expires')->nullable();

            // Application profile.
            $table->string('phone')->nullable();
            // "personal" (design & download) or "creator" (adds event poster campaigns).
            $table->string('account_type')->default('personal');
            // Privacy: when false, template views are not recorded.
            $table->boolean('recently_viewed_enabled')->default(true);

            $table->rememberToken();
            $table->timestamps();
        });

        Schema::create('password_reset_tokens', function (Blueprint $table) {
            $table->string('email')->primary();
            $table->string('token');
            $table->timestamp('created_at')->nullable();
        });

        Schema::create('sessions', function (Blueprint $table) {
            $table->string('id')->primary();
            $table->uuid('user_id')->nullable()->index();
            $table->string('ip_address', 45)->nullable();
            $table->text('user_agent')->nullable();
            $table->longText('payload');
            $table->integer('last_activity')->index();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('users');
        Schema::dropIfExists('password_reset_tokens');
        Schema::dropIfExists('sessions');
    }
};
