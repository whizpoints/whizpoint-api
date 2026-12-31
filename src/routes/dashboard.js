import { Router } from 'express';
import { config, APP_NAME, brandAsset } from '../config.js';
import { one, all, run, nowIso, newId, audit } from '../db.js';
import { encryptJson, randomApiKey, randomToken, sha256Hex, hashPassword } from '../crypto.js';
import multer from 'multer';
import ExcelJS from 'exceljs';
import { manager } from '../wa/manager.js';
import { createOutboundMessage, resendMessage } from '../messages/service.js';
import { MESSAGE_TYPE_KEYS, isMessageType, validateMessageInput } from '../messages/types.js';
import { renderMessage, supportPageUrl, supportSlug } from '../messages/render.js';
import { isGroupJid, normalizePhone } from '../phone.js';
import { canAccessSection, homeForRole, roleBucket } from '../access.js';
import {
  SLA_OPTIONS,
  formatWhen,
  formatDuration,
  technicianName,
} from '../tickets/notify.js';
import { listTechnicians, createTechnician, updateTechnician, deleteTechnician } from '../tickets/technicians.js';
import { assignTicket, unassignTicket, sendTicketReply, setTicketStatus } from '../tickets/service.js';
import { ticketEvents } from '../tickets/timeline.js';
import { activeTokenForTicket, customerLinkForTicket } from '../tickets/tokens.js';
import { techniciansPage } from '../views/technicians-admin.js';
import { isEmailConfigured, sendTestEmail, sendEmail } from '../email.js';
import {
  overviewPage,
  sessionPage,
  apiKeysPage,
  templatesPage,
  settingsPage,
  testPage,
  messagesPage,
  messageDetailPage,
  customersPage,
  bulkPage,
  ticketsPage,
  ticketDetailPage,
  teamPage,
  logsPage,
} from '../views/pages.js';

export const dashboardRouter = Router();

function sectionForPath(pathname) {
  const path = String(pathname || '/').replace(/^\/+/, '');
  if (!path) return 'overview';
  const head = path.split('/')[0];
  return (
    {
      session: 'session',
      test: 'test',
      messages: 'messages',
      customers: 'customers',
      bulk: 'bulk',
      tickets: 'tickets',
      'api-keys': 'keys',
      templates: 'templates',
      team: 'team',
      technicians: 'team',
      logs: 'logs',
      settings: 'settings',
      'api': path.startsWith('api/logs') ? 'logs' : path.startsWith('api/session-status') ? 'session' : 'overview',
    }[head] || 'overview'
  );
}

// Enforce role-based access on every dashboard route, including direct URLs.
// Platform/owner: full management of their own business (all data queries are
// tenant-scoped) plus platform-wide logs for platform admins.
// Staff/technician: tickets only.
dashboardRouter.use((req, res, next) => {
  const section = sectionForPath(req.path);
  if (canAccessSection(req.user, section)) return next();
  return res.redirect(homeForRole(req.user) + '?err=' + encodeURIComponent('You do not have access to that section.'));
});

function isPlatformAdmin(req) {
  return Boolean(req.user?.isAdmin) || config.adminEmails.includes(String(req.user?.email || '').toLowerCase());
}

async function ensureAdminUserFlag(req) {
  if (req.user?.isAdmin) return true;
  if (config.adminEmails.includes(String(req.user?.email || '').toLowerCase())) {
    await run(`UPDATE users SET is_admin = 1 WHERE id = ?`, [req.user.userId || req.user.id]);
    req.user.isAdmin = true;
    return true;
  }
  return false;
}

/* ----------------------------- Team & Users ------------------------------ */

async function loadTeamData(user) {
  // Team/user data is always scoped to the signed-in business; no cross-tenant user directory.
  const users = await all(
    `SELECT u.id, u.tenant_id, u.email, u.full_name, u.role, u.is_admin, u.is_suspended,
            u.is_technician, u.created_at, u.last_login_at,
            t.name AS tenant_name
       FROM users u
       LEFT JOIN tenants t ON t.id = u.tenant_id
      WHERE u.tenant_id = ?
      ORDER BY u.created_at DESC
      LIMIT 500`,
    [user.tenantId],
  );
  return { users, tenants: [] };
}

dashboardRouter.get('/team', async (req, res, next) => {
  try {
    const { users, tenants } = await loadTeamData(req.user);
    return res.send(teamPage({ user: req.user, users, tenants, isPlatformAdmin: false, revealReset: null, query: req.query }));
  } catch (error) {
    return next(error);
  }
});

