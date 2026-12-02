<?php

use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        // API routes must return JSON 401 responses when the session is missing.
        // Laravel's default guest redirect targets a `login` route, which this
        // SPA does not define and otherwise turns an unauthenticated API call
        // into a server error.
        $middleware->redirectGuestsTo(
            fn (Request $request) => $request->is('api/*') || $request->expectsJson()
                ? null
                : '/sign-in',
        );

        // SPA cookie authentication: frontend requests from SANCTUM_STATEFUL_DOMAINS
        // are treated as stateful (session cookie) rather than token-based.
        $middleware->statefulApi();

        $middleware->alias([
            'permission' => \App\Http\Middleware\EnsurePermission::class,
            'creator' => \App\Http\Middleware\EnsureCreator::class,
        ]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*') || $request->expectsJson(),
        );
    })->create();
