import { layout, authLayout, escapeHtml, badge, fmtDate, fmtAgo, flashFromQuery } from './layout.js';
import { MESSAGE_TYPES, MESSAGE_TYPE_KEYS } from '../messages/types.js';
import { displayPhone, maskPhone } from '../phone.js';
import { config } from '../config.js';
import { SLA_OPTIONS, formatDuration, formatWhen } from '../tickets/notify.js';

function copyButton(value, label = 'Copy') {
  return `<button type="button" class="btn btn-ghost btn-sm" data-copy="${escapeHtml(value)}" data-label="${escapeHtml(label)}">${escapeHtml(label)}</button>`;
}

function safeHost(url) {
  try {
    return new URL(url).host;
  } catch {
    return String(url || '');
  }
}

export function loginPage({ error, next = '', email = '', info = '' }) {
  return authLayout({
    title: 'Sign in',
    body: `
      <span class="auth-badge"><span class="dot"></span> Secure sign in</span>
      <h1>Welcome back</h1>
      <p class="card-sub">Sign in to manage WhatsApp sessions, API keys and message delivery.</p>
      ${info ? `<div class="alert alert-ok">${escapeHtml(info)}</div>` : ''}
      ${error ? `<div class="alert alert-bad">${escapeHtml(error)}</div>` : ''}
      <form method="post" action="/login">
        <input type="hidden" name="next" value="${escapeHtml(next)}" />
        <div class="field"><label for="email">Work email</label><input class="input" id="email" name="email" type="email" value="${escapeHtml(email)}" autocomplete="email" placeholder="you@company.com" required autofocus /></div>
        <div class="field">
          <label for="password">Password</label>
          <div class="input-group">
            <input class="input" id="password" name="password" type="password" autocomplete="current-password" placeholder="Enter your password" required />
            <button class="input-toggle" type="button" data-password-toggle="password" aria-pressed="false">Show</button>
          </div>
        </div>
        <button class="btn btn-block" type="submit">Sign in to console</button>
      </form>
      <div class="auth-switch" style="margin-top:12px"><a href="/forgot-password">Forgot your password?</a></div>
      <div class="auth-switch">New to ${escapeHtml('Whizpoint')}? <a href="/register">Create an account</a></div>
      <div class="rowline" style="margin-top:14px;font-size:11.5px"><span>Protected workspace</span><span>Encrypted sessions · API keys hashed</span></div>
    `,
  });
}

export function forgotPasswordPage({ error = '', info = '', email = '' }) {
  return authLayout({
    title: 'Reset password',
    body: `
      <span class="auth-badge"><span class="dot"></span> Account recovery</span>
      <h1>Reset your password</h1>
      <p class="card-sub">Enter your account email. If it exists, a secure reset link will be emailed to you (when email delivery is configured). You can also ask an administrator for a reset link from Team &amp; Users.</p>
      ${info ? `<div class="alert alert-ok">${escapeHtml(info)}</div>` : ''}
      ${error ? `<div class="alert alert-bad">${escapeHtml(error)}</div>` : ''}
      <form method="post" action="/forgot-password">
        <div class="field"><label for="email">Work email</label><input class="input" id="email" name="email" type="email" autocomplete="email" placeholder="you@company.com" value="${escapeHtml(email)}" required /></div>
        <button class="btn btn-block" type="submit">Send reset link</button>
      </form>
      <div class="auth-switch"><a href="/login">Back to sign in</a></div>
    `,
  });
}

export function resetPasswordPage({ error = '', token = '', email = '' }) {
  return authLayout({
    title: 'Set new password',
    body: `
      <span class="auth-badge"><span class="dot"></span> Account recovery</span>
      <h1>Choose a new password</h1>
      <p class="card-sub">Set a new password for <strong>${escapeHtml(email || 'your account')}</strong>.</p>
      ${error ? `<div class="alert alert-bad">${escapeHtml(error)}</div>` : ''}
      <form method="post" action="/reset-password">
        <input type="hidden" name="token" value="${escapeHtml(token)}" />
        <div class="field"><label for="password">New password</label><input class="input" id="password" name="password" type="password" autocomplete="new-password" minlength="10" placeholder="10+ characters" required /></div>
        <div class="field"><label for="confirm">Confirm password</label><input class="input" id="confirm" name="confirm" type="password" autocomplete="new-password" placeholder="Repeat password" required /></div>
        <button class="btn btn-block" type="submit">Update password</button>
      </form>
      <div class="auth-switch"><a href="/login">Back to sign in</a></div>
    `,
  });
}

export function registerPage({ error, values = {} }) {
  return authLayout({
    title: 'Create account',
    eyebrow: 'Start in minutes',
    body: `
      <span class="auth-badge"><span class="dot"></span> Create your workspace</span>
      <h1>Set up your messaging console</h1>
      <p class="card-sub">One account per business. Link a WhatsApp number after signing up, then create your first API key.</p>
      ${error ? `<div class="alert alert-bad">${escapeHtml(error)}</div>` : ''}
      <form method="post" action="/register">
        <div class="field"><label for="org">Business name</label><input class="input" id="org" name="org" value="${escapeHtml(values.org || '')}" placeholder="Acme Networks" required autofocus /></div>
        <div class="field"><label for="email">Work email</label><input class="input" id="email" name="email" type="email" value="${escapeHtml(values.email || '')}" autocomplete="email" placeholder="you@company.com" required /></div>
        <div class="form-row">
          <div class="field">
            <label for="password">Password</label>
            <div class="input-group">
              <input class="input" id="password" name="password" type="password" autocomplete="new-password" minlength="10" placeholder="10+ characters" required />
              <button class="input-toggle" type="button" data-password-toggle="password" aria-pressed="false">Show</button>
            </div>
          </div>
          <div class="field">
            <label for="confirm">Confirm password</label>
            <div class="input-group">
              <input class="input" id="confirm" name="confirm" type="password" autocomplete="new-password" placeholder="Repeat password" required />
              <button class="input-toggle" type="button" data-password-toggle="confirm" aria-pressed="false">Show</button>
            </div>
          </div>
        </div>
        <div class="hint" style="margin:-6px 0 14px">Use at least 10 characters. A password manager is strongly recommended.</div>
        <button class="btn btn-block" type="submit">Create account</button>
      </form>
      <div class="auth-switch">Already registered? <a href="/login">Sign in</a></div>
      <div class="rowline" style="margin-top:14px;font-size:11.5px"><span>No card required</span><span>Verify on the test number before going live</span></div>
    `,
  });
}

function alertCard(alerts) {
  if (!alerts.length) return '';
  return `<div class="stack" style="margin-bottom:16px">${alerts
    .map(
      (alert) =>
        `<div class="alert alert-${alert.tone || 'info'}" style="margin:0">${escapeHtml(alert.text)}${
          alert.href ? ` <a href="${alert.href}">${escapeHtml(alert.linkLabel || 'Open')}</a>` : ''
        }</div>`,
    )
    .join('')}</div>`;
}

export function overviewPage({ user, stats, alerts, sessions, apiKeys, query }) {
  const session = sessions[0];
  const kpiIcons = {
    socket:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="2.5" width="12" height="19" rx="3"/><path d="M10 5.5h4"/><circle cx="12" cy="17.5" r="1"/></svg>',
    number:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 3h10a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z"/><path d="M9 7h6M9 11h6M9 15h3"/></svg>',
    messages:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8 8 0 0 1-8 8H7l-4 3v-6a8 8 0 0 1 8-13h2a8 8 0 0 1 8 8Z"/><path d="M8.5 11h7M8.5 14.5h4"/></svg>',
    queue:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h16M4 12h10M4 18h7"/><path d="m17 15 2 2 3-3"/></svg>',
  };
  const kpi = (label, value, foot, iconName = 'socket', tone = '') => `
    <div class="card kpi">
      <div class="kpi-head"><span class="kpi-label">${escapeHtml(label)}</span><span class="kpi-chip ${tone}" aria-hidden="true">${kpiIcons[iconName]}</span></div>
      <span class="kpi-value">${value}</span>
      <span class="kpi-foot">${foot || ''}</span>
    </div>`;

  const setup = [];
  if (!sessions.length) setup.push('Link a WhatsApp number in the <a href="/linker">Session Linker</a>.');
  else if (!sessions.some((item) => item.status === 'online')) setup.push('Your session is not online. Open <a href="/dashboard/session">WhatsApp Session</a>.');
  if (!apiKeys.length) setup.push('Create your first <a href="/dashboard/api-keys">API key</a>.');
  if (apiKeys.length && !apiKeys.some((key) => key.webhook_url)) setup.push('Add a webhook URL to receive Pay Now and delivery events.');

  return layout({
    title: 'Overview',
    user,
    active: 'overview',
    body: `
      ${flashFromQuery(query)}
      ${alertCard(alerts)}
      <div class="grid grid-4">
        ${kpi('WhatsApp socket', sessions.length ? badge(session.status) : badge('unclaimed'), session ? escapeHtml(displayPhone(session.phone) || 'Number not confirmed') : 'No session linked', 'socket')}
        ${kpi('Connected number', session ? escapeHtml(displayPhone(session.phone) || '—') : '—', session ? `Session <span class="mono">whizpoint!${escapeHtml(session.id)}</span>` : 'Link a number to begin', 'number', 'gold')}
        ${kpi('Messages · 24h', String(stats.messages.total), `${escapeHtml(String(stats.messages.sent))} sent · ${escapeHtml(String(stats.messages.failed))} failed`, 'messages')}
        ${kpi('Queue', String(stats.messages.queued), `${escapeHtml(String(stats.messages.delivered))} delivered · ${escapeHtml(String(stats.buttonEvents))} button events`, 'queue', 'gold')}
      </div>

      <div class="grid grid-1-2" style="margin-top:18px">
        <div class="card card-tint">
          <div class="card-topline"><h2>Set-up checklist</h2><span class="badge ${setup.length ? 'badge-warn' : 'badge-ok'}"><span class="dot"></span>${setup.length ? `${setup.length} step${setup.length === 1 ? '' : 's'} left` : 'Live'}</span></div>
          <p class="card-sub">Complete these to go live.</p>
          ${setup.length ? `<div class="stack">${setup.map((item) => `<div class="alert alert-warn" style="margin:0">${item}</div>`).join('')}</div>` : `<div class="alert alert-ok" style="margin:0">Everything is configured. Your messaging API is ready.</div>`}
          <div class="section-title">Quick actions</div>
          <div class="btn-row">
            <a class="btn btn-ghost btn-sm" href="/linker">Link a number</a>
            <a class="btn btn-ghost btn-sm" href="/dashboard/api-keys">Create API key</a>
            <a class="btn btn-ghost btn-sm" href="/docs">Integration docs</a>
            <a class="btn btn-ghost btn-sm" href="/dashboard/messages">Message log</a>
          </div>
          <div class="section-title">Environment</div>
          <div class="rowline"><span>Send tests to</span><span class="mono">${escapeHtml(config.testNumber)}</span></div>
          <div class="rowline"><span>API base URL</span><span class="mono">${escapeHtml(config.publicUrl)}</span></div>
        </div>
        <div class="card">
          <div class="split"><div><h2>Recent messages</h2><p class="card-sub" style="margin:0">Latest outbound requests across your API keys.</p></div><a class="btn btn-ghost btn-sm" href="/dashboard/messages">View all</a></div>
          ${
            stats.recent.length
              ? `<div class="table-wrap" style="margin-top:14px"><table><thead><tr><th>Created</th><th>To</th><th>Type</th><th>Reference</th><th>Status</th><th></th></tr></thead><tbody>${stats.recent
                  .map(
                    (row) => `<tr>
                      <td class="nowrap">${escapeHtml(fmtDate(row.created_at, user.tenant.timezone))}</td>
                      <td class="mono">${escapeHtml(displayPhone(row.to_phone))}</td>
                      <td>${escapeHtml(MESSAGE_TYPES[row.type]?.label || row.type)}</td>
                      <td class="mono">${escapeHtml(row.caller_reference || '—')}</td>
                      <td>${badge(row.status)}</td>
                      <td class="right"><a class="btn btn-ghost btn-sm" href="/dashboard/messages/${escapeHtml(row.id)}">View</a></td>
                    </tr>`,
                  )
                  .join('')}</tbody></table></div>`
              : `<div class="empty" style="margin-top:10px"><strong>No messages yet</strong>Send your first request from the <a href="/docs">integration docs</a> and it will appear here.</div>`
          }
        </div>
      </div>
    `,
  });
}