dashboardRouter.post('/team/create', async (req, res, next) => {
  try {
    const platformAdmin = isPlatformAdmin(req);
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    const rawRole = String(req.body.role || 'member').trim().toLowerCase();
    const role = ['owner', 'staff', 'member'].includes(rawRole) ? rawRole : 'member';
    const fullName = String(req.body.full_name || '').trim().slice(0, 120);
    const isTechnician = req.body.is_technician ? 1 : 0;
    const isAdminFlag = platformAdmin && req.body.is_admin ? 1 : 0;
    const targetTenantId = req.user.tenantId;

    if (!EMAIL_RE.test(email)) {
      return res.redirect('/dashboard/team?err=' + encodeURIComponent('Enter a valid email address.'));
    }
    if (password.length < 10) {
      return res.redirect('/dashboard/team?err=' + encodeURIComponent('Password must be at least 10 characters.'));
    }
    const existing = await one(`SELECT id FROM users WHERE email = ?`, [email]);
    if (existing) {
      return res.redirect('/dashboard/team?err=' + encodeURIComponent('A user with that email already exists.'));
    }
    if (targetTenantId !== req.user.tenantId) {
      const tenant = await one(`SELECT id FROM tenants WHERE id = ?`, [targetTenantId]);
      if (!tenant) return res.redirect('/dashboard/team?err=' + encodeURIComponent('Target workspace not found.'));
    }

    const id = `u_${randomToken(12).replace(/[^a-z0-9]/gi, '').slice(0, 14)}`;
    await run(
      `INSERT INTO users (id, tenant_id, email, full_name, password_hash, role, is_admin, is_suspended, is_technician, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      [id, targetTenantId, email, fullName || null, hashPassword(password), role, isAdminFlag, isTechnician, nowIso()],
    );
    await audit(req.user.tenantId, req.user.email, 'user.created', {
      user_id: id, email, target_tenant_id: targetTenantId, role, is_technician: isTechnician,
    });
    return res.redirect('/dashboard/team?ok=' + encodeURIComponent(`User ${email} created.`));
  } catch (error) {
    return next(error);
  }
});

async function findScopedUser(req, targetId) {
  const row = await one(`SELECT * FROM users WHERE id = ?`, [targetId]);
  if (!row) return null;
  if (row.tenant_id !== req.user.tenantId) return null;
  return row;
}

dashboardRouter.post('/team/:id/reset-link', async (req, res, next) => {
  try {
    const target = await findScopedUser(req, req.params.id);
    if (!target) return res.redirect('/dashboard/team?err=' + encodeURIComponent('User not found.'));
    const token = randomToken(32);
    const resetId = `pr_${randomToken(12).replace(/[^a-z0-9]/gi, '').slice(0, 16)}`;
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    await run(
      `INSERT INTO password_resets (id, user_id, tenant_id, token_hash, expires_at, used_at, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, NULL, ?, ?)`,
      [resetId, target.id, target.tenant_id, sha256Hex(token), expiresAt, req.user.email, nowIso()],
    );
    const url = `${config.publicUrl}/reset-password?token=${encodeURIComponent(token)}`;
    await audit(target.tenant_id, req.user.email, 'user.password_reset_link_created', { user_id: target.id, email: target.email });

    // Best-effort email when Brevo is configured (link is always shown for copying).
    let emailed = false;
    try {
      if (isEmailConfigured()) {
        const r = await sendEmail({
          to: target.email,
          subject: `${APP_NAME} password reset link`,
          html: `<img src="${brandAsset('logo.png')}" alt="${APP_NAME}" width="144" height="48" style="display:block;height:44px;width:auto;border:0" /><p>An administrator generated a password reset link for your ${APP_NAME} account.</p><p><a href="${url}" style="display:inline-block;padding:10px 16px;background:#1d4ed8;color:#fff;border-radius:8px;text-decoration:none">Reset password</a></p><p>This link expires in 1 hour. Or copy this URL: ${url}</p>`,
          text: `Reset your password: ${url} (expires in 1 hour)`,
        });
        emailed = Boolean(r?.ok !== false);
      }
    } catch {
      emailed = false;
    }

    const { users, tenants } = await loadTeamData(req.user);
    return res.send(
      teamPage({
        user: req.user,
        users,
        tenants,
        isPlatformAdmin: false,
        revealReset: { userId: target.id, url, expiresAt },
        query: { ok: emailed ? 'Reset link generated and emailed (also copyable below).' : 'Reset link generated — copy and send it to the user. Valid for 1 hour.' },
      }),
    );
  } catch (error) {
    return next(error);
  }
});

dashboardRouter.post('/team/:id/toggle-suspend', async (req, res, next) => {
  try {
    const target = await findScopedUser(req, req.params.id);
    if (!target) return res.redirect('/dashboard/team?err=' + encodeURIComponent('User not found.'));
    if (target.id === req.user.userId || target.id === req.user.id) {
      return res.redirect('/dashboard/team?err=' + encodeURIComponent('You cannot suspend your own account.'));
    }
    const nextSuspended = target.is_suspended ? 0 : 1;
    await run(`UPDATE users SET is_suspended = ?, suspended_at = ? WHERE id = ?`, [nextSuspended, nextSuspended ? nowIso() : null, target.id]);
    if (nextSuspended) await run(`DELETE FROM auth_sessions WHERE user_id = ?`, [target.id]);
    await audit(target.tenant_id, req.user.email, nextSuspended ? 'user.suspended' : 'user.activated', { user_id: target.id, email: target.email });
    return res.redirect('/dashboard/team?ok=' + encodeURIComponent(nextSuspended ? `${target.email} suspended.` : `${target.email} reactivated.`));
  } catch (error) {
    return next(error);
  }
});

dashboardRouter.post('/team/:id/toggle-technician', async (req, res, next) => {
  try {
    const target = await findScopedUser(req, req.params.id);
    if (!target) return res.redirect('/dashboard/team?err=' + encodeURIComponent('User not found.'));
    const nextFlag = target.is_technician ? 0 : 1;
    await run(`UPDATE users SET is_technician = ? WHERE id = ?`, [nextFlag, target.id]);
    await audit(target.tenant_id, req.user.email, nextFlag ? 'user.technician_added' : 'user.technician_removed', {
      user_id: target.id,
      email: target.email,
    });
    return res.redirect(
      '/dashboard/team?ok=' + encodeURIComponent(nextFlag ? `${target.email} can now be assigned tickets.` : `${target.email} removed from technicians.`),
    );
  } catch (error) {
    return next(error);
  }
});

dashboardRouter.post('/team/:id/force-logout', async (req, res, next) => {
  try {
    const target = await findScopedUser(req, req.params.id);
    if (!target) return res.redirect('/dashboard/team?err=' + encodeURIComponent('User not found.'));
    await run(`DELETE FROM auth_sessions WHERE user_id = ?`, [target.id]);
    await audit(target.tenant_id, req.user.email, 'user.force_logout', { user_id: target.id, email: target.email });
    return res.redirect('/dashboard/team?ok=' + encodeURIComponent(`Signed out all sessions for ${target.email}.`));
  } catch (error) {
    return next(error);
  }
});

dashboardRouter.post('/team/:id/delete', async (req, res, next) => {
  try {
    const target = await findScopedUser(req, req.params.id);
    if (!target) return res.redirect('/dashboard/team?err=' + encodeURIComponent('User not found.'));
    if (target.id === req.user.userId || target.id === req.user.id) {
      return res.redirect('/dashboard/team?err=' + encodeURIComponent('You cannot delete your own account here.'));
    }
    await run(`DELETE FROM auth_sessions WHERE user_id = ?`, [target.id]);
    await run(`DELETE FROM password_resets WHERE user_id = ?`, [target.id]);
    await run(`DELETE FROM users WHERE id = ?`, [target.id]);
    await audit(target.tenant_id, req.user.email, 'user.deleted', { user_id: target.id, email: target.email });
    return res.redirect('/dashboard/team?ok=' + encodeURIComponent(`Deleted ${target.email}.`));
  } catch (error) {
    return next(error);
  }
});

/* -------------------------- System logs (SSE) ----------------------------- */

function collectLogItems(user, platformAdmin, limit = 100, afterId = '') {
  const scope = platformAdmin ? '' : 'AND tenant_id = ?';
  const scopeArgs = platformAdmin ? [] : [user.tenantId];
  const lim = Math.min(250, Math.max(1, Number(limit) || 100));
  return Promise.all([
    all(
      `SELECT id, tenant_id, to_phone, type, caller_reference, status, error, created_at, updated_at
         FROM messages WHERE 1=1 ${scope} ORDER BY updated_at DESC LIMIT ?`,
      [...scopeArgs, lim],
    ),
    all(
      `SELECT id, tenant_id, event, url, status, attempts, response_code, last_error, created_at, updated_at
         FROM webhook_deliveries WHERE 1=1 ${scope} ORDER BY updated_at DESC LIMIT ?`,
      [...scopeArgs, lim],
    ),
    all(
      `SELECT id, tenant_id, action, phone, message_id, created_at
         FROM button_events WHERE 1=1 ${scope} ORDER BY created_at DESC LIMIT ?`,
      [...scopeArgs, lim],
    ),
    all(
      `SELECT id, tenant_id, status, from_phone, amount, created_at, updated_at
         FROM payment_intents WHERE 1=1 ${scope} ORDER BY updated_at DESC LIMIT ?`,
      [...scopeArgs, lim],
    ),
    all(
      `SELECT id, tenant_id, actor, action, detail, created_at
         FROM audit_log WHERE 1=1 ${platformAdmin ? '' : 'AND tenant_id = ?'} ORDER BY id DESC LIMIT ?`,
      [...scopeArgs, lim],
    ),
    all(
      `SELECT id, tenant_id, phone, status, last_error, last_seen_at, created_at
         FROM wa_sessions WHERE 1=1 ${scope} ORDER BY COALESCE(last_seen_at, created_at) DESC LIMIT ?`,
      [...scopeArgs, lim],
    ),
  ]).then(([messages, hooks, buttons, payments, audits, sessions]) => {
    const items = [];
    for (const m of messages) {
      items.push({
        id: `m_${m.id}_${m.status}`,
        ts: m.updated_at || m.created_at,
        kind: 'message',
        event: `message.${m.type}`,
        status: m.status,
        ref: `${m.caller_reference || m.id}`,
        detail: `${m.to_phone}${m.error ? ' — ' + m.error : ''}`,
        meta: platformAdmin ? `tenant: ${m.tenant_id} · id: ${m.id}` : `id: ${m.id}`,
      });
    }
    for (const h of hooks) {
      items.push({
        id: `wh_${h.id}_${h.status}_${h.attempts}_${h.updated_at || ''}`,
        ts: h.updated_at || h.created_at,
        kind: 'webhook',
        event: `webhook.${h.event}`,
        status: h.status,
        ref: h.event,
        detail: `${h.status === 'skipped' ? 'Stored in key inbox (no push URL)' : h.url || 'No URL'}${h.response_code ? ` · HTTP ${h.response_code}` : ''}${h.last_error ? ` · ${h.last_error}` : ''}`,
        meta: `attempts: ${h.attempts || 0} · ${h.id}`,
      });
    }
    for (const b of buttons) {
      items.push({
        id: `be_${b.id}`,
        ts: b.created_at,
        kind: 'button',
        event: `button.${b.action}`,
        status: b.action === 'pay' ? 'pay_now_clicked' : b.action,
        ref: b.action,
        detail: `Subscriber ${b.phone || '—'} triggered ${b.action} on message ${b.message_id}`,
        meta: `message_id: ${b.message_id}`,
      });
    }
    for (const p of payments) {
      items.push({
        id: `pi_${p.id}_${p.status}`,
        ts: p.updated_at || p.created_at,
        kind: 'payment',
        event: `payment.${p.status}`,
        status: p.status,
        ref: String(p.amount ?? ''),
        detail: `From ${p.from_phone || '—'} · amount ${p.amount ?? '—'}`,
        meta: `intent: ${p.id}`,
      });
    }
    for (const a of audits) {
      items.push({
        id: `au_${a.id}`,
        ts: a.created_at,
        kind: 'audit',
        event: a.action,
        status: 'logged',
        ref: a.actor || '',
        detail: `${a.actor || 'system'}${a.detail && a.detail !== '{}' ? ' · ' + a.detail : ''}`,
        meta: platformAdmin ? `tenant: ${a.tenant_id || '—'}` : '',
      });
    }
    for (const s of sessions) {
      items.push({
        id: `wa_${s.id}_${s.status}`,
        ts: s.last_seen_at || s.created_at,
        kind: 'session',
        event: `session.${s.status}`,
        status: s.status,
        ref: s.phone || s.id,
        detail: `WhatsApp session ${s.phone || s.id} is ${s.status}${s.last_error ? ' · ' + s.last_error : ''}`,
        meta: `session: ${s.id}`,
      });
    }
    items.sort((a, b) => String(b.ts || '').localeCompare(String(a.ts || '')));
    let result = items.slice(0, lim);
    if (afterId) {
      const idx = result.findIndex((r) => r.id === afterId);
      if (idx > 0) result = result.slice(0, idx);
      else if (idx === 0) result = [];
    }
    return result;
  });
}

dashboardRouter.get('/api/logs', async (req, res, next) => {
  try {
    await ensureAdminUserFlag(req);
    const platformAdmin = isPlatformAdmin(req);
    const items = await collectLogItems(req.user, platformAdmin, Number(req.query.limit || 100));
    res.setHeader('Cache-Control', 'no-store');
    return res.json({ success: true, items });
  } catch (error) {
    return next(error);
  }
});

dashboardRouter.get('/api/logs/stream', async (req, res) => {
  await ensureAdminUserFlag(req).catch(() => {});
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  let lastTopId = '';
  let closed = false;
  const sendBatch = async () => {
    if (closed) return;
    try {
      const items = await collectLogItems(req.user, isPlatformAdmin(req), 30);
      if (items.length) {
        const currentTop = items[0].id;
        const fresh = lastTopId ? items.filter((i) => {
          // emit only items newer than the previous top
          const top = items.find((x) => x.id === lastTopId);
          return top ? String(i.ts) > String(top.ts) || i.id === lastTopId : true;
        }) : items.slice(0, 5);
        lastTopId = currentTop;
        if (fresh.length) res.write(`data: ${JSON.stringify({ items: fresh })}\n\n`);
      }
    } catch (e) {
      res.write(`event: error\ndata: ${JSON.stringify({ error: e?.message || 'log poll failed' })}\n\n`);
    }
  };
  res.write(`event: ping\ndata: ${JSON.stringify({ ok: true })}\n\n`);
  sendBatch();
  const interval = setInterval(sendBatch, 2500);
  req.on('close', () => {
    closed = true;
    clearInterval(interval);
  });
});

dashboardRouter.get('/logs', async (req, res, next) => {
  try {
    await ensureAdminUserFlag(req);
    return res.send(logsPage({ user: req.user, isPlatformAdmin: isPlatformAdmin(req), query: req.query }));
  } catch (error) {
    return next(error);
  }
});

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function loadSessions(tenantId) {
  return all(`SELECT * FROM wa_sessions WHERE tenant_id = ? ORDER BY created_at DESC`, [tenantId]);
}

// A stored status of "online" can be left over from a previous process. Only the
// live manager knows whether a socket is actually connected right now.
function liveStatusOf(session) {
  const live = manager.statusOf(session.id);
  if (live) return live;
  const terminal = ['unclaimed', 'revoked', 'logged_out', 'conflict'];
  return terminal.includes(session.status) ? session.status : 'offline';
}

async function loadApiKeys(tenantId) {
  return all(`SELECT * FROM api_keys WHERE tenant_id = ? ORDER BY created_at DESC`, [tenantId]);
}

async function loadEvents(sessionIds, limit = 30) {
  if (!sessionIds.length) return [];
  const placeholders = sessionIds.map(() => '?').join(',');
  return all(
    `SELECT * FROM wa_events WHERE session_id IN (${placeholders}) ORDER BY id DESC LIMIT ${Number(limit)}`,
    sessionIds,
  );
}

function parseList(value) {
  if (value == null) return [];
  const list = Array.isArray(value) ? value : [value];
  return list.map((item) => String(item).trim()).filter(Boolean);
}

function normalizeUrl(value, field) {
  const raw = String(value || '').trim();
  if (!raw) return { value: null };
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') {
      return { error: `${field} must start with http:// or https://` };
    }
    return { value: url.toString() };
  } catch {
    return { error: `${field} is not a valid URL` };
  }
}

function clampRate(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return config.rateLimitPerMinute;
  return Math.max(10, Math.min(6000, Math.round(number)));
}

function sanitizeTypes(input) {
  const list = parseList(input).filter(isMessageType);
  return list.length ? list : MESSAGE_TYPE_KEYS;
}

/* ------------------------------- Overview -------------------------------- */

dashboardRouter.get('/', async (req, res, next) => {
  try {
    const tenantId = req.user.tenantId;
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    const [sessions, apiKeys] = await Promise.all([loadSessions(tenantId), loadApiKeys(tenantId)]);

    const statusRows = await all(
      `SELECT status, COUNT(*) AS count FROM messages WHERE tenant_id = ? AND created_at >= ? GROUP BY status`,
      [tenantId, since],
    );
    const counts = {};
    for (const row of statusRows) counts[row.status] = Number(row.count);
    const total = Object.values(counts).reduce((sum, value) => sum + value, 0);

    const queuedRow = await one(
      `SELECT COUNT(*) AS count FROM messages WHERE tenant_id = ? AND status IN ('queued','sending')`,
      [tenantId],
    );
    const eventRow = await one(
      `SELECT COUNT(*) AS count FROM button_events WHERE tenant_id = ? AND created_at >= ?`,
      [tenantId, since],
    );
    const recent = await all(
      `SELECT * FROM messages WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 8`,
      [tenantId],
    );
    const failedWebhooks = await one(
      `SELECT COUNT(*) AS count FROM webhook_deliveries WHERE tenant_id = ? AND status = 'failed'`,
      [tenantId],
    );

    const alerts = [];
    const offline = sessions.filter((s) => s.status !== 'online' && s.status !== 'revoked');
    if (offline.length && sessions.some((s) => s.status === 'online')) {
      alerts.push({ tone: 'warn', text: `${offline.length} linked session(s) are not online.`, href: '/dashboard/session', linkLabel: 'Open sessions' });
    }
    if (Number(failedWebhooks?.count || 0) > 0) {
      alerts.push({
        tone: 'bad',
        text: `${failedWebhooks.count} webhook delivery(ies) failed permanently. Check your endpoint.`,
        href: '/dashboard/api-keys',
        linkLabel: 'Review keys',
      });
    }
    if (apiKeys.some((key) => key.status === 'active' && !key.webhook_url)) {
      alerts.push({ tone: 'info', text: 'Some API keys have no webhook URL, so Pay Now and Cancel events will not reach your site.' });
    }

    return res.send(
      overviewPage({
        user: req.user,
        stats: {
          sessions,
          apiKeys,
          messages: {
            total,
            sent: counts.sent || 0,
            failed: counts.failed || 0,
            delivered: counts.delivered || 0,
            queued: Number(queuedRow?.count || 0),
          },
          buttonEvents: Number(eventRow?.count || 0),
          recent,
        },
        alerts,
        sessions,
        apiKeys,
        query: req.query,
      }),
    );
  } catch (error) {
    return next(error);
  }
});

/* --------------------------- WhatsApp sessions --------------------------- */

dashboardRouter.get('/session', async (req, res, next) => {
  try {
    const sessions = await loadSessions(req.user.tenantId);
    const events = await loadEvents(sessions.map((s) => s.id));
    const ids = sessions.map((s) => s.id);
    const groups = ids.length
      ? await all(
          `SELECT session_id, jid, subject, participant_count, updated_at
             FROM wa_groups WHERE session_id IN (${ids.map(() => '?').join(',')})
            ORDER BY subject ASC`,
          ids,
        )
      : [];
    const groupSettings = await one(
      `SELECT support_group_jid, support_group_name, support_group_session_id,
              group_ticket_notify, group_assign_notify, ticket_reveal_technician
         FROM tenants WHERE id = ?`,
      [req.user.tenantId],
    );
    return res.send(
      sessionPage({
        user: req.user,
        sessions,
        events,
        groups,
        groupSettings: groupSettings || {},
        query: req.query,
        workerEnabled: config.workerEnabled,
      }),
    );
  } catch (error) {
    return next(error);
  }
});

dashboardRouter.post('/session/groups/refresh', async (req, res, next) => {
  try {
    const sessions = await loadSessions(req.user.tenantId);
    const preferred = String(req.body.session_id || req.user.tenant?.supportGroupSessionId || '');
    const online = [
      ...sessions.filter((s) => s.id === preferred),
      ...sessions.filter((s) => s.id !== preferred),
    ].find((s) => manager.statusOf(s.id) === 'online');
    if (!online) {
      return res.redirect('/dashboard/session?err=' + encodeURIComponent('Connect your WhatsApp number first, then pull groups.'));
    }
    const rows = await manager.fetchGroups(online.id);
    await audit(req.user.tenantId, req.user.email, 'session.groups_refresh', {
      session_id: online.id,
      count: rows.length,
    });
    return res.redirect(
      '/dashboard/session?ok=' + encodeURIComponent(`Pulled ${rows.length} WhatsApp group(s) from ${online.phone || 'your number'}.`),
    );
  } catch (error) {
    return res.redirect('/dashboard/session?err=' + encodeURIComponent(error.message));
  }
});

dashboardRouter.post('/session/group/select', async (req, res, next) => {
  try {
    const sessionId = String(req.body.session_id || '').trim();
    const groupJid = req.body.clear ? '' : String(req.body.group_jid || '').trim();
    const session = await one(`SELECT id FROM wa_sessions WHERE id = ? AND tenant_id = ?`, [
      sessionId,
      req.user.tenantId,
    ]);
    if (!session) {
      return res.redirect('/dashboard/session?err=' + encodeURIComponent('Select one of your linked WhatsApp numbers first.'));
    }
    let groupName = null;
    if (groupJid) {
      if (!isGroupJid(groupJid)) {
        return res.redirect('/dashboard/session?err=' + encodeURIComponent('That is not a valid WhatsApp group.'));
      }
      const cached = await one(`SELECT subject FROM wa_groups WHERE session_id = ? AND jid = ?`, [
        sessionId,
        groupJid,
      ]);
      if (!cached) {
        return res.redirect('/dashboard/session?err=' + encodeURIComponent('Pull groups first, then pick the group from the list.'));
      }
      groupName = cached.subject;
    }
    await run(
      `UPDATE tenants
          SET support_group_jid = ?, support_group_name = ?, support_group_session_id = ?,
              group_ticket_notify = ?, group_assign_notify = ?, ticket_reveal_technician = ?
        WHERE id = ?`,
      [
        groupJid || null,
        groupName,
        groupJid ? sessionId : null,
        req.body.group_ticket_notify ? 1 : 0,
        req.body.group_assign_notify ? 1 : 0,
        req.body.ticket_reveal_technician ? 1 : 0,
        req.user.tenantId,
      ],
    );
    await audit(req.user.tenantId, req.user.email, 'session.group_select', {
      session_id: sessionId,
      group_jid: groupJid || null,
      group_name: groupName,
    });
    return res.redirect(
      '/dashboard/session?ok=' +
        encodeURIComponent(groupName ? `Support tickets will be posted to “${groupName}”.` : 'Support group notifications disabled.'),
    );
  } catch (error) {
    return next(error);
  }
});

dashboardRouter.post('/session/claim', async (req, res, next) => {
  try {
    const raw = String(req.body.session_key || '').trim();
    const id = raw.replace(/^whizpoint!/i, '').trim();
    if (!/^[a-z0-9]{6,32}$/i.test(id)) {
      return res.redirect('/dashboard/session?err=' + encodeURIComponent('That is not a valid session key.'));
    }

    const row = await one(`SELECT * FROM wa_sessions WHERE id = ?`, [id]);
    if (!row) {
      return res.redirect('/dashboard/session?err=' + encodeURIComponent('Session key not found. Generate a new link.'));
    }
    if (row.tenant_id) {
      return res.redirect('/dashboard/session?err=' + encodeURIComponent('This session key has already been claimed.'));
    }
    if (!row.bundle_enc) {
      return res.redirect('/dashboard/session?err=' + encodeURIComponent('This session has no credentials. Pair the number again.'));
    }

    const claimed = await run(
      `UPDATE wa_sessions
          SET tenant_id = ?, status = 'connecting', claimed_at = ?, label = ?, updated_at = ?
        WHERE id = ? AND tenant_id IS NULL`,
      [req.user.tenantId, nowIso(), `Claimed ${nowIso()}`, nowIso(), id],
    );
    if (claimed.rowsAffected === 0) {
      return res.redirect('/dashboard/session?err=' + encodeURIComponent('This session was claimed by another account.'));
    }

    await audit(req.user.tenantId, req.user.email, 'session.claim', { session_id: id });

    // A freshly linked session holds a short linker lease while its temporary
    // socket closes. Wait for that to clear before starting the production worker.
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const lease = await one(`SELECT lease_owner FROM wa_sessions WHERE id = ?`, [id]);
      if (!String(lease?.lease_owner || '').startsWith('linker:')) break;
      await new Promise((resolve) => setTimeout(resolve, 500));
    }

    const result = await manager.startSession(id, { force: true });
    if (!result.ok) {
      return res.redirect(
        '/dashboard/session?err=' +
          encodeURIComponent(`Session claimed but could not connect yet (${result.error}). Try Restart.`),
      );
    }
    return res.redirect('/dashboard/session?ok=' + encodeURIComponent('Session claimed. It is connecting now.'));
  } catch (error) {
    return next(error);
  }
});

