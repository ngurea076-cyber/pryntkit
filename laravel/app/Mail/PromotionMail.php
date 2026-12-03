<?php

namespace App\Mail;

use App\Models\Campaign;
use Illuminate\Bus\Queueable;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Queue\SerializesModels;

class PromotionMail extends Mailable
{
    use Queueable, SerializesModels;

    public function __construct(public Campaign $campaign, public string $unsubscribeUrl) {}

    public function envelope(): Envelope
    {
        return new Envelope(subject: 'A new PryntKit offer is here');
    }

    public function content(): Content
    {
        return new Content(view: 'emails.promotion');
    }
}
