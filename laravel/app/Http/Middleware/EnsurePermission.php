<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Route guard: require one or more "resource:action" permissions.
 *
 * Usage: ->middleware('permission:template:read') or 'permission:template:read,template:update'.
 * Every listed permission must be granted (union across the user's roles).
 */
class EnsurePermission
{
    public function handle(Request $request, Closure $next, string ...$permissions): Response
    {
        $user = $request->user();

        if (! $user) {
            abort(401, 'Authentication required');
        }

        $request_map = [];
        foreach ($permissions as $perm) {
            [$resource, $action] = array_pad(explode(':', $perm, 2), 2, null);
            if ($resource && $action) {
                $request_map[$resource][] = $action;
            }
        }

        if (! $user->hasPermission($request_map)) {
            abort(403, 'You do not have permission to do this.');
        }

        return $next($request);
    }
}
