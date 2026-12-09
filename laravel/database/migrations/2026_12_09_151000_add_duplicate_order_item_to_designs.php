<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('designs', function (Blueprint $table) {
            $table->uuid('duplicate_order_item_id')->nullable()->unique();
            $table->foreign('duplicate_order_item_id')->references('id')->on('order_items')->restrictOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('designs', function (Blueprint $table) {
            $table->dropForeign(['duplicate_order_item_id']);
            $table->dropUnique(['duplicate_order_item_id']);
            $table->dropColumn('duplicate_order_item_id');
        });
    }
};
