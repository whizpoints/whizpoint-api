# Whizpoint WhatsApp Messaging API — ISP Integration Guide

**Live base URL:** `https://wam.whizpoint.app`  
**Public docs (copyable):** `https://wam.whizpoint.app/docs`  
**Dashboard (API keys & session):** `https://wam.whizpoint.app/dashboard/api-keys`  
**Health check:** `https://wam.whizpoint.app/health`

Whizpoint is a **WhatsApp messaging gateway**, not an ISP management system. Your billing/ISP panel decides who to message, when, and what data to send. Whizpoint renders the message, adds the correct buttons, sends it from the claimed WhatsApp number, and reports button taps and delivery back to your webhook.

---

## 1. Credentials

| Credential | Where it is used | How to get it |
| --- | --- | --- |
| `API_KEY` (`wz_live_…`) | `X-API-Key` header on every `/api/v1` call | Dashboard → API Keys → Create API key (shown once) |
| `WEBHOOK_SECRET` | Verify `X-Whizpoint-Signature` on incoming webhooks | Shown with the API key (shown once) |

Set them as server-side environment variables on your ISP panel:

```bash
WHIZPOINT_API_KEY=wz_live_...
WHIZPOINT_WEBHOOK_SECRET=...
```

> **Security:** Never put the API key or webhook secret in browser JavaScript, mobile apps, public repos, emails, or WhatsApp messages. Revoked keys immediately return HTTP `401`. To rotate, create a new key, switch your app, then revoke the old one.

An API key is bound to:
- one claimed WhatsApp sending session (must be `online`),
- a list of allowed message types (all 7 by default),
- a per-minute rate limit (default `120` requests/minute),
- an optional webhook URL + webhook secret.

Check your key's current configuration anytime:

```bash
curl -H "X-API-Key: $WHIZPOINT_API_KEY" https://wam.whizpoint.app/api/v1/me
```

---

## 2. Send a message

```http
POST https://wam.whizpoint.app/api/v1/messages
Content-Type: application/json
X-API-Key: wz_live_...
```

| Body field | Required | Rules |
| --- | --- | --- |
| `to` | Yes | Recipient WhatsApp number. Accepts `07…`, `01…`, `+254…`, `254…`, `00254…`, bare 9-digit. Normalised to `254…`. |
| `type` | Yes | One of `invoice`, `receipt`, `expiry_reminder`, `suspended`, `reconnected`, `welcome`, `custom`. |
| `reference` | Yes | Your unique business reference (max 120 chars, no line breaks), e.g. `INV-1001`. **Idempotent:** repeating the same `reference` on the same API key returns HTTP `200` and the original `message_id` without sending twice. |
| `data` | Yes | Object of string/number fields (max 500 chars each; `text` max 3,500). |

**Success response — `202 Accepted`** (or `200` for a duplicate):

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

Requests return immediately and are delivered by a durable queue that retries until the bound WhatsApp session is online.

---

## 3. Message types and `data` fields

| `type` | Purpose | Required `data` | Recommended `data` |
| --- | --- | --- | --- |
| `invoice` | Bill with amount, due date and payment actions | `amount`, `invoice_ref` | `customer_name`, `due_date`, `account_ref`, `package`, `pay_link` |
| `receipt` | Confirmed payment receipt | `amount`, `receipt_number` | `customer_name`, `invoice_ref`, `account_ref`, `package`, `payment_date`, `service_status` |
| `expiry_reminder` | Renewal reminder | `amount`, `invoice_ref`, `expiry_date` | `customer_name`, `account_ref`, `package`, `pay_link` |
| `suspended` | Suspension / disconnection notice | `account_ref` (or `invoice_ref`) | `customer_name`, `invoice_ref`, `amount`, `due_date`, `pay_link`, `reason` |
| `reconnected` | Service restored confirmation | none | `customer_name`, `package`, `valid_until`, `invoice_ref` |
| `welcome` | New customer onboarding | none | `customer_name`, `package`, `account_ref`, `valid_until` |
| `custom` | Operator-supplied text | `text` | — |

### `data` field dictionary

| Field | Description |
| --- | --- |
| `customer_name` | Greeting name ("Hello John,"). |
| `amount` | Numeric string/number like `"1500"` is auto-formatted as `KES 1,500`; other strings are shown verbatim. |
| `invoice_ref` | Invoice number; used for `PAY <ref>` replies, copy button and webhook data. |
| `receipt_number` | M-Pesa receipt code for receipts. |
| `expiry_date` | Required for `expiry_reminder`, e.g. `05/01/2027`. |
| `due_date` | Due date for invoices/suspensions, e.g. `20/12/2026`. |
| `account_ref` | ISP account reference; required for `suspended`. |
| `package` | Plan name, e.g. `Unlimited Monthly`. |
| `pay_link` | Optional HTTPS URL for Pay Now on payment types. If omitted, Whizpoint's built-in M-Pesa payment page is used. |
| `support_url` | Overrides the Support button link (defaults to your Whizpoint support page). |
| `channel_url` | Optional WhatsApp Channel link for "View Channel". |
| `reason` | Suspension reason. |
| `valid_until` | Validity date on `reconnected` / `welcome`. |
| `payment_date` | Payment timestamp on receipts, e.g. `28/12/2026 14:30`. |
| `service_status` | Status line on receipts, e.g. `Renewed successfully`. |
| `text` | Required for `custom`; full message body (max 3,500 chars). |

