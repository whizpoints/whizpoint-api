import { config } from '../config.js';
import { decryptJson, encryptJson, randomId } from '../crypto.js';
import { all, one, run, nowIso, logSessionEvent } from '../db.js';

export function encryptBundle(snapshot) {
  return encryptJson({ version: 1, savedAt: nowIso(), ...snapshot }, config.encryptionKey);
}

export function decryptBundle(ciphertext) {
  if (!ciphertext) return null;
  return decryptJson(ciphertext, config.encryptionKey);
}

export async function loadSession(sessionId) {
  return one(`SELECT * FROM wa_sessions WHERE id = ?`, [sessionId]);
}

export async function loadTenantSessions(tenantId) {
  return all(`SELECT * FROM wa_sessions WHERE tenant_id = ? ORDER BY created_at DESC`, [tenantId]);
}

export async function setSessionStatus(sessionId, status, extra = {}) {
  const fields = ['status = ?', 'updated_at = ?'];
  const args = [status, nowIso()];
  for (const [column, value] of Object.entries(extra)) {
    fields.push(`${column} = ?`);
    args.push(value);
  }
  args.push(sessionId);
  await run(`UPDATE wa_sessions SET ${fields.join(', ')} WHERE id = ?`, args);
}

export async function saveBundle(sessionId, ciphertext, phone) {
  const updates = ['bundle_enc = ?', 'bundle_version = 1', 'updated_at = ?'];
  const args = [ciphertext, nowIso()];
  if (phone) {
    updates.unshift('phone = ?');
    args.unshift(phone);
  }
  args.push(sessionId);
  await run(`UPDATE wa_sessions SET ${updates.join(', ')} WHERE id = ?`, args);
}

export async function acquireLease(sessionId, owner) {
  const now = new Date();
  const expires = new Date(now.getTime() + config.leaseSeconds * 1000).toISOString();
  const result = await run(
    `UPDATE wa_sessions
        SET lease_owner = ?, lease_expires_at = ?, updated_at = ?
      WHERE id = ?
        AND (lease_owner IS NULL OR lease_owner = ? OR lease_expires_at IS NULL OR lease_expires_at < ?)`,
    [owner, expires, now.toISOString(), sessionId, owner, now.toISOString()],
  );
  return result.rowsAffected > 0;
}

export async function renewLease(sessionId, owner) {
  const expires = new Date(Date.now() + config.leaseSeconds * 1000).toISOString();
  await run(
    `UPDATE wa_sessions SET lease_expires_at = ?, last_seen_at = ?, updated_at = ? WHERE id = ? AND lease_owner = ?`,
    [expires, nowIso(), nowIso(), sessionId, owner],
  );
}

export async function releaseLease(sessionId, owner) {
  await run(
    `UPDATE wa_sessions SET lease_owner = NULL, lease_expires_at = NULL, updated_at = ? WHERE id = ? AND lease_owner = ?`,
    [nowIso(), sessionId, owner],
  );
}

export function makeLeaseOwner() {
  const host = String(requireHostname()).slice(0, 24);
  return `${host}:${process.pid}:${randomId(3)}`;
}

function requireHostname() {
  try {
    return process.env.COMPUTERNAME || process.env.HOSTNAME || 'worker';
  } catch {
    return 'worker';
  }
}

export { logSessionEvent };
