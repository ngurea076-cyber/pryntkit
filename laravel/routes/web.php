<?php

use App\Http\Controllers\Auth\GoogleController;
use App\Models\Template;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| Google OAuth (full-page browser redirects, not XHR)
|--------------------------------------------------------------------------
| Registered in the web group so they always have a session: the callback
| arrives from accounts.google.com, which Sanctum's stateful-API check does
| not treat as the SPA. URLs stay under /api/auth/google/* so the redirect URI
| registered with Google does not change.
*/
Route::prefix('api/auth/google')->middleware('throttle:20,1')->group(function () {
    Route::get('redirect', [GoogleController::class, 'redirect']);
    Route::get('callback', [GoogleController::class, 'callback']);
});

Route::get('/email/unsubscribe/{user}', function (Request $request, User $user) {
    abort_unless($request->hasValidSignature(), 403);
    $user->forceFill(['marketing_opt_in' => false])->save();

    return response()->view('emails.unsubscribed');
})->name('email.unsubscribe');

// Serve crawler-readable Open Graph metadata for shareable template pages.
Route::get('/templates/{slug}', function (string $slug) {
    $htmlPath = public_path('index.html');
    abort_unless(is_file($htmlPath), 404);
    $html = file_get_contents($htmlPath);
    abort_if($html === false, 500);

    $template = Template::query()->published()->where('slug', $slug)->first();
    if ($template) {
        $origin = rtrim((string) config('app.url'), '/');
        $url = $origin.'/templates/'.rawurlencode($template->slug);
        $title = $template->seo_title ?: $template->title.' | PryntKit';
        $description = $template->seo_description ?: ($template->description ?: 'Customize '.$template->title.' online with PryntKit.');
        $image = Template::thumbnailUrl($template) ?? Template::apiUrl($template->preview_url);
        $escape = static fn (?string $value): string => htmlspecialchars((string) $value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
        $social = implode("\n    ", array_filter([
            '<title>'.$escape($title).'</title>',
            '<meta name="description" content="'.$escape($description).'">',
            '<link rel="canonical" href="'.$escape($url).'">',
            '<meta property="og:type" content="website">',
            '<meta property="og:site_name" content="PryntKit">',
            '<meta property="og:title" content="'.$escape($title).'">',
            '<meta property="og:description" content="'.$escape($description).'">',
            '<meta property="og:url" content="'.$escape($url).'">',
            $image ? '<meta property="og:image" content="'.$escape($image).'">' : null,
            $image ? '<meta property="og:image:alt" content="'.$escape($template->title).' template preview">' : null,
            '<meta name="twitter:card" content="summary_large_image">',
            '<meta name="twitter:title" content="'.$escape($title).'">',
            '<meta name="twitter:description" content="'.$escape($description).'">',
            $image ? '<meta name="twitter:image" content="'.$escape($image).'">' : null,
        ]));
        $html = str_replace('</head>', "    ".$social."\n  </head>", $html);
    }

    return response($html, 200, [
        'Content-Type' => 'text/html; charset=UTF-8',
        'Cache-Control' => 'public, max-age=60, stale-while-revalidate=300',
    ]);
})->where('slug', '[^/]+');

/*
|--------------------------------------------------------------------------
| SPA host
|--------------------------------------------------------------------------
| In production the React SPA is built into public/ (copy spa/dist/* there).
| Any non-API path returns index.html so client-side routing works; if the
| build is not present yet, the default Laravel welcome page is shown.
*/
Route::get('/{any?}', function () {
    $spa = public_path('index.html');

    return file_exists($spa) ? response()->file($spa) : view('welcome');
})->where('any', '^(?!api|sanctum|storage).*$');
