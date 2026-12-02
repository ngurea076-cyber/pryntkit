<?php

namespace App\Http\Controllers;

use App\Models\Ticket;
use App\Services\PryntKitPosters;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use RuntimeException;

class PosterController extends Controller
{
    /**
     * "Create my poster" on the attendee's ticket page. The API call happens on the server; the
     * browser is only redirected to the single-use launch URL.
     */
    public function launch(Request $request, Ticket $ticket): RedirectResponse
    {
        // Only the ticket's owner may open its poster.
        abort_unless($ticket->user_id === $request->user()->id, 403);

        try {
            $url = PryntKitPosters::fromConfig()->launchUrl(
                campaignId: config('services.pryntkit.campaigns.'.$ticket->category_code) ?? config('services.pryntkit.campaigns.default'),
                eventId: $ticket->event->external_id,
                ticketId: $ticket->code,
                returnUrl: route('tickets.show', $ticket),
            );
        } catch (RuntimeException $e) {
            return back()->withErrors(['poster' => $e->getMessage()]);
        }

        return redirect()->away($url);
    }
}