dashboardRouter.post('/session/:id/restart', async (req, res, next) => {
  try {
    await manager.restartForTenant(req.params.id, req.user.tenantId);
    await audit(req.user.tenantId, req.user.email, 'session.restart', { session_id: req.params.id });
    return res.redirect('/dashboard/session?ok=' + encodeURIComponent('Restart requested.'));
  } catch (error) {
    return res.redirect('/dashboard/session?err=' + encodeURIComponent(error.message));
  }
});

dashboardRouter.post('/session/:id/unlink', async (req, res, next) => {
  try {
    await manager.unlinkForTenant(req.params.id, req.user.tenantId);
    await audit(req.user.tenantId, req.user.email, 'session.unlink', { session_id: req.params.id });
    return res.redirect('/dashboard/session?ok=' + encodeURIComponent('Session unlinked. The number can be paired again.'));
  } catch (error) {
    return res.redirect('/dashboard/session?err=' + encodeURIComponent(error.message));
  }
});

dashboardRouter.get('/api/session-status', async (req, res, next) => {
  try {
    const sessions = await loadSessions(req.user.tenantId);
    return res.json({
      sessions: sessions.map((session) => ({
        id: session.id,
        phone: session.phone,
        status: liveStatusOf(session),
        last_seen_at: session.last_seen_at,
      })),
    });
  } catch (error) {
    return next(error);
  }
});

/* -------------------------------- API keys ------------------------------- */

dashboardRouter.get('/api-keys', async (req, res, next) => {
  try {
    const [keys, sessions] = await Promise.all([loadApiKeys(req.user.tenantId), loadSessions(req.user.tenantId)]);
    return res.send(apiKeysPage({ user: req.user, keys, sessions, reveal: null, query: req.query }));
  } catch (error) {
    return next(error);
  }
});

function validateSessionOwnership(sessionId, sessions) {
  if (!sessionId) return { value: null };
  const found = sessions.find((session) => session.id === sessionId);
  if (!found) return { error: 'The selected WhatsApp session does not belong to this account.' };
  if (found.status === 'revoked') return { error: 'The selected WhatsApp session has been unlinked.' };
  return { value: sessionId };
}

dashboardRouter.post('/api-keys', async (req, res, next) => {
  try {
    const name = String(req.body.name || '').trim();
    if (!name) return res.redirect('/dashboard/api-keys?err=' + encodeURIComponent('Give the key a name.'));

    const sessions = await loadSessions(req.user.tenantId);
    const session = validateSessionOwnership(String(req.body.session_id || '').trim(), sessions);
    if (session.error) return res.redirect('/dashboard/api-keys?err=' + encodeURIComponent(session.error));

    const webhook = normalizeUrl(req.body.webhook_url, 'Webhook URL');
    if (webhook.error) return res.redirect('/dashboard/api-keys?err=' + encodeURIComponent(webhook.error));

    const apiKey = randomApiKey();
    const secret = randomToken(24);
    const id = `key_${randomToken(8).replace(/[^a-z0-9]/gi, '').slice(0, 12)}`;
    const types = sanitizeTypes(req.body.types);

    await run(
      `INSERT INTO api_keys
        (id, tenant_id, name, key_prefix, key_hash, session_id, webhook_url, webhook_secret_enc, allowed_types, rate_limit_per_min, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)`,
      [
        id,
        req.user.tenantId,
        name,
        apiKey.slice(0, 15),
        sha256Hex(apiKey),
        session.value,
        webhook.value,
        webhook.value ? encryptJson({ secret }, config.encryptionKey) : null,
        JSON.stringify(types),
        clampRate(req.body.rate_limit),
        nowIso(),
      ],
    );

    await audit(req.user.tenantId, req.user.email, 'api_key.create', { id, name });
    const keys = await loadApiKeys(req.user.tenantId);
    return res.send(
      apiKeysPage({
        user: req.user,
        keys,
        sessions,
        reveal: { key: apiKey, secret: webhook.value ? secret : null },
        query: {},
      }),
    );
  } catch (error) {
    return next(error);
  }
});

dashboardRouter.post('/api-keys/:id/update', async (req, res, next) => {
  try {
    const key = await one(`SELECT * FROM api_keys WHERE id = ? AND tenant_id = ?`, [req.params.id, req.user.tenantId]);
    if (!key) return res.redirect('/dashboard/api-keys?err=' + encodeURIComponent('API key not found.'));

    const name = String(req.body.name || '').trim();
    if (!name) return res.redirect('/dashboard/api-keys?err=' + encodeURIComponent('Give the key a name.'));

    const sessions = await loadSessions(req.user.tenantId);
    const session = validateSessionOwnership(String(req.body.session_id || '').trim(), sessions);
    if (session.error) return res.redirect('/dashboard/api-keys?err=' + encodeURIComponent(session.error));

    const webhook = normalizeUrl(req.body.webhook_url, 'Webhook URL');
    if (webhook.error) return res.redirect('/dashboard/api-keys?err=' + encodeURIComponent(webhook.error));

    const types = sanitizeTypes(req.body.types);

    await run(
      `UPDATE api_keys
          SET name = ?, session_id = ?, webhook_url = ?, allowed_types = ?, rate_limit_per_min = ?,
              webhook_secret_enc = CASE WHEN ? IS NULL THEN NULL ELSE COALESCE(webhook_secret_enc, ?) END
        WHERE id = ? AND tenant_id = ?`,
      [
        name,
        session.value,
        webhook.value,
        JSON.stringify(types),
        clampRate(req.body.rate_limit),
        webhook.value,
        webhook.value ? encryptJson({ secret: randomToken(24) }, config.encryptionKey) : null,
        key.id,
        req.user.tenantId,
      ],
    );

    await audit(req.user.tenantId, req.user.email, 'api_key.update', { id: key.id });
    return res.redirect('/dashboard/api-keys?ok=' + encodeURIComponent('API key updated.'));
  } catch (error) {
    return next(error);
  }
});

dashboardRouter.post('/api-keys/:id/revoke', async (req, res, next) => {
  try {
    const result = await run(
      `UPDATE api_keys SET status = 'revoked', revoked_at = ?, webhook_url = NULL WHERE id = ? AND tenant_id = ?`,
      [nowIso(), req.params.id, req.user.tenantId],
    );
    if (result.rowsAffected === 0) {
      return res.redirect('/dashboard/api-keys?err=' + encodeURIComponent('API key not found.'));
    }
    await audit(req.user.tenantId, req.user.email, 'api_key.revoke', { id: req.params.id });
    return res.redirect('/dashboard/api-keys?ok=' + encodeURIComponent('API key revoked.'));
  } catch (error) {
    return next(error);
  }
});

/* -------------------------------- Templates ------------------------------ */

dashboardRouter.get('/templates', async (req, res, next) => {
  try {
    const rows = await all(`SELECT type, body FROM templates WHERE tenant_id = ?`, [req.user.tenantId]);
    const overrides = {};
    for (const row of rows) overrides[row.type] = row.body;
    return res.send(templatesPage({ user: req.user, overrides, query: req.query }));
  } catch (error) {
    return next(error);
  }
});

dashboardRouter.post('/templates', async (req, res, next) => {
  try {
    const type = String(req.body.type || '').trim();
    if (!isMessageType(type) || type === 'custom') {
      return res.redirect('/dashboard/templates?err=' + encodeURIComponent('That template cannot be edited.'));
    }
    const body = String(req.body.body || '').trim();
    if (!body) {
      await run(`DELETE FROM templates WHERE tenant_id = ? AND type = ?`, [req.user.tenantId, type]);
      return res.redirect('/dashboard/templates?ok=' + encodeURIComponent('Template reset to the built-in layout.'));
    }
    if (body.length > 4000) {
      return res.redirect('/dashboard/templates?err=' + encodeURIComponent('Template is too long (max 4000 characters).'));
    }
    await run(
      `INSERT INTO templates (tenant_id, type, body, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(tenant_id, type) DO UPDATE SET body = excluded.body, updated_at = excluded.updated_at`,
      [req.user.tenantId, type, body, nowIso()],
    );
    await audit(req.user.tenantId, req.user.email, 'template.update', { type });
    return res.redirect('/dashboard/templates?ok=' + encodeURIComponent('Template saved.'));
  } catch (error) {
    return next(error);
  }
});

