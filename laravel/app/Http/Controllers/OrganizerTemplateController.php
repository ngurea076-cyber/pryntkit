<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Admin\AdminTemplateController;
use App\Models\Category;
use App\Models\EventCampaign;
use App\Models\Template;
use App\Support\DesignSchema;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

/**
 * Event organizers' own poster templates. Built with the same builder as marketplace templates,
 * but they belong to the organizer: usable only in their own campaigns, never listed in the
 * marketplace, invisible to other organizers. Builder, draft and publish reuse the staff logic.
 */
class OrganizerTemplateController extends AdminTemplateController
{
    public const MAX_TEMPLATES = 50;

    public function mine(Request $request): JsonResponse
    {
        $rows = Template::query()
            ->where('owner_id', $request->user()->id)->where('status', '!=', 'ARCHIVED')
            ->with('currentVersion:id,version,document,fields')->orderByDesc('updated_at')->get();
        $campaigns = EventCampaign::query()->whereIn('template_id', $rows->pluck('id'))
            ->selectRaw('template_id, count(*) as n')->groupBy('template_id')->pluck('n', 'template_id');

        return response()->json(['data' => $rows->map(fn (Template $t) => [
            'id' => $t->id,
            'title' => $t->title,
            'sizeLabel' => $t->size_label,
            'status' => $t->status,
            'updatedAt' => $t->updated_at?->toIso8601String(),
            'publishedVersion' => $t->currentVersion?->version,
            'campaigns' => (int) ($campaigns[$t->id] ?? 0),
            // Rendered in the browser for the card preview.
            'document' => $t->draft_document ?? $t->currentVersion?->document,
            'fields' => $t->draft_fields ?? $t->currentVersion?->fields ?? [],
        ])->all()]);
    }

    public function create(Request $request): JsonResponse
    {
        $data = $request->validate([
            'title' => ['required', 'string', 'min:3', 'max:120'],
            'size' => ['sometimes', Rule::in(array_keys(DesignSchema::SIZE_PRESETS))],
            'pages' => ['sometimes', 'integer', 'min:1', 'max:4'],
        ]);
        $owner = $request->user()->id;
        $count = Template::query()->where('owner_id', $owner)->where('status', '!=', 'ARCHIVED')->count();
        abort_if($count >= self::MAX_TEMPLATES, 409, 'You can keep up to '.self::MAX_TEMPLATES.' poster templates. Archive some to create more.');

        // Private templates aren't in the catalog, but every template needs a category.
        $category = Category::query()->orderByDesc('is_active')->orderBy('sort_order')->first();
        abort_if(! $category, 422, "Templates can't be created yet. Please contact support.");

        $size = DesignSchema::SIZE_PRESETS[$data['size'] ?? 'INSTAGRAM_POST'];
        $pages = $data['pages'] ?? 1;
        $template = Template::create([
            'slug' => (Str::limit(Str::slug($data['title']), 50, '') ?: 'poster').'-'.bin2hex(random_bytes(4)),
            'title' => $data['title'],
            'description' => 'Event poster template (private to its organizer).',
            'category_id' => $category->id,
            'status' => 'DRAFT',
            'access' => 'FREE',
            'price_cents' => 0,
            'width' => $size['width'],
            'height' => $size['height'],
            'unit' => strtoupper($size['unit']),
            'size_label' => $size['label'],
            'orientation' => $size['width'] === $size['height'] ? 'SQUARE' : ($size['width'] > $size['height'] ? 'LANDSCAPE' : 'PORTRAIT'),
            'page_count' => $pages,
            'tags' => [],
            'preview_url' => '/placeholder.svg',
            'is_private' => true,
            'owner_id' => $owner,
            'draft_document' => DesignSchema::blankDocument($size, $pages),
            'draft_fields' => [],
            'draft_updated_at' => now(),
        ]);

        return response()->json(['id' => $template->id], 201);
    }

    public function ownBuilder(Request $request, Template $template): JsonResponse
    {
        $this->authorizeOwner($request, $template);

        return $this->builder($template);
    }

    public function ownDraft(Request $request, Template $template): JsonResponse
    {
        $this->authorizeOwner($request, $template);

        return $this->updateDraft($request, $template);
    }

    public function ownPublish(Request $request, Template $template): JsonResponse
    {
        $this->authorizeOwner($request, $template);

        return $this->publish($request, $template);
    }

    /** Archive (not delete): campaigns and posters made from it keep working. */
    public function ownArchive(Request $request, Template $template): JsonResponse
    {
        $this->authorizeOwner($request, $template);
        $running = EventCampaign::query()->where('template_id', $template->id)->whereIn('status', ['DRAFT', 'ACTIVE', 'PAUSED'])->count();
        abort_if($running > 0, 409, "This template is used by {$running} open campaign".($running === 1 ? '' : 's').'. End them first.');
        $template->forceFill(['status' => 'ARCHIVED'])->save();

        return response()->json(['archived' => true]);
    }

    /** Another organizer's (or a marketplace) template looks like it doesn't exist. */
    private function authorizeOwner(Request $request, Template $template): void
    {
        abort_if($template->owner_id !== $request->user()->id, 404, 'Template not found');
    }
}
