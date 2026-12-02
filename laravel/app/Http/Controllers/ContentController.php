<?php

namespace App\Http\Controllers;

use App\Models\BlogPost;
use App\Models\Category;
use App\Models\SiteBanner;
use App\Models\SiteSetting;
use App\Support\SiteSettings;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class ContentController extends Controller
{
    // ── Settings ──────────────────────────────────────────────────

    /** Public: the live value for a setting (falls back to the built-in default). */
    public function setting(string $key): JsonResponse
    {
        abort_unless(SiteSettings::isKey($key), 404, 'Unknown setting');

        return response()->json($this->settingPayload($key));
    }

    /** Admin read (own per-key read permission, e.g. print staff read the price list). */
    public function adminSetting(Request $request, string $key): JsonResponse
    {
        abort_unless(SiteSettings::isKey($key), 404, 'Unknown setting');
        abort_unless($request->user()->hasPermission(SiteSettings::readPermission($key)), 403);

        return response()->json($this->settingPayload($key));
    }

    public function putSetting(Request $request, string $key): JsonResponse
    {
        abort_unless(SiteSettings::isKey($key), 404, 'Unknown setting');
        abort_unless($request->user()->hasPermission(SiteSettings::writePermission($key)), 403);

        $value = SiteSettings::validate($key, $request->input('value'));

        SiteSetting::query()->updateOrCreate(
            ['key' => $key],
            ['value' => $value, 'updated_by_id' => $request->user()->id, 'updated_at' => now()],
        );

        return response()->json($this->settingPayload($key));
    }

    public function resetSetting(Request $request, string $key): JsonResponse
    {
        abort_unless(SiteSettings::isKey($key), 404, 'Unknown setting');
        abort_unless($request->user()->hasPermission(SiteSettings::writePermission($key)), 403);

        SiteSetting::query()->where('key', $key)->delete();

        return response()->json($this->settingPayload($key));
    }

    private function settingPayload(string $key): array
    {
        $row = SiteSetting::query()->find($key);

        return [
            'key' => $key,
            'value' => $row->value ?? SiteSettings::default($key),
            'isDefault' => $row === null,
        ];
    }

    // ── Blog ──────────────────────────────────────────────────────

    public function blogIndex(Request $request): JsonResponse
    {
        $query = BlogPost::query()->where('status', 'PUBLISHED')->orderByDesc('published_at');

        if ($category = $request->query('category')) {
            $query->whereRaw('lower(category) = ?', [Str::lower((string) $category)]);
        }

        $posts = $query->paginate(min((int) $request->query('perPage', 12), 24));

        return response()->json([
            'data' => collect($posts->items())->map(fn (BlogPost $p) => $this->postCard($p))->all(),
            'meta' => ['page' => $posts->currentPage(), 'lastPage' => $posts->lastPage(), 'total' => $posts->total()],
            'categories' => BlogPost::query()->where('status', 'PUBLISHED')->distinct()->pluck('category')->values(),
        ]);
    }

    public function blogShow(string $slug): JsonResponse
    {
        $post = BlogPost::query()->where('status', 'PUBLISHED')->where('slug', $slug)->first();
        abort_if(! $post, 404, 'Post not found');

        return response()->json($this->postDetail($post));
    }

    public function adminBlogIndex(): JsonResponse
    {
        return response()->json(
            BlogPost::query()->orderByDesc('created_at')->get()->map(fn (BlogPost $p) => [
                ...$this->postCard($p), 'status' => $p->status,
            ])->all()
        );
    }

    public function adminBlogShow(BlogPost $post): JsonResponse
    {
        return response()->json($this->postDetail($post) + ['status' => $post->status]);
    }

    public function createPost(Request $request): JsonResponse
    {
        $data = $this->validatePost($request);
        $post = BlogPost::create($this->applyPublishedAt($data, null));

        return response()->json($this->postDetail($post) + ['status' => $post->status], 201);
    }

    public function updatePost(Request $request, BlogPost $post): JsonResponse
    {
        $data = $this->validatePost($request, $post->id);
        $post->fill($this->applyPublishedAt($data, $post))->save();

        return response()->json($this->postDetail($post) + ['status' => $post->status]);
    }

    public function deletePost(BlogPost $post): JsonResponse
    {
        $post->delete();

        return response()->json(['ok' => true]);
    }

    private function validatePost(Request $request, ?string $ignoreId = null): array
    {
        return $request->validate([
            'title' => ['required', 'string', 'max:160'],
            'slug' => ['required', 'string', 'max:160', Rule::unique('blog_posts', 'slug')->ignore($ignoreId)],
            'excerpt' => ['required', 'string', 'max:300'],
            'category' => ['required', 'string', 'max:60'],
            'cover_url' => ['nullable', 'string', 'max:500'],
            'body' => ['required', 'string'],
            'status' => ['required', Rule::in(['DRAFT', 'PUBLISHED'])],
        ]);
    }

    /** Set published_at the first time a post goes live. */
    private function applyPublishedAt(array $data, ?BlogPost $existing): array
    {
        if ($data['status'] === 'PUBLISHED' && ! ($existing?->published_at)) {
            $data['published_at'] = now();
        }

        return $data;
    }

    private function postCard(BlogPost $p): array
    {
        return [
            'id' => $p->id, 'slug' => $p->slug, 'title' => $p->title, 'excerpt' => $p->excerpt,
            'category' => $p->category, 'coverUrl' => $p->cover_url,
            'publishedAt' => $p->published_at?->toIso8601String(),
        ];
    }

    private function postDetail(BlogPost $p): array
    {
        return [...$this->postCard($p), 'body' => $p->body];
    }

    // ── Admin categories ──────────────────────────────────────────

    public function adminCategories(): JsonResponse
    {
        $cats = Category::query()->withCount('templates')->orderBy('sort_order')->orderBy('name')->get();

        return response()->json($cats->map(fn (Category $c) => [
            'id' => $c->id, 'slug' => $c->slug, 'name' => $c->name, 'description' => $c->description,
            'sortOrder' => $c->sort_order, 'isActive' => $c->is_active, 'templateCount' => $c->templates_count,
        ])->all());
    }

    public function createCategory(Request $request): JsonResponse
    {
        $data = $this->validateCategory($request);
        $category = Category::create($data);

        return response()->json(['id' => $category->id], 201);
    }

    public function updateCategory(Request $request, Category $category): JsonResponse
    {
        $data = $this->validateCategory($request, $category->id);
        $category->fill($data)->save();

        return response()->json(['ok' => true]);
    }

    public function deleteCategory(Category $category): JsonResponse
    {
        abort_if($category->templates()->exists(), 409, 'This category still has templates.');
        $category->delete();

        return response()->json(['ok' => true]);
    }

    private function validateCategory(Request $request, ?string $ignoreId = null): array
    {
        return $request->validate([
            'name' => ['required', 'string', 'max:60'],
            'slug' => ['required', 'string', 'max:60', 'regex:/^[a-z0-9]+(?:-[a-z0-9]+)*$/', Rule::unique('categories', 'slug')->ignore($ignoreId)],
            'description' => ['nullable', 'string', 'max:200'],
            'sort_order' => ['sometimes', 'integer', 'min:0'],
            'is_active' => ['sometimes', 'boolean'],
        ]);
    }

    // ── Banners ───────────────────────────────────────────────────

    public function banners(): JsonResponse
    {
        $now = now();
        $banners = SiteBanner::query()->where('is_active', true)
            ->where(fn ($q) => $q->whereNull('starts_at')->orWhere('starts_at', '<=', $now))
            ->where(fn ($q) => $q->whereNull('ends_at')->orWhere('ends_at', '>=', $now))
            ->orderBy('sort_order')->get();

        return response()->json($banners->map(fn (SiteBanner $b) => $this->bannerArray($b))->all());
    }

    public function adminBanners(): JsonResponse
    {
        return response()->json(
            SiteBanner::query()->orderBy('sort_order')->get()->map(fn (SiteBanner $b) => [
                ...$this->bannerArray($b), 'isActive' => $b->is_active, 'sortOrder' => $b->sort_order,
            ])->all()
        );
    }

    public function createBanner(Request $request): JsonResponse
    {
        $banner = SiteBanner::create($this->validateBanner($request));

        return response()->json(['id' => $banner->id], 201);
    }

    public function updateBanner(Request $request, SiteBanner $banner): JsonResponse
    {
        $banner->fill($this->validateBanner($request))->save();

        return response()->json(['ok' => true]);
    }

    public function deleteBanner(SiteBanner $banner): JsonResponse
    {
        $banner->delete();

        return response()->json(['ok' => true]);
    }

    private function validateBanner(Request $request): array
    {
        return $request->validate([
            'placement' => ['required', Rule::in(['ANNOUNCEMENT_BAR', 'HOME_PROMO', 'TEMPLATES_TOP'])],
            'title' => ['required', 'string', 'max:160'],
            'body' => ['nullable', 'string', 'max:300'],
            'cta_label' => ['nullable', 'string', 'max:40'],
            'cta_href' => ['nullable', 'string', 'max:500'],
            'background_color' => ['sometimes', 'string', 'max:9'],
            'text_color' => ['sometimes', 'string', 'max:9'],
            'image_url' => ['nullable', 'string', 'max:500'],
            'is_active' => ['sometimes', 'boolean'],
            'sort_order' => ['sometimes', 'integer', 'min:0'],
        ]);
    }

    private function bannerArray(SiteBanner $b): array
    {
        return [
            'id' => $b->id, 'placement' => $b->placement, 'title' => $b->title, 'body' => $b->body,
            'ctaLabel' => $b->cta_label, 'ctaHref' => $b->cta_href,
            'backgroundColor' => $b->background_color, 'textColor' => $b->text_color, 'imageUrl' => $b->image_url,
        ];
    }
}
