import { layout, escapeHtml } from './layout.js';
import { config } from '../config.js';
import { MESSAGE_TYPES, MESSAGE_TYPE_KEYS } from '../messages/types.js';

function copyButton(value, label = 'Copy') {
  return `<button type="button" class="btn btn-ghost btn-sm" data-copy="${escapeHtml(value)}" data-label="${escapeHtml(label)}">${escapeHtml(label)}</button>`;
}

function snippet(code, label) {
  return `<div style="margin-top:10px">
    <div class="btn-row" style="justify-content:space-between;margin-bottom:8px">
      <span class="kpi-label">${escapeHtml(label || 'Copyable example')}</span>
      ${copyButton(code, 'Copy code')}
    </div>
    <pre class="code">${escapeHtml(code)}</pre>
  </div>`;
}

function section(id, title, subtitle, inner) {
  return `<div class="card" id="${id}" style="margin-bottom:16px;scroll-margin-top:20px">
    <h2>${escapeHtml(title)}</h2>
    ${subtitle ? `<p class="card-sub" style="margin:6px 0 0">${subtitle}</p>` : ''}
    ${inner}
  </div>`;
}

export function docsPage({ user, base }) {
  const origin = (base || config.publicUrl).replace(/\/+$/, '');
  const sendUrl = `${origin}/api/v1/messages`;
  const test = config.testNumber;
  const keysUrl = `${origin}/dashboard/api-keys`;
  const supportUrl = `${origin}/support/whizpoint-solutions-npzn00`;

  /* ------------------------------- Snippets ------------------------------ */

  const curlExample = `curl -X POST "${sendUrl}" \\
  -H "Content-Type: application/json" \\
  -H "X-API-Key: YOUR_API_KEY" \\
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
      "package": "Unlimited Monthly",
      "pay_link": "https://yourisp.co.ke/pay/INV-1001"
    }
  }'`;

  const successExample = `{
  "success": true,
  "duplicate": false,
  "message_id": "9f2c1a7b3d4e5f60718293a4b5c6d7e8",
  "reference": "INV-1001",
  "type": "invoice",
  "to": "254712345678",
  "status": "queued",
  "session": {
    "id": "v33wvwhtsdj9",
    "state": "online"
  }
}`;

  const invoicePayload = `{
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
}`;

  const receiptPayload = `{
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
}`;

  const phpExample = `<?php
function whizpointSend($phone, $type, $reference, $data) {
    $ch = curl_init('${sendUrl}');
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
]);`;

  const nodeExample = `const res = await fetch('${sendUrl}', {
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
console.log(res.status, result.message_id, result.status);`;

  const pythonExample = `import os
import requests

res = requests.post(
    '${sendUrl}',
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
print(res.status_code, res.json())`;

  const webhookPayload = `{
  "event": "pay_now_clicked",
  "message_id": "9f2c1a7b3d4e5f60718293a4b5c6d7e8",
  "reference": "INV-1001",
  "type": "invoice",
  "phone": "254712345678",
  "session_id": "v33wvwhtsdj9",
  "data": {
    "invoice_ref": "INV-1001",
    "amount": "1500",
    "account_ref": "JOHN123"
  },
  "clicked_at": "2026-12-28T10:15:00.000Z"
}`;

  const webhookHeaders = `Content-Type: application/json
User-Agent: Whizpoint-Webhook/1.0
X-Whizpoint-Event: pay_now_clicked
X-Whizpoint-Delivery: wh_m9x2k1p8q4
X-Whizpoint-Secret: YOUR_WEBHOOK_SECRET
X-Whizpoint-Signature: sha256=<HMAC-SHA256 of the raw request body>`;

  const webhookPhp = `<?php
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
        // Subscriber tapped Pay Now or replied PAY <invoice_ref>.
        // Start your payment/collection process for $event['reference'].
        break;
    case 'cancel_clicked':
        // Subscriber cancelled the Pay Now flow.
        break;
    case 'delivered':
        // WhatsApp confirmed delivery of $event['message_id'].
        break;
}

http_response_code(200);
echo 'OK';`;

  const webhookNode = `import crypto from 'node:crypto';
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

app.listen(8080);`;

  const statusChecks = `GET ${origin}/api/v1/me
X-API-Key: YOUR_API_KEY

GET ${origin}/api/v1/messages/9f2c1a7b3d4e5f60718293a4b5c6d7e8
X-API-Key: YOUR_API_KEY

GET ${origin}/api/v1/message-types
X-API-Key: YOUR_API_KEY

GET ${origin}/health`;

  const typesRows = MESSAGE_TYPE_KEYS.map((type) => {
    const meta = MESSAGE_TYPES[type];
    return `<tr>
      <td class="mono">${escapeHtml(type)}</td>
      <td>${escapeHtml(meta.summary)}</td>
      <td class="mono">${escapeHtml(meta.required.join(', ') || 'none')}</td>
      <td class="mono">${escapeHtml(meta.recommends.join(', ') || 'none')}</td>
    </tr>`;
  }).join('');

  const fieldRows = [
    ['customer_name', 'string', 'Greeting name shown in the message ("Hello John,").'],
    ['amount', 'string | number', 'Numeric amount (e.g. "1500") is auto-formatted as KES 1,500; any other string is shown verbatim.'],
    ['invoice_ref', 'string', 'Invoice number. Used for PAY <ref> replies, button actions and webhook data.'],
    ['receipt_number', 'string', 'M-Pesa receipt code for receipt messages; copied by the "Copy Receipt No." button.'],
    ['expiry_date', 'string', 'Required for expiry_reminder, e.g. "05/01/2027".'],
    ['due_date', 'string', 'Due date shown on invoices and suspension notices, e.g. "20/12/2026".'],
    ['account_ref', 'string', 'ISP account / subscriber reference. Required for suspended; copied by "Copy Reference".'],
    ['package', 'string', 'Internet plan name, e.g. "Unlimited Monthly".'],
    ['pay_link', 'https URL', 'Optional payment URL for invoice / expiry_reminder / suspended. When omitted, Pay Now opens Whizpoint\'s built-in M-Pesa payment page for that message.'],
    ['support_url', 'https URL', 'Overrides the Support button link. Defaults to your Whizpoint support page.'],
    ['channel_url', 'https URL', 'Optional WhatsApp Channel link for the "View Channel" button.'],
    ['reason', 'string', 'Reason shown on suspended messages, e.g. "outstanding balance".'],
    ['valid_until', 'string', 'Expiry / validity date on reconnected and welcome messages.'],
    ['payment_date', 'string', 'Payment timestamp on receipts, e.g. "28/12/2026 14:30".'],
    ['service_status', 'string', 'Status line on receipts, e.g. "Renewed successfully".'],
    ['text', 'string', 'Required for custom. Full body text (max 3,500 characters).'],
  ]
    .map(
      ([name, type, desc]) =>
        `<tr><td class="mono">${escapeHtml(name)}</td><td class="mono">${escapeHtml(type)}</td><td>${escapeHtml(desc)}</td></tr>`,
    )
    .join('');

  const body = `
    <div class="card card-tint" style="margin-bottom:16px">
      <div class="split">
        <div>
          <span class="section-kicker" style="margin-bottom:6px">Developer documentation • copy-ready</span>
          <h2 style="font-size:22px">Whizpoint WhatsApp Messaging API</h2>
          <p class="card-sub" style="margin:6px 0 0">Your ISP panel makes one authenticated HTTP call. Whizpoint renders the message, adds the right buttons, sends it from the claimed WhatsApp number and reports clicks/delivery back by signed webhook.</p>
        </div>
        <div class="btn-row">${copyButton(origin, 'Copy API URL')}${copyButton(sendUrl, 'Copy send URL')}</div>
      </div>
      <div class="grid grid-3" style="margin-top:16px">
        <div class="mini-card"><span class="kpi-label">Base URL (live)</span><div class="mono" style="margin-top:6px">${escapeHtml(origin)}</div><div class="btn-row" style="margin-top:8px">${copyButton(origin, 'Copy')}</div></div>
        <div class="mini-card"><span class="kpi-label">Send endpoint</span><div class="mono" style="margin-top:6px">POST /api/v1/messages</div><div class="btn-row" style="margin-top:8px">${copyButton(sendUrl, 'Copy URL')}</div></div>
        <div class="mini-card"><span class="kpi-label">Authentication</span><div class="mono" style="margin-top:6px">X-API-Key: YOUR_API_KEY</div><div class="btn-row" style="margin-top:8px">${copyButton('X-API-Key: YOUR_API_KEY', 'Copy header')}</div></div>
      </div>
      <div class="grid grid-2" style="margin-top:12px">
        <div class="mini-card"><span class="kpi-label">Test number</span><div class="mono" style="margin-top:6px">${escapeHtml(test)}</div><div class="btn-row" style="margin-top:8px">${copyButton(test, 'Copy number')}</div></div>
        <div class="mini-card"><span class="kpi-label">API keys dashboard</span><div class="mono" style="margin-top:6px">${escapeHtml(keysUrl)}</div><div class="btn-row" style="margin-top:8px">${copyButton(keysUrl, 'Copy link')}</div></div>
      </div>
      <div class="btn-row" style="margin-top:14px">
        <a class="btn btn-ghost btn-sm" href="#api-keys">1. API keys</a>
        <a class="btn btn-ghost btn-sm" href="#send">2. Send a message</a>
        <a class="btn btn-ghost btn-sm" href="#types">3. Message types</a>
        <a class="btn btn-ghost btn-sm" href="#examples">4. Code examples</a>
        <a class="btn btn-ghost btn-sm" href="#payments">5. Pay Now</a>
        <a class="btn btn-ghost btn-sm" href="#webhooks">6. Webhooks</a>
        <a class="btn btn-ghost btn-sm" href="#endpoints">7. Other endpoints</a>
        <a class="btn btn-ghost btn-sm" href="#errors">8. Errors</a>
        <a class="btn btn-ghost btn-sm" href="#golive">9. Go-live</a>
        <a class="btn btn-ghost btn-sm" href="#support-groups">10. Support groups</a>
      </div>
    </div>

    ${section(
      'how-it-works',
      'How the integration works',
      'Whizpoint is a messaging gateway, not an ISP management system. Your system decides who to message, when, and what the data says.',
      snippet(
        `Your ISP / billing system
  │  POST ${sendUrl}   (X-API-Key + JSON)
  ▼
Whizpoint API ──► durable queue (idempotent by "reference")
  │
  ▼
WhatsApp session (claimed number) ──► customer receives interactive message
  │
  └──► Pay Now tap / PAY <ref> / delivery ──► signed POST to your webhook URL`,
        'Message flow',
      ),
    )}

    ${section(
      'api-keys',
      '1. API keys & authentication',
      'Every request must carry an active API key in the X-API-Key header (or ?api_key= query parameter; header is recommended).',
      `<div class="table-wrap"><table>
        <thead><tr><th>Item</th><th>Details</th></tr></thead>
        <tbody>
          <tr><td class="mono">Key format</td><td><span class="mono">wz_live_…</span> — generated in the dashboard; only the SHA-256 hash is stored, so copy it immediately.</td></tr>
          <tr><td class="mono">Where to create</td><td><a href="/dashboard/api-keys">Dashboard → API Keys → Create API key</a> (${escapeHtml(keysUrl)}). Sign in first if you are not logged in.</td></tr>
          <tr><td class="mono">Key settings</td><td>Name, bound WhatsApp session, optional webhook URL + webhook secret, allowed message types, per-minute rate limit (default 120 req/min).</td></tr>
          <tr><td class="mono">Webhook secret</td><td>Shown once next to the API key and used to verify webhook signatures. Keep it beside the API key on your server.</td></tr>
          <tr><td class="mono">Check a key</td><td><span class="mono">GET ${origin}/api/v1/me</span> shows the key name, prefix, allowed types, rate limit, bound session state and whether a webhook is configured.</td></tr>
          <tr><td class="mono">Rotate / revoke</td><td>Create a new key in the dashboard, switch your ISP system to it, then revoke the old key. Revoked keys immediately return HTTP 401.</td></tr>
        </tbody>
      </table></div>
      <div class="alert alert-warn" style="margin-top:14px;margin-bottom:0">Server-side only. Never place the API key or webhook secret in browser JavaScript, mobile apps, public repositories, emails or WhatsApp messages.</div>`,
    )}

    ${section(
      'send',
      '2. Send a message',
      `POST ${sendUrl} — returns 202 (Accepted) as soon as the message is queued.`,
      `<div class="table-wrap"><table>
        <thead><tr><th>Field</th><th>Required</th><th>Description</th></tr></thead>
        <tbody>
          <tr><td class="mono">to</td><td>Yes</td><td>Recipient WhatsApp number. Accepts <span class="mono">07…</span>, <span class="mono">01…</span>, <span class="mono">+254…</span>, <span class="mono">254…</span>, <span class="mono">00254…</span> and bare 9-digit numbers; normalised automatically to 254…</td></tr>
          <tr><td class="mono">type</td><td>Yes</td><td>One of the seven message types below. Must be in the API key's allowed types.</td></tr>
          <tr><td class="mono">reference</td><td>Yes</td><td>Your unique business reference (max 120 chars, no line breaks), e.g. <span class="mono">INV-1001</span>. Idempotent: repeating the same reference with the same key returns HTTP 200 and the original <span class="mono">message_id</span> without sending twice.</td></tr>
          <tr><td class="mono">data</td><td>Yes</td><td>Object containing the fields for the chosen message type. All values must be strings or numbers (max 500 chars each; <span class="mono">text</span> max 3,500).</td></tr>
        </tbody>
      </table></div>
      ${snippet(curlExample, 'cURL — send an invoice')}
      <div class="section-title" style="margin-top:16px">Success response — 202 Accepted (or 200 for a duplicate)</div>
      ${snippet(successExample, 'Response JSON')}
      <div class="alert alert-info" style="margin-top:14px;margin-bottom:0"><span class="mono">status</span> is <span class="mono">queued</span> while the dispatcher waits for the bound WhatsApp session. Track delivery with <span class="mono">GET /api/v1/messages/:id</span> or the <span class="mono">delivered</span> webhook.</div>`,
    )}

    ${section(
      'types',
      '3. Message types & data fields',
      'The type controls the layout, buttons and text fallback. Send a receipt only after your own payment confirmation.',
      `<div class="table-wrap"><table>
        <thead><tr><th>type</th><th>Purpose</th><th>Required data</th><th>Recommended data</th></tr></thead>
        <tbody>${typesRows}</tbody>
      </table></div>
      <div class="section-title" style="margin-top:18px">Data field reference (used inside "data")</div>
      <div class="table-wrap"><table>
        <thead><tr><th>Field</th><th>Type</th><th>Description</th></tr></thead>
        <tbody>${fieldRows}</tbody>
      </table></div>
      <div class="grid grid-2" style="margin-top:16px">
        <div><h3>Invoice request</h3>${snippet(invoicePayload, 'Copy invoice JSON')}</div>
        <div><h3>Receipt request</h3>${snippet(receiptPayload, 'Copy receipt JSON')}</div>
      </div>`,
    )}

    ${section(
      'examples',
      '4. Ready-to-paste code',
      'Replace YOUR_API_KEY with the key from your dashboard. Set it as an environment variable WHIZPOINT_API_KEY on your server.',
      snippet(phpExample, 'PHP (cURL)')
        + snippet(nodeExample, 'Node.js (fetch)')
        + snippet(pythonExample, 'Python (requests)'),
    )}

    ${section(
      'payments',
      '5. Pay Now & M-Pesa behaviour',
      'Invoice, expiry_reminder and suspended messages are payment-enabled. Whizpoint adds a Pay Now button and a "Copy PAY text" button automatically.',
      `<div class="alert alert-info" style="margin-top:0"><strong>ISP panels that only send <span class="mono">type: "custom"</span> + <span class="mono">data.text</span>:</strong> you do not need to change your message type or headers. When the rendered text contains a positive amount (for example <span class="mono">amount 1000</span>, <span class="mono">Pay KES 2,500</span>) and billing wording (expiry, renewal, suspension, invoice), Whizpoint automatically upgrades it to a payment-enabled message, keeps your wording verbatim, derives <span class="mono">amount</span>, <span class="mono">account_ref</span> (from <span class="mono">Ac …</span>), <span class="mono">customer_name</span>, <span class="mono">expiry_date</span> and a stable <span class="mono">invoice_ref</span>, and adds Pay Now, STK push, receipts and inbox events. If no amount is present (for example a contact-only expiry reminder without <span class="mono">{price}</span>), the message stays plain custom text with just the Support/contact button and no Pay Now. To guarantee no message on an API key is ever auto-upgraded, restrict that key's allowed types to <span class="mono">custom</span>. You may also pass <span class="mono">data.price</span>, <span class="mono">data.payment</span> and <span class="mono">data.invoice_ref</span> alongside <span class="mono">data.text</span> for exact values. STK push uses <span class="mono">account_ref</span> (your per-customer Paybill account) first when available.</div>
      <div class="table-wrap"><table>
        <thead><tr><th>Case</th><th>What the subscriber sees</th></tr></thead>
        <tbody>
          <tr><td><span class="mono">data.pay_link</span> supplied</td><td>Pay Now opens your HTTPS payment URL. Support / View Channel and "Copy PAY text" buttons are also included.</td></tr>
          <tr><td>No <span class="mono">pay_link</span></td><td>Pay Now opens Whizpoint's secure payment page for that message: the customer confirms their M-Pesa phone number and approves the STK prompt. On success, Whizpoint sends the receipt in WhatsApp automatically.</td></tr>
          <tr><td>Text fallback</td><td>Every message is rendered as plain text too; if WhatsApp rejects interactive buttons, the text is sent so the customer can reply <span class="mono">PAY &lt;invoice_ref&gt;</span> or <span class="mono">CANCEL</span>.</td></tr>
        </tbody>
      </table></div>
      <div class="alert alert-info" style="margin-top:14px;margin-bottom:0">Buttons and templates are WhatsApp-compliant: URL CTA buttons and copy buttons are used on linked business numbers; native quick-reply buttons are not mixed with URL buttons. Message templates can be customised per tenant in <a href="/dashboard/templates">Dashboard → Message Types</a> using <span class="mono">{{field}}</span> placeholders.</div>`,
    )}

    ${section(
      'webhooks',
      '6. Events, Inbox & Webhooks (clicks & delivery)',
      'Every Pay Now click, CANCEL and delivery is automatically recorded against the API key that sent the message — whether or not a webhook URL is configured. You never NEED a callback URL to receive callbacks.',
      `<div class="alert alert-info" style="margin-top:0">
        <strong>No webhook URL? Use your key's automatic Event Inbox (zero setup).</strong><br/>
        Poll <span class="mono">GET ${origin}/api/v1/events?unread=1</span> with your <span class="mono">X-API-Key</span> header. When you have processed the returned events, acknowledge them with <span class="mono">POST ${origin}/api/v1/events/ack</span>. Each API key has its own permanent inbox URL — <span class="mono">GET /api/v1/me</span> returns it under <span class="mono">events_inbox</span>.
      </div>
      ${snippet(`# 1. Poll unread events for this API key (no webhook/callback URL required)
curl -H "X-API-Key: YOUR_API_KEY" "${origin}/api/v1/events?unread=1"

# 2. Acknowledge events after your system has processed them
curl -X POST -H "X-API-Key: YOUR_API_KEY" -H "Content-Type: application/json" \\
  -d '{"ids":["wh_..."]}' "${origin}/api/v1/events/ack"`, 'Copy inbox commands')}
      <div class="section-title" style="margin-top:16px">Optional: Push webhooks (advanced)</div>
      <p class="muted" style="margin:0 0 10px">If you prefer push delivery instead of polling, add an HTTPS webhook URL when creating or updating the API key. Whizpoint POSTs a signed JSON event to that URL for each action (polling still works alongside push).</p>
      <div class="table-wrap"><table>
        <thead><tr><th>Event</th><th>When it fires</th></tr></thead>
        <tbody>
          <tr><td class="mono">pay_now_clicked</td><td>Subscriber tapped Pay Now OR replied <span class="mono">PAY &lt;invoice_ref&gt;</span> in WhatsApp. Use your <span class="mono">reference</span> to look up the invoice and start collection.</td></tr>
          <tr><td class="mono">cancel_clicked</td><td>Subscriber tapped Cancel or replied <span class="mono">CANCEL</span>.</td></tr>
          <tr><td class="mono">delivered</td><td>WhatsApp confirmed delivery of the message (fires once).</td></tr>
          <tr><td class="mono">payment_succeeded</td><td>Optional M-Pesa STK payment linked to a message completed (includes <span class="mono">mpesa_receipt</span> and <span class="mono">amount</span> in <span class="mono">data</span>).</td></tr>
          <tr><td class="mono">payment_failed</td><td>Subscriber's M-Pesa STK payment failed after retries (reason in <span class="mono">data.result_desc</span>).</td></tr>
        </tbody>
      </table></div>
      <div class="section-title" style="margin-top:16px">Request headers</div>
      ${snippet(webhookHeaders, 'Copy webhook headers')}
      <div class="section-title" style="margin-top:16px">Example body — pay_now_clicked</div>
      ${snippet(webhookPayload, 'Copy webhook payload')}
      <div class="section-title" style="margin-top:16px">Verify the HMAC-SHA256 signature (recommended)</div>
      ${snippet(webhookPhp, 'PHP webhook receiver')}
      ${snippet(webhookNode, 'Node.js webhook receiver')}
      <div class="alert alert-info" style="margin-top:14px;margin-bottom:0">Reply with any HTTP 2xx within 12 seconds (redirects are not followed). Failed deliveries retry up to 6 times with backoff: 15s, 1m, 5m, 15m, 1h, 2h. Inspect attempts in Dashboard → Message detail → Webhook deliveries.</div>`,
    )}

    ${section(
      'endpoints',
      '7. Other endpoints',
      'All /api/v1 endpoints require X-API-Key except /health.',
      `<div class="table-wrap"><table>
        <thead><tr><th>Method & path</th><th>Returns</th></tr></thead>
        <tbody>
          <tr><td class="mono">POST /api/v1/messages</td><td>Queue a new message (202) or return an existing one (200, duplicate).</td></tr>
          <tr><td class="mono">GET /api/v1/messages/:id</td><td>Message status, rendered content, attempts, error, timestamps.</td></tr>
          <tr><td class="mono">GET /api/v1/me</td><td>Account, API key details, allowed types, rate limit, session state, webhook configured flag.</td></tr>
          <tr><td class="mono">GET /api/v1/message-types</td><td>Message types allowed for this key with their required/recommended fields.</td></tr>
          <tr><td class="mono">GET /api/v1/events</td><td>Read recorded events for this API key (pay_now_clicked, cancel_clicked, delivered, payment_*). Supports <span class="mono">unread=1</span>, <span class="mono">event=...</span>, <span class="mono">since=...</span>, <span class="mono">limit=...</span>. No webhook URL needed.</td></tr>
          <tr><td class="mono">POST /api/v1/events/ack</td><td>Mark polled inbox events as read. Body: <span class="mono">{"ids":["..."]}</span> or <span class="mono">{"before":"&lt;event id or ISO time&gt;"}</span>.</td></tr>
          <tr><td class="mono">GET /health</td><td>Liveness probe: <span class="mono">{"status":"ok","app":"Whizpoint",...}</span>.</td></tr>
        </tbody>
      </table></div>
      ${snippet(statusChecks, 'Copy status-check requests')}`,
    )}

    ${section(
      'errors',
      '8. Message statuses & error codes',
      'Handle these responses in your ISP panel.',
      `<div class="grid grid-2">
        <div>
          <div class="section-title">Message statuses</div>
          <div class="table-wrap"><table>
            <thead><tr><th>Status</th><th>Meaning</th></tr></thead>
            <tbody>
              <tr><td class="mono">queued</td><td>Accepted, waiting for the WhatsApp session / dispatcher.</td></tr>
              <tr><td class="mono">sending</td><td>Dispatcher is attempting delivery.</td></tr>
              <tr><td class="mono">sent</td><td>WhatsApp accepted the message.</td></tr>
              <tr><td class="mono">delivered</td><td>Customer's WhatsApp received it.</td></tr>
              <tr><td class="mono">failed</td><td>Retries exhausted; inspect the error field.</td></tr>
            </tbody>
          </table></div>
        </div>
        <div>
          <div class="section-title">HTTP responses</div>
          <div class="table-wrap"><table>
            <thead><tr><th>HTTP</th><th>Meaning</th></tr></thead>
            <tbody>
              <tr><td class="mono">202</td><td>Accepted and queued; use the <span class="mono">message_id</span> to track.</td></tr>
              <tr><td class="mono">200</td><td>Duplicate <span class="mono">reference</span>; original message returned.</td></tr>
              <tr><td class="mono">400</td><td>Invalid phone, missing reference, invalid URL field or missing required data field.</td></tr>
              <tr><td class="mono">401</td><td>Missing, invalid or revoked API key.</td></tr>
              <tr><td class="mono">403</td><td>Message type not allowed for this API key.</td></tr>
              <tr><td class="mono">429</td><td>Per-key rate limit exceeded; respect <span class="mono">Retry-After</span>.</td></tr>
            </tbody>
          </table></div>
        </div>
      </div>`,
    )}

    ${section(
      'golive',
      '9. Go-live checklist & support',
      'Complete these steps before enabling WhatsApp messages in production.',
      `<ol style="margin:0;padding-left:20px;line-height:1.9">
        <li>Confirm the sending WhatsApp number is <strong>online</strong> in <a href="/dashboard/session">Dashboard → WhatsApp Management</a>.</li>
        <li>Create an API key bound to that session with a webhook URL and webhook secret in <a href="/dashboard/api-keys">Dashboard → API Keys</a>.</li>
        <li>Send each enabled message type to the test number <span class="mono">${escapeHtml(test)}</span> and check the rendering on the phone.</li>
        <li>Verify webhook events arrive and that your server validates <span class="mono">X-Whizpoint-Signature</span> using <span class="mono">X-Whizpoint-Secret</span>.</li>
        <li>Store the API key and webhook secret in your ISP panel's environment/secrets manager, then enable production traffic.</li>
      </ol>
      <div class="alert alert-info" style="margin-top:14px;margin-bottom:0">Need help or a new key? Contact Whizpoint support: <a href="${escapeHtml(supportUrl)}">${escapeHtml(supportUrl)}</a> or email <span class="mono">support@whizpoint.app</span>.</div>`,
    )}

    ${section(
      'support-groups',
      '10. Support tickets & WhatsApp group',
      'Automatically post new customer tickets to your team WhatsApp group and notify customers when a technician is assigned.',
      `<ol style="margin:0;padding-left:20px;line-height:1.9">
        <li>In <a href="/dashboard/session">Dashboard → WhatsApp Management</a>, click <strong>Pull groups</strong> to list every group your linked WhatsApp number belongs to, then select your support group and save.</li>
        <li>Register technicians in <a href="/dashboard/team">Dashboard → Team &amp; Users</a> using <strong>Register as technician</strong> (or tick <em>Register as technician</em> when creating a user). Add their full name so customers see it.</li>
        <li>When a customer submits a ticket on your public support page, the group receives a short summary with the sender, ticket reference, and <strong>View Ticket</strong>, <strong>Assign Technician</strong> and <strong>Copy Phone</strong> actions.</li>
        <li><strong>View Ticket</strong> and <strong>Assign Technician</strong> open a dedicated ticket page with the full customer message, copy actions and a single assign-and-reply form. Choose a technician and a response duration, then save. The customer gets a WhatsApp confirmation (with technician name by default) and the group gets the assignee, who assigned it, and the due time.</li>
      </ol>
      <p class="muted" style="margin:12px 0 0;font-size:13px">Group posting is optional and can be toggled off per notification type on the WhatsApp Management page. If WhatsApp rejects buttons in a group, the same summary and links are delivered as plain text. In the dashboard, technicians see unassigned tickets and tickets assigned to them; owners and platform admins see all tickets.</p>`,
    )}
  `;

  return layout({
    title: 'Integration Docs',
    user,
    active: 'docs',
    publicPage: !user,
    body: `<div class="public-wrap" style="padding:0;max-width:none">${body}</div>`,
  });
}

export function notFoundPage({ user }) {
  return layout({
    title: 'Not found',
    user,
    active: '',
    publicPage: !user,
    body: `<div class="card"><div class="empty">The page you requested does not exist. <a href="${user ? '/dashboard' : '/login'}">Go back</a>.</div></div>`,
  });
}
