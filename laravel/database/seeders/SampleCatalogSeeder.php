<?php

namespace Database\Seeders;

use App\Models\Campaign;
use App\Models\Category;
use App\Models\Template;
use App\Models\TemplateBundle;
use App\Models\TemplateVersion;
use App\Support\DesignSchema;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use RuntimeException;

/**
 * The original development sample catalog (9 categories, 19 editable templates, 2 bundles,
 * a launch offer). Data comes from database/seeders/data, exported from prisma/seed by
 * scripts/export-seed-catalog.ts. Idempotent: upserts by slug and only adds a template
 * version when the design actually changes. Refuses to run in production.
 */
class SampleCatalogSeeder extends Seeder
{
    public function run(): void
    {
        if (app()->isProduction()) {
            throw new RuntimeException('The sample catalog seed must not be run in production.');
        }

        $data = json_decode(file_get_contents(__DIR__.'/data/catalog.json'), true, flags: JSON_THROW_ON_ERROR);

        $categoryIds = [];
        foreach ($data['categories'] as $i => $c) {
            $categoryIds[$c['slug']] = Category::query()->updateOrCreate(
                ['slug' => $c['slug']],
                ['name' => $c['name'], 'description' => $c['description'], 'sort_order' => $i, 'is_active' => true],
            )->id;
        }

        $newVersions = 0;
        foreach ($data['templates'] as $i => $t) {
            if ($issues = [...DesignSchema::documentIssues($t['document']), ...DesignSchema::fieldIssues($t['fields'])]) {
                throw new RuntimeException("{$t['slug']}: ".json_encode($issues));
            }
            $existing = Template::query()->where('slug', $t['slug'])->first();
            $template = Template::query()->updateOrCreate(['slug' => $t['slug']], [
                'title' => $t['title'],
                'description' => $t['description'],
                'category_id' => $categoryIds[$t['category']] ?? throw new RuntimeException("Unknown category {$t['category']}"),
                'status' => 'PUBLISHED',
                'access' => $t['priceKes'] > 0 ? 'PREMIUM' : 'FREE',
                'price_cents' => $t['priceKes'] * 100,
                'currency' => 'KES',
                'width' => $t['width'],
                'height' => $t['height'],
                'unit' => $t['unit'],
                'size_label' => $t['sizeLabel'],
                'orientation' => $t['orientation'],
                'page_count' => count($t['document']['pages']),
                'tags' => $t['tags'],
                'preview_url' => $existing?->preview_url ?? '/placeholder.svg',   // replaced below once the version exists
                'is_featured' => $t['featuredRank'] !== null,
                'featured_rank' => $t['featuredRank'],
                // Stagger publish dates so "Newest" ordering is meaningful.
                'published_at' => $existing?->published_at ?? now()->subHours($i * 36),
            ]);

            $hash = DesignSchema::contentHash($t['document'], $t['fields']);
            $version = TemplateVersion::query()->where('template_id', $template->id)->where('content_hash', $hash)->first();
            if (! $version) {
                $version = TemplateVersion::query()->create([
                    'template_id' => $template->id,
                    'version' => (int) TemplateVersion::query()->where('template_id', $template->id)->max('version') + 1,
                    'document' => $t['document'],
                    'fields' => $t['fields'],
                    'content_hash' => $hash,
                ]);
                $newVersions++;
            }

            Storage::disk('local')->put("previews/{$template->id}.jpg", file_get_contents(__DIR__."/data/previews/{$t['slug']}.jpg"));
            $template->forceFill([
                'current_version_id' => $version->id,
                'preview_url' => "/api/templates/{$template->slug}/preview.jpg?v={$version->version}",
            ])->save();
        }

        foreach ($data['bundles'] as $b) {
            $bundle = TemplateBundle::query()->updateOrCreate(['slug' => $b['slug']], [
                'title' => $b['title'], 'description' => $b['description'],
                'price_cents' => $b['priceCents'], 'access_days' => $b['accessDays'], 'status' => 'PUBLISHED',
            ]);
            $ids = Template::query()->whereIn('slug', $b['templates'])->pluck('id', 'slug');
            DB::table('template_bundle_items')->where('bundle_id', $bundle->id)->delete();
            foreach ($b['templates'] as $position => $slug) {
                DB::table('template_bundle_items')->insert(['bundle_id' => $bundle->id, 'template_id' => $ids[$slug], 'position' => $position]);
            }
        }

        $c = $data['campaign'];
        if (! Campaign::query()->where('name', $c['name'])->exists()) {
            Campaign::query()->create([
                'name' => $c['name'], 'description' => $c['description'], 'type' => $c['type'], 'value' => $c['value'],
                'starts_at' => now(), 'ends_at' => now()->addDays($c['days']),
                'per_customer_limit' => $c['perCustomerLimit'], 'status' => 'ACTIVE',
                'scope' => 'ALL', 'template_ids' => [], 'category_ids' => [], 'bundle_ids' => [],
            ]);
        }

        $this->command?->info(sprintf('Seeded %d categories and %d templates (%d new versions).', count($data['categories']), count($data['templates']), $newVersions));
    }
}
