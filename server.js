import express from 'express';
import cors from 'cors';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config, APP_NAME, brandAsset } from './src/config.js';
import { initDb, all, one, run, nowIso, newId, audit } from './src/db.js';
import { hashPassword, verifyPassword, randomToken, sha256Hex } from './src/crypto.js';
import {
  parseCookies,
  getSessionUser,
  createSession,
  clearSession,
  requireUser,
  destroyUserSessions,
  hashSessionToken,
  SESSION_COOKIE,
} from './src/auth.js';
import { rateLimit, clientIp } from './src/ratelimit.js';
import { canAccessSection, homeForRole, roleBucket } from './src/access.js';
import { apiRouter } from './src/routes/api.js';
import { dashboardRouter } from './src/routes/dashboard.js';
import { linkerRouter } from './src/routes/linker.js';
import { docsRouter } from './src/routes/docs.js';
import { loginPage, registerPage, forgotPasswordPage, resetPasswordPage } from './src/views/pages.js';
import { landingPage } from './src/views/landing.js';
import { notFoundPage } from './src/views/docs.js';
import { payPage, payNotFoundPage } from './src/views/pay.js';
import { supportPage, supportNotFoundPage } from './src/views/support.js';
import { supportSlug } from './src/messages/render.js';
import { finalizePayment, intentForMessage, startPublicPayment } from './src/payments/flow.js';
import { displayPhone, normalizePhone } from './src/phone.js';
import { parseCallback } from './src/payments/mpesa.js';
import { manager } from './src/wa/manager.js';
import { startDispatcher, stopDispatcher } from './src/messages/dispatcher.js';
import { startWebhookWorker, stopWebhookWorker } from './src/webhooks.js';
import { startLinkerCleanup } from './src/wa/linker.js';
import { sendTicketNotificationEmail, sendEmail, isEmailConfigured } from './src/email.js';
import { notifyGroupNewTicket } from './src/tickets/notify.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function safeNext(value) {
  const next = String(value || '');
  if (next.startsWith('/') && !next.startsWith('//')) return next;
  return '/dashboard';
}

function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

