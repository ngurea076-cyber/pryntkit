<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('event_campaigns', function (Blueprint $table) {
            // LINK = anyone with the link can make a poster; INVITE = only listed emails.
            $table->string('access_mode')->default('LINK')->after('status');
            // Lower-cased allow-list, used only when access_mode = INVITE.
            $table->json('invited_emails')->nullable()->after('access_mode');
        });
    }

    public function down(): void
    {
        Schema::table('event_campaigns', function (Blueprint $table) {
            $table->dropColumn(['access_mode', 'invited_emails']);
        });
    }
};
