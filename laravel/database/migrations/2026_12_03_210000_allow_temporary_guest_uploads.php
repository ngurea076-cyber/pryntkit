<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('uploads', function (Blueprint $table) {
            $table->uuid('user_id')->nullable()->change();
            $table->timestamp('guest_expires_at')->nullable()->after('bytes');
        });
    }

    public function down(): void
    {
        DB::table('uploads')->whereNull('user_id')->delete();
        Schema::table('uploads', function (Blueprint $table) {
            $table->dropColumn('guest_expires_at');
            $table->uuid('user_id')->nullable(false)->change();
        });
    }
};
