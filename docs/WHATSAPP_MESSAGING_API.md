[![Live](https://img.shields.io/badge/live-wam.whizpoint.app-16a34a?style=for-the-badge&logo=cloudflare&logoColor=white)](https://wam.whizpoint.app)
[![Docs](https://img.shields.io/badge/docs-%2Fdocs-2563eb?style=for-the-badge&logo=gitbook&logoColor=white)](https://wam.whizpoint.app/docs)
[![API](https://img.shields.io/badge/REST-JSON%20%2B%20HMAC-7c3aed?style=for-the-badge)](https://wam.whizpoint.app/api/v1/messages)
[![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933?style=for-the-badge&logo=node.js&logoColor=white)](https://nodejs.org/)
[![WhatsApp](https://img.shields.io/badge/Baileys-Multi--tenant-25D366?style=for-the-badge&logo=whatsapp&logoColor=white)](https://wam.whizpoint.app/dashboard/session)

**One authenticated call. The right message, buttons, M-Pesa flow and signed webhooks — handled for you.**

[Live Portal](https://wam.whizpoint.app) · [Copyable Docs](https://wam.whizpoint.app/docs) · [API Keys](https://wam.whizpoint.app/dashboard/api-keys) · [Support](https://wam.whizpoint.app/support/whizpoint-solutions-npzn00) · [Health](https://wam.whizpoint.app/health)

---

## 01. TL;DR & live URLs

> **IMPORTANT — Live API base URL: `https://wam.whizpoint.app`**
> Previous origin `https://api.whizpoint.app` is retired (returns 502). All integrations must use `wam.whizpoint.app`.

| Resource | Live URL | Notes |
| :--- | :--- | :--- |
| **Send message** | `POST https://wam.whizpoint.app/api/v1/messages` | Header `X-API-Key`, JSON body |
| **Public copyable docs** | https://wam.whizpoint.app/docs | **Copy** button on every snippet & URL |
| **Dashboard / API keys** | https://wam.whizpoint.app/dashboard/api-keys | Sign in, create & manage keys |
| **Session linker** | https://wam.whizpoint.app/linker | Pair a WhatsApp number via QR or 8-digit code |
| **Support desk** | https://wam.whizpoint.app/support/whizpoint-solutions-npzn00 | Public customer ticket page |
| **Health probe** | https://wam.whizpoint.app/health | `{"status":"ok","app":"Whizpoint",...}` |
| **Sending WhatsApp number** | `+254 754 783 683` | Online session `v33wvwhtsdj9` |
| **Test recipient** | `254740841168` | Use for pre-launch verification |

**The 10-second version:**

```bash
curl -X POST "https://wam.whizpoint.app/api/v1/messages" \
  -H "Content-Type: application/json" \
  -H "X-API-Key: YOUR_API_KEY" \
  -d '{
    "to": "254712345678",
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

> **Note:** Whizpoint is a **messaging gateway**, not an ISP management system. It does not create invoices, reconcile payments, or change subscriber state. Your ISP panel supplies the data and decides when messages go out.

---

## 02. Visual tour

All screenshots below are captured from the **live production deployment** at `https://wam.whizpoint.app` and hosted as raw GitHub image links.

### Public portal & subscriber support page

![Whizpoint live landing page](https://raw.githubusercontent.com/whizpoints/whizpoint-api/main/docs/screenshots/landing-page.jpeg)

*Figure 1 — Whizpoint live portal landing page (`https://wam.whizpoint.app`).*

![Whizpoint subscriber support page](https://raw.githubusercontent.com/whizpoints/whizpoint-api/main/docs/screenshots/support-page.jpeg)

*Figure 2 — Public subscriber support desk (`https://wam.whizpoint.app/support/whizpoint-solutions-npzn00`).*

### Copy-ready developer docs — `/docs`

The public documentation page auto-detects the live origin and puts a **Copy** button on the base URL, send URL, auth header, test number and every code block.

![Docs hero — live URLs and copy buttons](https://raw.githubusercontent.com/whizpoints/whizpoint-api/main/docs/screenshots/docs-hero.jpeg)

*Figure 3 — `/docs` hero with one-click copy buttons for live URLs and headers.*

![Docs — send a message and request schema](https://raw.githubusercontent.com/whizpoints/whizpoint-api/main/docs/screenshots/docs-send-message.jpeg)

*Figure 4 — Send endpoint, request body validation, idempotency and success response.*

![Docs — ready-to-paste code examples](https://raw.githubusercontent.com/whizpoints/whizpoint-api/main/docs/screenshots/docs-code-examples.jpeg)

*Figure 5 — Copy-ready implementations in cURL, PHP, Node.js and Python.*

![Docs — webhooks and HMAC verification](https://raw.githubusercontent.com/whizpoints/whizpoint-api/main/docs/screenshots/docs-webhooks.jpeg)

*Figure 6 — Webhook events, headers, signature verification and retry schedule.*

![Docs — statuses, error codes and go-live checklist](https://raw.githubusercontent.com/whizpoints/whizpoint-api/main/docs/screenshots/docs-errors-golive.jpeg)

*Figure 7 — Message statuses, HTTP error codes and the go-live checklist.*

> **Tip:** Send `https://wam.whizpoint.app/docs` directly to partner developers. Every snippet is one click away from their editor, and the base URL always matches the origin they opened.

---

## 03. How it works

```mermaid
flowchart LR
    A["ISP / Billing System"] -->|"POST /api/v1/messages<br/>X-API-Key + JSON"| B["Whizpoint API"]
    B --> C[("Durable Queue<br/>idempotent by reference")]
    C --> D["Dispatcher"]
    D --> E["WhatsAppManager<br/>Baileys leased session"]
    E --> F["Subscriber on WhatsApp"]
    F -->|"Pay Now / PAY ref / CANCEL / Delivery"| E
    E --> G[("Webhook Deliveries<br/>HMAC-signed")]
    G -->|"POST signed JSON"| H["ISP Webhook Endpoint"]
```

### Message lifecycle

```mermaid
sequenceDiagram
    autonumber
    participant ISP as ISP Panel
    participant API as Whizpoint API
    participant Q as Queue / Dispatcher
    participant WA as WhatsApp Session
    participant Sub as Subscriber
    participant WH as ISP Webhook

    ISP->>API: POST /api/v1/messages (X-API-Key)
    API-->>ISP: 202 Accepted { message_id, status: "queued" }
    API->>Q: Persist message (unique api_key_id + reference)
    Q->>WA: Send interactive message when session online
    WA->>Sub: Invoice / Receipt / Reminder + buttons
    Sub-->>WA: Tap Pay Now or reply PAY INV-1001
    WA->>Q: Record button event
    Q->>WH: POST { event: "pay_now_clicked", reference, ... } + X-Whizpoint-Signature
    WH-->>Q: 200 OK
    Sub-->>WA: WhatsApp delivery receipt
    Q->>WH: POST { event: "delivered", message_id }
```

**Statuses:** `queued` → `sending` → `sent` → `delivered` · or `failed` after retries are exhausted.

---

## 04. API keys & authentication

Every `/api/v1` request is authenticated with an API key in the `X-API-Key` header (the `?api_key=` query parameter also works, but the header is recommended).

### Key facts

| Property | Detail |
| :--- | :--- |
| Format | `wz_live_<random>` |
| Storage | SHA-256 hash only — **plaintext is shown once** at creation |
| Binding | One claimed WhatsApp session, allowed message types, optional webhook URL + secret, rate limit |
| Default rate limit | `120` requests / minute per key (`X-RateLimit-*` headers returned) |
| Scope | One tenant (account) |
| Rotation | Create a new key → switch your app → revoke the old key |

### Create a key in the dashboard

1. Open **https://wam.whizpoint.app/dashboard/api-keys** and sign in.
2. Click **Create API key**.
3. Fill in:
   - **Name** — e.g. `ISP Management Integration`
   - **WhatsApp session** — choose the online claimed number (`254754783683` / `v33wvwhtsdj9`)
   - **Webhook URL** — your HTTPS endpoint (optional, strongly recommended)
   - **Allowed message types** — all 7 by default
   - **Rate limit** — `120` req/min by default
4. **Copy the API key and webhook secret immediately** — they are shown once.
5. Store them as server environment variables:

```bash
WHIZPOINT_API_KEY=wz_live_...
WHIZPOINT_WEBHOOK_SECRET=...
```

> **WARNING — Server-side only.** Never put the API key or webhook secret in browser JS, mobile apps, public repositories, emails, or WhatsApp messages. Revoke immediately if exposed.

### Verify a key

```bash
curl -H "X-API-Key: YOUR_API_KEY" https://wam.whizpoint.app/api/v1/me
```

```json
{
  "success": true,
  "account": { "id": "t_J3tYa1npzN00", "name": "WHIZPOINT SOLUTIONS", "business_name": "WHIZPOINT SOLUTIONS" },
  "api_key": {
    "id": "key_...",
    "name": "ISP Management Integration",
    "prefix": "wz_live_...",
    "allowed_types": ["invoice", "receipt", "expiry_reminder", "suspended", "reconnected", "welcome", "custom"],
    "rate_limit_per_min": 120
  },
  "session": { "id": "v33wvwhtsdj9", "state": "online", "phone": "254754783683", "last_seen_at": "..." },
  "webhook_configured": true
}
```

### CLI helper — create additional keys from the API server

Located at `scripts/create-api-key.js` in the `whizpoint-api` repository:

```bash
node scripts/create-api-key.js --name "ISP Management Integration"
node scripts/create-api-key.js --name "ISP Panel" --webhook-url https://yourisp.co.ke/whizpoint/webhook
node scripts/create-api-key.js --name "Billing Only" --types invoice,receipt --rate 60
```

Prints the plaintext key and webhook secret once, then stores only the hash / encrypted secret.

---

## 05. Send a message

```http
POST https://wam.whizpoint.app/api/v1/messages
Content-Type: application/json
X-API-Key: YOUR_API_KEY
```

### Request body

| Field | Required | Validation & behaviour |
| :--- | :---: | :--- |
| `to` | Yes | `07…`, `01…`, `+254…`, `254…`, `00254…` or bare 9-digit number; normalised to `254…` |
| `type` | Yes | One of the 7 types in [§06](#06-message-types--data-fields); must be allowed for this key |
| `reference` | Yes | Unique business reference, max `120` chars, no line breaks — **idempotency key** |
| `data` | Yes | Object of string/number fields; max `500` chars each (`text` max `3,500`); URL fields must be `http(s)` |

> **Tip — Idempotency:** Re-send the same `reference` with the same API key and you get HTTP `200` with `"duplicate": true` and the original `message_id` — no duplicate WhatsApp message. Generate a new reference per billing event (e.g. `INV-1001`, `INV-1001-REMINDER-1`).

### Success response — `202 Accepted` (or `200` duplicate)

```json
{
  "success": true,
  "duplicate": false,
  "message_id": "9f2c1a7b3d4e5f60718293a4b5c6d7e8",
  "reference": "INV-1001",
  "type": "invoice",
  "to": "254712345678",
  "status": "queued",
  "session": { "id": "v33wvwhtsdj9", "state": "online" }
}
```

### Copy-paste implementations

**cURL**

```bash
curl -X POST "https://wam.whizpoint.app/api/v1/messages" \
  -H "Content-Type: application/json" \
  -H "X-API-Key: $WHIZPOINT_API_KEY" \
  -d '{
    "to": "254712345678",
    "type": "invoice",
    "reference": "INV-1001",
    "data": {
      "customer_name": "John Mwangi",
      "amount": "1500",
      "invoice_ref": "INV-1001",
      "due_date": "20/12/2026",
      "account_ref": "JOHN123",
      "package": "Unlimited Monthly"
    }
  }'
```

**PHP (cURL)**

```php
<?php
function whizpointSend(string $phone, string $type, string $reference, array $data): array {
    $ch = curl_init('https://wam.whizpoint.app/api/v1/messages');
    curl_setopt_array($ch, [
        CURLOPT_POST           => true,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT        => 15,
        CURLOPT_HTTPHEADER     => [
            'Content-Type: application/json',
            'X-API-Key: ' . getenv('WHIZPOINT_API_KEY'),
        ],
        CURLOPT_POSTFIELDS => json_encode([
            'to'        => $phone,
            'type'      => $type,
            'reference' => $reference,
            'data'      => $data,
        ]),
    ]);
    $raw    = curl_exec($ch);
    $status = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    return ['http' => $status, 'body' => json_decode($raw, true)];
}

$result = whizpointSend('254712345678', 'invoice', 'INV-1001', [
    'customer_name' => 'John Mwangi',
    'amount'        => '1500',
    'invoice_ref'   => 'INV-1001',
    'due_date'      => '20/12/2026',
    'account_ref'   => 'JOHN123',
]);
```

**Node.js (fetch)**

```js
const res = await fetch('https://wam.whizpoint.app/api/v1/messages', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'X-API-Key': process.env.WHIZPOINT_API_KEY,
  },
  body: JSON.stringify({
    to: '254712345678',
    type: 'receipt',
    reference: 'RCPT-5001',
    data: {
      customer_name: 'John Mwangi',
      amount: '1500',
      receipt_number: 'QK12ABCD34',
      invoice_ref: 'INV-1001',
    },
  }),
});

const result = await res.json();
if (!res.ok) throw new Error(result.error || 'Whizpoint request failed');
console.log(res.status, result.message_id, result.status);
```

**Python (requests)**

```python
import os
import requests

res = requests.post(
    'https://wam.whizpoint.app/api/v1/messages',
    headers={'X-API-Key': os.environ['WHIZPOINT_API_KEY']},
    json={
        'to': '254712345678',
        'type': 'expiry_reminder',
        'reference': 'EXP-1001',
        'data': {
            'customer_name': 'John Mwangi',
            'amount': '1500',
            'invoice_ref': 'INV-1001',
            'expiry_date': '05/01/2027',
            'account_ref': 'JOHN123',
        },
    },
    timeout=15,
)
res.raise_for_status()
print(res.status_code, res.json())
```

---

## 06. Message types & data fields

The `type` drives the layout, buttons and plain-text fallback. **Send `receipt` only after your own payment system confirms success.**

| `type` | Purpose | Required `data` | Recommended `data` | Payment buttons |
| :--- | :--- | :--- | :--- | :---: |
| `invoice` | Bill with amount, due date and payment actions | `amount`, `invoice_ref` | `customer_name`, `due_date`, `account_ref`, `package`, `pay_link` | Yes |
| `receipt` | Confirmed payment receipt | `amount`, `receipt_number` | `customer_name`, `invoice_ref`, `account_ref`, `package`, `payment_date`, `service_status` | — |
| `expiry_reminder` | Renewal reminder before package expiry | `amount`, `invoice_ref`, `expiry_date` | `customer_name`, `account_ref`, `package`, `pay_link` | Yes |
| `suspended` | Service suspension / disconnection notice | `account_ref` (or `invoice_ref`) | `customer_name`, `invoice_ref`, `amount`, `due_date`, `pay_link`, `reason` | Yes |
| `reconnected` | Service restored after payment | *none* | `customer_name`, `package`, `valid_until`, `invoice_ref` | — |
| `welcome` | New subscriber onboarding | *none* | `customer_name`, `package`, `account_ref`, `valid_until` | — |
| `custom` | Operator-supplied free text | `text` | — | — |

### Complete `data` field dictionary

| Field | Type | Description |
| :--- | :--- | :--- |
| `customer_name` | string | Greeting name — "Hello John," |
| `amount` | string \| number | Numeric like `"1500"` auto-formats as `KES 1,500`; other strings shown verbatim |
| `invoice_ref` | string | Invoice number; used for `PAY <ref>`, copy button and webhook `data` |
| `receipt_number` | string | M-Pesa receipt code for `receipt` messages |
| `expiry_date` | string | Required for `expiry_reminder`, e.g. `"05/01/2027"` |
| `due_date` | string | Due date for invoices/suspensions, e.g. `"20/12/2026"` |
| `account_ref` | string | ISP account reference; required for `suspended` |
| `package` | string | Plan name, e.g. `"Unlimited Monthly"` |
| `pay_link` | https URL | Optional Pay Now URL on payment types; see [§08](#08-pay-now--m-pesa) |
| `support_url` | https URL | Overrides Support button (defaults to your Whizpoint support page) |
| `channel_url` | https URL | Optional WhatsApp Channel link for "View Channel" |
| `reason` | string | Reason on `suspended`, e.g. `"outstanding balance"` |
| `valid_until` | string | Validity date on `reconnected` / `welcome` |
| `payment_date` | string | Timestamp on receipts, e.g. `"28/12/2026 14:30"` |
| `service_status` | string | Status line on receipts, e.g. `"Renewed successfully"` |
| `text` | string | Required for `custom`; full body (max `3,500` chars) |

### Ready-to-copy payloads for all 7 types

**1 · invoice**

```json
{
  "to": "254712345678",
  "type": "invoice",
  "reference": "INV-1001",
  "data": {
    "customer_name": "John Mwangi",
    "amount": "1500",
    "invoice_ref": "INV-1001",
    "due_date": "20/12/2026",
    "account_ref": "JOHN123",
    "package": "Unlimited Monthly",
    "pay_link": "https://yourisp.co.ke/pay/INV-1001"
  }
}
```

**2 · receipt**

```json
{
  "to": "254712345678",
  "type": "receipt",
  "reference": "RCPT-5001",
  "data": {
    "customer_name": "John Mwangi",
    "amount": "1500",
    "receipt_number": "QK12ABCD34",
    "invoice_ref": "INV-1001",
    "account_ref": "JOHN123",
    "package": "Unlimited Monthly",
    "payment_date": "28/12/2026 14:30",
    "service_status": "Renewed successfully"
  }
}
```

**3 · expiry_reminder**

```json
{
  "to": "254712345678",
  "type": "expiry_reminder",
  "reference": "EXP-1001",
  "data": {
    "customer_name": "John Mwangi",
    "amount": "1500",
    "invoice_ref": "INV-1001",
    "expiry_date": "05/01/2027",
    "account_ref": "JOHN123",
    "package": "Unlimited Monthly"
  }
}
```

**4 · suspended**

```json
{
  "to": "254712345678",
  "type": "suspended",
  "reference": "SUSP-1001",
  "data": {
    "customer_name": "John Mwangi",
    "account_ref": "JOHN123",
    "invoice_ref": "INV-1001",
    "amount": "1500",
    "due_date": "20/12/2026",
    "reason": "outstanding balance"
  }
}
```

**5 · reconnected**

```json
{
  "to": "254712345678",
  "type": "reconnected",
  "reference": "RESTORE-1001",
  "data": {
    "customer_name": "John Mwangi",
    "package": "Unlimited Monthly",
    "valid_until": "28/01/2027",
    "invoice_ref": "INV-1001"
  }
}
```

**6 · welcome**

```json
{
  "to": "254712345678",
  "type": "welcome",
  "reference": "WELCOME-JOHN123",
  "data": {
    "customer_name": "John Mwangi",
    "package": "Unlimited Monthly",
    "account_ref": "JOHN123",
    "valid_until": "28/01/2027"
  }
}
```

**7 · custom**

```json
{
  "to": "254712345678",
  "type": "custom",
  "reference": "NOTICE-2026-12-28",
  "data": {
    "text": "Hello John, our maintenance window is tonight 11 PM – 1 AM. Service will resume automatically."
  }
}
```

---

## 07. Buttons, templates & fallback

WhatsApp does not allow quick-reply buttons and URL buttons in the same interactive message on linked business numbers. Whizpoint handles button selection automatically:

| Message group | Buttons generated |
| :--- | :--- |
| `invoice` / `expiry_reminder` / `suspended` | **Pay Now** (URL) · **Support** or **View Channel** (URL) · **Copy PAY text** (`PAY <ref>`) |
| `receipt` | **Support** (URL) · **View Channel** (URL) · **Copy Receipt No.** |
| `reconnected` / `welcome` / `custom` | **Support** (URL) · **View Channel** (URL) |

**Plain-text fallback:** Every message is also rendered as text containing the same details. If WhatsApp rejects an interactive bubble, the dispatcher sends the text automatically, so subscribers can still reply `PAY <invoice_ref>` or `CANCEL`.

**Custom templates:** In **Dashboard → Message Types**, text per type can be overridden using `{{field}}` placeholders (e.g. `Hello {{customer_name}}, your balance is {{amount_formatted}}`). Available placeholders include every `data` key plus `business_name`, `amount_formatted`, `title`, `support_url`, `channel_url` and `pay_url`.

---

## 08. Pay Now & M-Pesa

Payment-enabled types (`invoice`, `expiry_reminder`, `suspended`) support two modes:

| Mode | How | What happens |
| :--- | :--- | :--- |
| **Your own payment link** | Send `data.pay_link` (HTTPS) | Pay Now opens your checkout URL. Copy PAY text is still included; your system handles collection and receipt. |
| **Whizpoint built-in M-Pesa** | Omit `pay_link` | Pay Now opens `https://wam.whizpoint.app/s/m/<message_id>` → customer confirms M-Pesa phone → STK push → on success Whizpoint sends the WhatsApp receipt automatically. |

```mermaid
sequenceDiagram
    participant Sub as Subscriber
    participant Pay as Whizpoint Pay Page (/s/...)
    participant MP as M-Pesa STK
    participant WA as WhatsApp
    Sub->>WA: Taps "Pay Now" (or replies PAY INV-1001)
    WA->>Pay: Opens secure per-message link
    Sub->>Pay: Enters M-Pesa phone number
    Pay->>MP: STK push
    Sub->>MP: Enters PIN
    MP-->>Pay: Callback (/n/<secret>)
    Pay->>WA: Sends payment receipt message
    WA->>Sub: "PAYMENT RECEIVED" + receipt number
```

> **Note:** The public paths `/s/` and `/n/` deliberately avoid words filtered by payment providers in callback URLs. `PUBLIC_URL` on the server must be `https://wam.whizpoint.app` so Pay Now, support links and M-Pesa callbacks resolve to the live host.

---

## 09. Events (zero-config inbox) & Webhooks

Every event is **automatically recorded against the API key that sent the message — permanently linked and with no callback/webhook URL required**. Push webhooks to an HTTPS URL are optional.

### Automatic Event Inbox (recommended — zero setup)

Poll your key's inbox with the same `X-API-Key` header you already use to send messages, then acknowledge what your system processed:

```bash
# 1. Read unread events for this API key (no callback URL needed)
curl -H "X-API-Key: YOUR_API_KEY" "https://wam.whizpoint.app/api/v1/events?unread=1"

# 2. Acknowledge processed events by id (or pass {"before":"<id or ISO time>"})
curl -X POST -H "X-API-Key: YOUR_API_KEY" -H "Content-Type: application/json" \
  -d '{"ids":["wh_..."]}' "https://wam.whizpoint.app/api/v1/events/ack"
```

`GET /api/v1/events` supports `unread=1`, `event=<type>`, `limit=<1-200>`, and `since=<event id or ISO timestamp>` (the response's `next_since` is a ready cursor). Each key only ever sees its own events. `GET /api/v1/me` also returns the inbox URLs under `events_inbox`.

### Optional push webhooks

If you prefer push delivery instead of polling, add your HTTPS webhook URL to the API key. Whizpoint POSTs a signed JSON event to that URL (the inbox continues to record events in parallel).

### Events

| `event` | Trigger | What your server should do |
| :--- | :--- | :--- |
| `pay_now_clicked` | Pay Now tapped **or** `PAY <invoice_ref>` replied | Look up `reference`, start your collection process |
| `cancel_clicked` | Cancel tapped **or** `CANCEL` replied | Close/cancel the pending payment intent |
| `delivered` | WhatsApp confirmed delivery (once per message) | Update delivery analytics |
| `payment_succeeded` | Linked M-Pesa STK payment completed | Reconcile `data.mpesa_receipt` and `data.amount` for `reference` |
| `payment_failed` | Linked M-Pesa STK payment failed after retries | Follow up with subscriber (`data.result_desc`) |

### Headers on every delivery

```http
Content-Type: application/json
User-Agent: Whizpoint-Webhook/1.0
X-Whizpoint-Event: pay_now_clicked
X-Whizpoint-Delivery: wh_m9x2k1p8q4
X-Whizpoint-Secret: YOUR_WEBHOOK_SECRET
X-Whizpoint-Signature: sha256=<HMAC-SHA256 of the RAW request body>
```

### Example payloads

**pay_now_clicked**

```json
{
  "event": "pay_now_clicked",
  "message_id": "9f2c1a7b3d4e5f60718293a4b5c6d7e8",
  "reference": "INV-1001",
  "type": "invoice",
  "phone": "254712345678",
  "session_id": "v33wvwhtsdj9",
  "data": { "invoice_ref": "INV-1001", "amount": "1500", "account_ref": "JOHN123" },
  "clicked_at": "2026-12-28T10:15:00.000Z"
}
```

**delivered**

```json
{
  "event": "delivered",
  "message_id": "9f2c1a7b3d4e5f60718293a4b5c6d7e8",
  "reference": "INV-1001",
  "type": "invoice",
  "phone": "254712345678",
  "delivered_at": "2026-12-28T10:15:04.000Z"
}
```

### Signature verification (recommended)

Verify `X-Whizpoint-Signature` against `sha256=` + HMAC-SHA256 of the **raw** request body using `YOUR_WEBHOOK_SECRET`. Do **not** re-serialise the JSON before hashing.

**PHP**

```php
<?php
$secret   = getenv('WHIZPOINT_WEBHOOK_SECRET');
$raw      = file_get_contents('php://input');
$expected = 'sha256=' . hash_hmac('sha256', $raw, $secret);

if (!hash_equals($expected, $_SERVER['HTTP_X_WHIZPOINT_SIGNATURE'] ?? '')) {
    http_response_code(401);
    exit('Invalid signature');
}

$event = json_decode($raw, true);
switch ($event['event'] ?? '') {
    case 'pay_now_clicked':
        // Start collection for $event['reference'] / $event['phone']
        break;
    case 'cancel_clicked':
        // Cancel pending payment
        break;
    case 'delivered':
        // Mark message delivered
        break;
}

http_response_code(200);
echo 'OK';
```

**Node.js / Express**

```js
import crypto from 'node:crypto';
import express from 'express';

const app = express();
app.post('/whizpoint/webhook', express.raw({ type: 'application/json' }), (req, res) => {
  const expected = 'sha256=' + crypto
    .createHmac('sha256', process.env.WHIZPOINT_WEBHOOK_SECRET)
    .update(req.body)
    .digest('hex');
  const received = req.get('X-Whizpoint-Signature') || '';
  if (expected.length !== received.length || !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(received))) {
    return res.status(401).send('Invalid signature');
  }

  const event = JSON.parse(req.body.toString('utf8'));
  if (event.event === 'pay_now_clicked') {
    // Handle payment for event.reference / event.phone
  }
  return res.status(200).json({ ok: true });
});

app.listen(8080);
```

> **IMPORTANT — Delivery contract:** Respond with any `2xx` within **12 seconds**; redirects are not followed. Failed deliveries retry up to 6 times with backoff — **15s → 1m → 5m → 15m → 1h → 2h**. Inspect every attempt in **Dashboard → Message detail → Webhook deliveries**.

---

## 10. Endpoints, statuses & errors

| Method & path | Auth | Purpose |
| :--- | :---: | :--- |
| `POST /api/v1/messages` | `X-API-Key` | Queue a message (`202`, or `200` if duplicate `reference`) |
| `GET /api/v1/messages/:id` | `X-API-Key` | Status, rendered content, attempts, error, timestamps |
| `GET /api/v1/me` | `X-API-Key` | Account, key name/prefix, allowed types, rate limit, session state, webhook configured |
| `GET /api/v1/message-types` | `X-API-Key` | Allowed types with required/recommended fields |
| `GET /api/v1/events` | `X-API-Key` | Zero-config event inbox (`unread=1`, `event`, `since`, `limit`) — no callback URL needed |
| `POST /api/v1/events/ack` | `X-API-Key` | Acknowledge inbox events (`{"ids":[...]}` or `{"before":"..."}`) |
| `GET /health` | public | Liveness probe |

### Message statuses

| Status | Meaning |
| :--- | :--- |
| `queued` | Accepted; waiting for the bound WhatsApp session / dispatcher |
| `sending` | Dispatcher is attempting WhatsApp delivery |
| `sent` | WhatsApp accepted the message |
| `delivered` | Subscriber's WhatsApp confirmed receipt |
| `failed` | Retries exhausted; inspect `error` on the message |

### HTTP responses

| Code | Meaning | Action |
| :---: | :--- | :--- |
| `202` | Accepted and queued | Track using `message_id` |
| `200` | Duplicate `reference` | Original message returned, no resend |
| `400` | Invalid phone, missing reference, invalid URL, missing required `data` | Fix payload and retry |
| `401` | Missing, invalid or revoked API key | Check `X-API-Key` |
| `403` | Message type not allowed for this key | Enable the type in the dashboard |
| `429` | Per-key rate limit exceeded | Honour `Retry-After` header |
| `404` | Message ID not found for this tenant | Check `message_id` |

---

## 11. Dashboard operator guide

Sign in at **https://wam.whizpoint.app/login** to manage the service.

| Page | URL | Use it for |
| :--- | :--- | :--- |
| Overview | `/dashboard` | Tenant KPIs, quick links, session health |
| WhatsApp Session | `/dashboard/session` | Claim the linked number, check `online` status, restart/revoke |
| API Keys | `/dashboard/api-keys` | Create, update and revoke keys; copy automatic inbox URL; optional webhook URL & secret |
| Team & Users | `/dashboard/team` | View all users, create users, generate copiable password reset links, suspend, force sign-out |
| System Logs | `/dashboard/logs` | Live real-time feed of messages, deliveries, button clicks, webhooks, payments and audit events |
| Message Types | `/dashboard/templates` | Customise message bodies with `{{field}}` placeholders |
| Test Sender | `/dashboard/test` | Send a sample message manually |
| Delivery Reports | `/dashboard/messages` | Search messages, view rendered content, errors and webhook attempts |
| Customers & Bulk | `/dashboard/customers`, `/dashboard/bulk` | Subscriber directory and bulk sends |
| Settings & Tickets | `/dashboard/settings`, `/dashboard/tickets` | Support URLs, channel links, ticket queue |

### Pairing a sending number

1. Open **https://wam.whizpoint.app/linker**.
2. Choose **QR Code Scan** or **8-Digit Pairing Code**.
3. On the phone: *WhatsApp → Settings → Linked devices → Link a device*.
4. Two messages arrive in the phone's own chat — a confirmation banner and a security notice with **Copy Session Key** (`whizpoint!…`).
5. Paste that key into **Dashboard → WhatsApp Session → Claim session**.
6. Wait for the badge to become **online** before sending production traffic.

### Session statuses

`unclaimed` · `connecting` · `online` · `reconnecting` · `conflict` (440 duplicate worker) · `logged_out` (401 re-pair required) · `revoked`

---

## 12. Go-live checklist & team handoff

### Pre-launch checklist

- [x] Sending WhatsApp number is **online** in `/dashboard/session`
- [x] API key created, bound to that session, with allowed types and rate limit
- [ ] Webhook URL configured and `X-Whizpoint-Signature` verified on partner server
- [ ] All enabled message types sent to test number `254740841168` and visually checked on the phone
- [ ] `pay_now_clicked`, `cancel_clicked` and `delivered` webhooks confirmed end-to-end
- [ ] Credentials stored in the partner's secrets manager (never in source code)
- [ ] Partner enabled production traffic

### Copyable handoff brief for an ISP dev team

Replace `YOUR_API_KEY` and `YOUR_WEBHOOK_SECRET` with the credentials issued from `/dashboard/api-keys` before sending.

```text
WHIZPOINT WHATSAPP MESSAGING API — INTEGRATION HANDOFF

Live base URL:       https://wam.whizpoint.app
Send message:        POST https://wam.whizpoint.app/api/v1/messages
Copyable docs:       https://wam.whizpoint.app/docs
Dashboard / keys:    https://wam.whizpoint.app/dashboard/api-keys
Health check:        https://wam.whizpoint.app/health
Sending WhatsApp:    +254 754 783 683 (online)

Credentials (server-side only, store in env vars):
  WHIZPOINT_API_KEY=YOUR_API_KEY
  WHIZPOINT_WEBHOOK_SECRET=YOUR_WEBHOOK_SECRET

Allowed types: invoice, receipt, expiry_reminder, suspended, reconnected, welcome, custom
Rate limit: 120 requests/minute

Example:
curl -X POST "https://wam.whizpoint.app/api/v1/messages" \
  -H "Content-Type: application/json" \
  -H "X-API-Key: YOUR_API_KEY" \
  -d '{"to":"254712345678","type":"invoice","reference":"INV-1001",
       "data":{"customer_name":"John Mwangi","amount":"1500",
               "invoice_ref":"INV-1001","due_date":"20/12/2026","account_ref":"JOHN123"}}'

Key rules:
- "to" accepts 07..., 01..., +254..., 254..., 00254..., bare 9-digit.
- "reference" is unique per key and idempotent (duplicate returns 200 + original message_id).
- 202 Accepted means queued; track via GET /api/v1/messages/:id or the "delivered" webhook.

Required data:
  invoice         amount, invoice_ref
  receipt         amount, receipt_number
  expiry_reminder amount, invoice_ref, expiry_date
  suspended       account_ref (or invoice_ref)
  reconnected     none
  welcome         none
  custom          text

Optional data: customer_name, due_date, account_ref, package, pay_link (https),
support_url (https), channel_url (https), reason, valid_until, payment_date, service_status.

Pay Now:
- Send pay_link to open your own HTTPS checkout, or omit it to use Whizpoint's built-in
  M-Pesa STK page (customer confirms phone, approves PIN, receipt sent in WhatsApp).
- Subscribers can also reply "PAY <invoice_ref>" or "CANCEL".

Webhooks (POST JSON to your HTTPS endpoint):
  pay_now_clicked | cancel_clicked | delivered
  Headers: X-Whizpoint-Event, X-Whizpoint-Delivery, X-Whizpoint-Secret,
           X-Whizpoint-Signature: sha256=<HMAC-SHA256 of RAW body with webhook secret>
  Verify with hash_equals / timingSafeEqual. Reply 2xx within 12s.
  Retries: 15s, 1m, 5m, 15m, 1h, 2h (max 6).

Errors: 202 queued | 200 duplicate | 400 bad payload | 401 bad key | 403 type not allowed | 429 rate limit

Test all types to 254740841168, verify webhook signature, then enable production.
Full copy-ready code (cURL, PHP, Node.js, Python, webhook receivers): https://wam.whizpoint.app/docs
Support: support@whizpoint.app | https://wam.whizpoint.app/support/whizpoint-solutions-npzn00

Please reply with: your webhook URL, whether you pass pay_link or use built-in M-Pesa,
the message types you will enable first, and your go-live date.
```

---

## 13. Troubleshooting & FAQ

| Symptom | Likely cause | Fix |
| :--- | :--- | :--- |
| Messages stay `queued` | Key has no session bound, or WhatsApp session offline | Check `/dashboard/session` and the message's `error` field |
| Session `conflict` (`440`) | Another process connected with the same credentials | Stop duplicate worker, then press **Restart** once |
| Session `logged_out` (`401`) | Phone removed the linked device | Re-pair in `/linker` and claim again |
| `401` on `/api/v1/*` | Missing/revoked key, or key pasted with spaces | Copy key cleanly into `X-API-Key`; check `/dashboard/api-keys` |
| `403` on send | Type not enabled for the key | Enable type in **API Keys → Allowed types** |
| Interactive message not visible | WhatsApp rejected CTA bubble | Text fallback is sent automatically; check logs for `interactive send failed` |
| Webhook not arriving | URL not configured, non-2xx, slow response or redirect | Must be HTTPS, return `2xx` within 12s, no redirects; check **Message detail → Webhook deliveries** |
| Pay Now link broken | Stale `PUBLIC_URL` on server | Ensure `PUBLIC_URL=https://wam.whizpoint.app` |

### Frequently asked questions

**Can we send from multiple WhatsApp numbers?**
Yes. Each number is an isolated tenant session (`whizpoint!<id>`), and each API key binds to one session. Create a key per sending number.

**Does Whizpoint create our invoices or reconcile M-Pesa?**
No. Your ISP panel owns billing state. Whizpoint delivers messages and can collect M-Pesa for payment-enabled messages when you omit `pay_link`.

**What if our webhook is briefly down?**
Deliveries are persisted and retried up to 6 times with backoff (15s → 2h). No events are lost during short outages.

**How do we rotate credentials?**
Create a new key in `/dashboard/api-keys`, deploy it to your ISP panel, verify `/api/v1/me`, then revoke the old key.

**Where do we get more keys or help?**
Dashboard → **API Keys**, or contact `support@whizpoint.app` / https://wam.whizpoint.app/support/whizpoint-solutions-npzn00.

---

**Whizpoint Solutions** · *Engineering software that moves Kenya forward*
[Live Portal](https://wam.whizpoint.app) · [Copyable /docs](https://wam.whizpoint.app/docs) · [API Keys](https://wam.whizpoint.app/dashboard/api-keys) · [Support](https://wam.whizpoint.app/support/whizpoint-solutions-npzn00)
