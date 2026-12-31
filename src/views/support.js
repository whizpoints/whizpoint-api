import { brandAsset } from '../config.js';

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
  ['connection', 'Connection / internet', 'Wi-Fi or internet not working'],
  ['billing', 'Billing & payments', 'Invoice, M-Pesa or balance'],
  ['account', 'My account', 'Account or package changes'],
  ['general', 'General help', 'Anything else'],
];

const CATEGORY_ICONS = {
  connection: '<path d="M2 9a12 12 0 0 1 20 0"/><path d="M5.5 12.5a8 8 0 0 1 13 0"/><path d="M9 16a4 4 0 0 1 6 0"/><circle cx="12" cy="19.5" r="1.2"/>',
  billing: '<rect x="2.5" y="6" width="19" height="12" rx="2.5"/><path d="M2.5 10h19"/><path d="M6 14.5h4"/>',
  account: '<circle cx="12" cy="8" r="3.5"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/>',
  general: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.4 2.3c-.8.3-.9 1-.9 1.7"/><circle cx="12" cy="16.6" r=".9"/>',
};

export function supportPage({ tenant, values = {}, error = null, ticketRef = null, submitting = false }) {
  const business = tenant?.business_name || tenant?.businessName || tenant?.name || 'Support';
  const color = accent(tenant);
  const contact = [tenant?.phone, tenant?.email, tenant?.website].filter(Boolean).map((v) => String(v).replace(/(https?:\/\/|mailto:)/, ''));
  const selectedCategory = CATEGORIES.some(([key]) => key === values.category) ? values.category : 'connection';

  const chips = CATEGORIES.map(
    ([key, label, hint]) => `
      <input type="radio" name="category" value="${key}" id="cat-${key}" ${selectedCategory === key ? 'checked' : ''} />
      <label class="chip" for="cat-${key}">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${CATEGORY_ICONS[key]}</svg>
        <span class="chip-txt"><strong>${label}</strong><small>${hint}</small></span>
      </label>`,
  ).join('');

  const formBody = `
    ${error ? `<div class="note bad" role="alert"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5"/><circle cx="12" cy="16.3" r=".9"/></svg>${escapeHtml(error)}</div>` : ''}
    <form method="post" action="" id="ticket-form">
      <div class="chips" role="radiogroup" aria-label="What is this about?">${chips}</div>

      <div class="field-pair">
        <div class="field">
          <label for="customer_name">Your name</label>
          <input id="customer_name" name="customer_name" autocomplete="name" placeholder="Amina Wanjiku" value="${escapeHtml(values.customer_name || '')}" required />
        </div>
        <div class="field">
          <label for="customer_phone">WhatsApp number</label>
          <input id="customer_phone" name="customer_phone" type="tel" inputmode="tel" autocomplete="tel" enterkeyhint="next"
            placeholder="07XX XXX XXX" value="${escapeHtml(values.customer_phone || '')}" required />
          <small class="tick">We reply on this WhatsApp number</small>
        </div>
      </div>

      <div class="field">
        <label for="message">How can we help?</label>
        <textarea id="message" name="message" rows="5" placeholder="Describe the problem — your account number helps us find you faster." required>${escapeHtml(values.message || '')}</textarea>
        <div class="meter"><div id="char-meter"></div></div>
      </div>

      <details class="more"${values.subject || values.customer_email ? ' open' : ''}>
        <summary>Add subject &amp; email (optional)</summary>
        <div class="field"><label for="subject">Subject</label>
          <input id="subject" name="subject" placeholder="Short summary (optional)" value="${escapeHtml(values.subject || '')}" maxlength="200" />
        </div>
        <div class="field"><label for="customer_email">Email</label>
          <input id="customer_email" name="customer_email" type="email" autocomplete="email" placeholder="you@example.com (optional)" value="${escapeHtml(values.customer_email || '')}" />
        </div>
      </details>

      <div class="inline-err" id="inline-err" role="alert" hidden></div>

      <div class="cta-bar">
        <button type="submit" class="cta" id="send-btn">
          <span class="cta-label">Send ticket</span>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>
        </button>
      </div>
      <p class="hint"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8 8 0 0 1-8 8H7l-4 3v-6a8 8 0 0 1 8-13h2a8 8 0 0 1 8 8Z"/></svg>Your ticket goes straight to the ${escapeHtml(business)} support team, and you get a WhatsApp confirmation instantly.</p>
    </form>`;

  const stateBody = ticketRef
    ? `<div class="state">
        <span class="state-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg></span>
        <h2>Ticket received</h2>
        <p class="ref">Your reference is <strong class="mono">${escapeHtml(ticketRef)}</strong></p>
        <p>We sent a WhatsApp confirmation${values.customer_phone ? ` to ${escapeHtml(values.customer_phone)}` : ''}. Our team has your full message and a technician will be assigned shortly — you'll get their name on WhatsApp.</p>
        <a class="btn-link" href="?">Raise another ticket</a>
      </div>`
    : formBody;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <meta name="theme-color" content="${color}" />
  <title>Support · ${escapeHtml(business)}</title>
  <link rel="icon" href="${brandAsset('favicon.ico')}" sizes="any" />
  <link rel="apple-touch-icon" href="${brandAsset('emblem-180.png')}" sizes="180x180" />
  <style>
    *{box-sizing:border-box;margin:0}
    :root{--accent:${color};--ink:#101828;--muted:#667085;--line:#e4e7ec}
    html{-webkit-text-size-adjust:100%}
    body{min-height:100dvh;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:var(--ink);-webkit-font-smoothing:antialiased;background:linear-gradient(160deg,#f8fbff,#eef3ff 55%,#fff8ec)}
    a{color:var(--accent)}
    .shell{min-height:100dvh;display:flex;flex-direction:column}
    .wrap{flex:1;width:100%;max-width:980px;margin:0 auto;padding:22px 16px;display:grid;gap:22px}
    /* Brand side panel (desktop) / banner (mobile) */
    .side{position:relative;border-radius:22px;padding:26px 24px;color:#fff;overflow:hidden;background:linear-gradient(150deg,var(--accent),color-mix(in srgb,var(--accent) 70%,#000 12%) 60%,color-mix(in srgb,var(--accent) 60%,#0ea5e9))}
    .side:after{content:'';position:absolute;right:-70px;bottom:-90px;width:240px;height:240px;border-radius:50%;background:rgba(255,255,255,.12)}
    .side img{display:block;width:150px;height:auto;margin-bottom:18px;border-radius:10px}
    .side h1{font-size:21px;margin:0 0 8px;line-height:1.3}
    .side p{font-size:14px;line-height:1.6;opacity:.92;margin:0 0 16px}
    .points{list-style:none;padding:0;margin:0;display:grid;gap:10px}
    .points li{display:flex;gap:10px;align-items:flex-start;font-size:13.5px}
    .points svg{flex:0 0 auto;width:18px;height:18px;margin-top:1px}
    /* Card with the form */
    .card{background:#fff;border:1px solid var(--line);border-radius:22px;box-shadow:0 24px 60px -28px rgba(16,24,40,.35);overflow:hidden}
    .card-head{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:18px 22px;border-bottom:1px solid var(--line)}
    .card-head strong{font-size:15.5px}
    .card-head span{font-size:12.5px;color:var(--muted)}
    .card-body{padding:20px 22px 24px}
    .chips{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:6px}
    .chips input{position:absolute;opacity:0;pointer-events:none}
    .chip{display:flex;gap:10px;align-items:center;padding:12px;border:1.5px solid #d0d5dd;border-radius:14px;cursor:pointer;transition:border-color .15s,box-shadow .15s,background .15s}
    .chip svg{flex:0 0 auto;width:20px;height:20px;color:var(--muted);transition:color .15s}
    .chip .chip-txt{display:flex;flex-direction:column;line-height:1.25}
    .chip strong{font-size:13.5px}
    .chip small{font-size:11.5px;color:var(--muted)}
    .chips input:checked + .chip{border-color:var(--accent);background:color-mix(in srgb,var(--accent) 7%,#fff);box-shadow:0 0 0 3px color-mix(in srgb,var(--accent) 15%,transparent)}
    .chips input:checked + .chip svg{color:var(--accent)}
    .chips input:focus-visible + .chip{outline:2px solid var(--accent);outline-offset:2px}
    .field{margin:14px 0}
    .field-pair{display:grid;gap:0 14px}
    label{display:block;font-size:13px;font-weight:700;color:#344054;margin:0 0 7px}
    input,textarea{width:100%;padding:13px 14px;border:1.5px solid #d0d5dd;border-radius:12px;font-size:15.5px;font-family:inherit;outline:none;transition:border-color .15s,box-shadow .15s;background:#fcfdff;color:var(--ink)}
    textarea{resize:vertical;line-height:1.55}
    input:focus,textarea:focus{border-color:var(--accent);box-shadow:0 0 0 4px color-mix(in srgb,var(--accent) 18%,transparent);background:#fff}
    .tick{display:block;margin-top:6px;font-size:12px;color:var(--muted)}
    .meter{height:3px;border-radius:3px;background:#eef2f6;margin-top:8px;overflow:hidden}
    .meter div{height:100%;width:0;background:var(--accent);transition:width .2s}
    .more{margin:4px 0 0}
    .more summary{cursor:pointer;font-size:13.5px;font-weight:700;color:var(--accent);padding:6px 0}
    .inline-err{margin:12px 0 0;padding:11px 13px;border-radius:11px;background:#fef3f2;border:1px solid #fecdca;color:#b42318;font-size:13px;line-height:1.45}
    .cta-bar{margin-top:18px}
    .cta{width:100%;min-height:56px;padding:15px;border:0;border-radius:14px;background:linear-gradient(135deg,var(--accent),color-mix(in srgb,var(--accent) 72%,#000));color:#fff;font-size:16.5px;font-weight:800;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:10px;box-shadow:0 14px 26px -12px color-mix(in srgb,var(--accent) 70%,transparent);transition:filter .15s,transform .1s}
    .field-bad{border-color:#d92d20!important;box-shadow:0 0 0 3px rgba(217,45,32,.14)!important}
    .cta svg{width:20px;height:20px}
    .cta:hover{filter:brightness(1.07)}
    .cta:active{transform:scale(.985)}
    .cta[disabled]{opacity:.65;cursor:progress}
    .hint{display:flex;gap:8px;align-items:flex-start;font-size:12.5px;color:var(--muted);margin:12px 2px 0;line-height:1.5;text-align:left}
    .hint svg{flex:0 0 auto;width:16px;height:16px;margin-top:1px;color:var(--accent)}
    .note{display:flex;gap:10px;align-items:flex-start;padding:13px 15px;border-radius:13px;font-size:13.5px;line-height:1.55;margin-bottom:16px}
    .note svg{flex:0 0 auto;width:18px;height:18px}
    .note.bad{background:#fef3f2;border:1px solid #fecdca;color:#b42318}
    .state{text-align:center;padding:14px 6px 8px}
    .state-icon{width:66px;height:66px;margin:0 auto 14px;border-radius:50%;background:#ecfdf3;color:#067647;display:grid;place-items:center}
    .state-icon svg{width:30px;height:30px}
    .state h2{font-size:21px;margin-bottom:8px}
    .state p{font-size:14px;color:#475467;line-height:1.65;max-width:400px;margin:0 auto 6px}
    .state .ref strong{font-size:16px;color:var(--ink)}
    .state .btn-link{display:inline-block;margin-top:14px;color:var(--accent);font-weight:700;font-size:14px;text-decoration:none}
    .mono{font-family:ui-monospace,SFMono-Regular,Menlo,monospace}
    .foot{padding:18px 16px 24px;text-align:center;font-size:11.5px;color:#98a2b3;line-height:1.7}
    .foot img{height:22px;width:auto;margin:0 auto 8px;display:block;opacity:.9}
    .brandline{display:inline-flex;align-items:center;gap:6px;color:#475467}
    .brandline img{height:20px;margin:0;opacity:1;display:inline}
    @media (min-width:760px){
      .wrap{grid-template-columns:1fr 1.15fr;align-items:start;padding:44px 24px 28px}
      .side{position:sticky;top:24px;padding:30px 28px}
      .side img{width:170px}
      .side h1{font-size:23px}
      .field-pair{grid-template-columns:1fr 1fr}
    }
    @media (max-width:759px){
      .cta-bar{position:sticky;bottom:0;z-index:20;margin:16px -22px -24px;padding:12px 16px calc(12px + env(safe-area-inset-bottom));background:rgba(255,255,255,.94);backdrop-filter:blur(8px);border-top:1px solid var(--line)}
      .card{overflow:visible}
      .card-head{border-radius:22px 22px 0 0}
      .card-body{border-radius:0 0 22px 22px}
      .hint{margin-bottom:4px}
    }
    @media (max-width:420px){.chips{grid-template-columns:1fr}}
    @media (prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important;scroll-behavior:auto!important}}
  </style>
</head>
<body>
  <div class="shell">
    <div class="wrap">
      <aside class="side">
        <img src="${brandAsset('logo-light.png')}" alt="${escapeHtml(business)}" />
        <h1>${escapeHtml(business)} Support</h1>
        <p>Tell us what's going on and we'll fix it. Your message goes straight to our team and you get updates on WhatsApp.</p>
        <ul class="points">
          <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>Instant WhatsApp confirmation with your ticket number</li>
          <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>A named technician is assigned and introduced to you</li>
          <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>Live updates until your issue is resolved</li>
        </ul>
      </aside>
      <main class="card">
        <div class="card-head">
          <strong>${ticketRef ? 'All done' : 'Raise a support ticket'}</strong>
          <span>${ticketRef ? 'We\'re on it' : 'Takes less than a minute'}</span>
        </div>
        <div class="card-body">${submitting && !ticketRef ? '' : stateBody}</div>
      </main>
    </div>
    <footer class="foot">
      ${contact.length ? `<div>${contact.map(escapeHtml).join(' · ')}</div>` : ''}
      <span class="brandline">Powered by <img src="${brandAsset('logo.png')}" alt="Whizpoint" /></span>
    </footer>
  </div>
  <script>
    (function () {
      var form = document.getElementById('ticket-form');
      if (!form) return;
      var btn = document.getElementById('send-btn');
      var label = btn && btn.querySelector('.cta-label');
      var meter = document.getElementById('char-meter');
      var msg = document.getElementById('message');
      if (msg && meter) {
        var update = function () { meter.style.width = Math.min(100, msg.value.length / 40) + '%'; };
        msg.addEventListener('input', update); update();
      }
      var errBox = document.getElementById('inline-err');
      var nameEl = document.getElementById('customer_name');
      var phoneEl = document.getElementById('customer_phone');
      var emailEl = document.getElementById('customer_email');
      var showErr = function (el, text) {
        if (errBox) { errBox.textContent = text; errBox.hidden = false; }
        [nameEl, phoneEl, emailEl, msg].forEach(function (x) { if (x) x.classList.remove('field-bad'); });
        if (el) {
          el.classList.add('field-bad');
          try { el.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' }); } catch (_) {}
          el.focus();
        }
      };
      [nameEl, phoneEl, emailEl, msg].forEach(function (el) {
        if (!el) return;
        el.addEventListener('input', function () {
          el.classList.remove('field-bad');
          if (errBox && !errBox.hidden) errBox.hidden = true;
        });
      });
      form.addEventListener('submit', function (ev) {
        var name = nameEl ? nameEl.value.trim() : '';
        var phone = phoneEl ? phoneEl.value.replace(/\D+/g, '') : '';
        var email = emailEl ? emailEl.value.trim() : '';
        var body = msg ? msg.value.trim() : '';
        if (!name) { ev.preventDefault(); showErr(nameEl, 'Please enter your name so our team knows who to greet.'); return; }
        if (phone.length < 9) { ev.preventDefault(); showErr(phoneEl, 'Enter a valid WhatsApp number (for example 07XX XXX XXX).'); return; }
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { ev.preventDefault(); showErr(emailEl, 'That email address does not look right — fix it or leave it blank.'); return; }
        if (body.length < 4) { ev.preventDefault(); showErr(msg, 'Please tell us briefly how we can help.'); return; }
        if (!btn) return;
        btn.disabled = true;
        if (label) label.textContent = 'Sending…';
      });
    })();
  </script>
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
