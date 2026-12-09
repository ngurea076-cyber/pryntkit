<?php

namespace App\Http\Controllers;

use App\Models\Template;
use App\Models\TemplateShare;
use App\Mail\TemplateInvitationMail;
use App\Services\AccessService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Illuminate\Validation\Rule;

class SharingController extends Controller
{
    public function __construct(private AccessService $access) {}

    // ── Admin: manage invitations on a template ───────────────────

    public function list(Template $template): JsonResponse
    {
        $shares = TemplateShare::query()->where('template_id', $template->id)->orderByDesc('created_at')->get();

        return response()->json($shares->map(fn (TemplateShare $s) => $this->shareArray($s))->all());
    }

    public function invite(Request $request, Template $template): JsonResponse
    {
        $data = $request->validate([
            'email' => ['required', 'email', 'max:255'],
            'permission' => ['sometimes', Rule::in(['VIEW', 'USE'])],
            'expires_at' => ['sometimes', 'nullable', 'date'],
        ]);

        $share = TemplateShare::query()->updateOrCreate(
            ['template_id' => $template->id, 'email' => mb_strtolower($data['email'])],
            [
                'permission' => $data['permission'] ?? 'USE',
                'expires_at' => $data['expires_at'] ?? null,
                'revoked_at' => null,
                'invited_by_id' => $request->user()->id,
            ],
        );

        $emailSent = false;
        try {
            $invitationUrl = rtrim((string) config('app.frontend_url'), '/').'/shared/'.$template->slug;
            Mail::to($share->email)->send(new TemplateInvitationMail(
                $template,
                $request->user()->name,
                $invitationUrl,
            ));
            $emailSent = true;
        } catch (\Throwable $e) {
            Log::error('Could not send a design invitation email.', [
                'template_id' => $template->id,
                'share_id' => $share->id,
                'exception' => $e::class,
            ]);
        }

        return response()->json([...$this->shareArray($share), 'emailSent' => $emailSent], 201);
    }

    public function revoke(Template $template, TemplateShare $share): JsonResponse
    {
        abort_if($share->template_id !== $template->id, 404);
        $share->forceFill(['revoked_at' => now()])->save();

        return response()->json(['ok' => true]);
    }

    // ── Me: templates shared with my email ────────────────────────

    public function mine(Request $request): JsonResponse
    {
        $email = mb_strtolower($request->user()->email);
        $now = now();

        $shares = TemplateShare::query()
            ->where('email', $email)
            ->whereNull('revoked_at')
            ->where(fn ($q) => $q->whereNull('expires_at')->orWhere('expires_at', '>', $now))
            ->get()
            ->keyBy('template_id');

        $templates = Template::query()->whereIn('id', $shares->keys())->with('category:id,slug,name')->get();

        return response()->json($templates->map(function (Template $t) use ($email, $shares) {
            $share = $shares->get($t->id);

            return [
                ...$t->cardArray(),
                'permission' => $this->access->sharePermission($email, $t->id),
                'shareCreatedAt' => $share?->created_at?->toIso8601String(),
                'shareExpiresAt' => $share?->expires_at?->toIso8601String(),
            ];
        })->all());
    }

    public function show(Request $request, string $slug): JsonResponse
    {
        $template = Template::query()->with(['category:id,slug,name', 'currentVersion'])->where('slug', $slug)->first();
        abort_if(! $template, 404, 'Template not found');

        $permission = $this->access->sharePermission(mb_strtolower($request->user()->email), $template->id);
        abort_if(! $permission && ! $request->user()->isStaff(), 403, 'This template is not shared with you.');

        $version = $template->currentVersion;

        return response()->json([
            ...$template->cardArray(),
            'permission' => $permission,
            'canUse' => $this->access->canOpenForEditing($request->user(), $template),
            'version' => $version ? ['id' => $version->id, 'document' => $version->document, 'fields' => $version->fields] : null,
        ]);
    }

    private function shareArray(TemplateShare $s): array
    {
        return [
            'id' => $s->id,
            'email' => $s->email,
            'permission' => $s->permission,
            'expiresAt' => $s->expires_at?->toIso8601String(),
            'revokedAt' => $s->revoked_at?->toIso8601String(),
            'createdAt' => $s->created_at?->toIso8601String(),
        ];
    }
}
