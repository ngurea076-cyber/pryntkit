<?php

// Standalone check (no Laravel needed): php tests/verify_signature.php <secret> <body> <header>
// Prints "valid" or "invalid" and checks a few tampered variants.

namespace Illuminate\Http\Client {
    if (! class_exists(PendingRequest::class)) {
        class PendingRequest {}
    }
}

namespace Illuminate\Support\Facades {
    if (! class_exists(Http::class)) {
        class Http {}
    }
}

namespace {
    require __DIR__.'/../app/Services/PryntKitPosters.php';

    use App\Services\PryntKitPosters;

    [$_, $secret, $body, $header] = $argv + [null, null, null, null];
    if ($secret === null || $body === null || $header === null) {
        fwrite(STDERR, "usage: php verify_signature.php <secret> <body> <header>\n");
        exit(2);
    }

    $ok = PryntKitPosters::verifySignature($body, $header, $secret);
    $tampered = PryntKitPosters::verifySignature($body.' ', $header, $secret);
    $wrongSecret = PryntKitPosters::verifySignature($body, $header, $secret.'x');
    $stale = PryntKitPosters::verifySignature($body, $header, $secret, 300, time() + 3600);

    echo json_encode(['valid' => $ok, 'tampered' => $tampered, 'wrongSecret' => $wrongSecret, 'stale' => $stale]), "\n";
    exit($ok && ! $tampered && ! $wrongSecret && ! $stale ? 0 : 1);
}
