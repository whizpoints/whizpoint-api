import { Router } from 'express';
import { config } from '../config.js';
import { one, run, all, nowIso } from '../db.js';
import { sha256Hex } from '../crypto.js';
import { normalizePhone } from '../phone.js';
import { rateLimit } from '../ratelimit.js';
import { createOutboundMessage, publicMessage } from '../messages/service.js';
import { allowedTypesFor, MESSAGE_TYPES, MESSAGE_TYPE_KEYS } from '../messages/types.js';
import { manager } from '../wa/manager.js';

/* --------------------------------------------------------------------------
 * Event inbox (zero-config alternative to push webhooks).
 *
 * Every pay_now_clicked / cancel_clicked / delivered / payment_* event is
 * recorded against the API key that sent the message, whether or not a push
 * webhook URL is configured. Businesses that do not know what a callback URL
 * is can simply poll GET /api/v1/events with the same X-API-Key they use to
 * send messages, then ack what they processed with POST /api/v1/events/ack.
 * ------------------------------------------------------------------------ */

const POLLABLE_EVENTS = ['pay_now_clicked', 'cancel_clicked', 'delivered', 'payment_succeeded', 'payment_failed'];

function eventRow(row) {
  let payload = {};
  try {
    payload = JSON.parse(row.payload || '{}');
  } catch {
    payload = {};
  }
  return {
    id: row.id,
    event: row.event,
    message_id: row.message_id,
    reference: payload.reference || null,
    type: payload.type || null,
    phone: payload.phone || null,
    data: payload.data || {},
    created_at: row.created_at,
    payload,
  };
}

export const apiRouter = Router();

const lastTouch = new Map();

async function authenticate(req, res, next) {
  try {
    const raw = req.headers['x-api-key'] || req.query.api_key;
    if (!raw) {
      return res.status(401).json({ success: false, error: 'Missing X-API-Key header' });
    }
    const apiKey = await one(`SELECT * FROM api_keys WHERE key_hash = ?`, [sha256Hex(raw)]);
    if (!apiKey) {
      return res.status(401).json({ success: false, error: 'Invalid API key' });
    }
    if (apiKey.status !== 'active') {
      return res.status(401).json({ success: false, error: `API key is ${apiKey.status}` });
    }
    const limit = apiKey.rate_limit_per_min || config.rateLimitPerMinute;
    const rl = rateLimit(`key:${apiKey.id}`, limit);
    res.setHeader('X-RateLimit-Limit', String(limit));
    res.setHeader('X-RateLimit-Remaining', String(rl.remaining));
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(Math.max(1, Math.ceil((rl.reset - Date.now()) / 1000))));
      return res.status(429).json({ success: false, error: 'Rate limit exceeded for this API key' });
    }

    const tenant = await one(`SELECT * FROM tenants WHERE id = ?`, [apiKey.tenant_id]);
    if (!tenant) {
      return res.status(401).json({ success: false, error: 'API key has no active account' });
    }

    const touch = lastTouch.get(apiKey.id) || 0;
    if (Date.now() - touch > 60000) {
      lastTouch.set(apiKey.id, Date.now());
      run(`UPDATE api_keys SET last_used_at = ? WHERE id = ?`, [nowIso(), apiKey.id]).catch(() => {});
    }

    req.apiKey = apiKey;
    req.tenant = tenant;
    return next();
  } catch (error) {
    return next(error);
  }
}

apiRouter.use((req, res, next) => {
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  return authenticate(req, res, next);
});

