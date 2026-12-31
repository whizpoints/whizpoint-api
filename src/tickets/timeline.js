import { all, run, nowIso } from '../db.js';

/** Records a human-readable step in a ticket's timeline. */
export async function recordTicketEvent({ tenantId, ticketId, type, actor = 'system', message = '' }) {
  if (!ticketId) return;
  try {
    await run(
      `INSERT INTO ticket_events (tenant_id, ticket_id, type, actor, message, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [tenantId, ticketId, String(type || 'update'), actor || 'system', String(message || '').slice(0, 2000), nowIso()],
    );
  } catch (error) {
    console.warn('[tickets] timeline event failed:', error.message);
  }
}

export async function ticketEvents(ticketId, limit = 100) {
  return all(`SELECT * FROM ticket_events WHERE ticket_id = ? ORDER BY id ASC LIMIT ${Math.max(1, Math.min(200, Number(limit) || 100))}`, [ticketId]);
}
