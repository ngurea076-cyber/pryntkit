<?php

namespace Database\Factories;

use App\Models\Category;
use App\Models\Template;
use App\Models\TemplateVersion;
use Illuminate\Database\Eloquent\Factories\Factory;
use Illuminate\Support\Str;

/** @extends Factory<Template> */
class TemplateFactory extends Factory
{
    protected $model = Template::class;

    public function definition(): array
    {
        $title = fake()->unique()->words(3, true);
        $access = fake()->randomElement(['FREE', 'FREE', 'PREMIUM']);

        return [
            'slug' => Str::slug($title).'-'.fake()->unique()->numberBetween(1, 99999),
            'title' => Str::title($title),
            'description' => fake()->sentence(12),
            'category_id' => Category::factory(),
            'status' => 'DRAFT',
            'access' => $access,
            'price_cents' => $access === 'PREMIUM' ? fake()->numberBetween(5, 50) * 10000 : 0,
            'currency' => 'KES',
            'width' => 210,
            'height' => 297,
            'unit' => 'MM',
            'size_label' => fake()->randomElement(['A4', 'A3', 'A5', 'Business card', 'Instagram post']),
            'orientation' => fake()->randomElement(['PORTRAIT', 'LANDSCAPE', 'SQUARE']),
            'page_count' => 1,
            'tags' => fake()->randomElements(['wedding', 'business', 'event', 'sale', 'modern', 'bold'], 2),
            'preview_url' => '/placeholder.svg',
            'is_featured' => false,
            'view_count' => 0,
            'is_private' => false,
        ];
    }

    /** Published with a current immutable version (ready to browse and use). */
    public function published(): static
    {
        return $this->state(fn () => [
            'status' => 'PUBLISHED',
            'published_at' => now(),
        ])->afterCreating(function (Template $template) {
            $document = ['width' => 210, 'height' => 297, 'elements' => []];
            $fields = [['key' => 'title', 'label' => 'Title', 'type' => 'text', 'default' => 'Your text']];
            $version = TemplateVersion::create([
                'template_id' => $template->id,
                'version' => 1,
                'document' => $document,
                'fields' => $fields,
                'content_hash' => hash('sha256', json_encode([$document, $fields])),
            ]);
            $template->forceFill(['current_version_id' => $version->id])->save();
        });
    }

    public function featured(): static
    {
        return $this->state(fn () => ['is_featured' => true, 'featured_rank' => fake()->numberBetween(1, 8)]);
    }

    public function premium(int $priceCents = 150000): static
    {
        return $this->state(fn () => ['access' => 'PREMIUM', 'price_cents' => $priceCents]);
    }
}
