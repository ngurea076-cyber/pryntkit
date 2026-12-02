<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('template_bundles', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('slug')->unique();
            $table->string('title');
            $table->text('description');
            $table->string('cover_url')->nullable();
            $table->integer('price_cents');
            $table->integer('access_days')->default(7);
            $table->string('status')->default('DRAFT');   // DRAFT | PUBLISHED | ARCHIVED
            $table->timestamps();

            $table->index('status');
        });

        Schema::create('template_bundle_items', function (Blueprint $table) {
            $table->uuid('bundle_id');
            $table->uuid('template_id');
            $table->integer('position')->default(0);
            $table->foreign('bundle_id')->references('id')->on('template_bundles')->cascadeOnDelete();
            $table->foreign('template_id')->references('id')->on('templates')->restrictOnDelete();

            $table->primary(['bundle_id', 'template_id']);
        });

        Schema::create('orders', function (Blueprint $table) {
            $table->uuid('id')->primary();
            // Restrict: financial records must outlive account deletion (anonymise instead).
            $table->uuid('user_id');
            $table->foreign('user_id')->references('id')->on('users')->restrictOnDelete();
            $table->string('kind');                        // DIGITAL | BUNDLE | CAMPAIGN_CAPACITY
            $table->string('status')->default('PENDING');  // PENDING | PAID | FAILED | CANCELLED | REFUNDED
            $table->string('currency')->default('KES');
            $table->integer('subtotal_cents');
            $table->integer('discount_cents')->default(0);
            $table->integer('total_cents');
            // App-enforced reference to campaigns (table created later).
            $table->uuid('campaign_id')->nullable();
            $table->string('coupon_code')->nullable();
            $table->timestamp('paid_at')->nullable();
            $table->timestamps();

            $table->index(['user_id', 'created_at']);
            $table->index(['status', 'created_at']);
        });

        Schema::create('order_items', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('order_id');
            $table->uuid('template_id')->nullable();
            $table->uuid('bundle_id')->nullable();
            $table->string('description');                 // snapshot of what was bought
            $table->integer('unit_price_cents');
            $table->integer('quantity')->default(1);
            $table->integer('total_cents');
            $table->integer('access_days');
            // App-enforced reference to event_campaigns (table created later).
            $table->uuid('event_campaign_id')->nullable();
            $table->integer('capacity_units')->nullable();

            $table->foreign('order_id')->references('id')->on('orders')->cascadeOnDelete();
            $table->foreign('template_id')->references('id')->on('templates')->restrictOnDelete();
            $table->foreign('bundle_id')->references('id')->on('template_bundles')->restrictOnDelete();

            $table->index('order_id');
        });

        Schema::create('payments', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('order_id');
            $table->foreign('order_id')->references('id')->on('orders')->restrictOnDelete();
            $table->string('provider')->default('paystack');
            $table->string('reference')->unique();         // our reference sent to Paystack
            $table->string('status')->default('INITIALIZED'); // INITIALIZED | SUCCESS | FAILED | ABANDONED
            $table->integer('amount_cents');
            $table->string('currency')->default('KES');
            $table->string('authorization_url')->nullable();
            $table->string('access_code')->nullable();
            $table->string('provider_tx_id')->nullable()->unique();
            $table->string('channel')->nullable();
            $table->integer('fees_cents')->nullable();
            $table->timestamp('paid_at')->nullable();
            $table->timestamp('verified_at')->nullable();
            $table->string('failure_reason')->nullable();
            $table->timestamps();

            $table->index('order_id');
            $table->index(['status', 'created_at']);
        });

        Schema::create('payment_events', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('provider');
            $table->string('event_type');
            $table->string('reference')->nullable();
            $table->string('payload_hash')->unique();      // idempotency: duplicate deliveries ignored
            $table->boolean('signature_valid');
            $table->json('payload');
            $table->timestamp('processed_at')->nullable();
            $table->string('error')->nullable();
            $table->timestamp('created_at')->useCurrent();

            $table->index('reference');
        });

        Schema::create('entitlements', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('user_id');
            $table->uuid('template_id');
            $table->string('source');                      // PURCHASE | BUNDLE | ADMIN_GRANT
            $table->uuid('order_item_id')->nullable();
            $table->timestamp('starts_at');
            $table->timestamp('expires_at');
            $table->timestamp('created_at')->useCurrent();

            $table->foreign('user_id')->references('id')->on('users')->cascadeOnDelete();
            $table->foreign('template_id')->references('id')->on('templates')->restrictOnDelete();
            $table->foreign('order_item_id')->references('id')->on('order_items')->restrictOnDelete();

            // One grant per template per order item (guards against duplicate webhooks).
            $table->unique(['order_item_id', 'template_id']);
            $table->index(['user_id', 'template_id', 'expires_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('entitlements');
        Schema::dropIfExists('payment_events');
        Schema::dropIfExists('payments');
        Schema::dropIfExists('order_items');
        Schema::dropIfExists('orders');
        Schema::dropIfExists('template_bundle_items');
        Schema::dropIfExists('template_bundles');
    }
};
