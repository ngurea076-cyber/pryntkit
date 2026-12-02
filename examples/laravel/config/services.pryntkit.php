<?php

// Merge into config/services.php. Values come from .env, never from code or the frontend.
return [
    'pryntkit' => [
        'api_url' => env('PRYNTKIT_API_URL'),            // https://<platform>/api/v1
        'api_key' => env('PRYNTKIT_API_KEY'),            // chk_live_… (server-side only)
        'integration_id' => env('PRYNTKIT_INTEGRATION_ID'),
        'webhook_secret' => env('PRYNTKIT_WEBHOOK_SECRET'),
        // Campaign per ticket category, e.g. PRYNTKIT_CAMPAIGN_VIP=<campaign id>
        'campaigns' => [
            'vip' => env('PRYNTKIT_CAMPAIGN_VIP'),
            'delegate' => env('PRYNTKIT_CAMPAIGN_DELEGATE'),
            'default' => env('PRYNTKIT_CAMPAIGN_REGULAR'),
        ],
    ],
];