export function sessionPage({ user, sessions, events, groups = [], groupSettings = {}, query, workerEnabled }) {
  const eventRows = events.length
    ? events
        .map(
          (event) => `<tr>
            <td class="nowrap">${escapeHtml(fmtDate(event.created_at, user.tenant.timezone))}</td>
            <td><span class="mono">${escapeHtml(event.type)}</span></td>
            <td class="dim mono">${escapeHtml(event.detail || '')}</td>
          </tr>`,
        )
        .join('')
    : `<tr><td colspan="3"><div class="empty">No session events yet.</div></td></tr>`;

  const sessionCards = sessions.length
    ? sessions
        .map((session) => {
          const key = `whizpoint!${session.id}`;
          const canRestart = session.status !== 'revoked';
          const lastEvent = events.find((event) => event.session_id === session.id);
          return `<div class="card" style="margin-bottom:14px">
            <div class="split">
              <div>
                <h2 style="margin-bottom:6px">${escapeHtml(displayPhone(session.phone) || 'Linked number')}</h2>
                <div class="btn-row">
                  ${badge(session.status)}
                  <span class="mono dim">${escapeHtml(key)}</span>
                  ${copyButton(key, 'Copy key')}
                </div>
                <p class="card-sub" style="margin-top:8px">Claimed ${escapeHtml(fmtDate(session.claimed_at, user.tenant.timezone))} · Last seen ${escapeHtml(fmtAgo(session.last_seen_at))}</p>
              </div>
              <div class="btn-row no-print">
                ${canRestart ? `<form method="post" action="/dashboard/session/${escapeHtml(session.id)}/restart"><button class="btn btn-ghost btn-sm" type="submit">Restart</button></form>` : ''}
                ${session.status !== 'revoked' ? `<form method="post" action="/dashboard/session/${escapeHtml(session.id)}/unlink" data-confirm="Unlink this WhatsApp number? You will need to pair it again." data-confirm-label="Unlink" data-confirm-danger="1"><button class="btn btn-danger btn-sm" type="submit">Unlink</button></form>` : ''}
              </div>
            </div>
            <div class="grid grid-3" style="margin-top:12px">
              <div class="mini-card">
                <span class="kpi-label">Signal key sync</span>
                <p style="margin:6px 0 0">${
                  session.status === 'online'
                    ? `<span class="badge badge-ok"><span class="dot"></span>Persisting</span>`
                    : `<span class="badge badge-muted"><span class="dot"></span>Idle</span>`
                }</p>
                <div class="kpi-foot">Last bundle write ${escapeHtml(fmtAgo(session.updated_at))}</div>
              </div>
              <div class="mini-card">
                <span class="kpi-label">Session status</span>
                <p style="margin:6px 0 0">${badge(session.status)}</p>
                <div class="kpi-foot">Worker ${workerEnabled ? 'enabled' : 'disabled'}</div>
              </div>
              <div class="mini-card">
                <span class="kpi-label">Last connection event</span>
                <p style="margin:6px 0 0" class="mono">${escapeHtml(lastEvent ? lastEvent.type : '—')}</p>
                <div class="kpi-foot">${escapeHtml(lastEvent ? fmtAgo(lastEvent.created_at) : 'No events')}</div>
              </div>
            </div>
            ${session.last_error ? `<div class="alert alert-bad" style="margin-top:12px;margin-bottom:0">${escapeHtml(session.last_error)}</div>` : ''}
          </div>`;
        })
        .join('')
    : `<div class="card"><div class="empty">No WhatsApp number linked yet. <a href="/linker">Open the Session Linker</a> to pair one.</div></div>`;

  const sessionOptions = sessions
    .filter((session) => session.status !== 'revoked')
    .map(
      (session) =>
        `<option value="${escapeHtml(session.id)}"${
          session.id === groupSettings.support_group_session_id ? ' selected' : ''
        }>${escapeHtml(displayPhone(session.phone) || session.id)} (${escapeHtml(session.status)})</option>`,
    )
    .join('');
  const groupOptions = groups.length
    ? groups
        .map((group) => {
          const session = sessions.find((item) => item.id === group.session_id);
          const label = `${group.subject}${group.participant_count ? ` · ${group.participant_count} members` : ''}${
            session ? ` · ${displayPhone(session.phone) || session.id}` : ''
          }`;
          return `<option value="${escapeHtml(group.jid)}" data-session="${escapeHtml(group.session_id)}"${
            group.jid === groupSettings.support_group_jid ? ' selected' : ''
          }>${escapeHtml(label)}</option>`;
        })
        .join('')
    : `<option value="">No groups pulled yet</option>`;

  const groupCard = `
    <div class="card" style="margin-top:16px">
      <div class="split">
        <div>
          <h2>Support WhatsApp group</h2>
          <p class="card-sub">Pull the groups your linked WhatsApp number belongs to, then choose where new support tickets and technician assignments are posted.</p>
        </div>
        <div class="btn-row no-print">
          <form method="post" action="/dashboard/session/groups/refresh">
            ${sessionOptions ? `<input type="hidden" name="session_id" value="${escapeHtml(groupSettings.support_group_session_id || sessions.find((s) => s.status === 'online')?.id || '')}" />` : ''}
            <button class="btn btn-ghost btn-sm" type="submit">Pull groups</button>
          </form>
        </div>
      </div>
      <div class="alert alert-info" style="margin-top:10px">
        ${
          groupSettings.support_group_jid
            ? `Selected group: <strong>${escapeHtml(groupSettings.support_group_name || groupSettings.support_group_jid)}</strong>`
            : 'No group selected — ticket notifications to WhatsApp are off.'
        }
      </div>
      ${
        sessionOptions
          ? `<form method="post" action="/dashboard/session/group/select">
              <div class="grid grid-2">
                <div class="field"><label for="group_session">Linked WhatsApp number</label>
                  <select class="input" id="group_session" name="session_id" data-group-session-select>${sessionOptions}</select>
                </div>
                <div class="field"><label for="group_jid">WhatsApp group</label>
                  <select class="input" id="group_jid" name="group_jid" data-group-select>${groupOptions}</select>
                </div>
              </div>
              <div class="btn-row" style="flex-wrap:wrap;gap:14px;margin:6px 0 14px">
                <label><input type="checkbox" name="group_ticket_notify" value="1"${
                  Number(groupSettings.group_ticket_notify) !== 0 ? ' checked' : ''
                } /> Post new tickets to group</label>
                <label><input type="checkbox" name="group_assign_notify" value="1"${
                  Number(groupSettings.group_assign_notify) !== 0 ? ' checked' : ''
                } /> Post assignments &amp; due times to group</label>
                <label><input type="checkbox" name="ticket_reveal_technician" value="1"${
                  Number(groupSettings.ticket_reveal_technician) !== 0 ? ' checked' : ''
                } /> Show technician name to customer</label>
              </div>
              <div class="btn-row">
                <button class="btn" type="submit">Save group</button>
                <button class="btn btn-ghost" type="submit" name="clear" value="1">Disable group notifications</button>
              </div>
            </form>
            <script>
              (function () {
                var sessionSelect = document.querySelector('[data-group-session-select]');
                var groupSelect = document.querySelector('[data-group-select]');
                if (!sessionSelect || !groupSelect) return;
                var all = Array.prototype.slice.call(groupSelect.options);
                function sync() {
                  var match = false;
                  all.forEach(function (option) {
                    var show = !option.dataset.session || option.dataset.session === sessionSelect.value;
                    option.hidden = !show;
                    if (show && !match) { groupSelect.value = option.value; match = true; }
                  });
                }
                sessionSelect.addEventListener('change', sync);
                sync();
              })();
            </script>`
          : `<p class="dim">Link and claim a WhatsApp session first, then pull your groups.</p>`
      }
    </div>`;

  return layout({
    title: 'WhatsApp Management',
    user,
    active: 'session',
    body: `
      ${flashFromQuery(query)}
      <div class="grid grid-2">
        <div class="card">
          <h2>Claim a session</h2>
          <p class="card-sub">Paste the session key produced by the Session Linker. The key is formatted <span class="mono">whizpoint!&lt;id&gt;</span>.</p>
          <form method="post" action="/dashboard/session/claim">
            <div class="field"><label for="session_key">Session key</label><input class="input mono" id="session_key" name="session_key" placeholder="whizpoint!abc123def456" required /></div>
            <button class="btn" type="submit">Claim session</button>
          </form>
          <div class="alert alert-warn" style="margin-top:14px;margin-bottom:0">Never paste a session key from an untrusted chat, message forward or website. Keys are credentials.</div>
        </div>
        <div class="card">
          <h2>How sessions work</h2>
          <ul style="margin:0;padding-left:18px;color:var(--muted);font-size:12.5px;line-height:1.8">
            <li>Pairing happens in the isolated <a href="/linker">Session Linker</a> — never in the production worker.</li>
            <li>The same key can be claimed once.</li>
            <li>Reconnects after network drops and WhatsApp stream restarts are automatic.</li>
            <li>A phone logout (401) stops retries; pair again to recover.</li>
            <li>A replacement conflict (440) means another instance is using the same session.</li>
          </ul>
        </div>
      </div>

      ${groupCard}

      <div class="section-title">Linked sessions</div>
      ${sessionCards}

      <div class="card" style="margin-top:16px">
        <h2>Connection event log</h2>
        <p class="card-sub">Hydration, reconnects, conflicts, logouts and operator actions.</p>
        <div class="table-wrap"><table><thead><tr><th>Time</th><th>Event</th><th>Detail</th></tr></thead><tbody>${eventRows}</tbody></table></div>
      </div>
    `,
  });
}

export function apiKeysPage({ user, keys, sessions, reveal, query }) {
  const sessionOptions = sessions
    .filter((session) => session.status !== 'revoked')
    .map(
      (session) =>
        `<option value="${escapeHtml(session.id)}">${escapeHtml(displayPhone(session.phone) || session.id)} — ${escapeHtml(session.status)}</option>`,
    )
    .join('');

  const revealHtml = reveal
    ? `<div class="card" style="border-color:rgba(52,211,153,.45);margin-bottom:16px">
        <h2>API key created</h2>
        <p class="card-sub">Copy these now. The full key and webhook secret are shown only once.</p>
        <div class="field"><label>API key</label><div class="code">${escapeHtml(reveal.key)}</div><div style="margin-top:8px">${copyButton(reveal.key, 'Copy API key')}</div></div>
        ${
          reveal.secret
            ? `<div class="field"><label>Webhook secret</label><div class="code">${escapeHtml(reveal.secret)}</div><div style="margin-top:8px">${copyButton(reveal.secret, 'Copy secret')}</div></div>`
            : ''
        }
        <div class="card" style="margin:12px 0;background:#f8fafc">
          <div class="eyebrow">Automatic event inbox (no callback URL needed)</div>
          <p class="muted" style="margin:6px 0 8px">This key already has a permanent inbox. Your system can poll it with the same API key to receive <strong>Pay Now clicks</strong>, <strong>delivery</strong> and <strong>payment</strong> events &mdash; no webhook/callback URL setup required.</p>
          <div class="copy-field"><input class="input mono" readonly value="${escapeHtml(`${config.publicUrl}/api/v1/events?unread=1`)}" /><span class="copy-suffix">${copyButton(`${config.publicUrl}/api/v1/events?unread=1`, 'Copy inbox URL')}</span></div>
          <div class="hint" style="margin-top:8px">Read: <code>GET /api/v1/events?unread=1</code> with header <code>X-API-Key</code>. Acknowledge: <code>POST /api/v1/events/ack</code> body <code>{"ids":["..."]}</code>.</div>
        </div>
        <div class="alert alert-warn" style="margin-bottom:0">Store the key in your server environment variables. Never place it in browser JavaScript or share it in WhatsApp.</div>
      </div>`
    : '';

  const rows = keys.length
    ? keys
        .map((key) => {
          let types = [];
          try {
            types = JSON.parse(key.allowed_types || '[]');
          } catch {
            types = [];
          }
          const session = sessions.find((item) => item.id === key.session_id);
          return `<tr>
            <td><strong>${escapeHtml(key.name)}</strong><div class="mono dim">${escapeHtml(key.key_prefix)}••••</div></td>
            <td>${badge(key.status)}</td>
            <td>${session ? `${escapeHtml(displayPhone(session.phone) || session.id)}<div class="dim">${badge(session.status)}</div>` : '<span class="dim">Not bound</span>'}</td>
            <td>${key.webhook_url ? `<span class="mono">${escapeHtml(safeHost(key.webhook_url))}</span>` : '<span class="dim">None</span>'}</td>
            <td>${escapeHtml(String(types.length))} types</td>
            <td class="nowrap">${escapeHtml(key.last_used_at ? fmtAgo(key.last_used_at) : 'never')}</td>
            <td class="right">
              <details>
                <summary class="btn btn-ghost btn-sm" style="display:inline-flex;padding:6px 10px">Manage</summary>
                <form method="post" action="/dashboard/api-keys/${escapeHtml(key.id)}/update" style="min-width:280px;text-align:left">
                  <div class="field"><label>Name</label><input class="input" name="name" value="${escapeHtml(key.name)}" required /></div>
                  <div class="field"><label>WhatsApp session</label><select name="session_id"><option value="">— Not bound —</option>${sessionOptions.replace(
                    `value="${escapeHtml(key.session_id || '')}"`,
                    `value="${escapeHtml(key.session_id || '')}" selected`,
                  )}</select></div>
                  <div class="field"><label>Webhook URL</label><input class="input" name="webhook_url" value="${escapeHtml(key.webhook_url || '')}" placeholder="https://your-site.com/whizpoint-webhook" /></div>
                  <div class="field"><label>Allowed message types</label><div class="checkbox-grid">${MESSAGE_TYPE_KEYS.map(
                    (type) =>
                      `<label class="check"><input type="checkbox" name="types" value="${type}" ${types.includes(type) ? 'checked' : ''}/> ${escapeHtml(MESSAGE_TYPES[type].label)}</label>`,
                  ).join('')}</div></div>
                  <div class="field"><label>Rate limit / minute</label><input class="input" name="rate_limit" type="number" min="10" max="6000" value="${escapeHtml(String(key.rate_limit_per_min || config.rateLimitPerMinute))}" /></div>
                  <div class="btn-row">
                    <button class="btn btn-sm" type="submit">Save changes</button>
                    ${key.status === 'active' ? `<button class="btn btn-danger btn-sm" type="submit" formaction="/dashboard/api-keys/${escapeHtml(key.id)}/revoke" data-confirm="Revoke this API key? Requests using it will stop immediately." data-confirm-label="Revoke" data-confirm-danger="1">Revoke</button>` : ''}
                  </div>
                </form>
              </details>
            </td>
          </tr>`;
        })
        .join('')
    : `<tr><td colspan="7"><div class="empty">No API keys yet. Create one above.</div></td></tr>`;

  return layout({
    title: 'API Keys',
    user,
    active: 'keys',
    body: `
      ${flashFromQuery(query)}
      ${revealHtml}
      <div class="grid grid-2">
        <div class="card">
          <h2>Create API key</h2>
          <p class="card-sub">Each key belongs to one account, binds to one WhatsApp session and can restrict message types.</p>
          <form method="post" action="/dashboard/api-keys">
            <div class="field"><label for="name">Key name</label><input class="input" id="name" name="name" placeholder="Billing system" required /></div>
            <div class="field"><label for="session_id">WhatsApp session</label>
              <select id="session_id" name="session_id"><option value="">— Bind later —</option>${sessionOptions}</select>
              <div class="hint">A key cannot send until it is bound to an online session.</div>
            </div>
            <div class="field"><label for="webhook_url">Webhook URL (optional, for advanced push)</label><input class="input" id="webhook_url" name="webhook_url" placeholder="https://your-site.com/whizpoint-webhook" /><div class="hint">Optional. Leave blank to use the automatic event inbox (no setup) &mdash; your system can poll <code>GET /api/v1/events?unread=1</code> with the same API key. If you add a URL, Whizpoint also pushes events to it in real time.</div></div>
            <div class="field"><label>Allowed message types</label><div class="checkbox-grid">${MESSAGE_TYPE_KEYS.map(
              (type) => `<label class="check"><input type="checkbox" name="types" value="${type}" checked /> ${escapeHtml(MESSAGE_TYPES[type].label)}</label>`,
            ).join('')}</div></div>
            <div class="field"><label for="rate_limit">Rate limit per minute</label><input class="input" id="rate_limit" name="rate_limit" type="number" min="10" max="6000" value="${config.rateLimitPerMinute}" /></div>
            <button class="btn" type="submit">Create key</button>
          </form>
        </div>
        <div class="card">
          <h2>Security</h2>
          <p class="card-sub">How keys are handled.</p>
          <div class="stack">
            <div class="alert alert-info" style="margin:0">Keys are stored as one-way hashes. We can never show an existing key again.</div>
            <div class="rowline"><span>Transmission</span><span>HTTPS only</span></div>
            <div class="rowline"><span>Rate limiting</span><span>Per key, per minute</span></div>
            <div class="rowline"><span>Webhook signing</span><span>HMAC-SHA256 + shared secret</span></div>
            <div class="rowline"><span>Key rotation</span><span>Create new, revoke old</span></div>
          </div>
          <div class="alert alert-warn" style="margin-top:14px;margin-bottom:0">Keep keys on your server. Browser-side keys can be copied by anyone who opens developer tools.</div>
        </div>
      </div>

      <div class="section-title">Your API keys</div>
      <div class="card"><div class="table-wrap"><table><thead><tr><th>Key</th><th>Status</th><th>Session</th><th>Webhook</th><th>Types</th><th>Last used</th><th></th></tr></thead><tbody>${rows}</tbody></table></div></div>
    `,
  });
}

export function templatesPage({ user, overrides, query }) {
  const placeholderList = [
    'customer_name',
    'amount',
    'invoice_ref',
    'due_date',
    'account_ref',
    'package',
    'pay_link',
    'receipt_number',
    'payment_date',
    'service_status',
    'expiry_date',
    'valid_until',
    'reason',
    'business_name',
    'support_url',
    'channel_url',
  ];

  const typeCards = MESSAGE_TYPE_KEYS.map((type) => {
    const meta = MESSAGE_TYPES[type];
    const value = overrides[type] || '';
    return `<div class="card">
      <div class="split">
        <div><h2>${escapeHtml(meta.label)}</h2><p class="card-sub" style="margin:0">${escapeHtml(meta.summary)}</p></div>
        ${badge(type === 'receipt' ? 'delivered' : 'queued', type)}
      </div>
      <div class="pill-list" style="margin:10px 0 12px">
        ${meta.required.map((field) => `<span class="pill">required: ${escapeHtml(field)}</span>`).join('')}
        ${meta.recommends.map((field) => `<span class="pill">optional: ${escapeHtml(field)}</span>`).join('')}
      </div>
      <form method="post" action="/dashboard/templates">
        <input type="hidden" name="type" value="${escapeHtml(type)}" />
        <div class="field">
          <label for="body_${type}">Message body${type === 'custom' ? ' (not used — custom text comes from the API request)' : ''}</label>
          <textarea id="body_${type}" name="body" placeholder="Leave empty to use the built-in ${escapeHtml(meta.label)} layout" ${type === 'custom' ? 'disabled' : ''}>${escapeHtml(value)}</textarea>
          <div class="hint">Use placeholders such as <span class="mono">{{customer_name}}</span> and <span class="mono">{{amount}}</span>. Buttons are added automatically.</div>
        </div>
        <button class="btn btn-ghost btn-sm" type="submit" ${type === 'custom' ? 'disabled' : ''}>Save template</button>
      </form>
    </div>`;
  }).join('');

  return layout({
    title: 'Message Types',
    user,
    active: 'templates',
    body: `
      ${flashFromQuery(query)}
      <div class="card" style="margin-bottom:16px">
        <h2>How WhatsApp buttons are chosen</h2>
        <p class="card-sub">The message type from your API request selects the layout and action set. Whizpoint never invents a receipt or adds a payment button without the matching type.</p>
        <div class="table-wrap"><table>
          <thead><tr><th>Message type</th><th>Actions</th><th>Plain-text fallback</th></tr></thead>
          <tbody>
            <tr><td>Invoice / Expiry / Suspended</td><td>Pay Now + Support/Channel + Copy Reference (up to 3 CTA buttons)</td><td>PAY &lt;invoice_ref&gt; · payment link · support link</td></tr>
            <tr><td>Receipt</td><td>Copy Receipt No., Support, View Channel</td><td>Receipt number, amount, invoice, support link</td></tr>
            <tr><td>Restored / Welcome / Custom</td><td>Support, View Channel</td><td>Support and channel links</td></tr>
          </tbody>
        </table></div>
        <div class="alert alert-info" style="margin-top:14px;margin-bottom:0">Each document is one message: the branded image, the full text and up to three call-to-action buttons together. Pay Now opens the secure M-Pesa page in one tap, the customer confirms the prompt on their phone, and the receipt arrives back in WhatsApp.</div>
      </div>

      <div class="card" style="margin-bottom:16px">
        <h2>Available placeholders</h2>
        <div class="pill-list">${placeholderList.map((item) => `<span class="pill mono">{{${escapeHtml(item)}}}</span>`).join('')}</div>
      </div>

      <div class="grid grid-2">${typeCards}</div>
    `,
  });
}