/* -------------------------------- Settings ------------------------------- */

dashboardRouter.get('/settings', async (req, res, next) => {
  try {
    const row = await one(`SELECT * FROM payment_settings WHERE tenant_id = ?`, [req.user.tenantId]);
    const payment = {
      enabled: Boolean(row?.enabled),
      environment: row?.environment || 'sandbox',
      transaction_type: row?.transaction_type || 'paybill',
      shortcode: row?.shortcode || '',
      till_number: row?.till_number || '',
      has_consumer_key: Boolean(row?.consumer_key_enc),
      has_consumer_secret: Boolean(row?.consumer_secret_enc),
      has_passkey: Boolean(row?.passkey_enc),
      // Neutral path: Safaricom rejects callback URLs containing words such as
      // "mpesa" or "safaricom".
      callback_url: row?.callback_secret ? `${config.publicUrl}/n/${row.callback_secret}` : '',
    };
    return res.send(
      settingsPage({
        user: req.user,
        query: req.query,
        payment,
        supportPageUrl: supportPageUrl(req.user.tenant),
        emailStatus: {
          configured: isEmailConfigured(),
          fromEmail: config.brevo.fromEmail,
          alertEmail: config.alertEmail,
          delaySeconds: config.disconnectAlertDelaySeconds,
        },
      }),
    );
  } catch (error) {
    return next(error);
  }
});

dashboardRouter.post('/settings', async (req, res, next) => {
  try {
    const businessName = String(req.body.business_name || '').trim();
    if (!businessName) {
      return res.redirect('/dashboard/settings?err=' + encodeURIComponent('Business name is required.'));
    }
    const support = normalizeUrl(req.body.support_url, 'Support URL');
    if (support.error) return res.redirect('/dashboard/settings?err=' + encodeURIComponent(support.error));
    const channel = normalizeUrl(req.body.channel_url, 'Channel URL');
    if (channel.error) return res.redirect('/dashboard/settings?err=' + encodeURIComponent(channel.error));
    const website = normalizeUrl(req.body.website, 'Website');
    if (website.error) return res.redirect('/dashboard/settings?err=' + encodeURIComponent(website.error));

    const email = String(req.body.email || '').trim();
    if (email && !EMAIL_RE.test(email)) {
      return res.redirect('/dashboard/settings?err=' + encodeURIComponent('Enter a valid contact email address.'));
    }
    const phone = String(req.body.phone || '').trim().slice(0, 40);
    const address = String(req.body.address || '').trim().slice(0, 160);
    const rawColor = String(req.body.accent_color || '').trim();
    const accent = /^#[0-9a-f]{6}$/i.test(rawColor) ? rawColor : '#1d4ed8';

    const timezone = String(req.body.timezone || 'Africa/Nairobi');
    const allowedZones = ['Africa/Nairobi', 'Africa/Kampala', 'Africa/Dar_es_Salaam', 'Africa/Kigali', 'UTC'];
    const zone = allowedZones.includes(timezone) ? timezone : 'Africa/Nairobi';

    const tenantRow = await one(`SELECT slug FROM tenants WHERE id = ?`, [req.user.tenantId]);
    const slug = tenantRow?.slug || supportSlug({ id: req.user.tenantId, business_name: businessName });
    await run(
      `UPDATE tenants
          SET business_name = ?, support_url = ?, channel_url = ?, timezone = ?,
              website = ?, email = ?, phone = ?, address = ?, accent_color = ?, slug = COALESCE(slug, ?)
        WHERE id = ?`,
      [
        businessName,
        support.value,
        channel.value,
        zone,
        website.value,
        email || null,
        phone || null,
        address || null,
        accent,
        slug,
        req.user.tenantId,
      ],
    );
    await audit(req.user.tenantId, req.user.email, 'settings.update', { businessName });
    return res.redirect('/dashboard/settings?ok=' + encodeURIComponent('Business profile updated.'));
  } catch (error) {
    return next(error);
  }
});

dashboardRouter.post('/settings/payments', async (req, res, next) => {
  try {
    const enabled = ['on', '1', 'true', 'yes'].includes(String(req.body.enabled || '').toLowerCase());
    const environment = req.body.environment === 'production' ? 'production' : 'sandbox';
    const transactionType = req.body.transaction_type === 'buygoods' ? 'buygoods' : 'paybill';
    const shortcode = String(req.body.shortcode || '')
      .replace(/[^0-9]/g, '')
      .slice(0, 12);
    const tillNumber = String(req.body.till_number || '')
      .replace(/[^0-9]/g, '')
      .slice(0, 12);
    const consumerKey = String(req.body.consumer_key || '').trim();
    const consumerSecret = String(req.body.consumer_secret || '').trim();
    const passkey = String(req.body.passkey || '').trim();

    const existing = await one(`SELECT * FROM payment_settings WHERE tenant_id = ?`, [req.user.tenantId]);

    if (enabled) {
      if (transactionType === 'buygoods') {
        // Buy Goods: BusinessShortCode is the store/head-office number and
        // PartyB is the till number. They are never the same value.
        if (!shortcode) {
          return res.redirect(
            '/dashboard/settings?err=' +
              encodeURIComponent('Enter the store / head-office shortcode (BusinessShortCode) for your till.'),
          );
        }
        if (!tillNumber) {
          return res.redirect(
            '/dashboard/settings?err=' + encodeURIComponent('Enter the till number (PartyB) for Buy Goods payments.'),
          );
        }
        if (shortcode === tillNumber) {
          return res.redirect(
            '/dashboard/settings?err=' +
              encodeURIComponent(
                'The store shortcode and the till number must be different. BusinessShortCode is the store number; PartyB is the till number.',
              ),
          );
        }
      } else if (!shortcode) {
        return res.redirect('/dashboard/settings?err=' + encodeURIComponent('Enter your Paybill number.'));
      }
      if (!consumerKey && !existing?.consumer_key_enc) {
        return res.redirect('/dashboard/settings?err=' + encodeURIComponent('Enter the Daraja consumer key.'));
      }
      if (!consumerSecret && !existing?.consumer_secret_enc) {
        return res.redirect('/dashboard/settings?err=' + encodeURIComponent('Enter the Daraja consumer secret.'));
      }
      if (!passkey && !existing?.passkey_enc) {
        return res.redirect('/dashboard/settings?err=' + encodeURIComponent('Enter the Daraja passkey.'));
      }
    }

    const enc = (plain, old) => (plain ? encryptJson(plain, config.encryptionKey) : old || null);
    const callbackSecret = existing?.callback_secret || randomToken(24);

    await run(
      `INSERT INTO payment_settings
        (tenant_id, enabled, provider, environment, transaction_type, shortcode, till_number,
         consumer_key_enc, consumer_secret_enc, passkey_enc, callback_secret, created_at, updated_at)
       VALUES (?, ?, 'mpesa', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(tenant_id) DO UPDATE SET
         enabled = excluded.enabled,
         provider = excluded.provider,
         environment = excluded.environment,
         transaction_type = excluded.transaction_type,
         shortcode = excluded.shortcode,
         till_number = excluded.till_number,
         consumer_key_enc = excluded.consumer_key_enc,
         consumer_secret_enc = excluded.consumer_secret_enc,
         passkey_enc = excluded.passkey_enc,
         updated_at = excluded.updated_at`,
      [
        req.user.tenantId,
        enabled ? 1 : 0,
        environment,
        transactionType,
        shortcode || null,
        tillNumber || null,
        enc(consumerKey, existing?.consumer_key_enc),
        enc(consumerSecret, existing?.consumer_secret_enc),
        enc(passkey, existing?.passkey_enc),
        callbackSecret,
        existing?.created_at || nowIso(),
        nowIso(),
      ],
    );

    await audit(req.user.tenantId, req.user.email, 'settings.payments', {
      enabled,
      environment,
      transaction_type: transactionType,
    });
    return res.redirect(
      '/dashboard/settings?ok=' +
        encodeURIComponent(enabled ? 'M-Pesa payments saved and enabled.' : 'M-Pesa payment details saved (disabled).'),
    );
  } catch (error) {
    return next(error);
  }
});

dashboardRouter.post('/settings/test-email', async (req, res, next) => {
  try {
    const to = String(req.body.to || req.user.tenant?.email || config.alertEmail || req.user.email || '').trim();
    if (!EMAIL_RE.test(to)) {
      return res.redirect('/dashboard/settings?err=' + encodeURIComponent('Enter a valid recipient email address for the test alert.'));
    }
    const result = await sendTestEmail({ to, tenant: req.user.tenant });
    if (!result.ok) {
      return res.redirect('/dashboard/settings?err=' + encodeURIComponent(`Could not send test email: ${result.error || 'unknown error'}`));
    }
    await audit(req.user.tenantId, req.user.email, 'settings.test_email', { to });
    return res.redirect('/dashboard/settings?ok=' + encodeURIComponent(`Test email sent to ${to}.`));
  } catch (error) {
    return next(error);
  }
});

/* -------------------------------- Testing -------------------------------- */

const TEST_DATA_FIELDS = [
  'customer_name',
  'amount',
  'invoice_ref',
  'receipt_number',
  'account_ref',
  'package',
  'due_date',
  'expiry_date',
  'valid_until',
  'payment_date',
  'pay_link',
  'reason',
  'text',
];

function collectTestData(body) {
  const data = {};
  for (const field of TEST_DATA_FIELDS) {
    const value = body[field];
    if (value != null && String(value).trim() !== '') data[field] = String(value).trim();
  }
  return data;
}

async function sessionsWithLiveStatus(tenantId) {
  const sessions = await loadSessions(tenantId);
  return sessions.map((session) => ({ ...session, liveStatus: liveStatusOf(session) }));
}

// If the worker was restarted (or is disabled) the stored session can be offline
// even though valid credentials exist. Bring it back up so a test send works
// without the operator having to hit restart and come back.
async function ensureLiveSession(sessions, tenantId) {
  const online = sessions.find((session) => manager.isOnline(session.id));
  if (online) return { ...online, liveStatus: 'online' };

  const candidate = sessions.find(
    (session) => !['unclaimed', 'revoked', 'logged_out', 'conflict'].includes(session.status),
  );
  if (!candidate) return null;

  const current = manager.statusOf(candidate.id);
  if (!current || current === 'offline' || current === 'error' || current === 'logged_out') {
    try {
      await manager.restartForTenant(candidate.id, tenantId);
    } catch (error) {
      console.warn('[dashboard] test reconnect failed:', error.message);
      return null;
    }
  }

  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    if (manager.isOnline(candidate.id)) return { ...candidate, liveStatus: 'online' };
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  return null;
}

dashboardRouter.get('/test', async (req, res, next) => {
  try {
    const sessions = await sessionsWithLiveStatus(req.user.tenantId);

    // Post/Redirect/Get: after a successful send we redirect here so refreshing
    // or going back never resubmits (and never re-sends) the test message.
    if (req.query.sent) {
      const row = await one(`SELECT * FROM messages WHERE id = ? AND tenant_id = ?`, [
        String(req.query.sent),
        req.user.tenantId,
      ]);
      if (row) {
        let data = {};
        let rendered = {};
        try { data = JSON.parse(row.payload || '{}').data || {}; } catch { /* ignore */ }
        try { rendered = JSON.parse(row.rendered || '{}'); } catch { /* ignore */ }
        const key = row.api_key_id
          ? await one(`SELECT session_id FROM api_keys WHERE id = ?`, [row.api_key_id])
          : null;
        const session =
          sessions.find((s) => s.id === key?.session_id) ||
          sessions.find((s) => s.liveStatus === 'online') ||
          sessions[0] ||
          null;
        return res.send(
          testPage({
            user: req.user,
            sessions,
            values: { to: row.to_phone, type: row.type, ...data },
            result: { kind: 'sent', rendered, to: row.to_phone, type: row.type, waId: row.wa_message_id, docWaId: row.wa_message_id, session },
            query: req.query,
          }),
        );
      }
    }

    // Preview runs as GET (no side effects), so refresh/back stays warning-free.
    if (req.query.action === 'preview') {
      const values = { ...req.query };
      const type = String(req.query.type || '').trim();
      const phone = normalizePhone(req.query.to);
      const fail = (error) =>
        res.send(testPage({ user: req.user, sessions, values, result: { kind: 'error', error }, query: req.query }));
      if (!isMessageType(type)) return fail('Choose a valid message type.');
      if (!phone) return fail('Enter a valid recipient number, for example 0722 000 000 or +254722000000.');
      const data = collectTestData(req.query);
      const errors = validateMessageInput(type, data);
      if (errors.length) return fail(errors.join(' '));
      const template = await one(`SELECT body FROM templates WHERE tenant_id = ? AND type = ?`, [req.user.tenantId, type]);
      const rendered = renderMessage({
        type,
        data,
        tenant: req.user.tenant,
        messageId: newId(),
        templateBody: template?.body || null,
      });
      return res.send(
        testPage({
          user: req.user,
          sessions,
          values,
          result: { kind: 'preview', rendered, to: phone, type },
          query: req.query,
        }),
      );
    }

    return res.send(
      testPage({
        user: req.user,
        sessions,
        values: { to: config.testNumber, type: 'invoice' },
        result: null,
        query: req.query,
      }),
    );
  } catch (error) {
    return next(error);
  }
});

