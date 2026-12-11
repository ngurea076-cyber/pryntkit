<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Template;
use App\Models\TemplateSlugRedirect;
use App\Models\TemplateVersion;
use App\Support\DesignSchema;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class AdminTemplateController extends Controller
{
    /** All templates (any status) for the admin catalogue. */
    public function index(Request $request): JsonResponse
    {
        // Marketplace templates only; organizers' private poster templates are theirs.
        $query = ($request->query('status') === 'DELETED' ? Template::withTrashed()->whereNotNull('deleted_at') : Template::query())
            ->whereNull('owner_id')->with(['category:id,slug,name', 'currentVersion:id,document,fields,content_hash'])->orderByDesc('updated_at');

        if ($status = $request->query('status')) {
            if ($status !== 'DELETED') $query->where('status', $status);
        }
        if ($q = $request->query('q')) {
            $query->where('title', 'like', '%'.$q.'%');
        }

        $page = $query->paginate(min((int) $request->query('perPage', 20), 50));

        return response()->json([
            'data' => collect($page->items())->map(fn (Template $t) => $this->row($t))->all(),
            'meta' => ['page' => $page->currentPage(), 'lastPage' => $page->lastPage(), 'total' => $page->total()],
        ]);
    }

    /** Create a draft template from a size preset (blank pages, ready for the builder). */
    public function store(Request $request): JsonResponse
    {
        $request->merge(array_filter([
            'category_id' => $request->input('category_id', $request->input('categoryId')),
        ], fn ($v) => $v !== null));
        $data = $request->validate([
            'title' => ['required', 'string', 'min:3', 'max:120'],
            'slug' => ['sometimes', 'nullable', 'string', 'min:3', 'max:80', 'regex:/^[a-z0-9]+(?:-[a-z0-9]+)*$/'],
            'category_id' => ['required', 'uuid', 'exists:categories,id'],
            'size' => ['required', Rule::in([...array_keys(DesignSchema::SIZE_PRESETS), 'CUSTOM'])],
            'custom_width' => ['required_if:size,CUSTOM', 'numeric', 'min:1', 'max:10000'],
            'custom_height' => ['required_if:size,CUSTOM', 'numeric', 'min:1', 'max:10000'],
            'custom_unit' => ['required_if:size,CUSTOM', Rule::in(['mm', 'px'])],
            'custom_label' => ['sometimes', 'nullable', 'string', 'max:60'],
            'description' => ['sometimes', 'nullable', 'string', 'max:2000'],
            'seo_title' => ['sometimes', 'nullable', 'string', 'max:70'],
            'seo_description' => ['sometimes', 'nullable', 'string', 'max:170'],
            'seo_keywords' => ['sometimes', 'nullable', 'string', 'max:500'],
            'pages' => ['sometimes', 'integer', 'min:1', 'max:32'],
            'variant_mode' => ['sometimes', Rule::in(['SIZES', 'PAGES'])],
        ], ['slug.regex' => 'Use lowercase letters, numbers and single hyphens.']);

        $slug = $data['slug'] ?? Str::slug($data['title']);
        if (Template::where('slug', $slug)->exists() || TemplateSlugRedirect::where('slug', $slug)->exists()) {
            throw ValidationException::withMessages(['slug' => ['A template with that URL already exists. Choose a different one.']]);
        }

        if ($data['size'] === 'CUSTOM') {
            $size = [
                'width' => (float) $data['custom_width'],
                'height' => (float) $data['custom_height'],
                'unit' => $data['custom_unit'],
                'label' => trim((string) ($data['custom_label'] ?? '')) ?: sprintf(
                    'Custom %s × %s %s',
                    $data['custom_width'],
                    $data['custom_height'],
                    $data['custom_unit'],
                ),
            ];
            if ($size['unit'] === 'mm' && ($size['width'] > 2000 || $size['height'] > 2000)) {
                throw ValidationException::withMessages(['custom_width' => ['Custom millimetre dimensions cannot exceed 2000 mm.']]);
            }
        } else {
            $size = DesignSchema::SIZE_PRESETS[$data['size']];
        }
        $variantMode = $data['variant_mode'] ?? 'PAGES';
        $pages = $variantMode === 'SIZES' ? 1 : ($data['pages'] ?? 1);
        $draftDocument = DesignSchema::blankDocument($size, $pages);
        $draftDocument['variantMode'] = $variantMode;
        $template = Template::create([
            'slug' => $slug,
            'title' => $data['title'],
            'description' => $data['description'] ?? 'A professionally designed, print-ready template.',
            'seo_title' => $data['seo_title'] ?? null,
            'seo_description' => $data['seo_description'] ?? null,
            'seo_keywords' => $data['seo_keywords'] ?? null,
            'category_id' => $data['category_id'],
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
            'draft_document' => $draftDocument,
            'draft_fields' => [],
            'draft_updated_at' => now(),
        ]);

        return response()->json(['id' => $template->id, 'slug' => $template->slug], 201);
    }

    /** Size presets for the "New template" dialog. */
    public function sizes(): JsonResponse
    {
        return response()->json(['data' => collect(DesignSchema::SIZE_PRESETS)->map(fn ($s, $key) => ['key' => $key, ...$s])->values()]);
    }

    /** Everything the builder needs: the working draft (or the live version) and publish state. */
    public function builder(Template $template): JsonResponse
    {
        $version = $template->currentVersion()->first();
        $document = $template->draft_document ?? $version?->document;
        abort_if(! $document, 422, 'This template has no design yet.');

        return response()->json([
            'template' => [
                'id' => $template->id, 'slug' => $template->slug, 'title' => $template->title, 'status' => $template->status,
                'access' => $template->access, 'priceCents' => $template->price_cents, 'sizeLabel' => $template->size_label,
                'isPrivate' => $template->is_private,
                'allowGuestDownload' => $template->allow_guest_download,
                'accessDays' => $template->access_days,
                'availableFormats' => $template->downloadFormats(),
                'availableSizes' => $template->downloadSizes(),
                'draftUpdatedAt' => $template->draft_updated_at?->toIso8601String(),
            ],
            'document' => $document,
            'fields' => $template->draft_fields ?? $version?->fields ?? [],
            'publishedVersion' => $version?->version,
            'publishedAt' => $version?->created_at?->toIso8601String(),
            'hasUnpublishedChanges' => $this->hasUnpublishedChanges($template, $version),
        ]);
    }

    /** Saves work in progress. The design must be valid; field problems are reported, not blocking. */
    public function updateDraft(Request $request, Template $template): JsonResponse
    {
        $document = $request->input('document');
        $fields = $request->input('fields', []);
        if ($issues = DesignSchema::documentIssues($document)) {
            return response()->json(['message' => 'The design has invalid values', 'errors' => $this->issueMap($issues)], 422);
        }
        if ($issues = DesignSchema::fieldIssues($fields)) {
            return response()->json(['message' => 'Some editable fields are invalid', 'errors' => $this->issueMap($issues)], 422);
        }

        $template->forceFill([
            'draft_document' => $document,
            'draft_fields' => $fields,
            'draft_updated_at' => now(),
        ])->save();

        return response()->json([
            'savedAt' => $template->draft_updated_at->toIso8601String(),
            'problems' => DesignSchema::checkFieldTargets($document, $fields),
        ]);
    }

    /**
     * Publishes the draft as a new immutable version (existing customer designs keep theirs).
     * The builder also sends `previewJpg` (a data URL) for the catalogue card; see storePreview().
     */
    public function publish(Request $request, Template $template): JsonResponse
    {
        $request->validate(['previewJpg' => ['sometimes', 'nullable', 'string', 'max:4000000']]);
        abort_if(! $template->draft_document, 422, 'There are no unpublished changes.');

        $document = $template->draft_document;
        $fields = $template->draft_fields ?? [];
        $issues = [...DesignSchema::documentIssues($document), ...DesignSchema::fieldIssues($fields)];
        $problems = $issues ? [] : DesignSchema::checkFieldTargets($document, $fields);
        if ($issues || $problems) {
            $all = [...$issues, ...array_map(fn ($m) => ['path' => 'fields', 'message' => $m], $problems)];

            return response()->json(['message' => 'Fix these before publishing', 'errors' => $this->issueMap($all)], 422);
        }
        $hasContent = collect($document['pages'])->contains(fn ($p) => count($p['elements'] ?? []) > 0);
        abort_unless($hasContent, 422, 'Add some content before publishing.');

        $current = $template->currentVersion()->first();
        $hash = DesignSchema::contentHash($document, $fields);
        if ($current && $current->content_hash === $hash) {
            $this->storePreview($template, $request->input('previewJpg'), $current->version);

            return response()->json(['version' => $current->version, 'unchanged' => true]);
        }

        $version = DB::transaction(function () use ($template, $document, $fields, $hash) {
            $next = (int) TemplateVersion::where('template_id', $template->id)->max('version') + 1;
            $v = TemplateVersion::create([
                'template_id' => $template->id, 'version' => $next,
                'document' => $document, 'fields' => $fields, 'content_hash' => $hash,
            ]);
            $template->forceFill([
                'current_version_id' => $v->id,
                'page_count' => count($document['pages']),
                'status' => 'PUBLISHED',
                'published_at' => $template->published_at ?? now(),
                'draft_updated_at' => now(),
            ])->save();

            return $v;
        });
        $this->storePreview($template, $request->input('previewJpg'), $version->version);

        return response()->json(['version' => $version->version, 'unchanged' => false]);
    }

    /**
     * Square (1:1) listing thumbnail. Anything that isn't square is centre-cropped to 1200 × 1200.
     * Without one, listings show the rendered design preview.
     */
    public function uploadThumbnail(Request $request, Template $template): JsonResponse
    {
        $request->validate(
            ['file' => ['required', 'file', 'mimes:jpg,jpeg,png,webp', 'max:10240']],
            [
                'file.uploaded' => 'The image exceeded the server upload limit. Choose a smaller image or increase PHP upload_max_filesize and post_max_size.',
                'file.max' => 'The image must be 10 MB or smaller.',
            ],
        );
        $source = @imagecreatefromstring(file_get_contents($request->file('file')->getRealPath()));
        abort_if(! $source, 422, 'That file is not an image we can read.');
        $w = imagesx($source);
        $h = imagesy($source);
        $side = min($w, $h);
        $out = imagecreatetruecolor(1200, 1200);
        imagefill($out, 0, 0, imagecolorallocate($out, 255, 255, 255));
        imagecopyresampled($out, $source, 0, 0, intdiv($w - $side, 2), intdiv($h - $side, 2), 1200, 1200, $side, $side);
        ob_start();
        imagejpeg($out, null, 85);
        $jpeg = ob_get_clean();

        $old = $template->thumbnail_key;
        $key = "template-thumbnails/{$template->id}-".bin2hex(random_bytes(4)).'.jpg';
        Storage::disk('local')->put($key, $jpeg);
        $template->forceFill(['thumbnail_key' => $key])->save();
        if ($old && $old !== $key) {
            Storage::disk('local')->delete($old);
        }

        return response()->json(['thumbnailUrl' => Template::thumbnailUrl($template), 'cropped' => $w !== $h]);
    }

    public function deleteThumbnail(Template $template): JsonResponse
    {
        if ($template->thumbnail_key) {
            Storage::disk('local')->delete($template->thumbnail_key);
            $template->forceFill(['thumbnail_key' => null])->save();
        }

        return response()->json(['deleted' => true]);
    }

    private function hasUnpublishedChanges(Template $template, ?TemplateVersion $version): bool
    {
        return $template->draft_document !== null
            && (! $version || DesignSchema::contentHash($template->draft_document, $template->draft_fields ?? []) !== $version->content_hash);
    }

    /**
     * Catalogue preview for the published version: a JPEG the builder renders in the browser
     * (with the real fonts and images). Only genuine JPEG data is accepted, never markup.
     * Served by CatalogController::preview.
     */
    private function storePreview(Template $template, ?string $dataUrl, int $version): void
    {
        if (! $dataUrl || ! str_starts_with($dataUrl, 'data:image/jpeg;base64,')) {
            return;
        }
        $jpeg = base64_decode(substr($dataUrl, strlen('data:image/jpeg;base64,')), true);
        $info = $jpeg ? @getimagesizefromstring($jpeg) : false;
        if (! $info || $info[2] !== IMAGETYPE_JPEG) {
            return;
        }
        Storage::disk('local')->put("previews/{$template->id}.jpg", $jpeg);
        $template->forceFill(['preview_url' => "/api/templates/{$template->slug}/preview.jpg?v={$version}"])->save();
    }

    /** @param list<array{path: string, message: string}> $issues */
    private function issueMap(array $issues): array
    {
        $out = [];
        foreach ($issues as $i) {
            $out[$i['path']][] = $i['message'];
        }

        return $out;
    }

    /** Edit catalogue metadata (price, access, privacy, featured, etc.). */
    public function patch(Request $request, Template $template): JsonResponse
    {
        $data = $request->validate([
            'title' => ['sometimes', 'string', 'min:3', 'max:120'],
            // Changing the URL keeps the old one as a permanent redirect.
            'slug' => ['sometimes', 'string', 'min:3', 'max:80', 'regex:/^[a-z0-9]+(?:-[a-z0-9]+)*$/', Rule::unique('templates', 'slug')->ignore($template->id)],
            'description' => ['sometimes', 'string', 'max:2000'],
            'seo_title' => ['sometimes', 'nullable', 'string', 'max:70'],
            'seo_description' => ['sometimes', 'nullable', 'string', 'max:170'],
            'seo_keywords' => ['sometimes', 'nullable', 'string', 'max:500'],
            'category_id' => ['sometimes', 'uuid', 'exists:categories,id'],
            'access' => ['sometimes', Rule::in(['FREE', 'PREMIUM'])],
            'price_cents' => ['sometimes', 'integer', 'min:0', 'max:100000000'],
            'status' => ['sometimes', Rule::in(['DRAFT', 'PUBLISHED', 'ARCHIVED'])],
            'size_label' => ['sometimes', 'string', 'max:60'],
            'tags' => ['sometimes', 'array', 'max:20'],
            'tags.*' => ['string', 'min:1', 'max:30'],
            'is_featured' => ['sometimes', 'boolean'],
            'featured_rank' => ['sometimes', 'nullable', 'integer', 'min:1', 'max:1000'],
            'is_private' => ['sometimes', 'boolean'],
            'allow_guest_download' => ['sometimes', 'boolean'],
            'access_days' => ['sometimes', 'integer', 'min:1', 'max:3650'],
            'available_formats' => ['sometimes', 'array', 'min:1', 'max:4'],
            'available_formats.*' => [Rule::in(['PDF', 'PDF_BLEED', 'PNG', 'DOCX'])],
            'available_sizes' => ['sometimes', 'array', 'min:1', 'max:20'],
            'available_sizes.*.label' => ['required', 'string', 'max:60'],
            'available_sizes.*.width' => ['required', 'numeric', 'min:1', 'max:10000'],
            'available_sizes.*.height' => ['required', 'numeric', 'min:1', 'max:10000'],
            'available_sizes.*.unit' => ['required', Rule::in(['mm', 'px'])],
            'layout_mode' => ['sometimes', Rule::in(['SIZES', 'PAGES'])],
        ], ['slug.regex' => 'Use lowercase letters, numbers and single hyphens.']);

        if (isset($data['layout_mode'])) {
            $document = $template->draft_document ?? $template->currentVersion?->document;
            if (is_array($document)) {
                $pages = $document['pages'] ?? [];
                $variants = $document['sizeVariants'] ?? [];
                if ($data['layout_mode'] === 'SIZES' && (count($pages) !== 1 || count($variants) > 0 && ($document['variantMode'] ?? null) !== 'SIZES')) {
                    throw ValidationException::withMessages(['layout_mode' => ['Size variations require a single-page layout. Remove extra pages or variations in the builder before switching.']]);
                }
                if ($data['layout_mode'] === 'PAGES' && count($variants) > 0) {
                    throw ValidationException::withMessages(['layout_mode' => ['Remove the size variations in the builder before switching to a multi-page layout.']]);
                }
                $document['variantMode'] = $data['layout_mode'];
                $template->draft_document = $document;
                if ($template->draft_fields === null) $template->draft_fields = $template->currentVersion?->fields ?? [];
                $template->draft_updated_at = now();
            }
            unset($data['layout_mode']);
        }

        // Free templates are always zero-priced; premium ones need a price.
        if (($data['access'] ?? $template->access) === 'FREE') {
            $data['price_cents'] = 0;
            $data['allow_guest_download'] = (bool) ($data['allow_guest_download'] ?? $template->allow_guest_download);
        } elseif (($data['price_cents'] ?? $template->price_cents) <= 0) {
            throw ValidationException::withMessages(['price_cents' => ['Premium templates need a price above 0']]);
        } else {
            $data['allow_guest_download'] = false;
        }
        if (($data['status'] ?? null) === 'PUBLISHED' && ! $template->current_version_id) {
            throw ValidationException::withMessages(['status' => ["This template has no editable design yet, so it can't be published"]]);
        }
        if (isset($data['tags'])) {
            $data['tags'] = array_values(array_unique(array_map(fn ($t) => mb_strtolower(trim($t)), $data['tags'])));
        }
        // Private templates are invite-only, so they can't be featured in the marketplace.
        if ($data['is_private'] ?? $template->is_private) {
            $data['is_featured'] = false;
            $data['allow_guest_download'] = false;
        }
        if (($data['status'] ?? null) === 'PUBLISHED' && ! $template->published_at) {
            $data['published_at'] = now();
        }

        DB::transaction(function () use ($template, $data) {
            if (isset($data['slug']) && $data['slug'] !== $template->slug) {
                TemplateSlugRedirect::query()->where('slug', $data['slug'])->delete();   // reclaiming an old URL
                TemplateSlugRedirect::query()->updateOrCreate(['slug' => $template->slug], ['template_id' => $template->id]);
                if (str_starts_with((string) $template->preview_url, "/api/templates/{$template->slug}/")) {
                    $data['preview_url'] = str_replace("/api/templates/{$template->slug}/", "/api/templates/{$data['slug']}/", $template->preview_url);
                }
            }
            $template->fill($data)->save();
        });

        return response()->json($this->row($template->fresh('category')));
    }

    public function archive(Template $template): JsonResponse
    {
        $template->forceFill(['status' => 'ARCHIVED'])->save();

        return response()->json(['ok' => true]);
    }

    /** Restore an accidentally removed template from the admin recovery view. */
    public function restore(string $template): JsonResponse
    {
        $record = Template::withTrashed()->findOrFail($template);
        $record->restore();

        return response()->json(['ok' => true]);
    }

    /** Bulk recovery for a deployment where multiple templates were removed unintentionally. */
    public function restoreDeleted(): JsonResponse
    {
        $count = Template::onlyTrashed()->whereNull('owner_id')->restore();

        return response()->json(['ok' => true, 'restored' => $count]);
    }

    /** Duplicate the current editable design and metadata into a new, unpublished draft. */
    public function duplicate(Template $template): JsonResponse
    {
        $version = $template->currentVersion()->first();
        $document = $template->draft_document ?? $version?->document;
        abort_if(! $document, 422, 'This template has no design to duplicate yet.');

        $title = mb_substr(trim($template->title), 0, 112).' (Copy)';
        $baseSlug = Str::slug($title) ?: 'template-copy';
        $slug = mb_substr($baseSlug, 0, 80);
        $suffix = 2;
        while (Template::where('slug', $slug)->exists() || TemplateSlugRedirect::where('slug', $slug)->exists()) {
            $tail = '-'.$suffix++;
            $slug = mb_substr($baseSlug, 0, 80 - mb_strlen($tail)).$tail;
        }

        $copy = Template::create([
            'slug' => $slug,
            'title' => $title,
            'description' => $template->description,
            'seo_title' => $template->seo_title,
            'seo_description' => $template->seo_description,
            'seo_keywords' => $template->seo_keywords,
            'category_id' => $template->category_id,
            'status' => 'DRAFT',
            'access' => $template->access,
            'price_cents' => $template->price_cents,
            'currency' => $template->currency,
            'width' => $template->width,
            'height' => $template->height,
            'unit' => $template->unit,
            'size_label' => $template->size_label,
            'orientation' => $template->orientation,
            'page_count' => count($document['pages'] ?? []),
            'tags' => $template->tags ?? [],
            'preview_url' => '/placeholder.svg',
            'draft_document' => $document,
            'draft_fields' => $template->draft_fields ?? $version?->fields ?? [],
            'draft_updated_at' => now(),
            'is_featured' => false,
            'featured_rank' => null,
            'view_count' => 0,
            'is_private' => $template->is_private,
            'allow_guest_download' => $template->allow_guest_download,
            'access_days' => $template->access_days,
            'available_formats' => $template->available_formats,
            'available_sizes' => $template->available_sizes,
        ]);

        if ($template->thumbnail_key && Storage::disk('local')->exists($template->thumbnail_key)) {
            $thumbnailKey = "template-thumbnails/{$copy->id}-copy.jpg";
            if (Storage::disk('local')->copy($template->thumbnail_key, $thumbnailKey)) {
                $copy->forceFill(['thumbnail_key' => $thumbnailKey])->save();
            }
        }

        return response()->json(['id' => $copy->id, 'slug' => $copy->slug], 201);
    }

    public function destroy(Template $template): JsonResponse
    {
        $template->delete();

        return response()->json(['ok' => true, 'message' => 'Template removed from the catalogue. Existing customer designs and purchase history are preserved.']);
    }

    private function row(Template $t): array
    {
        return [
            ...$t->cardArray(),
            'status' => $t->status,
            'description' => $t->description,
            'seoTitle' => $t->seo_title,
            'seoDescription' => $t->seo_description,
            'seoKeywords' => $t->seo_keywords,
            'tags' => $t->tags ?? [],
            'categoryId' => $t->category_id,
            'featuredRank' => $t->featured_rank,
            'uploadedThumbnailUrl' => Template::thumbnailUrl($t),
            'isFeatured' => $t->is_featured,
            'isPrivate' => $t->is_private,
            'allowGuestDownload' => $t->allow_guest_download,
            'accessDays' => $t->access_days,
            'availableFormats' => $t->downloadFormats(),
            'availableSizes' => $t->downloadSizes(),
            'viewCount' => $t->view_count,
            'hasDraft' => $t->draft_document !== null,
            'layoutMode' => ($t->draft_document ?? $t->currentVersion?->document)['variantMode'] ?? (count(($t->draft_document ?? $t->currentVersion?->document)['pages'] ?? []) > 1 ? 'PAGES' : 'SIZES'),
            // True when the saved draft differs from what is live (same hash publish() stores).
            'hasUnpublishedChanges' => $this->hasUnpublishedChanges($t, $t->currentVersion),
            'currentVersionId' => $t->current_version_id,
            'updatedAt' => $t->updated_at?->toIso8601String(),
            'deletedAt' => $t->deleted_at?->toIso8601String(),
            // For the admin grid's live preview: the working draft if there is one, else the published version.
            'design' => [
                'document' => $t->draft_document ?? $t->currentVersion?->document,
                'fields' => $t->draft_fields ?? $t->currentVersion?->fields ?? [],
            ],
        ];
    }
}
