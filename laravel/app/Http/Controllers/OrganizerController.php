<?php

namespace App\Http\Controllers;

use App\Models\EventCampaign;
use App\Models\Template;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class OrganizerController extends Controller
{
    /** Published templates the organizer can base a campaign on. */
    public function usableTemplates(Request $request): JsonResponse
    {
        $templates = Template::query()->usableBy($request->user()->id)
            ->with('category:id,slug,name')->orderByDesc('published_at')->limit(60)->get();

        return response()->json($templates->map(fn (Template $t) => $t->cardArray())->all());
    }

    public function index(Request $request): JsonResponse
    {
        $campaigns = EventCampaign::query()->where('owner_id', $request->user()->id)
            ->withCount('participations')->orderByDesc('created_at')->get();

        return response()->json($campaigns->map(fn (EventCampaign $c) => $this->row($c))->all());
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'template_id' => ['required', 'uuid'],
            'title' => ['required', 'string', 'max:160'],
            'description' => ['nullable', 'string', 'max:500'],
            'capacity' => ['nullable', 'integer', 'min:1', 'max:1000000'],
            'access_mode' => ['sometimes', Rule::in(['LINK', 'INVITE'])],
            'invited_emails' => ['sometimes', 'array'],
            'invited_emails.*' => ['email'],
        ]);

        $template = Template::query()->usableBy($request->user()->id)->find($data['template_id']);
        abort_if(! $template, 404, 'Template not available');

        $campaign = EventCampaign::create([
            'owner_id' => $request->user()->id,
            'template_id' => $template->id,
            'template_version_id' => $template->current_version_id,
            'slug' => $this->uniqueSlug($data['title']),
            'title' => $data['title'],
            'description' => $data['description'] ?? null,
            'status' => 'DRAFT',
            'access_mode' => $data['access_mode'] ?? 'LINK',
            'invited_emails' => $this->normaliseEmails($data['invited_emails'] ?? []),
            'capacity' => $data['capacity'] ?? null,
            'used' => 0,
        ]);

        return response()->json($this->row($campaign), 201);
    }

    public function show(Request $request, EventCampaign $campaign): JsonResponse
    {
        $this->authorizeOwner($request, $campaign);

        return response()->json($this->row($campaign->loadCount('participations')));
    }

    public function update(Request $request, EventCampaign $campaign): JsonResponse
    {
        $this->authorizeOwner($request, $campaign);

        $data = $request->validate([
            'title' => ['sometimes', 'string', 'max:160'],
            'description' => ['sometimes', 'nullable', 'string', 'max:500'],
            'status' => ['sometimes', Rule::in(['DRAFT', 'ACTIVE', 'PAUSED', 'ENDED'])],
            'access_mode' => ['sometimes', Rule::in(['LINK', 'INVITE'])],
            'invited_emails' => ['sometimes', 'array'],
            'invited_emails.*' => ['email'],
            'capacity' => ['sometimes', 'nullable', 'integer', 'min:0', 'max:1000000'],
            'field_policy' => ['sometimes', 'nullable', 'array'],
        ]);

        if (isset($data['invited_emails'])) {
            $data['invited_emails'] = $this->normaliseEmails($data['invited_emails']);
        }

        $campaign->fill($data)->save();

        return response()->json($this->row($campaign->loadCount('participations')));
    }

    public function participants(Request $request, EventCampaign $campaign): JsonResponse
    {
        $this->authorizeOwner($request, $campaign);

        $rows = $campaign->participations()->orderByDesc('created_at')->limit(500)->get();

        return response()->json($rows->map(fn ($p) => [
            'id' => $p->id, 'name' => $p->name, 'email' => $p->email,
            'status' => $p->status, 'createdAt' => $p->created_at?->toIso8601String(),
        ])->all());
    }

    private function authorizeOwner(Request $request, EventCampaign $campaign): void
    {
        abort_if($campaign->owner_id !== $request->user()->id && ! $request->user()->isStaff(), 404);
    }

    private function uniqueSlug(string $title): string
    {
        $base = Str::slug($title) ?: 'event';
        $slug = $base.'-'.Str::lower(Str::random(5));
        while (EventCampaign::query()->where('slug', $slug)->exists()) {
            $slug = $base.'-'.Str::lower(Str::random(5));
        }

        return $slug;
    }

    /** @param string[] $emails */
    private function normaliseEmails(array $emails): array
    {
        return array_values(array_unique(array_map(fn ($e) => mb_strtolower(trim($e)), array_filter($emails))));
    }

    private function row(EventCampaign $c): array
    {
        return [
            'id' => $c->id,
            'slug' => $c->slug,
            'title' => $c->title,
            'description' => $c->description,
            'status' => $c->status,
            'accessMode' => $c->access_mode,
            'invitedEmails' => $c->invited_emails ?? [],
            'capacity' => $c->capacity,
            'used' => $c->used,
            'participants' => $c->participations_count ?? $c->participations()->count(),
            'templateId' => $c->template_id,
            'shareUrl' => '/events/'.$c->slug,
            'embedUrl' => '/embed/events/'.$c->slug,
            'createdAt' => $c->created_at?->toIso8601String(),
        ];
    }
}