### Invoice request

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

### Receipt request (send only after your own payment confirmation)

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
    "payment_date": "28/12/2026 14:30",
    "service_status": "Renewed successfully"
  }
}
```

---

## 4. Copy-paste code

### cURL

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
      "account_ref": "JOHN123"
    }
  }'
```

### PHP

```php
<?php
function whizpointSend($phone, $type, $reference, $data) {
    $ch = curl_init('https://wam.whizpoint.app/api/v1/messages');
    curl_setopt_array($ch, [
        CURLOPT_POST           => true,
        CURLOPT_RETURNTRANSFER => true,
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
    $response = curl_exec($ch);
    $status   = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    return ['status' => $status, 'body' => json_decode($response, true)];
}

$result = whizpointSend('254712345678', 'invoice', 'INV-1001', [
    'customer_name' => 'John Mwangi',
    'amount'        => '1500',
    'invoice_ref'   => 'INV-1001',
    'due_date'      => '20/12/2026',
    'account_ref'   => 'JOHN123',
]);
```

### Node.js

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
console.log(res.status, result.message_id, result.status);
```

### Python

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
print(res.status_code, res.json())
```

---

## 5. Pay Now & M-Pesa behaviour

`invoice`, `expiry_reminder` and `suspended` messages include a **Pay Now** button and **Copy PAY text** button.

- With `data.pay_link`: Pay Now opens your HTTPS payment URL.
- Without `pay_link`: Pay Now opens Whizpoint's secure per-message payment page; the customer confirms their M-Pesa phone number, approves the STK prompt, and Whizpoint sends the receipt in WhatsApp automatically.
- Text fallback: if WhatsApp rejects interactive buttons, the rendered text is sent so the customer can reply `PAY <invoice_ref>` or `CANCEL`.

WhatsApp does not allow quick-reply buttons and URL buttons in the same message; Whizpoint handles button selection automatically. Message templates can be customised in Dashboard → Message Types using `{{field}}` placeholders.

---

## 6. Webhooks (button clicks & delivery)

Configure your HTTPS webhook URL on the API key. Whizpoint POSTs JSON with these headers:

```http
Content-Type: application/json
User-Agent: Whizpoint-Webhook/1.0
X-Whizpoint-Event: pay_now_clicked
X-Whizpoint-Delivery: wh_m9x2k1p8q4
X-Whizpoint-Secret: YOUR_WEBHOOK_SECRET
X-Whizpoint-Signature: sha256=<HMAC-SHA256 of the raw request body>
```

| Event | When |
| --- | --- |
| `pay_now_clicked` | Subscriber tapped Pay Now **or** replied `PAY <invoice_ref>` — start your collection process for `reference`. |
| `cancel_clicked` | Subscriber tapped Cancel or replied `CANCEL`. |
| `delivered` | WhatsApp confirmed delivery (once per message). |

Example body:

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

### Verify the signature (PHP)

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
if (($event['event'] ?? '') === 'pay_now_clicked') {
    // Look up $event['reference'] in your ISP system and start collection.
}

http_response_code(200);
echo 'OK';
```

### Verify the signature (Node.js)

```js
import crypto from 'node:crypto';
import express from 'express';

const app = express();
app.post('/whizpoint/webhook', express.raw({ type: 'application/json' }), (req, res) => {
  const secret = process.env.WHIZPOINT_WEBHOOK_SECRET;
  const expected = 'sha256=' + crypto.createHmac('sha256', secret).update(req.body).digest('hex');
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

Respond with any `2xx` within 12 seconds (redirects are not followed). Failed deliveries retry up to 6 times: 15s, 1m, 5m, 15m, 1h, 2h.

---

## 7. Status, error codes & other endpoints

| Method & path | Purpose |
| --- | --- |
| `POST /api/v1/messages` | Queue a message (`202`, or `200` for duplicate `reference`). |
| `GET /api/v1/messages/:id` | Message status, rendered content, attempts and error. |
| `GET /api/v1/me` | Key details, allowed types, rate limit, session state, webhook configured. |
| `GET /api/v1/message-types` | Types allowed for this key with required/recommended fields. |
| `GET /health` | Liveness probe. |

Message statuses: `queued`, `sending`, `sent`, `delivered`, `failed`.

| HTTP | Meaning |
| --- | --- |
| `202` | Accepted and queued — track with `message_id`. |
| `200` | Duplicate `reference` — original message returned. |
| `400` | Invalid phone, missing reference, bad URL field or missing required `data` field. |
| `401` | Missing, invalid or revoked API key. |
| `403` | Message type not allowed for this API key. |
| `429` | Rate limit exceeded — honour `Retry-After`. |

---

## 8. Go-live checklist

1. Confirm the sending WhatsApp number is **online** in Dashboard → WhatsApp Session.
2. Create/bind the API key with webhook URL and secret in Dashboard → API Keys.
3. Send each enabled message type to test number `254740841168` and inspect it on the phone.
4. Confirm webhook events arrive and signature verification passes.
5. Store `WHIZPOINT_API_KEY` and `WHIZPOINT_WEBHOOK_SECRET` in the ISP panel's secrets manager and enable production traffic.

**Support:** `https://wam.whizpoint.app/support/whizpoint-solutions-npzn00` · `support@whizpoint.app`
