<?php

namespace App\Mail;

use App\Models\Template;
use App\Models\User;
use Illuminate\Bus\Queueable;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Queue\SerializesModels;

class AccessExpiryReminderMail extends Mailable
{
    use Queueable, SerializesModels;

    public function __construct(public User $user, public Template $template, public string $expiresAt) {}

    public function envelope(): Envelope
    {
        return new Envelope(subject: 'Your PryntKit access expires in 24 hours');
    }

    public function content(): Content
    {
        return new Content(view: 'emails.access-expiry-reminder');
    }
}
