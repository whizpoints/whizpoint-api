import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const root = process.cwd();
const dataDir = path.resolve(root, 'data');
fs.mkdirSync(dataDir, { recursive: true });

const isProd = process.env.NODE_ENV === 'production';

function loadOrCreateDevSecret(name) {
  const file = path.join(dataDir, `.${name}`);
  if (fs.existsSync(file)) return fs.readFileSync(file, 'utf8').trim();
  const value = crypto.randomBytes(48).toString('base64url');
  fs.writeFileSync(file, value, { mode: 0o600 });
  return value;
}

function secretFromEnv(envName, devName) {
  const value = process.env[envName];
  if (value && value.length >= 16) return value;
  if (isProd) {
    throw new Error(`${envName} must be set to at least 16 characters in production`);
  }
  const dev = loadOrCreateDevSecret(devName);
  console.warn(`[config] ${envName} not set - using local development secret (data/.${devName})`);
  return dev;
}

const port = Number(process.env.PORT || 3000);

// api.whizpoint.app was the earlier tunnel origin and is no longer serving this
// app; links generated with it (Pay Now, support, M-Pesa callbacks) would 502.
// Fall back to the live origin so a stale PUBLIC_URL env var cannot break them.
const RETIRED_PUBLIC_ORIGINS = new Set(['https://api.whizpoint.app']);
const LIVE_PUBLIC_ORIGIN = 'https://wam.whizpoint.app';

function resolvePublicUrl() {
  const configured = (process.env.PUBLIC_URL || `http://localhost:${port}`).replace(/\/+$/, '');
  if (RETIRED_PUBLIC_ORIGINS.has(configured)) {
    console.warn(`[config] ${configured} is retired - using ${LIVE_PUBLIC_ORIGIN} for public links`);
    return LIVE_PUBLIC_ORIGIN;
  }
  return configured;
}

export const config = {
  env: process.env.NODE_ENV || 'development',
  isProd,
  port,
  publicUrl: resolvePublicUrl(),
  // Serve brand assets from a CDN/static host by default to avoid app bandwidth.
  // Set BRAND_ASSET_BASE_URL="" to serve from this app's /brand route.
  brandAssetBaseUrl: (process.env.BRAND_ASSET_BASE_URL ?? 'https://cdn.jsdelivr.net/gh/whizpoints/whizpoint-api@main/public/brand').replace(/\/+$/, ''),
  databaseUrl: process.env.TURSO_DATABASE_URL || 'file:./data/whizpoint.db',
  databaseToken: process.env.TURSO_AUTH_TOKEN || '',
  encryptionKey: secretFromEnv('ENCRYPTION_KEY', 'encryption-key'),
  cookieSecret: secretFromEnv('COOKIE_SECRET', 'cookie-secret'),
  sessionTtlDays: Number(process.env.SESSION_TTL_DAYS || 14),
  workerEnabled: process.env.WHATSAPP_WORKER !== 'off',
  testNumber: process.env.TEST_NUMBER || '254740841168',
  defaultCountryCode: process.env.DEFAULT_COUNTRY_CODE || '254',
  logLevel: process.env.LOG_LEVEL || 'warn',
  rateLimitPerMinute: Number(process.env.API_RATE_LIMIT_PER_MINUTE || 120),
  messageRetentionDays: Number(process.env.MESSAGE_RETENTION_DAYS || 180),
  leaseSeconds: Number(process.env.SESSION_LEASE_SECONDS || 45),
  heartbeatSeconds: Number(process.env.SESSION_HEARTBEAT_SECONDS || 15),
  maxSendAttempts: Number(process.env.MAX_SEND_ATTEMPTS || 6),
  webhookMaxAttempts: Number(process.env.WEBHOOK_MAX_ATTEMPTS || 6),
  alertEmail: (process.env.ALERT_EMAIL || '').trim(),
  disconnectAlertDelaySeconds: Number(process.env.DISCONNECT_ALERT_DELAY_SECONDS || 60),
  alertCooldownMinutes: Number(process.env.ALERT_COOLDOWN_MINUTES || 15),
  // No-login technician links stay valid 72 hours and are reissued with a fresh
  // WhatsApp reminder until the ticket is resolved.
  technicianTokenTtlHours: Number(process.env.TECHNICIAN_TOKEN_TTL_HOURS || 72),
  technicianReminderMinutes: Number(process.env.TECHNICIAN_REMINDER_MINUTES || 120),
  ticketWorkerPollMs: Number(process.env.TICKET_WORKER_POLL_MS || 60000),
  adminEmails: String(process.env.ADMIN_EMAILS || process.env.ADMIN_EMAIL || 'admin@whizpoint.app')
    .split(/[;,]/)
    .map((v) => v.trim().toLowerCase())
    .filter(Boolean),
  brevo: {
    apiKey: (process.env.BREVO_API_KEY || '').trim(),
    fromEmail: (process.env.BREVO_FROM_EMAIL || '').trim(),
    fromName: (process.env.BREVO_FROM_NAME || 'Whizpoint Support').trim(),
    receiptsFromEmail: (process.env.BREVO_RECEIPTS_FROM_EMAIL || process.env.BREVO_FROM_EMAIL || '').trim(),
    smtpKey: (process.env.BREVO_SMTP_KEY || '').trim(),
    smtpLogin: (process.env.BREVO_SMTP_LOGIN || '').trim(),
    smtpPort: Number(process.env.BREVO_SMTP_PORT || 2525),
    smtpServer: (process.env.BREVO_SMTP_SERVER || 'smtp-relay.brevo.com').trim(),
  },
};

export const APP_NAME = 'Whizpoint';
export const APP_TAGLINE = 'WhatsApp Messaging API';

/** Absolute or root-relative URL for a public brand asset. */
export function brandAsset(file) {
  return config.brandAssetBaseUrl ? `${config.brandAssetBaseUrl}/${file}` : `/brand/${file}`;
}
