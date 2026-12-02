# PryntKit

A graphic-template marketplace with simple form-based customization, print-ready exports and in-house printing
for customers in Kenya.

* Architecture: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
* Status and next steps: [PROJECT_PROGRESS.md](PROJECT_PROGRESS.md)
* Task list: [TASKS.md](TASKS.md)

## Requirements

* Node.js ≥ 22 and pnpm 10 (`corepack enable`)
* PostgreSQL 17+
* Redis 7+ (or Memurai on Windows), with `maxmemory-policy noeviction`
* Optional: Docker, to run Postgres, Redis and MinIO with `docker compose up -d`

## Setup

```bash
pnpm install
cp .env.example .env            # then fill in DATABASE_URL and BETTER_AUTH_SECRET at minimum
pnpm db:deploy                  # apply migrations
pnpm db:seed                    # optional: development sample catalog (never in production)
pnpm build                      # builds shared packages (required once before dev)
pnpm dev                        # web :3000, api :4000, worker
```

Set `AUTH_REQUIRE_EMAIL_VERIFICATION=false` to skip email verification during development.

Generate a secret with:
`node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`

### Create the first Super Admin

```bash
pnpm --filter @pryntkit/api build
BOOTSTRAP_ADMIN_EMAIL=you@example.com BOOTSTRAP_ADMIN_NAME="Your Name" pnpm admin:bootstrap
```

The script runs only while no Super Admin exists. It emails a password-setup link and never displays a password.
In development without `RESEND_API_KEY`, emails are printed to the terminal instead of being delivered.

## Common commands

| Command | Description |
| --- | --- |
| `pnpm dev` | Run all apps in watch mode |
| `pnpm build` / `pnpm typecheck` / `pnpm test` | Monorepo-wide via Turborepo |
| `pnpm db:migrate` | Create and apply a new migration (development) |
| `pnpm db:deploy` | Apply pending migrations (CI and production) |
| `pnpm db:studio` | Browse data |

Database integration tests run when `TEST_DATABASE_URL` points to a migrated, disposable database:

```bash
TEST_DATABASE_URL=postgresql://... pnpm --filter @pryntkit/api test
```

## External services

| Service | Variables | Status |
| --- | --- | --- |
| Resend (email) | `RESEND_API_KEY`, `EMAIL_FROM` | Integrated; needs credentials and a verified sending domain |
| Cloudflare R2 / S3 | `S3_*` | Integrated; needs bucket and credentials |
| Paystack | `PAYSTACK_*` | Phase 4 |
| AI provider | `AI_*` | Phase 7 |
| Sentry / PostHog | `SENTRY_DSN`, `NEXT_PUBLIC_POSTHOG_*` | Planned (see TASKS.md) |
