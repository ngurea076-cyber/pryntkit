<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Keyed JSON documents (print catalog, nav tools, homepage hero), validated per key in the app.
        Schema::create('site_settings', function (Blueprint $table) {
            $table->string('key')->primary();
            $table->json('value');
            $table->uuid('updated_by_id')->nullable();
            $table->timestamp('updated_at')->nullable();
        });

        Schema::create('blog_posts', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('slug')->unique();
            $table->string('title');
            $table->string('excerpt');
            $table->string('category');
            $table->string('cover_url')->nullable();
            $table->text('body');
            $table->string('status')->default('DRAFT');    // DRAFT | PUBLISHED
            $table->timestamp('published_at')->nullable();
            $table->timestamps();

            $table->index(['status', 'published_at']);
        });

        Schema::create('site_banners', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('placement');                   // ANNOUNCEMENT_BAR | HOME_PROMO | TEMPLATES_TOP
            $table->string('title');
            $table->string('body')->nullable();
            $table->string('cta_label')->nullable();
            $table->string('cta_href')->nullable();
            $table->string('background_color')->default('#171a20');
            $table->string('text_color')->default('#ffffff');
            $table->string('image_url')->nullable();
            $table->timestamp('starts_at')->nullable();
            $table->timestamp('ends_at')->nullable();
            $table->boolean('is_active')->default(true);
            $table->integer('sort_order')->default(0);
            $table->timestamps();

            $table->index(['placement', 'is_active', 'sort_order']);
        });

        Schema::create('campaigns', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('name');
            $table->string('description')->nullable();
            $table->string('code')->nullable()->unique();  // null = automatic offer
            $table->string('type');                        // PERCENT | FIXED
            $table->integer('value');                      // PERCENT: 1–90; FIXED: KES cents
            $table->string('scope')->default('ALL');       // ALL | TEMPLATES | CATEGORIES | BUNDLES
            $table->json('template_ids');
            $table->json('category_ids');
            $table->json('bundle_ids');
            $table->integer('min_subtotal_cents')->default(0);
            $table->timestamp('starts_at');
            $table->timestamp('ends_at')->nullable();
            $table->integer('max_redemptions')->nullable();
            $table->integer('per_customer_limit')->default(1);
            $table->integer('budget_cents')->nullable();
            $table->boolean('first_purchase_only')->default(false);
            $table->boolean('show_on_site')->default(true);
            $table->string('status')->default('DRAFT');    // DRAFT | ACTIVE | PAUSED | ENDED
            $table->timestamps();

            $table->index(['status', 'starts_at']);
        });

        Schema::create('campaign_redemptions', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('campaign_id');
            $table->uuid('order_id')->unique();
            $table->uuid('user_id');
            $table->integer('discount_cents');
            $table->timestamp('created_at')->useCurrent();
            $table->foreign('campaign_id')->references('id')->on('campaigns')->restrictOnDelete();

            $table->index('campaign_id');
            $table->index(['user_id', 'campaign_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('campaign_redemptions');
        Schema::dropIfExists('campaigns');
        Schema::dropIfExists('site_banners');
        Schema::dropIfExists('blog_posts');
        Schema::dropIfExists('site_settings');
    }
};
