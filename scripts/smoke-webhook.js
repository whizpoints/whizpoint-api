/**
 * Local webhook delivery smoke test.
 *
 * Uses a throwaway database and a loopback HTTP receiver so it never touches the
 * live dashboard data or sends WhatsApp traffic. Run with:
 *   node scripts/smoke-webhook.js
 */
import http from 'node:http';
import fs from 'node:fs';
import crypto from 'node:crypto';

const DB_FILE = './data/webhook-smoke.db';
const PORT = 3999;
const URL = `http://127.0.0.1:${PORT}/hook`;
const SECRET = 'smoke-webhook-secret';

try {
  fs.rmSync(DB_FILE, { force: true });
} catch {
  /* a locked leftover from a previous run is harmless; a new file is created */
}
process.env.TURSO_DATABASE_URL = `file:${DB_FILE}`;
process.env.ENCRYPTION_KEY = 'smoke-encryption-key-0123456789abcdef';
process.env.COOKIE_SECRET = 'smoke-cookie-secret-0123456789abcdef';

const { initDb, run, one, nowIso, client } = await import('../src/db.js');
const { encryptJson } = await import('../src/crypto.js');
const { config } = await import('../src/config.js');
const { enqueueWebhook, startWebhookWorker, stopWebhookWorker } = await import('../src/webhooks.js');

let resolveReceived;
const received = new Promise((resolve) => {
  resolveReceived = resolve;
});

const server = http.createServer((req, res) => {
  const chunks = [];
  req.on('data', (chunk) => chunks.push(chunk));
  req.on('end', () => {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('OK');
    resolveReceived({
      headers: req.headers,
      body: Buffer.concat(chunks).toString('utf8'),
    });
  });
});

function fail(message) {
  console.error(`[smoke-webhook] FAIL: ${message}`);
  server.close();
  stopWebhookWorker();
  process.exit(1);
}

await new Promise((resolve) => server.listen(PORT, '127.0.0.1', resolve));
await initDb();

const tenantId = 'tenant_smoke';
const keyId = 'key_smoke';
await run(
  `INSERT INTO tenants (id, name, business_name, timezone, created_at) VALUES (?, ?, ?, 'Africa/Nairobi', ?)`,
  [tenantId, 'Smoke', 'Smoke ISP', nowIso()],
);
await run(
  `INSERT INTO api_keys
    (id, tenant_id, name, key_prefix, key_hash, session_id, webhook_url, webhook_secret_enc, allowed_types, rate_limit_per_min, status, created_at)
   VALUES (?, ?, 'Smoke key', 'wz_smoke', 'hash_smoke', NULL, ?, ?, '["invoice"]', 120, 'active', ?)`,
  [keyId, tenantId, URL, encryptJson({ secret: SECRET }, config.encryptionKey), nowIso()],
);

await enqueueWebhook({
  tenantId,
  apiKeyId: keyId,
  messageId: 'msg_smoke',
  event: 'pay_now_clicked',
  payload: { event: 'pay_now_clicked', reference: 'INV-SMOKE', amount: '1500' },
});

startWebhookWorker();

const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('timed out after 10s')), 10000));
let delivery;
try {
  delivery = await Promise.race([received, timeout]);
} catch (error) {
  fail(error.message);
}

const expectedSignature = crypto.createHmac('sha256', SECRET).update(delivery.body).digest('hex');
const checks = [
  ['event header', delivery.headers['x-whizpoint-event'] === 'pay_now_clicked'],
  ['secret header', delivery.headers['x-whizpoint-secret'] === SECRET],
  ['signature header', delivery.headers['x-whizpoint-signature'] === `sha256=${expectedSignature}`],
  ['delivery id', Boolean(delivery.headers['x-whizpoint-delivery'])],
  ['body event', JSON.parse(delivery.body).event === 'pay_now_clicked'],
];

await new Promise((resolve) => setTimeout(resolve, 300));
const row = await one(`SELECT status, attempts, response_code FROM webhook_deliveries WHERE event = 'pay_now_clicked'`);
checks.push(['stored as delivered', row?.status === 'delivered' && row?.response_code === 200]);

stopWebhookWorker();
server.close();

for (const [label, ok] of checks) {
  console.log(`[smoke-webhook] ${ok ? 'PASS' : 'FAIL'} - ${label}`);
}
if (checks.some(([, ok]) => !ok)) {
  console.error('[smoke-webhook] one or more checks failed');
  process.exit(1);
}

await client.close();
try {
  fs.rmSync(DB_FILE, { force: true, maxRetries: 5, retryDelay: 200 });
} catch (error) {
  console.warn(`[smoke-webhook] cleanup skipped (${error.code}); the file is removed on the next run`);
}
console.log('[smoke-webhook] all checks passed');
process.exit(0);
