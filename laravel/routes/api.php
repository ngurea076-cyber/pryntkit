<?php

use App\Http\Controllers\AccountController;
use App\Http\Controllers\Admin\AdminBundleController;
use App\Http\Controllers\Admin\AdminCampaignController;
use App\Http\Controllers\Admin\AdminReportController;
use App\Http\Controllers\Admin\AdminTemplateController;
use App\Http\Controllers\Admin\AdminUserController;
use App\Http\Controllers\Admin\TemplateAssetController;
use App\Http\Controllers\Auth\AuthController;
use App\Http\Controllers\Auth\GoogleController;
use App\Http\Controllers\Auth\PasswordResetController;
use App\Http\Controllers\AiController;
use App\Http\Controllers\CatalogController;
use App\Http\Controllers\CheckoutController;
use App\Http\Controllers\CollectionController;
use App\Http\Controllers\ContactController;
use App\Http\Controllers\ContentController;
use App\Http\Controllers\DesignController;
use App\Http\Controllers\EngagementController;
use App\Http\Controllers\EventController;
use App\Http\Controllers\OrganizerController;
use App\Http\Controllers\OrganizerTemplateController;
use App\Http\Controllers\PaymentController;
use App\Http\Controllers\PrintOrderController;
use App\Http\Controllers\SharingController;
use App\Http\Controllers\UploadController;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| API routes (prefix /api)
|--------------------------------------------------------------------------
| First-party SPA authentication uses Laravel's web session middleware on the
| auth, organizer, account, and admin route groups. Public endpoints stay open.
*/

// ── Auth ──────────────────────────────────────────────────────────
// The first-party SPA shares this host. Run its auth endpoints through the
// normal web cookie/session/CSRF stack instead of conditionally adding it via
// Sanctum's stateful API middleware.
Route::prefix('auth')->middleware('web')->group(function () {
    Route::post('register', [AuthController::class, 'register'])->middleware('throttle:10,1');
    Route::post('login', [AuthController::class, 'login'])->middleware('throttle:10,1');
    Route::post('logout', [AuthController::class, 'logout']);
    Route::get('me', [AuthController::class, 'me']);

    // Password reset (link emailed to the user; the SPA's /reset-password page posts the new password).
    Route::post('forgot-password', [PasswordResetController::class, 'sendLink'])->middleware('throttle:5,1');
    Route::post('reset-password', [PasswordResetController::class, 'reset'])->middleware('throttle:10,1');

    // Public flag so the SPA knows whether to show the Google button.
    Route::get('config', fn () => response()->json(['google' => GoogleController::configured()]));

    // Google OAuth redirect/callback live in routes/web.php: Google's callback is not
    // a request from the SPA, so it would get no session in this (stateful-API) group.
});

// ── Email verification (signed link from the e-mail) ──────────────
// The signature authorises the request; marks the address verified and returns to the SPA.
Route::get('email/verify/{id}/{hash}', function (Request $request, string $id, string $hash) {
    $frontend = rtrim((string) config('app.frontend_url'), '/');
    $user = User::find($id);

    if (! $user || ! hash_equals(sha1($user->getEmailForVerification()), $hash)) {
        return redirect()->away($frontend.'/dashboard?verified=0');
    }
    if (! $user->hasVerifiedEmail()) {
        $user->markEmailAsVerified();
    }

    return redirect()->away($frontend.'/dashboard?verified=1');
})->middleware('signed')->name('verification.verify');

