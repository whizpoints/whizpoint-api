import { config } from './config.js';
import { hmacSha256Hex, decryptJson } from './crypto.js';
import { all, one, run, nowIso } from './db.js';

export async function enqueueWebhook({ tenantId, apiKeyId, messageId, event, payload }) {
  const id = `wh_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  const key = await one(`SELECT webhook_url, status FROM api_keys WHERE id = ?`, [apiKeyId]);
  const url = key?.webhook_url || null;
  // Every event is recorded even without a webhook URL: the tenant can always
  // read it back from the key's polling inbox (GET /api/v1/events). Without a
  // URL there is nothing to push, so the push status is "skipped".
  const status = !url ? 'skipped' : 'pending';
  await run(
    `INSERT INTO webhook_deliveries (id, tenant_id, api_key_id, message_id, event, url, payload, status, attempts, next_attempt_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`,
    [
      id,
      tenantId,
      apiKeyId,
      messageId || null,
      event,
      url,
      JSON.stringify(payload || {}),
      status,
      nowIso(),
      nowIso(),
      nowIso(),
    ],
  );
  return id;
}

function retryDelay(attempts) {
  const table = [15, 60, 300, 900, 3600, 7200];
  return (table[Math.min(attempts, table.length - 1)] || 7200) * 1000;
}

async function deliver(row) {
  const apiKey = await one(`SELECT * FROM api_keys WHERE id = ?`, [row.api_key_id]);
  if (!apiKey || apiKey.status !== 'active' || !apiKey.webhook_url) {
    await run(
      `UPDATE webhook_deliveries SET status = 'skipped', last_error = ?, updated_at = ? WHERE id = ?`,
      ['API key revoked or webhook URL missing', nowIso(), row.id],
    );
    return;
  }

  let secret = null;
  try {
    secret = apiKey.webhook_secret_enc ? decryptJson(apiKey.webhook_secret_enc, config.encryptionKey) : null;
  } catch (error) {
    await run(
      `UPDATE webhook_deliveries SET status = 'failed', last_error = ?, updated_at = ? WHERE id = ?`,
      [`Webhook secret could not be decrypted: ${error.message}`, nowIso(), row.id],
    );
    return;
  }

  const rawSecret = secret?.secret || '';
  const body = row.payload || '{}';
  const signature = hmacSha256Hex(rawSecret, body);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(apiKey.webhook_url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'Whizpoint-Webhook/1.0',
        'X-Whizpoint-Event': row.event,
        'X-Whizpoint-Delivery': row.id,
        'X-Whizpoint-Secret': rawSecret,
        'X-Whizpoint-Signature': `sha256=${signature}`,
      },
      body,
      signal: controller.signal,
      redirect: 'manual',
    });
    if (response.status >= 200 && response.status < 300) {
      await run(
        `UPDATE webhook_deliveries SET status = 'delivered', attempts = attempts + 1, response_code = ?, last_error = NULL, updated_at = ? WHERE id = ?`,
        [response.status, nowIso(), row.id],
      );
      return;
    }
    throw Object.assign(new Error(`HTTP ${response.status}`), { statusCode: response.status });
  } catch (error) {
    const attempts = (row.attempts || 0) + 1;
    const failed = attempts >= config.webhookMaxAttempts;
    const next = new Date(Date.now() + retryDelay(attempts)).toISOString();
    await run(
      `UPDATE webhook_deliveries
          SET status = ?, attempts = ?, last_error = ?, response_code = ?, next_attempt_at = ?, updated_at = ?
        WHERE id = ?`,
      [failed ? 'failed' : 'pending', attempts, String(error.message || error), error.statusCode || null, next, nowIso(), row.id],
    );
  } finally {
    clearTimeout(timer);
  }
}

let workerTimer = null;
let running = false;

async function tick() {
  if (running) return;
  running = true;
  try {
    const rows = await all(
      `SELECT * FROM webhook_deliveries
        WHERE status = 'pending' AND (next_attempt_at IS NULL OR next_attempt_at <= ?)
        ORDER BY created_at ASC LIMIT 20`,
      [nowIso()],
    );
    for (const row of rows) {
      await run(`UPDATE webhook_deliveries SET status = 'sending', updated_at = ? WHERE id = ? AND status = 'pending'`, [
        nowIso(),
        row.id,
      ]);
      await deliver(row);
    }
  } catch (error) {
    console.error('[webhooks] worker error:', error.message);
  } finally {
    running = false;
  }
}

export function startWebhookWorker() {
  if (workerTimer) return;
  run(`UPDATE webhook_deliveries SET status = 'pending' WHERE status = 'sending'`).catch(() => {});
  workerTimer = setInterval(tick, 3000);
  tick().catch(() => {});
}

export function stopWebhookWorker() {
  if (workerTimer) clearInterval(workerTimer);
  workerTimer = null;
}