dashboardRouter.post('/test', async (req, res, next) => {
  try {
    const sessions = await sessionsWithLiveStatus(req.user.tenantId);
    const action = req.body.action === 'send' ? 'send' : 'preview';
    const type = String(req.body.type || '').trim();
    const values = { ...req.body };
    const data = collectTestData(req.body);
    const phone = normalizePhone(req.body.to);

    const fail = (error) =>
      res.send(testPage({ user: req.user, sessions, values, result: { kind: 'error', error }, query: req.query }));

    if (!isMessageType(type)) return fail('Choose a valid message type.');
    if (!phone) return fail('Enter a valid recipient number, for example 0722 000 000 or +254722000000.');

    const errors = validateMessageInput(type, data);
    if (errors.length) return fail(errors.join(' '));

    const template = await one(`SELECT body FROM templates WHERE tenant_id = ? AND type = ?`, [req.user.tenantId, type]);
    const messageId = newId();
    const rendered = renderMessage({
      type,
      data,
      tenant: req.user.tenant,
      messageId,
      templateBody: template?.body || null,
    });

    if (action === 'preview') {
      return res.send(
        testPage({
          user: req.user,
          sessions,
          values,
          result: { kind: 'preview', rendered, to: phone, type },
          query: req.query,
        }),
      );
    }

    const session = await ensureLiveSession(sessions, req.user.tenantId);
    if (!session) {
      return fail(
        'No WhatsApp session is online and it could not be reconnected automatically. Open WhatsApp Session, link a number or restart the session, then try again.',
      );
    }

    let image = null;
    try {
      const { buildDocumentMessage } = await import('../documents/proof.js');
      image = await buildDocumentMessage({ tenant: req.user.tenant, type, data, rendered });
    } catch (imageError) {
      console.warn('[dashboard] test image failed:', imageError.message);
    }

    let waId;
    try {
      waId = await manager.sendRendered(session.id, phone, rendered, { image });
    } catch (error) {
      const reason =
        error.code === 'SESSION_OFFLINE'
          ? 'The WhatsApp session went offline while sending. Restart it and try again.'
          : `Send failed: ${error.message}`;
      return fail(reason);
    }
    const docWaId = image ? waId : null;

    // Record the test in the message log when the account has an API key to attribute it to.
    const key = await one(
      `SELECT id FROM api_keys WHERE tenant_id = ? AND status = 'active' ORDER BY created_at ASC LIMIT 1`,
      [req.user.tenantId],
    );
    let stored = false;
    if (key) {
      try {
        await run(
          `INSERT INTO messages
            (id, tenant_id, api_key_id, type, to_phone, caller_reference, payload, rendered, status, wa_message_id, attempts, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'sent', ?, 1, ?, ?)`,
          [
            messageId,
            req.user.tenantId,
            key.id,
            type,
            phone,
            `test-${messageId}`,
            JSON.stringify({ data }),
            JSON.stringify(rendered),
            waId,
            nowIso(),
            nowIso(),
          ],
        );
        stored = true;
      } catch {
        stored = false;
      }
    }

    // Redirect after sending so a refresh cannot repeat the action (and
    // browsers stop warning about resubmitting the form).
    if (stored) {
      return res.redirect('/dashboard/test?sent=' + encodeURIComponent(messageId));
    }

    return res.send(
      testPage({
        user: req.user,
        sessions,
        values,
        result: { kind: 'sent', rendered, to: phone, type, waId, docWaId, session },
        query: req.query,
      }),
    );
  } catch (error) {
    return next(error);
  }
});

/* -------------------------------- Messages ------------------------------- */

dashboardRouter.post('/test/reconnect', async (req, res, next) => {
  try {
    const sessions = await loadSessions(req.user.tenantId);
    const target = sessions.find(
      (session) => !['unclaimed', 'revoked', 'logged_out', 'conflict'].includes(session.status),
    );
    if (!target) {
      return res.redirect(
        '/dashboard/test?err=' + encodeURIComponent('No linked session to reconnect. Link a WhatsApp number first.'),
      );
    }
    await manager.restartForTenant(target.id, req.user.tenantId);
    return res.redirect(
      '/dashboard/test?ok=' +
        encodeURIComponent(`Reconnecting ${target.phone || 'your WhatsApp'} — wait a few seconds, then refresh this page.`),
    );
  } catch (error) {
    return res.redirect('/dashboard/test?err=' + encodeURIComponent(error.message));
  }
});

/* ------------------------------- Customers ------------------------------ */

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (/\.(xlsx|xls|csv)$/i.test(file.originalname || '')) cb(null, true);
    else cb(new Error('Please upload an Excel (.xlsx) or CSV file.'));
  },
});

function cellText(value) {
  if (value == null) return '';
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'object') {
    if (Array.isArray(value.richText)) return value.richText.map((t) => t.text || '').join('').trim();
    if ('result' in value) return cellText(value.result);
    if ('text' in value) return String(value.text).trim();
    return '';
  }
  return String(value).trim();
}

const HEADER_ALIASES = {
  phone: 'phone', mobile: 'phone', msisdn: 'phone', number: 'phone', whatsapp: 'phone',
  telephone: 'phone', contact: 'phone', phonenumber: 'phone',
  name: 'customer_name', customername: 'customer_name', customer: 'customer_name',
  fullname: 'customer_name', client: 'customer_name',
  accountref: 'account_ref', account: 'account_ref', accountnumber: 'account_ref', acct: 'account_ref',
  package: 'package', plan: 'package', product: 'package', service: 'package',
  amount: 'amount', dueamount: 'amount', balance: 'amount', due: 'amount', amountdue: 'amount', price: 'amount',
  invoiceref: 'invoice_ref', invoice: 'invoice_ref', invoicenumber: 'invoice_ref',
  expirydate: 'expiry_date', expiry: 'expiry_date', expires: 'expiry_date', duedate: 'expiry_date',
  validuntil: 'expiry_date',
  status: 'status',
  notes: 'notes', note: 'notes', remark: 'notes', remarks: 'notes',
};

function parseAmount(value) {
  if (value == null || value === '') return null;
  const n = Number(String(value).replace(/[^0-9.\-]/g, ''));
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function parseExpiry(value) {
  const text = cellText(value);
  if (!text) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0, 10);
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? text.slice(0, 120) : date.toISOString().slice(0, 10);
}

function validCustomerStatus(value) {
  return ['active', 'suspended', 'expired'].includes(value) ? value : null;
}

async function readUploadRows(file) {
  const name = String(file.originalname || '').toLowerCase();
  let matrix = [];
  if (name.endsWith('.csv')) {
    const text = file.buffer.toString('utf8').replace(/^\uFEFF/, '');
    matrix = text
      .split(/\r?\n/)
      .filter((line) => line.trim())
      .map((line) => line.split(',').map((cell) => cell.trim().replace(/^"(.*)"$/, '$1')));
  } else {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(file.buffer);
    const sheet = workbook.worksheets[0];
    if (!sheet) throw new Error('The Excel file has no sheets.');
    sheet.eachRow((row) => matrix.push(row.values.slice(1).map(cellText)));
  }
  if (!matrix.length) return [];
  const headers = matrix[0].map((h) =>
    HEADER_ALIASES[String(h || '').toLowerCase().replace(/[^a-z0-9]/g, '')] || null,
  );
  return matrix
    .slice(1)
    .filter((row) => row.some((cell) => String(cell ?? '').trim() !== ''))
    .map((row) => {
      const obj = {};
      headers.forEach((key, i) => {
        if (key) obj[key] = row[i];
      });
      return obj;
    });
}

async function upsertCustomer(tenantId, data, source) {
  const phone = normalizePhone(data.phone);
  if (!phone) return 'skipped';
  const amount = parseAmount(data.amount);
  const expiry = parseExpiry(data.expiry_date);
  const status = validCustomerStatus(String(data.status || '').trim().toLowerCase());
  const existing = await one(`SELECT * FROM customers WHERE tenant_id = ? AND phone = ?`, [tenantId, phone]);
  const text = (v) => (v == null || String(v).trim() === '' ? null : String(v).trim());
  if (existing) {
    await run(
      `UPDATE customers SET customer_name = COALESCE(?, customer_name), account_ref = COALESCE(?, account_ref),
         package = COALESCE(?, package), amount = COALESCE(?, amount), invoice_ref = COALESCE(?, invoice_ref),
         expiry_date = COALESCE(?, expiry_date), status = COALESCE(?, status), notes = COALESCE(?, notes),
         source = ?, updated_at = ? WHERE id = ?`,
      [
        text(data.customer_name), text(data.account_ref), text(data.package), amount,
        text(data.invoice_ref), expiry, status, text(data.notes), source, nowIso(), existing.id,
      ],
    );
    return 'updated';
  }
  await run(
    `INSERT INTO customers
       (id, tenant_id, phone, customer_name, account_ref, package, amount, invoice_ref, expiry_date, status, opt_out, source, notes, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)`,
    [
      newId(), tenantId, phone, text(data.customer_name), text(data.account_ref), text(data.package),
      amount, text(data.invoice_ref), expiry, status || 'active', source, text(data.notes), nowIso(), nowIso(),
    ],
  );
  return 'added';
}

function messageListFilters(query, tenantId) {
  const filters = {
    q: String(query.q || '').trim(),
    type: String(query.type || '').trim(),
    status: String(query.status || '').trim(),
    from: String(query.from || '').trim(),
    to: String(query.to || '').trim(),
  };
  const clauses = ['tenant_id = ?'];
  const args = [tenantId];
  if (filters.q) {
    clauses.push('(to_phone LIKE ? OR caller_reference LIKE ? OR id LIKE ? OR campaign_id LIKE ?)');
    const like = `%${filters.q}%`;
    args.push(like, like, like, like);
  }
  if (filters.type && isMessageType(filters.type)) {
    clauses.push('type = ?');
    args.push(filters.type);
  }
  if (filters.status) {
    clauses.push('status = ?');
    args.push(filters.status);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(filters.from)) {
    clauses.push('created_at >= ?');
    args.push(`${filters.from}T00:00:00.000Z`);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(filters.to)) {
    clauses.push('created_at <= ?');
    args.push(`${filters.to}T23:59:59.999Z`);
  }
  return { filters, clauses, args };
}

function customerListFilters(query, tenantId) {
  const filters = {
    q: String(query.q || '').trim(),
    status: String(query.status || '').trim(),
  };
  const clauses = ['tenant_id = ?'];
  const args = [tenantId];
  if (filters.q) {
    clauses.push('(customer_name LIKE ? OR phone LIKE ? OR account_ref LIKE ? OR invoice_ref LIKE ?)');
    const like = `%${filters.q}%`;
    args.push(like, like, like, like);
  }
  if (validCustomerStatus(filters.status)) {
    clauses.push('status = ?');
    args.push(filters.status);
  }
  return { filters, clauses, args };
}

async function customerStats(tenantId) {
  const count = async (sql, args = []) => Number((await one(sql, [tenantId, ...args]))?.c || 0);
  return {
    total: await count(`SELECT COUNT(*) AS c FROM customers WHERE tenant_id = ?`),
    active: await count(`SELECT COUNT(*) AS c FROM customers WHERE tenant_id = ? AND status = 'active'`),
    suspended: await count(`SELECT COUNT(*) AS c FROM customers WHERE tenant_id = ? AND status = 'suspended'`),
    expired: await count(
      `SELECT COUNT(*) AS c FROM customers WHERE tenant_id = ? AND (status = 'expired' OR (expiry_date IS NOT NULL AND expiry_date < date('now')))`,
    ),
    expiringSoon: await count(
      `SELECT COUNT(*) AS c FROM customers WHERE tenant_id = ? AND status = 'active' AND expiry_date IS NOT NULL AND expiry_date >= date('now') AND expiry_date <= date('now', '+7 days')`,
    ),
    optedOut: await count(`SELECT COUNT(*) AS c FROM customers WHERE tenant_id = ? AND opt_out = 1`),
  };
}

function styledSheet(workbook, title, headers, rows) {
  const sheet = workbook.addWorksheet(title);
  sheet.columns = headers.map((h) => ({ header: h.title, key: h.key, width: h.width || 20 }));
  sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D4ED8' } };
  sheet.getRow(1).alignment = { vertical: 'middle' };
  for (const row of rows) sheet.addRow(row);
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
  return sheet;
}

