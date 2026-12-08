<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('contact_messages', function (Blueprint $table) {
            $table->string('attachment_path')->nullable();
        });

        Schema::create('print_orders', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('user_id');
            $table->foreign('user_id')->references('id')->on('users')->restrictOnDelete();
            $table->string('reference')->unique();
            $table->string('design_title')->nullable();
            $table->string('print_size');
            $table->unsignedInteger('quantity')->default(1);
            $table->text('instructions')->nullable();
            $table->string('status')->default('REQUESTED');
            $table->unsignedInteger('quote_cents')->nullable();
            $table->text('staff_note')->nullable();
            $table->timestamps();

            $table->index(['user_id', 'created_at']);
            $table->index(['status', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('print_orders');
        Schema::table('contact_messages', function (Blueprint $table) {
            $table->dropColumn('attachment_path');
        });
    }
};
