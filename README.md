# Whizpoint WhatsApp Messaging API

A self-hosted, multi-tenant WhatsApp messaging service for ISP billing systems. Customer systems call one
authenticated HTTP endpoint; Whizpoint renders the right message, adds the right buttons, sends it from the
claimed WhatsApp number, and reports button taps and delivery back through signed webhooks.

Whizpoint is **not** an ISP management system. It does not create invoices, reconcile payments or change
customer service state. The caller decides the message type and supplies the data.

---

## What it does

- **Multi-tenant sessions.** Any number of WhatsApp numbers can be linked, each isolated as `whizpoint!<id>`.
- **Message types drive the UI.** `invoice`, `receipt`, `expiry_reminder`, `suspended`, `reconnected`,
  `welcome` and `custom` each have their own layout, buttons and plain-text fallback.
- **Durable queue.** Requests return `202` immediately; a dispatcher retries until the bound session is online.
- **Webhooks.** `pay_now_clicked`, `cancel_clicked`, `delivered` and failures are POSTed with an HMAC signature.
- **Operational dashboard.** Overview, Session Manager, API Keys, Message Types, Message Log and Docs.
- **Isolated pairing.** The Session Linker uses a temporary socket that is destroyed before the production
  worker connects, preventing `440` conflicts.

## Message flow

```
customer website / billing system
        │  POST /api/v1/messages   (X-API-Key + JSON)
        ▼
Express API ──► messages table (queued, idempotent by reference)
        │
        ▼
dispatcher ──► WhatsAppManager ──► Baileys socket (leased session)
        │
        ├──► WhatsApp recipient (interactive buttons or text fallback)
        └──► button taps / receipts ──► webhook_deliveries ──► customer webhook
```

## Requirements

- Node.js **20+**
- A persistent disk (session bundles and the local database live under `data/`)
- An HTTPS origin (a tunnel is fine for testing)
- A phone with WhatsApp to link as the sending number

---

## Quick start (local)

```bash
cd whizpoint-api
npm install
cp .env.example .env
npm run seed
npm start
```

Open <http://localhost:3000/login> and sign in with the seeded account
(`admin@whizpoint.local` / `WhizpointAdmin123!` unless you changed `.env`).

`npm run seed` also prints a one-time API key in development. Put it in `.env` as `WHIZPOINT_API_KEY`
and bind it to a session in the dashboard before sending.

### Link the sending number

1. Open <http://localhost:3000/linker>.
2. Choose **QR Code Scan** or **8-Digit Pairing Code**.
3. On the phone: WhatsApp → Settings → Linked devices → Link a device.
4. After linking, two messages arrive in the phone's own chat: a confirmation banner and a security notice
   with a **Copy Session Key** button.
5. Copy the session key (`whizpoint!…`) and paste it into **Dashboard → WhatsApp Session → Claim session**.
6. Wait for the session badge to become **online**.

### Create the integration key

1. **Dashboard → API Keys → Create API key.**
2. Bind it to the linked session.
3. Add the customer webhook URL (optional but recommended).
4. Choose the allowed message types and rate limit.
5. Copy the key and webhook secret immediately — they are shown once.

### Send a test

```bash
npm run send-test invoice
# or
npm run send-test receipt 254740841168
```

Or curl:

```bash
curl -X POST http://localhost:3000/api/v1/messages \
  -H "Content-Type: application/json" \
  -H "X-API-Key: YOUR_API_KEY" \
  -d '{
    "to": "254740841168",
    "type": "invoice",
    "reference": "INV-1001",
    "data": {
      "customer_name": "John Mwangi",
      "amount": "1500",
      "invoice_ref": "INV-1001",
      "due_date": "20/12/2026",
      "account_ref": "JOHN123"
    }
  }'
```

Full copy-ready integration docs (cURL, PHP, Node, Python, webhooks, API keys) are at
`/docs` (`https://wam.whizpoint.app/docs`) and in [docs/INTEGRATION.md](docs/INTEGRATION.md).

---

## Production with a tunnel

The Node process stays on port `3000`. Terminate TLS at the tunnel/reverse proxy and set:

```env
NODE_ENV=production
PUBLIC_URL=https://wam.whizpoint.app
PORT=3000
ENCRYPTION_KEY=<48-byte base64url secret>
COOKIE_SECRET=<48-byte base64url secret>
TURSO_DATABASE_URL=libsql://<db>.turso.io
TURSO_AUTH_TOKEN=<token>
WHATSAPP_WORKER=on
```

Example Cloudflare Tunnel config:

```yaml
tunnel: whizpoint-api
credentials-file: C:\Users\you\.cloudflared\<id>.json

ingress:
  - hostname: wam.whizpoint.app
    service: http://localhost:3000
  - service: http_status:404
```

Set `PUBLIC_URL=https://wam.whizpoint.app` **before** linking a number, so the security message's dashboard
button uses the public HTTPS URL.

Generate secrets:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

> Only run **one** worker process per session. Multiple processes would fight over the same WhatsApp
> session; the lease prevents most collisions, and a `440` conflict stops retries instead of looping.

---

## API reference (summary)

`POST /api/v1/messages` with header `X-API-Key`.

| Field | Required | Notes |
| --- | --- | --- |
| `to` | yes | `07…`, `01…`, `+254…`, `254…`, `00254…`, bare 9-digit accepted |
| `type` | yes | One of the seven message types |
| `reference` | yes | Unique per API key. Repeats return the original message (idempotent) |
| `data` | yes | Object with the fields for that type |

