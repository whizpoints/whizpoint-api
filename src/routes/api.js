import { Router } from 'express';
import { config } from '../config.js';
import { one, run, nowIso } from '../db.js';
import { sha256Hex } from '../crypto.js';
import { normalizePhone } from '../phone.js';
import { rateLimit } from '../ratelimit.js';
import { createOutboundMessage, publicMessage } from '../messages/service.js';
import { allowedTypesFor, MESSAGE_TYPES, MESSAGE_TYPE_KEYS } from '../messages/types.js';
import { manager } from '../wa/manager.js';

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