dashboardRouter.get('/customers', async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page || 1) || 1);
    const limit = 25;
    const { filters, clauses, args } = customerListFilters(req.query, req.user.tenantId);
    const rows = await all(
      `SELECT * FROM customers WHERE ${clauses.join(' AND ')}
        ORDER BY (expiry_date IS NULL), expiry_date ASC, customer_name ASC LIMIT ${limit + 1} OFFSET ${(page - 1) * limit}`,
      args,
    );
    const hasNext = rows.length > limit;
    return res.send(
      customersPage({
        user: req.user,
        rows: rows.slice(0, limit),
        filters,
        stats: await customerStats(req.user.tenantId),
        query: req.query,
        page,
        hasNext,
      }),
    );
  } catch (error) {
    return next(error);
  }
});

dashboardRouter.post('/customers', async (req, res, next) => {
  try {
    const result = await upsertCustomer(
      req.user.tenantId,
      {
        phone: req.body.phone, customer_name: req.body.customer_name, account_ref: req.body.account_ref,
        package: req.body.package, amount: req.body.amount, invoice_ref: req.body.invoice_ref,
        expiry_date: req.body.expiry_date, status: req.body.status,
      },
      'manual',
    );
    if (result === 'skipped') {
      return res.redirect('/dashboard/customers?err=' + encodeURIComponent('Enter a valid phone number, e.g. 0740 000 000.'));
    }
    await audit(req.user.tenantId, req.user.email, 'customer.create', { result });
    return res.redirect('/dashboard/customers?ok=' + encodeURIComponent(result === 'added' ? 'Customer added.' : 'Customer updated (phone already existed).'));
  } catch (error) {
    return next(error);
  }
});

dashboardRouter.post('/customers/import', upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) {
      return res.redirect('/dashboard/customers?err=' + encodeURIComponent('Choose an Excel or CSV file to upload.'));
    }
    const rows = await readUploadRows(req.file);
    if (!rows.length) {
      return res.redirect('/dashboard/customers?err=' + encodeURIComponent('No data rows found. Make sure the first row contains column headers like phone, customer_name, amount, expiry_date.'));
    }
    let added = 0;
    let updated = 0;
    let skipped = 0;
    for (const row of rows) {
      const outcome = await upsertCustomer(req.user.tenantId, row, 'import');
      if (outcome === 'added') added += 1;
      else if (outcome === 'updated') updated += 1;
      else skipped += 1;
    }
    await audit(req.user.tenantId, req.user.email, 'customer.import', { added, updated, skipped });
    return res.redirect(
      '/dashboard/customers?ok=' +
        encodeURIComponent(`Import complete: ${added} added, ${updated} updated, ${skipped} skipped (invalid or missing phone).`),
    );
  } catch (error) {
    if (error?.message?.includes('Please upload')) {
      return res.redirect('/dashboard/customers?err=' + encodeURIComponent(error.message));
    }
    return next(error);
  }
});

dashboardRouter.get('/customers/template.xlsx', async (req, res, next) => {
  try {
    const workbook = new ExcelJS.Workbook();
    styledSheet(
      workbook,
      'Customers',
      [
        { title: 'phone', key: 'phone', width: 16 }, { title: 'customer_name', key: 'customer_name', width: 22 },
        { title: 'account_ref', key: 'account_ref', width: 16 }, { title: 'package', key: 'package', width: 18 },
        { title: 'amount', key: 'amount', width: 12 }, { title: 'invoice_ref', key: 'invoice_ref', width: 16 },
        { title: 'expiry_date', key: 'expiry_date', width: 14 }, { title: 'status', key: 'status', width: 12 },
      ],
      [
        { phone: '0740000000', customer_name: 'Example Customer', account_ref: 'WP-1001', package: 'Home 10Mbps', amount: 2500, invoice_ref: 'INV-1001', expiry_date: '2026-12-31', status: 'active' },
      ],
    );
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="whizpoint-customers-template.xlsx"');
    await workbook.xlsx.write(res);
    return res.end();
  } catch (error) {
    return next(error);
  }
});

