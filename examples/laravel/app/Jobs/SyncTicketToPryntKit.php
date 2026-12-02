<?php

namespace App\Jobs;

use App\Models\Ticket;
use App\Services\PryntKitPosters;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;

/**
 * Dispatch after a ticket is created, updated, transferred, cancelled or refunded:
 *   SyncTicketToPryntKit::dispatch($ticket, 'ticket.refunded');
 */
class SyncTicketToPryntKit implements ShouldQueue
{
    use Queueable;

    public int $tries = 5;

    public function __construct(public Ticket $ticket, public string $event = 'ticket.updated')
    {
    }

    public function handle(): void
    {
        $t = $this->ticket->fresh();

        PryntKitPosters::fromConfig()->syncTickets([[
            'externalEventId' => $t->event->external_id,
            'externalTicketId' => $t->code,
            'event' => $this->event,
            'status' => strtoupper($t->status), // VALID, CHECKED_IN, CANCELLED, REFUNDED, REVOKED, TRANSFERRED
            'categoryId' => $t->category_code,
            'categoryName' => $t->category_name,
            // Only what the poster needs. Never send email, phone or payment details.
            'attendee' => ['name' => $t->holder_name, 'role' => $t->holder_title, 'organization' => $t->holder_company],
            // Monotonic version: the row's updated_at in milliseconds, so older jobs can't overwrite newer data.
            'version' => (int) $t->updated_at->getPreciseTimestamp(3),
        ]]);
    }
}
