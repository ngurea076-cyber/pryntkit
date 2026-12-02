<?php

namespace App\Http\Controllers;

use App\Models\CampaignParticipation;
use App\Models\EventCampaign;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** Public attendee flow: open an event link, personalise the poster, finalise and download. */
class EventController extends Controller
{
    public function show(string $slug): JsonResponse
    {
        $campaign = EventCampaign::query()->with('templateVersion')->where('slug', $slug)->first();
        abort_if(! $campaign, 404, 'Event not found');
        abort_unless($campaign->isLive(), 403, 'This event is not open right now.');

        $version = $campaign->templateVersion;

        return response()->json([
            'slug' => $campaign->slug,
            'title' => $campaign->title,
            'description' => $campaign->description,
            'open' => $campaign->hasCapacity(),
            'accessMode' => $campaign->access_mode,
            'requiresInvite' => $campaign->access_mode === 'INVITE',
            'fields' => $version?->fields ?? [],
            'fieldPolicy' => $campaign->field_policy,
            'document' => $version?->document,
        ]);
    }

    public function participate(Request $request, string $slug): JsonResponse
    {
        $campaign = $this->liveCampaign($slug);
        abort_unless($campaign->hasCapacity(), 403, 'This event is full.');

        $data = $request->validate([
            'name' => ['nullable', 'string', 'max:120'],
            'email' => ['nullable', 'email', 'max:255'],
            'values' => ['required', 'array'],
        ]);

        // Invite-only campaigns require a matching email.
        if ($campaign->access_mode === 'INVITE' && ! $campaign->emailAllowed($data['email'] ?? null)) {
            abort(403, 'This event is invite only. Use the email address you were invited with.');
        }

        $participation = CampaignParticipation::create([
            'campaign_id' => $campaign->id,
            'name' => $data['name'] ?? null,
            'email' => $data['email'] ?? null,
            'values' => $data['values'],
            'token' => Str::random(40),
            'status' => 'DRAFT',
        ]);

        return response()->json(['id' => $participation->id, 'token' => $participation->token], 201);
    }

    public function updateParticipation(Request $request, string $slug, CampaignParticipation $participation): JsonResponse
    {
        $this->authorizeToken($request, $slug, $participation);
        $data = $request->validate(['values' => ['required', 'array'], 'name' => ['nullable', 'string', 'max:120'], 'email' => ['nullable', 'email', 'max:255']]);
        abort_if($participation->status === 'FINALIZED', 409, 'This poster is already finalised.');

        $participation->fill($data)->save();

        return response()->json(['ok' => true]);
    }

    /** Finalise the poster — consumes one capacity slot atomically. */
    public function finalize(Request $request, string $slug, CampaignParticipation $participation): JsonResponse
    {
        $campaign = $this->authorizeToken($request, $slug, $participation);

        if ($participation->status !== 'FINALIZED') {
            DB::transaction(function () use ($campaign, $participation) {
                $fresh = EventCampaign::query()->whereKey($campaign->id)->lockForUpdate()->first();
                abort_unless($fresh->hasCapacity(), 403, 'This event is now full.');
                if ($fresh->capacity !== null) {
                    $fresh->increment('used');
                }
                $participation->forceFill(['status' => 'FINALIZED', 'finalized_at' => now()])->save();
            });
        }

        return response()->json($this->poster($campaign, $participation));
    }

    public function posterData(Request $request, string $slug, CampaignParticipation $participation): JsonResponse
    {
        $campaign = $this->authorizeToken($request, $slug, $participation);

        return response()->json($this->poster($campaign, $participation));
    }

    private function poster(EventCampaign $campaign, CampaignParticipation $participation): array
    {
        $version = $campaign->templateVersion()->first();

        return [
            'values' => $participation->values,
            'status' => $participation->status,
            'fields' => $version?->fields ?? [],
            'document' => $version?->document,
        ];
    }

    private function liveCampaign(string $slug): EventCampaign
    {
        $campaign = EventCampaign::query()->where('slug', $slug)->first();
        abort_if(! $campaign, 404, 'Event not found');
        abort_unless($campaign->isLive(), 403, 'This event is not open right now.');

        return $campaign;
    }

    private function authorizeToken(Request $request, string $slug, CampaignParticipation $participation): EventCampaign
    {
        $campaign = EventCampaign::query()->where('slug', $slug)->first();
        abort_if(! $campaign || $participation->campaign_id !== $campaign->id, 404);
        $token = $request->header('X-Poster-Token') ?? $request->input('token');
        abort_unless($token && hash_equals($participation->token, $token), 403, 'Invalid poster token.');

        return $campaign;
    }
}