export function settingsPage({ user, query, payment = {}, supportPageUrl = '', emailStatus = {} }) {
  const t = user.tenant || {};
  const pay = {
    enabled: Boolean(payment.enabled),
    environment: payment.environment || 'sandbox',
    transaction_type: payment.transaction_type || 'paybill',
    shortcode: payment.shortcode || '',
    till_number: payment.till_number || '',
    has_consumer_key: Boolean(payment.has_consumer_key),
    has_consumer_secret: Boolean(payment.has_consumer_secret),
    has_passkey: Boolean(payment.has_passkey),
    callback_url: payment.callback_url || '',
  };
  const secretPlaceholder = (flag, empty) => (flag ? 'Configured — leave blank to keep' : empty);

  return layout({
    title: 'Settings',
    user,
    active: 'settings',
    body: `
      ${flashFromQuery(query)}
      <div class="split" style="margin-bottom:16px">
        <div>
          <h2 style="margin:0">Settings</h2>
          <p class="muted" style="margin:4px 0 0">Business branding, documents and the M-Pesa payment rail used by Pay Now.</p>
        </div>
        ${pay.enabled ? badge('online', 'M-Pesa enabled') : badge('degraded', 'M-Pesa not enabled')}
      </div>

      <div class="grid grid-2">
        <div class="card">
          <h2>Business profile</h2>
          <p class="card-sub">Used in message footers, WhatsApp buttons and on the branded image statements.</p>
          <form method="post" action="/dashboard/settings">
            <div class="field"><label for="business_name">Business name</label><input class="input" id="business_name" name="business_name" value="${escapeHtml(t.businessName || '')}" required /></div>
            <div class="grid grid-2">
              <div class="field"><label for="website">Website</label><input class="input" id="website" name="website" type="url" value="${escapeHtml(t.website || '')}" placeholder="https://your-site.com" /></div>
              <div class="field"><label for="email">Contact email</label><input class="input" id="email" name="email" type="email" value="${escapeHtml(t.email || '')}" placeholder="support@your-site.com" /></div>
            </div>
            <div class="grid grid-2">
              <div class="field"><label for="phone">Contact phone</label><input class="input" id="phone" name="phone" value="${escapeHtml(t.phone || '')}" placeholder="+254 7XX XXX XXX" /></div>
              <div class="field"><label for="accent_color">Brand colour</label><input class="input" id="accent_color" name="accent_color" type="color" value="${escapeHtml(t.accentColor || '#1d4ed8')}" style="padding:4px;height:42px" /></div>
            </div>
            <div class="field"><label for="address">Address line</label><input class="input" id="address" name="address" value="${escapeHtml(t.address || '')}" placeholder="Nairobi, Kenya" /></div>
            <div class="field"><label for="support_url">Support URL</label><input class="input" id="support_url" name="support_url" value="${escapeHtml(t.supportUrl || '')}" placeholder="https://your-site.com/support" /><div class="hint">Used for the Support button. Must be HTTPS.</div></div>
            <div class="field"><label for="channel_url">WhatsApp Channel URL</label><input class="input" id="channel_url" name="channel_url" value="${escapeHtml(t.channelUrl || '')}" placeholder="https://whatsapp.com/channel/..." /><div class="hint">Optional. Used for the View Channel button.</div></div>
            <div class="field"><label for="timezone">Timezone</label><select id="timezone" name="timezone">
              ${['Africa/Nairobi', 'Africa/Kampala', 'Africa/Dar_es_Salaam', 'Africa/Kigali', 'UTC']
                .map(
                  (zone) =>
                    `<option value="${zone}" ${t.timezone === zone ? 'selected' : ''}>${zone.replace('_', ' ')}</option>`,
                )
                .join('')}
            </select></div>
            <button class="btn" type="submit">Save profile</button>
          </form>
        </div>
        <div class="card">
          <h2>Integration details</h2>
          <p class="card-sub">Use these values in your server code.</p>
          <div class="rowline"><span>API base URL</span><span class="mono">${escapeHtml(config.publicUrl)}</span></div>
          <div class="rowline"><span>Send endpoint</span><span class="mono">POST /api/v1/messages</span></div>
          <div class="rowline"><span>Status endpoint</span><span class="mono">GET /api/v1/messages/:id</span></div>
          <div class="rowline"><span>Test number</span><span class="mono">${escapeHtml(config.testNumber)}</span></div>
          <div class="rowline"><span>Webhook events</span><span class="mono">pay_now_clicked · cancel_clicked · delivered</span></div>
          ${supportPageUrl ? `<div class="field" style="margin-top:14px"><label>Your public support page</label><div class="rowline" style="margin-top:0"><span class="mono" style="word-break:break-all">${escapeHtml(supportPageUrl)}</span>${copyButton(supportPageUrl, 'Copy link')}</div><div class="hint">Customers open this page from the Support button on your WhatsApp messages to raise a support ticket. Leave “Support URL” empty to use it, or set a custom URL to override. Tickets land in <a href="/dashboard/tickets">Support Tickets</a>.</div></div>` : ''}
          <div style="margin-top:12px"><a class="btn btn-ghost btn-sm" href="/docs">Open integration docs</a></div>
          <div class="alert alert-info" style="margin-top:16px;margin-bottom:0">Every invoice, receipt and notice is followed by a high-resolution branded image with your business name, contacts and colour.</div>
        </div>
      </div>

      <div class="card" style="margin-top:16px">
        <div class="split" style="align-items:flex-start">
          <div>
            <h2 style="margin:0">M-Pesa payments (Daraja STK push)</h2>
            <p class="card-sub" style="margin-top:4px">Let customers pay from the Pay Now button, or by replying PAY &lt;invoice_ref&gt; in WhatsApp. They confirm the M-Pesa number, approve the STK prompt, and the receipt returns automatically in WhatsApp.</p>
          </div>
          ${pay.enabled ? badge('online', 'Enabled') : badge('degraded', 'Disabled')}
        </div>
        <form method="post" action="/dashboard/settings/payments">
          <div class="field" style="display:flex;gap:10px;align-items:center">
            <input type="checkbox" id="pay_enabled" name="enabled" value="on" ${pay.enabled ? 'checked' : ''} />
            <label for="pay_enabled" style="margin:0">Enable M-Pesa STK push on invoice, reminder and suspension messages</label>
          </div>
          <div class="grid grid-2">
            <div class="field"><label for="environment">Daraja environment</label><select id="environment" name="environment">
              <option value="sandbox" ${pay.environment === 'sandbox' ? 'selected' : ''}>Sandbox (testing)</option>
              <option value="production" ${pay.environment === 'production' ? 'selected' : ''}>Production (live)</option>
            </select></div>
            <div class="field"><label for="transaction_type">Collection type</label><select id="transaction_type" name="transaction_type">
              <option value="paybill" ${pay.transaction_type === 'paybill' ? 'selected' : ''}>Paybill (CustomerPayBillOnline)</option>
              <option value="buygoods" ${pay.transaction_type === 'buygoods' ? 'selected' : ''}>Buy Goods / Till (CustomerBuyGoodsOnline)</option>
            </select><div class="hint">Paybill uses the Paybill number. Buy Goods uses two different numbers: the store/head-office shortcode and the till number.</div></div>
          </div>
          <div class="grid grid-2">
            <div class="field"><label for="shortcode" id="shortcode_label">Paybill / Store shortcode (BusinessShortCode)</label><input class="input" id="shortcode" name="shortcode" inputmode="numeric" value="${escapeHtml(pay.shortcode)}" placeholder="e.g. 174379" /><div class="hint" id="shortcode_hint">For Paybill this is the Paybill number. For Buy Goods this is the store / head-office number, not the till number.</div></div>
            <div class="field" id="till_field"><label for="till_number">Till number (PartyB)</label><input class="input" id="till_number" name="till_number" inputmode="numeric" value="${escapeHtml(pay.till_number || '')}" placeholder="e.g. 5023456" /><div class="hint">Buy Goods only. This is the till number that receives the money and must be different from the store shortcode.</div></div>
          </div>
          <div class="grid grid-2">
            <div class="field"><label for="consumer_key">Consumer key</label><input class="input" id="consumer_key" name="consumer_key" autocomplete="off" placeholder="${escapeHtml(secretPlaceholder(pay.has_consumer_key, 'Daraja consumer key'))}" /></div>
            <div class="field"><label for="consumer_secret">Consumer secret</label><input class="input" id="consumer_secret" name="consumer_secret" type="password" autocomplete="new-password" placeholder="${escapeHtml(secretPlaceholder(pay.has_consumer_secret, 'Daraja consumer secret'))}" /></div>
          </div>
          <div class="field"><label for="passkey">Lipa na M-Pesa passkey</label><input class="input" id="passkey" name="passkey" type="password" autocomplete="new-password" placeholder="${escapeHtml(secretPlaceholder(pay.has_passkey, 'Daraja passkey'))}" /><div class="hint">Credentials are encrypted with AES-256-GCM before they are stored.</div></div>
          <div class="field"><label for="callback_url">Callback URL</label><input class="input mono" id="callback_url" value="${escapeHtml(pay.callback_url || 'Save once to generate')}" readonly /><div class="hint">Generated automatically from your public URL. Give this to Safaricom only if the portal asks for it.</div></div>
          <div class="alert alert-info" style="margin-top:0">Pay Now opens the secure payment page in one tap, or the customer can reply <strong>PAY &lt;invoice_ref&gt;</strong> in WhatsApp and pay without leaving the chat: they send their M-Pesa number, approve the STK prompt, and the receipt is sent back in WhatsApp. No callback URL is forwarded to your billing system - your existing paybill/till detection keeps renewing accounts.</div>
          <button class="btn" type="submit">Save payment settings</button>
        </form>
        <script>
          (function () {
            var type = document.getElementById('transaction_type');
            var till = document.getElementById('till_field');
            var label = document.getElementById('shortcode_label');
            if (!type || !till || !label) return;
            function sync() {
              var buy = type.value === 'buygoods';
              till.style.display = buy ? '' : 'none';
              label.textContent = buy
                ? 'Store / head-office shortcode (BusinessShortCode)'
                : 'Paybill number (BusinessShortCode)';
            }
            type.addEventListener('change', sync);
            sync();
          })();
        </script>
      </div>

      <div class="card" style="margin-top:16px">
        <div class="split" style="align-items:flex-start">
          <div>
            <h2 style="margin:0">Email alerts (Brevo)</h2>
            <p class="card-sub" style="margin-top:4px">Disconnection, logout (401), conflict (440), recovery and new support ticket notifications sent via Brevo.</p>
          </div>
          ${emailStatus.configured ? badge('online', 'Configured') : badge('degraded', 'Not configured')}
        </div>
        <div class="rowline"><span>Sender address</span><span class="mono">${escapeHtml(emailStatus.fromEmail || 'Not set')}</span></div>
        <div class="rowline"><span>Alert override (ALERT_EMAIL)</span><span class="mono">${escapeHtml(emailStatus.alertEmail || 'Uses contact & owner email')}</span></div>
        <div class="rowline"><span>Disconnect grace delay</span><span class="mono">${escapeHtml(String(emailStatus.delaySeconds ?? 60))}s</span></div>
        <form method="post" action="/dashboard/settings/test-email" style="margin-top:14px;display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end">
          <div class="field" style="flex:1;min-width:220px;margin:0">
            <label for="test_email_to">Send test alert to</label>
            <input class="input" id="test_email_to" name="to" type="email" value="${escapeHtml(t.email || emailStatus.alertEmail || user.email || '')}" placeholder="you@whizpoint.app" required />
          </div>
          <button class="btn btn-ghost" type="submit" ${emailStatus.configured ? '' : 'disabled'}>Send test email</button>
        </form>
      </div>
    `,
  });
}

const TEST_FIELDS = {
  customer_name: {
    label: 'Customer name',
    placeholder: 'Amina Wanjiku',
    show: ['invoice', 'receipt', 'expiry_reminder', 'suspended', 'reconnected', 'welcome'],
    required: [],
  },
  amount: {
    label: 'Amount (KES)',
    placeholder: '2500',
    show: ['invoice', 'receipt', 'expiry_reminder', 'suspended'],
    required: ['invoice', 'receipt', 'expiry_reminder'],
  },
  invoice_ref: {
    label: 'Invoice reference',
    placeholder: 'INV-2048',
    show: ['invoice', 'receipt', 'expiry_reminder', 'suspended', 'reconnected'],
    required: ['invoice', 'expiry_reminder'],
  },
  receipt_number: {
    label: 'M-Pesa receipt number',
    placeholder: 'SFH4X2K9LP',
    show: ['receipt'],
    required: ['receipt'],
  },
  account_ref: {
    label: 'Account reference',
    placeholder: 'WP-10023',
    show: ['invoice', 'receipt', 'expiry_reminder', 'suspended', 'welcome'],
    required: ['suspended'],
  },
  package: {
    label: 'Package / plan',
    placeholder: 'Home 10Mbps',
    show: ['invoice', 'receipt', 'expiry_reminder', 'suspended', 'reconnected', 'welcome'],
    required: [],
  },
  due_date: { label: 'Due date', type: 'date', show: ['invoice', 'suspended'], required: [] },
  expiry_date: { label: 'Expiry date', type: 'date', show: ['expiry_reminder'], required: ['expiry_reminder'] },
  valid_until: { label: 'Valid until', type: 'date', show: ['reconnected', 'welcome'], required: [] },
  payment_date: { label: 'Payment date', type: 'date', show: ['receipt'], required: [] },
  pay_link: {
    label: 'Payment link',
    placeholder: 'https://pay.whizpoint.app/INV-2048',
    type: 'url',
    show: ['invoice', 'expiry_reminder', 'suspended'],
    required: [],
  },
  reason: { label: 'Reason', placeholder: 'Payment overdue by 5 days', show: ['suspended'], required: [] },
  text: { label: 'Custom message text', type: 'textarea', show: ['custom'], required: ['custom'] },
};

const TEST_FIELD_META = {};
for (const [name, def] of Object.entries(TEST_FIELDS)) {
  TEST_FIELD_META[name] = { show: def.show, required: def.required };
}

function testPreview(rendered) {
  if (!rendered) return '';
  const buttons = (rendered.buttons || [])
    .map((button) => {
      const mark = button.type === 'cta_url' ? ' ↗' : button.type === 'cta_copy' ? ' ⧉' : '';
      return `<span class="pill">${escapeHtml(button.text)}${mark}</span>`;
    })
    .join('');
  return `<div class="wa-preview">
      <div class="wa-preview-head">${escapeHtml(rendered.title || 'Message')}</div>
      <div class="wa-preview-body">${escapeHtml(rendered.body || '')}</div>
      <div class="wa-preview-foot">${escapeHtml(rendered.footer || '')}</div>
      ${buttons ? `<div class="pill-list" style="margin-top:10px">${buttons}</div>` : ''}
    </div>`;
}

