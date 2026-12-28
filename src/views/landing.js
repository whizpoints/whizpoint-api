import { layout, escapeHtml } from './layout.js';
import { config } from '../config.js';
import { MESSAGE_TYPES, MESSAGE_TYPE_KEYS } from '../messages/types.js';

const I = {
  api: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m8 9-4 3 4 3M16 9l4 3-4 3M13.5 5l-3 14"/></svg>',
  types: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M3 9h18M9 9v11"/></svg>',
  session: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="2.5" width="12" height="19" rx="3"/><path d="M10 5.5h4"/><circle cx="12" cy="17.5" r="1"/></svg>',
  webhook: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v5M12 16v5M4.5 7.5 8 10M16 14l3.5 2.5M4.5 16.5 8 14M16 10l3.5-2.5"/><circle cx="12" cy="12" r="2.5"/></svg>',
  key: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="7.5" cy="15.5" r="4"/><path d="m10.5 12.5 8-8M16 6l2.5 2.5M13.5 8.5 16 11"/></svg>',
  shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 5 6v5.5c0 4.5 3 8 7 9.5 4-1.5 7-5 7-9.5V6l-7-3Z"/><path d="m9 12 2 2 4-4"/></svg>',
  bolt: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2 4.5 13.5H11L9.5 22 19 10h-6.5L13 2Z"/></svg>',
  audit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 3h10a2 2 0 0 1 2 2v16H5V5a2 2 0 0 1 2-2Z"/><path d="M9 8h6M9 12h6M9 16h4"/></svg>',
  clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  layers: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 13 9 5 9-5"/></svg>',
  link: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 15 15 9M7.5 11.5l-1 1a3.5 3.5 0 0 0 5 5l1-1M16.5 12.5l1-1a3.5 3.5 0 0 0-5-5l-1 1"/></svg>',
};

const FEATURES = [
  {
    icon: 'api',
    title: 'One authenticated endpoint',
    text: 'POST JSON with your API key. Whizpoint validates the phone, renders the right WhatsApp layout and queues the message in one call.',
  },
  {
    icon: 'types',
    title: 'Seven purpose-built layouts',
    text: 'Invoices, receipts, expiry reminders, suspensions, reconnections, welcomes and custom notices — each with the correct action buttons.',
  },
  {
    icon: 'session',
    title: 'Multi-tenant WhatsApp sessions',
    text: 'Every account gets an isolated session key. Link by QR or 8-digit pairing code, then claim the session into your workspace.',
  },
  {
    icon: 'webhook',
    title: 'Signed interaction webhooks',
    text: 'Receive Pay Now and delivery events, verified with HMAC-SHA256 and a per-key shared secret.',
  },
  {
    icon: 'key',
    title: 'Per-key access control',
    text: 'Issue a key per calling system, restrict which message types it may send, set its own rate limit and bind it to one session.',
  },
  {
    icon: 'shield',
    title: 'Encrypted session storage',
    text: 'Signal keys and session bundles are sealed with AES-256-GCM. Credentials never appear in logs, URLs or browser storage.',
  },
  {
    icon: 'bolt',
    title: 'Automatic reconnection',
    text: 'Stream restarts, 515 reconnects and network drops recover automatically. A real logout stops retries until you pair again.',
  },
  {
    icon: 'audit',
    title: 'Delivery audit trail',
    text: 'Search every request by phone, reference or status. Inspect the exact rendered body, button set, attempts and webhook deliveries.',
  },
  {
    icon: 'layers',
    title: 'Idempotent by reference',
    text: 'Repeat a request with the same business reference and Whizpoint returns the original message instead of sending a duplicate.',
  },
];

const USE_CASES = [
  { title: 'Billing & invoicing platforms', text: 'Push an invoice the moment a bill is generated, with a Pay Now link back to your own checkout.' },
  { title: 'Customer self-service portals', text: 'Notify subscribers about expiry dates, suspensions and successful reconnections without email delays.' },
  { title: 'Subscription businesses', text: 'Welcome new customers and confirm payments instantly through the app they already check every day.' },
  { title: 'Utilities & SACCO systems', text: 'Send account-specific notices and receipt numbers from your existing back office workflow.' },
];

