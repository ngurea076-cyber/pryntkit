<?php

namespace App\Console\Commands;

use App\Mail\PromotionMail;
use App\Models\Campaign;
use App\Models\User;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\URL;

class SendPromotionEmails extends Command
{
    protected $signature = 'emails:send-promotions';

    protected $description = 'Send active promotions to customers who opted in to email offers';

    public function handle(): int
    {
        $campaigns = Campaign::query()->where('status', 'ACTIVE')->whereNull('promotion_email_sent_at')
            ->where('starts_at', '<=', now())->where(fn ($q) => $q->whereNull('ends_at')->orWhere('ends_at', '>', now()))->get();

        foreach ($campaigns as $campaign) {
            try {
                User::query()->where('marketing_opt_in', true)->whereNotNull('email_verified_at')->orderBy('id')
                    ->chunkById(100, function ($users) use ($campaign) {
                        foreach ($users as $user) {
                            $unsubscribeUrl = URL::temporarySignedRoute(
                                'email.unsubscribe', now()->addYears(10), ['user' => $user->id],
                            );
                            Mail::to($user->email)->send(new PromotionMail($campaign, $unsubscribeUrl));
                        }
                    });
                $campaign->forceFill(['promotion_email_sent_at' => now()])->save();
                $this->info("Sent promotion email campaign: {$campaign->name}");
            } catch (\Throwable $e) {
                Log::error('Could not send a promotion email campaign.', ['campaign_id' => $campaign->id, 'exception' => $e::class]);
                $this->error("Could not send emails for campaign {$campaign->id}.");
            }
        }

        return self::SUCCESS;
    }
}
