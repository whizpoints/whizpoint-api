import { config } from '../config.js';
import { one, all, run, nowIso } from '../db.js';
import { randomToken, sha256Hex, encryptString, decryptString } from '../crypto.js';

export function technicianLinkUrl(token) {
  return `${config.publicUrl}/t/${encodeURIComponent(token)}`;
}

export async function revokeTicketTokens(ticketId, reason = 'reassigned') {
  await run(
    `UPDATE ticket_access_tokens SET revoked_at = ? WHERE ticket_id = ? AND revoked_at IS NULL`,
    [nowIso(), ticketId],
  );
  if (reason) void reason;
}

/**
 * Creates a fresh single-ticket, no-login token for the assigned technician,
 * revoking any previous link for the same ticket.
 */
export async function issueTicketToken({ tenantId, ticketId, technicianId }) {
  if (!tenantId || !ticketId || !technicianId) return null;
  const token = randomToken(24);
  const expiresAt = new Date(Date.now() + Math.max(1, config.technicianTokenTtlHours) * 3600 * 1000).toISOString();
  const tokenCipher = encryptString(token, config.encryptionKey);
  await revokeTicketTokens(ticketId);
  await run(
    `INSERT INTO ticket_access_tokens
       (token_hash, raw_token, token_cipher, tenant_id, ticket_id, technician_id, expires_at, revoked_at, last_reminder_at, reminder_count, created_at)
     VALUES (?, NULL, ?, ?, ?, ?, ?, NULL, NULL, 0, ?)`,
    [sha256Hex(token), tokenCipher, tenantId, ticketId, technicianId, expiresAt, nowIso()],
  );
  return { token, url: technicianLinkUrl(token), expiresAt };
}

export async function activeTokenForTicket(ticketId) {
  const row = await one(
    `SELECT token_cipher, raw_token, expires_at FROM ticket_access_tokens
      WHERE ticket_id = ? AND revoked_at IS NULL
      ORDER BY created_at DESC LIMIT 1`,
    [ticketId],
  );
  if (!row) return null;
  if (row.expires_at && row.expires_at <= nowIso()) return null;
  let token = '';
  if (row.token_cipher) {
    try {
      token = decryptString(row.token_cipher, config.encryptionKey) || '';
    } catch {
      token = '';
    }
  } else if (row.raw_token) {
    token = row.raw_token;
  }
  return token ? { url: technicianLinkUrl(token) } : null;
}

/**
 * Validates a no-login token: checks hash, revocation, expiry, technician
 * status, and ticket resolution state.
 */
export async function resolveTicketToken(token) {
  const clean = String(token || '').trim();
  if (!clean || clean.length > 200) return { error: 'invalid' };
  const row = await one(`SELECT * FROM ticket_access_tokens WHERE token_hash = ?`, [sha256Hex(clean)]);
  if (!row) return { error: 'invalid' };

  const [ticket, tenant, technician] = await Promise.all([
    one(`SELECT * FROM tickets WHERE id = ? AND tenant_id = ?`, [row.ticket_id, row.tenant_id]),
    one(`SELECT * FROM tenants WHERE id = ?`, [row.tenant_id]),
    one(`SELECT * FROM technicians WHERE id = ? AND tenant_id = ?`, [row.technician_id, row.tenant_id]),
  ]);
  if (ticket && (ticket.status === 'resolved' || ticket.status === 'closed') && ticket.assigned_technician_id === row.technician_id) {
    return { error: 'resolved', row, ticket, tenant, technician };
  }
  if (row.revoked_at) return { error: 'revoked', row, ticket, tenant, technician };
  if (!ticket || !tenant || !technician || technician.active !== 1) return { error: 'revoked', row, ticket, tenant, technician };
  if (row.expires_at && row.expires_at <= nowIso()) return { error: 'expired', row, ticket, tenant, technician };

  return { row, ticket, tenant, technician, url: technicianLinkUrl(clean) };
}

export async function tokensDueForReminder(now = new Date()) {
  const cutoff = new Date(now.getTime() - Math.max(5, config.technicianReminderMinutes) * 60 * 1000).toISOString();
  return all(
    `SELECT tat.*, t.status AS ticket_status, t.subject AS ticket_subject, t.customer_name,
            t.customer_phone, t.sla_due_at, tc.name AS technician_name, tc.whatsapp_phone AS technician_phone
       FROM ticket_access_tokens tat
       JOIN tickets t ON t.id = tat.ticket_id AND t.tenant_id = tat.tenant_id
       JOIN technicians tc ON tc.id = tat.technician_id AND tc.tenant_id = tat.tenant_id
      WHERE tat.revoked_at IS NULL
        AND tc.active = 1
        AND t.status NOT IN ('resolved','closed')
        AND (tat.last_reminder_at IS NULL OR tat.last_reminder_at <= ?)
      ORDER BY tat.created_at ASC
      LIMIT 100`,
    [cutoff],
  );
}
