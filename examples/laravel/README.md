# PHP / Laravel example

These are drop-in files for an existing Laravel 11+ ticketing app. They assume:

- `Ticket` and `Event` models;
- a ticket has `code`, `status`, `category_code`, `category_name`, `holder_name`, `holder_title`,
  `holder_company` and `user_id`;
- an event has `external_id`.

| File | Purpose |
| --- | --- |
| `app/Services/PryntKitPosters.php` | API client (sync, launch, headless, download) and webhook signature check |
| `app/Http/Controllers/PosterController.php` | "Create my poster": server-side launch, then redirect |
| `app/Http/Controllers/PryntKitWebhookController.php` | Verifies signatures and processes each event id once |
| `app/Jobs/SyncTicketToPryntKit.php` | Queued ticket sync with a monotonic version |
| `config/services.pryntkit.php` | Merge into `config/services.php` |
| `routes/pryntkit.php` | Add to `routes/web.php` |

Add to `.env`. Keep these out of version control and out of any frontend code.

```
PRYNTKIT_API_URL=https://<platform>/api/v1
PRYNTKIT_API_KEY=chk_live_...
PRYNTKIT_INTEGRATION_ID=...
PRYNTKIT_WEBHOOK_SECRET=whsec_...
PRYNTKIT_CAMPAIGN_VIP=...
PRYNTKIT_CAMPAIGN_REGULAR=...
```

Exclude `webhooks/pryntkit` from CSRF verification. The request is authenticated by its signature
instead.

`tests/verify_signature.php` checks `PryntKitPosters::verifySignature` against a signature made by the
platform's own signer. Run it with plain PHP: `php tests/verify_signature.php <secret> <body> <header>`.