function featureCard(item) {
  return `<article class="feature">
    <span class="feature-icon" aria-hidden="true">${I[item.icon] || I.api}</span>
    <h3>${escapeHtml(item.title)}</h3>
    <p>${escapeHtml(item.text)}</p>
  </article>`;
}

function typeCard(type) {
  const meta = MESSAGE_TYPES[type];
  return `<article class="type-card">
    <span class="mono">${escapeHtml(type)}</span>
    <strong>${escapeHtml(meta.label)}</strong>
    <p>${escapeHtml(meta.summary)}</p>
    <span class="pill pill-gold">${escapeHtml(meta.required.length ? `requires ${meta.required.join(', ')}` : 'no required fields')}</span>
  </article>`;
}

export function landingPage({ user } = {}) {
  const base = config.publicUrl;

  const curl = `curl -X POST "${base}/api/v1/messages" \\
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
      "pay_link": "https://your-site.com/pay/INV-1001"
    }
  }'`;

  const response = `HTTP/1.1 202 Accepted

{
  "success": true,
  "message_id": "9f2c1a7b5d3e",
  "status": "queued",
  "type": "invoice",
  "to": "254712345678"
}`;

  const body = `
    <section class="hero">
      <div class="hero-copy">
        <span class="hero-eyebrow"><span class="dot"></span> WhatsApp messaging API for business systems</span>
        <h1>Send invoices, receipts and reminders <span class="grad-text">on WhatsApp.</span></h1>
        <p class="hero-lead">
          Whizpoint is the messaging layer your billing platform calls. One authenticated request renders a polished
          WhatsApp message with the right buttons — Pay Now, Copy Reference and Support — and delivers it to the
          customer automatically.
        </p>
        <div class="hero-cta">
          <a class="btn" href="/register">Create your account</a>
          <a class="btn btn-ghost" href="/docs">Explore the API docs</a>
        </div>
        <div class="hero-meta">
          <span><b>7</b> message types</span>
          <span><b>202</b> queued instantly</span>
          <span><b>HMAC</b> signed webhooks</span>
          <span><b>AES-256</b> session storage</span>
        </div>
        <div class="hero-trust">
          <span class="pill">Invoices</span>
          <span class="pill">Receipts</span>
          <span class="pill">Expiry reminders</span>
          <span class="pill">Suspension notices</span>
          <span class="pill">Welcome messages</span>
        </div>
      </div>

      <div class="hero-visual">
        <div class="phone" aria-hidden="true">
          <div class="phone-screen">
            <div class="wa-head">
              <span class="wa-avatar">W</span>
              <div><strong>Whizpoint Business</strong><small>online · business account</small></div>
            </div>
            <div class="wa-body">
              <div class="wa-bubble">
                <div class="wa-bubble-head"><strong>INVOICE</strong><span>INV-1001</span></div>
                <div class="wa-line"><span>Customer</span><b>John Mwangi</b></div>
                <div class="wa-line"><span>Account</span><b>JOHN123</b></div>
                <div class="wa-line"><span>Due date</span><b>20/12/2026</b></div>
                <div class="wa-line"><span>Package</span><b>Unlimited Monthly</b></div>
                <div class="wa-total"><span>Amount due</span><span>KES 1,500</span></div>
                <div class="wa-btn primary">Pay Now</div>
                <div class="wa-btn">Copy Reference</div>
                <div class="wa-btn">Support</div>
                <span class="wa-time">Delivered · 1.2s</span>
              </div>
            </div>
          </div>
        </div>
        <div class="wa-float wa-float-a">
          <span class="status-dot">✓</span>
          <div><strong>Delivered</strong><span>WhatsApp receipt received</span></div>
        </div>
        <div class="wa-float wa-float-b">
          <span class="status-dot gold">↗</span>
          <div><strong>Pay Now clicked</strong><span>Webhook signed &amp; sent</span></div>
        </div>
      </div>
    </section>

    <section class="band">
      <div class="band-inner">
        <span class="band-label">Connects to the systems you already run</span>
        <div class="band-tags">
          <span>Billing platforms</span>
          <span>ERP &amp; CRM</span>
          <span>Customer portals</span>
          <span>Subscription tools</span>
          <span>Custom back offices</span>
        </div>
      </div>
    </section>

    <section class="section">
      <div class="stat-band">
        <div class="stat"><strong>7</strong><span>message layouts with automatic buttons</span></div>
        <div class="stat"><strong class="gold">1</strong><span>authenticated endpoint to integrate</span></div>
        <div class="stat"><strong>AES-256</strong><span>encrypted WhatsApp session bundles</span></div>
        <div class="stat"><strong>24/7</strong><span>automatic reconnect and queue recovery</span></div>
      </div>
    </section>

    <section class="section" id="features">
      <div class="section-head">
        <span class="section-kicker">Built for production</span>
        <h2>Everything a messaging layer needs — and nothing it doesn't.</h2>
        <p>
          Whizpoint does not manage customers, billing or packages. It receives your request, renders the correct
          WhatsApp message and reports back what happened. Your system stays the source of truth.
        </p>
      </div>
      <div class="feature-grid">${FEATURES.map(featureCard).join('')}</div>
    </section>

    <section class="section" id="messages">
      <div class="section-head">
        <span class="section-kicker">Message catalogue</span>
        <h2>One API. Seven messages that look like they belong.</h2>
        <p>
          The <span class="mono">type</span> field chooses the layout and action set. Invoice, expiry and suspension
          messages arrive as one bubble with the branded image, the text and up to three call-to-action buttons.
          Pay Now opens the secure M-Pesa page in one tap.
        </p>
      </div>
      <div class="type-grid">${MESSAGE_TYPE_KEYS.map(typeCard).join('')}</div>
    </section>

    <section class="section" id="how-it-works">
      <div class="section-head">
        <span class="section-kicker">From sign-up to live</span>
        <h2>Connect a number, create a key, call the API.</h2>
        <p>A deliberate onboarding sequence keeps every account verified before messages reach real customers.</p>
      </div>
      <div class="step-grid">
        <article class="step-card"><span class="step-no">1</span><h3>Create your workspace</h3><p>Register your business, then open the WhatsApp Session page and launch the Session Linker.</p></article>
        <article class="step-card"><span class="step-no">2</span><h3>Link a WhatsApp number</h3><p>Scan the QR code or use an 8-digit pairing code. The temporary pairing socket closes before the worker connects.</p></article>
        <article class="step-card"><span class="step-no">3</span><h3>Create an API key</h3><p>Bind the key to your session, choose allowed message types, set a rate limit and add your webhook URL.</p></article>
        <article class="step-card"><span class="step-no">4</span><h3>Send a verified test</h3><p>Send each message type to the test number, confirm the buttons and webhooks, then switch your account live.</p></article>
      </div>
    </section>

    <section class="section" id="developers">
      <div class="dev-band">
        <div class="dev-copy">
          <span class="section-kicker" style="color:var(--gold-soft)">Developer experience</span>
          <h2>An integration you can finish this afternoon.</h2>
          <p>
            Send JSON from PHP, Node.js, Python, Go or any HTTP client. Every request carries your API key, a business
            reference and the data for the chosen message type.
          </p>
          <ul class="dev-list">
            <li><span class="auth-check">✓</span> Phone numbers normalised from 07…, 01…, +254…, 254… and 00254… formats</li>
            <li><span class="auth-check">✓</span> Duplicate references return the original message instead of sending twice</li>
            <li><span class="auth-check">✓</span> Status endpoint returns queued, sending, sent, delivered or failed</li>
            <li><span class="auth-check">✓</span> Copy-paste PHP and Node.js examples in the integration docs</li>
          </ul>
          <div class="hero-cta" style="margin-top:22px">
            <a class="btn btn-gold" href="/docs">Read the docs</a>
            <a class="btn btn-ghost" href="/linker">Open Session Linker</a>
          </div>
        </div>
        <div class="dev-code">
          <div class="code">${escapeHtml(curl)}</div>
          <div class="code" style="margin-top:12px;border-color:#27406f">${escapeHtml(response)}</div>
        </div>
      </div>
    </section>

    <section class="section" id="security">
      <div class="section-head">
        <span class="section-kicker">Security model</span>
        <h2>Credentials stay encrypted, callbacks stay verifiable.</h2>
        <p>
          WhatsApp session credentials are the most sensitive part of any messaging gateway. Whizpoint treats them like
          secrets, not configuration.
        </p>
      </div>
      <div class="security-grid">
        <div class="security-item"><span class="card-icon">${I.shield}</span><div><h3>AES-256-GCM session bundles</h3><p>Signal keys and auth state are encrypted at rest in Turso and only decrypted inside the owning worker.</p></div></div>
        <div class="security-item"><span class="card-icon gold">${I.key}</span><div><h3>Hashed API keys</h3><p>Keys are stored as one-way hashes. The full value and webhook secret are shown once at creation.</p></div></div>
        <div class="security-item"><span class="card-icon">${I.webhook}</span><div><h3>Signed webhooks</h3><p>Every callback includes an event name, delivery id, shared secret and HMAC-SHA256 signature of the raw body.</p></div></div>
        <div class="security-item"><span class="card-icon gold">${I.layers}</span><div><h3>Single-owner session leases</h3><p>A lease prevents two workers from opening the same WhatsApp session and triggering a 440 replacement conflict.</p></div></div>
        <div class="security-item"><span class="card-icon">${I.audit}</span><div><h3>Full delivery audit</h3><p>Requests, rendered bodies, button clicks and webhook attempts are stored per account for review.</p></div></div>
        <div class="security-item"><span class="card-icon gold">${I.clock}</span><div><h3>Rate limits &amp; retries</h3><p>Per-key limits protect the gateway, while failed sends and webhook deliveries back off and retry automatically.</p></div></div>
      </div>
    </section>

    <section class="section">
      <div class="section-head">
        <span class="section-kicker">Who it is for</span>
        <h2>Any system that already knows what the customer needs to hear.</h2>
      </div>
      <div class="feature-grid">${USE_CASES.map((item) => `<article class="feature"><h3>${escapeHtml(item.title)}</h3><p>${escapeHtml(item.text)}</p></article>`).join('')}</div>
    </section>

    <section class="section">
      <div class="section-head">
        <span class="section-kicker">Questions</span>
        <h2>The details teams ask about first.</h2>
      </div>
      <div class="faq-grid">
        <details><summary>Does Whizpoint manage billing or customers?</summary><p>No. Whizpoint is a messaging API only. Your billing system decides who to message, what to say and when. Whizpoint validates, renders and delivers.</p></details>
        <details><summary>Can one account use several WhatsApp numbers?</summary><p>Yes. Link multiple sessions and bind each API key to a different session, webhook and rate limit.</p></details>
        <details><summary>What happens when a message cannot be delivered?</summary><p>It stays queued with a reason, or fails after retries. The message log shows the exact error, attempts and status.</p></details>
        <details><summary>How are Pay Now clicks reported?</summary><p>If the key has a webhook URL, Whizpoint posts a signed event with the message id, reference, phone and payload data.</p></details>
        <details><summary>Can I test before going live?</summary><p>Yes. Send each message type to the configured test number and inspect the rendered body, buttons and webhooks first.</p></details>
        <details><summary>Do I need a WhatsApp Business API provider?</summary><p>Whizpoint connects directly through a linked WhatsApp device session. You link the number once and claim it in your workspace.</p></details>
      </div>
    </section>

    <section class="section">
      <div class="cta-band">
        <div>
          <h2>Give your billing system a WhatsApp channel.</h2>
          <p>Link a number, create an API key and send your first verified message in minutes.</p>
        </div>
        <div class="hero-cta">
          <a class="btn btn-gold" href="/register">Get started</a>
          <a class="btn btn-ghost" href="/login">Sign in</a>
        </div>
      </div>
    </section>
  `;

  return layout({
    title: 'WhatsApp Messaging API',
    user,
    active: 'home',
    publicPage: true,
    wide: true,
    body,
  });
}