// ── Public catalog ────────────────────────────────────────────────
Route::get('categories', [CatalogController::class, 'categories']);
Route::get('templates', [CatalogController::class, 'templates']);
Route::get('templates/featured', [CatalogController::class, 'featured']);
Route::get('templates/suggestions', [CatalogController::class, 'suggestions']);
Route::get('templates/id/{id}/edit-target', [CatalogController::class, 'editTarget']);
Route::get('templates/{slug}', [CatalogController::class, 'template']);
Route::get('templates/{slug}/preview.jpg', [CatalogController::class, 'preview']);
Route::get('templates/{slug}/editor', [CatalogController::class, 'editor']);
Route::get('template-assets/{asset}/content', [TemplateAssetController::class, 'content']);
Route::get('template-thumbnails/{id}/{file}', [CatalogController::class, 'thumbnail']);
// New guest photo uploads remain in browser memory. These read routes serve legacy drafts only.
Route::get('guest/uploads/{upload}/content', [UploadController::class, 'content']);
Route::get('guest/uploads/{upload}/thumb', fn (Request $r, \App\Models\Upload $upload) => app(UploadController::class)->content($r, $upload, 'thumb'));
// The controller enforces owner-only access for account uploads and expiry for guest uploads.
Route::middleware('web')->group(function () {
    Route::get('uploads/{upload}/content', [UploadController::class, 'content']);
    Route::get('uploads/{upload}/thumb', fn (Request $r, \App\Models\Upload $upload) => app(UploadController::class)->content($r, $upload, 'thumb'));
});
Route::get('bundles', [CatalogController::class, 'bundles']);
Route::get('bundles/{slug}', [CatalogController::class, 'bundle']);

// ── Public content ────────────────────────────────────────────────
Route::get('settings/{key}', [ContentController::class, 'setting']);
Route::get('blog', [ContentController::class, 'blogIndex']);
Route::get('blog/{slug}', [ContentController::class, 'blogShow']);
Route::get('banners', [ContentController::class, 'banners']);
Route::post('banners/{banner}/events', [ContentController::class, 'recordBannerEvent'])->middleware('throttle:120,1');
Route::post('contact', [ContactController::class, 'store'])->middleware('throttle:5,1');
Route::get('offers', [App\Http\Controllers\OfferController::class, 'index']);
// Public AI status so the editor can show the field-level action or a clear setup message.
Route::get('ai/config', [AiController::class, 'config']);

// ── Public events (attendee poster flow) ──────────────────────────
Route::get('events/{slug}', [EventController::class, 'show']);
Route::post('events/{slug}/participations', [EventController::class, 'participate'])->middleware('throttle:20,1');
Route::patch('events/{slug}/participations/{participation}', [EventController::class, 'updateParticipation']);
Route::post('events/{slug}/participations/{participation}/finalize', [EventController::class, 'finalize']);
Route::get('events/{slug}/participations/{participation}/poster', [EventController::class, 'posterData']);

// ── Payments (public config + Paystack webhook) ───────────────────
Route::get('payments/config', [PaymentController::class, 'config']);
Route::post('payments/paystack/webhook', [PaymentController::class, 'webhook']);
Route::post('campaigns/validate', [PaymentController::class, 'validateQuote'])->middleware('web');

// ── Organizer (creator accounts + staff) ──────────────────────────
Route::prefix('organizer')->middleware(['web', 'auth:web', 'creator'])->group(function () {
    Route::get('usable-templates', [OrganizerController::class, 'usableTemplates']);
    Route::get('campaigns', [OrganizerController::class, 'index']);
    Route::post('campaigns', [OrganizerController::class, 'store']);
    Route::get('campaigns/{campaign}', [OrganizerController::class, 'show']);
    Route::patch('campaigns/{campaign}', [OrganizerController::class, 'update']);
    Route::get('campaigns/{campaign}/participants', [OrganizerController::class, 'participants']);

    // Own poster templates (same builder as staff, scoped to the organizer).
    Route::get('builder/sizes', [OrganizerTemplateController::class, 'sizes']);
    Route::get('my-templates', [OrganizerTemplateController::class, 'mine']);
    Route::post('my-templates', [OrganizerTemplateController::class, 'create'])->middleware('throttle:30,1');
    Route::get('my-templates/{template}/builder', [OrganizerTemplateController::class, 'ownBuilder']);
    Route::put('my-templates/{template}/draft', [OrganizerTemplateController::class, 'ownDraft']);
    Route::post('my-templates/{template}/publish', [OrganizerTemplateController::class, 'ownPublish']);
    Route::post('my-templates/{template}/archive', [OrganizerTemplateController::class, 'ownArchive']);
    Route::get('template-assets', [TemplateAssetController::class, 'organizerIndex']);
    Route::get('template-assets/sign', [TemplateAssetController::class, 'cloudinarySign']);
    Route::post('template-assets/register', [TemplateAssetController::class, 'organizerCloudinaryRegister'])->middleware('throttle:60,1');
    Route::post('template-assets', [TemplateAssetController::class, 'organizerStore'])->middleware('throttle:60,1');
    Route::delete('template-assets/{asset}', [TemplateAssetController::class, 'organizerDestroy']);
});