| Type | Required `data` |
| --- | --- |
| `invoice` | `amount`, `invoice_ref` |
| `receipt` | `amount`, `receipt_number` |
| `expiry_reminder` | `amount`, `invoice_ref`, `expiry_date` |
| `suspended` | `account_ref` (or `invoice_ref`) |
| `reconnected` | none |
| `welcome` | none |
| `custom` | `text` |

Common optional fields: `customer_name`, `package`, `account_ref`, `due_date`, `pay_link`, `support_url`,
`channel_url`, `reason`, `valid_until`, `payment_date`, `service_status`.

Other endpoints:

- `GET /api/v1/messages/:id` — message status and rendered content.
- `GET /api/v1/me` — key, session state and webhook configuration.
- `GET /api/v1/message-types` — types allowed for this key.
- `GET /health` — liveness probe.

Statuses: `queued`, `sending`, `sent`, `delivered`, `failed`.

## WhatsApp button constraints

WhatsApp does not allow quick-reply buttons and call-to-action buttons in the same interactive message.
Whizpoint uses two strategies:

| Case | Buttons |
| --- | --- |
| Invoice / expiry / suspended **with** `pay_link` | Pay Now (URL), Copy Reference, Support or View Channel — all CTA |
| Invoice / expiry / suspended **without** `pay_link` | Pay Now + Cancel quick replies, with `PAY <ref>` / `CANCEL` text fallback |
| Receipt | Copy Receipt No., Support, View Channel |
| Restored / Welcome / Custom | Support, View Channel |

If an interactive message is rejected by WhatsApp, the dispatcher falls back to the rendered text, which always
contains the same information plus reply instructions.

## Webhooks

POST JSON to the API key's webhook URL with:

- `X-Whizpoint-Event` — `pay_now_clicked`, `cancel_clicked`, `delivered`
- `X-Whizpoint-Secret` — the shared secret shown when the key was created
- `X-Whizpoint-Signature` — `sha256=<HMAC-SHA256 of the raw body>`
- `X-Whizpoint-Delivery` — delivery attempt id

Reply with any `2xx`. Failed deliveries retry with backoff (15s → 2h, six attempts by default) and are visible
in **Message detail → Webhook deliveries**.

## Session lifecycle

| Status | Meaning |
| --- | --- |
| `unclaimed` | Linked in the Session Linker, not yet claimed by an account |
| `connecting` | Worker acquired the lease and is opening the socket |
| `online` | Connected and able to send |
| `reconnecting` | Transient drop; retrying with backoff |
| `conflict` | `440` replacement; stop duplicate workers |
| `logged_out` | `401` logout; retries stop, re-pair required |
| `revoked` | Unlinked from the dashboard; credentials deleted |

Signal keys and credentials are encrypted with AES-256-GCM and stored in the `wa_sessions.bundle_enc` column.
Bundles are re-written on credential updates and on disconnect. A single-owner lease prevents two workers
from connecting the same session.

## Project layout

```
server.js                 Express entry, auth pages, error handling, graceful shutdown
src/config.js             Env + dev secret generation
src/db.js                 libSQL client, schema, query helpers, audit log
src/crypto.js             scrypt, AES-GCM, HMAC, key/session id generation
src/auth.js               Signed cookie sessions, requireUser
src/phone.js              Kenyan/international normalisation and JID helpers
src/ratelimit.js          In-memory per-key / per-IP buckets
src/webhooks.js           Signed delivery worker with retries
src/messages/types.js     Catalogue, validation, allowed types
src/messages/render.js    Bodies, footers, button planning, text fallback
src/messages/service.js   Idempotent create + resend
src/messages/dispatcher.js Durable send loop
src/wa/authState.js       Baileys auth state + BufferJSON snapshot
src/wa/store.js           Encrypted bundle persistence + leases
src/wa/manager.js         Multi-session worker: hydrate, reconnect, send
src/wa/inbound.js         Button replies, PAY/CANCEL text, receipts
src/wa/linker.js          Isolated QR / pairing-code sockets
src/routes/api.js         Public API
src/routes/dashboard.js   Dashboard actions
src/routes/linker.js      Linker JSON endpoints
src/views/                Server-rendered UI
scripts/seed.js           Create account + demo key
scripts/send-test.js      Send a sample message
```

## Operational checklist before an account goes live

1. Link the WhatsApp number in the Session Linker.
2. Claim the session in the dashboard and wait for **online**.
3. Create an API key bound to that session, with a webhook URL.
4. Send each enabled message type to the test number `254740841168` and inspect it on the phone.
5. Confirm webhook events arrive and verify the signature on the customer server.
6. Only then enable the key in the customer system.

## Troubleshooting

- **Messages stay queued** — the API key is not bound to a session, or the session is offline. Check
  **WhatsApp Session** and the message's error field.
- **Session says `conflict` (440)** — another process is using the same credentials. Stop it, then press
  **Restart** once.
- **Session says `logged_out` (401)** — the phone removed the linked device. Link the number again.
- **QR never appears** — outbound WebSocket access to WhatsApp is blocked, or the Baileys version is stale.
- **Interactive message not visible** — the text fallback is sent automatically; check server logs for
  `interactive send failed`.
- **Webhook failures** — endpoints must return `2xx` quickly. Redirects are not followed.
```