export function buildApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));

  app.get('/health', (req, res) => {
    res.json({ status: 'ok', app: APP_NAME, env: config.env, time: nowIso() });
  });

  const brandDir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public', 'brand');
  // Keep /brand as a local fallback; HTML pages and emails point to the CDN by
  // default so repeat asset traffic does not consume Render bandwidth.
  app.use('/brand', express.static(brandDir, { maxAge: '7d', immutable: false }));
  app.get('/favicon.ico', (req, res) => {
    if (config.brandAssetBaseUrl) return res.redirect(302, brandAsset('favicon.ico'));
    return res.sendFile(path.join(brandDir, 'favicon.ico'));
  });

  // Public API. CORS is open because authentication is carried by the API key,
  // and calls are expected to originate from customer servers.
  app.use(
    '/api/v1',
    cors({
      origin: true,
      methods: ['GET', 'POST', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'X-API-Key'],
      maxAge: 600,
    }),
    apiRouter,
  );

  // Isolated pairing UI (no dashboard session required; staff accounts see tickets only).
  app.use('/linker', asyncHandler(async (req, res, next) => {
    const user = await getSessionUser(req).catch(() => null);
    if (user && !canAccessSection(user, 'session')) return res.redirect(homeForRole(user));
    return next();
  }));
  app.use('/linker', linkerRouter);

  // Public integration documentation; staff accounts see tickets only.
  app.use('/docs', asyncHandler(async (req, res, next) => {
    const user = await getSessionUser(req).catch(() => null);
    if (user && !canAccessSection(user, 'docs')) return res.redirect(homeForRole(user));
    return next();
  }));
  app.use(docsRouter);

  /* ------------------------------ M-Pesa flow ----------------------------- */

  // Safaricom posts STK results here. The optional secret identifies the tenant
  // that owns the shortcode; checkout ids remain the source of truth.
  app.post(
    // Neutral primary path. Safaricom rejects callback URLs containing words
    // such as "mpesa" or "safaricom", so `/n/<secret>` is what we send.
    // The old paths stay available for callbacks already registered.
    ['/n/:secret', '/payments/mpesa/callback', '/payments/mpesa/callback/:secret'],
    asyncHandler(async (req, res) => {
      const parsed = parseCallback(req.body);
      if (!parsed) {
        return res.status(400).json({ ResultCode: 1, ResultDesc: 'Invalid callback payload' });
      }
      console.log(
        `[mpesa] callback ${parsed.checkout_request_id || '?'} code=${parsed.result_code} receipt=${parsed.mpesa_receipt || '-'}`,
      );
      try {
        await finalizePayment(parsed);
      } catch (error) {
        console.error('[mpesa] callback handling failed:', error.message);
      }
      // Always acknowledge so Safaricom does not retry endlessly. Failures are
      // visible in the logs and the customer can retry with Pay Now.
      return res.json({ ResultCode: 0, ResultDesc: 'Accepted' });
    }),
  );

  // The Pay Now CTA opens this stable per-message link. The payment intent (and
  // its unique token) is created on the first tap, then the visitor lands on the
  // secure phone-entry page.
  app.get(
    ['/s/m/:messageId', '/pay/m/:messageId'],
    asyncHandler(async (req, res) => {
      const message = await one(`SELECT * FROM messages WHERE id = ?`, [req.params.messageId]);
      if (!message) return res.status(404).send(payNotFoundPage());
      const intent = await intentForMessage(message);
      if (!intent) return res.status(404).send(payNotFoundPage());
      return res.redirect(`/s/${encodeURIComponent(intent.token)}`);
    }),
  );

  // Secure public payment page. `/s/` and `/n/` avoid the words Safaricom
  // filters from payment URLs; `/pay/...` remains as a legacy alias.
  app.get(
    ['/s/:token', '/pay/:token'],
    asyncHandler(async (req, res) => {
      const intent = await one(`SELECT * FROM payment_intents WHERE token = ?`, [req.params.token]);
      if (!intent) return res.status(404).send(payNotFoundPage());
      const tenant = await one(`SELECT * FROM tenants WHERE id = ?`, [intent.tenant_id]);
      // Post/Redirect/Get targets: these params carry the outcome of the POST
      // submit so refreshing this page never resubmits the payment form.
      const success = req.query.sent
        ? `A payment prompt was sent to ${displayPhone(intent.payer_phone || intent.from_phone || '')}. Enter your M-Pesa PIN to pay.`
        : null;
      const error = req.query.err ? String(req.query.err).slice(0, 300) : null;
      return res.send(payPage({ intent, tenant, error, success }));
    }),
  );

  app.post(
    ['/s/:token', '/pay/:token'],
    asyncHandler(async (req, res) => {
      const intent = await one(`SELECT * FROM payment_intents WHERE token = ?`, [req.params.token]);
      if (!intent) return res.status(404).send(payNotFoundPage());
      const result = await startPublicPayment({ token: req.params.token, phone: req.body.phone });
      if (!result.ok) {
        return res.redirect(`/s/${encodeURIComponent(req.params.token)}?err=${encodeURIComponent(result.error || 'Could not start the payment.')}`);
      }
      return res.redirect(`/s/${encodeURIComponent(req.params.token)}?sent=1`);
    }),
  );

  /* --------------------------- Public support page ------------------------ */

  async function resolveSupportTenant(param) {
    const key = String(param || '').trim();
    if (!key) return null;
    const direct = await one(`SELECT * FROM tenants WHERE id = ? OR slug = ? LIMIT 1`, [key, key]);
    if (direct) return direct;
    const tenants = await all(`SELECT * FROM tenants LIMIT 500`);
    return tenants.find((t) => supportSlug(t) === key) || null;
  }

  app.get(
    '/support/:slug',
    asyncHandler(async (req, res) => {
      const tenant = await resolveSupportTenant(req.params.slug);
      if (!tenant) return res.status(404).send(supportNotFoundPage());
      const ticketRef = req.query.sent ? String(req.query.sent).slice(0, 40) : null;
      return res.send(supportPage({ tenant, ticketRef }));
    }),
  );

  app.post(
    '/support/:slug',
    asyncHandler(async (req, res) => {
      const tenant = await resolveSupportTenant(req.params.slug);
      if (!tenant) return res.status(404).send(supportNotFoundPage());
      const limiter = rateLimit(`support:${clientIp(req)}`, 10, 60 * 1000);
      const values = {
        customer_name: String(req.body.customer_name || '').trim().slice(0, 120),
        customer_phone: String(req.body.customer_phone || '').trim().slice(0, 40),
        customer_email: String(req.body.customer_email || '').trim().slice(0, 160),
        category: String(req.body.category || 'general').trim(),
        subject: String(req.body.subject || '').trim().slice(0, 200),
        message: String(req.body.message || '').trim().slice(0, 4000),
      };
      const fail = (error, status = 400) =>
        res.status(status).send(supportPage({ tenant, values, error }));
      if (!limiter.allowed) return fail('Too many attempts right now. Please wait a minute and try again.', 429);
      if (!values.customer_name) return fail('Please tell us your name.');
      const phone = normalizePhone(values.customer_phone);
      if (!phone) return fail('Enter a valid WhatsApp number, for example 0740 000 000 — we reply your ticket there.');
      if (values.customer_email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.customer_email)) {
        return fail('That email address doesn’t look right — fix it or leave it blank.');
      }
      if (!values.subject) return fail('Please add a short subject.');
      if (!values.message) return fail('Please describe what you need help with.');
      const category = ['general', 'billing', 'connection', 'account', 'other'].includes(values.category)
        ? values.category
        : 'general';
      const id = newId();
      await run(
        `INSERT INTO tickets
           (id, tenant_id, customer_name, customer_phone, customer_email, subject, category, message, status, priority, assigned_user_id, source, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'new', 'normal', NULL, 'support_page', ?, ?)`,
        [
          id, tenant.id, values.customer_name, phone, values.customer_email || null,
          values.subject, category, values.message, nowIso(), nowIso(),
        ],
      );
      const ticketRef = `TKT-${id.slice(0, 8).toUpperCase()}`;
      const ticket = { id, ...values, customer_phone: phone, category, created_at: nowIso() };
      sendTicketNotificationEmail({ tenant, ticket, ticketRef }).catch(() => {});
      notifyGroupNewTicket({ tenant, ticket }).catch((error) => {
        console.warn('[tickets] group notification failed:', error.message);
      });
      return res.redirect(`/support/${encodeURIComponent(req.params.slug)}?sent=${encodeURIComponent(ticketRef)}`);
    }),
  );

  /* ------------------------------ Auth pages ----------------------------- */

  app.get('/', asyncHandler(async (req, res) => {
    const user = await getSessionUser(req);
    if (user) return res.redirect('/dashboard');
    return res.send(landingPage());
  }));

  app.get('/login', asyncHandler(async (req, res) => {
    const user = await getSessionUser(req);
    if (user) return res.redirect('/dashboard');
    const info = req.query.reset === '1' ? 'Password updated. Sign in with your new password.' : '';
    res.send(loginPage({ next: safeNext(req.query.next), email: String(req.query.email || ''), info }));
  }));

  app.post('/login', asyncHandler(async (req, res) => {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    const next = safeNext(req.body.next);
    const limiter = rateLimit(`login:${clientIp(req)}`, 10, 60 * 1000);
    if (!limiter.allowed) {
      return res.status(429).send(loginPage({ error: 'Too many sign-in attempts. Wait a minute and try again.', next, email }));
    }
    if (!email || !password) {
      return res.status(400).send(loginPage({ error: 'Enter your email and password.', next, email }));
    }
    const user = await one(`SELECT * FROM users WHERE email = ?`, [email]);
    if (!user || !verifyPassword(password, user.password_hash)) {
      return res.status(401).send(loginPage({ error: 'Invalid email or password.', next, email }));
    }
    if (user.is_suspended) {
      return res.status(403).send(loginPage({ error: 'This account is suspended. Contact your administrator.', next, email }));
    }
    await createSession(res, req, user.id, user.tenant_id);
    await run(`UPDATE users SET last_login_at = ? WHERE id = ?`, [nowIso(), user.id]);
    await audit(user.tenant_id, email, 'auth.login', {});
    return res.redirect(next);
  }));

  app.get('/register', asyncHandler(async (req, res) => {
    const user = await getSessionUser(req);
    if (user) return res.redirect('/dashboard');
    res.send(registerPage({ values: {} }));
  }));

  app.post('/register', asyncHandler(async (req, res) => {
    const org = String(req.body.org || '').trim();
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    const confirm = String(req.body.confirm || '');
    const values = { org, email };

    const limiter = rateLimit(`register:${clientIp(req)}`, 6, 60 * 60 * 1000);
    if (!limiter.allowed) {
      return res.status(429).send(registerPage({ error: 'Too many registration attempts. Try again later.', values }));
    }

    if (org.length < 2 || org.length > 120) {
      return res.status(400).send(registerPage({ error: 'Enter a business name (2–120 characters).', values }));
    }
    if (!EMAIL_RE.test(email)) {
      return res.status(400).send(registerPage({ error: 'Enter a valid email address.', values }));
    }
    if (password.length < 10) {
      return res.status(400).send(registerPage({ error: 'Use a password of at least 10 characters.', values }));
    }
    if (password !== confirm) {
      return res.status(400).send(registerPage({ error: 'Passwords do not match.', values }));
    }

    const existing = await one(`SELECT id FROM users WHERE email = ?`, [email]);
    if (existing) {
      return res.status(409).send(registerPage({ error: 'An account with that email already exists.', values }));
    }

    const tenantId = `t_${randomToken(9).replace(/[^a-z0-9]/gi, '').slice(0, 12)}`;
    const userId = `u_${randomToken(9).replace(/[^a-z0-9]/gi, '').slice(0, 12)}`;
    const createdAt = nowIso();

    await run(
      `INSERT INTO tenants (id, name, business_name, timezone, created_at) VALUES (?, ?, ?, 'Africa/Nairobi', ?)`,
      [tenantId, org, org, createdAt],
    );
    const isFirstUser = !(await one(`SELECT id FROM users LIMIT 1`));
    const isAdmin = isFirstUser || config.adminEmails.includes(email) ? 1 : 0;
    await run(
      `INSERT INTO users (id, tenant_id, email, password_hash, role, is_admin, created_at) VALUES (?, ?, ?, ?, 'owner', ?, ?)`,
      [userId, tenantId, email, hashPassword(password), isAdmin, createdAt],
    );

    await createSession(res, req, userId, tenantId);
    await audit(tenantId, email, 'auth.register', { org });
    return res.redirect('/dashboard');
  }));

  app.post('/logout', asyncHandler(async (req, res) => {
    const user = await getSessionUser(req);
    if (user) {
      await destroyUserSessions(user.userId);
      await audit(user.tenantId, user.email, 'auth.logout', {});
    }
    clearSession(res);
    res.redirect('/login');
  }));

  // Legacy/alternate sign-out link.
  app.get('/logout', asyncHandler(async (req, res) => {
    const token = parseCookies(req.headers.cookie || '')[SESSION_COOKIE];
    if (token) await run(`DELETE FROM auth_sessions WHERE token_hash = ?`, [hashSessionToken(token)]);
    clearSession(res);
    res.redirect('/login');
  }));

  /* -------------------------- Password recovery -------------------------- */

  app.get('/forgot-password', asyncHandler(async (_req, res) => {
    res.send(forgotPasswordPage({}));
  }));

  app.post('/forgot-password', asyncHandler(async (req, res) => {
    const email = String(req.body.email || '').trim().toLowerCase();
    const limiter = rateLimit(`forgot:${clientIp(req)}`, 8, 15 * 60 * 1000);
    if (!limiter.allowed) {
      return res.status(429).send(forgotPasswordPage({ error: 'Too many requests. Please wait a few minutes and try again.', email }));
    }
    if (!email) return res.status(400).send(forgotPasswordPage({ error: 'Enter your email address.', email }));

    const user = await one(`SELECT id, tenant_id, email FROM users WHERE email = ?`, [email]);
    if (user) {
      const token = randomToken(32);
      const resetId = `pr_${randomToken(10).replace(/[^a-z0-9]/gi, '').slice(0, 16)}`;
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
      await run(
        `INSERT INTO password_resets (id, user_id, tenant_id, token_hash, expires_at, used_at, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, NULL, ?, ?)`,
        [resetId, user.id, user.tenant_id, sha256Hex(token), expiresAt, 'self-service', nowIso()],
      );
      const resetUrl = `${config.publicUrl}/reset-password?token=${encodeURIComponent(token)}`;
      try {
        if (isEmailConfigured()) {
          await sendEmail({
            to: user.email,
            subject: `${APP_NAME} password reset`,
            html: `<img src="${brandAsset('logo.png')}" alt="${APP_NAME}" width="144" height="48" style="display:block;height:44px;width:auto;border:0" /><p>We received a request to reset your ${APP_NAME} password.</p><p><a href="${resetUrl}" style="display:inline-block;padding:10px 16px;background:#1d4ed8;color:#fff;border-radius:8px;text-decoration:none">Reset password</a></p><p>This link expires in 1 hour. If you did not request this, ignore this email.</p><p style="color:#666;font-size:12px">Or copy this link: ${resetUrl}</p>`,
            text: `Reset your ${APP_NAME} password: ${resetUrl} (expires in 1 hour)`,
          });
        }
      } catch (e) {
        console.error('[auth] reset email failed', e?.message || e);
      }
      await audit(user.tenant_id, email, 'auth.password_reset_requested', { user_id: user.id });
    }
    return res.send(forgotPasswordPage({ info: 'If that email exists, a reset link has been created. Check your inbox. If you do not receive it, ask your administrator to generate a reset link from the dashboard.', email: '' }));
  }));

  app.get('/reset-password', asyncHandler(async (req, res) => {
    const token = String(req.query.token || '').trim();
    if (!token) return res.status(400).send(forgotPasswordPage({ error: 'Invalid reset link. Request a new one.' }));
    const row = await one(`SELECT pr.*, u.email FROM password_resets pr JOIN users u ON u.id = pr.user_id WHERE pr.token_hash = ?`, [sha256Hex(token)]);
    if (!row || row.used_at || new Date(row.expires_at).getTime() < Date.now()) {
      return res.status(400).send(forgotPasswordPage({ error: 'This reset link is invalid or has expired. Request a new one.' }));
    }
    return res.send(resetPasswordPage({ token, email: row.email }));
  }));

  app.post('/reset-password', asyncHandler(async (req, res) => {
    const token = String(req.body.token || '').trim();
    const password = String(req.body.password || '');
    const confirm = String(req.body.confirm || '');
    if (!token) return res.status(400).send(forgotPasswordPage({ error: 'Invalid reset link. Request a new one.' }));
    const row = await one(`SELECT pr.*, u.email FROM password_resets pr JOIN users u ON u.id = pr.user_id WHERE pr.token_hash = ?`, [sha256Hex(token)]);
    if (!row || row.used_at || new Date(row.expires_at).getTime() < Date.now()) {
      return res.status(400).send(forgotPasswordPage({ error: 'This reset link is invalid or has expired. Request a new one.' }));
    }
    if (password.length < 10) return res.status(400).send(resetPasswordPage({ error: 'Password must be at least 10 characters.', token, email: row.email }));
    if (password !== confirm) return res.status(400).send(resetPasswordPage({ error: 'Passwords do not match.', token, email: row.email }));
    await run(`UPDATE users SET password_hash = ? WHERE id = ?`, [hashPassword(password), row.user_id]);
    await run(`UPDATE password_resets SET used_at = ? WHERE id = ?`, [nowIso(), row.id]);
    await run(`DELETE FROM auth_sessions WHERE user_id = ?`, [row.user_id]);
    await audit(row.tenant_id, row.email, 'auth.password_reset_completed', { user_id: row.user_id });
    return res.redirect('/login?reset=1&email=' + encodeURIComponent(row.email));
  }));

  /* ------------------------------- Dashboard ----------------------------- */

  app.use('/dashboard', requireUser(), dashboardRouter);

  /* -------------------------------- Errors ------------------------------- */

  app.use(asyncHandler(async (req, res) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/linker/api/')) {
      return res.status(404).json({ success: false, error: 'Not found' });
    }
    const user = await getSessionUser(req).catch(() => null);
    return res.status(404).send(notFoundPage({ user }));
  }));

  // eslint-disable-next-line no-unused-vars
  app.use((error, req, res, next) => {
    const status = error?.type === 'entity.parse.failed' || error?.status === 400 ? 400 : 500;
    if (status >= 500) console.error('[server] unhandled:', error);
    if (req.path.startsWith('/api/') || req.path.startsWith('/linker/api/')) {
      return res.status(status).json({
        success: false,
        error: status === 400 ? 'Request body is not valid JSON' : 'Internal server error',
      });
    }
    return res
      .status(status)
      .send(
        `<p style="font-family:system-ui;padding:20px">${
          status === 400 ? 'The request could not be read. Reload and try again.' : 'Something went wrong. Check the server logs.'
        }</p>`,
      );
  });

  return app;
}