apiRouter.post('/messages', async (req, res, next) => {
  try {
    const body = req.body || {};
    const type = String(body.type || '').trim();
    const allowed = allowedTypesFor(req.apiKey);
    if (!allowed.includes(type)) {
      return res.status(403).json({
        success: false,
        error: `This API key cannot send "${type}". Allowed types: ${allowed.join(', ')}`,
      });
    }

    const to = normalizePhone(body.to);
    if (!to) {
      return res.status(400).json({
        success: false,
        error: 'Recipient "to" is missing or not a valid phone number',
      });
    }

    const result = await createOutboundMessage({
      tenant: req.tenant,
      apiKey: req.apiKey,
      to,
      type,
      reference: body.reference,
      data: body.data || {},
    });

    if (result.error) {
      return res.status(400).json({ success: false, error: result.error, details: result.details || undefined });
    }

    const message = result.message;
    const sessionState = message && req.apiKey.session_id ? manager.statusOf(req.apiKey.session_id) : null;
    const status = sessionState === 'online' ? 'queued' : message.status;

    return res.status(result.duplicate ? 200 : 202).json({
      success: true,
      duplicate: result.duplicate || false,
      message_id: message.id,
      reference: message.caller_reference,
      type: message.type,
      to: message.to_phone,
      status,
      session: {
        id: req.apiKey.session_id || null,
        state: sessionState,
      },
    });
  } catch (error) {
    return next(error);
  }
});

apiRouter.get('/messages/:id', async (req, res, next) => {
  try {
    const row = await one(`SELECT * FROM messages WHERE id = ? AND tenant_id = ?`, [
      req.params.id,
      req.tenant.id,
    ]);
    if (!row) return res.status(404).json({ success: false, error: 'Message not found' });
    return res.json({ success: true, message: publicMessage(row) });
  } catch (error) {
    return next(error);
  }
});

apiRouter.get('/me', async (req, res, next) => {
  try {
    const session = req.apiKey.session_id
      ? await one(`SELECT id, status, phone, last_seen_at FROM wa_sessions WHERE id = ? AND tenant_id = ?`, [
          req.apiKey.session_id,
          req.tenant.id,
        ])
      : null;
    return res.json({
      success: true,
      account: { id: req.tenant.id, name: req.tenant.name, business_name: req.tenant.business_name },
      api_key: {
        id: req.apiKey.id,
        name: req.apiKey.name,
        prefix: req.apiKey.key_prefix,
        allowed_types: allowedTypesFor(req.apiKey),
        rate_limit_per_min: req.apiKey.rate_limit_per_min || config.rateLimitPerMinute,
      },
      session: session
        ? {
            id: session.id,
            state: manager.statusOf(session.id) || session.status,
            phone: session.phone,
            last_seen_at: session.last_seen_at,
          }
        : null,
      webhook_configured: Boolean(req.apiKey.webhook_url),
      events_inbox: {
        url: `${config.publicUrl}/api/v1/events?unread=1`,
        ack_url: `${config.publicUrl}/api/v1/events/ack`,
        poll_url: `${config.publicUrl}/api/v1/events`,
        auth: 'X-API-Key',
        note: 'Permanent event inbox for this API key. Poll for pay_now_clicked/delivered/payment events - no callback URL required.',
      },
    });
  } catch (error) {
    return next(error);
  }
});

apiRouter.get('/message-types', (req, res) => {
  const allowed = allowedTypesFor(req.apiKey);
  const types = MESSAGE_TYPE_KEYS.filter((key) => allowed.includes(key)).map((key) => ({
    type: key,
    label: MESSAGE_TYPES[key].label,
    summary: MESSAGE_TYPES[key].summary,
    required: MESSAGE_TYPES[key].required,
    recommends: MESSAGE_TYPES[key].recommends,
  }));
  res.json({ success: true, types });
});

/* -------------------------------------------------------------------------- *
 * Zero-config event inbox
 * -------------------------------------------------------------------------- */