// ── Signed-in account ─────────────────────────────────────────────
Route::middleware(['web', 'auth:web'])->group(function () {
    Route::get('me/dashboard-banners', [ContentController::class, 'dashboardBanners']);
    // Customer support and print order tracking.
    Route::post('support/messages', [ContactController::class, 'support'])->middleware('throttle:5,1');
    Route::get('me/print-orders', [PrintOrderController::class, 'mine']);
    Route::post('me/print-orders', [PrintOrderController::class, 'store'])->middleware('throttle:5,1');

    // Favorites & recently viewed.
    Route::get('me/favorites/ids', [EngagementController::class, 'favoriteIds']);
    Route::get('me/favorites', [EngagementController::class, 'favorites']);
    Route::post('templates/{template}/favorite', [EngagementController::class, 'addFavorite']);
    Route::delete('templates/{template}/favorite', [EngagementController::class, 'removeFavorite']);
    Route::get('me/recently-viewed', [EngagementController::class, 'recentlyViewed']);
    Route::delete('me/recently-viewed', [EngagementController::class, 'clearRecentlyViewed']);
    Route::get('me/preferences', [AccountController::class, 'preferences']);
    Route::patch('me/preferences', [AccountController::class, 'updatePreferences']);
    Route::post('templates/{template}/view', [EngagementController::class, 'recordView']);
    Route::delete('me/recently-viewed/{template}', [EngagementController::class, 'removeRecentlyViewed']);
    // Aliases matching the original frontend's endpoints.
    Route::post('me/recently-viewed/{template}', [EngagementController::class, 'recordView']);
    Route::put('me/favorites/{template}', [EngagementController::class, 'addFavorite']);
    Route::delete('me/favorites/{template}', [EngagementController::class, 'removeFavorite']);

    // Uploads (customer photos & logos).
    Route::get('me/uploads', [UploadController::class, 'index']);
    Route::post('uploads', [UploadController::class, 'store']);
    Route::delete('uploads/{upload}', [UploadController::class, 'destroy']);

    // Collections.
    Route::get('collections', [CollectionController::class, 'index']);
    Route::post('collections', [CollectionController::class, 'store']);
    Route::get('collections/{collection}', [CollectionController::class, 'show']);
    Route::patch('collections/{collection}', [CollectionController::class, 'update']);
    Route::delete('collections/{collection}', [CollectionController::class, 'destroy']);
    Route::get('me/collections/containing/{templateId}', [CollectionController::class, 'containing']);
    Route::post('collections/{collection}/templates/{templateId}', [CollectionController::class, 'addTemplate']);
    Route::delete('collections/{collection}/templates/{templateId}', [CollectionController::class, 'removeTemplate']);

    // Designs.
    Route::get('me/designs', [DesignController::class, 'index']);
    Route::post('designs', [DesignController::class, 'store']);
    Route::post('designs/{design}/duplicate', [DesignController::class, 'duplicate'])->middleware('throttle:10,1');
    Route::get('designs/slug/{slug}', [DesignController::class, 'showBySlug']);
    Route::get('designs/{design}', [DesignController::class, 'show']);
    Route::put('designs/{design}', [DesignController::class, 'update']);
    Route::patch('designs/{design}', [DesignController::class, 'update']);
    Route::delete('designs/{design}', [DesignController::class, 'destroy']);

    // AI writing.
    Route::post('ai/text', [AiController::class, 'text'])->middleware('throttle:20,1');

    // Templates shared with me.
    Route::get('me/shared-templates', [SharingController::class, 'mine']);
    Route::get('me/shared-templates/{slug}', [SharingController::class, 'show']);

    // Checkout & payments.
    Route::post('checkout/templates/{template}', [CheckoutController::class, 'template']);
    Route::post('checkout/bundles/{bundle}', [CheckoutController::class, 'bundle']);
    Route::post('payments/verify', [PaymentController::class, 'verify']);
    Route::get('me/orders', [PaymentController::class, 'myOrders']);
    Route::get('me/entitlements', [PaymentController::class, 'myEntitlements']);
    Route::get('me/entitlements/{templateId}', [PaymentController::class, 'entitlementFor']);

    Route::patch('account/profile', [AccountController::class, 'update']);
    Route::patch('account/type', [AccountController::class, 'setAccountType']);
    Route::post('account/change-password', [AuthController::class, 'changePassword']);
    Route::post('account/delete', [AuthController::class, 'deleteAccount']);

    // Email verification.
    Route::post('email/verification-notification', function (\Illuminate\Http\Request $request) {
        if ($request->user()->hasVerifiedEmail()) {
            return response()->json(['ok' => true]);
        }
        $request->user()->sendEmailVerificationNotification();

        return response()->json(['ok' => true]);
    })->middleware('throttle:6,1');
});

