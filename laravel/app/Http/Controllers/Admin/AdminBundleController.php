<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\TemplateBundle;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class AdminBundleController extends Controller
{
    public function index(): JsonResponse
    {
        $bundles = TemplateBundle::query()->orderByDesc('created_at')->get();

        return response()->json($bundles->map(fn (TemplateBundle $b) => $this->row($b))->all());
    }

    public function store(Request $request): JsonResponse
    {
        $data = $this->validateBundle($request);
        $bundle = TemplateBundle::create([
            ...$data,
            'slug' => $this->uniqueSlug($data['title']),
        ]);
        $this->syncItems($bundle, $request->input('template_ids', []));

        return response()->json(['id' => $bundle->id], 201);
    }

    public function update(Request $request, TemplateBundle $bundle): JsonResponse
    {
        $bundle->fill($this->validateBundle($request))->save();
        if ($request->has('template_ids')) {
            $this->syncItems($bundle, $request->input('template_ids', []));
        }

        return response()->json($this->row($bundle));
    }

    private function syncItems(TemplateBundle $bundle, array $templateIds): void
    {
        DB::table('template_bundle_items')->where('bundle_id', $bundle->id)->delete();
        foreach (array_values(array_unique($templateIds)) as $pos => $tid) {
            DB::table('template_bundle_items')->insert([
                'bundle_id' => $bundle->id, 'template_id' => $tid, 'position' => $pos,
            ]);
        }
    }

    private function validateBundle(Request $request): array
    {
        return $request->validate([
            'title' => ['required', 'string', 'max:160'],
            'description' => ['required', 'string', 'max:500'],
            'cover_url' => ['nullable', 'string', 'max:500'],
            'price_cents' => ['required', 'integer', 'min:0'],
            'access_days' => ['required', 'integer', 'min:1', 'max:365'],
            'status' => ['required', Rule::in(['DRAFT', 'PUBLISHED', 'ARCHIVED'])],
        ]);
    }

    private function uniqueSlug(string $title): string
    {
        $base = Str::slug($title) ?: 'bundle';
        $slug = $base;
        $i = 1;
        while (TemplateBundle::query()->where('slug', $slug)->exists()) {
            $slug = $base.'-'.(++$i);
        }

        return $slug;
    }

    private function row(TemplateBundle $b): array
    {
        $templateIds = DB::table('template_bundle_items')->where('bundle_id', $b->id)->orderBy('position')->pluck('template_id');

        return [
            'id' => $b->id, 'slug' => $b->slug, 'title' => $b->title, 'description' => $b->description,
            'coverUrl' => $b->cover_url, 'priceCents' => (int) $b->price_cents, 'accessDays' => (int) $b->access_days,
            'status' => $b->status, 'templateIds' => $templateIds,
        ];
    }
}