apiRouter.get('/events', async (req, res, next) => {
  try {
    const limit = Math.min(200, Math.max(1, Number(req.query.limit || 50) || 50));
    const since = String(req.query.since || '').trim();
    const event = String(req.query.event || '').trim();
    const unreadOnly = String(req.query.unread || '') === '1' || String(req.query.unread || '') === 'true';

    const clauses = ['api_key_id = ?', 'tenant_id = ?'];
    const args = [req.apiKey.id, req.tenant.id];

    if (event) {
      if (!POLLABLE_EVENTS.includes(event)) {
        return res.status(400).json({ success: false, error: `event must be one of: ${POLLABLE_EVENTS.join(', ')}` });
      }
      clauses.push('event = ?');
      args.push(event);
    } else {
      clauses.push(`event IN (${POLLABLE_EVENTS.map(() => '?').join(', ')})`);
      args.push(...POLLABLE_EVENTS);
    }

    if (since) {
      // Accept an ISO timestamp or a delivery/event id as a cursor (created_at of that id)
      const sinceRow = await one(`SELECT created_at FROM webhook_deliveries WHERE id = ? AND api_key_id = ?`, [since, req.apiKey.id]);
      const sinceIso = sinceRow ? sinceRow.created_at : since;
      clauses.push('created_at > ?');
      args.push(sinceIso);
    }

    // "Unread" = not acknowledged by the polling consumer.
    if (unreadOnly) {
      clauses.push(`(acked_at IS NULL OR acked_at = '')`);
    }

    const rows = await all(
      `SELECT id, event, message_id, payload, status, created_at
         FROM webhook_deliveries
        WHERE ${clauses.join(' AND ')}
        ORDER BY created_at ASC
        LIMIT ${limit + 1}`,
      args,
    );
    const hasMore = rows.length > limit;
    const items = (hasMore ? rows.slice(0, limit) : rows).map(eventRow);
    const nextCursor = items.length ? items[items.length - 1].id : null;

    return res.json({
      success: true,
      events: items,
      count: items.length,
      has_more: hasMore,
      next_since: nextCursor,
      // A permanent, key-bound inbox URL the business can poll — no webhook URL needed.
      inbox: {
        url: `${config.publicUrl}/api/v1/events?unread=1`,
        ack_url: `${config.publicUrl}/api/v1/events/ack`,
        auth: 'X-API-Key (same key you use to send messages)',
        note: 'Poll this URL to receive Pay Now, delivery and payment events. No callback/webhook URL required.',
      },
    });
  } catch (error) {
    return next(error);
  }
});

apiRouter.post('/events/ack', async (req, res, next) => {
  try {
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(String).filter(Boolean).slice(0, 200) : [];
    const before = typeof req.body?.before === 'string' ? req.body.before.trim() : '';
    if (!ids.length && !before) {
      return res.status(400).json({ success: false, error: 'Provide ids: ["..."] or before: "<event id or ISO timestamp>"' });
    }

    let changed = 0;
    if (ids.length) {
      const placeholders = ids.map(() => '?').join(', ');
      const result = await run(
        `UPDATE webhook_deliveries SET acked_at = ?, updated_at = ?
          WHERE api_key_id = ? AND tenant_id = ? AND id IN (${placeholders}) AND (acked_at IS NULL OR acked_at = '')`,
        [nowIso(), nowIso(), req.apiKey.id, req.tenant.id, ...ids],
      );
      changed += Number(result?.rowsAffected || 0);
    }
    if (before) {
      const sinceRow = await one(`SELECT created_at FROM webhook_deliveries WHERE id = ? AND api_key_id = ?`, [before, req.apiKey.id]);
      const sinceIso = sinceRow ? sinceRow.created_at : before;
      const result = await run(
        `UPDATE webhook_deliveries SET acked_at = ?, updated_at = ?
          WHERE api_key_id = ? AND tenant_id = ? AND created_at <= ? AND (acked_at IS NULL OR acked_at = '')`,
        [nowIso(), nowIso(), req.apiKey.id, req.tenant.id, sinceIso],
      );
      changed += Number(result?.rowsAffected || 0);
    }

    return res.json({ success: true, acked: changed });
  } catch (error) {
    return next(error);
  }
});
