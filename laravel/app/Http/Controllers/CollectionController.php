<?php

namespace App\Http\Controllers;

use App\Models\Template;
use App\Models\TemplateCollection;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class CollectionController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $rows = TemplateCollection::query()->where('user_id', $request->user()->id)
            ->orderByDesc('updated_at')->get();

        $counts = DB::table('template_collection_items')
            ->whereIn('collection_id', $rows->pluck('id'))
            ->select('collection_id', DB::raw('count(*) as c'))
            ->groupBy('collection_id')->pluck('c', 'collection_id');

        // Up to four preview thumbnails per collection for the tile grid.
        $items = DB::table('template_collection_items as i')
            ->join('templates as t', 't.id', '=', 'i.template_id')
            ->whereIn('i.collection_id', $rows->pluck('id'))
            ->orderBy('i.added_at')
            ->get(['i.collection_id', 't.preview_url'])
            ->groupBy('collection_id');

        return response()->json(['data' => $rows->map(fn ($c) => [
            'id' => $c->id,
            'name' => $c->name,
            'description' => $c->description,
            'updatedAt' => $c->updated_at?->toIso8601String(),
            'itemCount' => (int) ($counts[$c->id] ?? 0),
            'previews' => ($items[$c->id] ?? collect())->take(4)->pluck('preview_url')->map(fn ($p) => \App\Models\Template::apiUrl($p))->all(),
        ])->all()]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:60'],
            'description' => ['sometimes', 'nullable', 'string', 'max:280'],
        ]);
        $collection = TemplateCollection::create([
            'user_id' => $request->user()->id,
            'name' => $data['name'],
            'description' => $data['description'] ?? null,
        ]);

        return response()->json(['id' => $collection->id], 201);
    }

    /** Collection detail with its templates (newest added first). */
    public function show(Request $request, TemplateCollection $collection): JsonResponse
    {
        $this->authorize($request, $collection);

        $ordered = DB::table('template_collection_items')
            ->where('collection_id', $collection->id)
            ->orderByDesc('added_at')
            ->pluck('template_id');

        $templates = Template::query()->whereIn('id', $ordered)->with('category:id,slug,name')->get()->keyBy('id');

        return response()->json([
            'id' => $collection->id,
            'name' => $collection->name,
            'description' => $collection->description,
            'templates' => $ordered->map(fn ($id) => $templates->get($id)?->cardArray())->filter()->values()->all(),
        ]);
    }

    public function update(Request $request, TemplateCollection $collection): JsonResponse
    {
        $this->authorize($request, $collection);
        $data = $request->validate([
            'name' => ['required', 'string', 'max:60'],
            'description' => ['sometimes', 'nullable', 'string', 'max:280'],
        ]);
        $collection->update([
            'name' => $data['name'],
            'description' => $data['description'] ?? null,
        ]);

        return response()->json(['ok' => true]);
    }

    public function destroy(Request $request, TemplateCollection $collection): JsonResponse
    {
        $this->authorize($request, $collection);
        $collection->delete();

        return response()->json(['ok' => true]);
    }

    /** Which of the user's collections already contain this template. */
    public function containing(Request $request, string $templateId): JsonResponse
    {
        $ids = DB::table('template_collection_items as i')
            ->join('template_collections as c', 'c.id', '=', 'i.collection_id')
            ->where('c.user_id', $request->user()->id)
            ->where('i.template_id', $templateId)
            ->pluck('i.collection_id');

        return response()->json(['data' => $ids]);
    }

    public function addTemplate(Request $request, TemplateCollection $collection, string $templateId): JsonResponse
    {
        $this->authorize($request, $collection);
        abort_unless(Template::whereKey($templateId)->exists(), 404);

        DB::table('template_collection_items')->insertOrIgnore([
            'collection_id' => $collection->id,
            'template_id' => $templateId,
            'added_at' => now(),
        ]);
        $collection->touch();

        return response()->json(['ok' => true]);
    }

    public function removeTemplate(Request $request, TemplateCollection $collection, string $templateId): JsonResponse
    {
        $this->authorize($request, $collection);
        DB::table('template_collection_items')
            ->where('collection_id', $collection->id)->where('template_id', $templateId)->delete();
        $collection->touch();

        return response()->json(['ok' => true]);
    }

    private function authorize(Request $request, TemplateCollection $collection): void
    {
        abort_if($collection->user_id !== $request->user()->id, 404);
    }
}
