<?php

use App\Http\Controllers\Auth\GoogleController;
use App\Models\BlogPost;
use App\Models\Category;
use App\Models\Template;
use App\Models\TemplateBundle;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| Google OAuth (full-page browser redirects, not XHR)
|--------------------------------------------------------------------------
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

$renderSpa = static function (array $seo = []) {
    $html = file_get_contents(public_path('index.html'));
    abort_if($html === false, 404);
    $origin = rtrim((string) config('app.url'), '/');
    $title = $seo['title'] ?? 'Editable Design Templates for Posters, Cards & Invitations | PryntKit';
    $description = $seo['description'] ?? 'Choose a design, customize it online, then download print-ready files or order to print. Create posters, flyers, invitations, business cards and more with PryntKit.';
    $url = $seo['url'] ?? $origin.'/';
    $image = $seo['image'] ?? $origin.'/images/main-logo.png';
    if ($image && str_starts_with($image, '/')) $image = $origin.$image;
    $imagePath = parse_url($image, PHP_URL_PATH) ?: '';
    $imageExtension = strtolower(pathinfo($imagePath, PATHINFO_EXTENSION));
    $imageType = match ($imageExtension) {
        'jpg', 'jpeg' => 'image/jpeg',
        'webp' => 'image/webp',
        'svg' => 'image/svg+xml',
        default => 'image/png',
    };
    $type = $seo['type'] ?? 'website';
    $robots = $seo['robots'] ?? 'index, follow';
    $escape = static fn (?string $value): string => htmlspecialchars((string) $value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    $html = preg_replace_callback('~<title>.*?</title>~is', static fn () => '<title>'.$escape($title).'</title>', $html, 1) ?? $html;
    $html = preg_replace_callback('~<meta\s+name="description"\s+content="[^"]*"\s*/?>~i', static fn () => '<meta name="description" content="'.$escape($description).'">', $html, 1) ?? $html;
    $social = [
        '<link rel="canonical" href="'.$escape($url).'">',
        '<meta name="robots" content="'.$escape($robots).'">',
        '<meta property="og:type" content="'.$escape($type).'">',
        '<meta property="og:site_name" content="PryntKit">',
        '<meta property="og:title" content="'.$escape($title).'">',
        '<meta property="og:description" content="'.$escape($description).'">',
        '<meta property="og:url" content="'.$escape($url).'">',
        '<meta property="og:image" content="'.$escape($image).'">',
        '<meta property="og:image:secure_url" content="'.$escape($image).'">',
        '<meta property="og:image:type" content="'.$escape($imageType).'">',
        '<meta property="og:image:alt" content="'.$escape($title).'">',
        '<meta name="twitter:card" content="summary_large_image">',
        '<meta name="twitter:title" content="'.$escape($title).'">',
        '<meta name="twitter:description" content="'.$escape($description).'">',
        '<meta name="twitter:image" content="'.$escape($image).'">',
        ! empty($seo['keywords']) ? '<meta name="keywords" content="'.$escape($seo['keywords']).'">' : null,
        ! empty($seo['jsonLd']) ? '<script type="application/ld+json">'.json_encode($seo['jsonLd'], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT).'</script>' : null,
    ];
    $html = str_replace('</head>', '    '.implode("\n    ", array_filter($social))."\n  </head>", $html);

    return response($html, 200, [
        'Content-Type' => 'text/html; charset=UTF-8',
        'Cache-Control' => 'public, max-age=60, stale-while-revalidate=300',
    ]);
};

Route::get('/robots.txt', function () {
    $origin = rtrim((string) config('app.url'), '/');
    $body = "User-agent: *\nAllow: /\nAllow: /api/template-thumbnails/\nAllow: /api/templates/*/preview.jpg\nDisallow: /admin\nDisallow: /dashboard\nDisallow: /designs\nDisallow: /builder\nDisallow: /design-studio\nDisallow: /shared/\nDisallow: /sign-in\nDisallow: /sign-up\nDisallow: /forgot-password\nDisallow: /reset-password\nDisallow: /checkout/\nDisallow: /templates/*/edit\nDisallow: /api/\nDisallow: /sanctum/\nSitemap: {$origin}/sitemap.xml\n";
    return response($body, 200)->header('Content-Type', 'text/plain; charset=UTF-8')->header('Cache-Control', 'public, max-age=3600');
});

Route::get('/sitemap.xml', function () {
    $origin = rtrim((string) config('app.url'), '/');
    $urls = [];
    foreach (['/', '/templates', '/bundles', '/blog', '/about', '/how-it-works', '/pricing', '/faqs', '/contact', '/offers', '/terms', '/privacy', '/refunds'] as $path) {
        $urls[] = ['loc' => $origin.$path, 'lastmod' => null, 'image' => null];
    }
    Category::query()->where('is_active', true)->whereHas('templates', fn ($q) => $q->published())->orderBy('sort_order')->get(['slug'])->each(function (Category $category) use (&$urls, $origin) {
        $urls[] = ['loc' => $origin.'/templates?category='.rawurlencode($category->slug), 'lastmod' => null, 'image' => null];
    });
    Template::query()->published()->orderBy('slug')->get(['id', 'slug', 'thumbnail_key', 'preview_url', 'updated_at'])->each(function (Template $template) use (&$urls, $origin) {
        $image = $template->thumbnail_key
            ? $origin.'/api/template-thumbnails/'.$template->id.'/'.rawurlencode(basename($template->thumbnail_key))
            : $origin.'/api/templates/'.rawurlencode($template->slug).'/preview.jpg';
        $urls[] = ['loc' => $origin.'/templates/'.rawurlencode($template->slug), 'lastmod' => $template->updated_at?->toAtomString(), 'image' => $image];
    });
    TemplateBundle::query()->where('status', 'PUBLISHED')->orderBy('slug')->get(['slug', 'updated_at', 'cover_url'])->each(function (TemplateBundle $bundle) use (&$urls, $origin) {
        $urls[] = ['loc' => $origin.'/bundles/'.rawurlencode($bundle->slug), 'lastmod' => $bundle->updated_at?->toAtomString(), 'image' => $bundle->cover_url];
    });
    BlogPost::query()->where('status', 'PUBLISHED')->where(fn ($q) => $q->whereNull('published_at')->orWhere('published_at', '<=', now()))->orderBy('slug')->get(['slug', 'updated_at', 'cover_url'])->each(function (BlogPost $post) use (&$urls, $origin) {
        $urls[] = ['loc' => $origin.'/blog/'.rawurlencode($post->slug), 'lastmod' => $post->updated_at?->toAtomString(), 'image' => $post->cover_url];
    });
    $escape = static fn (?string $value): string => htmlspecialchars((string) $value, ENT_XML1 | ENT_COMPAT, 'UTF-8');
    $items = array_map(static function (array $item) use ($escape) {
        $xml = '  <url><loc>'.$escape($item['loc']).'</loc>';
        if ($item['lastmod']) $xml .= '<lastmod>'.$escape($item['lastmod']).'</lastmod>';
        if ($item['image']) {
            $image = str_starts_with($item['image'], '/') ? $origin.$item['image'] : $item['image'];
            $xml .= '<image:image><image:loc>'.$escape($image).'</image:loc></image:image>';
        }
        return $xml.'</url>';
    }, $urls);
    $xml = "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\" xmlns:image=\"http://www.google.com/schemas/sitemap-image/1.1\">\n".implode("\n", $items)."\n</urlset>";
    return response($xml, 200)->header('Content-Type', 'application/xml; charset=UTF-8')->header('Cache-Control', 'public, max-age=3600');
});

// Search and social crawlers receive real metadata before the SPA hydrates.
Route::get('/templates/{slug}', function (string $slug) use ($renderSpa) {
    $template = Template::query()->published()->where('slug', $slug)->first();
    if (! $template) return $renderSpa(['robots' => 'noindex, follow'])->setStatusCode(404);
    $origin = rtrim((string) config('app.url'), '/');
    $url = $origin.'/templates/'.rawurlencode($template->slug);
    $title = $template->seo_title ?: $template->title.' Template | Customize Online | PryntKit';
    $description = $template->seo_description ?: ($template->description ?: 'Customize '.$template->title.' online and download a print-ready design.');
    // Share crawlers need a directly fetchable raster image. Uploaded listing thumbnails are JPEG;
    // the public preview endpoint renders JPEG when no listing thumbnail has been uploaded.
    $image = $template->thumbnail_key
        ? $origin.'/api/template-thumbnails/'.$template->id.'/'.rawurlencode(basename($template->thumbnail_key))
        : $origin.'/api/templates/'.rawurlencode($template->slug).'/preview.jpg';
    $schema = [
        ['@context' => 'https://schema.org', '@type' => 'BreadcrumbList', 'itemListElement' => [
            ['@type' => 'ListItem', 'position' => 1, 'name' => 'Home', 'item' => $origin],
            ['@type' => 'ListItem', 'position' => 2, 'name' => 'Templates', 'item' => $origin.'/templates'],
            ['@type' => 'ListItem', 'position' => 3, 'name' => $template->title, 'item' => $url],
        ]],
        ['@context' => 'https://schema.org', '@type' => 'CreativeWork', 'name' => $template->title, 'description' => $description, 'image' => $image, 'url' => $url, 'isAccessibleForFree' => strtoupper($template->access) === 'FREE', 'offers' => ['@type' => 'Offer', 'price' => number_format(((int) $template->price_cents) / 100, 2, '.', ''), 'priceCurrency' => $template->currency ?: 'KES', 'availability' => 'https://schema.org/InStock', 'url' => $url]],
    ];
    return $renderSpa(['title' => $title, 'description' => $description, 'url' => $url, 'image' => $image, 'keywords' => $template->seo_keywords, 'jsonLd' => $schema]);
})->where('slug', '[^/]+');

/* Serve the React SPA for client-side routes and attach route-specific SEO for crawlers. */
Route::get('/{any?}', function (Request $request) use ($renderSpa) {
    $origin = rtrim((string) config('app.url'), '/');
    $path = '/'.trim($request->path(), '/');
    if ($path === '/') $path = '/';
    $static = [
        '/' => ['Editable Design Templates for Posters, Cards & Invitations | PryntKit', 'Choose a design, customize it online, then download print-ready files or order to print. Create posters, flyers, invitations, business cards and more with PryntKit.'],
        '/templates' => ['Editable Design Templates | Posters, Flyers & More | PryntKit', 'Browse editable poster, flyer, invitation, business card and certificate templates. Customize online and download print-ready files.'],
        '/bundles' => ['Design Template Bundles | PryntKit', 'Explore curated design template bundles for events, businesses and special occasions.'],
        '/blog' => ['Design Tips & Ideas | PryntKit Blog', 'Ideas and practical tips for creating effective posters, flyers, invitations and business designs.'],
        '/about' => ['About PryntKit | Design Templates Made Simple', 'Learn how PryntKit helps people create polished designs from editable templates.'],
        '/how-it-works' => ['How PryntKit Works | Choose, Customize, Download', 'Choose a ready-made design, personalize its text and photos, then download your finished file.'],
        '/pricing' => ['Template Pricing & Access | PryntKit', 'Compare free and premium design templates and see the access details before you customize.'],
        '/faqs' => ['Frequently Asked Questions | PryntKit', 'Answers about editing templates, saving designs, payments and downloading print-ready files.'],
        '/contact' => ['Contact PryntKit Support', 'Contact the PryntKit team for help with templates, your account, payments or downloads.'],
        '/offers' => ['Design Offers & Promotions | PryntKit', 'See current offers and promotions on editable design templates.'],
        '/terms' => ['Terms of Service | PryntKit', 'Read the terms that apply when using PryntKit templates and services.'],
        '/privacy' => ['Privacy Policy | PryntKit', 'Learn how PryntKit handles account information, designs and uploaded images.'],
        '/refunds' => ['Refund Policy | PryntKit', 'Review PryntKit refund policy for purchases and other services.'],
    ];
    $page = $static[$path] ?? ['PryntKit | Editable Design Templates', 'Choose a design, customize it online, then download print-ready files or order to print.'];
    $canonicalPath = $path;
    $meta = ['title' => $page[0], 'description' => $page[1], 'url' => $origin.$canonicalPath];
    $meta['jsonLd'] = ['@context' => 'https://schema.org', '@type' => 'WebPage', 'name' => $meta['title'], 'description' => $meta['description'], 'url' => $meta['url'], 'isPartOf' => ['@type' => 'WebSite', 'name' => 'PryntKit', 'url' => $origin]];
    $privatePrefixes = ['/admin', '/dashboard', '/designs', '/builder', '/design-studio', '/shared', '/sign-in', '/sign-up', '/forgot-password', '/reset-password', '/checkout', '/embed', '/events'];
    if (collect($privatePrefixes)->contains(fn ($prefix) => $path === $prefix || str_starts_with($path, $prefix.'/')) || preg_match('~^/templates/[^/]+/edit$~', $path)) $meta['robots'] = 'noindex, follow';
    $knownDynamic = preg_match('~^/templates/[^/]+$~', $path) || preg_match('~^/blog/[^/]+$~', $path) || preg_match('~^/bundles/[^/]+$~', $path);
    if (! isset($static[$path]) && ! $knownDynamic) $meta['robots'] = 'noindex, follow';

    if ($path === '/templates' && $request->filled('category')) {
        $slugs = array_values(array_filter(array_map('trim', explode(',', (string) $request->query('category')))));
        $categoryFound = false;
        if (count($slugs) === 1) {
            $category = Category::query()->where('is_active', true)->where('slug', $slugs[0])->first();
            if ($category) {
                $categoryFound = true;
                $meta['title'] = $category->name.' Templates | Customize Online | PryntKit';
                $meta['description'] = $category->description ?: 'Browse editable '.strtolower($category->name).' templates. Customize your design online, then download print-ready files.';
                $canonicalPath .= '?category='.rawurlencode($category->slug);
                $meta['url'] = $origin.$canonicalPath;
                $meta['jsonLd'] = ['@context' => 'https://schema.org', '@type' => 'CollectionPage', 'name' => $meta['title'], 'description' => $meta['description'], 'url' => $meta['url']];
            }
        } else $meta['robots'] = 'noindex, follow';
        if (! $categoryFound) $meta['robots'] = 'noindex, follow';
    }
    if ($path === '/templates' && $request->query->count() > 0) {
        $queryKeys = array_keys($request->query->all());
        if ($queryKeys !== ['category'] || $request->query->has('q') || $request->query->has('page') || count(explode(',', (string) $request->query('category'))) > 1) $meta['robots'] = 'noindex, follow';
    }
    if ($path === '/') {
        $meta['jsonLd'] = [
            ['@context' => 'https://schema.org', '@type' => 'Organization', 'name' => 'PryntKit', 'url' => $origin, 'email' => 'support@pryntkit.co.ke', 'logo' => $origin.'/images/main-logo.svg'],
            ['@context' => 'https://schema.org', '@type' => 'WebSite', 'name' => 'PryntKit', 'url' => $origin, 'potentialAction' => ['@type' => 'SearchAction', 'target' => $origin.'/templates?q={search_term_string}', 'query-input' => 'required name=search_term_string']],
        ];
    }

    if (preg_match('~^/blog/([^/]+)$~', $path, $matches)) {
        $post = BlogPost::query()->where('status', 'PUBLISHED')->where('slug', $matches[1])->where(fn ($q) => $q->whereNull('published_at')->orWhere('published_at', '<=', now()))->first();
        if ($post) {
            $meta['title'] = $post->title.' | PryntKit Blog';
            $meta['description'] = $post->excerpt;
            $meta['url'] = $origin.'/blog/'.rawurlencode($post->slug);
            $meta['image'] = $post->cover_url;
            $meta['type'] = 'article';
            $meta['jsonLd'] = ['@context' => 'https://schema.org', '@type' => 'BlogPosting', 'headline' => $post->title, 'description' => $post->excerpt, 'image' => $post->cover_url, 'datePublished' => $post->published_at?->toAtomString(), 'dateModified' => $post->updated_at?->toAtomString(), 'author' => ['@type' => 'Organization', 'name' => 'PryntKit'], 'publisher' => ['@type' => 'Organization', 'name' => 'PryntKit', 'url' => $origin], 'mainEntityOfPage' => $meta['url']];
        } else { $meta['robots'] = 'noindex, follow'; $meta['status'] = 404; }
    }
    if (preg_match('~^/bundles/([^/]+)$~', $path, $matches)) {
        $bundle = TemplateBundle::query()->where('status', 'PUBLISHED')->where('slug', $matches[1])->first();
        if ($bundle) {
            $meta['title'] = $bundle->title.' Template Bundle | PryntKit';
            $meta['description'] = $bundle->description;
            $meta['url'] = $origin.'/bundles/'.rawurlencode($bundle->slug);
            $meta['image'] = $bundle->cover_url;
            $meta['jsonLd'] = ['@context' => 'https://schema.org', '@type' => 'Product', 'name' => $bundle->title, 'description' => $bundle->description, 'image' => $bundle->cover_url, 'offers' => ['@type' => 'Offer', 'price' => number_format(((int) $bundle->price_cents) / 100, 2, '.', ''), 'priceCurrency' => 'KES', 'availability' => 'https://schema.org/InStock', 'url' => $meta['url']]];
        } else { $meta['robots'] = 'noindex, follow'; $meta['status'] = 404; }
    }

    $status = $meta['status'] ?? 200;
    unset($meta['status']);
    return $renderSpa($meta)->setStatusCode($status);
})->where('any', '^(?!api|sanctum|storage|robots\.txt|sitemap\.xml).*$');
