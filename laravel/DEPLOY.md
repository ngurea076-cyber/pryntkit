# PryntKit — Laravel + React SPA

A Laravel (PHP) API with a React/Vite single-page frontend, built to run on
**HostPinnacle Starter shared hosting** (cPanel, MySQL, PHP 8.3+).

## Layout

- `laravel/` — the API and app host (also serves the built SPA from `public/`).
- `spa/` — the React frontend. `npm run build` outputs static files to `spa/dist/`.

In production both run on **one domain**: Laravel serves `/api/*` and the SPA
for every other path, so authentication is plain same-origin cookies.

## Local development

```bash
# API (http://localhost:8000) — uses SQLite out of the box
cd laravel
composer install
cp .env.example .env   # or keep the existing .env
php artisan key:generate
php artisan migrate --seed
php artisan serve

# SPA (http://localhost:5173) — talks to the API with cookie auth
cd ../spa
npm install
npm run dev
```

Seeded logins: `admin@pryntkit.com` / `ChangeMe!2026` (super admin),
`demo@pryntkit.com` / `password123` (customer).

## Deploying to HostPinnacle Starter (shared cPanel, no SSH)

1. **PHP version:** in cPanel → *Select PHP Version*, choose **8.3** and enable
   `pdo_mysql`, `gd`, `mbstring`, `openssl`, `curl`, `zip`, `fileinfo`.
2. **Database:** create a MySQL database + user in cPanel; note the name, user and password.
3. **Build locally** (no Composer/Node needed on the server):
   - `cd laravel && composer install --optimize-autoloader --no-dev`
   - `cd ../spa && npm install && npm run build`
   - Copy `spa/dist/index.html` → `laravel/public/index.html`
     and `spa/dist/assets/`, `spa/dist/fonts/`, and `spa/dist/placeholder.svg` into `laravel/public/`.
4. **Upload:** put the whole `laravel/` folder **above** `public_html`, then move the
   **contents of `laravel/public/`** into `public_html`. Edit `public_html/index.php`
   so the two `require` paths point up to the Laravel folder (`../laravel/vendor/autoload.php`
   and `../laravel/bootstrap/app.php`).
5. **.env** on the server:
   ```
   APP_ENV=production
   APP_DEBUG=false
   APP_URL=https://yourdomain.co.ke
   APP_KEY=            # run `php artisan key:generate --show` locally and paste
   DB_CONNECTION=mysql
   DB_HOST=localhost
   DB_DATABASE=...     DB_USERNAME=...     DB_PASSWORD=...
   SESSION_DOMAIN=yourdomain.co.ke
   SANCTUM_STATEFUL_DOMAINS=yourdomain.co.ke
   # Fill in GOOGLE_*, PAYSTACK_*, AI_* and your cPanel SMTP MAIL_* values.
   # Optional direct browser uploads: CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET.
   ```
6. **Migrate:** without SSH, run migrations with phpMyAdmin (import a dump created
   locally with `php artisan schema:dump`) **or** add a temporary protected route that
   calls `Artisan::call('migrate --force --seed')`, hit it once, then remove it.
7. **Email and scheduled tasks:** put the following in the server's `.env`; use the mailbox password from cPanel for `MAIL_PASSWORD` (do not commit it):
   ```
   MAIL_MAILER=smtp
   MAIL_SCHEME=smtps
   APP_URL=https://pryntkit.co.ke
   FRONTEND_URL=https://pryntkit.co.ke
   MAIL_HOST=cs1.hpcnoc.com
   MAIL_PORT=465
   MAIL_USERNAME=no-reply@pryntkit.co.ke
   MAIL_PASSWORD=your-mailbox-password
   MAIL_FROM_ADDRESS=no-reply@pryntkit.co.ke
   MAIL_FROM_NAME="PryntKit"
   MAIL_SUPPORT_ADDRESS=support@pryntkit.co.ke
   QUEUE_CONNECTION=database
   ```
   Port 465 uses implicit TLS. Do not leave `MAIL_MAILER=log` in production. Then run `php artisan config:clear` and `php artisan migrate --force` from the Laravel directory. Check delivery without Tinker using `php artisan mail:test your-address@example.com`.
8. Add cPanel cron jobs so queued messages and timed emails are delivered:
   - Every minute: `cd /home/ACCOUNT/pryntkit-app/laravel && php artisan schedule:run`
   - Every minute: `cd /home/ACCOUNT/pryntkit-app/laravel && php artisan queue:work --stop-when-empty --max-time=50 --tries=3`
   The scheduler queues 24-hour access reminders and opt-in promotions when they become active. The queue worker sends those and payment confirmation emails.

## Notes

- **Images:** template previews are generated in the browser (GD-only hosting; no Imagick needed).
  - **Cloudinary:** configure the three `CLOUDINARY_*` values in `.env` for template artwork uploads only. Customer photos are stored on the Laravel app server under opaque hashed filenames. Guest photos stay in browser memory for the active editing session and are excluded from saved drafts. After pulling, run `php artisan optimize:clear`. To move existing customer photos off Cloudinary, run `php artisan uploads:migrate-cloudinary-to-local` to preview, then add `--apply` to migrate them and remove the old Cloudinary copies; this also deletes any legacy guest photo records.
- **Payments:** set `PAYSTACK_PUBLIC_KEY` and `PAYSTACK_SECRET_KEY` in `.env`; enable Cards and any other payment channels you want in the Paystack Dashboard. Set the Paystack webhook URL to `https://yourdomain.example/api/payments/paystack/webhook`. Checkout uses Paystack-hosted pages; never put the secret key in the frontend. Without keys, live checkout is disabled.
- **Email:** registration verification, password reset codes, payment receipts, expiry reminders and opt-in offer emails use the configured SMTP transport. Customers can change marketing consent in Account settings or unsubscribe from any promotion email.
- **AI writing:** add `AI_API_KEY` (OpenRouter) to enable the "Write for me" button.
