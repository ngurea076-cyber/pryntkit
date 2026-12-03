<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Support\Facades\Mail;
use Throwable;

class TestMailDelivery extends Command
{
    protected $signature = 'mail:test {recipient : Email address to receive the SMTP test message}';

    protected $description = 'Send a one-off SMTP test email to the given address';

    public function handle(): int
    {
        $recipient = (string) $this->argument('recipient');
        if (! filter_var($recipient, FILTER_VALIDATE_EMAIL)) {
            $this->error('Provide a valid recipient email address.');

            return self::INVALID;
        }

        try {
            Mail::raw('This is a PryntKit SMTP delivery test. If you received it, outgoing email is working.', function ($message) use ($recipient) {
                $message->to($recipient)->subject('PryntKit SMTP test');
            });
        } catch (Throwable $exception) {
            report($exception);
            $this->error('The SMTP test failed. Check MAIL_* settings and storage/logs/laravel.log for the transport error.');

            return self::FAILURE;
        }

        $this->info("SMTP accepted a test email for {$recipient}. Check the inbox and spam folder.");

        return self::SUCCESS;
    }
}
