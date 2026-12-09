<?php

namespace App\Providers;

use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Foundation\Http\Middleware\ConvertEmptyStringsToNull;
use Illuminate\Foundation\Http\Middleware\TrimStrings;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        //
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        Mail::alwaysReplyTo(config('mail.support_address'), config('mail.from.name'));

        // Design documents and field values are stored exactly as sent: an empty image source,
        // an empty default or text with deliberate spaces must not be trimmed or nulled.
        $verbatim = fn (Request $r) => $r->is('api/admin/templates/*/draft', 'api/admin/templates/*/publish', 'api/designs', 'api/designs/*', 'api/organizer/my-templates/*', 'api/events/*/participations*');
        TrimStrings::skipWhen($verbatim);
        ConvertEmptyStringsToNull::skipWhen($verbatim);

        // Password-reset emails link to the SPA's reset page, not a Laravel view.
        ResetPassword::createUrlUsing(function ($user, string $token) {
            $frontend = rtrim((string) config('app.frontend_url'), '/');

            return $frontend.'/reset-password?'.http_build_query(['token' => $token, 'email' => $user->getEmailForPasswordReset()]);
        });
    }
}
