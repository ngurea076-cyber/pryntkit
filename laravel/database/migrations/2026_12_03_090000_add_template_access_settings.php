<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('templates', function (Blueprint $table) {
            $table->boolean('allow_guest_download')->default(false)->after('is_private');
            $table->unsignedSmallInteger('access_days')->default(7)->after('allow_guest_download');
        });
    }

    public function down(): void
    {
        Schema::table('templates', function (Blueprint $table) {
            $table->dropColumn(['allow_guest_download', 'access_days']);
        });
    }
};
