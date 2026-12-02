# Node.js / TypeScript example: ticketing site → event posters

A dependency-free ticketing site (Node.js 22+) that:

1. pushes its tickets to PryntKit Studio (`POST /integrations/{id}/tickets/batch`);
2. shows "Create my poster" next to each ticket, which asks PryntKit for a single-use launch link on the
   server (`POST /campaigns/{campaignId}/launch-sessions`) and redirects the attendee to it;
3. receives signed webhooks and processes each event id once.

The API key and webhook secret stay in the server's environment. The browser only receives the
short-lived, single-use launch URL.

## Run

1. In PryntKit Studio, open **Dashboard → Integrations** and create an integration (start with *Sandbox*).
   Copy the API key when it's shown. It's only shown once.
2. Create a campaign under **Dashboard → Event posters**. In **Ticket access**, tick the integration,
   add the event ID (`EVT-2027-001` below), choose **Ticket categories** and allow `cat-vip`.
3. Optionally, add `http://<this server>/webhooks/pryntkit` as the webhook URL and copy the signing secret.
   Webhook URLs must be public HTTPS in production.
4. Start the server:

```sh
PRYNTKIT_API_URL=https://<platform>/api/v1 \
PRYNTKIT_API_KEY=chk_test_... \
PRYNTKIT_INTEGRATION_ID=<integration id> \
PRYNTKIT_CAMPAIGN_ID=<campaign id> \
PRYNTKIT_WEBHOOK_SECRET=whsec_... \
EVENT_ID=EVT-2027-001 \
node --experimental-strip-types server.ts --sync
```

5. Open http://localhost:4100. Jane's VIP ticket opens the poster editor with her name filled in.
   John's Regular ticket is refused.

The platform's end-to-end tests run this same file against a local platform.
