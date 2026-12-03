<?php

use App\Http\Controllers\Auth\GoogleController;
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