dashboardRouter.get('/customers/export.xlsx', async (req, res, next) => {
  try {
    const { clauses, args } = customerListFilters(req.query, req.user.tenantId);
    const rows = await all(
      `SELECT * FROM customers WHERE ${clauses.join(' AND ')} ORDER BY customer_name ASC, phone ASC LIMIT 10000`,
      args,
    );
    const workbook = new ExcelJS.Workbook();
    styledSheet(
      workbook,
      'Customers backup',
      [
        { title: 'Phone', key: 'phone', width: 16 }, { title: 'Customer Name', key: 'customer_name', width: 24 },
        { title: 'Account Ref', key: 'account_ref', width: 16 }, { title: 'Package', key: 'package', width: 18 },
        { title: 'Amount (KES)', key: 'amount', width: 14 }, { title: 'Invoice Ref', key: 'invoice_ref', width: 16 },
        { title: 'Expiry Date', key: 'expiry_date', width: 14 }, { title: 'Status', key: 'status', width: 12 },
        { title: 'Opted Out', key: 'opt_out', width: 12 }, { title: 'Source', key: 'source', width: 12 },
        { title: 'Notes', key: 'notes', width: 28 },
        { title: 'Created', key: 'created_at', width: 20 }, { title: 'Updated', key: 'updated_at', width: 20 },
      ],
      rows.map((c) => ({
        phone: c.phone, customer_name: c.customer_name || '', account_ref: c.account_ref || '',
        package: c.package || '', amount: c.amount ?? '', invoice_ref: c.invoice_ref || '',
        expiry_date: c.expiry_date || '', status: c.status, opt_out: c.opt_out ? 'Yes' : 'No',
        source: c.source, notes: c.notes || '', created_at: c.created_at, updated_at: c.updated_at,
      })),
    );
    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="customers-backup-${stamp}.xlsx"`);
    await workbook.xlsx.write(res);
    return res.end();
  } catch (error) {
    return next(error);
  }
});

dashboardRouter.post('/customers/send', async (req, res, next) => {
  try {
    const ids = parseList(req.body.customer_ids);
    const type = String(req.body.type || 'invoice').trim();
    const allowed = ['invoice', 'expiry_reminder', 'suspended', 'welcome', 'custom'];
    if (!ids.length) {
      return res.redirect('/dashboard/customers?err=' + encodeURIComponent('Tick at least one customer first.'));
    }
    if (!allowed.includes(type)) {
      return res.redirect('/dashboard/customers?err=' + encodeURIComponent('Choose a valid message type for bulk sending.'));
    }
    const tenant = await one(`SELECT * FROM tenants WHERE id = ?`, [req.user.tenantId]);
    const apiKey = await one(
      `SELECT * FROM api_keys WHERE tenant_id = ? AND status = 'active' ORDER BY created_at ASC LIMIT 1`,
      [req.user.tenantId],
    );
    if (!tenant || !apiKey) {
      return res.redirect('/dashboard/customers?err=' + encodeURIComponent('Create an API key first - bulk messages are sent through your active key.'));
    }
    if (type === 'custom' && !String(req.body.custom_text || '').trim()) {
      return res.redirect('/dashboard/customers?err=' + encodeURIComponent('Enter the custom message text.'));
    }

    const campaignId = `camp_${newId()}`;
    let queued = 0;
    let skipped = 0;
    let firstError = '';
    for (const id of ids) {
      const c = await one(`SELECT * FROM customers WHERE id = ? AND tenant_id = ?`, [id, req.user.tenantId]);
      if (!c || c.opt_out) { skipped += 1; continue; }
      const invoiceRef =
        c.invoice_ref || `INV-${c.account_ref || c.phone.slice(-6)}-${newId().slice(0, 4).toUpperCase()}`;
      let data;
      if (type === 'invoice') {
        data = { customer_name: c.customer_name || '', amount: c.amount != null ? String(c.amount) : '', invoice_ref: invoiceRef, account_ref: c.account_ref || '', package: c.package || '', due_date: c.expiry_date || '' };
      } else if (type === 'expiry_reminder') {
        if (!c.expiry_date) { skipped += 1; continue; }
        data = { customer_name: c.customer_name || '', amount: c.amount != null ? String(c.amount) : '', invoice_ref: invoiceRef, account_ref: c.account_ref || '', package: c.package || '', expiry_date: c.expiry_date };
      } else if (type === 'suspended') {
        data = { customer_name: c.customer_name || '', amount: c.amount != null ? String(c.amount) : '', invoice_ref: invoiceRef, account_ref: c.account_ref || '', reason: String(req.body.reason || '').trim() };
      } else if (type === 'welcome') {
        data = { customer_name: c.customer_name || '', package: c.package || '', account_ref: c.account_ref || '', valid_until: c.expiry_date || '' };
      } else {
        const text = String(req.body.custom_text)
          .replaceAll('{{name}}', c.customer_name || '').replaceAll('{{customer_name}}', c.customer_name || '')
          .replaceAll('{{amount}}', c.amount != null ? String(c.amount) : '')
          .replaceAll('{{invoice_ref}}', invoiceRef).replaceAll('{{account_ref}}', c.account_ref || '')
          .replaceAll('{{package}}', c.package || '').replaceAll('{{phone}}', c.phone);
        data = { text };
      }
      const result = await createOutboundMessage({
        tenant, apiKey, to: c.phone, type,
        reference: `bulk-${campaignId}-${c.phone}`,
        data, customerId: c.id, campaignId,
      });
      if (result.error) {
        skipped += 1;
        if (!firstError) firstError = result.error;
      } else {
        queued += 1;
      }
    }
    await audit(req.user.tenantId, req.user.email, 'customer.bulk_send', { type, campaignId, queued, skipped });
    const ok = `Queued ${queued} message(s) for campaign ${campaignId}.${skipped ? ` Skipped ${skipped}.` : ''}${firstError ? ` First issue: ${firstError}` : ''}`;
    return res.redirect('/dashboard/messages?ok=' + encodeURIComponent(ok) + '&q=' + encodeURIComponent(campaignId));
  } catch (error) {
    return next(error);
  }
});

dashboardRouter.post('/customers/:id/update', async (req, res, next) => {
  try {
    const existing = await one(`SELECT * FROM customers WHERE id = ? AND tenant_id = ?`, [req.params.id, req.user.tenantId]);
    if (!existing) return res.redirect('/dashboard/customers?err=' + encodeURIComponent('Customer not found.'));
    const phone = normalizePhone(req.body.phone);
    if (!phone) return res.redirect('/dashboard/customers?err=' + encodeURIComponent('Enter a valid phone number.'));
    const clash = await one(`SELECT id FROM customers WHERE tenant_id = ? AND phone = ? AND id != ?`, [req.user.tenantId, phone, existing.id]);
    if (clash) return res.redirect('/dashboard/customers?err=' + encodeURIComponent('Another customer already has this phone number.'));
    const text = (v) => (v == null || String(v).trim() === '' ? null : String(v).trim());
    await run(
      `UPDATE customers SET phone = ?, customer_name = ?, account_ref = ?, package = ?, amount = ?,
         invoice_ref = ?, expiry_date = ?, status = ?, updated_at = ? WHERE id = ?`,
      [
        phone, text(req.body.customer_name), text(req.body.account_ref), text(req.body.package),
        parseAmount(req.body.amount), text(req.body.invoice_ref), parseExpiry(req.body.expiry_date),
        validCustomerStatus(String(req.body.status || '').toLowerCase()) || existing.status,
        nowIso(), existing.id,
      ],
    );
    await audit(req.user.tenantId, req.user.email, 'customer.update', { id: existing.id });
    return res.redirect('/dashboard/customers?ok=' + encodeURIComponent('Customer updated.'));
  } catch (error) {
    return next(error);
  }
});

dashboardRouter.post('/customers/:id/toggle-opt-out', async (req, res, next) => {
  try {
    const existing = await one(`SELECT * FROM customers WHERE id = ? AND tenant_id = ?`, [req.params.id, req.user.tenantId]);
    if (existing) {
      await run(`UPDATE customers SET opt_out = ?, updated_at = ? WHERE id = ?`, [existing.opt_out ? 0 : 1, nowIso(), existing.id]);
    }
    return res.redirect('/dashboard/customers?ok=' + encodeURIComponent(existing?.opt_out ? 'Customer opted back in.' : 'Customer marked as opted out.'));
  } catch (error) {
    return next(error);
  }
});

dashboardRouter.post('/customers/:id/delete', async (req, res, next) => {
  try {
    await run(`DELETE FROM customers WHERE id = ? AND tenant_id = ?`, [req.params.id, req.user.tenantId]);
    await audit(req.user.tenantId, req.user.email, 'customer.delete', { id: req.params.id });
    return res.redirect('/dashboard/customers?ok=' + encodeURIComponent('Customer deleted.'));
  } catch (error) {
    return next(error);
  }
});

/* ------------------------------ Bulk messaging --------------------------- */

dashboardRouter.get('/bulk', async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page || 1) || 1);
    const limit = 25;
    const { filters, clauses, args } = customerListFilters(req.query, req.user.tenantId);
    if (req.query.expiring === '1') {
      clauses.push(`status = 'active' AND expiry_date IS NOT NULL AND expiry_date >= date('now') AND expiry_date <= date('now', '+7 days')`);
      filters.expiring = '1';
    }
    const rows = await all(
      `SELECT * FROM customers WHERE ${clauses.join(' AND ')}
        ORDER BY (expiry_date IS NULL), expiry_date ASC, customer_name ASC LIMIT ${limit + 1} OFFSET ${(page - 1) * limit}`,
      args,
    );
    const campaigns = await all(
      `SELECT campaign_id, type, COUNT(*) AS total,
          SUM(CASE WHEN status = 'delivered' THEN 1 ELSE 0 END) AS delivered,
          SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed,
          SUM(CASE WHEN status IN ('queued', 'sending', 'sent') THEN 1 ELSE 0 END) AS pending,
          MIN(created_at) AS first_at
       FROM messages WHERE tenant_id = ? AND campaign_id IS NOT NULL
       GROUP BY campaign_id, type ORDER BY MIN(created_at) DESC LIMIT 20`,
      [req.user.tenantId],
    );
    return res.send(
      bulkPage({
        user: req.user,
        rows: rows.slice(0, limit),
        filters,
        campaigns,
        stats: await customerStats(req.user.tenantId),
        query: req.query,
        page,
        hasNext: rows.length > limit,
      }),
    );
  } catch (error) {
    return next(error);
  }
});

/* ------------------------------ Technicians ----------------------------- */

function isTicketManager(req) {
  return isPlatformAdmin(req) || req.user?.role === 'owner';
}

dashboardRouter.get('/technicians', async (req, res, next) => {
  try {
    const technicians = await listTechnicians(req.user.tenantId);
    const countRows = await all(
      `SELECT assigned_technician_id AS id, COUNT(*) AS c
         FROM tickets
        WHERE tenant_id = ? AND assigned_technician_id IS NOT NULL AND status NOT IN ('resolved','closed')
        GROUP BY assigned_technician_id`,
      [req.user.tenantId],
    );
    const counts = Object.fromEntries(countRows.map((r) => [r.id, Number(r.c || 0)]));
    return res.send(techniciansPage({ user: req.user, technicians, counts, query: req.query }));
  } catch (error) {
    return next(error);
  }
});

dashboardRouter.post('/technicians', async (req, res, next) => {
  try {
    const result = await createTechnician({
      tenantId: req.user.tenantId,
      name: req.body.name,
      whatsappPhone: req.body.whatsapp_phone,
      actor: req.user.email,
    });
    if (!result.ok) {
      return res.redirect('/dashboard/technicians?err=' + encodeURIComponent(result.error));
    }
    return res.redirect('/dashboard/technicians?ok=' + encodeURIComponent(`${result.technician.name} added.`));
  } catch (error) {
    return next(error);
  }
});

dashboardRouter.post('/technicians/:id/update', async (req, res, next) => {
  try {
    const result = await updateTechnician({
      tenantId: req.user.tenantId,
      id: req.params.id,
      name: req.body.name,
      whatsappPhone: req.body.whatsapp_phone,
      actor: req.user.email,
    });
    if (!result.ok) {
      return res.redirect('/dashboard/technicians?err=' + encodeURIComponent(result.error));
    }
    return res.redirect('/dashboard/technicians?ok=' + encodeURIComponent('Technician updated.'));
  } catch (error) {
    return next(error);
  }
});

dashboardRouter.post('/technicians/:id/delete', async (req, res, next) => {
  try {
    const result = await deleteTechnician({
      tenantId: req.user.tenantId,
      id: req.params.id,
      actor: req.user.email,
    });
    if (!result.ok) {
      return res.redirect('/dashboard/technicians?err=' + encodeURIComponent(result.error));
    }
    return res.redirect('/dashboard/technicians?ok=' + encodeURIComponent('Technician removed.'));
  } catch (error) {
    return next(error);
  }
});

/* ------------------------------ Support tickets -------------------------- */

async function loadTicketTechnicians(tenantId) {
  const staff = await all(`SELECT id, email FROM users WHERE tenant_id = ? ORDER BY email ASC`, [tenantId]);
  const technicians = await listTechnicians(tenantId);
  return { staff, technicians };
}

/** Owners and platform admins see every ticket; staff see all business tickets. */
function canSeeTicket(req, ticket) {
  if (isPlatformAdmin(req) || req.user?.role === 'owner') return true;
  return ticket.tenant_id === (req.user?.tenantId || req.user?.tenant_id);
}

function ticketScopeClause(_req) {
  return { sql: '', args: [] };
}

/** Resolves a full ticket id or the short TKT-XXXXXXXX reference shown in chat. */
async function findTicketForTenant(tenantId, rawRef) {
  const value = String(rawRef || '').trim();
  const short = /^TKT-([A-Za-z0-9]{8})$/i.exec(value);
  const selectSql = `
    SELECT t.*,
           u.email AS assignee_email,
           tc.name AS technician_name,
           tc.whatsapp_phone AS technician_phone
      FROM tickets t
      LEFT JOIN users u ON u.id = t.assigned_user_id
      LEFT JOIN technicians tc ON tc.id = t.assigned_technician_id`;
  if (short) {
    return one(`${selectSql} WHERE t.tenant_id = ? AND t.id LIKE ?`, [tenantId, `${short[1].toLowerCase()}%`]);
  }
  return one(`${selectSql} WHERE t.tenant_id = ? AND t.id = ?`, [tenantId, value]);
}

dashboardRouter.get('/tickets/:ticketRef', async (req, res, next) => {
  try {
    const ticket = await findTicketForTenant(req.user.tenantId, req.params.ticketRef);
    if (!ticket || !canSeeTicket(req, ticket)) {
      return res.redirect('/dashboard/tickets?err=' + encodeURIComponent('Ticket not found.'));
    }
    const [{ staff, technicians }, tenant, events, activeLink, customerLink, pendingNotifs] = await Promise.all([
      loadTicketTechnicians(req.user.tenantId),
      one(`SELECT id, support_url, channel_url FROM tenants WHERE id = ?`, [req.user.tenantId]),
      ticketEvents(ticket.id, 100),
      activeTokenForTicket(ticket.id),
      customerLinkForTicket(ticket.id),
      all(`SELECT kind, attempts, last_error, created_at FROM ticket_notifications WHERE ticket_id = ? AND sent_at IS NULL`, [ticket.id]),
    ]);
    return res.send(
      ticketDetailPage({
        user: req.user,
        ticket: { ...ticket, support_slug: supportSlug(tenant) },
        technicians,
        staff,
        events,
        activeLink,
        customerLink,
        pendingNotifications: pendingNotifs,
        canManageTickets: isTicketManager(req),
        query: req.query,
      }),
    );
  } catch (error) {
    return next(error);
  }
});

dashboardRouter.get('/tickets', async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page || 1) || 1);
    const limit = 25;
    const rawTab = String(req.query.tab || 'all').trim().toLowerCase();
    const activeTab = ['unassigned', 'overdue', 'reviews', 'all'].includes(rawTab) ? rawTab : 'all';
    const filters = {
      status: String(req.query.status || '').trim(),
      priority: String(req.query.priority || '').trim(),
      assignee: String(req.query.assignee || '').trim(),
      ref: String(req.query.ref || '').trim(),
      tab: activeTab,
      assign: req.query.assign === '1',
    };
    if (/^TKT-[A-Za-z0-9]{8}$/i.test(filters.ref)) {
      return res.redirect(`/dashboard/tickets/${encodeURIComponent(filters.ref.toUpperCase())}`);
    }
    const nowIsoStr = nowIso();
    const soonIsoStr = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    const scope = ticketScopeClause(req);
    const clauses = ['t.tenant_id = ?'];
    const args = [req.user.tenantId];
    if (scope.sql) {
      clauses.push(scope.sql);
      args.push(...scope.args);
    }
    if (activeTab === 'unassigned') {
      clauses.push(`t.assigned_technician_id IS NULL AND t.assigned_user_id IS NULL AND t.status NOT IN ('resolved', 'closed')`);
    } else if (activeTab === 'overdue') {
      clauses.push(`t.status NOT IN ('resolved', 'closed') AND t.sla_due_at IS NOT NULL AND t.sla_due_at <= ?`);
      args.push(soonIsoStr);
    } else if (activeTab === 'reviews') {
      clauses.push(`t.csat IS NOT NULL`);
    }
    if (['new', 'open', 'in_progress', 'resolved', 'closed'].includes(filters.status)) {
      clauses.push('t.status = ?');
      args.push(filters.status);
    }
    if (['low', 'normal', 'high', 'urgent'].includes(filters.priority)) {
      clauses.push('t.priority = ?');
      args.push(filters.priority);
    }
    if (filters.assignee === '__unassigned') {
      clauses.push('t.assigned_technician_id IS NULL AND t.assigned_user_id IS NULL');
    } else if (filters.assignee) {
      clauses.push('(t.assigned_technician_id = ? OR t.assigned_user_id = ?)');
      args.push(filters.assignee, filters.assignee);
    }
    const rows = await all(
      `SELECT t.*,
              u.email AS assignee_email,
              tc.name AS technician_name,
              tc.whatsapp_phone AS technician_phone
         FROM tickets t
         LEFT JOIN users u ON u.id = t.assigned_user_id
         LEFT JOIN technicians tc ON tc.id = t.assigned_technician_id
        WHERE ${clauses.join(' AND ')}
        ORDER BY
          CASE WHEN t.status IN ('resolved','closed') THEN 3
               WHEN t.assigned_technician_id IS NULL AND t.assigned_user_id IS NULL THEN 0
               WHEN t.sla_due_at IS NOT NULL AND t.sla_due_at <= ? THEN 1
               ELSE 2 END ASC,
          t.created_at DESC
        LIMIT ${limit + 1} OFFSET ${(page - 1) * limit}`,
      [...args, soonIsoStr],
    );
    const { staff, technicians } = await loadTicketTechnicians(req.user.tenantId);
    const count = async (where, extra = []) =>
      Number((await one(`SELECT COUNT(*) AS c FROM tickets t WHERE ${where}`, [req.user.tenantId, ...scope.args, ...extra]))?.c || 0);
    const visible = scope.sql ? `t.tenant_id = ? AND ${scope.sql}` : `t.tenant_id = ?`;
    const stats = {
      total: await count(visible),
      newCount: await count(`${visible} AND t.status = 'new'`),
      openCount: await count(`${visible} AND t.status IN ('open', 'in_progress')`),
      resolvedCount: await count(`${visible} AND t.status IN ('resolved', 'closed')`),
      unassigned: await count(`${visible} AND t.assigned_technician_id IS NULL AND t.assigned_user_id IS NULL AND t.status NOT IN ('resolved', 'closed')`),
      overdue: await count(`${visible} AND t.status NOT IN ('resolved', 'closed') AND t.sla_due_at IS NOT NULL AND t.sla_due_at <= ?`, [soonIsoStr]),
      strictOverdue: await count(`${visible} AND t.status NOT IN ('resolved', 'closed') AND t.sla_due_at IS NOT NULL AND t.sla_due_at <= ?`, [nowIsoStr]),
      reviewsTotal: await count(`${visible} AND t.csat IS NOT NULL`),
      reviewsGood: await count(`${visible} AND t.csat = 'good'`),
      reviewsBad: await count(`${visible} AND t.csat = 'bad'`),
      pendingRetries: Number((await one(`SELECT COUNT(*) AS c FROM ticket_notifications WHERE tenant_id = ? AND sent_at IS NULL AND attempts < 10`, [req.user.tenantId]))?.c || 0),
    };
    return res.send(
      ticketsPage({
        user: req.user,
        rows: rows.slice(0, limit),
        staff,
        technicians,
        filters,
        stats,
        canManageTickets: isTicketManager(req),
        query: req.query,
        page,
        hasNext: rows.length > limit,
      }),
    );
  } catch (error) {
    return next(error);
  }
});

dashboardRouter.post('/tickets/:id/assign', async (req, res, next) => {
  try {
    if (!isTicketManager(req)) {
      return res.redirect('/dashboard/tickets?err=' + encodeURIComponent('Only owners and admins can assign tickets.'));
    }
    const ticket = await findTicketForTenant(req.user.tenantId, req.params.id);
    if (!ticket || !canSeeTicket(req, ticket)) {
      return res.redirect('/dashboard/tickets?err=' + encodeURIComponent('Ticket not found.'));
    }
    const techId = String(req.body.technician_id || req.body.assigned_technician_id || '').trim();
    const slaMinutes = Number(req.body.sla_minutes || 60);
    const ref = `TKT-${ticket.id.slice(0, 8).toUpperCase()}`;
    const returnTo = safeReturnToTickets(req.body.return_to, ref);
    if (!techId) {
      await unassignTicket({ tenantId: req.user.tenantId, ticket, actor: req.user.email });
      return res.redirect(`${returnTo}?ok=` + encodeURIComponent('Technician unassigned.'));
    }
    const result = await assignTicket({
      tenantId: req.user.tenantId,
      ticket,
      technicianId: techId,
      actor: req.user.email,
      slaMinutes,
    });
    if (!result.ok) {
      return res.redirect(`${returnTo}?err=` + encodeURIComponent(result.error));
    }
    const summary = result.results?.technician || result.results?.customer || result.results?.group
      ? `Assigned to ${result.technician.name} — WhatsApp updates sent.`
      : `Assigned to ${result.technician.name} (WhatsApp offline — open link inside ticket).`;
    return res.redirect(`${returnTo}?ok=` + encodeURIComponent(summary));
  } catch (error) {
    return next(error);
  }
});

function safeReturnToTickets(value, ref) {
  const s = String(value || '').trim();
  if (s.startsWith('/dashboard/tickets')) return s.split('?')[0];
  return `/dashboard/tickets/${encodeURIComponent(ref)}`;
}

dashboardRouter.post('/tickets/:id/update', async (req, res, next) => {
  try {
    if (!isTicketManager(req)) {
      return res.redirect('/dashboard/tickets?err=' + encodeURIComponent('Only owners and admins can update or assign tickets.'));
    }
    const ticket = await findTicketForTenant(req.user.tenantId, req.params.id);
    if (!ticket || !canSeeTicket(req, ticket)) {
      return res.redirect('/dashboard/tickets?err=' + encodeURIComponent('Ticket not found.'));
    }
    const status = ['new', 'open', 'in_progress', 'resolved', 'closed'].includes(req.body.status)
      ? req.body.status
      : ticket.status;
    const priority = ['low', 'normal', 'high', 'urgent'].includes(req.body.priority)
      ? req.body.priority
      : ticket.priority;
    const requestedTech = String(req.body.assigned_technician_id || req.body.assigned_user_id || '').trim();
    const wantedSla = Number(req.body.sla_minutes);
    const slaMinutes = SLA_OPTIONS.some((option) => option.minutes === wantedSla) ? wantedSla : 60;
    const ref = `TKT-${ticket.id.slice(0, 8).toUpperCase()}`;

    await run(`UPDATE tickets SET priority = ?, updated_at = ? WHERE id = ? AND tenant_id = ?`, [
      priority, nowIso(), ticket.id, req.user.tenantId,
    ]);

    let message = 'Ticket updated.';
    const isNewTech = Boolean(requestedTech && requestedTech !== ticket.assigned_technician_id);
    if (isNewTech) {
      const result = await assignTicket({
        tenantId: req.user.tenantId,
        ticket: { ...ticket, priority },
        technicianId: requestedTech,
        actor: req.user.email,
        slaMinutes,
      });
      if (!result.ok) {
        return res.redirect(`/dashboard/tickets/${encodeURIComponent(ref)}?err=` + encodeURIComponent(result.error));
      }
      if (status !== 'open' && status !== 'new' && status !== ticket.status) {
        await setTicketStatus({
          tenantId: req.user.tenantId,
          ticket: { ...ticket, priority, status: 'open', assigned_technician_id: requestedTech },
          status,
          actor: req.user.email,
          technician: result.technician,
        });
      }
      message = `Assigned to ${result.technician.name}; technician, customer and group notified.`;
    } else if (!requestedTech && ticket.assigned_technician_id) {
      await unassignTicket({ tenantId: req.user.tenantId, ticket, actor: req.user.email });
      if (status !== ticket.status) {
        await setTicketStatus({ tenantId: req.user.tenantId, ticket: { ...ticket, priority }, status, actor: req.user.email });
      }
      message = 'Ticket unassigned and updated.';
    } else if (status !== ticket.status) {
      const technician = ticket.assigned_technician_id
        ? await one(`SELECT * FROM technicians WHERE id = ? AND tenant_id = ?`, [ticket.assigned_technician_id, req.user.tenantId])
        : null;
      await setTicketStatus({
        tenantId: req.user.tenantId,
        ticket: { ...ticket, priority },
        status,
        actor: req.user.email,
        technician,
      });
    }

    await audit(req.user.tenantId, req.user.email, 'ticket.update', {
      id: ticket.id, status, priority, technician: requestedTech || null, sla_minutes: requestedTech ? slaMinutes : null,
    });
    return res.redirect(`/dashboard/tickets/${encodeURIComponent(ref)}?ok=` + encodeURIComponent(message));
  } catch (error) {
    return next(error);
  }
});

dashboardRouter.post('/tickets/:id/reply', async (req, res, next) => {
  try {
    if (!isTicketManager(req)) {
      return res.redirect('/dashboard/tickets?err=' + encodeURIComponent('Only owners and admins can reply to tickets.'));
    }
    const ticket = await findTicketForTenant(req.user.tenantId, req.params.id);
    if (!ticket || !canSeeTicket(req, ticket)) {
      return res.redirect('/dashboard/tickets?err=' + encodeURIComponent('Ticket not found.'));
    }
    const ref = `TKT-${ticket.id.slice(0, 8).toUpperCase()}`;
    const technician = ticket.assigned_technician_id
      ? await one(`SELECT * FROM technicians WHERE id = ? AND tenant_id = ?`, [ticket.assigned_technician_id, req.user.tenantId])
      : null;
    const result = await sendTicketReply({
      tenantId: req.user.tenantId,
      ticket,
      text: String(req.body.reply || ''),
      actor: req.user.email,
      technician,
      status: ticket.status === 'new' ? 'open' : '',
    });
    if (!result.ok) {
      return res.redirect(`/dashboard/tickets/${encodeURIComponent(ref)}?err=` + encodeURIComponent(result.error));
    }
    return res.redirect(`/dashboard/tickets/${encodeURIComponent(ref)}?ok=` + encodeURIComponent('Reply sent on WhatsApp.'));
  } catch (error) {
    return next(error);
  }
});

dashboardRouter.post('/tickets/:id/delete', async (req, res, next) => {
  try {
    if (!isTicketManager(req)) {
      return res.redirect('/dashboard/tickets?err=' + encodeURIComponent('Only owners and admins can delete tickets.'));
    }
    const ticket = await findTicketForTenant(req.user.tenantId, req.params.id);
    if (!ticket || !canSeeTicket(req, ticket)) {
      return res.redirect('/dashboard/tickets?err=' + encodeURIComponent('Ticket not found.'));
    }
    await Promise.all([
      run(`DELETE FROM ticket_events WHERE ticket_id = ?`, [ticket.id]),
      run(`DELETE FROM ticket_access_tokens WHERE ticket_id = ?`, [ticket.id]),
      run(`DELETE FROM ticket_notifications WHERE ticket_id = ?`, [ticket.id]),
      run(`DELETE FROM tickets WHERE id = ? AND tenant_id = ?`, [ticket.id, req.user.tenantId]),
    ]);
    await audit(req.user.tenantId, req.user.email, 'ticket.delete', { id: ticket.id });
    return res.redirect('/dashboard/tickets?ok=' + encodeURIComponent('Ticket deleted.'));
  } catch (error) {
    return next(error);
  }
});

dashboardRouter.get('/messages/export.xlsx', async (req, res, next) => {
  try {
    const { clauses, args } = messageListFilters(req.query, req.user.tenantId);
    const rows = await all(
      `SELECT * FROM messages WHERE ${clauses.join(' AND ')} ORDER BY created_at DESC LIMIT 5000`,
      args,
    );
    const workbook = new ExcelJS.Workbook();
    styledSheet(
      workbook,
      'Delivery report',
      [
        { title: 'Created', key: 'created_at', width: 20 }, { title: 'To Phone', key: 'to_phone', width: 16 },
        { title: 'Type', key: 'type', width: 16 }, { title: 'Reference', key: 'caller_reference', width: 26 },
        { title: 'Status', key: 'status', width: 12 }, { title: 'Attempts', key: 'attempts', width: 10 },
        { title: 'WhatsApp ID', key: 'wa_message_id', width: 24 }, { title: 'Campaign', key: 'campaign_id', width: 18 },
        { title: 'Error', key: 'error', width: 40 },
      ],
      rows.map((m) => ({
        created_at: m.created_at, to_phone: m.to_phone, type: m.type, caller_reference: m.caller_reference || '',
        status: m.status, attempts: m.attempts, wa_message_id: m.wa_message_id || '',
        campaign_id: m.campaign_id || '', error: m.error || '',
      })),
    );
    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="delivery-report-${stamp}.xlsx"`);
    await workbook.xlsx.write(res);
    return res.end();
  } catch (error) {
    return next(error);
  }
});

