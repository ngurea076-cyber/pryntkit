<?php

namespace App\Console\Commands;

use App\Mail\AccessExpiryReminderMail;
use App\Models\Template;
use App\Models\User;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Carbon;

class SendAccessExpiryReminders extends Command
{
    protected $signature = 'emails:send-access-expiry-reminders';

    protected $description = 'Queue one reminder email about 24 hours before premium access expires';

    public function handle(): int
    {
        $now = now();
        $rows = DB::table('entitlements as e')
            ->whereNull('e.expiry_reminder_sent_at')
            ->where('e.expires_at', '>', $now)
            ->where('e.expires_at', '<=', $now->copy()->addHours(24))
            ->where('e.expires_at', '>', $now->copy()->addHours(23))
            ->whereNotExists(function ($query) {
                $query->selectRaw('1')->from('entitlements as later')
                    ->whereColumn('later.user_id', 'e.user_id')
                    ->whereColumn('later.template_id', 'e.template_id')
                    ->whereColumn('later.expires_at', '>', 'e.expires_at');
            })
            ->orderBy('e.expires_at')->limit(500)->get(['e.id', 'e.user_id', 'e.template_id', 'e.expires_at']);

        foreach ($rows as $row) {
            try {
                $user = User::query()->find($row->user_id);
                $template = Template::query()->find($row->template_id);
                if (! $user || ! $template) {
                    continue;
                }

                Mail::to($user->email)->queue(new AccessExpiryReminderMail(
                    $user,
                    $template,
                    Carbon::parse($row->expires_at)->timezone('Africa/Nairobi')->format('j M Y, g:i a'),
                ));
                DB::table('entitlements')->where('id', $row->id)->whereNull('expiry_reminder_sent_at')
                    ->update(['expiry_reminder_sent_at' => now()]);
            } catch (\Throwable $e) {
                Log::error('Could not queue an access expiry reminder.', ['entitlement_id' => $row->id, 'exception' => $e::class]);
            }
        }

        return self::SUCCESS;
    }
}
