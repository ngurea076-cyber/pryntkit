<?php

namespace Database\Seeders;

use App\Models\BlogPost;
use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Str;

class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        // ── Admin + demo users ────────────────────────────────────
        User::query()->updateOrCreate(
            ['email' => 'admin@pryntkit.com'],
            [
                'name' => 'PryntKit Admin',
                'password' => 'ChangeMe!2026',
                'role' => 'super_admin',
                'account_type' => 'creator',
                'email_verified_at' => now(),
            ],
        );

        User::query()->updateOrCreate(
            ['email' => 'demo@pryntkit.com'],
            ['name' => 'Demo Customer', 'password' => 'password123', 'email_verified_at' => now()],
        );

        // ── Sample catalog (the original templates, bundles and launch offer) ──
        $this->call(SampleCatalogSeeder::class);

        // ── Blog ──────────────────────────────────────────────────
        if (BlogPost::query()->count() === 0) {
            foreach ([
                ['How to design a poster that gets noticed', 'Design tips', 'Tips'],
                ['Printing in Kenya: a simple guide to sizes and paper', 'Everything you need to know', 'Printing'],
                ['5 free templates every small business should use', 'Start here', 'Business'],
                ['From idea to print in three easy steps', 'The PryntKit way', 'Guides'],
            ] as $i => [$title, $excerpt, $cat]) {
                BlogPost::query()->create([
                    'slug' => Str::slug($title),
                    'title' => $title,
                    'excerpt' => $excerpt,
                    'category' => $cat,
                    'body' => "## {$title}\n\nThis is a sample article body. Replace it with your own content in the admin panel.\n\nPryntKit makes design and printing simple for everyone in Kenya.",
                    'status' => 'PUBLISHED',
                    'published_at' => now()->subDays($i * 2),
                ]);
            }
        }
    }
}
