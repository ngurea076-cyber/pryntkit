<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Event features are for creator accounts (staff are always allowed).
 * Anonymous requests pass through so the auth middleware returns 401 first.
 */
class EnsureCreator
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();

        if ($user && ! $user->canUseEventFeatures()) {
            abort(403, 'Event features are part of creator accounts. Switch to a creator account in Account settings.');
        }

        return $next($request);
    }
}
