<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('site_banners', function (Blueprint $table) {
            $table->string('action_type')->default('BUTTON');
            $table->string('coupon_code')->nullable();
            $table->string('audience')->default('ALL_USERS');
            $table->unsignedSmallInteger('audience_days')->default(14);
        });
    }

    public function down(): void
    {
        Schema::table('site_banners', function (Blueprint $table) {
            $table->dropColumn(['action_type', 'coupon_code', 'audience', 'audience_days']);
        });
    }
};
