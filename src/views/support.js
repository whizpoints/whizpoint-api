function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function accent(tenant) {
  const raw = String(tenant?.accent_color || tenant?.accentColor || '').trim();
  return /^#[0-9a-f]{6}$/i.test(raw) ? raw : '#1d4ed8';
}

const CATEGORIES = [
  ['general', 'General help'],
  ['billing', 'Billing & payments'],
  ['connection', 'Connection / internet'],
  ['account', 'My account'],
  ['other', 'Something else'],
];

export function supportPage({ tenant, values = {}, error = null, ticketRef = null }) {
  const business = tenant?.business_name || tenant?.businessName || tenant?.name || 'Support';
  const color = accent(tenant);
  const initial = (String(business).trim()[0] || 'S').toUpperCase();
  const contact = [tenant?.phone, tenant?.email, tenant?.website].filter(Boolean).join(' · ');
  const selectedCategory = values.category || 'general';

  const body = ticketRef
    ? `<div class="state">
        <span class="state-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg></span>
        <h2>Ticket received</h2>
        <p>Thank you — your ticket <strong class="mono">${escapeHtml(ticketRef)}</strong> is with the ${escapeHtml(business)} team.</p>
        <p class="sub">We’ll reply on WhatsApp${values.phone ? ` (${escapeHtml(values.phone)})` : ''} as soon as we can.</p>
        <a class="btn-link" href="?">Raise another ticket</a>
      </div>`
    : `${error ? `<div class="note bad" role="alert">${escapeHtml(error)}</div>` : ''}
      <form method="post" action="">
        <label for="customer_name">Your name</label>
        <input id="customer_name" name="customer_name" autocomplete="name" placeholder="Amina Wanjiku" value="${escapeHtml(values.customer_name || '')}" required />
        <label for="customer_phone">WhatsApp number *</label>
        <input id="customer_phone" name="customer_phone" type="tel" inputmode="tel" autocomplete="tel" enterkeyhint="next"
          placeholder="07XX XXX XXX" value="${escapeHtml(values.customer_phone || '')}" required />
        <label for="customer_email">Email (optional)</label>
        <input id="customer_email" name="customer_email" type="email" autocomplete="email" placeholder="you@example.com" value="${escapeHtml(values.customer_email || '')}" />
        <label for="category">What is this about?</label>
        <select id="category" name="category">
          ${CATEGORIES.map(([key, label]) => `<option value="${key}" ${selectedCategory === key ? 'selected' : ''}>${label}</option>`).join('')}
        </select>
        <label for="subject">Subject *</label>
        <input id="subject" name="subject" placeholder="e.g. Internet stopped working" value="${escapeHtml(values.subject || '')}" required />
        <label for="message">How can we help? *</label>
        <textarea id="message" name="message" rows="5" placeholder="Describe the problem — your account number helps us find you faster." required>${escapeHtml(values.message || '')}</textarea>
        <button type="submit" class="cta">Send ticket
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>
        </button>
        <p class="hint">Your ticket goes straight to the ${escapeHtml(business)} support team. Replies come back on WhatsApp.</p>
      </form>`;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <meta name="theme-color" content="${color}" />
  <title>Support · ${escapeHtml(business)}</title>
  <style>
    *{box-sizing:border-box;margin:0}
    :root{--accent:${color}}
    body{min-height:100dvh;display:grid;place-items:start center;padding:20px 16px 32px;background:radial-gradient(900px 500px at 15% -10%,#dbeafe 0,transparent 60%),radial-gradient(800px 500px at 110% 110%,#fde68a55 0,transparent 55%),linear-gradient(160deg,#f8fbff,#eef3ff 60%,#fff8ec);font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:#101828;-webkit-font-smoothing:antialiased}
    .card{width:100%;max-width:480px;background:#fff;border-radius:24px;box-shadow:0 30px 70px -24px rgba(16,24,40,.35),0 4px 16px rgba(16,24,40,.06);overflow:hidden;border:1px solid #e4e7ec}
    .head{position:relative;padding:26px 24px 22px;background:linear-gradient(135deg,var(--accent),${color}cc 55%,#0ea5e955);color:#fff;overflow:hidden}
    .head:after{content:'';position:absolute;right:-50px;top:-70px;width:190px;height:190px;border-radius:50%;background:rgba(255,255,255,.14)}
    .biz{display:flex;align-items:center;gap:12px;position:relative;z-index:1}
    .avatar{flex:0 0 auto;width:46px;height:46px;border-radius:14px;background:rgba(255,255,255,.18);border:1px solid rgba(255,255,255,.35);display:grid;place-items:center;font-size:20px;font-weight:800}
    .biz-name{font-size:16px;font-weight:700;line-height:1.25}
    .biz-sub{font-size:12.5px;opacity:.88}
    .body{padding:22px 24px 10px}
    label{display:block;font-size:13px;font-weight:700;color:#344054;margin:14px 0 7px}
    label:first-child{margin-top:0}
    input,select,textarea{width:100%;padding:13px 14px;border:1.5px solid #d0d5dd;border-radius:12px;font-size:15px;font-family:inherit;outline:none;transition:border-color .15s,box-shadow .15s;background:#fcfdff;color:#101828}
    textarea{resize:vertical;line-height:1.55}
    input:focus,select:focus,textarea:focus{border-color:var(--accent);box-shadow:0 0 0 4px color-mix(in srgb,var(--accent) 18%,transparent);background:#fff}
    .cta{margin-top:20px;width:100%;min-height:54px;padding:15px;border:0;border-radius:14px;background:linear-gradient(135deg,var(--accent),color-mix(in srgb,var(--accent) 72%,#000));color:#fff;font-size:16px;font-weight:800;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:10px;box-shadow:0 12px 24px -10px color-mix(in srgb,var(--accent) 65%,transparent)}
    .cta svg{width:20px;height:20px}
    .cta:hover{filter:brightness(1.07)}
    .cta:active{transform:scale(.985)}
    .hint{font-size:12.5px;color:#667085;margin:12px 2px 0;line-height:1.55;text-align:center}
    .note{padding:13px 15px;border-radius:13px;font-size:13.5px;line-height:1.55;margin-bottom:16px}
    .note.bad{background:#fef3f2;border:1px solid #fecdca;color:#b42318}
    .state{text-align:center;padding:10px 4px 6px}
    .state-icon{width:64px;height:64px;margin:0 auto 14px;border-radius:50%;background:#ecfdf3;color:#067647;display:grid;place-items:center}
    .state-icon svg{width:30px;height:30px}
    .state h2{font-size:20px;margin-bottom:8px}
    .state p{font-size:14px;color:#475467;line-height:1.6}
    .state .sub{font-size:12.5px;color:#98a2b3;margin-top:8px}
    .mono{font-family:ui-monospace,SFMono-Regular,Menlo,monospace}
    .btn-link{display:inline-block;margin-top:16px;color:var(--accent);font-weight:700;font-size:14px;text-decoration:none}
    .foot{padding:16px 24px 22px;text-align:center;font-size:11.5px;color:#98a2b3;line-height:1.7}
    @media (min-width:640px){body{place-items:center;padding:32px 24px}}
  </style>
</head>
<body>
  <main class="card">
    <div class="head">
      <div class="biz">
        <span class="avatar">${escapeHtml(initial)}</span>
        <div>
          <div class="biz-name">${escapeHtml(business)} Support</div>
          <div class="biz-sub">Raise a ticket — we reply on WhatsApp</div>
        </div>
      </div>
    </div>
    <div class="body">${body}</div>
    <div class="foot">
      ${contact ? `<div>${escapeHtml(contact)}</div>` : ''}
      <div>Powered by Whizpoint</div>
    </div>
  </main>
</body>
</html>`;
}

export function supportNotFoundPage() {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><title>Support page not found</title></head>
  <body style="font-family:system-ui;display:grid;place-items:center;min-height:100dvh;margin:0;padding:24px;background:linear-gradient(160deg,#f8fbff,#eef3ff);color:#101828;text-align:center">
    <div style="max-width:380px">
      <h1 style="font-size:22px;margin:0 0 8px">This support page is not available</h1>
      <p style="color:#667085;line-height:1.6;margin:0">Please open the Support button on your WhatsApp message from the business, or contact them directly.</p>
    </div>
  </body></html>`;
}
