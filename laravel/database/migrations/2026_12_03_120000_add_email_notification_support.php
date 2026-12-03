<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->boolean('marketing_opt_in')->default(false);
        });

        Schema::table('entitlements', function (Blueprint $table) {
            $table->timestamp('expiry_reminder_sent_at')->nullable();
        });

        Schema::table('campaigns', function (Blueprint $table) {
            $table->timestamp('promotion_email_sent_at')->nullable();
        });

        Schema::create('password_reset_otps', function (Blueprint $table) {
            $table->string('email')->primary();
            $table->string('token_hash');
            $table->unsignedTinyInteger('attempts')->default(0);
            $table->timestamp('expires_at');
            $table->timestamp('created_at')->useCurrent();
            $table->index('expires_at');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('password_reset_otps');
        Schema::table('campaigns', fn (Blueprint $table) => $table->dropColumn('promotion_email_sent_at'));
        Schema::table('entitlements', fn (Blueprint $table) => $table->dropColumn('expiry_reminder_sent_at'));
        Schema::table('users', fn (Blueprint $table) => $table->dropColumn('marketing_opt_in'));
    }
};
