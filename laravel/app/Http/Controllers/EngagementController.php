<?php

namespace App\Http\Controllers;

use App\Models\Template;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

class EngagementController extends Controller
{
    /** Just the IDs of the user's favourites (for toggling card hearts). */
    public function favoriteIds(Request $request): JsonResponse
    {
        $ids = DB::table('favorites')->where('user_id', $request->user()->id)->pluck('template_id');

        return response()->json(['data' => $ids]);
    }

    public function favorites(Request $request): JsonResponse
    {
        $templates = Template::query()->published()->with('category:id,slug,name')
            ->whereIn('id', fn ($q) => $q->select('template_id')->from('favorites')->where('user_id', $request->user()->id))
            ->get();

        return response()->json($templates->map(fn (Template $t) => $t->cardArray())->all());
    }

    public function addFavorite(Request $request, Template $template): JsonResponse
    {
        DB::table('favorites')->insertOrIgnore([
            'user_id' => $request->user()->id,
            'template_id' => $template->id,
            'created_at' => now(),
        ]);

        return response()->json(['ok' => true]);
    }

    public function removeFavorite(Request $request, Template $template): JsonResponse
    {
        DB::table('favorites')->where('user_id', $request->user()->id)->where('template_id', $template->id)->delete();

        return response()->json(['ok' => true]);
    }

    /** Last viewed templates, most recent first. */
    public function recentlyViewed(Request $request): JsonResponse
    {
        $rows = DB::table('recently_viewed_templates')
            ->where('user_id', $request->user()->id)
            ->orderByDesc('last_viewed_at')
            ->limit(24)->get();

        $templates = Template::query()->published()->with('category:id,slug,name')
            ->whereIn('id', $rows->pluck('template_id'))->get()->keyBy('id');

        $cards = $rows
            ->filter(fn ($r) => $templates->has($r->template_id))
            ->map(fn ($r) => [
                ...$templates[$r->template_id]->cardArray(),
                'viewedAt' => Carbon::parse($r->last_viewed_at)->toIso8601String(),
            ])->values();

        return response()->json($cards->all());
    }

    /** Record a template view (skipped when the user disabled history). */
    public function recordView(Request $request, Template $template): JsonResponse
    {
        if ($request->user()->recently_viewed_enabled ?? true) {
            $table = DB::table('recently_viewed_templates');
            $existing = (clone $table)->where('user_id', $request->user()->id)
                ->where('template_id', $template->id)->first();

            if ($existing) {
                (clone $table)->where('user_id', $request->user()->id)->where('template_id', $template->id)
                    ->update(['last_viewed_at' => now(), 'view_count' => $existing->view_count + 1]);
            } else {
                (clone $table)->insert([
                    'user_id' => $request->user()->id,
                    'template_id' => $template->id,
                    'last_viewed_at' => now(),
                    'view_count' => 1,
                ]);
            }

            DB::table('templates')->where('id', $template->id)->increment('view_count');
        }

        return response()->json(['ok' => true]);
    }

    public function removeRecentlyViewed(Request $request, Template $template): JsonResponse
    {
        DB::table('recently_viewed_templates')
            ->where('user_id', $request->user()->id)->where('template_id', $template->id)->delete();

        return response()->json(['ok' => true]);
    }

    /** Clear the whole viewing history. */
    public function clearRecentlyViewed(Request $request): JsonResponse
    {
        DB::table('recently_viewed_templates')->where('user_id', $request->user()->id)->delete();

        return response()->json(['ok' => true]);
    }
}
