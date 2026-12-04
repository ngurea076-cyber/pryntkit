<?php

namespace App\Services;

use App\Models\Template;
use App\Models\User;
use Illuminate\Support\Facades\DB;

/**
 * Central access rules for templates:
 *  - FREE templates: anyone may edit; downloading requires login unless guest downloads are enabled.
 *  - PREMIUM templates: editing and downloading require a paid entitlement.
 *  - PRIVATE templates (invite only): require a "USE" share, and premium access still requires payment.
 */
class AccessService
{
    /** An unexpired, active entitlement exists for this user + template. */
    public function hasActiveEntitlement(?string $userId, string $templateId): bool
    {
        if (! $userId) {
            return false;
        }

        $now = now();

        return DB::table('entitlements')
            ->where('user_id', $userId)
            ->where('template_id', $templateId)
            ->where('starts_at', '<=', $now)
            ->where('expires_at', '>', $now)
            ->exists();
    }

    /** Highest active share permission for an email on a template: 'USE', 'VIEW' or null. */
    public function sharePermission(?string $email, string $templateId): ?string
    {
        if (! $email) {
            return null;
        }

        $now = now();
        $perms = DB::table('template_shares')
            ->where('template_id', $templateId)
            ->where('email', mb_strtolower($email))
            ->whereNull('revoked_at')
            ->where(fn ($q) => $q->whereNull('expires_at')->orWhere('expires_at', '>', $now))
            ->pluck('permission');

        if ($perms->contains('USE')) {
            return 'USE';
        }

        return $perms->contains('VIEW') ? 'VIEW' : null;
    }

    public function canEdit(?User $user, Template $template): bool
    {
        if ($template->is_private) {
            return $this->hasPrivateUsePermission($user, $template)
                && ($template->access !== 'PREMIUM' || $this->premiumAllowed($user, $template));
        }
        if ($template->access === 'FREE') {
            return true;
        }

        return $user !== null && $this->premiumAllowed($user, $template);
    }

    public function canDownload(?User $user, Template $template): bool
    {
        if ($user === null) {
            return ! $template->is_private && $template->access === 'FREE' && $template->allow_guest_download;
        }
        if ($template->is_private) {
            return $this->hasPrivateUsePermission($user, $template)
                && ($template->access !== 'PREMIUM' || $this->premiumAllowed($user, $template));
        }
        if ($template->access === 'FREE') {
            return true;
        }

        return $this->premiumAllowed($user, $template);
    }

    /** Can this user open the template in the editor at all (visibility + access)? */
    public function canOpenForEditing(?User $user, Template $template): bool
    {
        $visible = $template->status === 'PUBLISHED'
            || ($user && ($user->isStaff() || $template->owner_id === $user->id))
            || ($template->is_private && $this->sharePermission($user?->email, $template->id) !== null);

        return $visible && $this->canEdit($user, $template);
    }

    private function premiumAllowed(User $user, Template $template): bool
    {
        return $user->isStaff()
            || ($template->owner_id && $template->owner_id === $user->id)
            || $this->hasActiveEntitlement($user->id, $template->id);
    }

    private function hasPrivateUsePermission(?User $user, Template $template): bool
    {
        if (! $user) {
            return false;
        }

        return $user->isStaff()
            || $template->owner_id === $user->id
            || $this->sharePermission($user->email, $template->id) === 'USE';
    }
}