// ── Admin (staff only; each route checks a specific permission) ────
// Admin uses the same first-party web session as the dashboard and API auth.
Route::prefix('admin')->middleware(['web', 'auth:web'])->group(function () {
    Route::get('print-orders', [PrintOrderController::class, 'adminIndex'])->middleware('permission:printOrder:read');
    Route::get('print-orders/{printOrder}/attachment', [PrintOrderController::class, 'adminAttachment'])->middleware('permission:printOrder:read');
    Route::patch('print-orders/{printOrder}', [PrintOrderController::class, 'adminUpdate'])->middleware('permission:printOrder:update');

    // Site settings (the controller checks each key's own read/write permission).
    Route::get('settings/{key}', [ContentController::class, 'adminSetting']);
    Route::put('settings/{key}', [ContentController::class, 'putSetting']);
    Route::delete('settings/{key}', [ContentController::class, 'resetSetting']);

    // Blog (campaign permission).
    Route::get('blog', [ContentController::class, 'adminBlogIndex'])->middleware('permission:campaign:read');
    Route::get('blog/{post}', [ContentController::class, 'adminBlogShow'])->middleware('permission:campaign:read');
    Route::post('blog', [ContentController::class, 'createPost'])->middleware('permission:campaign:manage');
    Route::patch('blog/{post}', [ContentController::class, 'updatePost'])->middleware('permission:campaign:manage');
    Route::delete('blog/{post}', [ContentController::class, 'deletePost'])->middleware('permission:campaign:manage');

    // Categories (template read to list; category manage to change).
    Route::get('categories', [ContentController::class, 'adminCategories'])->middleware('permission:template:read');
    Route::post('categories', [ContentController::class, 'createCategory'])->middleware('permission:category:manage');
    Route::patch('categories/{category}', [ContentController::class, 'updateCategory'])->middleware('permission:category:manage');
    Route::delete('categories/{category}', [ContentController::class, 'deleteCategory'])->middleware('permission:category:manage');

    // Templates & builder.
    Route::get('templates', [AdminTemplateController::class, 'index'])->middleware('permission:template:read');
    Route::post('templates', [AdminTemplateController::class, 'store'])->middleware('permission:template:create');
    Route::post('templates/restore-deleted', [AdminTemplateController::class, 'restoreDeleted'])->middleware('permission:template:update');
    Route::post('templates/{template}/restore', [AdminTemplateController::class, 'restore'])->middleware('permission:template:update');
    Route::post('templates/{template}/duplicate', [AdminTemplateController::class, 'duplicate'])->middleware('permission:template:create');
    Route::get('builder/sizes', [AdminTemplateController::class, 'sizes'])->middleware('permission:template:create');
    Route::get('templates/{template}/builder', [AdminTemplateController::class, 'builder'])->middleware('permission:template:update');
    Route::put('templates/{template}/draft', [AdminTemplateController::class, 'updateDraft'])->middleware('permission:template:update');
    Route::post('templates/{template}/publish', [AdminTemplateController::class, 'publish'])->middleware('permission:template:publish');
    Route::patch('templates/{template}', [AdminTemplateController::class, 'patch'])->middleware('permission:template:update');
    Route::post('templates/{template}/archive', [AdminTemplateController::class, 'archive'])->middleware('permission:template:archive');
    Route::delete('templates/{template}', [AdminTemplateController::class, 'destroy'])->middleware('permission:template:archive');
    Route::post('templates/{template}/thumbnail', [AdminTemplateController::class, 'uploadThumbnail'])->middleware(['permission:template:update', 'throttle:30,1']);
    Route::delete('templates/{template}/thumbnail', [AdminTemplateController::class, 'deleteThumbnail'])->middleware('permission:template:update');

    // Template artwork library (builder → Image).
    Route::get('template-assets', [TemplateAssetController::class, 'index'])->middleware('permission:template:update');
    Route::get('template-assets/sign', [TemplateAssetController::class, 'cloudinarySign'])->middleware('permission:template:update');
    Route::post('template-assets/register', [TemplateAssetController::class, 'cloudinaryRegister'])->middleware(['permission:template:update', 'throttle:60,1']);
    Route::post('template-assets', [TemplateAssetController::class, 'store'])->middleware(['permission:template:update', 'throttle:60,1']);
    Route::delete('template-assets/{asset}', [TemplateAssetController::class, 'destroy'])->middleware('permission:template:update');

    // Users & roles.
    Route::get('users', [AdminUserController::class, 'index'])->middleware('permission:customer:read');
    Route::patch('users/{user}/roles', [AdminUserController::class, 'setRoles'])->middleware('permission:role:assign');

    // Overview.
    Route::get('overview', [AdminReportController::class, 'overview'])->middleware('permission:analytics:read');
    Route::get('reports', [AdminReportController::class, 'report'])->middleware('permission:analytics:read');
    Route::get('reports/export', [AdminReportController::class, 'export'])->middleware('permission:analytics:read');

    // Orders & payments.
    Route::get('orders', [AdminReportController::class, 'orders'])->middleware('permission:order:read');
    Route::post('payments/{reference}/reconcile', [PaymentController::class, 'reconcile'])->middleware(['permission:payment:reconcile', 'throttle:30,1']);

    // Promotions & offers.
    Route::get('campaigns', [AdminCampaignController::class, 'index'])->middleware('permission:campaign:read');
    Route::post('campaigns', [AdminCampaignController::class, 'store'])->middleware('permission:campaign:manage');
    Route::patch('campaigns/{campaign}', [AdminCampaignController::class, 'update'])->middleware('permission:campaign:manage');

    // Template sharing (invite only).
    Route::get('templates/{template}/shares', [SharingController::class, 'list'])->middleware('permission:template:update');
    Route::post('templates/{template}/shares', [SharingController::class, 'invite'])->middleware('permission:template:update');
    Route::delete('templates/{template}/shares/{share}', [SharingController::class, 'revoke'])->middleware('permission:template:update');

    // Contact messages (support).
    Route::get('contact-messages', [ContactController::class, 'index'])->middleware('permission:support:read');
    Route::get('contact-messages/{message}/attachment', [ContactController::class, 'attachment'])->middleware('permission:support:read');
    Route::patch('contact-messages/{message}', [ContactController::class, 'update'])->middleware('permission:support:reply');

    // Banners (marketing).
    Route::get('banners', [ContentController::class, 'adminBanners'])->middleware('permission:campaign:read');
    Route::get('banners/images/sign', [ContentController::class, 'bannerImageSign'])->middleware('permission:campaign:manage');
    Route::post('banners/images/register', [ContentController::class, 'registerBannerImage'])->middleware(['permission:campaign:manage', 'throttle:30,1']);
    Route::post('banners', [ContentController::class, 'createBanner'])->middleware('permission:campaign:manage');
    Route::patch('banners/{banner}', [ContentController::class, 'updateBanner'])->middleware('permission:campaign:manage');
    Route::delete('banners/{banner}', [ContentController::class, 'deleteBanner'])->middleware('permission:campaign:manage');

    // Bundles (catalogue).
    Route::get('bundles', [AdminBundleController::class, 'index'])->middleware('permission:bundle:read');
    Route::post('bundles', [AdminBundleController::class, 'store'])->middleware('permission:bundle:manage');
    Route::patch('bundles/{bundle}', [AdminBundleController::class, 'update'])->middleware('permission:bundle:manage');
});