dashboardRouter.get('/messages', async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page || 1) || 1);
    const limit = 25;
    const offset = (page - 1) * limit;
    const { filters, clauses, args } = messageListFilters(req.query, req.user.tenantId);

    const rows = await all(
      `SELECT * FROM messages WHERE ${clauses.join(' AND ')} ORDER BY created_at DESC LIMIT ${limit + 1} OFFSET ${offset}`,
      args,
    );
    const hasNext = rows.length > limit;

    const statusRows = await all(
      `SELECT status, COUNT(*) AS c FROM messages WHERE ${clauses.join(' AND ')} GROUP BY status`,
      args,
    );
    const byStatus = Object.fromEntries(statusRows.map((r) => [r.status, Number(r.c || 0)]));
    const paidClauses = ['tenant_id = ?', `status = 'paid'`];
    const paidArgs = [req.user.tenantId];
    if (/^\d{4}-\d{2}-\d{2}$/.test(filters.from)) {
      paidClauses.push('created_at >= ?');
      paidArgs.push(`${filters.from}T00:00:00.000Z`);
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(filters.to)) {
      paidClauses.push('created_at <= ?');
      paidArgs.push(`${filters.to}T23:59:59.999Z`);
    }
    const paid = await one(
      `SELECT COUNT(*) AS c, COALESCE(SUM(amount), 0) AS s FROM payment_intents WHERE ${paidClauses.join(' AND ')}`,
      paidArgs,
    );
    const stats = {
      total: Object.values(byStatus).reduce((a, b) => a + b, 0),
      delivered: byStatus.delivered || 0,
      sent: byStatus.sent || 0,
      failed: byStatus.failed || 0,
      queued: (byStatus.queued || 0) + (byStatus.sending || 0),
      paidCount: Number(paid?.c || 0),
      paidRevenue: Number(paid?.s || 0),
    };

    return res.send(
      messagesPage({
        user: req.user,
        rows: rows.slice(0, limit),
        filters,
        stats,
        query: req.query,
        page,
        hasNext,
      }),
    );
  } catch (error) {
    return next(error);
  }
});

dashboardRouter.get('/messages/:id', async (req, res, next) => {
  try {
    const row = await one(`SELECT * FROM messages WHERE id = ? AND tenant_id = ?`, [
      req.params.id,
      req.user.tenantId,
    ]);
    if (!row) {
      return res
        .status(404)
        .send('<p>Message not found.</p><p><a href="/dashboard/messages">Back to message log</a></p>');
    }
    const events = await all(`SELECT * FROM button_events WHERE message_id = ? ORDER BY created_at DESC`, [row.id]);
    const deliveries = await all(
      `SELECT * FROM webhook_deliveries WHERE message_id = ? ORDER BY created_at DESC`,
      [row.id],
    );
    const message = {
      ...row,
      payload: JSON.parse(row.payload || '{}'),
      rendered: JSON.parse(row.rendered || '{}'),
    };
    return res.send(
      messageDetailPage({ user: req.user, message, events, deliveries, query: req.query }),
    );
  } catch (error) {
    return next(error);
  }
});

dashboardRouter.post('/messages/:id/resend', async (req, res, next) => {
  try {
    const original = await one(`SELECT * FROM messages WHERE id = ? AND tenant_id = ?`, [
      req.params.id,
      req.user.tenantId,
    ]);
    if (!original) {
      return res.redirect('/dashboard/messages?err=' + encodeURIComponent('Message not found.'));
    }
    const result = await resendMessage(original, req.user.email);
    await audit(req.user.tenantId, req.user.email, 'message.resend', { id: original.id, new_id: result.messageId });
    return res.redirect('/dashboard/messages/' + result.messageId + '?ok=' + encodeURIComponent('Resent as a new message.'));
  } catch (error) {
    return next(error);
  }
});
