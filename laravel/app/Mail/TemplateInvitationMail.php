<?php

namespace App\Mail;

use App\Models\Template;
use Illuminate\Bus\Queueable;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Queue\SerializesModels;

class TemplateInvitationMail extends Mailable
{
    use Queueable, SerializesModels;

    public function __construct(public Template $template, public string $inviterName, public string $invitationUrl) {}

    public function envelope(): Envelope
    {
        return new Envelope(subject: "{$this->inviterName} invited you to use a PryntKit design");
    }

    public function content(): Content
    {
        return new Content(view: 'emails.template-invitation');
    }
}