async function main() {
  await initDb();
  const app = buildApp();

  const server = app.listen(config.port, () => {
    console.log(`[server] ${APP_NAME} listening on http://localhost:${config.port}`);
    console.log(`[server] public URL: ${config.publicUrl}`);
    console.log(`[server] environment: ${config.env}`);
    if (config.databaseUrl.startsWith('file:')) {
      console.warn('[server] using local libSQL file database. Set TURSO_DATABASE_URL in production.');
    }
  });

  // Background workers start after the listener so the dashboard stays reachable
  // even when a WhatsApp connection is slow to hydrate.
  startDispatcher();
  startWebhookWorker();
  startLinkerCleanup();
  manager.init().catch((error) => console.error('[wa] init failed:', error.message));

  let shuttingDown = false;
  async function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[server] ${signal} received, shutting down...`);
    stopDispatcher();
    stopWebhookWorker();
    try {
      await manager.shutdown();
    } catch (error) {
      console.error('[server] manager shutdown:', error.message);
    }
    server.close(() => {
      console.log('[server] closed');
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 8000).unref();
  }

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('unhandledRejection', (reason) => {
    console.error('[server] unhandled rejection:', reason);
  });
}

main().catch((error) => {
  console.error('[server] fatal:', error);
  process.exit(1);
});
