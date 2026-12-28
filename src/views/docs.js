import { layout, escapeHtml, fmtDate } from './layout.js';
import { config } from '../config.js';
import { MESSAGE_TYPES, MESSAGE_TYPE_KEYS } from '../messages/types.js';

function snippet(code) {
  return `<pre class="code">${escapeHtml(code)}</pre>`;
}

function copyButton(value, label) {
  return `<button type="button" class="btn btn-ghost btn-sm" data-copy="${escapeHtml(value)}" data-label="${escapeHtml(label)}">${escapeHtml(label)}</button>`;
}

export function docsPage({ user }) {
  const base = config.publicUrl;
  const test = config.testNumber;

  const curlExample = `curl -X POST "${base}/api/v1/messages" \\
  -H "Content-Type: application/json" \\
  -H "X-API-Key: YOUR_API_KEY" \\
  -d '{
    "to": "254712345678",
    "type": "invoice",
    "reference": "INV-1001",
    "data": {
      "customer_name": "John Mwangi",
      "amount": "KES 1,500",
      "invoice_ref": "INV-1001",
      "due_date": "20/12/2026",
      "account_ref": "JOHN123",
      "paybill": "123456",
      "pay_link": "https://yourwebsite.com/pay/INV-1001"
    }
  }'`;

  const phpExample = `<?php
function whizpointSend($phone, $type, $reference, $data) {
    $ch = curl_init('${base}/api/v1/messages');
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
    curl_close($ch);
    return json_decode($response, true);
}

$result = whizpointSend('254712345678', 'invoice', 'INV-1001', [
    'customer_name' => 'John Mwangi',
    'amount'        => 'KES 1,500',
    'invoice_ref'   => 'INV-1001',
    'due_date'      => '20/12/2026',
    'account_ref'   => 'JOHN123',
    'pay_link'      => 'https://yourwebsite.com/pay/INV-1001',
]);`;

  const nodeExample = `const res = await fetch('${base}/api/v1/messages', {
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
      amount: 'KES 1,500',
      receipt_number: 'QK12ABCD34',
      invoice_ref: 'INV-1001',
      package: 'Unlimited Monthly',
    },
  }),
});

const data = await res.json();
console.log(data.message_id, data.status);`;

  const webhookExample = `{
  "event": "pay_now_clicked",
  "message_id": "9f2c1a7b...",
  "reference": "INV-1001",
  "type": "invoice",
  "phone": "254712345678",
  "session_id": "abc123def456",
  "data": {
    "invoice_ref": "INV-1001",
    "amount": "KES 1,500",
    "account_ref": "JOHN123"
  },
  "clicked_at": "2026-12-09T10:15:00.000Z"
}`;

  const webhookReceiver = `<?php
if (($_SERVER['HTTP_X_WHIZPOINT_SECRET'] ?? '') !== getenv('WHIZPOINT_WEBHOOK_SECRET')) {
    http_response_code(401);
    exit('Invalid secret');
}

$raw = file_get_contents('php://input');
$event = json_decode($raw, true);

if (($event['event'] ?? '') === 'pay_now_clicked') {
    // Subscriber tapped Pay Now on invoice $event['reference'].
    // Start your own payment process for this customer here.
}

http_response_code(200);
echo 'OK';`;

  const invoicePayloadExample = `{
  "to": "254712345678",
  "type": "invoice",
  "reference": "INV-1001",
  "data": {
    "customer_name": "John Mwangi",
    "amount": "1500",
    "invoice_ref": "INV-1001",
    "due_date": "20/12/2026",
    "account_ref": "JOHN123",
    "pay_link": "https://yourwebsite.com/pay/INV-1001",
    "support_url": "https://yourwebsite.com/support"
  }
}`;

  const receiptPayloadExample = `{
  "to": "254712345678",
  "type": "receipt",
  "reference": "RCPT-5001",
  "data": {
    "customer_name": "John Mwangi",
    "amount": "KES 1,500",
    "receipt_number": "QK12ABCD34",
    "invoice_ref": "INV-1001",
    "payment_date": "09/12/2026 13:15",
    "service_status": "Renewed successfully"
  }
}`;

  const typesRows = MESSAGE_TYPE_KEYS.map((type) => {
    const meta = MESSAGE_TYPES[type];
    return `<tr>
      <td class="mono">${escapeHtml(type)}</td>
      <td>${escapeHtml(meta.summary)}</td>
      <td class="mono">${escapeHtml(meta.required.join(', ') || 'none')}</td>
    </tr>`;
  }).join('');

  const body = `
    <div class="card card-tint" style="margin-bottom:16px">
      <div class="split">
        <div>
          <span class="section-kicker" style="margin-bottom:6px">Developer documentation</span>
          <h2 style="font-size:22px">WhatsApp Messaging API</h2>
          <p class="card-sub" style="margin:6px 0 0">Send one authenticated request. The message type decides the layout and buttons.</p>
        </div>
        <div class="btn-row">${copyButton(base, 'Copy API URL')}</div>
      </div>
      <div class="grid grid-3" style="margin-top:16px">
        <div class="mini-card"><span class="kpi-label">Send endpoint</span><div class="mono" style="margin-top:6px">POST /api/v1/messages</div></div>
        <div class="mini-card"><span class="kpi-label">Authentication</span><div class="mono" style="margin-top:6px">X-API-Key header</div></div>
        <div class="mini-card"><span class="kpi-label">Test number</span><div class="mono" style="margin-top:6px">${escapeHtml(test)}</div></div>
      </div>
    </div>

    <div class="card" style="margin-bottom:16px">
      <h2>1. Authentication</h2>
      <p class="card-sub">Create an API key in the dashboard, then keep it on your server.</p>
      <div class="alert alert-warn" style="margin-bottom:0">Only use the key in server-side code. Never put it in browser JavaScript, mobile apps, public repositories or WhatsApp messages.</div>
    </div>

    <div class="card" style="margin-bottom:16px">
      <h2>2. Send a message</h2>
      <p class="card-sub">POST JSON to <span class="mono">/api/v1/messages</span> with these fields.</p>
      <div class="table-wrap"><table>
        <thead><tr><th>Field</th><th>Required</th><th>Description</th></tr></thead>
        <tbody>
          <tr><td class="mono">to</td><td>Yes</td><td>Recipient phone. Accepts 07..., 01..., +254..., 254..., 00254... and bare 9-digit numbers. Normalised automatically.</td></tr>
          <tr><td class="mono">type</td><td>Yes</td><td>One of the message types below. Controls the layout and buttons.</td></tr>
          <tr><td class="mono">reference</td><td>Yes</td><td>Your unique business reference. Repeating the same reference on the same API key returns the original message instead of sending twice.</td></tr>
          <tr><td class="mono">data</td><td>Yes</td><td>Object with the fields for that message type.</td></tr>
        </tbody>
      </table></div>
      ${snippet(curlExample)}
    </div>

    <div class="card" style="margin-bottom:16px">
      <h2>3. Message types</h2>
      <p class="card-sub">The type comes from your request. Produce a receipt only after your own payment process confirms success.</p>
      <div class="table-wrap"><table><thead><tr><th>Type</th><th>Purpose</th><th>Required data</th></tr></thead><tbody>${typesRows}</tbody></table></div>
      <div class="alert alert-info" style="margin-top:14px;margin-bottom:0">Invoice, expiry and suspension types accept an optional <span class="mono">pay_link</span>. Without one, Pay Now opens the secure Whizpoint pay page for that message: the customer confirms the M-Pesa phone number, approves the STK prompt, and the receipt is sent back in WhatsApp.</div>
    </div>

    <div class="card" style="margin-bottom:16px">
      <h2>4. What your subscriber sees</h2>
      <div class="grid grid-2">
        <div>
          <h3>Invoice request</h3>
          ${snippet(invoicePayloadExample)}
        </div>
        <div>
          <h3>Receipt request</h3>
          ${snippet(receiptPayloadExample)}
        </div>
      </div>
    </div>

    <div class="card" style="margin-bottom:16px">
      <h2>5. Code you can paste</h2>
      <div class="section-title">PHP</div>
      ${snippet(phpExample)}
      <div class="section-title">Node.js</div>
      ${snippet(nodeExample)}
    </div>

    <div class="card" style="margin-bottom:16px">
      <h2>6. Button clicks and delivery events</h2>
      <p class="card-sub">Add a webhook URL to your API key. We POST a signed JSON event when a subscriber opens Pay Now or replies PAY &lt;invoice_ref&gt;, and once when a message is delivered.</p>
      ${snippet(webhookExample)}
      <div class="section-title">Verify the shared secret</div>
      ${snippet(webhookReceiver)}
      <div class="alert alert-info" style="margin-top:14px;margin-bottom:0">Every request carries <span class="mono">X-Whizpoint-Secret</span>, <span class="mono">X-Whizpoint-Signature</span> (HMAC-SHA256 of the raw body) and <span class="mono">X-Whizpoint-Event</span>. Reply with HTTP 200. Failed deliveries are retried automatically.</div>
    </div>

    <div class="card" style="margin-bottom:16px">
      <h2>7. Check message status</h2>
      ${snippet('GET ' + base + '/api/v1/messages/9f2c1a7b...\nX-API-Key: YOUR_API_KEY')}
      <p class="card-sub" style="margin-top:10px">Statuses: <span class="mono">queued</span>, <span class="mono">sending</span>, <span class="mono">sent</span>, <span class="mono">delivered</span>, <span class="mono">failed</span>. A message stays queued while the bound WhatsApp session is offline.</p>
    </div>

    <div class="card">
      <h2>8. Errors</h2>
      <div class="table-wrap"><table><thead><tr><th>HTTP</th><th>Meaning</th></tr></thead><tbody>
        <tr><td class="mono">400</td><td>Invalid phone, missing reference, unknown type or missing required data field.</td></tr>
        <tr><td class="mono">401</td><td>Missing or invalid API key, or key revoked.</td></tr>
        <tr><td class="mono">403</td><td>This API key is not allowed to send the requested message type.</td></tr>
        <tr><td class="mono">429</td><td>Per-key rate limit exceeded. Check the Retry-After header.</td></tr>
        <tr><td class="mono">202</td><td>Accepted and queued. Track it with the message_id.</td></tr>
      </tbody></table></div>
      <p class="card-sub" style="margin-top:12px;margin-bottom:0">Need a key? <a href="/dashboard/api-keys">Create one in the dashboard</a>${user ? '' : ' after signing in'}.</p>
    </div>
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
