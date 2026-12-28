import { formatAmount } from '../messages/render.js';
import { displayPhone } from '../phone.js';

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function accent(tenant) {
  const raw = String(tenant?.accent_color || '').trim();
  return /^#[0-9a-f]{6}$/i.test(raw) ? raw : '#1d4ed8';
}

const ICONS = {
  lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>',
  phone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/></svg>',
  pin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="2" width="16" height="20" rx="3"/><path d="M12 18h.01"/></svg>',
  receipt: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 2h16v20l-2-1.5L16 22l-2-1.5L12 22l-2-1.5L8 22l-2-1.5L4 22z"/><path d="M8 7h8M8 11h8M8 15h5"/></svg>',
  arrow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
};

function stepsHtml() {
  const step = (icon, label) =>
    `<div class="step"><span class="step-icon">${icon}</span><span>${label}</span></div>`;
  return `<div class="steps" aria-hidden="true">
    ${step(ICONS.phone, 'Confirm number')}
    ${step(ICONS.pin, 'Enter PIN')}
    ${step(ICONS.receipt, 'Receipt in WhatsApp')}
  </div>`;
}

function formHtml({ intent, amount, buttonLabel }) {
  return `<form method="post" action="/s/${escapeHtml(intent.token)}" novalidate>
    <label for="phone">M-Pesa phone number</label>
    <div class="phone-wrap">
      <span class="phone-icon">${ICONS.phone}</span>
      <input id="phone" name="phone" type="tel" inputmode="tel" autocomplete="tel" enterkeyhint="done"
        placeholder="07XX XXX XXX" value="${escapeHtml(displayPhone(intent?.from_phone || ''))}" required />
    </div>
    <p class="hint">We’ll send a payment prompt to this number. Enter your M-Pesa PIN when it appears.</p>
    <button type="submit" class="cta">${escapeHtml(buttonLabel || (amount ? `Pay ${amount} with M-Pesa` : 'Pay with M-Pesa'))} ${ICONS.arrow}</button>
  </form>`;
}

