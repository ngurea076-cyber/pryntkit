<?php

use App\Http\Controllers\PryntKitWebhookController;
use App\Http\Controllers\PosterController;
use Illuminate\Support\Facades\Route;

// Add to routes/web.php.
Route::middleware('auth')->post('/tickets/{ticket}/poster', [PosterController::class, 'launch'])->name('tickets.poster');
Route::post('/webhooks/pryntkit', PryntKitWebhookController::class)->name('webhooks.pryntkit');