export function testPage({ user, sessions, values = {}, result = null, query }) {
  const online = sessions.find((session) => session.liveStatus === 'online');
  const type = isMessageTypeKey(values.type) ? values.type : 'invoice';

  const fieldHtml = Object.entries(TEST_FIELDS)
    .map(([name, def]) => {
      const value = values[name] != null ? String(values[name]) : '';
      const common = `class="input" id="tf_${name}" name="${name}"`;
      let control;
      if (def.type === 'textarea') {
        control = `<textarea ${common} rows="4" placeholder="${escapeHtml(def.placeholder || '')}">${escapeHtml(value)}</textarea>`;
      } else if (def.type === 'date') {
        control = `<input ${common} type="date" value="${escapeHtml(value)}" />`;
      } else if (def.type === 'url') {
        control = `<input ${common} type="url" placeholder="${escapeHtml(def.placeholder || '')}" value="${escapeHtml(value)}" />`;
      } else {
        control = `<input ${common} type="text" placeholder="${escapeHtml(def.placeholder || '')}" value="${escapeHtml(value)}" />`;
      }
      return `<div class="field test-field" data-name="${name}" data-show="${def.show.join(' ')}" data-required="${def.required.join(' ')}">
        <label for="tf_${name}">${escapeHtml(def.label)}<span class="req-mark" data-req> *</span></label>
        ${control}
      </div>`;
    })
    .join('');

  const typeOptions = MESSAGE_TYPE_KEYS.map(
    (key) =>
      `<option value="${key}" ${key === type ? 'selected' : ''}>${escapeHtml(MESSAGE_TYPES[key].label)}</option>`,
  ).join('');

  let resultHtml = '';
  if (result) {
    if (result.kind === 'error') {
      resultHtml = `<div class="alert alert-bad"><strong>Could not send.</strong> ${escapeHtml(result.error)}</div>`;
    } else {
      const sent = result.kind === 'sent';
      const meta = sent
        ? `<dt>Recipient</dt><dd class="mono">${escapeHtml(displayPhone(result.to))}</dd>
           <dt>Sent from</dt><dd class="mono">${escapeHtml(displayPhone(result.session?.phone || ''))}</dd>
           <dt>WhatsApp message ID</dt><dd class="mono">${escapeHtml(result.waId || '—')}</dd>
           ${result.docWaId ? `<dt>Branded image</dt><dd class="mono">${escapeHtml(result.docWaId)}</dd>` : `<dt>Branded image</dt><dd class="muted">Not attached for this type</dd>`}`
        : `<dt>Recipient</dt><dd class="mono">${escapeHtml(displayPhone(result.to))}</dd>
           <dt>Message type</dt><dd>${escapeHtml(MESSAGE_TYPES[result.type]?.label || result.type)}</dd>`;
      resultHtml = `<div class="card" style="margin-bottom:16px">
        <div class="alert ${sent ? 'alert-ok' : 'alert-info'}" style="margin-top:0">
          ${sent ? 'Test message accepted by WhatsApp.' : 'Preview only — nothing was sent yet.'}
        </div>
        ${testPreview(result.rendered)}
        <dl class="kv" style="margin-top:14px">${meta}</dl>
      </div>`;
    }
  }

  const sessionBanner = online
    ? `<div class="alert alert-ok" style="margin-top:0">Sending from <strong>${escapeHtml(displayPhone(online.phone || ''))}</strong> · session <span class="mono">${escapeHtml(online.id)}</span></div>`
    : `<div class="alert alert-warn" style="margin-top:0;display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between">
        <span>No WhatsApp session is online right now. Reconnect it, or link a number if you haven't yet.</span>
        <span class="btn-row" style="margin:0">
          <form method="post" action="/dashboard/test/reconnect" style="margin:0"><button class="btn btn-sm" type="submit">Reconnect session</button></form>
          <a class="btn btn-ghost btn-sm" href="/dashboard/session">Session settings</a>
        </span>
      </div>`;

  return layout({
    title: 'Test Sender',
    user,
    active: 'test',
    body: `
      ${flashFromQuery(query)}
      <style>
        .wa-preview{background:linear-gradient(180deg,#f4f8ff,#eef3ff);border:1px solid #dbe5f6;border-radius:16px;padding:16px;max-width:520px}
        .wa-preview-head{font-weight:800;color:#0f2557;margin-bottom:8px;font-size:14px}
        .wa-preview-body{white-space:pre-wrap;font-size:13.5px;line-height:1.55;color:#1d2939}
        .wa-preview-foot{margin-top:10px;padding-top:8px;border-top:1px dashed #cdd8ea;font-size:11.5px;color:#667085}
        .test-field[data-name="text"]{grid-column:1/-1}
        .req-mark{color:#c0392b;font-weight:700}
      </style>
      <div class="split" style="margin-bottom:16px">
        <div>
          <h2 style="margin:0">Test Sender</h2>
          <p class="muted" style="margin:4px 0 0">Send any message type to any number to confirm your linked WhatsApp session works end to end.</p>
        </div>
        ${online ? badge('online', 'Session online') : badge('degraded', 'No session online')}
      </div>

      ${resultHtml}

      <div class="card" style="margin-bottom:16px">
        <h2>Session</h2>
        ${sessionBanner}
      </div>

      <form method="post" action="/dashboard/test" id="test-form">
        <div class="card">
          <h2>Compose test message</h2>
          <p class="card-sub">Preview first to check exactly what the customer will see. Nothing is charged from your message log until sent.</p>
          <div class="grid grid-2">
            <div class="field">
              <label for="to">Recipient number</label>
              <input class="input" id="to" name="to" type="tel" value="${escapeHtml(values.to != null ? values.to : config.testNumber)}" placeholder="0722 000 000" required />
              <div class="hint">Accepts 07…, 254…, +254… or a full international number.</div>
            </div>
            <div class="field">
              <label for="msg_type">Message type</label>
              <select id="msg_type" name="type">${typeOptions}</select>
              <div class="hint">The type decides the layout and the WhatsApp buttons.</div>
            </div>
          </div>
          <div class="grid grid-2" id="test-fields">${fieldHtml}</div>
          <div class="btn-row" style="margin-top:6px">
            <button class="btn" type="submit" name="action" value="send">Send test message</button>
            <button class="btn btn-ghost" type="submit" name="action" value="preview" formmethod="get" formaction="/dashboard/test">Preview only</button>
            <button class="btn btn-ghost btn-sm" type="button" id="fill-sample">Fill sample data</button>
          </div>
        </div>
      </form>

      <script>
        (function () {
          var META = ${JSON.stringify(TEST_FIELD_META)};
          var form = document.getElementById('test-form');
          var typeSel = document.getElementById('msg_type');
          if (!form || !typeSel) return;
          var fields = Array.prototype.slice.call(form.querySelectorAll('.test-field'));

          function apply() {
            var type = typeSel.value;
            fields.forEach(function (field) {
              var name = field.getAttribute('data-name');
              var meta = META[name] || { show: [], required: [] };
              var visible = meta.show.indexOf(type) !== -1;
              var req = visible && meta.required.indexOf(type) !== -1;
              field.style.display = visible ? '' : 'none';
              var input = field.querySelector('input, textarea, select');
              if (input) {
                if (req) input.setAttribute('required', 'required');
                else input.removeAttribute('required');
              }
              var mark = field.querySelector('[data-req]');
              if (mark) mark.style.display = req ? '' : 'none';
            });
          }

          var samples = {
            invoice: { customer_name: 'Amina Wanjiku', amount: '2500', invoice_ref: 'INV-2048', account_ref: 'WP-10023', package: 'Home 10Mbps', due_date: '2026-12-20', pay_link: 'https://pay.whizpoint.app/INV-2048' },
            receipt: { customer_name: 'Amina Wanjiku', amount: '2500', receipt_number: 'SFH4X2K9LP', invoice_ref: 'INV-2048', account_ref: 'WP-10023', package: 'Home 10Mbps', payment_date: '2026-12-09' },
            expiry_reminder: { customer_name: 'Amina Wanjiku', amount: '2500', invoice_ref: 'INV-2048', expiry_date: '2026-12-15', account_ref: 'WP-10023', package: 'Home 10Mbps', pay_link: 'https://pay.whizpoint.app/INV-2048' },
            suspended: { customer_name: 'Amina Wanjiku', account_ref: 'WP-10023', invoice_ref: 'INV-2048', amount: '2500', due_date: '2026-12-05', reason: 'Payment overdue by 5 days' },
            reconnected: { customer_name: 'Amina Wanjiku', package: 'Home 10Mbps', valid_until: '2027-01-09', invoice_ref: 'INV-2048' },
            welcome: { customer_name: 'Amina Wanjiku', package: 'Home 10Mbps', account_ref: 'WP-10023', valid_until: '2027-01-09' },
            custom: { text: 'This is a test notification from Whizpoint. If you can read this, your WhatsApp session is working.' }
          };

          typeSel.addEventListener('change', apply);
          apply();

          var fill = document.getElementById('fill-sample');
          if (fill) {
            fill.addEventListener('click', function () {
              var sample = samples[typeSel.value] || {};
              Object.keys(sample).forEach(function (name) {
                var input = form.querySelector('[name="' + name + '"]');
                if (input) input.value = sample[name];
              });
            });
          }
        })();
      </script>
    `,
  });
}

function isMessageTypeKey(value) {
  return MESSAGE_TYPE_KEYS.includes(value);
}

export function messagesPage({ user, rows, filters, stats = null, query, page, hasNext }) {
  const typeOptions = ['', ...MESSAGE_TYPE_KEYS]
    .map(
      (type) =>
        `<option value="${escapeHtml(type)}" ${filters.type === type ? 'selected' : ''}>${escapeHtml(type ? MESSAGE_TYPES[type].label : 'All types')}</option>`,
    )
    .join('');
  const statusOptions = ['', 'queued', 'sending', 'sent', 'delivered', 'failed']
    .map(
      (status) =>
        `<option value="${status}" ${filters.status === status ? 'selected' : ''}>${status ? status[0].toUpperCase() + status.slice(1) : 'All statuses'}</option>`,
    )
    .join('');

  const rowsHtml = rows.length
    ? rows
        .map(
          (row) => `<tr>
            <td class="nowrap">${escapeHtml(fmtDate(row.created_at, user.tenant.timezone))}</td>
            <td class="mono">${escapeHtml(displayPhone(row.to_phone))}</td>
            <td>${escapeHtml(MESSAGE_TYPES[row.type]?.label || row.type)}</td>
            <td class="mono">${escapeHtml(row.caller_reference || '—')}</td>
            <td>${badge(row.status)}</td>
            <td class="mono">${escapeHtml(row.campaign_id ? String(row.campaign_id).slice(0, 12) : '—')}</td>
            <td class="right">${escapeHtml(String(row.attempts))}</td>
            <td class="right"><a class="btn btn-ghost btn-sm" href="/dashboard/messages/${escapeHtml(row.id)}">View</a></td>
          </tr>`,
        )
        .join('')
    : `<tr><td colspan="8"><div class="empty">No messages match these filters.</div></td></tr>`;

  const baseParams = new URLSearchParams();
  if (filters.q) baseParams.set('q', filters.q);
  if (filters.type) baseParams.set('type', filters.type);
  if (filters.status) baseParams.set('status', filters.status);
  if (filters.from) baseParams.set('from', filters.from);
  if (filters.to) baseParams.set('to', filters.to);
  const statCard = (label, value, hint) =>
    `<div class="card" style="padding:16px"><div class="muted" style="font-size:12px">${label}</div><div style="font-size:26px;font-weight:800">${value}</div><div class="muted" style="font-size:12px">${hint}</div></div>`;
  const statsHtml = stats
    ? `<div class="grid grid-4" style="margin-bottom:16px">
        ${statCard('Messages (filtered)', stats.total, `${stats.failed} failed · ${stats.queued} queued`)}
        ${statCard('Delivered', stats.delivered, `${stats.total ? ((stats.delivered / stats.total) * 100).toFixed(1) : '0.0'}% delivery rate`)}
        ${statCard('Paid payments', stats.paidCount, 'via Pay Now / PAY flow')}
        ${statCard('Revenue collected', `KES ${Number(stats.paidRevenue || 0).toLocaleString('en-KE')}`, 'successful M-Pesa payments')}
      </div>`
    : '';
  const prevQuery = new URLSearchParams(baseParams);
  prevQuery.set('page', String(Math.max(1, page - 1)));
  const nextQuery = new URLSearchParams(baseParams);
  nextQuery.set('page', String(page + 1));

  return layout({
    title: 'Message Log',
    user,
    active: 'messages',
    body: `
      ${flashFromQuery(query)}
      ${statsHtml}
      <div class="card" style="margin-bottom:16px">
        <form method="get" action="/dashboard/messages">
          <div class="grid grid-4">
            <div class="field" style="margin:0"><label for="q">Search</label><input class="input" id="q" name="q" value="${escapeHtml(filters.q || '')}" placeholder="phone, reference, message id" /></div>
            <div class="field" style="margin:0"><label for="type">Type</label><select id="type" name="type">${typeOptions}</select></div>
            <div class="field" style="margin:0"><label for="status">Status</label><select id="status" name="status">${statusOptions}</select></div>
            <div class="field" style="margin:0"><label for="from">From</label><input class="input" id="from" type="date" name="from" value="${escapeHtml(filters.from || '')}" /></div>
            <div class="field" style="margin:0"><label for="to">To</label><input class="input" id="to" type="date" name="to" value="${escapeHtml(filters.to || '')}" /></div>
            <div class="field" style="margin:0;display:flex;align-items:flex-end;gap:8px"><button class="btn" type="submit">Filter</button><a class="btn btn-ghost" href="/dashboard/messages">Reset</a></div>
          </div>
        </form>
      </div>

      <div class="card">
        <div class="split"><div><h2>Delivery report</h2><p class="card-sub" style="margin:0">Every outbound document with delivery status. Page ${page} · ${rows.length} shown</p></div><div class="btn-row"><a class="btn btn-sm" href="/dashboard/messages/export.xlsx${baseParams.toString() ? `?${baseParams.toString()}` : ''}">Export report (.xlsx)</a><span class="pill">${rows.length} on this page</span></div></div>
        <div class="table-wrap" style="margin-top:12px"><table><thead><tr><th>Created</th><th>To</th><th>Type</th><th>Reference</th><th>Status</th><th>Campaign</th><th class="right">Attempts</th><th></th></tr></thead><tbody>${rowsHtml}</tbody></table></div>
        <div class="split" style="margin-top:12px">
          <div>${page > 1 ? `<a class="btn btn-ghost btn-sm" href="/dashboard/messages?${prevQuery.toString()}">Previous</a>` : ''}</div>
          <div>${hasNext ? `<a class="btn btn-ghost btn-sm" href="/dashboard/messages?${nextQuery.toString()}">Next</a>` : ''}</div>
        </div>
      </div>
    `,
  });
}

export function messageDetailPage({ user, message, events, deliveries, query }) {
  const rendered = message.rendered || {};
  const payload = message.payload || {};
  return layout({
    title: 'Message detail',
    user,
    active: 'messages',
    body: `
      ${flashFromQuery(query)}
      <div class="split" style="margin-bottom:14px">
        <div><h2 class="mono">${escapeHtml(message.id)}</h2><p class="muted">${escapeHtml(MESSAGE_TYPES[message.type]?.label || message.type)} · ${escapeHtml(displayPhone(message.to_phone))}</p></div>
        <div class="btn-row">
          <a class="btn btn-ghost btn-sm" href="/dashboard/messages">Back to log</a>
          <form method="post" action="/dashboard/messages/${escapeHtml(message.id)}/resend"><button class="btn btn-sm" type="submit">Resend message</button></form>
        </div>
      </div>
      <div class="grid grid-2">
        <div class="card">
          <h2>Delivery</h2>
          <div class="kv" style="margin-top:10px">
            <dt>Status</dt><dd>${badge(message.status)}</dd>
            <dt>Reference</dt><dd class="mono">${escapeHtml(message.caller_reference || '—')}</dd>
            <dt>WhatsApp message ID</dt><dd class="mono">${escapeHtml(message.wa_message_id || '—')}</dd>
            <dt>Attempts</dt><dd>${escapeHtml(String(message.attempts))}</dd>
            <dt>Created</dt><dd>${escapeHtml(fmtDate(message.created_at, user.tenant.timezone))}</dd>
            <dt>Updated</dt><dd>${escapeHtml(fmtDate(message.updated_at, user.tenant.timezone))}</dd>
            <dt>Error</dt><dd>${escapeHtml(message.error || '—')}</dd>
          </div>
        </div>
        <div class="card">
          <h2>Rendered message</h2>
          <p class="card-sub">Exactly what the subscriber receives.</p>
          <div class="code" style="white-space:pre-wrap">${escapeHtml(rendered.body || '')}</div>
          <div class="pill-list" style="margin-top:10px">
            ${(rendered.buttons || []).map((button) => `<span class="pill">${escapeHtml(button.text)} · ${escapeHtml(button.type)}</span>`).join('') || '<span class="pill">No buttons</span>'}
          </div>
        </div>
      </div>

      <div class="grid grid-2" style="margin-top:16px">
        <div class="card">
          <h2>Button events</h2>
          ${events.length
            ? `<div class="table-wrap"><table><thead><tr><th>Time</th><th>Action</th><th>Phone</th></tr></thead><tbody>${events
                .map(
                  (event) =>
                    `<tr><td>${escapeHtml(fmtDate(event.created_at, user.tenant.timezone))}</td><td>${badge('active', event.action)}</td><td class="mono">${escapeHtml(event.phone || '')}</td></tr>`,
                )
                .join('')}</tbody></table></div>`
            : '<div class="empty">No button events recorded.</div>'}
        </div>
        <div class="card">
          <h2>Webhook deliveries</h2>
          ${deliveries.length
            ? `<div class="table-wrap"><table><thead><tr><th>Event</th><th>Status</th><th>Attempts</th><th>Response</th></tr></thead><tbody>${deliveries
                .map(
                  (row) =>
                    `<tr><td class="mono">${escapeHtml(row.event)}</td><td>${badge(row.status)}</td><td>${escapeHtml(String(row.attempts))}</td><td class="mono">${escapeHtml(row.response_code ? String(row.response_code) : row.last_error || '—')}</td></tr>`,
                )
                .join('')}</tbody></table></div>`
            : '<div class="empty">No webhook deliveries for this message.</div>'}
        </div>
      </div>

      <div class="card" style="margin-top:16px">
        <h2>Request payload</h2>
        <div class="code">${escapeHtml(JSON.stringify(payload, null, 2))}</div>
      </div>
    `,
  });
}

