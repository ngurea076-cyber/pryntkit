<?php

namespace App\Http\Controllers;

use App\Models\Design;
use App\Models\Entitlement;
use App\Models\Template;
use App\Models\Upload;
use App\Services\AccessService;
use App\Support\DesignSchema;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class DesignController extends Controller
{
    public function __construct(private AccessService $access) {}

    /** The signed-in user's designs, most recently edited first. */
    public function index(Request $request): JsonResponse
    {
        $designs = Design::query()
            ->where('user_id', $request->user()->id)
            ->with('template:id,slug,title,preview_url,access')
            ->orderByDesc('updated_at')->get();

        return response()->json($designs->map(fn (Design $d) => $this->summary($d))->all());
    }

    /**
     * Start a new design from a template (premium requires access). A guest's browser draft
     * (`values`, `title`) carries over when they sign in.
     */
    public function store(Request $request): JsonResponse
    {
        // Accept both snake_case and the original frontend's camelCase payload.
        $request->merge(array_filter([
            'template_id' => $request->input('template_id', $request->input('templateId')),
            'folder_id' => $request->input('folder_id', $request->input('folderId')),
        ], fn ($v) => $v !== null));

        $data = $request->validate([
            'template_id' => ['required', 'uuid'],
            'title' => ['sometimes', 'string', 'max:120'],
            'folder_id' => ['sometimes', 'nullable', 'uuid'],
            'values' => ['sometimes', 'array'],
        ]);

        $template = Template::query()->with('currentVersion')->find($data['template_id']);
        abort_if(! $template || ! $template->current_version_id || ! $template->currentVersion?->document, 404, 'Template version is unavailable. Please contact support.');

        // Visibility (published, owned, staff or shared) + access (free/premium/private).
        if (! $this->access->canOpenForEditing($request->user(), $template)) {
            abort(403, $template->access === 'PREMIUM'
                ? 'This is a premium template. Purchase it to start editing.'
                : 'You do not have access to this template.');
        }

        $existing = Design::query()->where('user_id', $request->user()->id)->where('template_id', $template->id)->orderByDesc('updated_at')->first();
        if ($existing) {
            $this->syncSharedDesignVersion($request, $existing);

            return response()->json($this->detail($request, $existing->load('template')));
        }

        // Carried-over guest values must still be valid for this version; otherwise start fresh.
        $fields = $template->currentVersion->fields ?? [];
        $values = $data['values'] ?? [];
        if ($values && (DesignSchema::valueErrors($fields, $values) || ! $this->ownsUploads($request, $fields, $values))) {
            $values = [];
        }

        $design = Design::create([
            'user_id' => $request->user()->id,
            'template_id' => $template->id,
            'template_version_id' => $template->current_version_id,
            'folder_id' => $data['folder_id'] ?? null,
            'title' => trim($data['title'] ?? '') ?: $template->title,
            // Start from the template's defaults so every field shows its starting text.
            'values' => (object) array_merge(DesignSchema::defaultValues($fields), $values),
            'revision' => 1,
        ]);

        return response()->json($this->detail($request, $design->load('template')), 201);
    }

    /** Create an independent copy; a paid template copy consumes a distinct, newly paid order item. */
    public function duplicate(Request $request, Design $design): JsonResponse
    {
        $this->authorizeOwner($request, $design);
        $template = $design->template;
        abort_if(! $template, 404, 'Template not found.');
        abort_unless($this->access->canOpenForEditing($request->user(), $template), 403, 'You need active access to duplicate this design.');

        $orderItemId = null;
        if ($template->access === 'PREMIUM' && ! $request->user()->isStaff() && $template->owner_id !== $request->user()->id) {
            $usedReceipts = Design::query()->whereNotNull('duplicate_order_item_id')->select('duplicate_order_item_id');
            $orderItemId = DB::table('order_items')
                ->join('orders', 'orders.id', '=', 'order_items.order_id')
                ->where('order_items.template_id', $template->id)
                ->where('orders.user_id', $request->user()->id)
                ->where('orders.status', 'PAID')
                ->where('orders.paid_at', '>', $design->created_at)
                ->whereNotIn('order_items.id', $usedReceipts)
                ->orderByDesc('orders.paid_at')->value('order_items.id');
            abort_if(! $orderItemId, 402, 'A new purchase is required to duplicate this premium design.');
        }

        $copy = Design::create([
            'user_id' => $request->user()->id,
            'template_id' => $design->template_id,
            'template_version_id' => $design->template_version_id,
            'folder_id' => $design->folder_id,
            'title' => $design->title.' (Copy)',
            'values' => (object) $design->values,
            'revision' => 1,
            'duplicate_order_item_id' => $orderItemId,
        ]);

        return response()->json($this->detail($request, $copy->load('template')), 201);
    }

    public function show(Request $request, Design $design): JsonResponse
    {
        $this->authorizeOwner($request, $design);
        $this->syncSharedDesignVersion($request, $design);

        return response()->json($this->detail($request, $design->load('template')));
    }

    /** Resolve a readable, owner-scoped URL for a saved design. */
    public function showBySlug(Request $request, string $slug): JsonResponse
    {
        $design = Design::query()->where('user_id', $request->user()->id)->where('slug', $slug)->firstOrFail();
        $this->syncSharedDesignVersion($request, $design);

        return response()->json($this->detail($request, $design->load('template')));
    }

    /**
     * Shared template users keep an editable copy, but reopening it should pick up the owner's
     * latest published layout (including added pages). Keep their values for fields that still
     * exist, and fill newly added fields from the latest template defaults.
     */
    private function syncSharedDesignVersion(Request $request, Design $design): void
    {
        $template = $design->template;
        $user = $request->user();
        if (! $template || ! $user || ! $template->is_private
            || $this->access->sharePermission($user->email, $template->id) !== 'USE') {
            return;
        }

        $latest = $template->currentVersion()->first();
        if (! $latest?->document || $latest->id === $design->template_version_id) {
            return;
        }

        $fields = $latest->fields ?? [];
        $keys = array_fill_keys(array_column($fields, 'key'), true);
        $values = array_intersect_key((array) ($design->values ?? []), $keys);
        $design->forceFill([
            'template_version_id' => $latest->id,
            'values' => (object) array_merge(DesignSchema::defaultValues($fields), $values),
            'revision' => $design->revision + 1,
        ])->save();
        $design->unsetRelation('templateVersion');
    }

    /** Save field values with optimistic concurrency (must send the current revision). */
    public function update(Request $request, Design $design): JsonResponse
    {
        $this->authorizeOwner($request, $design);

        $data = $request->validate([
            'values' => ['present', 'array'],
            'revision' => ['required', 'integer'],
            'title' => ['sometimes', 'string', 'max:120'],
        ]);

        $template = $design->template;
        abort_if(! $template, 404, 'Template not found');
        if (! $this->access->canEdit($request->user(), $template)) {
            return response()->json(['message' => 'Editing access has ended for this design', 'code' => 'ACCESS_EXPIRED'], 403);
        }

        if ($data['revision'] !== $design->revision) {
            return response()->json(['message' => 'This design was changed in another tab or device. Reload to continue.'], 409);
        }

        $fields = $design->templateVersion()->first()?->fields ?? [];
        if ($errors = DesignSchema::valueErrors($fields, $data['values'])) {
            return response()->json(['message' => 'Fix the highlighted fields to save.', 'errors' => array_map(fn ($m) => [$m], $errors)], 422);
        }
        if (! $this->ownsUploads($request, $fields, $data['values'])) {
            return response()->json(['message' => 'One of the photos is no longer available. Choose it again.'], 422);
        }

        $design->fill([
            'values' => (object) $data['values'],
            'title' => trim($data['title'] ?? '') ?: $design->title,
            'revision' => $design->revision + 1,
        ])->save();

        $design->revisions()->create([
            'revision' => $design->revision,
            'values' => (object) $data['values'],
        ]);

        return response()->json($this->detail($request, $design->load('template')));
    }

    /** Photos in image fields must be the customer's own uploads. */
    private function ownsUploads(Request $request, array $fields, array $values): bool
    {
        $ids = DesignSchema::referencedUploads($fields, $values);

        return ! $ids || Upload::whereIn('id', $ids)->where('user_id', $request->user()->id)->count() === count($ids);
    }

    public function destroy(Request $request, Design $design): JsonResponse
    {
        $this->authorizeOwner($request, $design);
        $design->delete();

        return response()->json(['ok' => true]);
    }

    private function authorizeOwner(Request $request, Design $design): void
    {
        abort_if($design->user_id !== $request->user()->id, 404, 'Design not found');
    }

    private function summary(Design $design): array
    {
        return [
            'id' => $design->id,
            'slug' => $design->slug,
            'templateId' => $design->template_id,
            'title' => $design->title,
            'revision' => $design->revision,
            'updatedAt' => $design->updated_at?->toIso8601String(),
            'template' => $design->template ? [
                'slug' => $design->template->slug,
                'title' => $design->template->title,
                'previewUrl' => \App\Models\Template::apiUrl($design->template->preview_url),
                'access' => $design->template->access,
            ] : null,
        ];
    }

    /** The editor's view of a design (matches EditorDesign in spa/src/components/editor/editor.tsx). */
    private function detail(Request $request, Design $design): array
    {
        $version = $design->templateVersion()->first();
        $t = $design->template;
        abort_if(! $version?->document || ! $t, 422, 'This design is missing its published template version.');

        // Existing customer designs keep their original document and field definitions, but
        // AI writing is template behavior. Carry the latest published opt-in to saved designs
        // too, so enabling AI on a template does not require customers to start a new design.
        $latestFieldsByKey = collect($t->currentVersion?->fields ?? [])->keyBy('key');
        $fields = collect($version->fields ?? [])->map(function (array $field) use ($latestFieldsByKey): array {
            $latest = $latestFieldsByKey->get($field['key']);
            if ($latest && ($field['type'] ?? null) === ($latest['type'] ?? null)) {
                $field['aiEnabled'] = (bool) ($latest['aiEnabled'] ?? false);
            }

            return $field;
        })->all();

        return [
            ...$this->summary($design),
            'templateId' => $design->template_id,
            'templateSlug' => $t?->slug,
            'templateVersionId' => $design->template_version_id,
            'folderId' => $design->folder_id,
            'values' => (object) array_merge(DesignSchema::defaultValues($fields), (array) ($design->values ?? [])),
            'fields' => $fields,
            'document' => $version?->document,
            'template' => $t ? [
                'slug' => $t->slug,
                'title' => $t->title,
                'access' => strtolower($t->access),
                'sizeLabel' => $t->size_label,
                'previewUrl' => Template::apiUrl($t->preview_url),
                'availableFormats' => $t->downloadFormats(),
                'availableSizes' => $t->downloadSizes(),
            ] : null,
            'access' => $t ? $this->accessFor($request, $t) : ['canEdit' => false, 'canDownload' => false, 'reason' => 'TEMPLATE_REMOVED', 'expiresAt' => null],
        ];
    }

    /** What the customer may do now, and why not (drives the editor's banners and buttons). */
    private function accessFor(Request $request, Template $t): array
    {
        $user = $request->user();
        $canEdit = $this->access->canEdit($user, $t);
        $canDownload = $this->access->canDownload($user, $t);
        $expiresAt = null;
        $reason = null;
        if ($t->access === 'PREMIUM' && ! $user->isStaff() && $t->owner_id !== $user->id) {
            $latest = Entitlement::query()->where('user_id', $user->id)->where('template_id', $t->id)->orderByDesc('expires_at')->first();
            $expiresAt = $latest?->expires_at;
            if (! $canEdit) {
                $reason = $latest ? 'ACCESS_EXPIRED' : 'PURCHASE_REQUIRED';
            }
        } elseif (! $canEdit && $t->is_private) {
            $reason = 'SHARE_ENDED';
        }

        return ['canEdit' => $canEdit, 'canDownload' => $canDownload, 'reason' => $reason, 'expiresAt' => $expiresAt?->toIso8601String()];
    }
}
