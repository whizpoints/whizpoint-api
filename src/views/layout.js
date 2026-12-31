import { APP_NAME, APP_TAGLINE, brandAsset } from '../config.js';
import { canAccessSection, roleBucket } from '../access.js';

export function escapeHtml(value = '') {
  return String(value).replace(/[&<>"']/g, (char) => {
    switch (char) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return '&#39;';
    }
  });
}

export function fmtDate(iso, timeZone = 'Africa/Nairobi') {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  try {
    return new Intl.DateTimeFormat('en-GB', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone,
    }).format(date);
  } catch {
    return date.toISOString();
  }
}

export function fmtAgo(iso) {
  if (!iso) return 'never';
  const diff = Date.now() - new Date(iso).getTime();
  if (Number.isNaN(diff)) return 'never';
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

const STATUS_TONES = {
  online: 'ok',
  sent: 'ok',
  delivered: 'ok',
  paid: 'ok',
  linked: 'ok',
  active: 'ok',
  connecting: 'warn',
  hydrating: 'warn',
  reconnecting: 'warn',
  queued: 'warn',
  sending: 'warn',
  pending: 'warn',
  unclaimed: 'info',
  claimed: 'info',
  linking: 'info',
  skipped: 'muted',
  failed: 'bad',
  error: 'bad',
  conflict: 'bad',
  logged_out: 'bad',
  revoked: 'bad',
  degraded: 'warn',
};

export function badge(status, customLabel) {
  const tone = STATUS_TONES[status] || 'muted';
  const label = customLabel || String(status || 'unknown').replace(/_/g, ' ');
  return `<span class="badge badge-${tone}"><span class="dot"></span>${escapeHtml(label)}</span>`;
}

export function flashFromQuery(query = {}) {
  const parts = [];
  if (query.ok) parts.push(`<div class="alert alert-ok">${escapeHtml(query.ok)}</div>`);
  if (query.err) parts.push(`<div class="alert alert-bad">${escapeHtml(query.err)}</div>`);
  return parts.join('');
}

/* ------------------------------- Icons -------------------------------- */

const ICONS = {
  overview:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/></svg>',
  session:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="2.5" width="12" height="19" rx="3"/><path d="M10 5.5h4"/><circle cx="12" cy="17.5" r="1"/></svg>',
  messages:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8 8 0 0 1-8 8H7l-4 3v-6a8 8 0 0 1 8-13h2a8 8 0 0 1 8 8Z"/><path d="M8.5 11h7M8.5 14.5h4"/></svg>',
  users:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
  ticket:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z"/><path d="M13 5v2M13 17v2M13 11v2"/></svg>',
  test:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 3h6M10 3v6.5L4.8 18a2 2 0 0 0 1.7 3h11a2 2 0 0 0 1.7-3L14 9.5V3"/><path d="M7.2 15.5h9.6"/><circle cx="9.5" cy="18" r="1"/><circle cx="14" cy="17.5" r="1"/></svg>',
  keys:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="7.5" cy="15.5" r="4"/><path d="m10.5 12.5 8-8M16 6l2.5 2.5M13.5 8.5 16 11"/></svg>',
  templates:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M3 9h18M8 9v11"/></svg>',
  docs:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5v-16Z"/><path d="M4 18.5A2.5 2.5 0 0 1 6.5 16H20"/></svg>',
  settings:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2.2"/><circle cx="9" cy="17" r="2.2"/></svg>',
  team:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8.5" cy="10" r="2"/><path d="M5.5 16.5c.5-1.8 1.6-2.5 3-2.5s2.5.7 3 2.5"/><path d="M14 9h4.5M14 12.5h4.5"/></svg>',
  logs:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12h4l2.5-6.5 4 13L16 12h5"/></svg>',
  bolt:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2 4.5 13.5H11L9.5 22 19 10h-6.5L13 2Z"/></svg>',
  shield:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 5 6v5.5c0 4.5 3 8 7 9.5 4-1.5 7-5 7-9.5V6l-7-3Z"/><path d="m9 12 2 2 4-4"/></svg>',
};

function icon(name) {
  return `<span class="nav-icon" aria-hidden="true">${ICONS[name] || ICONS.overview}</span>`;
}

const NAV = [
  {
    label: 'Workspace',
    items: [
      { href: '/dashboard', label: 'Overview', key: 'overview', icon: 'overview' },
      { href: '/dashboard/session', label: 'WhatsApp Management', key: 'session', icon: 'session' },
      { href: '/dashboard/test', label: 'Test Sender', key: 'test', icon: 'test' },
      { href: '/dashboard/messages', label: 'Delivery Reports', key: 'messages', icon: 'messages' },
      { href: '/dashboard/customers', label: 'Customers', key: 'customers', icon: 'users' },
      { href: '/dashboard/bulk', label: 'Bulk Messaging', key: 'bulk', icon: 'bolt' },
      { href: '/dashboard/tickets', label: 'Support Tickets', key: 'tickets', icon: 'ticket' },
    ],
  },
  {
    label: 'Developer',
    items: [
      { href: '/dashboard/api-keys', label: 'API Keys', key: 'keys', icon: 'keys' },
      { href: '/dashboard/templates', label: 'Message Types', key: 'templates', icon: 'templates' },
      { href: '/docs', label: 'Integration Docs', key: 'docs', icon: 'docs' },
    ],
  },
  {
    label: 'Account',
    items: [
      { href: '/dashboard/team', label: 'Team & Users', key: 'team', icon: 'team' },
      { href: '/dashboard/logs', label: 'System Logs', key: 'logs', icon: 'logs' },
      { href: '/dashboard/settings', label: 'Account Settings', key: 'settings', icon: 'settings' },
    ],
  },
];

function brandMarkup({ publicBrand = false, dark = false, showTagline = true } = {}) {
  // Full logo (emblem + wordmark) for website header, emails, login and footer.
  // Use the white-wordmark variant on dark surfaces such as the footer and auth aside.
  const logo = brandAsset(dark ? 'logo-light.png' : 'logo.png');
  return `<a class="brand${publicBrand ? ' brand-public' : ''}" href="/" aria-label="${APP_NAME}">
    <img class="brand-logo" src="${logo}" alt="${APP_NAME}" />
  </a>`;
}

function sidebarNav(active, user) {
  return NAV.map((group) => {
    const items = group.items.filter((item) => canAccessSection(user, item.key));
    if (!items.length) return '';
    return `<div class="nav-group">
      <span class="nav-group-label">${escapeHtml(group.label)}</span>
      ${items
        .map(
          (item) =>
            `<a class="nav-item ${active === item.key ? 'active' : ''}" href="${item.href}">${icon(item.icon)}<span>${escapeHtml(item.label)}</span></a>`,
        )
        .join('')}
    </div>`;
  }).join('');
}

const PUBLIC_LINKS = [
  { href: '/', label: 'Product', key: 'home' },
  { href: '/#messages', label: 'Message types', key: 'types' },
  { href: '/#how-it-works', label: 'How it works', key: 'how' },
  { href: '/docs', label: 'Docs', key: 'docs' },
  { href: '/linker', label: 'Session Linker', key: 'linker' },
];

function publicNav(user, active) {
  const links = PUBLIC_LINKS.map(
    (item) => `<a class="pnav-link ${active === item.key ? 'active' : ''}" href="${item.href}">${escapeHtml(item.label)}</a>`,
  ).join('');
  const actions = user
    ? `<a class="pnav-signin" href="/dashboard">Open dashboard</a><a class="btn btn-sm" href="/dashboard">Console</a>`
    : `<a class="pnav-signin" href="/login">Sign in</a><a class="btn btn-gold btn-sm" href="/register">Get started</a>`;

  return `<header class="pnav">
    <div class="pnav-inner">
      ${brandMarkup({ publicBrand: true })}
      <nav class="pnav-links" aria-label="Public navigation">${links}</nav>
      <div class="pnav-actions">${actions}</div>
      <button class="icon-btn pnav-toggle" type="button" data-public-toggle aria-label="Open menu" aria-expanded="false">
        <span class="bars"><i></i><i></i><i></i></span>
      </button>
    </div>
    <div class="pnav-mobile">
      <nav class="pnav-mobile-links">${links}</nav>
      <div class="pnav-mobile-actions">${actions}</div>
    </div>
  </header>`;
}

function publicFooter() {
  return `<footer class="pfooter">
    <div class="pfooter-inner">
      <div class="pfooter-brand">
        ${brandMarkup({ publicBrand: true, dark: true })}
        <p>API-first WhatsApp messaging for invoices, receipts, reminders and service notices. Built for billing platforms and customer portals.</p>
      </div>
      <div class="pfooter-cols">
        <div>
          <span class="pfooter-title">Product</span>
          <a href="/#features">Features</a>
          <a href="/#messages">Message types</a>
          <a href="/#how-it-works">How it works</a>
          <a href="/#security">Security</a>
        </div>
        <div>
          <span class="pfooter-title">Developers</span>
          <a href="/docs">Integration docs</a>
          <a href="/docs#authentication">Authentication</a>
          <a href="/docs#webhooks">Webhooks</a>
          <a href="/linker">Session Linker</a>
        </div>
        <div>
          <span class="pfooter-title">Account</span>
          <a href="/login">Sign in</a>
          <a href="/register">Create account</a>
          <a href="/dashboard/api-keys">API keys</a>
          <a href="/health">Status</a>
        </div>
      </div>
    </div>
    <div class="pfooter-bottom">
      <span>© ${new Date().getFullYear()} ${APP_NAME}. ${APP_TAGLINE}.</span>
      <span>Secure sessions · Signed webhooks · Per-key rate limits</span>
    </div>
  </footer>`;
}

const SCRIPTS = `
<script>
  function wpToast(message) {
    var toast = document.querySelector('.toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.className = 'toast';
      toast.setAttribute('role', 'status');
      document.body.appendChild(toast);
    }
    toast.textContent = message;
    requestAnimationFrame(function () { toast.classList.add('show'); });
    clearTimeout(toast._hideTimer);
    toast._hideTimer = setTimeout(function () { toast.classList.remove('show'); }, 2400);
  }

  function wpConfirm(message, confirmLabel, danger) {
    return new Promise(function (resolve) {
      var overlay = document.createElement('div');
      overlay.className = 'confirm-overlay';
      overlay.innerHTML = '<div class="confirm-card" role="alertdialog" aria-modal="true" aria-label="Please confirm">' +
        '<div class="confirm-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4M12 17h.01"/></svg></div>' +
        '<h3>Please confirm</h3><p class="confirm-text"></p>' +
        '<div class="confirm-actions"><button type="button" class="btn btn-ghost" data-choice="0">Cancel</button>' +
        '<button type="button" class="btn" data-choice="1"></button></div></div>';
      overlay.querySelector('.confirm-text').textContent = message;
      var confirmBtn = overlay.querySelector('[data-choice="1"]');
      confirmBtn.textContent = confirmLabel || 'Confirm';
      if (danger) confirmBtn.classList.add('btn-danger');
      document.body.appendChild(overlay);
      requestAnimationFrame(function () { overlay.classList.add('show'); });
      var cancelBtn = overlay.querySelector('[data-choice="0"]');
      function finish(value) {
        overlay.classList.remove('show');
        document.removeEventListener('keydown', onKey, true);
        setTimeout(function () { overlay.remove(); }, 180);
        resolve(value);
      }
      function onKey(event) {
        if (event.key === 'Escape') { event.preventDefault(); finish(false); }
      }
      document.addEventListener('keydown', onKey, true);
      overlay.addEventListener('click', function (event) {
        if (event.target === overlay) { finish(false); return; }
        var choice = event.target.closest('[data-choice]');
        if (choice) finish(choice.getAttribute('data-choice') === '1');
      });
      cancelBtn.focus();
    });
  }

  document.addEventListener('submit', function (event) {
    var form = event.target;
    if (!form || form.dataset.wpConfirmed) return;
    var submitter = event.submitter || null;
    var message =
      (submitter && submitter.getAttribute('data-confirm')) ||
      form.getAttribute('data-confirm');
    if (!message) return;
    event.preventDefault();
    var label =
      (submitter && submitter.getAttribute('data-confirm-label')) ||
      form.getAttribute('data-confirm-label') ||
      'Confirm';
    var danger =
      (submitter && submitter.getAttribute('data-confirm-danger')) ||
      form.getAttribute('data-confirm-danger');
    wpConfirm(message, label, danger === '1').then(function (ok) {
      if (!ok) return;
      form.dataset.wpConfirmed = '1';
      if (form.requestSubmit) form.requestSubmit(submitter || undefined);
      else form.submit();
    });
  }, true);

  function wpFallbackCopy(value) {
    var area = document.createElement('textarea');
    area.value = value;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (err) { ok = false; }
    area.remove();
    return ok;
  }

  document.addEventListener('click', function (event) {
    var navToggle = event.target.closest('[data-nav-toggle]');
    if (navToggle) {
      document.body.classList.toggle('nav-open');
      navToggle.setAttribute('aria-expanded', document.body.classList.contains('nav-open') ? 'true' : 'false');
    }
    if (event.target.closest('[data-nav-close]')) document.body.classList.remove('nav-open');

    var publicToggle = event.target.closest('[data-public-toggle]');
    if (publicToggle) {
      var header = document.querySelector('.pnav');
      if (header) header.classList.toggle('open');
      publicToggle.setAttribute('aria-expanded', header && header.classList.contains('open') ? 'true' : 'false');
    }
    if (event.target.closest('.pnav-mobile a')) {
      var pheader = document.querySelector('.pnav');
      if (pheader) pheader.classList.remove('open');
    }
    if (event.target.closest('.sidebar a') && document.body.classList.contains('nav-open')) {
      document.body.classList.remove('nav-open');
    }

    var copyButton = event.target.closest('[data-copy]');
    if (copyButton) {
      var value = copyButton.getAttribute('data-copy') || '';
      var label = copyButton.getAttribute('data-label') || 'Copy';
      var done = function () {
        copyButton.textContent = 'Copied';
        setTimeout(function () { copyButton.textContent = label; }, 1400);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(value).then(done).catch(function () {
          if (wpFallbackCopy(value)) done();
          else wpToast('Copy failed — please copy it manually.');
        });
      } else if (wpFallbackCopy(value)) {
        done();
      } else {
        wpToast('Copy failed — please copy it manually.');
      }
    }

    var passwordToggle = event.target.closest('[data-password-toggle]');
    if (passwordToggle) {
      var target = document.getElementById(passwordToggle.getAttribute('data-password-toggle'));
      if (target) {
        var show = target.type === 'password';
        target.type = show ? 'text' : 'password';
        passwordToggle.textContent = show ? 'Hide' : 'Show';
        passwordToggle.setAttribute('aria-pressed', show ? 'true' : 'false');
      }
    }
  });

  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') {
      document.body.classList.remove('nav-open');
      var header = document.querySelector('.pnav');
      if (header) header.classList.remove('open');
    }
  });
</script>`;

export function layout({ title, user, active, body, publicPage = false, wide = false }) {
  if (publicPage) {
    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="theme-color" content="#0f2557" />
  <link rel="icon" href="${brandAsset('favicon.ico')}" sizes="any" />
  <link rel="icon" type="image/png" href="${brandAsset('emblem-32.png')}" sizes="32x32" />
  <link rel="apple-touch-icon" href="${brandAsset('emblem-180.png')}" sizes="180x180" />
  <title>${escapeHtml(title)} · ${APP_NAME}</title>
  <style>${CSS}</style>
</head>
<body class="public-body">
  ${publicNav(user, active)}
  <main class="public-main">${body}</main>
  ${publicFooter()}
  ${SCRIPTS}
</body>
</html>`;
  }

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="theme-color" content="#0f2557" />
  <link rel="icon" href="${brandAsset('favicon.ico')}" sizes="any" />
  <link rel="icon" type="image/png" href="${brandAsset('emblem-32.png')}" sizes="32x32" />
  <link rel="apple-touch-icon" href="${brandAsset('emblem-180.png')}" sizes="180x180" />
  <title>${escapeHtml(title)} · ${APP_NAME}</title>
  <style>${CSS}</style>
</head>
<body class="app-body">
  <div class="nav-scrim" data-nav-close></div>
  <div class="app">
    <aside class="sidebar" id="sidebar">
      <div class="sidebar-head">
        ${brandMarkup({ showTagline: false })}
        <button class="icon-btn sidebar-close" type="button" data-nav-toggle aria-label="Close menu">
          <span class="bars"><i></i><i></i></span>
        </button>
      </div>
      <nav class="nav" aria-label="Dashboard navigation">${sidebarNav(active, user)}</nav>
      <div class="sidebar-foot">
        <div class="user-chip">
          <span class="avatar">${escapeHtml((user?.tenant?.businessName || user?.email || 'W').slice(0, 1).toUpperCase())}</span>
          <span class="user-meta">
            <strong>${escapeHtml(user?.tenant?.businessName || 'Account')}</strong>
            <small>${escapeHtml(user?.email || '')}</small>
          </span>
        </div>
        <form method="post" action="/logout">
          <button class="btn btn-ghost btn-block btn-sm" type="submit">Sign out</button>
        </form>
      </div>
    </aside>

    <div class="app-main">
      <div class="mobile-bar">
        <button class="icon-btn" type="button" data-nav-toggle aria-label="Open menu" aria-expanded="false">
          <span class="bars"><i></i><i></i><i></i></span>
        </button>
        ${brandMarkup({ showTagline: false })}
        ${canAccessSection(user, 'session') ? `<a class="btn btn-ghost btn-sm" href="/linker">Link</a>` : ''}
      </div>

      <header class="topbar">
        <div class="topbar-lead">
          <span class="eyebrow">${escapeHtml(APP_NAME)} console</span>
          <h1>${escapeHtml(title)}</h1>
          <p class="muted">${roleBucket(user) === 'staff' ? 'Your assigned support tickets.' : 'Manage sessions, API keys and message delivery in one place.'}</p>
        </div>
        <div class="topbar-actions">
          ${canAccessSection(user, 'docs') ? `<a class="btn btn-ghost btn-sm" href="/docs">Integration docs</a>` : ''}
          ${canAccessSection(user, 'session') ? `<a class="btn btn-sm" href="/linker">Link a number</a>` : ''}
        </div>
      </header>
      <main class="content${wide ? ' content-wide' : ''}">${body}</main>
      <footer class="app-footer">
        <span>${escapeHtml(APP_NAME)} · ${escapeHtml(APP_TAGLINE)}</span>
        <span>Encrypted sessions · Signed webhooks · API-key auth</span>
      </footer>
    </div>
  </div>
  ${SCRIPTS}
</body>
</html>`;
}

export function authLayout({ title, body, eyebrow = 'Secure console' }) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="theme-color" content="#0f2557" />
  <link rel="icon" href="${brandAsset('favicon.ico')}" sizes="any" />
  <link rel="icon" type="image/png" href="${brandAsset('emblem-32.png')}" sizes="32x32" />
  <link rel="apple-touch-icon" href="${brandAsset('emblem-180.png')}" sizes="180x180" />
  <title>${escapeHtml(title)} · ${APP_NAME}</title>
  <style>${CSS}</style>
</head>
<body class="auth-body">
  <div class="auth-shell">
    <aside class="auth-aside">
      <div class="auth-aside-top">
        ${brandMarkup({ publicBrand: true, dark: true })}
        <span class="pill pill-light">${escapeHtml(eyebrow)}</span>
      </div>
      <div class="auth-aside-copy">
        <h2>WhatsApp messaging that runs <span class="grad-text">on your systems.</span></h2>
        <p>Send invoices, receipts, expiry reminders and service notices from your own billing platform with one authenticated API call.</p>
        <ul class="auth-points">
          <li><span class="auth-check">✓</span> Seven purpose-built message layouts with automatic buttons</li>
          <li><span class="auth-check">✓</span> Multi-tenant WhatsApp sessions with encrypted credentials</li>
          <li><span class="auth-check">✓</span> Signed webhooks for Pay Now, Cancel and delivery events</li>
          <li><span class="auth-check">✓</span> Per-key rate limits, audit logs and idempotent references</li>
        </ul>
      </div>
      <div class="auth-aside-stats">
        <div><strong>7</strong><span>message types</span></div>
        <div><strong>202</strong><span>queued instantly</span></div>
        <div><strong>HMAC</strong><span>signed callbacks</span></div>
      </div>
      <div class="auth-orbit orbit-a"></div>
      <div class="auth-orbit orbit-b"></div>
    </aside>
    <main class="auth-main">
      <div class="auth-mobile-brand">${brandMarkup({ publicBrand: true })}</div>
      <div class="auth-card">${body}</div>
      <p class="auth-foot">Protected by encrypted sessions, hashed API keys and rate limiting.</p>
      <div class="auth-legal">
        <a href="/">Back to product</a><span>·</span><a href="/docs">Integration docs</a><span>·</span><a href="/linker">Session Linker</a>
      </div>
    </main>
  </div>
  ${SCRIPTS}
</body>
</html>`;
}

const CSS = `
:root{
  --bg:#f6f7fb;
  --bg-soft:#eef1f8;
  --surface:#ffffff;
  --surface-2:#fbfcff;
  --ink:#0f1b3d;
  --ink-2:#1d2b52;
  --muted:#5c6b8a;
  --dim:#8794ad;
  --line:#e3e7f1;
  --line-strong:#cfd6e6;
  --blue:#1d4ed8;
  --blue-600:#2563eb;
  --blue-700:#1e40af;
  --blue-ink:#0b2a6b;
  --blue-tint:#eaf1ff;
  --blue-tint-2:#f2f6ff;
  --gold:#c8951b;
  --gold-600:#a97b10;
  --gold-soft:#f6d67f;
  --gold-tint:#fdf4dc;
  --gold-tint-2:#fffaf0;
  --ok:#0a7a4a;
  --ok-tint:#e7f7ef;
  --warn:#9a6a05;
  --bad:#b42318;
  --bad-tint:#fdecea;
  --radius:18px;
  --radius-sm:12px;
  --shadow-sm:0 1px 2px rgba(15,27,61,.05), 0 8px 24px -18px rgba(15,27,61,.35);
  --shadow-md:0 2px 4px rgba(15,27,61,.04), 0 18px 40px -26px rgba(15,27,61,.45);
  --shadow-blue:0 16px 34px -18px rgba(29,78,216,.55);
  --shadow-gold:0 16px 34px -18px rgba(200,149,27,.55);
  --font-sans:Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif;
  --font-display:"Space Grotesk", Inter, ui-sans-serif, system-ui, sans-serif;
}
*{box-sizing:border-box}
html{scroll-behavior:smooth}
html,body{margin:0;padding:0}
body{background:var(--bg);color:var(--ink);font-family:var(--font-sans);font-size:15px;line-height:1.55;min-height:100vh;-webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility}
a{color:var(--blue);text-decoration:none}
a:hover{text-decoration:underline}
h1,h2,h3,h4{font-family:var(--font-display);letter-spacing:-.025em;margin:0;color:var(--ink);line-height:1.2}
p{margin:0}
svg{display:block}
::selection{background:var(--gold-soft);color:var(--ink)}
:focus-visible{outline:3px solid rgba(29,78,216,.35);outline-offset:2px}

/* ---------------------------- Brand ---------------------------- */
.brand{display:flex;align-items:center;color:var(--ink);padding:4px 6px;border-radius:14px}
.brand:hover{text-decoration:none;opacity:.92}
.brand-logo{height:44px;width:auto;max-width:100%;object-fit:contain;flex:none}
.pfooter-brand .brand-logo,.auth-aside .brand-logo{height:48px}
.pnav .brand-logo{height:40px}
.auth-mobile-brand .brand-logo{height:36px}
.grad-text{background:linear-gradient(100deg,var(--blue) 10%,#3b82f6 48%,var(--gold) 96%);-webkit-background-clip:text;background-clip:text;color:transparent}

/* ---------------------------- Shell ---------------------------- */
.app-body{background:radial-gradient(1200px 600px at 100% -10%, #eef4ff 0%, transparent 55%), radial-gradient(900px 500px at -10% 100%, #fff8e7 0%, transparent 50%), var(--bg)}
.app{display:flex;min-height:100vh}
.app-main{flex:1;min-width:0;display:flex;flex-direction:column}
.sidebar{width:264px;flex:none;height:100vh;position:sticky;top:0;background:linear-gradient(180deg,#ffffff,#fbfcff);border-right:1px solid var(--line);padding:20px 16px;display:flex;flex-direction:column;gap:20px;z-index:40}
.sidebar-head{display:flex;align-items:center;justify-content:space-between}
.sidebar-close{display:none}
.nav{display:flex;flex-direction:column;gap:18px;overflow-y:auto;padding-right:2px}
.nav-group{display:flex;flex-direction:column;gap:3px}
.nav-group-label{font-size:10.5px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:var(--dim);padding:0 10px 6px}
.nav-item{display:flex;align-items:center;gap:11px;padding:10px 11px;border-radius:12px;color:var(--muted);font-weight:600;font-size:13.5px;border:1px solid transparent;transition:background .16s ease,color .16s ease,transform .16s ease}
.nav-item:hover{background:var(--blue-tint-2);color:var(--ink);text-decoration:none;transform:translateX(1px)}
.nav-item.active{background:linear-gradient(100deg,var(--blue-tint),#f7faff 65%,var(--gold-tint-2));color:var(--blue-ink);border-color:#d7e3ff;box-shadow:inset 3px 0 0 var(--blue);position:relative}
.nav-item.active::after{content:"";width:6px;height:6px;border-radius:50%;background:var(--gold);position:absolute;right:11px;box-shadow:0 0 0 4px rgba(200,149,27,.16)}
.nav-icon{width:19px;height:19px;flex:none;color:currentColor;opacity:.9}
.nav-icon svg{width:19px;height:19px}
.sidebar-foot{margin-top:auto;display:flex;flex-direction:column;gap:12px;border-top:1px solid var(--line);padding-top:16px}
.live-dot{width:7px;height:7px;border-radius:50%;background:#4ade80;box-shadow:0 0 0 3px rgba(74,222,128,.25);flex:none}
.user-chip{display:flex;gap:10px;align-items:center;padding:4px 6px}
.avatar{width:36px;height:36px;border-radius:12px;background:linear-gradient(135deg,var(--blue-tint),#dbe7ff);border:1px solid #d4e1ff;display:grid;place-items:center;font-weight:800;color:var(--blue-700);flex:none}
.user-meta strong{display:block;font-size:12.5px;max-width:150px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.user-meta small{display:block;font-size:10.5px;color:var(--dim);max-width:150px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}

/* ---------------------------- Topbar ---------------------------- */
.topbar{padding:26px 34px 18px;display:flex;justify-content:space-between;align-items:flex-end;gap:20px;border-bottom:1px solid var(--line);background:linear-gradient(180deg,rgba(255,255,255,.75),rgba(246,247,251,.4));backdrop-filter:blur(8px);position:sticky;top:0;z-index:20}
.eyebrow{display:inline-block;font-size:10.5px;font-weight:800;letter-spacing:.13em;text-transform:uppercase;color:var(--blue);margin-bottom:6px}
.topbar h1{font-size:clamp(22px,2.1vw,29px)}
.muted{color:var(--muted);margin:4px 0 0;font-size:12.5px;max-width:720px}
.topbar-actions{display:flex;gap:8px;flex-wrap:wrap;flex:none}
.content{padding:26px 34px 40px;max-width:1320px;width:100%;margin:0 auto;flex:1}
.content-wide{max-width:1480px}
.app-footer{padding:16px 34px 26px;display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;color:var(--dim);font-size:11px;border-top:1px solid var(--line);margin-top:auto}
.mobile-bar{display:none}

/* ---------------------------- Layout helpers ---------------------------- */
.grid{display:grid;gap:18px}
.grid>*{min-width:0}
.dev-band>*,.linker-shell>*{min-width:0}
.split>*{min-width:0}
.grid-4{grid-template-columns:repeat(4,minmax(0,1fr))}
.grid-3{grid-template-columns:repeat(3,minmax(0,1fr))}
.grid-2{grid-template-columns:repeat(2,minmax(0,1fr))}
.grid-1-2{grid-template-columns:minmax(0,1fr) minmax(0,2fr)}
.stack{display:flex;flex-direction:column;gap:12px}
.split{display:flex;justify-content:space-between;align-items:center;gap:14px;flex-wrap:wrap}
.btn-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.section-title{font-size:11px;text-transform:uppercase;letter-spacing:.1em;color:var(--dim);margin:22px 0 10px;font-weight:800}
.dim{color:var(--dim)}
.mono{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11.5px;letter-spacing:-.01em}
.nowrap{white-space:nowrap}
.right{text-align:right}
.hero-center{text-align:center}

/* ---------------------------- Cards ---------------------------- */
.card{background:linear-gradient(180deg,#ffffff,var(--surface-2));border:1px solid var(--line);border-radius:var(--radius);padding:20px;box-shadow:var(--shadow-sm);transition:box-shadow .2s ease,transform .2s ease,border-color .2s ease;position:relative}
.card:hover{box-shadow:var(--shadow-md);border-color:#d5dced}
.card h2{font-size:16.5px;margin-bottom:4px}
.card h3{font-size:14.5px}
.card-sub{color:var(--muted);font-size:12.5px;margin:0 0 15px;line-height:1.55}
.card-tint{background:linear-gradient(160deg,var(--blue-tint-2),#fff 45%,var(--gold-tint-2));border-color:#dce5fb}
.card-blue{background:linear-gradient(155deg,#0f2557,#153b8c 60%,#1d4ed8);color:#eaf1ff;border-color:#1e40af}
.card-blue h2,.card-blue h3{color:#fff}
.card-blue .card-sub{color:#b9ccf7}
.card-gold{background:linear-gradient(155deg,#fffdf7,#fdf4dc);border-color:#f0dfae}
.mini-card{background:var(--surface-2);border:1px solid var(--line);border-radius:14px;padding:14px;box-shadow:none}
.mini-card:hover{transform:none;box-shadow:none}
.card-topline{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px}
.card-icon{width:42px;height:42px;border-radius:13px;display:grid;place-items:center;background:linear-gradient(135deg,var(--blue-tint),#f6f9ff);color:var(--blue);border:1px solid #dce5fb;flex:none}
.card-icon.gold{background:linear-gradient(135deg,var(--gold-tint),#fffaf0);color:var(--gold-600);border-color:#f0dfae}
.card-icon svg{width:21px;height:21px}
.card-arrow{font-size:18px;color:var(--dim);line-height:1}

/* ---------------------------- KPIs ---------------------------- */
.kpi{display:flex;flex-direction:column;gap:7px;min-height:132px}
.kpi-head{display:flex;align-items:center;justify-content:space-between;gap:10px}
.kpi-label{color:var(--muted);font-size:10.5px;text-transform:uppercase;letter-spacing:.09em;font-weight:800}
.kpi-value{font-size:clamp(26px,2.4vw,34px);font-weight:700;font-family:var(--font-display);color:var(--ink);letter-spacing:-.04em;line-height:1.05}
.kpi-foot{color:var(--dim);font-size:11.5px}
.kpi-foot a{font-weight:600}
.kpi-chip{width:36px;height:36px;border-radius:11px;display:grid;place-items:center;background:var(--blue-tint);color:var(--blue);border:1px solid #d9e4ff;flex:none}
.kpi-chip.gold{background:var(--gold-tint);color:var(--gold-600);border-color:#efdca4}
.kpi-chip svg{width:18px;height:18px}

/* ---------------------------- Badges ---------------------------- */
.badge{display:inline-flex;align-items:center;gap:6px;padding:4px 9px;border-radius:999px;font-size:10.5px;font-weight:800;border:1px solid transparent;text-transform:capitalize;white-space:nowrap;letter-spacing:.01em}
.dot{width:6px;height:6px;border-radius:50%;background:currentColor;display:inline-block;flex:none}
.badge-ok{background:var(--ok-tint);color:var(--ok);border-color:#bfe8d2}
.badge-warn{background:var(--gold-tint);color:var(--warn);border-color:#f0dfae}
.badge-bad{background:var(--bad-tint);color:var(--bad);border-color:#f7c9c4}
.badge-info{background:var(--blue-tint);color:var(--blue);border-color:#c9d9ff}
.badge-muted{background:#f2f4fa;color:var(--muted);border-color:#e2e7f1}

/* ---------------------------- Buttons ---------------------------- */
.btn{display:inline-flex;align-items:center;justify-content:center;gap:7px;border-radius:11px;border:1px solid transparent;padding:10px 16px;font-size:13px;font-weight:700;cursor:pointer;background:linear-gradient(135deg,var(--blue) 0%,var(--blue-600) 55%,#3b82f6 100%);color:#fff;text-decoration:none;line-height:1.2;box-shadow:var(--shadow-blue);transition:transform .16s ease,box-shadow .16s ease,filter .16s ease;white-space:nowrap;font-family:inherit}
.btn:hover{filter:brightness(1.05);text-decoration:none;transform:translateY(-1px)}
.btn:active{transform:translateY(0)}
.btn:disabled{opacity:.55;cursor:not-allowed;transform:none;box-shadow:none}
.btn-gold{background:linear-gradient(135deg,var(--gold) 0%,#e0b23f 55%,var(--gold-soft) 100%);color:#2b1c00;box-shadow:var(--shadow-gold)}
.btn-ghost{background:#fff;border-color:var(--line-strong);color:var(--ink-2);box-shadow:none}
.btn-ghost:hover{background:var(--blue-tint-2);border-color:#b9cdf7;color:var(--blue-700)}
.btn-danger{background:linear-gradient(135deg,#ef4444,#dc2626);color:#fff;box-shadow:0 14px 28px -18px rgba(220,38,38,.7)}
.confirm-overlay{position:fixed;inset:0;background:rgba(16,24,40,.55);backdrop-filter:blur(3px);display:flex;align-items:center;justify-content:center;padding:20px;z-index:1000;opacity:0;transition:opacity .18s ease}
.confirm-overlay.show{opacity:1}
.confirm-card{background:#fff;border-radius:20px;max-width:420px;width:100%;padding:26px;box-shadow:0 30px 60px -20px rgba(16,24,40,.45);transform:translateY(8px) scale(.98);transition:transform .18s ease}
.confirm-overlay.show .confirm-card{transform:none}
.confirm-icon{width:52px;height:52px;border-radius:16px;background:#fef3f2;color:#dc2626;display:grid;place-items:center;margin-bottom:14px}
.confirm-icon svg{width:26px;height:26px}
.confirm-card h3{margin:0 0 8px;font-size:18px;letter-spacing:-.01em}
.confirm-card p{margin:0;color:#475467;line-height:1.55;font-size:14px}
.confirm-actions{display:flex;gap:10px;justify-content:flex-end;margin-top:22px;flex-wrap:wrap}
.toast{position:fixed;left:50%;bottom:24px;transform:translate(-50%,16px);background:#101828;color:#fff;padding:12px 18px;border-radius:12px;font-size:13.5px;font-weight:600;box-shadow:0 18px 36px -14px rgba(16,24,40,.5);opacity:0;pointer-events:none;transition:opacity .2s,transform .2s;z-index:1001;max-width:calc(100vw - 32px);text-align:center}
.toast.show{opacity:1;transform:translate(-50%,0)}
.btn-sm{padding:7px 11px;font-size:12px;border-radius:9px}
.btn-block{width:100%}
.icon-btn{width:40px;height:40px;border-radius:12px;border:1px solid var(--line);background:#fff;color:var(--ink);display:inline-grid;place-items:center;cursor:pointer;padding:0;flex:none}
.icon-btn:hover{background:var(--blue-tint-2);border-color:#c9d9ff}
.bars{display:flex;flex-direction:column;gap:4px;width:17px}
.bars i{display:block;height:2px;border-radius:2px;background:currentColor}
.bars i:nth-child(2){width:13px}
.bars i:nth-child(3){width:9px}

/* ---------------------------- Forms ---------------------------- */
form{margin:0}
label{display:block;font-size:11.5px;font-weight:800;color:var(--ink-2);margin:0 0 6px;letter-spacing:.01em}
.field{margin-bottom:15px}
.input,select,textarea{width:100%;background:#fff;border:1px solid var(--line-strong);color:var(--ink);border-radius:11px;padding:11px 13px;font-size:13.5px;outline:none;font-family:inherit;transition:border-color .16s ease,box-shadow .16s ease}
.input::placeholder,textarea::placeholder{color:#a2adc2}
.input:hover,select:hover,textarea:hover{border-color:#b9c4da}
.input:focus,select:focus,textarea:focus{border-color:var(--blue);box-shadow:0 0 0 4px rgba(29,78,216,.12)}
textarea{resize:vertical;min-height:112px;line-height:1.6}
select{appearance:none;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='14' height='14' viewBox='0 0 24 24' fill='none' stroke='%235c6b8a' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E");background-repeat:no-repeat;background-position:right 12px center;padding-right:36px}
.hint{color:var(--dim);font-size:11px;margin-top:6px;line-height:1.5}
.error{color:var(--bad);font-size:12px;margin-top:6px;font-weight:600}
.form-row{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.input-group{position:relative}
.input-group .input{padding-right:64px}
.input-toggle{position:absolute;right:6px;top:50%;transform:translateY(-50%);border:0;background:transparent;color:var(--blue);font-weight:800;font-size:11px;cursor:pointer;padding:7px 9px;border-radius:8px}
.input-toggle:hover{background:var(--blue-tint)}

/* ---------------------------- Alerts ---------------------------- */
.alert{padding:12px 15px;border-radius:13px;margin-bottom:16px;font-size:13px;border:1px solid transparent;line-height:1.5;font-weight:500}
.alert a{font-weight:700}
.alert-ok{background:var(--ok-tint);border-color:#bfe8d2;color:#08613b}
.alert-bad{background:var(--bad-tint);border-color:#f7c9c4;color:#8f1c12}
.alert-warn{background:var(--gold-tint);border-color:#f0dfae;color:#7a5303}
.alert-info{background:var(--blue-tint);border-color:#c9d9ff;color:#14367f}

/* ---------------------------- Tables ---------------------------- */
.table-wrap{overflow:auto;border:1px solid var(--line);border-radius:14px;background:#fff;position:relative}
table{width:100%;border-collapse:collapse;font-size:13px;min-width:640px}
th{text-align:left;padding:11px 14px;background:linear-gradient(180deg,#f8faff,#f2f5fc);color:var(--muted);font-size:10px;text-transform:uppercase;letter-spacing:.09em;border-bottom:1px solid var(--line);white-space:nowrap;font-weight:800}
td{padding:12px 14px;border-bottom:1px solid #edf0f7;vertical-align:middle;color:var(--ink-2)}
tr:last-child td{border-bottom:none}
tbody tr:hover{background:#f8faff}

/* ---------------------------- Code ---------------------------- */
.code{background:linear-gradient(160deg,#0b1633,#0f2557);border:1px solid #1c3161;border-radius:14px;padding:16px;overflow:auto;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;color:#d8e5ff;white-space:pre;line-height:1.65;box-shadow:inset 0 1px 0 rgba(255,255,255,.06)}
.code-light{background:#f8faff;border:1px solid var(--line);color:var(--ink-2);box-shadow:none}

/* ---------------------------- Misc ---------------------------- */
.pill-list{display:flex;gap:6px;flex-wrap:wrap}
.pill{padding:5px 10px;border-radius:999px;background:#f4f6fc;border:1px solid var(--line);font-size:11px;color:var(--muted);font-weight:600}
.pill-light{background:rgba(255,255,255,.12);border-color:rgba(255,255,255,.24);color:#fff}
.pill-blue{background:var(--blue-tint);border-color:#c9d9ff;color:var(--blue-700)}
.pill-gold{background:var(--gold-tint);border-color:#f0dfae;color:#7a5303}
.empty{padding:34px 20px;text-align:center;color:var(--dim);font-size:13.5px;line-height:1.7}
.empty strong{display:block;color:var(--ink);font-family:var(--font-display);font-size:16px;margin-bottom:4px}
.rowline{display:flex;justify-content:space-between;gap:14px;padding:10px 0;border-bottom:1px dashed #e4e8f2;font-size:13px}
.rowline:last-child{border-bottom:none}
.rowline span:first-child{color:var(--muted)}
.rowline span:last-child{text-align:right;word-break:break-word}
.checkbox-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(158px,1fr));gap:8px}
.check{display:flex;gap:8px;align-items:center;background:#fff;border:1px solid var(--line);border-radius:11px;padding:10px 11px;font-size:12.5px;color:var(--ink-2);font-weight:600;margin:0;cursor:pointer;transition:border-color .16s ease,background .16s ease}
.check:hover{border-color:#c9d9ff;background:var(--blue-tint-2)}
.check input{accent-color:var(--blue);width:15px;height:15px;flex:none}
details{background:#fff;border:1px solid var(--line);border-radius:13px;padding:13px 15px}
details[open]{box-shadow:var(--shadow-sm)}
summary{cursor:pointer;font-weight:700;font-size:13.5px;list-style:none;display:flex;align-items:center;justify-content:space-between;gap:10px}
summary::-webkit-details-marker{display:none}
summary::after{content:"+";color:var(--gold-600);font-size:17px;font-weight:700;line-height:1}
details[open] summary::after{content:"−"}
details[open] summary{margin-bottom:12px}
.steps{display:flex;flex-direction:column;gap:14px}
.step{display:flex;gap:12px;align-items:flex-start}
.step-no{width:30px;height:30px;border-radius:10px;background:linear-gradient(135deg,var(--gold-tint),#fffaf0);border:1px solid #f0dfae;display:grid;place-items:center;font-size:12.5px;font-weight:800;color:var(--gold-600);flex:none}
.step strong{display:block;font-size:13.5px;color:var(--ink)}
.step p{margin:3px 0 0;color:var(--muted);font-size:12.5px;line-height:1.6}
.kv{display:grid;grid-template-columns:150px 1fr;gap:9px 16px;font-size:13px}
.kv dt{color:var(--muted)}
.kv dd{margin:0;word-break:break-word;color:var(--ink-2)}

/* ---------------------------- Public site ---------------------------- */
.public-body{background:radial-gradient(1100px 620px at 92% -6%, #eef4ff 0%, transparent 55%), radial-gradient(900px 520px at -8% 18%, #fff6e0 0%, transparent 50%), #fbfcff}
.pnav{position:sticky;top:0;z-index:60;background:rgba(255,255,255,.86);backdrop-filter:blur(14px) saturate(140%);border-bottom:1px solid rgba(227,231,241,.9)}
.pnav-inner{max-width:1240px;margin:0 auto;padding:12px 26px;display:flex;align-items:center;gap:18px}
.pnav-links{display:flex;align-items:center;gap:4px;margin-left:12px}
.pnav-link{padding:8px 11px;border-radius:9px;color:var(--muted);font-size:13px;font-weight:700;white-space:nowrap}
.pnav-link:hover{background:var(--blue-tint-2);color:var(--ink);text-decoration:none}
.pnav-link.active{color:var(--blue-700);background:var(--blue-tint)}
.pnav-actions{margin-left:auto;display:flex;align-items:center;gap:10px}
.pnav-signin{font-size:13px;font-weight:700;color:var(--ink-2);padding:8px 6px}
.pnav-signin:hover{color:var(--blue)}
.pnav-toggle{display:none}
.pnav-mobile{display:none}
.public-main{max-width:1240px;margin:0 auto;padding:0 26px 40px;width:100%}
.public-wrap{max-width:980px;margin:0 auto;padding:30px 0 20px}
.pfooter{background:linear-gradient(180deg,#0b1736,#0a142c);color:#c7d4ef;margin-top:40px}
.pfooter-inner{max-width:1240px;margin:0 auto;padding:44px 26px 28px;display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,1.7fr);gap:40px}
.pfooter-brand .brand{color:#fff;padding:0}
.pfooter-brand .brand-text small{color:#8ea4cc}
.pfooter-brand p{color:#9db0d3;font-size:12.5px;line-height:1.7;margin-top:14px;max-width:380px}
.pfooter-cols{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:22px}
.pfooter-cols>div{display:flex;flex-direction:column;gap:8px}
.pfooter-title{font-size:10.5px;font-weight:800;letter-spacing:.13em;text-transform:uppercase;color:var(--gold-soft);margin-bottom:4px}
.pfooter-cols a{color:#b9c9e8;font-size:12.5px}
.pfooter-cols a:hover{color:#fff}
.pfooter-bottom{max-width:1240px;margin:0 auto;padding:16px 26px 24px;border-top:1px solid rgba(255,255,255,.1);display:flex;justify-content:space-between;gap:14px;flex-wrap:wrap;color:#7d92ba;font-size:11px}

/* ---------------------------- Auth ---------------------------- */
.auth-body{background:var(--bg)}
.auth-shell{display:grid;grid-template-columns:minmax(0,1.05fr) minmax(460px,.95fr);min-height:100vh}
.auth-aside{position:relative;overflow:hidden;padding:38px 44px;display:flex;flex-direction:column;gap:30px;color:#eaf1ff;background:radial-gradient(900px 480px at 85% 0%, rgba(200,149,27,.28) 0%, transparent 55%), linear-gradient(155deg,#0b1a3d 0%,#0f2557 48%,#123a86 100%)}
.auth-aside .brand{color:#fff;padding:0}
.auth-aside .brand-text small{color:#9db4df}
.auth-aside-top{display:flex;align-items:center;justify-content:space-between;gap:14px;position:relative;z-index:2}
.auth-aside-copy{position:relative;z-index:2;max-width:520px;margin-top:12px}
.auth-aside-copy h2{font-size:clamp(27px,2.8vw,40px);color:#fff;line-height:1.13;letter-spacing:-.035em}
.auth-aside-copy p{color:#b9c9ea;font-size:14px;line-height:1.7;margin-top:16px}
.auth-points{list-style:none;margin:24px 0 0;padding:0;display:flex;flex-direction:column;gap:12px}
.auth-points li{display:flex;gap:11px;align-items:flex-start;color:#dbe6fb;font-size:13px;line-height:1.55;font-weight:500}
.auth-check{width:22px;height:22px;border-radius:7px;background:rgba(246,214,127,.16);border:1px solid rgba(246,214,127,.38);color:var(--gold-soft);display:grid;place-items:center;font-size:11px;font-weight:800;flex:none;margin-top:1px}
.auth-aside-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin-top:auto;position:relative;z-index:2;max-width:520px}
.auth-aside-stats>div{background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.14);border-radius:14px;padding:13px 14px;backdrop-filter:blur(6px)}
.auth-aside-stats strong{display:block;font-family:var(--font-display);font-size:21px;color:#fff;letter-spacing:-.03em}
.auth-aside-stats span{display:block;font-size:10.5px;color:#a9bce0;margin-top:2px}
.auth-orbit{position:absolute;border-radius:50%;border:1px solid rgba(255,255,255,.12);pointer-events:none}
.orbit-a{width:520px;height:520px;right:-210px;bottom:-240px}
.orbit-b{width:340px;height:340px;right:-100px;bottom:-140px;border-color:rgba(246,214,127,.22)}
.auth-main{display:flex;flex-direction:column;align-items:center;justify-content:center;padding:40px 34px;gap:16px;background:radial-gradient(800px 500px at 50% -10%, #fff8e8 0%, transparent 55%), var(--bg)}
.auth-mobile-brand{display:none}
.auth-card{width:100%;max-width:448px;background:#fff;border:1px solid var(--line);border-radius:22px;padding:30px;box-shadow:0 30px 70px -42px rgba(15,27,61,.55),0 2px 6px rgba(15,27,61,.04)}
.auth-card h1{font-size:26px;letter-spacing:-.03em}
.auth-card .card-sub{font-size:13px;margin-top:6px}
.auth-foot{color:var(--dim);text-align:center;font-size:11px;max-width:400px}
.auth-legal{display:flex;gap:9px;justify-content:center;align-items:center;color:var(--dim);font-size:11px}
.auth-legal a{color:var(--muted);font-weight:600}
.auth-switch{text-align:center;color:var(--muted);font-size:12.5px;margin-top:18px;padding-top:16px;border-top:1px solid var(--line)}
.auth-switch a{font-weight:800}
.auth-badge{display:inline-flex;align-items:center;gap:7px;padding:5px 11px;border-radius:999px;background:var(--gold-tint);border:1px solid #f0dfae;color:#7a5303;font-size:10.5px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;margin-bottom:14px}
.auth-badge .dot{background:var(--gold-600)}

/* ---------------------------- Landing ---------------------------- */
.hero{padding:64px 0 44px;display:grid;grid-template-columns:minmax(0,1.08fr) minmax(0,.92fr);gap:46px;align-items:center}
.hero-eyebrow{display:inline-flex;align-items:center;gap:8px;padding:7px 12px;border-radius:999px;background:linear-gradient(100deg,var(--blue-tint),#fff 55%,var(--gold-tint));border:1px solid #dce5fb;color:var(--blue-700);font-size:11px;font-weight:800;letter-spacing:.05em;text-transform:uppercase;margin-bottom:18px}
.hero-eyebrow .dot{background:var(--gold);box-shadow:0 0 0 3px rgba(200,149,27,.18)}
.hero h1{font-size:clamp(36px,4.6vw,60px);line-height:1.04;letter-spacing:-.045em;color:var(--ink)}
.hero-lead{color:var(--muted);font-size:clamp(15px,1.25vw,17px);line-height:1.7;margin-top:20px;max-width:560px}
.hero-cta{display:flex;gap:11px;flex-wrap:wrap;margin-top:26px}
.hero-meta{display:flex;flex-wrap:wrap;gap:8px 18px;margin-top:22px;color:var(--muted);font-size:12px}
.hero-meta span{display:inline-flex;align-items:center;gap:7px}
.hero-meta b{color:var(--ink);font-weight:800}
.hero-trust{display:flex;flex-wrap:wrap;gap:8px;margin-top:26px}
.hero-trust .pill{background:#fff;border-color:var(--line);color:var(--ink-2)}
.hero-visual{position:relative;display:flex;justify-content:center;padding:10px}
.phone{width:min(100%,330px);border-radius:34px;background:#0b1a3d;padding:10px;box-shadow:0 50px 90px -50px rgba(15,27,61,.75),0 0 0 1px rgba(15,27,61,.08);position:relative;z-index:2}
.phone-screen{border-radius:26px;background:linear-gradient(180deg,#e9efe8,#eef3ea 55%,#f4f6f2);overflow:hidden;min-height:520px;display:flex;flex-direction:column}
.wa-head{background:linear-gradient(120deg,#0f6b5c,#128c76);color:#fff;padding:14px 15px;display:flex;align-items:center;gap:10px}
.wa-avatar{width:34px;height:34px;border-radius:50%;background:linear-gradient(135deg,var(--gold-soft),var(--gold));display:grid;place-items:center;color:#2b1c00;font-weight:800;font-size:13px;flex:none}
.wa-head strong{display:block;font-size:12.5px}
.wa-head small{display:block;font-size:10px;color:#c9f3e6}
.wa-body{padding:16px 13px;flex:1;display:flex;flex-direction:column;gap:10px;background-image:radial-gradient(rgba(15,107,92,.05) 1px,transparent 1px);background-size:14px 14px}
.wa-bubble{align-self:flex-end;background:#d9fdd3;border-radius:13px 13px 4px 13px;padding:11px 12px;font-size:11px;color:#1d2b26;box-shadow:0 1px 1px rgba(0,0,0,.08);max-width:94%}
.wa-bubble-head{display:flex;align-items:center;justify-content:space-between;gap:10px;border-bottom:1px solid rgba(15,107,92,.16);padding-bottom:7px;margin-bottom:8px}
.wa-bubble-head strong{font-size:11px;color:#0f6b5c;letter-spacing:.02em}
.wa-bubble-head span{font-size:9px;color:#6a7a72;font-weight:700}
.wa-line{display:flex;justify-content:space-between;gap:12px;font-size:10.5px;padding:2.5px 0}
.wa-line span:first-child{color:#6a7a72}
.wa-line b{color:#1d2b26;font-weight:700}
.wa-total{margin-top:7px;padding-top:7px;border-top:1px dashed rgba(15,107,92,.22);display:flex;justify-content:space-between;font-size:12px;font-weight:800;color:#0f6b5c}
.wa-time{display:block;text-align:right;font-size:8.5px;color:#7c8b83;margin-top:6px}
.wa-btn{display:block;text-align:center;background:#fff;border-top:1px solid #e2e8e2;color:#0f6b5c;font-size:10.5px;font-weight:700;padding:9px;margin-top:8px;border-radius:8px}
.wa-btn.primary{background:#0f6b5c;color:#fff;border-color:#0f6b5c}
.wa-float{position:absolute;background:#fff;border:1px solid var(--line);border-radius:13px;padding:11px 13px;box-shadow:0 18px 40px -24px rgba(15,27,61,.5);z-index:3;font-size:11px}
.wa-float strong{display:block;font-size:12px;color:var(--ink)}
.wa-float span{color:var(--muted);font-size:10px}
.wa-float-a{top:58px;left:-6px;display:flex;gap:9px;align-items:center}
.wa-float-b{bottom:70px;right:-10px;display:flex;gap:9px;align-items:center}
.status-dot{width:26px;height:26px;border-radius:9px;display:grid;place-items:center;background:var(--ok-tint);color:var(--ok);flex:none}
.status-dot.gold{background:var(--gold-tint);color:var(--gold-600)}

.band{border-top:1px solid var(--line);border-bottom:1px solid var(--line);background:rgba(255,255,255,.55);padding:22px 0}
.band-inner{display:flex;align-items:center;justify-content:space-between;gap:22px;flex-wrap:wrap}
.band-label{font-size:10.5px;font-weight:800;letter-spacing:.13em;text-transform:uppercase;color:var(--dim)}
.band-tags{display:flex;gap:8px;flex-wrap:wrap}
.band-tags span{padding:7px 12px;border-radius:999px;background:#fff;border:1px solid var(--line);font-size:11.5px;font-weight:700;color:var(--ink-2)}

.section{padding:66px 0 10px}
.section-head{max-width:760px;margin:0 auto 34px;text-align:center}
.section-head.left{margin-left:0;text-align:left}
.section-kicker{display:inline-block;font-size:10.5px;font-weight:800;letter-spacing:.14em;text-transform:uppercase;color:var(--gold-600);margin-bottom:11px}
.section-head h2{font-size:clamp(27px,3.1vw,40px);letter-spacing:-.035em;line-height:1.12}
.section-head p{color:var(--muted);font-size:14.5px;line-height:1.7;margin-top:13px}
.feature-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px}
.feature{background:#fff;border:1px solid var(--line);border-radius:var(--radius);padding:22px;box-shadow:var(--shadow-sm);transition:transform .2s ease,box-shadow .2s ease,border-color .2s ease;display:flex;flex-direction:column;gap:11px}
.feature:hover{transform:translateY(-3px);box-shadow:var(--shadow-md);border-color:#d2dcf1}
.feature h3{font-size:16px}
.feature p{color:var(--muted);font-size:12.5px;line-height:1.65}
.feature-icon{width:44px;height:44px;border-radius:13px;display:grid;place-items:center;background:linear-gradient(135deg,var(--blue-tint),#f8fbff);color:var(--blue);border:1px solid #dce5fb}
.feature:nth-child(3n+2) .feature-icon{background:linear-gradient(135deg,var(--gold-tint),#fffaf0);color:var(--gold-600);border-color:#f0dfae}
.feature-icon svg{width:22px;height:22px}

.stat-band{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px;background:linear-gradient(120deg,#0b1a3d,#0f2557 55%,#123a86);border-radius:24px;padding:28px;color:#fff;box-shadow:0 30px 60px -40px rgba(15,37,87,.8);position:relative;overflow:hidden}
.stat-band::after{content:"";position:absolute;width:380px;height:380px;border-radius:50%;background:radial-gradient(circle,rgba(246,214,127,.22),transparent 65%);right:-140px;top:-160px;pointer-events:none}
.stat{position:relative;z-index:1;padding:4px 8px;border-left:1px solid rgba(255,255,255,.16)}
.stat:first-child{border-left:none}
.stat strong{display:block;font-family:var(--font-display);font-size:clamp(25px,2.5vw,33px);letter-spacing:-.03em}
.stat span{display:block;color:#a9bce0;font-size:11.5px;margin-top:5px;line-height:1.5}
.stat .gold{color:var(--gold-soft)}

.type-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px}
.type-card{background:#fff;border:1px solid var(--line);border-radius:16px;padding:18px;box-shadow:var(--shadow-sm);display:flex;flex-direction:column;gap:8px;transition:transform .2s ease,box-shadow .2s ease}
.type-card:hover{transform:translateY(-2px);box-shadow:var(--shadow-md)}
.type-card strong{font-size:14px;font-family:var(--font-display);letter-spacing:-.02em}
.type-card p{font-size:11.5px;color:var(--muted);line-height:1.6;flex:1}
.type-card .mono{font-size:10px;color:var(--gold-600);font-weight:700}
.type-card:last-child{grid-column:span 1}

.step-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:16px}
.step-card{background:#fff;border:1px solid var(--line);border-radius:var(--radius);padding:22px;box-shadow:var(--shadow-sm);position:relative}
.step-card .step-no{width:38px;height:38px;border-radius:12px;font-size:14px;margin-bottom:14px;background:linear-gradient(135deg,var(--blue-tint),#fff);border-color:#c9d9ff;color:var(--blue)}
.step-card:nth-child(even) .step-no{background:linear-gradient(135deg,var(--gold-tint),#fffaf0);border-color:#f0dfae;color:var(--gold-600)}
.step-card h3{font-size:15px;margin-bottom:6px}
.step-card p{font-size:12px;color:var(--muted);line-height:1.65}

.dev-band{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.15fr);gap:32px;align-items:center;background:linear-gradient(150deg,#0b1736,#0f2557 58%,#14357a);border-radius:26px;padding:38px;color:#eaf1ff;box-shadow:0 34px 70px -46px rgba(15,37,87,.9);position:relative;overflow:hidden}
.dev-band::before{content:"";position:absolute;width:420px;height:420px;border-radius:50%;background:radial-gradient(circle,rgba(200,149,27,.3),transparent 65%);left:-180px;bottom:-200px}
.dev-copy{position:relative;z-index:1}
.dev-copy h2{color:#fff;font-size:clamp(25px,2.7vw,36px)}
.dev-copy p{color:#b9c9ea;font-size:13.5px;line-height:1.7;margin-top:13px}
.dev-list{list-style:none;margin:20px 0 0;padding:0;display:flex;flex-direction:column;gap:9px}
.dev-list li{display:flex;gap:9px;align-items:flex-start;font-size:12.5px;color:#dbe6fb}
.dev-list .auth-check{width:20px;height:20px;border-radius:6px}
.dev-code{position:relative;z-index:1}
.dev-code .code{background:#081226;border-color:#1c3161;box-shadow:0 24px 50px -30px rgba(0,0,0,.7)}

.security-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}
.security-item{display:flex;gap:13px;align-items:flex-start;background:#fff;border:1px solid var(--line);border-radius:16px;padding:18px;box-shadow:var(--shadow-sm)}
.security-item .card-icon{width:40px;height:40px}
.security-item h3{font-size:14px;margin-bottom:4px}
.security-item p{font-size:12px;color:var(--muted);line-height:1.6}

.faq-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.faq-grid details{background:#fff}

.cta-band{position:relative;overflow:hidden;background:linear-gradient(120deg,#0b1a3d,#123a86 62%,#1d4ed8);border-radius:26px;padding:46px;color:#fff;display:flex;justify-content:space-between;align-items:center;gap:26px;flex-wrap:wrap;box-shadow:0 34px 70px -46px rgba(15,37,87,.9)}
.cta-band::after{content:"";position:absolute;width:360px;height:360px;border-radius:50%;background:radial-gradient(circle,rgba(246,214,127,.28),transparent 65%);right:-120px;top:-150px}
.cta-band h2{color:#fff;font-size:clamp(26px,3vw,38px);max-width:560px}
.cta-band p{color:#c3d2ef;font-size:13.5px;margin-top:10px;max-width:520px}
.cta-band .hero-cta{margin-top:0}
.cta-band .btn-ghost{background:rgba(255,255,255,.1);border-color:rgba(255,255,255,.3);color:#fff}
.cta-band .btn-ghost:hover{background:rgba(255,255,255,.18);color:#fff}

/* ---------------------------- Linker ---------------------------- */
.linker-hero{text-align:center;padding:42px 0 26px}
.linker-hero h1{font-size:clamp(30px,3.6vw,44px);letter-spacing:-.04em}
.linker-hero p{color:var(--muted);font-size:14px;line-height:1.7;max-width:640px;margin:12px auto 0}
.linker-shell{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,.75fr);gap:18px;align-items:start}
.qr-frame{background:#fff;border:1px solid var(--line);border-radius:20px;padding:14px;min-width:250px;min-height:250px;display:grid;place-items:center;box-shadow:inset 0 0 0 6px #f8faff}
.qr-frame img{width:236px;height:236px;object-fit:contain;display:block}
.qr-placeholder{color:var(--dim);font-size:12.5px;text-align:center;padding:24px;line-height:1.6}
.mode-switch{display:inline-flex;background:#f2f5fc;border:1px solid var(--line);border-radius:12px;padding:4px;gap:4px;margin-bottom:18px}
.mode-switch .btn{border-radius:9px;box-shadow:none;padding:8px 14px;font-size:12.5px}
.mode-switch .btn-ghost{background:transparent;border-color:transparent}
.mode-switch .btn-ghost:hover{background:#fff;border-color:var(--line)}
.code-display{font-size:clamp(24px,4vw,34px);letter-spacing:.22em;text-align:center;margin-top:10px;padding:18px;border-radius:14px;background:linear-gradient(160deg,#fffdf7,#fdf4dc);border:1px solid #f0dfae;color:var(--ink);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-weight:700}
.linker-success{border-color:#bfe8d2;background:linear-gradient(160deg,#f5fdf9,#fff 55%,#fffaf0)}

/* ---------------------------- Responsive ---------------------------- */
@media (min-width:1500px){
  .content{max-width:1400px}
  .public-main,.pnav-inner,.pfooter-inner,.pfooter-bottom{max-width:1340px}
}
@media (max-width:1180px){
  .grid-4{grid-template-columns:repeat(2,minmax(0,1fr))}
  .grid-3{grid-template-columns:repeat(2,minmax(0,1fr))}
  .grid-1-2{grid-template-columns:1fr}
  .hero{gap:30px}
  .type-grid{grid-template-columns:repeat(3,minmax(0,1fr))}
  .step-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
  .feature-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
  .auth-shell{grid-template-columns:minmax(0,.9fr) minmax(430px,1.1fr)}
  .auth-aside{padding:32px}
}
@media (max-width:980px){
  .hero{grid-template-columns:1fr;padding-top:44px}
  .hero-copy{max-width:720px}
  .hero-visual{padding:14px 0 0}
  .wa-float-a{left:2%}
  .wa-float-b{right:2%}
  .stat-band{grid-template-columns:repeat(2,minmax(0,1fr));gap:20px 12px}
  .stat:nth-child(3){border-left:none}
  .dev-band{grid-template-columns:1fr;padding:30px}
  .pfooter-inner{grid-template-columns:1fr;gap:28px}
  .auth-shell{grid-template-columns:1fr}
  .auth-aside{display:none}
  .auth-mobile-brand{display:block;margin-bottom:4px}
  .auth-main{padding:30px 20px;justify-content:flex-start;padding-top:34px}
  .auth-card{max-width:520px}
  .linker-shell{grid-template-columns:1fr}
}
@media (max-width:900px){
  .pnav-links,.pnav-actions{display:none}
  .pnav-toggle{display:inline-grid;margin-left:auto}
  .pnav.open .pnav-mobile{display:block;border-top:1px solid var(--line);padding:12px 20px 18px;background:#fff}
  .pnav-mobile-links{display:flex;flex-direction:column;gap:2px;margin-bottom:10px}
  .pnav-mobile-actions{display:flex;gap:8px;flex-wrap:wrap}
  .pnav-mobile-actions .btn,.pnav-mobile-actions .pnav-signin{flex:1}
}
@media (max-width:860px){
  .sidebar{position:fixed;left:0;top:0;transform:translateX(-104%);transition:transform .26s ease;box-shadow:0 30px 80px -30px rgba(15,27,61,.5);width:288px}
  body.nav-open .sidebar{transform:translateX(0)}
  .sidebar-close{display:inline-grid}
  .nav-scrim{position:fixed;inset:0;background:rgba(11,26,61,.42);backdrop-filter:blur(2px);z-index:35;opacity:0;visibility:hidden;transition:opacity .2s ease,visibility .2s ease}
  body.nav-open .nav-scrim{opacity:1;visibility:visible}
  body.nav-open{overflow:hidden}
  .app-main{width:100%}
  .mobile-bar{display:flex;align-items:center;gap:12px;padding:12px 18px;background:rgba(255,255,255,.94);backdrop-filter:blur(10px);border-bottom:1px solid var(--line);position:sticky;top:0;z-index:30}
  .mobile-bar .brand{flex:1;padding:0}
  .mobile-bar .brand-logo{height:34px}
  .topbar{position:static;padding:20px 18px 14px;backdrop-filter:none;background:transparent;align-items:flex-start;flex-direction:column;gap:14px}
  .topbar-actions{width:100%}
  .topbar-actions .btn{flex:1}
  .content{padding:18px 18px 34px}
  .app-footer{padding:14px 18px 24px}
  .grid-4,.grid-3,.grid-2{grid-template-columns:1fr}
  .type-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
  .feature-grid{grid-template-columns:1fr}
  .security-grid,.faq-grid{grid-template-columns:1fr}
  .section{padding:48px 0 6px}
  .public-main{padding:0 18px 30px}
  .pnav-inner{padding:10px 18px}
  .pfooter-inner{padding:34px 18px 22px}
  .pfooter-bottom{padding:14px 18px 22px}
  .pfooter-cols{grid-template-columns:1fr 1fr}
  .cta-band{padding:32px 24px}
  .stat-band{padding:22px}
  .table-wrap{box-shadow:inset -18px 0 18px -18px rgba(15,27,61,.25)}
  .kv{grid-template-columns:1fr;gap:3px}
  .kv dt{margin-top:8px;font-size:11px;text-transform:uppercase;letter-spacing:.06em;font-weight:800}
  table{min-width:560px}
}
@media (max-width:560px){
  body{font-size:14px}
  .grid-4,.grid-3,.grid-2,.type-grid,.step-grid{grid-template-columns:1fr}
  .type-card:last-child{grid-column:auto}
  .hero{padding-top:34px}
  .hero h1{font-size:clamp(32px,9vw,42px)}
  .hero-cta .btn{flex:1}
  .hero-meta{gap:6px 14px}
  .phone{width:100%;max-width:320px}
  .wa-float-a{left:0;top:8px}
  .wa-float-b{right:0;bottom:22px}
  .stat-band{grid-template-columns:1fr 1fr;padding:18px}
  .stat strong{font-size:24px}
  .section-head h2{font-size:27px}
  .feature,.card{padding:17px}
  .auth-card{padding:22px;border-radius:18px}
  .auth-card h1{font-size:23px}
  .form-row{grid-template-columns:1fr}
  .pfooter-cols{grid-template-columns:1fr}
  .pnav-mobile-actions .btn,.pnav-mobile-actions .pnav-signin{flex:1 1 100%}
  .code{font-size:11px}
  .code-display{letter-spacing:.14em}
  .mode-switch{width:100%}
  .mode-switch .btn{flex:1;font-size:12px;padding:8px 9px}
  .btn-row .btn{flex:1 1 auto}
  .split{align-items:flex-start}
  .linker-hero{padding-top:28px}
}
@media (prefers-reduced-motion:reduce){
  *{animation:none !important;transition:none !important}
  html{scroll-behavior:auto}
}
@media print{
  .sidebar,.topbar-actions,.mobile-bar,.no-print,.pnav,.pfooter{display:none !important}
  .app,.content{display:block;padding:0}
  .card{box-shadow:none;border-color:#ccc}
}
`;
