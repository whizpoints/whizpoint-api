import { config } from './config.js';
import { hmacSha256Hex, randomToken } from './crypto.js';
import { all, one, nowIso } from './db.js';

export const SESSION_COOKIE = 'wp_session';

export function hashSessionToken(token) {
  return hmacSha256Hex(config.cookieSecret, String(token));
}

export function parseCookies(header = '') {
  const out = {};
  String(header)
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean)
    .forEach((pair) => {
      const index = pair.indexOf('=');
      if (index === -1) return;
      out[pair.slice(0, index)] = decodeURIComponent(pair.slice(index + 1));
    });
  return out;
}

export function isSecureRequest(req) {
  if (req.secure) return true;
  return String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https';
}

export async function createSession(res, req, userId, tenantId) {
  const token = randomToken(32);
  const expiresAt = new Date(Date.now() + config.sessionTtlDays * 24 * 60 * 60 * 1000);
  await all(
    `INSERT INTO auth_sessions (token_hash, user_id, tenant_id, expires_at, created_at) VALUES (?, ?, ?, ?, ?)`,
    [hashSessionToken(token), userId, tenantId, expiresAt.toISOString(), nowIso()],
  );
  const parts = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${config.sessionTtlDays * 24 * 60 * 60}`,
  ];
  if (isSecureRequest(req)) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
  return token;
}

export function clearSession(res) {
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}

export async function getSessionUser(req) {
  const token = parseCookies(req.headers.cookie || '')[SESSION_COOKIE];
  if (!token) return null;
  const row = await one(
    `SELECT s.token_hash, s.expires_at, u.id AS user_id, u.tenant_id, u.email, u.role, u.created_at AS user_created_at,
            u.is_admin, u.is_suspended,
            t.name AS tenant_name, t.business_name, t.support_url, t.channel_url, t.timezone,
            t.website, t.email AS tenant_email, t.phone AS tenant_phone, t.address, t.accent_color, t.slug,
            t.support_group_jid, t.support_group_name, t.support_group_session_id, t.created_at AS tenant_created_at
       FROM auth_sessions s
       JOIN users u ON u.id = s.user_id
       JOIN tenants t ON t.id = u.tenant_id
      WHERE s.token_hash = ?`,
    [hashSessionToken(token)],
  );
  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    await all(`DELETE FROM auth_sessions WHERE token_hash = ?`, [row.token_hash]);
    return null;
  }
  if (row.is_suspended) return null;
  return {
    id: row.user_id,
    userId: row.user_id,
    tenantId: row.tenant_id,
    email: row.email,
    role: row.role,
    isAdmin: Boolean(row.is_admin),
    isSuspended: Boolean(row.is_suspended),
    userCreatedAt: row.user_created_at,
    createdAt: row.user_created_at,
    tenant: {
      id: row.tenant_id,
      name: row.tenant_name,
      businessName: row.business_name || row.tenant_name,
      supportUrl: row.support_url,
      channelUrl: row.channel_url,
      timezone: row.timezone,
      website: row.website,
      email: row.tenant_email,
      phone: row.tenant_phone,
      address: row.address,
      accentColor: row.accent_color,
      slug: row.slug || '',
      supportGroupJid: row.support_group_jid || '',
      supportGroupName: row.support_group_name || '',
      supportGroupSessionId: row.support_group_session_id || '',
      createdAt: row.tenant_created_at,
    },
  };
}

export function requireUser() {
  return async (req, res, next) => {
    try {
      const user = await getSessionUser(req);
      if (!user) {
        if (req.path.startsWith('/api/dashboard')) {
          return res.status(401).json({ error: 'Not authenticated' });
        }
        return res.redirect(`/login?next=${encodeURIComponent(req.originalUrl)}`);
      }
      req.user = user;
      return next();
    } catch (error) {
      return next(error);
    }
  };
}

export async function destroyUserSessions(userId) {
  await all(`DELETE FROM auth_sessions WHERE user_id = ?`, [userId]);
}
