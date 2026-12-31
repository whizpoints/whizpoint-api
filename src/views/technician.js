import { brandAsset } from '../config.js';
import { ticketRef, formatWhen, technicianName } from '../tickets/notify.js';

function esc(value) {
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

function baseShell({ tenant, color, title, bodyHtml, error = null, ok = null }) {
  const business = tenant?.business_name || tenant?.businessName || tenant?.name || 'Support';
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <meta name="robots" content="noindex" />
  <meta name="theme-color" content="${color}" />
  <title>${esc(title)} · ${esc(business)}</title>
  <link rel="icon" href="${brandAsset('favicon.ico')}" sizes="any" />
  <link rel="apple-touch-icon" href="${brandAsset('emblem-180.png')}" sizes="180x180" />
  <style>
    *{box-sizing:border-box;margin:0}
    :root{--accent:${color};--ink:#101828;--muted:#667085;--line:#e4e7ec}
    body{min-height:100dvh;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:var(--ink);-webkit-font-smoothing:antialiased;background:linear-gradient(160deg,#f8fbff,#eef3ff 55%,#fff8ec);padding:18px 14px 30px}
    .shell{max-width:640px;margin:0 auto}
    .top{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:14px}
    .top img{height:30px;width:auto;border-radius:6px}
    .who{font-size:12.5px;color:var(--muted);text-align:right;line-height:1.4}
    .card{background:#fff;border:1px solid var(--line);border-radius:20px;box-shadow:0 20px 50px -26px rgba(16,24,40,.35);overflow:hidden}
    .card + .card{margin-top:14px}
    .card-head{padding:16px 20px;border-bottom:1px solid var(--line);display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap}
    .card-head h1{font-size:17px;margin:0}
    .ref{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12.5px;background:color-mix(in srgb,var(--accent) 10%,#fff);color:var(--accent);padding:4px 9px;border-radius:8px;font-weight:700}
    .card-body{padding:18px 20px}
    h2{font-size:14px;margin:0 0 8px;color:#344054}
    p{font-size:14px;line-height:1.65;color:#475467}
    .msg{white-space:pre-wrap;background:#f8fafc;border:1px solid var(--line);border-radius:12px;padding:14px;font-size:14.5px;line-height:1.6}
    .meta{display:grid;grid-template-columns:1fr;gap:8px;margin-bottom:14px}
    @media(min-width:520px){.meta{grid-template-columns:1fr 1fr}}
    .meta div{background:#f8fafc;border:1px solid var(--line);border-radius:12px;padding:10px 12px;font-size:13px}
    .meta small{display:block;color:var(--muted);font-size:11px;text-transform:uppercase;letter-spacing:.04em;margin-bottom:3px}
    .meta strong{font-size:13.5px}
    .actions{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin:14px 0}
    .quick-replies{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0 4px}
    .quick-btn{padding:8px 12px;border:1px solid #d0d5dd;border-radius:999px;background:#f8fafc;color:var(--ink);font-size:12.5px;font-weight:700;cursor:pointer}
    .quick-btn:hover{border-color:var(--accent);background:color-mix(in srgb,var(--accent) 8%,#fff);color:var(--accent)}
    select{width:100%;padding:13px 14px;border:1.5px solid #d0d5dd;border-radius:12px;font-size:15px;font-family:inherit;outline:none;background:#fcfdff;color:var(--ink)}
    select:focus{border-color:var(--accent);box-shadow:0 0 0 4px color-mix(in srgb,var(--accent) 18%,transparent);background:#fff}
    .btn{display:flex;align-items:center;justify-content:center;gap:8px;padding:13px 10px;border:1.5px solid #d0d5dd;border-radius:13px;background:#fff;color:var(--ink);font-size:13.5px;font-weight:700;cursor:pointer;text-decoration:none;transition:border-color .15s,background .15s;width:100%;font-family:inherit}
    .btn:hover{border-color:var(--accent)}
    .btn.primary{background:var(--accent);border-color:var(--accent);color:#fff}
    .btn.working{background:#f59e0b;border-color:#f59e0b;color:#fff}
    .btn.done{background:#067647;border-color:#067647;color:#fff}
    @media(max-width:460px){.actions{grid-template-columns:1fr}}
    label{display:block;font-size:13px;font-weight:700;color:#344054;margin:14px 0 7px}
    textarea{width:100%;padding:13px 14px;border:1.5px solid #d0d5dd;border-radius:12px;font-size:15px;font-family:inherit;outline:none;resize:vertical;line-height:1.55;background:#fcfdff}
    textarea:focus{border-color:var(--accent);box-shadow:0 0 0 4px color-mix(in srgb,var(--accent) 18%,transparent);background:#fff}
    .send{margin-top:12px;width:100%;min-height:52px;border:0;border-radius:13px;background:linear-gradient(135deg,var(--accent),color-mix(in srgb,var(--accent) 72%,#000));color:#fff;font-size:15.5px;font-weight:800;cursor:pointer}
    .send:active{transform:scale(.99)}
    .send[disabled]{opacity:.6;cursor:progress}
    .alert{padding:13px 15px;border-radius:13px;font-size:13.5px;line-height:1.55;margin-bottom:14px}
    .alert.ok{background:#ecfdf3;border:1px solid #abefc6;color:#067647}
    .alert.bad{background:#fef3f2;border:1px solid #fecdca;color:#b42318}
    .timeline{list-style:none;margin:0;padding:0;display:grid;gap:12px}
    .timeline li{position:relative;padding:0 0 0 22px;font-size:13px;line-height:1.55}
    .timeline li:before{content:'';position:absolute;left:5px;top:6px;width:9px;height:9px;border-radius:50%;background:var(--accent)}
    .timeline li:after{content:'';position:absolute;left:9px;top:15px;bottom:-11px;width:1.5px;background:var(--line)}
    .timeline li:last-child:after{display:none}
    .timeline small{display:block;color:var(--muted);font-size:11.5px}
    .timeline strong{color:var(--ink)}
    .timeline .txt{display:block;color:#475467;margin-top:2px;white-space:pre-wrap}
    .empty{text-align:center;padding:44px 20px}
    .empty .big{width:70px;height:70px;margin:0 auto 16px;border-radius:50%;display:grid;place-items:center;background:#f2f4f7;color:#98a2b3}
    .empty .big svg{width:32px;height:32px}
    .empty h1{font-size:19px;margin:0 0 8px}
    .foot{max-width:640px;margin:18px auto 0;text-align:center;font-size:11.5px;color:#98a2b3}
    .foot img{height:18px;vertical-align:-4px;margin-left:4px}
    @media(prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}}
  </style>
</head>
<body>
  <div class="shell">
    <div class="top">
      <img src="${brandAsset('logo.png')}" alt="${esc(business)}" />
      <div class="who">${esc(business)} Support<br /><strong>${esc(title)}</strong></div>
    </div>
    ${error ? `<div class="alert bad" role="alert">${esc(error)}</div>` : ''}
    ${ok ? `<div class="alert ok">${esc(ok)}</div>` : ''}
    ${bodyHtml}
  </div>
  <div class="foot">Powered by <img src="${brandAsset('logo.png')}" alt="Whizpoint" /></div>
</body>
</html>`;
}

function statusMeta(ticket, tenant) {
  const due = ticket.sla_due_at ? formatWhen(ticket.sla_due_at, tenant?.timezone) : '—';
  const items = [
    ['Customer', ticket.customer_name || '—'],
    ['WhatsApp', ticket.customer_phone || '—'],
    ['Status', String(ticket.status || 'new').replace('_', ' ')],
    ['Respond by', due],
  ];
  return items.map(([label, value]) => `<div><small>${esc(label)}</small><strong>${esc(value)}</strong></div>`).join('');
}

/** No-login page for the assigned technician. */
export function technicianTicketPage({ tenant, ticket, technician, events = [], query = {}, url }) {
  const color = accent(tenant);
  const ref = ticketRef(ticket);
  const business = tenant?.business_name || tenant?.businessName || tenant?.name || 'Support';

  const eventsHtml = events.length
    ? `<ul class="timeline">${events
        .map(
          (event) => `<li><strong>${esc(event.actor || 'System')}</strong> · ${esc(String(event.type || '').replace(/_/g, ' '))}
            <small>${esc(formatWhen(event.created_at, tenant?.timezone))}</small>
            ${event.message ? `<span class="txt">${esc(event.message)}</span>` : ''}</li>`,
        )
        .join('')}</ul>`
    : '<p>No activity yet.</p>';

  const bodyHtml = `
    <div class="card">
      <div class="card-head">
        <h1>${esc(ticket.subject || 'Support ticket')}</h1>
        <span class="ref">${esc(ref)}</span>
      </div>
      <div class="card-body">
        <div class="meta">${statusMeta(ticket, tenant)}</div>
        <h2>Customer's message</h2>
        <div class="msg">${esc(ticket.message || '')}</div>
      </div>
    </div>

    <div class="card">
      <div class="card-body">
        <h2>Update progress</h2>
        <div class="actions">
          <form method="post" action="${esc(url)}/progress"><button class="btn working" type="submit">In progress</button></form>
          <form method="post" action="${esc(url)}/need-info"><button class="btn" type="submit">Need more info</button></form>
          <form method="post" action="${esc(url)}/resolve"><button class="btn done" type="submit">Resolved</button></form>
        </div>
        <h2 style="margin-top:16px">Quick WhatsApp replies</h2>
        <div class="quick-replies">
          <form method="post" action="${esc(url)}/reply"><input type="hidden" name="reply" value="I am on my way and will update you shortly." /><button class="quick-btn" type="submit">On my way</button></form>
          <form method="post" action="${esc(url)}/reply"><input type="hidden" name="reply" value="Could you please share your account number or exact location so I can check your connection faster?" /><button class="quick-btn" type="submit">Need account number</button></form>
          <form method="post" action="${esc(url)}/reply"><input type="hidden" name="reply" value="I have visited the site and checked your connection." /><button class="quick-btn" type="submit">Visited site</button></form>
          <form method="post" action="${esc(url)}/reply"><input type="hidden" name="status" value="resolved" /><input type="hidden" name="reply" value="Your issue has been resolved. Please let us know if you need any further help!" /><button class="quick-btn" type="submit">Fixed &amp; resolve</button></form>
        </div>
        <form method="post" action="${esc(url)}/reply">
          <label for="reply">Message to the customer</label>
          <textarea id="reply" name="reply" rows="4" placeholder="e.g. I am on my way and will arrive in 30 minutes." required></textarea>
          <button class="send" type="submit">Send WhatsApp reply</button>
        </form>
        <p style="margin-top:12px;font-size:12.5px;color:var(--muted)">Sent from your link — no login needed. The support group is updated automatically.</p>
      </div>
    </div>

    <div class="card">
      <div class="card-body">
        <h2>Activity</h2>
        ${eventsHtml}
      </div>
    </div>`;

  return baseShell({
    tenant,
    color,
    title: `Ticket ${ref}`,
    bodyHtml,
    ok: query.ok ? String(query.ok) : null,
    error: query.err ? String(query.err) : null,
  });
}

export function technicianTicketDonePage({ tenant, ticket }) {
  const color = accent(tenant);
  const ref = ticketRef(ticket);
  const bodyHtml = `
    <div class="card"><div class="card-body empty">
      <div class="big"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg></div>
      <h1>Thank you — ticket ${esc(ref)} is resolved</h1>
      <p>The customer has been informed and asked to rate the service. This link no longer needs any action.</p>
    </div></div>`;
  return baseShell({ tenant, color, title: `Ticket ${ref} resolved`, bodyHtml });
}

export function technicianClaimedPage({ tenant, ticket, technician, tokenUrl }) {
  const color = accent(tenant);
  const ref = ticketRef(ticket);
  const name = technicianName(technician);
  const bodyHtml = `
    <div class="card"><div class="card-body empty">
      <div class="big" style="background:#ecfdf3;color:#067647"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg></div>
      <h1>Ticket ${esc(ref)} claimed</h1>
      <p>Assigned to <strong>${esc(name)}</strong>. The customer and support group have been notified on WhatsApp.</p>
      ${tokenUrl ? `<a class="btn primary" style="max-width:280px;margin:18px auto 0" href="${esc(tokenUrl)}">Open ticket update link</a>` : ''}
    </div></div>`;
  return baseShell({ tenant, color, title: `Ticket ${ref} claimed`, bodyHtml });
}

export function technicianTicketNotFoundPage({ tenant, reason }) {
  const color = accent(tenant) || '#1d4ed8';
  const messages = {
    invalid: 'This ticket link is not valid. Ask the administrator to resend it.',
    revoked: 'This link was replaced by a newer assignment or reminder. Use the latest message.',
    expired: 'This link expired. Ask the administrator to resend it.',
    resolved: 'This ticket is already resolved. No further action is needed.',
    assigned: 'This ticket has already been assigned to another technician.',
    rate_limited: 'Too many requests in a short time. Please wait a minute and try again.',
  };
  const bodyHtml = `
    <div class="card"><div class="card-body empty">
      <div class="big"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 8v5"/><circle cx="12" cy="16.4" r=".9"/></svg></div>
      <h1>Link not available</h1>
      <p>${esc(messages[reason] || messages.invalid)}</p>
    </div></div>`;
  return baseShell({ tenant: tenant || { name: 'Support' }, color, title: 'Link not available', bodyHtml });
}

export function technicianClaimPage({ tenant, ticket, technicians, claimToken }) {
  const color = accent(tenant);
  const ref = ticketRef(ticket);
  const options = technicians
    .map((tech) => `<option value="${esc(tech.id)}">${esc(tech.name)}</option>`)
    .join('');
  const bodyHtml = `
    <div class="card">
      <div class="card-head">
        <h1>Claim ticket ${esc(ref)}</h1>
        <span class="ref">${esc(ref)}</span>
      </div>
      <div class="card-body">
        <div class="meta">${statusMeta(ticket, tenant)}</div>
        <h2>Customer's message</h2>
        <div class="msg">${esc(ticket.message || '')}</div>
        <form method="post" action="/claim/${esc(ref)}" style="margin-top:16px">
          <input type="hidden" name="token" value="${esc(claimToken)}" />
          <label for="tech">Your name</label>
          <select id="tech" name="technician_id" required>${options}</select>
          <button class="send" type="submit">Claim this ticket</button>
        </form>
        <p style="margin-top:12px;font-size:12.5px;color:var(--muted)">Claiming assigns the ticket to you, tells the customer your name and sends you a private update link.</p>
      </div>
    </div>`;
  return baseShell({ tenant, color, title: 'Claim ticket', bodyHtml });
}

/** No-login tracking & reply page for customers (/c/<token>). */
export function customerTicketPage({ tenant, ticket, technician, events = [], query = {}, url }) {
  const color = accent(tenant);
  const ref = ticketRef(ticket);
  const isDone = ticket.status === 'resolved' || ticket.status === 'closed';
  const reveal = Number(tenant?.ticket_reveal_technician) !== 0;
  const assignedLabel = technician && reveal ? technician.name : ticket.assigned_technician_id ? 'Support team' : 'Waiting to assign';
  const visibleEvents = events.filter((e) => ['created', 'assigned', 'claimed', 'reply_in', 'reply_out', 'resolved', 'csat'].includes(e.type));
  const eventsHtml = visibleEvents.length
    ? `<ul class="timeline">${visibleEvents
        .map((event) => {
          const who = event.type === 'reply_in' ? 'You' : event.type === 'reply_out' ? (reveal && technician ? technician.name : tenant?.business_name || 'Support') : event.type === 'created' ? 'You' : 'Support update';
          const txt = event.type === 'assigned' || event.type === 'claimed'
            ? `Assigned to ${assignedLabel}.`
            : event.message || '';
          return `<li><strong>${esc(who)}</strong>
            <small>${esc(formatWhen(event.created_at, tenant?.timezone))}</small>
            ${txt ? `<span class="txt">${esc(txt)}</span>` : ''}</li>`;
        })
        .join('')}</ul>`
    : '<p>No updates yet.</p>';

  const replyBox = isDone
    ? `<div class="alert ok" style="margin:0">This ticket is resolved. Need more help? Please raise a new support request.</div>`
    : `<form method="post" action="${esc(url)}/reply">
        <label for="reply">Send a message to our support team</label>
        <textarea id="reply" name="reply" rows="3" placeholder="Add more details, your account number, or a follow-up question..." required></textarea>
        <button class="send" type="submit">Send update</button>
      </form>`;

  const bodyHtml = `
    <div class="card">
      <div class="card-head">
        <h1>${esc(ticket.subject || 'Support ticket')}</h1>
        <span class="ref">${esc(ref)}</span>
      </div>
      <div class="card-body">
        <div class="meta">
          <div><small>Status</small><strong>${esc(String(ticket.status || 'new').replace(/_/g, ' '))}</strong></div>
          <div><small>Assigned to</small><strong>${esc(assignedLabel)}</strong></div>
        </div>
        <h2>Your message</h2>
        <div class="msg">${esc(ticket.message || '')}</div>
      </div>
    </div>

    <div class="card">
      <div class="card-body">
        <h2>Updates</h2>
        ${eventsHtml}
      </div>
    </div>

    <div class="card">
      <div class="card-body">
        <h2>Reply to this ticket</h2>
        ${replyBox}
      </div>
    </div>`;

  return baseShell({
    tenant,
    color,
    title: `Track ${ref}`,
    bodyHtml,
    ok: query.ok ? String(query.ok) : null,
    error: query.err ? String(query.err) : null,
  });
}

/** One-tap CSAT rating page for customers (clean, optional short comment). */
export function csatPage({ tenant, ticket, rating, error = null }) {
  const color = accent(tenant);
  const ref = ticketRef(ticket);
  const business = tenant?.business_name || tenant?.businessName || tenant?.name || 'the team';
  const bodyHtml = rating
    ? `<div class="card"><div class="card-body empty">
        <div class="big" style="background:#ecfdf3;color:#067647"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg></div>
        <h1>Thank you for your feedback</h1>
        <p>Your rating for ticket ${esc(ref)} has been saved${rating === 'good' ? ' — we are glad we could help.' : ' — we will use it to improve.'}</p>
      </div></div>`
    : `<div class="card"><div class="card-body" style="padding:26px 22px">
        <div style="text-align:center;margin-bottom:20px">
          <span class="ref" style="display:inline-block;margin-bottom:10px">${esc(ref)}</span>
          <h1 style="font-size:21px;margin:0 0 6px">How was our support?</h1>
          <p>Handled by <strong>${esc(technicianName({ name: ticket.technician_name }))}</strong> · ${esc(business)}</p>
        </div>
        <form method="post" action="/csat/${esc(ticket.id)}/${esc(ticket.csat_token)}" style="max-width:440px;margin:0 auto">
          <label for="comment">Add a short comment</label>
          <textarea id="comment" name="comment" rows="3" maxlength="600" placeholder="Share a quick note about the service you received"></textarea>
          <div class="actions" style="grid-template-columns:1fr 1fr;margin-top:16px">
            <button class="btn done" type="submit" name="rating" value="good">👍 Good</button>
            <button class="btn working" type="submit" name="rating" value="bad">👎 Needs work</button>
          </div>
        </form>
      </div></div>`;
  return baseShell({ tenant, color, title: 'Rate support', bodyHtml, error });
}
