<?php

namespace App\Http\Controllers;

use App\Models\Category;
use App\Models\Design;
use App\Models\Template;
use App\Models\TemplateBundle;
use App\Models\TemplateSlugRedirect;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;

class CatalogController extends Controller
{
    /** Active categories with how many published templates each has. */
    public function categories(): JsonResponse
    {
        $categories = Category::query()
            ->where('is_active', true)
            ->withCount(['templates as template_count' => fn ($q) => $q->published()])
            ->orderBy('sort_order')
            ->orderBy('name')
            ->get();

        return response()->json($categories->map(fn (Category $c) => [
            'slug' => $c->slug,
            'name' => $c->name,
            'description' => $c->description,
            'templateCount' => (int) $c->template_count,
            'coverUrl' => null,
        ])->all())->header('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    }

    /** Browse published templates with filters, search, sort and pagination. */
    public function templates(Request $request): JsonResponse
    {
        $data = $request->validate([
            'category' => ['sometimes', 'string'],
            'size' => ['sometimes', 'string'],
            'access' => ['sometimes', 'string'],
            'orientation' => ['sometimes', 'string'],
            'q' => ['sometimes', 'string', 'max:120'],
            'minPrice' => ['sometimes', 'nullable', 'numeric'],
            'maxPrice' => ['sometimes', 'nullable', 'numeric'],
            'sort' => ['sometimes', 'in:featured,newest,popular,price_asc,price_desc'],
            'page' => ['sometimes', 'integer', 'min:1'],
            'perPage' => ['sometimes', 'integer', 'min:1', 'max:48'],
        ]);

        $query = Template::query()->published()->with('category:id,slug,name');

        if (! empty($data['category'])) {
            $categories = array_values(array_unique(array_filter(array_map('trim', explode(',', $data['category'])))));
            $query->whereHas('category', fn ($q) => $q->whereIn('slug', $categories));
        }
        if (! empty($data['size'])) {
            $sizes = array_values(array_unique(array_filter(array_map('trim', explode(',', $data['size'])))));
            $query->whereIn('size_label', $sizes);
        }
        if (! empty($data['access'])) {
            $query->where('access', strtoupper($data['access']));   // accepts free/premium or FREE/PREMIUM
        }
        if (! empty($data['orientation'])) {
            $orientations = array_map('strtoupper', array_values(array_unique(array_filter(array_map('trim', explode(',', $data['orientation']))))));
            $query->whereIn('orientation', $orientations);
        }
        if (isset($data['minPrice']) && $data['minPrice'] !== null && $data['minPrice'] !== '') {
            $query->where('price_cents', '>=', (int) round($data['minPrice'] * 100));
        }
        if (isset($data['maxPrice']) && $data['maxPrice'] !== null && $data['maxPrice'] !== '') {
            $query->where('price_cents', '<=', (int) round($data['maxPrice'] * 100));
        }
        if (! empty($data['q'])) {
            $term = '%'.$data['q'].'%';
            $query->where(fn ($q) => $q->where('title', 'like', $term)->orWhere('description', 'like', $term));
        }

        // Size facets for the current filter set (before pagination).
        $facets = (clone $query)->reorder()->selectRaw('size_label as value, count(*) as count')
            ->groupBy('size_label')->orderByDesc('count')->get()
            ->map(fn ($r) => ['value' => $r->value, 'count' => (int) $r->count])->all();

        match ($data['sort'] ?? 'featured') {
            'popular' => $query->orderByDesc('view_count')->orderByDesc('published_at'),
            'price_asc' => $query->orderBy('price_cents')->orderByDesc('published_at'),
            'price_desc' => $query->orderByDesc('price_cents')->orderByDesc('published_at'),
            'newest' => $query->orderByDesc('published_at'),
            default => $query->orderByDesc('is_featured')->orderByRaw('featured_rank is null, featured_rank')->orderByDesc('published_at'),
        };

        $page = $query->paginate($data['perPage'] ?? 24, ['*'], 'page', $data['page'] ?? 1);

        return response()->json([
            'data' => collect($page->items())->map(fn (Template $t) => $this->card($t))->all(),
            'facets' => ['sizes' => $facets],
            'pagination' => [
                'page' => $page->currentPage(),
                'pageSize' => $page->perPage(),
                'total' => $page->total(),
                'totalPages' => $page->lastPage(),
            ],
            'meta' => [
                'page' => $page->currentPage(),
                'perPage' => $page->perPage(),
                'total' => $page->total(),
                'lastPage' => $page->lastPage(),
            ],
        ])->header('Cache-Control', 'public, max-age=15, stale-while-revalidate=120');
    }

    /** Type-ahead suggestions for the search box. */
    public function suggestions(Request $request): JsonResponse
    {
        $term = trim((string) $request->query('q', ''));
        if (mb_strlen($term) < 2) {
            return response()->json(['data' => []]);
        }

        $rows = Template::query()->published()->with('category:id,slug,name')
            ->where('title', 'like', '%'.$term.'%')->limit(6)->get();

        return response()->json([
            'data' => $rows->map(fn (Template $t) => ['slug' => $t->slug, 'title' => $t->title, 'category' => $t->category?->name ?? ''])->all(),
        ]);
    }

    /** Up to N featured templates for the homepage. */
    public function featured(Request $request): JsonResponse
    {
        $limit = min((int) $request->query('limit', 8), 24);

        $templates = Template::query()->published()->where('is_featured', true)
            ->with('category:id,slug,name')
            ->orderByRaw('featured_rank is null, featured_rank')
            ->orderByDesc('published_at')
            ->limit($limit)->get();

        return response()->json($templates->map(fn (Template $t) => $this->card($t))->all())
            ->header('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    }

    /** One published template with its editable fields and document. */
    public function template(string $slug): JsonResponse
    {
        $template = Template::query()->published()->with(['category:id,slug,name', 'currentVersion'])
            ->where('slug', $this->resolveSlug($slug))->first();

        abort_if(! $template, 404, 'Template not found');

        $version = $template->currentVersion;

        return response()->json([
            ...$this->card($template),
            'description' => $template->description,
            'seoTitle' => $template->seo_title,
            'seoDescription' => $template->seo_description,
            'seoKeywords' => $template->seo_keywords,
            'pageCount' => $template->page_count,
            'orientation' => $template->orientation,
            'width' => (float) $template->width,
            'height' => (float) $template->height,
            'unit' => $template->unit,
            'tags' => $template->tags,
            'version' => $version ? [
                'id' => $version->id,
                'version' => $version->version,
                'document' => $version->document,
                'fields' => $version->fields,
            ] : null,
        ])->header('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    }

    public function bundles(): JsonResponse
    {
        $bundles = TemplateBundle::query()->where('status', 'PUBLISHED')->orderByDesc('created_at')->get();

        return response()->json(['data' => $bundles->map(fn (TemplateBundle $b) => $this->fullBundle($b))->all()])
            ->header('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    }

    public function bundle(string $slug): JsonResponse
    {
        $bundle = TemplateBundle::query()->where('status', 'PUBLISHED')->where('slug', $slug)->first();
        abort_if(! $bundle, 404, 'Bundle not found');

        return response()->json($this->fullBundle($bundle))
            ->header('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    }

    /** Bundle with its template cards and the saving vs buying each separately. */
    private function fullBundle(TemplateBundle $b): array
    {
        $items = Template::query()
            ->whereIn('id', fn ($q) => $q->select('template_id')->from('template_bundle_items')->where('bundle_id', $b->id))
            ->with('category:id,slug,name')->get();

        $original = (int) $items->sum(fn ($t) => (int) $t->price_cents);
        $savings = max(0, $original - (int) $b->price_cents);

        return [
            ...$this->bundleCard($b),
            'originalPriceCents' => $original,
            'savingsCents' => $savings,
            'templates' => $items->map(fn ($t) => $this->card($t))->all(),
        ];
    }

    /** Compact template shape for cards. */
    private function card(Template $t): array
    {
        return $t->cardArray();
    }

    private function bundleCard(TemplateBundle $b): array
    {
        return [
            'id' => $b->id,
            'slug' => $b->slug,
            'title' => $b->title,
            'description' => $b->description,
            'coverUrl' => $b->cover_url,
            'priceCents' => (int) $b->price_cents,
            'accessDays' => (int) $b->access_days,
        ];
    }

    /**
     * Guest editing: free templates can be customised without an account. The response also
     * tells the SPA whether this template permits guest downloads. Premium templates answer 403.
     */
    public function editor(string $slug): JsonResponse
    {
        $template = Template::query()->with('currentVersion')
            ->where('slug', $this->resolveSlug($slug))->where('status', 'PUBLISHED')->where('is_private', false)->first();
        abort_if(! $template || ! $template->currentVersion, 404, 'Template not found');
        abort_if($template->access !== 'FREE', 403, 'This is a premium template.');

        return response()->json([
            'template' => [
                'id' => $template->id, 'slug' => $template->slug, 'title' => $template->title,
                'access' => 'free', 'sizeLabel' => $template->size_label,
                'allowGuestDownload' => (bool) $template->allow_guest_download,
                'availableFormats' => $template->downloadFormats(),
                'availableSizes' => $template->downloadSizes(),
            ],
            'document' => $template->currentVersion->document,
            'fields' => $template->currentVersion->fields,
        ])->header('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    }

    /** Resolve a public template ID to its readable URL for old/shared edit links. */
    public function editTarget(string $id): JsonResponse
    {
        $template = Template::query()->published()->where('is_private', false)->whereKey($id)->first(['id', 'slug']);
        if (! $template) {
            $design = Design::query()->with('template:id,slug,status,is_private')->find($id);
            $template = $design?->template;
            abort_if(! $template || $template->status !== 'PUBLISHED' || $template->is_private, 404, 'This design link is unavailable.');
        }

        return response()->json(['slug' => $template->slug]);
    }

    /** Uploaded square listing thumbnail (public, like the catalogue itself). */
    public function thumbnail(string $id, string $file)
    {
        $key = Template::query()->whereKey($id)->where('is_private', false)->value('thumbnail_key');
        abort_if(! $key || basename($key) !== $file || ! Storage::disk('local')->exists($key), 404);

        return response(Storage::disk('local')->get($key), 200, [
            'Content-Type' => 'image/jpeg',
            'Cache-Control' => 'public, max-age=31536000, immutable',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    /** A template's current slug, following the redirect left behind when its URL was changed. */
    private function resolveSlug(string $slug): string
    {
        if (Template::query()->where('slug', $slug)->exists()) {
            return $slug;
        }
        $templateId = TemplateSlugRedirect::query()->where('slug', $slug)->value('template_id');

        return $templateId ? (Template::query()->whereKey($templateId)->value('slug') ?? $slug) : $slug;
    }

    /** Catalogue preview image (JPEG rendered by the builder at publish time). */
    public function preview(string $slug)
    {
        $template = Template::query()->where('slug', $this->resolveSlug($slug))->first(['id', 'status', 'is_private']);
        abort_if(! $template || $template->is_private, 404);
        $path = "previews/{$template->id}.jpg";
        abort_unless(Storage::disk('local')->exists($path), 404);

        return response(Storage::disk('local')->get($path), 200, [
            'Content-Type' => 'image/jpeg',
            // URLs carry ?v=<version>, so a new publish gets a new URL.
            'Cache-Control' => 'public, max-age=31536000, immutable',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }
}