export function customersPage({ user, rows, filters, stats, query, page, hasNext }) {
  const statusOptions = ['', 'active', 'suspended', 'expired']
    .map(
      (s) =>
        `<option value="${s}" ${filters.status === s ? 'selected' : ''}>${s ? s[0].toUpperCase() + s.slice(1) : 'All statuses'}</option>`,
    )
    .join('');
  const bulkTypeOptions = ['invoice', 'expiry_reminder', 'suspended', 'welcome', 'custom']
    .map((type) => `<option value="${type}">${escapeHtml(MESSAGE_TYPES[type].label)}</option>`)
    .join('');

  const expiryLabel = (value) => {
    if (!value) return '—';
    const days = Math.floor((new Date(`${value}T00:00:00Z`) - new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00Z')) / 86400000);
    if (Number.isNaN(days)) return escapeHtml(value);
    if (days < 0) return `${escapeHtml(value)} <span class="pill">expired ${-days}d ago</span>`;
    if (days === 0) return `${escapeHtml(value)} <span class="pill">expires today</span>`;
    if (days <= 7) return `${escapeHtml(value)} <span class="pill">in ${days}d</span>`;
    return escapeHtml(value);
  };

  const amountLabel = (value) =>
    value == null || value === '' ? '—' : `KES ${Number(value).toLocaleString('en-KE')}`;

  const rowsHtml = rows.length
    ? rows
        .map(
          (c) => `<tr>
            <td><input type="checkbox" name="customer_ids" value="${escapeHtml(c.id)}" /></td>
            <td>
              <strong>${escapeHtml(c.customer_name || '—')}</strong>
              ${c.opt_out ? ' <span class="pill">opted out</span>' : ''}
              <details style="margin-top:6px">
                <summary class="muted" style="cursor:pointer;font-size:12px">Edit</summary>
                <div class="grid grid-2" style="margin-top:8px;min-width:280px">
                  <input class="input" name="customer_name" value="${escapeHtml(c.customer_name || '')}" placeholder="Customer name" />
                  <input class="input" name="phone" value="${escapeHtml(c.phone || '')}" placeholder="Phone e.g. 0740…" />
                  <input class="input" name="account_ref" value="${escapeHtml(c.account_ref || '')}" placeholder="Account ref" />
                  <input class="input" name="package" value="${escapeHtml(c.package || '')}" placeholder="Package" />
                  <input class="input" name="amount" type="number" min="0" step="any" value="${escapeHtml(c.amount ?? '')}" placeholder="Amount (KES)" />
                  <input class="input" name="invoice_ref" value="${escapeHtml(c.invoice_ref || '')}" placeholder="Invoice ref" />
                  <input class="input" name="expiry_date" type="date" value="${escapeHtml(c.expiry_date || '')}" />
                  <select class="input" name="status">
                    ${['active', 'suspended', 'expired'].map((s) => `<option value="${s}" ${c.status === s ? 'selected' : ''}>${s}</option>`).join('')}
                  </select>
                </div>
                <button class="btn btn-sm" style="margin-top:8px" type="submit" formaction="/dashboard/customers/${escapeHtml(c.id)}/update">Save changes</button>
              </details>
            </td>
            <td class="mono">${escapeHtml(displayPhone(c.phone))}</td>
            <td class="mono">${escapeHtml(c.account_ref || '—')}</td>
            <td>${escapeHtml(c.package || '—')}</td>
            <td class="right">${escapeHtml(amountLabel(c.amount))}</td>
            <td class="mono">${escapeHtml(c.invoice_ref || '—')}</td>
            <td class="nowrap">${expiryLabel(c.expiry_date)}</td>
            <td>${badge(c.status)}</td>
            <td class="nowrap">
              <a class="btn btn-ghost btn-sm" href="/dashboard/messages?q=${encodeURIComponent(c.phone)}">Messages</a>
              <button class="btn btn-ghost btn-sm" type="submit" formaction="/dashboard/customers/${escapeHtml(c.id)}/toggle-opt-out">${c.opt_out ? 'Opt back in' : 'Opt out'}</button>
              <button class="btn btn-ghost btn-sm" type="submit" formaction="/dashboard/customers/${escapeHtml(c.id)}/delete" data-confirm="Delete this customer? This cannot be undone." data-confirm-label="Delete" data-confirm-danger="1">Delete</button>
            </td>
          </tr>`,
        )
        .join('')
    : `<tr><td colspan="10"><div class="empty">No customers yet. Add one below, or import an Excel/CSV list from your billing system.</div></td></tr>`;

  const baseParams = new URLSearchParams();
  if (filters.q) baseParams.set('q', filters.q);
  if (filters.status) baseParams.set('status', filters.status);
  const prevQuery = new URLSearchParams(baseParams);
  prevQuery.set('page', String(Math.max(1, page - 1)));
  const nextQuery = new URLSearchParams(baseParams);
  nextQuery.set('page', String(page + 1));

  const statCard = (label, value, hint) =>
    `<div class="card" style="padding:16px"><div class="muted" style="font-size:12px">${label}</div><div style="font-size:26px;font-weight:800">${value}</div><div class="muted" style="font-size:12px">${hint}</div></div>`;

  return layout({
    title: 'Customers',
    user,
    active: 'customers',
    body: `
      ${flashFromQuery(query)}

      <div class="split" style="margin-bottom:14px">
        <div><h2 style="margin:0">Customers</h2><p class="card-sub" style="margin:4px 0 0">Your subscriber list — amounts and expiry dates come from your billing system via Excel import, manual edits, or your own sync.</p></div>
        <div class="btn-row">
          <a class="btn btn-ghost" href="/dashboard/customers/template.xlsx">Excel template</a>
          <a class="btn" href="/dashboard/customers/export.xlsx${filters.q || filters.status ? `?${baseParams.toString()}` : ''}">Backup (.xlsx)</a>
        </div>
      </div>

      <div class="grid grid-4" style="margin-bottom:16px">
        ${statCard('Total customers', stats.total, 'on your list')}
        ${statCard('Active', stats.active, `${stats.suspended} suspended · ${stats.expired} expired`)}
        ${statCard('Expiring ≤ 7 days', stats.expiringSoon, 'send them a reminder')}
        ${statCard('Opted out', stats.optedOut, 'never messaged')}
      </div>

      <div class="card" style="margin-bottom:16px">
        <h2 style="margin-top:0">Add a customer</h2>
        <form method="post" action="/dashboard/customers">
          <div class="grid grid-4">
            <div class="field" style="margin:0"><label>Phone *</label><input class="input" name="phone" required placeholder="0740 000 000" /></div>
            <div class="field" style="margin:0"><label>Customer name</label><input class="input" name="customer_name" placeholder="Amina Wanjiku" /></div>
            <div class="field" style="margin:0"><label>Account ref</label><input class="input" name="account_ref" placeholder="WP-1001" /></div>
            <div class="field" style="margin:0"><label>Package</label><input class="input" name="package" placeholder="Home 10Mbps" /></div>
            <div class="field" style="margin:0"><label>Amount (KES)</label><input class="input" name="amount" type="number" min="0" step="any" placeholder="2500" /></div>
            <div class="field" style="margin:0"><label>Invoice ref</label><input class="input" name="invoice_ref" placeholder="INV-1001" /></div>
            <div class="field" style="margin:0"><label>Expiry date</label><input class="input" name="expiry_date" type="date" /></div>
            <div class="field" style="margin:0"><label>Status</label><select class="input" name="status"><option value="active">Active</option><option value="suspended">Suspended</option><option value="expired">Expired</option></select></div>
          </div>
          <button class="btn" type="submit" style="margin-top:12px">Add customer</button>
        </form>
      </div>

      <div class="card" style="margin-bottom:16px">
        <h2 style="margin-top:0">Import from Excel / CSV</h2>
        <p class="card-sub">Upload a billing export (.xlsx or .csv). Recognised columns: <span class="mono">phone, customer_name, account_ref, package, amount, invoice_ref, expiry_date, status</span>. Existing phone numbers are updated, new ones added; invalid rows are skipped and reported.</p>
        <form method="post" action="/dashboard/customers/import" enctype="multipart/form-data">
          <div class="grid grid-4">
            <div class="field" style="margin:0;grid-column:span 2"><label>Excel or CSV file</label><input class="input" type="file" name="file" accept=".xlsx,.xls,.csv" required /></div>
            <div class="field" style="margin:0;display:flex;align-items:flex-end"><button class="btn" type="submit">Upload &amp; import</button></div>
          </div>
        </form>
      </div>

      <div class="card" style="margin-bottom:16px">
        <form method="get" action="/dashboard/customers">
          <div class="grid grid-4">
            <div class="field" style="margin:0"><label>Search</label><input class="input" name="q" value="${escapeHtml(filters.q || '')}" placeholder="name, phone, account" /></div>
            <div class="field" style="margin:0"><label>Status</label><select class="input" name="status">${statusOptions}</select></div>
            <div class="field" style="margin:0;display:flex;align-items:flex-end;gap:8px"><button class="btn" type="submit">Filter</button><a class="btn btn-ghost" href="/dashboard/customers">Reset</a></div>
          </div>
        </form>
      </div>

      <form method="post" action="/dashboard/customers/send" data-confirm="Send to all ticked customers? Each selected customer will be queued a message." data-confirm-label="Send messages">
        <div class="card" style="margin-bottom:16px">
          <div class="grid grid-4">
            <div class="field" style="margin:0"><label>Send selected customers</label><select class="input" name="type">${bulkTypeOptions}</select></div>
            <div class="field" style="margin:0"><label>Custom text (custom type)</label><input class="input" name="custom_text" placeholder="Hi {{name}}, your invoice {{invoice_ref}} is KES {{amount}}" /></div>
            <div class="field" style="margin:0"><label>Reason (suspended type)</label><input class="input" name="reason" placeholder="Optional reason" /></div>
            <div class="field" style="margin:0;display:flex;align-items:flex-end"><button class="btn" type="submit">Queue messages</button></div>
          </div>
          <p class="muted" style="font-size:12px;margin:10px 0 0">Tick customers below first. Invoices and reminders use each customer's own amount, invoice ref, package and expiry. Opted-out customers are skipped. Messages are queued and sent with pacing.</p>
        </div>

        <div class="card">
          <div class="split"><div><h2>Customer list</h2><p class="card-sub" style="margin:0">Page ${page} · ${rows.length} shown</p></div><span class="pill">${stats.total} total</span></div>
          <div class="table-wrap" style="margin-top:12px"><table>
            <thead><tr><th></th><th>Customer</th><th>Phone</th><th>Account</th><th>Package</th><th class="right">Amount</th><th>Invoice</th><th>Expiry</th><th>Status</th><th></th></tr></thead>
            <tbody>${rowsHtml}</tbody>
          </table></div>
          <div class="split" style="margin-top:12px">
            <div>${page > 1 ? `<a class="btn btn-ghost btn-sm" href="/dashboard/customers?${prevQuery.toString()}">Previous</a>` : ''}</div>
            <div>${hasNext ? `<a class="btn btn-ghost btn-sm" href="/dashboard/customers?${nextQuery.toString()}">Next</a>` : ''}</div>
          </div>
        </div>
      </form>
    `,
  });
}

export function bulkPage({ user, rows, filters, campaigns, stats, query, page, hasNext }) {
  const statusOptions = ['', 'active', 'suspended', 'expired']
    .map(
      (s) =>
        `<option value="${s}" ${filters.status === s ? 'selected' : ''}>${s ? s[0].toUpperCase() + s.slice(1) : 'All statuses'}</option>`,
    )
    .join('');
  const bulkTypeOptions = ['invoice', 'expiry_reminder', 'suspended', 'welcome', 'custom']
    .map((type) => `<option value="${type}">${escapeHtml(MESSAGE_TYPES[type].label)}</option>`)
    .join('');

  const rowsHtml = rows.length
    ? rows
        .map(
          (c) => `<tr>
            <td><input type="checkbox" name="customer_ids" value="${escapeHtml(c.id)}" /></td>
            <td><strong>${escapeHtml(c.customer_name || '—')}</strong>${c.opt_out ? ' <span class="pill">opted out</span>' : ''}</td>
            <td class="mono">${escapeHtml(displayPhone(c.phone))}</td>
            <td class="mono">${escapeHtml(c.account_ref || '—')}</td>
            <td>${escapeHtml(c.package || '—')}</td>
            <td class="right">${c.amount == null ? '—' : `KES ${Number(c.amount).toLocaleString('en-KE')}`}</td>
            <td class="nowrap">${escapeHtml(c.expiry_date || '—')}</td>
            <td>${badge(c.status)}</td>
          </tr>`,
        )
        .join('')
    : `<tr><td colspan="8"><div class="empty">No customers match. <a href="/dashboard/customers">Add or import customers first</a>.</div></td></tr>`;

  const campaignsHtml = campaigns.length
    ? campaigns
        .map(
          (camp) => `<tr>
            <td class="mono">${escapeHtml(camp.campaign_id)}</td>
            <td>${escapeHtml(MESSAGE_TYPES[camp.type]?.label || camp.type)}</td>
            <td class="nowrap">${escapeHtml(fmtDate(camp.first_at, user.tenant.timezone))}</td>
            <td class="right">${escapeHtml(String(camp.total))}</td>
            <td class="right">${escapeHtml(String(camp.delivered || 0))}</td>
            <td class="right">${escapeHtml(String(camp.pending || 0))}</td>
            <td class="right">${escapeHtml(String(camp.failed || 0))}</td>
            <td class="right"><a class="btn btn-ghost btn-sm" href="/dashboard/messages?q=${encodeURIComponent(camp.campaign_id)}">View report</a></td>
          </tr>`,
        )
        .join('')
    : `<tr><td colspan="8"><div class="empty">No bulk campaigns yet — your first send will appear here.</div></td></tr>`;

  const baseParams = new URLSearchParams();
  if (filters.q) baseParams.set('q', filters.q);
  if (filters.status) baseParams.set('status', filters.status);
  if (filters.expiring) baseParams.set('expiring', '1');
  const prevQuery = new URLSearchParams(baseParams);
  prevQuery.set('page', String(Math.max(1, page - 1)));
  const nextQuery = new URLSearchParams(baseParams);
  nextQuery.set('page', String(page + 1));

  return layout({
    title: 'Bulk Messaging',
    user,
    active: 'bulk',
    body: `
      ${flashFromQuery(query)}
      <div class="split" style="margin-bottom:14px">
        <div>
          <h2 style="margin:0">Bulk Messaging</h2>
          <p class="card-sub" style="margin:4px 0 0">Send invoices, expiry reminders, suspension or welcome messages to many customers at once — each person gets their own document, amount and Pay Now link.</p>
        </div>
        <div class="btn-row">
          <a class="btn btn-ghost" href="/dashboard/customers">Manage customers</a>
          <a class="btn" href="/dashboard/customers#">Import Excel list</a>
        </div>
      </div>

      <div class="grid grid-4" style="margin-bottom:16px">
        <div class="card" style="padding:16px"><strong>Step 1 — Pick people</strong><p class="muted" style="font-size:13px;margin:6px 0 0">Filter the list below, then tick the customers to include. Quick picks: <a href="/dashboard/bulk?status=active&expiring=1">expiring ≤ 7 days</a> · <a href="/dashboard/bulk?status=suspended">suspended</a> · <a href="/dashboard/bulk?status=active">all active</a>.</p></div>
        <div class="card" style="padding:16px"><strong>Step 2 — Choose message</strong><p class="muted" style="font-size:13px;margin:6px 0 0">Invoices and reminders automatically use each customer’s own amount, invoice ref, package and expiry date from your list.</p></div>
        <div class="card" style="padding:16px"><strong>Step 3 — Send</strong><p class="muted" style="font-size:13px;margin:6px 0 0">Messages queue and send one-by-one with pacing. Opted-out customers are always skipped. Track everything in Delivery Reports.</p></div>
        <div class="card" style="padding:16px"><strong>Your list</strong><p class="muted" style="font-size:13px;margin:6px 0 0">${stats.total} customers · ${stats.active} active · ${stats.expiringSoon} expiring soon · ${stats.optedOut} opted out</p></div>
      </div>

      <div class="card" style="margin-bottom:16px">
        <form method="get" action="/dashboard/bulk">
          <div class="grid grid-4">
            <div class="field" style="margin:0"><label>Search</label><input class="input" name="q" value="${escapeHtml(filters.q || '')}" placeholder="name, phone, account" /></div>
            <div class="field" style="margin:0"><label>Status</label><select class="input" name="status">${statusOptions}</select></div>
            <div class="field" style="margin:0;display:flex;gap:8px;align-items:center;padding-top:22px"><input type="checkbox" id="expiring" name="expiring" value="1" ${filters.expiring ? 'checked' : ''} /><label for="expiring" style="margin:0">Expiring within 7 days</label></div>
            <div class="field" style="margin:0;display:flex;align-items:flex-end;gap:8px"><button class="btn" type="submit">Filter</button><a class="btn btn-ghost" href="/dashboard/bulk">Reset</a></div>
          </div>
        </form>
      </div>

      <form method="post" action="/dashboard/customers/send" data-confirm="Send to all ticked customers? Each selected customer will be queued a message." data-confirm-label="Send messages">
        <div class="card" style="margin-bottom:16px">
          <div class="grid grid-4">
            <div class="field" style="margin:0"><label>Message type</label><select class="input" name="type">${bulkTypeOptions}</select></div>
            <div class="field" style="margin:0"><label>Custom text (custom type)</label><input class="input" name="custom_text" placeholder="Hi {{name}}, your invoice {{invoice_ref}} is KES {{amount}}" /></div>
            <div class="field" style="margin:0"><label>Reason (suspended type)</label><input class="input" name="reason" placeholder="Optional reason" /></div>
            <div class="field" style="margin:0;display:flex;align-items:flex-end"><button class="btn" type="submit">Send to ticked customers</button></div>
          </div>
        </div>

        <div class="card" style="margin-bottom:16px">
          <div class="split"><div><h2>Select recipients</h2><p class="card-sub" style="margin:0">Page ${page} · tick at least one customer, then send above</p></div><span class="pill">${stats.total} on your list</span></div>
          <div class="table-wrap" style="margin-top:12px"><table>
            <thead><tr><th></th><th>Customer</th><th>Phone</th><th>Account</th><th>Package</th><th class="right">Amount</th><th>Expiry</th><th>Status</th></tr></thead>
            <tbody>${rowsHtml}</tbody>
          </table></div>
          <div class="split" style="margin-top:12px">
            <div>${page > 1 ? `<a class="btn btn-ghost btn-sm" href="/dashboard/bulk?${prevQuery.toString()}">Previous</a>` : ''}</div>
            <div>${hasNext ? `<a class="btn btn-ghost btn-sm" href="/dashboard/bulk?${nextQuery.toString()}">Next</a>` : ''}</div>
          </div>
        </div>
      </form>

      <div class="card">
        <div class="split"><div><h2>Campaign history</h2><p class="card-sub" style="margin:0">Recent bulk sends and their delivery counts</p></div><a class="btn btn-ghost btn-sm" href="/dashboard/messages">Open Delivery Reports</a></div>
        <div class="table-wrap" style="margin-top:12px"><table>
          <thead><tr><th>Campaign</th><th>Type</th><th>Started</th><th class="right">Total</th><th class="right">Delivered</th><th class="right">Pending</th><th class="right">Failed</th><th></th></tr></thead>
          <tbody>${campaignsHtml}</tbody>
        </table></div>
      </div>
    `,
  });
}

export function teamPage({ user, users, tenants, isPlatformAdmin, revealReset, query }) {
  const rows = users.length
    ? users
        .map((u) => {
          const resetLink = revealReset && revealReset.userId === u.id ? revealReset.url : '';
          const resetExpiry = revealReset && revealReset.userId === u.id ? revealReset.expiresAt : '';
          return `<tr>
            <td>
              <strong>${escapeHtml(u.email)}</strong>
              ${u.id === (user.userId || user.id) ? '<span class="pill" style="margin-left:6px">you</span>' : ''}
              <div class="muted" style="font-size:12px;margin-top:4px">ID: <span class="mono">${escapeHtml(u.id)}</span></div>
            </td>
            <td>${escapeHtml(u.tenant_name || u.tenant_id || '—')}<div class="mono muted" style="font-size:11px">${escapeHtml(u.tenant_id || '')}</div></td>
            <td>${escapeHtml(u.role || 'user')}${u.is_technician ? ` <span class="pill">technician</span>` : ''}${
              u.full_name ? `<div class="muted" style="font-size:12px;margin-top:4px">${escapeHtml(u.full_name)}</div>` : ''
            }</td>
            <td>${u.is_admin ? badge('online', 'admin') : badge('muted', 'user')}${u.is_suspended ? ` ${badge('failed', 'suspended')}` : ''}</td>
            <td class="nowrap">${escapeHtml(fmtDate(u.last_login_at, user.tenant.timezone))}</td>
            <td class="nowrap">${escapeHtml(fmtDate(u.created_at, user.tenant.timezone))}</td>
            <td>
              <details ${resetLink ? 'open' : ''}>
                <summary class="btn btn-ghost btn-sm" style="display:inline-flex;padding:6px 10px">Manage</summary>
                <div style="min-width:320px;margin-top:10px;text-align:left">
                  <form method="post" action="/dashboard/team/${escapeHtml(u.id)}/reset-link" style="margin-bottom:8px">
                    <button class="btn btn-ghost btn-sm" type="submit">Generate password reset link</button>
                  </form>
                  <form method="post" action="/dashboard/team/${escapeHtml(u.id)}/toggle-technician" style="margin-bottom:8px">
                    <button class="btn btn-ghost btn-sm" type="submit">${u.is_technician ? 'Remove technician' : 'Register as technician'}</button>
                  </form>
                  ${resetLink ? `<div class="field"><label>Copiable reset link (expires ${escapeHtml(fmtDate(resetExpiry, user.tenant.timezone))})</label><div class="copy-field"><input class="input mono" readonly value="${escapeHtml(resetLink)}" /><span class="copy-suffix">${copyButton(resetLink, 'Copy link')}</span></div><div class="hint">Send this link to the user. It expires in 1 hour and works once.</div></div>` : ''}
                  <div style="display:flex;gap:8px;flex-wrap:wrap">
                    <form method="post" action="/dashboard/team/${escapeHtml(u.id)}/toggle-suspend">
                      <button class="btn btn-ghost btn-sm" type="submit" ${u.id === (user.userId || user.id) ? 'disabled' : ''}>${u.is_suspended ? 'Activate' : 'Suspend'}</button>
                    </form>
                    <form method="post" action="/dashboard/team/${escapeHtml(u.id)}/force-logout">
                      <button class="btn btn-ghost btn-sm" type="submit">Force sign-out</button>
                    </form>
                    <form method="post" action="/dashboard/team/${escapeHtml(u.id)}/delete" data-confirm="Delete this user? This cannot be undone." data-confirm-label="Delete user" data-confirm-danger="1">
                      <button class="btn btn-ghost btn-sm" type="submit" ${u.id === (user.userId || user.id) ? 'disabled' : ''}>Delete</button>
                    </form>
                  </div>
                </div>
              </details>
            </td>
          </tr>`;
        })
        .join('')
    : `<tr><td colspan="7"><div class="empty">No users found.</div></td></tr>`;

  const tenantOptions = (tenants || [])
    .filter((t) => t.id !== user.tenantId)
    .map((t) => `<option value="${escapeHtml(t.id)}">${escapeHtml(t.business_name || t.name || t.id)}</option>`)
    .join('');

  return layout({
    title: 'Team & Users',
    user,
    active: 'team',
    body: `
      ${flashFromQuery(query)}
      ${revealReset ? `<div class="card" style="border-color:rgba(29,78,216,.4);margin-bottom:16px;background:#eff6ff">
        <h3 style="margin:0 0 6px">Password reset link ready</h3>
        <p class="muted" style="margin:0 0 10px">Valid for 1 hour (until ${escapeHtml(fmtDate(revealReset.expiresAt, user.tenant.timezone))}). Copy and send it to the user — it can be used once.</p>
        <div class="code" style="word-break:break-all">${escapeHtml(revealReset.url)}</div>
        <div style="margin-top:10px">${copyButton(revealReset.url, 'Copy reset link')}</div>
      </div>` : ''}
      <div class="split" style="margin-bottom:16px">
        <div>
          <h2 style="margin:0">Team & Users</h2>
          <p class="muted" style="margin:4px 0 0">${isPlatformAdmin ? 'Platform admin view: all users across all workspaces.' : 'Users in your workspace.'} Generate copiable password reset links or use the self-service forgot-password page.</p>
        </div>
        <span class="pill">${users.length} user${users.length === 1 ? '' : 's'}</span>
      </div>

      <div class="grid grid-2" style="align-items:start">
        <div class="card">
          <h3 style="margin-top:0">Create user</h3>
          <p class="card-sub">Create a user account. Share the sign-in email and a reset link (or temporary password) with them.</p>
          <form method="post" action="/dashboard/team/create">
            ${isPlatformAdmin ? `<div class="field"><label>Workspace / tenant</label><select class="input" name="tenant_id"><option value="${escapeHtml(user.tenantId)}">${escapeHtml(user.tenant.businessName || user.tenant.name)} (current)</option>${tenantOptions}</select></div>` : `<input type="hidden" name="tenant_id" value="${escapeHtml(user.tenantId)}" />`}
            <div class="field"><label>Full name</label><input class="input" name="full_name" placeholder="Jane Wanjiku" /><div class="hint">Shown to customers when this technician is assigned.</div></div>
            <div class="field"><label>Email</label><input class="input" name="email" type="email" placeholder="user@company.com" required /></div>
            <div class="field"><label>Temporary password</label><input class="input" name="password" type="text" minlength="10" placeholder="At least 10 characters" required /><div class="hint">The user can change it after sign-in, or you can generate a reset link.</div></div>
            <div class="field"><label>Role</label><select class="input" name="role"><option value="owner">owner</option><option value="staff">staff</option><option value="member" selected>member</option></select></div>
            <label style="display:flex;gap:8px;align-items:center;margin:8px 0"><input type="checkbox" name="is_technician" value="1" /> <span>Register as technician (assignable to tickets)</span></label>
            ${isPlatformAdmin ? `<label style="display:flex;gap:8px;align-items:center;margin:8px 0"><input type="checkbox" name="is_admin" value="1" /> <span>Platform admin (can see all users/logs)</span></label>` : ''}
            <button class="btn btn-primary" type="submit">Create user</button>
          </form>
        </div>

        <div class="card">
          <h3 style="margin-top:0">Account recovery</h3>
          <p class="card-sub">For any user who forgot their password:</p>
          <ul style="margin:0 0 12px 18px;color:var(--muted);line-height:1.7">
            <li>Use <strong>Generate password reset link</strong> in the table — copy and send it on WhatsApp/email.</li>
            <li>Or direct them to <a href="${escapeHtml(config.publicUrl)}/forgot-password" target="_blank" rel="noreferrer">${escapeHtml(config.publicUrl)}/forgot-password</a> (sends email automatically when Brevo is configured).</li>
            <li>Reset links expire in 1 hour and can be used once.</li>
          </ul>
          <div class="copy-field"><input class="input mono" readonly value="${escapeHtml(config.publicUrl + '/forgot-password')}" /><span class="copy-suffix">${copyButton(config.publicUrl + '/forgot-password', 'Copy forgot-password URL')}</span></div>
        </div>
      </div>

      <div class="card" style="margin-top:16px">
        <div class="split">
          <div>
            <h3 style="margin:0">All users</h3>
            <p class="card-sub" style="margin:4px 0 0">Manage access, suspend accounts, force sign-out, or generate recovery links.</p>
          </div>
        </div>
        <div class="table-wrap" style="margin-top:12px"><table>
          <thead><tr><th>User</th><th>Workspace</th><th>Role</th><th>Status</th><th>Last login</th><th>Created</th><th></th></tr></thead>
          <tbody>${rows}</tbody>
        </table></div>
      </div>
    `,
  });
}

export function logsPage({ user, isPlatformAdmin, query }) {
  return layout({
    title: 'System Logs',
    user,
    active: 'logs',
    body: `
      ${flashFromQuery(query)}
      <div class="split" style="margin-bottom:16px">
        <div>
          <h2 style="margin:0">System Logs</h2>
          <p class="muted" style="margin:4px 0 0">Realtime operational feed: messages, deliveries, Pay Now clicks, payment events, webhooks and audit actions. ${isPlatformAdmin ? 'Platform admin view (all workspaces).' : 'Scoped to your workspace.'}</p>
        </div>
        <div style="display:flex;gap:8px;align-items:center">
          <span class="pill" id="logs-status"><span class="live-dot"></span> connecting…</span>
          <button class="btn btn-ghost btn-sm" type="button" id="logs-pause">Pause</button>
          <button class="btn btn-ghost btn-sm" type="button" id="logs-clear">Clear</button>
        </div>
      </div>

      <div class="card" style="margin-bottom:12px">
        <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:end">
          <div class="field" style="margin:0;min-width:180px"><label>Filter</label>
            <select class="input" id="logs-filter">
              <option value="all">All events</option>
              <option value="message">Messages</option>
              <option value="webhook">Webhooks / callbacks</option>
              <option value="button">Button clicks</option>
              <option value="payment">Payments</option>
              <option value="audit">Audit / auth</option>
              <option value="session">WhatsApp sessions</option>
            </select>
          </div>
          <div class="field" style="margin:0;min-width:220px"><label>Search</label><input class="input" id="logs-search" placeholder="phone, reference, email, event…" /></div>
          <div class="muted" style="font-size:12px;padding-bottom:10px">Shows latest 200; new events stream in live.</div>
        </div>
      </div>

      <div class="card">
        <div class="table-wrap"><table>
          <thead><tr><th>Time</th><th>Kind</th><th>Event</th><th>Detail</th><th>Status</th></tr></thead>
          <tbody id="logs-body"><tr><td colspan="5"><div class="empty">Loading logs…</div></td></tr></tbody>
        </table></div>
      </div>

      <script>
      (() => {
        const body = document.getElementById('logs-body');
        const statusEl = document.getElementById('logs-status');
        const filterEl = document.getElementById('logs-filter');
        const searchEl = document.getElementById('logs-search');
        const pauseBtn = document.getElementById('logs-pause');
        const clearBtn = document.getElementById('logs-clear');
        let rows = [];
        let paused = false;
        let pending = [];
        const maxRows = 200;
        function esc(s){return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');}
        function badge(status){
          const s=String(status||'').toLowerCase();
          const map={delivered:'ok',sent:'ok',paid:'ok',online:'ok',success:'ok',active:'ok',logged:'info',pay_now_clicked:'info',click:'info',clicked:'info',queued:'warn',sending:'warn',pending:'warn',open:'warn',pay_now_clicked_clicked:'info',failed:'bad',error:'bad',cancelled:'bad',revoked:'bad',logged_out:'bad',suspended:'bad'};
          const cls=map[s]||'muted';
          return '<span class="badge badge-'+cls+'"><span class="dot"></span>'+esc(status||'—')+'</span>';
        }
        function matches(row){
          const f=filterEl.value; if(f!=='all' && row.kind!==f) return false;
          const q=searchEl.value.trim().toLowerCase(); if(!q) return true;
          return JSON.stringify(row).toLowerCase().includes(q);
        }
        function fmtTs(ts){
          if(!ts) return {time:'', ago:''};
          const d = new Date(ts);
          if(isNaN(d.getTime())) return {time:String(ts), ago:''};
          const time = d.toLocaleTimeString([], {hour12:false});
          const diff = Math.max(0, Math.floor((Date.now()-d.getTime())/1000));
          const ago = diff<10 ? 'just now' : diff<60 ? diff+'s ago' : diff<3600 ? Math.floor(diff/60)+'m ago' : diff<86400 ? Math.floor(diff/3600)+'h ago' : Math.floor(diff/86400)+'d ago';
          return {time, ago};
        }
        function render(){
          const shown = rows.filter(matches).slice(0,maxRows);
          if(!shown.length){ body.innerHTML='<tr><td colspan="5"><div class="empty">No log events match.</div></td></tr>'; return; }
          body.innerHTML = shown.map(r => { const t = fmtTs(r.ts); return '<tr>'
            + '<td class="nowrap">'+esc(t.time)+'<div class="muted" style="font-size:11px">'+esc(t.ago)+'</div></td>'
            + '<td><span class="pill">'+esc(r.kind||'')+'</span></td>'
            + '<td><strong>'+esc(r.event||'')+'</strong>'+(r.ref?'<div class="mono muted" style="font-size:11px">'+esc(r.ref)+'</div>':'')+'</td>'
            + '<td style="max-width:520px">'+esc(r.detail||'')+(r.meta?'<div class="mono muted" style="font-size:11px;margin-top:4px;white-space:pre-wrap">'+esc(r.meta)+'</div>':'')+'</td>'
            + '<td>'+badge(r.status)+'</td>'
          + '</tr>'; }).join('');
        }
        function add(items){
          if(!Array.isArray(items)) items=[items];
          if(paused){ pending.push(...items); statusEl.innerHTML='<span class="live-dot" style="background:#f59e0b"></span> paused ('+pending.length+' new)'; return; }
          const seen = new Set(rows.map(r=>r.id));
          for(const it of items){ if(!it || !it.id || seen.has(it.id)) continue; seen.add(it.id); rows.unshift(it); }
          rows.sort((a,b)=>String(b.ts||'').localeCompare(String(a.ts||'')));
          if(rows.length>maxRows) rows = rows.slice(0,maxRows);
          render();
        }
        async function loadInitial(){
          try{ const r = await fetch('/dashboard/api/logs?limit=120', {credentials:'same-origin'}); const d = await r.json(); rows = Array.isArray(d.items)?d.items:[]; render(); }
          catch(e){ body.innerHTML='<tr><td colspan="5"><div class="empty">Failed to load logs.</div></td></tr>'; }
        }
        function connect(){
          if(!window.EventSource){ statusEl.textContent='live unavailable'; return; }
          const es = new EventSource('/dashboard/api/logs/stream');
          es.onopen = () => { statusEl.innerHTML='<span class="live-dot"></span> live'; };
          es.onmessage = (ev) => { try{ const d = JSON.parse(ev.data); if(d && d.items) add(d.items); else if(d && d.id) add([d]); }catch(_){ } };
          es.onerror = () => { statusEl.innerHTML='<span class="live-dot" style="background:#f59e0b"></span> reconnecting…'; };
        }
        filterEl.addEventListener('change', render);
        searchEl.addEventListener('input', render);
        pauseBtn.addEventListener('click', () => { paused=!paused; pauseBtn.textContent=paused?'Resume':'Pause'; if(!paused && pending.length){ add(pending); pending=[]; statusEl.innerHTML='<span class="live-dot"></span> live'; } else if(paused){ statusEl.innerHTML='<span class="live-dot" style="background:#f59e0b"></span> paused'; } });
        clearBtn.addEventListener('click', () => { rows=[]; pending=[]; render(); });
        loadInitial().then(connect);
      })();
      </script>
    `,
  });
}

function ticketColorState(ticket) {
  const status = String(ticket?.status || 'new');
  if (status === 'resolved' || status === 'closed') {
    return { key: 'green', label: 'Resolved', color: '#10b981', tint: '#ecfdf5', text: '#065f46' };
  }
  const hasAssignee = Boolean(ticket?.assigned_technician_id || ticket?.assigned_user_id);
  if (!hasAssignee) {
    return { key: 'red', label: 'Needs assignment', color: '#ef4444', tint: '#fef2f2', text: '#991b1b' };
  }
  if (ticket?.sla_due_at) {
    const dueMs = new Date(ticket.sla_due_at).getTime();
    if (Number.isFinite(dueMs)) {
      const diff = dueMs - Date.now();
      if (diff <= 0) {
        return { key: 'amber', label: 'SLA overdue', color: '#f59e0b', tint: '#fffbeb', text: '#92400e' };
      }
      if (diff <= 30 * 60 * 1000) {
        return { key: 'amber', label: 'Due soon', color: '#f59e0b', tint: '#fffbeb', text: '#92400e' };
      }
    }
  }
  return { key: 'blue', label: 'In progress', color: '#2563eb', tint: '#eff6ff', text: '#1e40af' };
}

function ticketAssigneeLabel(ticket) {
  if (ticket?.technician_name) return ticket.technician_name;
  if (ticket?.assignee_email) return ticket.assignee_email;
  return 'Unassigned';
}

function technicianOptionsFor(technicians = [], staff = [], current = '') {
  const options = technicians && technicians.length ? technicians : staff;
  return (
    `<option value="">Unassigned</option>` +
    options
      .map((s) => {
        const label = s.whatsapp_phone
          ? `${s.name} (${displayPhone(s.whatsapp_phone)})`
          : s.name
            ? s.name
            : s.full_name
              ? `${s.full_name} (${s.email})`
              : s.email;
        return `<option value="${escapeHtml(s.id)}" ${current === s.id ? 'selected' : ''}>${escapeHtml(label)}</option>`;
      })
      .join('')
  );
}

function ticketSlaOptions(selected = 60) {
  return [60, ...SLA_OPTIONS.map((o) => o.minutes).filter((m) => m !== 60)]
    .map((minutes) => {
      const label = formatDuration(minutes);
      return `<option value="${minutes}" ${minutes === selected ? 'selected' : ''}>${escapeHtml(label)}</option>`;
    })
    .join('');
}

const TIMELINE_LABELS = {
  created: 'Ticket created',
  group_notified: 'Group alerted',
  customer_confirmed: 'Customer confirmed',
  assigned: 'Assigned',
  claimed: 'Claimed',
  unassigned: 'Unassigned',
  technician_notified: 'Technician notified',
  customer_notified: 'Customer notified',
  group_assignment_notified: 'Group updated',
  technician_reminder: 'Reminder sent',
  sla_overdue: 'SLA overdue nudge',
  reply_out: 'Reply sent',
  reply_in: 'Customer replied',
  group_reply_notified: 'Group reply update',
  status_change: 'Status changed',
  site_visit: 'Site visit',
  resolved: 'Resolved',
  csat: 'Customer rating',
  notification_queued: 'Notification queued',
};

export function ticketDetailPage({
  user,
  ticket,
  technicians = [],
  staff = [],
  events = [],
  activeLink = null,
  customerLink = '',
  pendingNotifications = [],
  canManageTickets = true,
  query = {},
}) {
  const ref = `TKT-${String(ticket.id).slice(0, 8).toUpperCase()}`;
  const url = `/dashboard/tickets/${encodeURIComponent(ref)}`;
  const tz = user.tenant.timezone;
  const state = ticketColorState(ticket);
  const currentTechId = ticket.assigned_technician_id || ticket.assigned_user_id || '';
  const statusBadge = badge(
    ticket.status === 'resolved' || ticket.status === 'closed' ? 'online' : ticket.status === 'new' ? 'sent' : 'muted',
    ticket.status.replace('_', ' '),
  );
  const priorityBadge = badge(
    ticket.priority === 'urgent' || ticket.priority === 'high' ? 'failed' : ticket.priority === 'low' ? 'muted' : 'sent',
    ticket.priority,
  );
  const csatBadge = ticket.csat
    ? `<span class="pill" style="background:${ticket.csat === 'good' ? '#ecfdf3;color:#067647;border-color:#abefc6' : '#fffbeb;color:#92400e;border-color:#fde68a'}">${ticket.csat === 'good' ? '👍 Good rating' : '👎 Needs work'}</span>`
    : '';
  const retryBanner = pendingNotifications.length
    ? `<div class="alert alert-warn" style="margin-bottom:14px">${pendingNotifications.length} WhatsApp notification${pendingNotifications.length === 1 ? '' : 's'} queued for retry (waiting for WhatsApp session to come online).</div>`
    : '';
  const timelineHtml = events.length
    ? `<ul style="list-style:none;margin:0;padding:0;display:grid;gap:12px">${events
        .map((ev) => {
          const dotColor = ev.type === 'reply_in' ? '#2563eb' : ev.type === 'resolved' || ev.type === 'csat' ? '#10b981' : ev.type === 'sla_overdue' || ev.type === 'notification_queued' ? '#f59e0b' : '#64748b';
          const label = TIMELINE_LABELS[ev.type] || String(ev.type || 'update').replace(/_/g, ' ');
          return `<li style="position:relative;padding-left:20px;font-size:13px;line-height:1.5">
            <span style="position:absolute;left:0;top:6px;width:9px;height:9px;border-radius:50%;background:${dotColor}"></span>
            <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap">
              <strong>${escapeHtml(label)}</strong>
              <span class="muted" style="font-size:11.5px">${escapeHtml(fmtDate(ev.created_at, tz))}</span>
            </div>
            <div class="muted" style="font-size:12px">${escapeHtml(ev.actor || 'system')}</div>
            ${ev.message ? `<div style="margin-top:3px;white-space:pre-wrap;color:#344054">${escapeHtml(ev.message)}</div>` : ''}
          </li>`;
        })
        .join('')}</ul>`
    : `<p class="muted" style="font-size:13px">No timeline activity recorded yet.</p>`;

  const assignCard = canManageTickets
    ? `<div class="card" style="margin-bottom:16px">
        <div class="split" style="margin-bottom:6px">
          <h3 style="margin:0">Assign &amp; update</h3>
          <a class="muted" href="/dashboard/technicians" style="font-size:12px">Manage technicians &rarr;</a>
        </div>
        <p class="card-sub" style="margin-top:2px">Pick a technician and a response duration. Technician (with a no-login link), customer and support group are notified automatically.</p>
        <form method="post" action="${escapeHtml(url)}/update" ${query.assign === '1' ? 'data-autofocus-assign="1"' : ''}>
          <div class="field"><label for="assign-tech">Technician</label>
            <select class="input" id="assign-tech" name="assigned_technician_id">${technicianOptionsFor(technicians, staff, currentTechId)}</select>
            ${technicians.length === 0 ? `<div class="hint">No technicians yet. <a href="/dashboard/technicians">Add one (Name + WhatsApp number)</a>.</div>` : ''}
          </div>
          <div class="field"><label for="assign-duration">Response duration</label>
            <select class="input" id="assign-duration" name="sla_minutes">${ticketSlaOptions(ticket.sla_minutes || 60)}</select>
          </div>
          <div class="grid grid-2">
            <div class="field"><label>Status</label><select class="input" name="status">
              ${['new', 'open', 'in_progress', 'resolved', 'closed'].map((s) => `<option value="${s}" ${ticket.status === s ? 'selected' : ''}>${s.replace('_', ' ')}</option>`).join('')}
            </select></div>
            <div class="field"><label>Priority</label><select class="input" name="priority">
              ${['low', 'normal', 'high', 'urgent'].map((p) => `<option value="${p}" ${ticket.priority === p ? 'selected' : ''}>${p}</option>`).join('')}
            </select></div>
          </div>
          <button class="btn btn-primary" type="submit" style="margin-top:6px">Save &amp; notify</button>
        </form>
        ${query.assign === '1' ? `<script>document.getElementById('assign-tech')?.focus();</script>` : ''}
      </div>`
    : `<div class="card" style="margin-bottom:16px"><h3 style="margin-top:0">Read-only access</h3><p class="card-sub" style="margin:0">Only workspace owners and admins can assign technicians, change status, or send replies.</p></div>`;

  const replyCard = canManageTickets
    ? `<div class="card" style="margin-bottom:16px">
        <h3 style="margin-top:0">Reply on WhatsApp</h3>
        <p class="card-sub" style="margin-top:2px">Sends directly to ${escapeHtml(displayPhone(ticket.customer_phone || ''))} and logs to the timeline and group.</p>
        <form method="post" action="${escapeHtml(url)}/reply">
          <div class="field"><textarea class="input" name="reply" rows="4" required placeholder="Type your reply — it is sent to the customer on WhatsApp"></textarea></div>
          <button class="btn btn-primary" type="submit">Send WhatsApp reply</button>
        </form>
      </div>`
    : '';

  return layout({
    title: `${ref} · ${ticket.subject}`,
    user,
    active: 'tickets',
    body: `
      ${flashFromQuery(query)}
      ${retryBanner}
      <div class="card" style="border-left:5px solid ${state.color};margin-bottom:16px;padding:16px 20px">
        <div class="split" style="flex-wrap:wrap">
          <div>
            <a class="muted" href="/dashboard/tickets" style="font-size:13px;text-decoration:none">&larr; All tickets</a>
            <h2 style="margin:6px 0 6px">${escapeHtml(ticket.subject)}</h2>
            <div class="btn-row" style="gap:8px;flex-wrap:wrap">
              <span class="mono pill">${escapeHtml(ref)}</span>
              <span class="pill" style="background:${state.tint};color:${state.text};border-color:${state.color}44">${escapeHtml(state.label)}</span>
              ${statusBadge}
              ${priorityBadge}
              <span class="pill">${escapeHtml(ticket.category || 'general')}</span>
              ${csatBadge}
              <span class="muted" style="font-size:12.5px">Received ${escapeHtml(fmtDate(ticket.created_at, tz))}</span>
            </div>
          </div>
          <div class="btn-row">
            <button type="button" class="btn btn-ghost btn-sm" data-copy="${escapeHtml(ticket.message)}" data-label="Copy message">Copy message</button>
            <button type="button" class="btn btn-ghost btn-sm" data-copy="${escapeHtml(ticket.customer_phone || '')}" data-label="Copy phone">Copy phone</button>
          </div>
        </div>
      </div>

      <div class="grid grid-2" style="align-items:start;gap:16px">
        <div>
          <div class="card" style="margin-bottom:16px">
            <div class="split">
              <h3 style="margin:0">Customer message</h3>
              <span class="muted" style="font-size:13px">${escapeHtml(ticket.customer_name || 'Unknown customer')} · <span class="mono">${escapeHtml(displayPhone(ticket.customer_phone || ''))}</span>${ticket.customer_email ? ` · ${escapeHtml(ticket.customer_email)}` : ''}</span>
            </div>
            <div class="code" style="white-space:pre-wrap;margin-top:12px;font-size:14px;line-height:1.6">${escapeHtml(ticket.message)}</div>
            <div class="btn-row" style="margin-top:10px">
              <button type="button" class="btn btn-ghost btn-sm" data-copy="${escapeHtml(ticket.customer_phone || '')}" data-label="Copy phone">Copy customer phone</button>
              <a class="btn btn-ghost btn-sm" href="${escapeHtml(config.publicUrl)}/support/${escapeHtml(ticket.support_slug || '')}" target="_blank" rel="noreferrer" style="${ticket.support_slug ? '' : 'display:none'}">Public support page</a>
            </div>
          </div>

          ${replyCard}

          <div class="card">
            <div class="split" style="margin-bottom:12px">
              <h3 style="margin:0">Ticket timeline</h3>
              <span class="pill">${events.length} event${events.length === 1 ? '' : 's'}</span>
            </div>
            ${timelineHtml}
          </div>
        </div>

        <div>
          ${assignCard}

          <div class="card">
            <h3 style="margin-top:0">Assignment details</h3>
            <p style="margin:6px 0"><strong>Assigned to:</strong> ${escapeHtml(ticketAssigneeLabel(ticket))}${ticket.technician_phone ? ` <span class="mono muted">(${escapeHtml(displayPhone(ticket.technician_phone))})</span>` : ''}</p>
            <p style="margin:6px 0"><strong>Response target:</strong> ${ticket.sla_due_at ? `${escapeHtml(formatWhen(ticket.sla_due_at, tz))}${ticket.sla_minutes ? ` (${escapeHtml(formatDuration(ticket.sla_minutes))})` : ''}` : 'Not set'}</p>
            ${ticket.assigned_by ? `<p style="margin:6px 0"><strong>Assigned by:</strong> ${escapeHtml(ticket.assigned_by)}</p>` : ''}
            ${ticket.confirmed_at ? `<p style="margin:6px 0"><strong>Customer confirmed:</strong> ${escapeHtml(formatWhen(ticket.confirmed_at, tz))}</p>` : ''}
            ${ticket.resolved_at ? `<p style="margin:6px 0"><strong>Resolved:</strong> ${escapeHtml(formatWhen(ticket.resolved_at, tz))}</p>` : ''}
            ${ticket.csat ? `<div style="margin-top:10px;padding:10px 12px;border-radius:10px;background:${ticket.csat === 'good' ? '#ecfdf3;border:1px solid #abefc6' : '#fffbeb;border:1px solid #fde68a'}">
              <div style="font-weight:700;font-size:13px">${ticket.csat === 'good' ? '👍 Rated Good' : '👎 Needs work'}${ticket.csat_at ? ` <span class="muted" style="font-weight:400;font-size:11.5px">· ${escapeHtml(formatWhen(ticket.csat_at, tz))}</span>` : ''}</div>
              ${ticket.csat_comment ? `<div style="font-size:13px;margin-top:4px;color:#344054;white-space:pre-wrap">“${escapeHtml(ticket.csat_comment)}”</div>` : ''}
            </div>` : ''}
            ${canManageTickets && activeLink?.url ? `<div style="margin-top:12px;padding:10px 12px;border-radius:10px;background:#f8fafc;border:1px solid var(--line)">
              <div class="muted" style="font-size:11.5px;margin-bottom:6px">Technician no-login link (scoped to this ticket only)</div>
              <div class="btn-row">
                <button type="button" class="btn btn-ghost btn-sm" data-copy="${escapeHtml(activeLink.url)}" data-label="Copy link">Copy link</button>
                <a class="btn btn-ghost btn-sm" href="${escapeHtml(activeLink.url)}" target="_blank" rel="noreferrer">Open</a>
              </div>
            </div>` : ''}
            ${canManageTickets && customerLink ? `<div style="margin-top:10px;padding:10px 12px;border-radius:10px;background:#f8fafc;border:1px solid var(--line)">
              <div class="muted" style="font-size:11.5px;margin-bottom:6px">Customer Track &amp; Reply link</div>
              <div class="btn-row">
                <button type="button" class="btn btn-ghost btn-sm" data-copy="${escapeHtml(customerLink)}" data-label="Copy link">Copy link</button>
                <a class="btn btn-ghost btn-sm" href="${escapeHtml(customerLink)}" target="_blank" rel="noreferrer">Open</a>
              </div>
            </div>` : ''}
            ${canManageTickets ? `<form method="post" action="${escapeHtml(url)}/delete" style="margin-top:14px" data-confirm="Delete this ticket? This cannot be undone." data-confirm-label="Delete ticket" data-confirm-danger="1">
              <button class="btn btn-ghost btn-sm" type="submit">Delete ticket</button>
            </form>` : ''}
          </div>
        </div>
      </div>
    `,
  });
}

export function ticketsPage({
  user,
  rows,
  staff,
  technicians = [],
  filters,
  stats,
  canManageTickets = true,
  query = {},
  page = 1,
  hasNext = false,
}) {
  const activeTab = filters.tab || 'all';
  const statusOptions = ['', 'new', 'open', 'in_progress', 'resolved', 'closed']
    .map((s) => `<option value="${s}" ${filters.status === s ? 'selected' : ''}>${s ? s.replace('_', ' ') : 'All statuses'}</option>`)
    .join('');
  const priorityOptions = ['', 'low', 'normal', 'high', 'urgent']
    .map((p) => `<option value="${p}" ${filters.priority === p ? 'selected' : ''}>${p ? p : 'All priorities'}</option>`)
    .join('');
  const techList = technicians.length ? technicians : staff;
  const assigneeOptions = ['', '__unassigned', ...techList.map((s) => s.id)]
    .map((id) => {
      if (id === '') return `<option value="" ${filters.assignee === '' ? 'selected' : ''}>All assignees</option>`;
      if (id === '__unassigned') return `<option value="__unassigned" ${filters.assignee === '__unassigned' ? 'selected' : ''}>Unassigned only</option>`;
      const found = techList.find((s) => s.id === id);
      const label = found?.name || found?.full_name || found?.email || id;
      return `<option value="${escapeHtml(id)}" ${filters.assignee === id ? 'selected' : ''}>${escapeHtml(label)}</option>`;
    })
    .join('');

  const quickAssignForm = (ticket, ref) => {
    if (!canManageTickets || ticket.status === 'resolved' || ticket.status === 'closed') {
      return `<span>${escapeHtml(ticketAssigneeLabel(ticket))}</span>`;
    }
    const currentId = ticket.assigned_technician_id || '';
    if (!technicians.length) {
      return `<a href="/dashboard/technicians" class="muted" style="font-size:12px">+ Add technician</a>`;
    }
    const opts = `<option value="">Unassigned</option>` + technicians
      .map((t) => `<option value="${escapeHtml(t.id)}" ${currentId === t.id ? 'selected' : ''}>${escapeHtml(t.name)}</option>`)
      .join('');
    return `<form method="post" action="/dashboard/tickets/${encodeURIComponent(ref)}/assign" style="display:flex;gap:6px;align-items:center" data-quick-assign>
      <input type="hidden" name="return_to" value="/dashboard/tickets${activeTab !== 'all' ? `?tab=${encodeURIComponent(activeTab)}` : ''}" />
      <select class="input" name="technician_id" style="padding:6px 28px 6px 8px;font-size:12px;min-width:130px" onchange="this.form.submit()" aria-label="Assign technician for ${escapeHtml(ref)}">${opts}</select>
    </form>`;
  };

  const isReviewsTab = activeTab === 'reviews';
  const reviewsPct = stats.reviewsTotal ? Math.round((Number(stats.reviewsGood || 0) / Number(stats.reviewsTotal)) * 100) : null;

  const rowsHtml = rows.length
    ? isReviewsTab
      ? rows
          .map((ticket) => {
            const ref = `TKT-${String(ticket.id).slice(0, 8).toUpperCase()}`;
            const href = `/dashboard/tickets/${encodeURIComponent(ref)}`;
            const good = ticket.csat === 'good';
            return `<tr style="cursor:pointer;border-left:4px solid ${good ? '#10b981' : '#f59e0b'}" data-ticket-row="${escapeHtml(href)}">
              <td class="nowrap">${escapeHtml(ticket.csat_at ? fmtDate(ticket.csat_at, user.tenant.timezone) : fmtDate(ticket.updated_at, user.tenant.timezone))}<br /><span class="mono muted" style="font-size:11px">${escapeHtml(ref)}</span></td>
              <td><strong>${escapeHtml(ticket.customer_name || '—')}</strong><br /><span class="mono muted" style="font-size:12px">${escapeHtml(displayPhone(ticket.customer_phone || ''))}</span></td>
              <td><a href="${escapeHtml(href)}" style="font-weight:700;text-decoration:none">${escapeHtml(ticket.subject)}</a>${ticket.csat_comment ? `<br /><span style="font-size:12.5px;color:#344054">“${escapeHtml(ticket.csat_comment)}”</span>` : '<br /><span class="muted" style="font-size:12px">No written comment</span>'}</td>
              <td><span class="pill" style="background:${good ? '#ecfdf3;color:#067647;border-color:#abefc6' : '#fffbeb;color:#92400e;border-color:#fde68a'}">${good ? '👍 Good' : '👎 Needs work'}</span></td>
              <td>${escapeHtml(ticketAssigneeLabel(ticket))}</td>
              <td class="right"><a class="btn btn-ghost btn-sm" href="${escapeHtml(href)}">Open &rarr;</a></td>
            </tr>`;
          })
          .join('')
      : rows
          .map((ticket) => {
            const ref = `TKT-${String(ticket.id).slice(0, 8).toUpperCase()}`;
            const href = `/dashboard/tickets/${encodeURIComponent(ref)}`;
            const state = ticketColorState(ticket);
            return `<tr style="cursor:pointer;border-left:4px solid ${state.color}" data-ticket-row="${escapeHtml(href)}">
              <td class="nowrap">${escapeHtml(fmtDate(ticket.created_at, user.tenant.timezone))}<br /><span class="mono muted" style="font-size:11px">${escapeHtml(ref)}</span></td>
              <td><strong>${escapeHtml(ticket.customer_name || '—')}</strong><br /><span class="mono muted" style="font-size:12px">${escapeHtml(displayPhone(ticket.customer_phone || ''))}</span></td>
              <td><a href="${escapeHtml(href)}" style="font-weight:700;text-decoration:none">${escapeHtml(ticket.subject)}</a><br /><span class="muted" style="font-size:12px">${escapeHtml(String(ticket.message || '').replace(/\s+/g, ' ').slice(0, 85))}${String(ticket.message || '').length > 85 ? '…' : ''}</span></td>
              <td><span class="pill" style="background:${state.tint};color:${state.text};border-color:${state.color}44">${escapeHtml(state.label)}</span><br /><span class="muted" style="font-size:11px">${escapeHtml(ticket.status.replace('_', ' '))}${ticket.priority && ticket.priority !== 'normal' ? ` · ${escapeHtml(ticket.priority)}` : ''}${ticket.csat ? ` · ${ticket.csat === 'good' ? '👍' : '👎'}` : ''}</span></td>
              <td>${quickAssignForm(ticket, ref)}${ticket.sla_due_at ? `<div class="muted" style="font-size:11px;margin-top:4px">due ${escapeHtml(formatWhen(ticket.sla_due_at, user.tenant.timezone))}</div>` : ''}</td>
              <td class="right"><a class="btn btn-ghost btn-sm" href="${escapeHtml(href)}">Open &rarr;</a></td>
            </tr>`;
          })
          .join('')
    : `<tr><td colspan="6"><div class="empty">${isReviewsTab ? 'No customer reviews yet. When a ticket is resolved, customers receive a one-tap rating link on WhatsApp.' : 'No tickets match this filter. Share your support page link from Settings and customers can raise tickets there.'}</div></td></tr>`;

  const cardsHtml = rows.length
    ? rows
        .map((ticket) => {
          const ref = `TKT-${String(ticket.id).slice(0, 8).toUpperCase()}`;
          const href = `/dashboard/tickets/${encodeURIComponent(ref)}`;
          const state = ticketColorState(ticket);
          return `<div class="tkt-card" style="border-left:5px solid ${state.color}">
            <div class="split" style="margin-bottom:6px">
              <span class="mono muted" style="font-size:11.5px">${escapeHtml(ref)} · ${escapeHtml(fmtAgo(ticket.created_at))}</span>
              <span class="pill" style="background:${state.tint};color:${state.text};border-color:${state.color}44">${escapeHtml(state.label)}</span>
            </div>
            <a href="${escapeHtml(href)}" style="font-weight:800;font-size:15px;color:var(--ink);display:block;margin-bottom:4px">${escapeHtml(ticket.subject)}</a>
            <div class="muted" style="font-size:12.5px;margin-bottom:8px">${escapeHtml(ticket.customer_name || 'Customer')} · <span class="mono">${escapeHtml(displayPhone(ticket.customer_phone || ''))}</span></div>
            <div style="font-size:13px;color:#475467;margin-bottom:10px">${escapeHtml(String(ticket.message || '').replace(/\s+/g, ' ').slice(0, 110))}${String(ticket.message || '').length > 110 ? '…' : ''}</div>
            <div class="split" style="gap:8px;align-items:center">
              <div style="flex:1;min-width:140px">${quickAssignForm(ticket, ref)}</div>
              <a class="btn btn-ghost btn-sm" href="${escapeHtml(href)}">Open &rarr;</a>
            </div>
          </div>`;
        })
        .join('')
    : `<div class="empty">No tickets match this filter.</div>`;

  const tabLink = (key, label, count, dotColor) => {
    const active = activeTab === key;
    const href = key === 'all' ? '/dashboard/tickets' : `/dashboard/tickets?tab=${key}`;
    return `<a href="${href}" class="tkt-tab${active ? ' active' : ''}">
      <span style="width:8px;height:8px;border-radius:50%;background:${dotColor};display:inline-block"></span>
      <span>${label}</span>
      <span class="tkt-tab-count">${count}</span>
    </a>`;
  };

  const baseParams = new URLSearchParams();
  if (activeTab !== 'all') baseParams.set('tab', activeTab);
  if (filters.status) baseParams.set('status', filters.status);
  if (filters.priority) baseParams.set('priority', filters.priority);
  if (filters.assignee) baseParams.set('assignee', filters.assignee);
  const prevQuery = new URLSearchParams(baseParams);
  prevQuery.set('page', String(Math.max(1, page - 1)));
  const nextQuery = new URLSearchParams(baseParams);
  nextQuery.set('page', String(page + 1));

  const statCard = (label, value, hint, color) =>
    `<div class="card" style="padding:16px;border-top:3px solid ${color}"><div class="muted" style="font-size:12px">${label}</div><div style="font-size:26px;font-weight:800">${value}</div><div class="muted" style="font-size:12px">${hint}</div></div>`;

  return layout({
    title: 'Support Tickets',
    user,
    active: 'tickets',
    body: `
      <style>
        .tkt-tabs{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px}
        .tkt-tab{display:inline-flex;align-items:center;gap:8px;padding:9px 14px;border-radius:999px;background:#fff;border:1px solid var(--line-strong);color:var(--ink-2);font-size:13px;font-weight:700;text-decoration:none}
        .tkt-tab:hover{background:var(--blue-tint-2);border-color:#b9cdf7;text-decoration:none}
        .tkt-tab.active{background:var(--blue-tint);border-color:var(--blue);color:var(--blue-ink)}
        .tkt-tab-count{background:rgba(15,27,61,.08);padding:1px 7px;border-radius:999px;font-size:11.5px}
        .tkt-tab.active .tkt-tab-count{background:rgba(29,78,216,.15)}
        .tkt-cards{display:none;gap:12px}
        .tkt-card{background:#fff;border:1px solid var(--line);border-radius:14px;padding:14px;box-shadow:var(--shadow-sm)}
        .tkt-legend{display:flex;gap:12px;flex-wrap:wrap;font-size:12px;color:var(--muted)}
        .tkt-legend span{display:inline-flex;align-items:center;gap:5px}
        .tkt-legend i{width:8px;height:8px;border-radius:50%;display:inline-block}
        @media (max-width:860px){
          .tkt-table-wrap{display:none}
          .tkt-cards{display:grid}
        }
      </style>
      ${flashFromQuery(query)}
      ${stats.pendingRetries ? `<div class="alert alert-warn">${stats.pendingRetries} ticket WhatsApp alert${stats.pendingRetries === 1 ? ' is' : 's are'} queued for retry while WhatsApp reconnects.</div>` : ''}
      <div class="split" style="margin-bottom:14px">
        <div>
          <h2 style="margin:0">Support Tickets</h2>
          <p class="card-sub" style="margin:4px 0 0">Colour-coded by urgency. Assign a technician in one click — technician, customer, and support group are updated on WhatsApp automatically.</p>
        </div>
        <div class="btn-row">
          <a class="btn btn-ghost btn-sm" href="/dashboard/tickets?tab=reviews">Reviews (${stats.reviewsTotal || 0})</a>
          ${canManageTickets ? `<a class="btn btn-sm" href="/dashboard/technicians">Technicians (${technicians.length})</a>` : `<span class="pill">Read-only</span>`}
        </div>
      </div>

      <div class="grid grid-4" style="margin-bottom:16px">
        ${statCard('Unassigned', stats.unassigned, 'need action now', '#ef4444')}
        ${statCard('Overdue / due soon', stats.overdue || 0, 'SLA at risk', '#f59e0b')}
        ${statCard('In progress', stats.openCount, 'assigned & active', '#2563eb')}
        ${statCard('Resolved / closed', stats.resolvedCount, 'completed', '#10b981')}
      </div>

      <div class="split" style="margin-bottom:10px;align-items:center">
        <div class="tkt-tabs" style="margin-bottom:0">
          ${tabLink('unassigned', 'Unassigned', stats.unassigned, '#ef4444')}
          ${tabLink('overdue', 'Overdue / due soon', stats.overdue || 0, '#f59e0b')}
          ${tabLink('reviews', reviewsPct != null ? `Reviews (${reviewsPct}%)` : 'Reviews', stats.reviewsTotal || 0, '#10b981')}
          ${tabLink('all', 'All tickets', stats.total, '#2563eb')}
        </div>
        <div class="tkt-legend">
          <span><i style="background:#ef4444"></i>Unassigned</span>
          <span><i style="background:#f59e0b"></i>SLA overdue / soon</span>
          <span><i style="background:#2563eb"></i>Assigned / active</span>
          <span><i style="background:#10b981"></i>Resolved</span>
        </div>
      </div>

      <div class="card" style="margin-bottom:16px">
        <form method="get" action="/dashboard/tickets">
          ${activeTab !== 'all' ? `<input type="hidden" name="tab" value="${escapeHtml(activeTab)}" />` : ''}
          <div class="grid grid-4">
            <div class="field" style="margin:0"><label>Status</label><select class="input" name="status">${statusOptions}</select></div>
            <div class="field" style="margin:0"><label>Priority</label><select class="input" name="priority">${priorityOptions}</select></div>
            <div class="field" style="margin:0"><label>Assignee</label><select class="input" name="assignee">${assigneeOptions}</select></div>
            <div class="field" style="margin:0;display:flex;align-items:flex-end;gap:8px"><button class="btn" type="submit">Filter</button><a class="btn btn-ghost" href="/dashboard/tickets">Reset</a></div>
          </div>
        </form>
      </div>

      <div class="card">
        <div class="split"><div><h2>${isReviewsTab ? 'Customer Reviews' : 'Tickets'}</h2><p class="card-sub" style="margin:0">${isReviewsTab ? `${stats.reviewsGood || 0} positive · ${stats.reviewsBad || 0} needs work${reviewsPct != null ? ` · ${reviewsPct}% satisfaction` : ''}` : `Page ${page} · ${rows.length} shown · click any ticket to open its timeline`}</p></div><span class="pill">${isReviewsTab ? `${stats.reviewsTotal || 0} reviews` : `${stats.total} total`}</span></div>
        <div class="table-wrap tkt-table-wrap" style="margin-top:12px"><table>
          <thead><tr><th>${isReviewsTab ? 'Rated' : 'Received'}</th><th>Customer</th><th>${isReviewsTab ? 'Ticket &amp; comment' : 'Ticket'}</th><th>${isReviewsTab ? 'Rating' : 'Status'}</th><th>${isReviewsTab ? 'Technician' : 'Assigned to'}</th><th></th></tr></thead>
          <tbody>${rowsHtml}</tbody>
        </table></div>
        <div class="tkt-cards" style="margin-top:12px">${cardsHtml}</div>
        <script>
          document.querySelectorAll('[data-ticket-row]').forEach(function (row) {
            row.addEventListener('click', function (event) {
              if (event.target.closest('a, button, input, select, textarea, form')) return;
              window.location.href = row.dataset.ticketRow;
            });
          });
        </script>
        <div class="split" style="margin-top:12px">
          <div>${page > 1 ? `<a class="btn btn-ghost btn-sm" href="/dashboard/tickets?${prevQuery.toString()}">Previous</a>` : ''}</div>
          <div>${hasNext ? `<a class="btn btn-ghost btn-sm" href="/dashboard/tickets?${nextQuery.toString()}">Next</a>` : ''}</div>
        </div>
      </div>
    `,
  });
}