export function payPage({ intent, tenant, error = null, success = null }) {
  const business = tenant?.business_name || tenant?.businessName || tenant?.name || 'Whizpoint';
  const color = accent(tenant);
  const amount = intent?.amount ? formatAmount(intent.amount) : '';
  const reference = intent?.invoice_ref || intent?.account_ref || '';
  const contact = [tenant?.website, tenant?.email, tenant?.phone].filter(Boolean).join(' · ');
  const initial = (business.trim()[0] || 'W').toUpperCase();

  let body;
  if (intent?.status === 'paid') {
    body = `<div class="state state-ok">
        <span class="state-icon">${ICONS.check}</span>
        <h2>Payment received</h2>
        <p>This invoice has been paid${intent.mpesa_receipt ? ` · receipt <strong>${escapeHtml(intent.mpesa_receipt)}</strong>` : ''}.</p>
        <p class="sub">Your receipt was sent to you in WhatsApp.</p>
      </div>`;
  } else if (success) {
    body = `<div class="state state-ok">
        <span class="state-icon pulsing">${ICONS.phone}</span>
        <h2>Check your phone</h2>
        <p>${escapeHtml(success)}</p>
        <p class="sub">Keep this page open — your receipt will also arrive in WhatsApp.</p>
      </div>
      ${formHtml({ intent, amount, buttonLabel: 'Resend prompt' })}`;
  } else if (intent?.status === 'stk_sent') {
    body = `<div class="state state-pending">
        <span class="state-icon pulsing">${ICONS.phone}</span>
        <h2>Check your phone</h2>
        <p>A payment prompt was sent to <strong>${escapeHtml(displayPhone(intent.payer_phone || intent.from_phone || ''))}</strong>. Enter your M-Pesa PIN to complete the payment.</p>
      </div>
      ${formHtml({ intent, amount, buttonLabel: 'Send to a different number' })}`;
  } else if (error) {
    body = `<div class="note bad" role="alert">${escapeHtml(error)}</div>
      ${formHtml({ intent, amount, buttonLabel: 'Try again' })}`;
  } else {
    body = `${formHtml({ intent, amount })}`;
  }

  const receiptNo = intent?.mpesa_receipt || '';
  const metaRows = [
    reference ? `<div class="meta-row"><span>Invoice</span><strong>${escapeHtml(reference)}</strong></div>` : '',
    amount ? `<div class="meta-row"><span>Amount</span><strong>${escapeHtml(amount)}</strong></div>` : '',
    receiptNo ? `<div class="meta-row"><span>Receipt</span><strong>${escapeHtml(receiptNo)}</strong></div>` : '',
  ].filter(Boolean).join('');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <meta name="theme-color" content="${color}" />
  <title>Pay ${escapeHtml(amount || 'invoice')} · ${escapeHtml(business)}</title>
  <style>
    *{box-sizing:border-box;margin:0}
    :root{--accent:${color}}
    body{min-height:100dvh;display:grid;place-items:start center;padding:20px 16px 32px;background:radial-gradient(900px 500px at 15% -10%,#dbeafe 0,transparent 60%),radial-gradient(800px 500px at 110% 110%,#fde68a55 0,transparent 55%),linear-gradient(160deg,#f8fbff,#eef3ff 60%,#fff8ec);font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:#101828;-webkit-font-smoothing:antialiased}
    .card{width:100%;max-width:440px;background:#fff;border-radius:24px;box-shadow:0 30px 70px -24px rgba(16,24,40,.35),0 4px 16px rgba(16,24,40,.06);overflow:hidden;border:1px solid #e4e7ec}
    .head{position:relative;padding:28px 24px 24px;background:linear-gradient(135deg,var(--accent),${color}cc 55%,#0ea5e955);color:#fff;overflow:hidden}
    .head:after{content:'';position:absolute;right:-50px;top:-70px;width:190px;height:190px;border-radius:50%;background:rgba(255,255,255,.14)}
    .biz{display:flex;align-items:center;gap:12px;position:relative;z-index:1}
    .avatar{flex:0 0 auto;width:46px;height:46px;border-radius:14px;background:rgba(255,255,255,.18);border:1px solid rgba(255,255,255,.35);display:grid;place-items:center;font-size:20px;font-weight:800;backdrop-filter:blur(4px)}
    .biz-name{font-size:15px;font-weight:700;line-height:1.25}
    .biz-sub{font-size:12px;opacity:.85}
    .amount{position:relative;z-index:1;margin-top:20px;font-size:clamp(32px,9vw,42px);font-weight:800;letter-spacing:-.03em;line-height:1}
    .amount-label{position:relative;z-index:1;margin-top:6px;font-size:13px;opacity:.88}
    .body{padding:22px 24px 8px}
    .steps{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:20px}
    .step{display:flex;flex-direction:column;align-items:center;gap:6px;text-align:center;font-size:11px;font-weight:600;color:#475467;line-height:1.3}
    .step-icon{width:38px;height:38px;border-radius:12px;background:#eef4ff;color:var(--accent);display:grid;place-items:center}
    .step-icon svg{width:19px;height:19px}
    label{display:block;font-size:13px;font-weight:700;color:#344054;margin-bottom:8px}
    .phone-wrap{position:relative}
    .phone-icon{position:absolute;left:14px;top:50%;transform:translateY(-50%);width:20px;height:20px;color:#98a2b3;display:grid;place-items:center;pointer-events:none}
    .phone-icon svg{width:19px;height:19px}
    input{width:100%;padding:16px 16px 16px 44px;border:1.5px solid #d0d5dd;border-radius:14px;font-size:17px;font-weight:600;letter-spacing:.02em;outline:none;transition:border-color .15s,box-shadow .15s;background:#fcfdff}
    input:focus{border-color:var(--accent);box-shadow:0 0 0 4px color-mix(in srgb,var(--accent) 18%,transparent);background:#fff}
    .hint{font-size:13px;color:#667085;margin:10px 2px 0;line-height:1.5}
    .cta{margin-top:18px;width:100%;min-height:56px;padding:16px;border:0;border-radius:14px;background:linear-gradient(135deg,var(--accent),color-mix(in srgb,var(--accent) 72%,#000));color:#fff;font-size:16px;font-weight:800;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:10px;box-shadow:0 12px 24px -10px color-mix(in srgb,var(--accent) 65%,transparent);transition:transform .12s,filter .15s}
    .cta svg{width:20px;height:20px}
    .cta:hover{filter:brightness(1.07)}
    .cta:active{transform:scale(.985)}
    .cta:focus-visible{outline:3px solid color-mix(in srgb,var(--accent) 45%,transparent);outline-offset:2px}
    .alt{margin-top:14px;text-align:center;font-size:12.5px;color:#667085}
    .alt strong{color:#344054}
    .meta{margin:18px 24px 0;border:1px solid #eef1f6;border-radius:14px;background:#f9fbff;padding:6px 14px}
    .meta-row{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:9px 0;font-size:13.5px}
    .meta-row+.meta-row{border-top:1px solid #eef1f6}
    .meta-row span{color:#667085}
    .meta-row strong{color:#101828;font-weight:700}
    .note{padding:13px 15px;border-radius:13px;font-size:13.5px;line-height:1.55;margin-bottom:16px}
    .note.bad{background:#fef3f2;border:1px solid #fecdca;color:#b42318}
    .state{text-align:center;padding:6px 4px 2px;margin-bottom:16px}
    .state-icon{width:60px;height:60px;margin:0 auto 12px;border-radius:50%;background:#ecfdf3;color:#067647;display:grid;place-items:center}
    .state-icon svg{width:28px;height:28px}
    .state-pending .state-icon{background:#eef4ff;color:var(--accent)}
    .state h2{font-size:19px;letter-spacing:-.01em;margin-bottom:6px}
    .state p{font-size:14px;color:#475467;line-height:1.55}
    .state .sub{font-size:12.5px;color:#98a2b3;margin-top:6px}
    .pulsing{animation:pulse 1.8s ease-in-out infinite}
    @keyframes pulse{0%,100%{box-shadow:0 0 0 0 color-mix(in srgb,var(--accent) 25%,transparent)}50%{box-shadow:0 0 0 10px transparent}}
    .foot{padding:16px 24px 22px;text-align:center;font-size:11.5px;color:#98a2b3;line-height:1.7}
    .secure{display:flex;gap:7px;align-items:center;justify-content:center;font-weight:600;color:#667085}
    .secure svg{width:14px;height:14px}
    @media (min-width:640px){body{place-items:center;padding:32px 24px}.card{max-width:460px}}
    @media (prefers-reduced-motion:reduce){.pulsing{animation:none}.cta{transition:none}}
  </style>
</head>
<body>
  <main class="card">
    <div class="head">
      <div class="biz">
        <span class="avatar">${escapeHtml(initial)}</span>
        <div>
          <div class="biz-name">${escapeHtml(business)}</div>
          <div class="biz-sub">${reference ? `Invoice ${escapeHtml(reference)}` : 'Secure M-Pesa payment'}</div>
        </div>
      </div>
      <div class="amount">${escapeHtml(amount || 'Secure payment')}</div>
      <div class="amount-label">${intent?.status === 'paid' ? 'Paid · thank you' : 'Pay with M-Pesa · STK prompt to your phone'}</div>
    </div>
    <div class="body">
      ${stepsHtml()}
      ${body}
      ${reference && intent?.status !== 'paid' ? `<p class="alt">Prefer WhatsApp? Reply <strong>PAY ${escapeHtml(reference)}</strong> in the chat with ${escapeHtml(business)} instead.</p>` : ''}
    </div>
    ${metaRows ? `<div class="meta">${metaRows}</div>` : ''}
    <div class="foot">
      <div class="secure">${ICONS.lock}<span>Secured by M-Pesa · powered by Whizpoint</span></div>
      ${contact ? `<div>${escapeHtml(contact)}</div>` : ''}
    </div>
  </main>
  <script>
    (function () {
      var input = document.getElementById('phone');
      if (!input) return;
      function format(value) {
        var raw = String(value || '').trim();
        var digits = raw.replace(/[^0-9]/g, '');
        if (raw.charAt(0) === '+' || digits.indexOf('254') === 0) {
          var rest = digits.indexOf('254') === 0 ? digits.slice(3) : digits;
          var out = '+254';
          if (rest.length > 0) out += ' ' + rest.slice(0, 3);
          if (rest.length > 3) out += ' ' + rest.slice(3, 6);
          if (rest.length > 6) out += ' ' + rest.slice(6, 9);
          return out;
        }
        if (digits.charAt(0) === '0') {
          var parts = [digits.slice(0, 4)];
          if (digits.length > 4) parts.push(digits.slice(4, 7));
          if (digits.length > 7) parts.push(digits.slice(7, 10));
          return parts.join(' ');
        }
        return digits;
      }
      input.addEventListener('input', function () { input.value = format(input.value); });
    })();
  </script>
</body>
</html>`;
}

export function payNotFoundPage() {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><title>Payment link not found</title></head>
  <body style="font-family:system-ui;display:grid;place-items:center;min-height:100dvh;margin:0;padding:24px;background:linear-gradient(160deg,#f8fbff,#eef3ff);color:#101828;text-align:center">
    <div style="max-width:380px">
      <h1 style="font-size:22px;margin:0 0 8px">This payment link is not valid</h1>
      <p style="color:#667085;line-height:1.6;margin:0">Ask the business to resend your invoice on WhatsApp, or reply PAY with your invoice reference in that chat.</p>
    </div>
  </body></html>`;
}
