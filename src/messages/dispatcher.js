import { config } from '../config.js';
import { all, one, run, nowIso } from '../db.js';
import { manager } from '../wa/manager.js';

let timer = null;
let running = false;

async function defer(message, seconds, reason) {
  const next = new Date(Date.now() + seconds * 1000).toISOString();
  await run(
    `UPDATE messages SET status = 'queued', error = ?, next_attempt_at = ?, updated_at = ? WHERE id = ?`,
    [reason, next, nowIso(), message.id],
  );
}

async function dispatchOne(message) {
  if (message.key_status !== 'active') {
    await run(
      `UPDATE messages SET status = 'failed', error = 'API key revoked before dispatch', updated_at = ? WHERE id = ?`,
      [nowIso(), message.id],
    );
    return;
  }
  if (!message.key_session_id) {
    await defer(message, 60, 'No WhatsApp session is bound to this API key');
    return;
  }
  if (!manager.isOnline(message.key_session_id)) {
    await defer(message, 15, 'WhatsApp session is offline; message remains queued');
    return;
  }

  const claimed = await run(
    `UPDATE messages SET status = 'sending', updated_at = ? WHERE id = ? AND status = 'queued'`,
    [nowIso(), message.id],
  );
  if (claimed.rowsAffected === 0) return;

  let rendered;
  try {
    rendered = JSON.parse(message.rendered || '{}');
  } catch {
    await run(
      `UPDATE messages SET status = 'failed', error = 'Rendered message is unreadable', updated_at = ? WHERE id = ?`,
      [nowIso(), message.id],
    );
    return;
  }

  try {
    // Build the branded proof image first so it can ride as the header of the
    // single interactive message (image + text + CTA buttons in one bubble).
    let image = null;
    try {
      const { buildDocumentMessage } = await import('../documents/proof.js');
      const tenant = await one(`SELECT * FROM tenants WHERE id = ?`, [message.tenant_id]);
      const data = JSON.parse(message.payload || '{}').data || {};
      image = await buildDocumentMessage({ tenant, type: message.type, data, rendered });
    } catch (imageError) {
      console.warn(`[dispatch] proof image for ${message.id} failed:`, imageError.message);
    }

    const waId = await manager.sendRendered(message.key_session_id, message.to_phone, rendered, { image });
    await run(
      `UPDATE messages SET status = 'sent', wa_message_id = ?, attempts = attempts + 1, error = NULL, updated_at = ? WHERE id = ?`,
      [waId, nowIso(), message.id],
    );
    console.log(`[dispatch] ${message.type} ${message.id} accepted as ${waId || 'unknown'}`);
  } catch (error) {
    const attempts = (message.attempts || 0) + 1;
    if (error.code === 'SESSION_OFFLINE') {
      await run(
        `UPDATE messages SET status = 'queued', error = ?, next_attempt_at = ?, updated_at = ? WHERE id = ?`,
        ['WhatsApp session went offline during dispatch', new Date(Date.now() + 15000).toISOString(), nowIso(), message.id],
      );
      return;
    }
    const failed = attempts >= config.maxSendAttempts;
    const next = new Date(Date.now() + Math.min(120, 2 ** attempts) * 1000).toISOString();
    await run(
      `UPDATE messages SET status = ?, attempts = ?, error = ?, next_attempt_at = ?, updated_at = ? WHERE id = ?`,
      [failed ? 'failed' : 'queued', attempts, String(error.message || error), next, nowIso(), message.id],
    );
  }
}

async function tick() {
  if (running) return;
  running = true;
  try {
    const rows = await all(
      `SELECT m.*, k.session_id AS key_session_id, k.status AS key_status
         FROM messages m
         JOIN api_keys k ON k.id = m.api_key_id
        WHERE m.status = 'queued'
          AND (m.next_attempt_at IS NULL OR m.next_attempt_at <= ?)
        ORDER BY m.created_at ASC
        LIMIT 25`,
      [nowIso()],
    );
    for (const row of rows) {
      await dispatchOne(row);
    }
  } catch (error) {
    console.error('[dispatch] worker error:', error.message);
  } finally {
    running = false;
  }
}

export function startDispatcher() {
  if (timer) return;
  run(`UPDATE messages SET status = 'queued', next_attempt_at = NULL WHERE status = 'sending'`).catch(() => {});
  timer = setInterval(tick, 2000);
  tick().catch(() => {});
}

export function stopDispatcher() {
  if (timer) clearInterval(timer);
  timer = null;
}
