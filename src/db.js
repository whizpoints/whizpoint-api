import { createClient } from '@libsql/client';
import { config } from './config.js';
import { randomId } from './crypto.js';

export const client = createClient({
  url: config.databaseUrl,
  authToken: config.databaseToken || undefined,
});

export const nowIso = () => new Date().toISOString();

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS tenants (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    business_name TEXT,
    support_url TEXT,
    channel_url TEXT,
    timezone TEXT NOT NULL DEFAULT 'Africa/Nairobi',
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    email TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'owner',
    created_at TEXT NOT NULL,
    last_login_at TEXT
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email ON users(email)`,
  `CREATE INDEX IF NOT EXISTS idx_users_tenant ON users(tenant_id)`,
  `CREATE TABLE IF NOT EXISTS auth_sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    tenant_id TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_auth_sessions_user ON auth_sessions(user_id)`,
  `CREATE TABLE IF NOT EXISTS wa_sessions (
    id TEXT PRIMARY KEY,
    tenant_id TEXT,
    phone TEXT,
    label TEXT,
    status TEXT NOT NULL DEFAULT 'unclaimed',
    bundle_enc TEXT,
    bundle_version INTEGER NOT NULL DEFAULT 1,
    lease_owner TEXT,
    lease_expires_at TEXT,
    last_error TEXT,
    last_seen_at TEXT,
    claimed_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_wa_sessions_tenant ON wa_sessions(tenant_id)`,
  `CREATE INDEX IF NOT EXISTS idx_wa_sessions_status ON wa_sessions(status)`,
  `CREATE TABLE IF NOT EXISTS wa_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id TEXT NOT NULL,
    type TEXT NOT NULL,
    detail TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_wa_events_session ON wa_events(session_id, id)`,
  `CREATE TABLE IF NOT EXISTS api_keys (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    name TEXT NOT NULL,
    key_prefix TEXT NOT NULL,
    key_hash TEXT NOT NULL,
    session_id TEXT,
    webhook_url TEXT,
    webhook_secret_enc TEXT,
    allowed_types TEXT NOT NULL,
    rate_limit_per_min INTEGER,
    status TEXT NOT NULL DEFAULT 'active',
    created_at TEXT NOT NULL,
    last_used_at TEXT,
    revoked_at TEXT
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_api_keys_hash ON api_keys(key_hash)`,
  `CREATE INDEX IF NOT EXISTS idx_api_keys_tenant ON api_keys(tenant_id)`,
  `CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    api_key_id TEXT NOT NULL,
    type TEXT NOT NULL,
    to_phone TEXT NOT NULL,
    caller_reference TEXT,
    payload TEXT NOT NULL,
    rendered TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'queued',
    wa_message_id TEXT,
    attempts INTEGER NOT NULL DEFAULT 0,
    error TEXT,
    next_attempt_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_messages_idem ON messages(api_key_id, caller_reference)`,
  `CREATE INDEX IF NOT EXISTS idx_messages_tenant_created ON messages(tenant_id, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_messages_status ON messages(status)`,
  `CREATE INDEX IF NOT EXISTS idx_messages_phone ON messages(tenant_id, to_phone)`,
  `CREATE TABLE IF NOT EXISTS button_events (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    api_key_id TEXT NOT NULL,
    message_id TEXT NOT NULL,
    action TEXT NOT NULL,
    phone TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_button_events_message ON button_events(message_id)`,
  `CREATE TABLE IF NOT EXISTS webhook_deliveries (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    api_key_id TEXT NOT NULL,
    message_id TEXT,
    event TEXT NOT NULL,
    url TEXT,
    payload TEXT,
    status TEXT NOT NULL DEFAULT 'pending',
    attempts INTEGER NOT NULL DEFAULT 0,
    response_code INTEGER,
    last_error TEXT,
    next_attempt_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_webhook_status ON webhook_deliveries(status, next_attempt_at)`,
  `CREATE INDEX IF NOT EXISTS idx_webhook_poll ON webhook_deliveries(api_key_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS templates (
    tenant_id TEXT NOT NULL,
    type TEXT NOT NULL,
    body TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (tenant_id, type)
  )`,
  `CREATE TABLE IF NOT EXISTS audit_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tenant_id TEXT,
    actor TEXT,
    action TEXT NOT NULL,
    detail TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_audit_tenant ON audit_log(tenant_id, id)`,
  `CREATE TABLE IF NOT EXISTS password_resets (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    tenant_id TEXT NOT NULL,
    token_hash TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    used_at TEXT,
    created_by TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_password_resets_user ON password_resets(user_id, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_password_resets_hash ON password_resets(token_hash)`,

  // ---------------------------------------------------------------------
  // Payments (M-Pesa Daraja STK push). Credentials are encrypted per tenant.
  // ---------------------------------------------------------------------
  `CREATE TABLE IF NOT EXISTS payment_settings (
    tenant_id TEXT PRIMARY KEY,
    enabled INTEGER NOT NULL DEFAULT 0,
    provider TEXT NOT NULL DEFAULT 'mpesa',
    environment TEXT NOT NULL DEFAULT 'sandbox',
    transaction_type TEXT NOT NULL DEFAULT 'paybill',
    shortcode TEXT,
    till_number TEXT,
    consumer_key_enc TEXT,
    consumer_secret_enc TEXT,
    passkey_enc TEXT,
    callback_secret TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS payment_intents (
    id TEXT PRIMARY KEY,
    token TEXT NOT NULL,
    tenant_id TEXT NOT NULL,
    api_key_id TEXT,
    session_id TEXT,
    message_id TEXT,
    from_phone TEXT NOT NULL,
    payer_phone TEXT,
    amount REAL,
    account_ref TEXT,
    invoice_ref TEXT,
    customer_name TEXT,
    status TEXT NOT NULL DEFAULT 'created',
    checkout_request_id TEXT,
    merchant_request_id TEXT,
    mpesa_receipt TEXT,
    result_code TEXT,
    result_desc TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    paid_at TEXT
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_intents_token ON payment_intents(token)`,
  `CREATE INDEX IF NOT EXISTS idx_payment_intents_tenant ON payment_intents(tenant_id, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_payment_intents_checkout ON payment_intents(checkout_request_id)`,
  `CREATE INDEX IF NOT EXISTS idx_payment_intents_phone ON payment_intents(from_phone, status)`,
  // ---------------------------------------------------------------------
  // Customers / subscribers managed per tenant (manual entry or Excel import).
  // Amount and expiry are maintained from the business's own billing system.
  // ---------------------------------------------------------------------
  `CREATE TABLE IF NOT EXISTS customers (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    phone TEXT NOT NULL,
    customer_name TEXT,
    account_ref TEXT,
    package TEXT,
    amount REAL,
    invoice_ref TEXT,
    expiry_date TEXT,
    status TEXT NOT NULL DEFAULT 'active',
    opt_out INTEGER NOT NULL DEFAULT 0,
    source TEXT NOT NULL DEFAULT 'manual',
    notes TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_customers_tenant_phone ON customers(tenant_id, phone)`,
  `CREATE INDEX IF NOT EXISTS idx_customers_tenant_expiry ON customers(tenant_id, expiry_date)`,
  // ---------------------------------------------------------------------
  // Support tickets raised by customers on a tenant's public support page.
  // ---------------------------------------------------------------------
  `CREATE TABLE IF NOT EXISTS tickets (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    customer_name TEXT,
    customer_phone TEXT,
    customer_email TEXT,
    subject TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'general',
    message TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'new',
    priority TEXT NOT NULL DEFAULT 'normal',
    assigned_user_id TEXT,
    source TEXT NOT NULL DEFAULT 'support_page',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_tickets_tenant_status ON tickets(tenant_id, status, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_tickets_tenant_assignee ON tickets(tenant_id, assigned_user_id)`,
  // WhatsApp groups the tenant's linked number participates in, pulled from
  // Baileys groupFetchAllParticipating and shown in WhatsApp Management.
  `CREATE TABLE IF NOT EXISTS wa_groups (
    session_id TEXT NOT NULL,
    jid TEXT NOT NULL,
    subject TEXT,
    participant_count INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (session_id, jid)
  )`,
];

// Columns added after the original schema shipped. libSQL does not support
// "ADD COLUMN IF NOT EXISTS", so inspect PRAGMA first.
const TENANT_COLUMNS = [
  ['website', 'TEXT'],
  ['email', 'TEXT'],
  ['phone', 'TEXT'],
  ['address', 'TEXT'],
  ['accent_color', "TEXT DEFAULT '#1d4ed8'"],
  ['slug', 'TEXT'],
  ['support_group_jid', 'TEXT'],
  ['support_group_name', 'TEXT'],
  ['support_group_session_id', 'TEXT'],
  ['group_ticket_notify', 'INTEGER NOT NULL DEFAULT 1'],
  ['group_assign_notify', 'INTEGER NOT NULL DEFAULT 1'],
  ['ticket_reveal_technician', 'INTEGER NOT NULL DEFAULT 1'],
];

const USER_COLUMNS = [
  ['is_admin', 'INTEGER NOT NULL DEFAULT 0'],
  ['is_suspended', 'INTEGER NOT NULL DEFAULT 0'],
  ['suspended_at', 'TEXT'],
  ['is_technician', 'INTEGER NOT NULL DEFAULT 0'],
  ['full_name', 'TEXT'],
];

// Ticket SLA / assignment notifications.
const TICKET_COLUMNS = [
  ['assigned_at', 'TEXT'],
  ['sla_due_at', 'TEXT'],
  ['sla_minutes', 'INTEGER'],
  ['assigned_by', 'TEXT'],
  ['assign_notified_at', 'TEXT'],
];

// Payment settings columns added after the first release. Buy Goods (Till)
// needs the store/head-office shortcode and the till number kept apart.
const PAYMENT_COLUMNS = [['till_number', 'TEXT']];

// Silent STK retries already used for this intent (transient failures only).
const PAYMENT_INTENT_COLUMNS = [['retry_count', 'INTEGER DEFAULT 0']];

// Polling inbox acknowledgement (does not affect push-webhook delivery status).
const WEBHOOK_DELIVERY_COLUMNS = [['acked_at', 'TEXT']];

// Bulk sends link messages back to a customer row and a campaign batch.
const MESSAGE_COLUMNS = [
  ['customer_id', 'TEXT'],
  ['campaign_id', 'TEXT'],
];

async function ensureColumn(table, column, definition) {
  const columns = await all(`PRAGMA table_info(${table})`);
  if (columns.some((entry) => entry.name === column)) return;
  await client.execute(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
}

export async function initDb() {
  for (const statement of SCHEMA) {
    await client.execute(statement);
  }
  for (const [column, definition] of TENANT_COLUMNS) {
    await ensureColumn('tenants', column, definition);
  }
  for (const [column, definition] of PAYMENT_COLUMNS) {
    await ensureColumn('payment_settings', column, definition);
  }
  for (const [column, definition] of PAYMENT_INTENT_COLUMNS) {
    await ensureColumn('payment_intents', column, definition);
  }
  for (const [column, definition] of MESSAGE_COLUMNS) {
    await ensureColumn('messages', column, definition);
  }
  for (const [column, definition] of USER_COLUMNS) {
    await ensureColumn('users', column, definition);
  }
  for (const [column, definition] of WEBHOOK_DELIVERY_COLUMNS) {
    await ensureColumn('webhook_deliveries', column, definition);
  }
  for (const [column, definition] of TICKET_COLUMNS) {
    await ensureColumn('tickets', column, definition);
  }
  await client.execute(`CREATE INDEX IF NOT EXISTS idx_tickets_tenant_sla ON tickets(tenant_id, sla_due_at)`);
  // Bootstrap platform admin(s): configured ADMIN_EMAILS always get admin,
  // and if no admin exists yet, promote the earliest registered user so the
  // system owner is never locked out of user management.
  for (const email of config.adminEmails || []) {
    await run(`UPDATE users SET is_admin = 1 WHERE email = ?`, [email]);
  }
  const anyAdmin = await one(`SELECT id FROM users WHERE is_admin = 1 LIMIT 1`);
  if (!anyAdmin) {
    await run(`UPDATE users SET is_admin = 1 WHERE id = (SELECT id FROM users ORDER BY created_at ASC LIMIT 1)`);
  }
}

export async function all(sql, args = []) {
  const result = await client.execute({ sql, args });
  return result.rows;
}

export async function one(sql, args = []) {
  const rows = await all(sql, args);
  return rows[0] || null;
}

export async function run(sql, args = []) {
  const result = await client.execute({ sql, args });
  return { rowsAffected: result.rowsAffected, lastInsertRowid: result.lastInsertRowid };
}

export async function audit(tenantId, actor, action, detail) {
  try {
    await run(
      `INSERT INTO audit_log (tenant_id, actor, action, detail, created_at) VALUES (?, ?, ?, ?, ?)`,
      [tenantId || null, actor || null, action, typeof detail === 'string' ? detail : JSON.stringify(detail || {}), nowIso()],
    );
  } catch (error) {
    console.error('[audit] failed', error.message);
  }
}

export async function logSessionEvent(sessionId, type, detail) {
  try {
    await run(
      `INSERT INTO wa_events (session_id, type, detail, created_at) VALUES (?, ?, ?, ?)`,
      [sessionId, type, typeof detail === 'string' ? detail : JSON.stringify(detail || {}), nowIso()],
    );
  } catch (error) {
    console.error('[wa-event] failed', error.message);
  }
}

export function newId() {
  return randomId(10);
}
