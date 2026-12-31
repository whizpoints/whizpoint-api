import { config } from '../config.js';
import { one, run, nowIso, audit } from '../db.js';
import { randomToken } from '../crypto.js';
import { findTechnician } from './technicians.js';
import { issueTicketToken, revokeTicketTokens, ensureCustomerToken } from './tokens.js';
import { recordTicketEvent } from './timeline.js';
import {
  SLA_OPTIONS,
  notifyTicketAssigned,
  notifyTicketReply,
  notifyStatusChange,
  ticketRef,
} from './notify.js';

const OPEN_STATUSES = new Set(['new', 'open', 'in_progress']);
const ALL_STATUSES = new Set(['new', 'open', 'in_progress', 'resolved', 'closed']);

export function isResolvedStatus(status) {
  return status === 'resolved' || status === 'closed';
}

export function csatUrlFor(ticket) {
  if (!ticket?.csat_token) return '';
  return `${config.publicUrl}/csat/${encodeURIComponent(ticket.id)}/${encodeURIComponent(ticket.csat_token)}`;
}

/** Assigns (or claims) a ticket for a lightweight technician and notifies all three parties. */
export async function assignTicket({ tenantId, ticket, technicianId, actor, slaMinutes = 60, isClaim = false }) {
  const technician = await findTechnician(tenantId, technicianId);
  if (!technician) return { ok: false, error: 'Technician not found or inactive.' };
  if (!ticket || ticket.tenant_id !== tenantId) return { ok: false, error: 'Ticket not found.' };

  const requested = Number(slaMinutes);
  const duration = SLA_OPTIONS.some((option) => option.minutes === requested) ? requested : 60;
  const stamp = nowIso();
  const dueAt = new Date(Date.now() + duration * 60 * 1000).toISOString();
  const nextStatus = ticket.status === 'new' || isResolvedStatus(ticket.status) ? 'open' : ticket.status;
  const tokenInfo = await issueTicketToken({ tenantId, ticketId: ticket.id, technicianId: technician.id });
  const customerInfo = await ensureCustomerToken({ tenantId, ticketId: ticket.id });

  await run(
    `UPDATE tickets
        SET assigned_technician_id = ?, assigned_at = ?, sla_minutes = ?, sla_due_at = ?,
            assigned_by = ?, assign_notified_at = ?, status = ?, updated_at = ?,
            last_technician_reminder_at = ?, reminder_count = 0, sla_nudged_at = NULL,
            resolved_at = NULL, csat_token = NULL, csat = NULL, csat_at = NULL, csat_comment = NULL
      WHERE id = ? AND tenant_id = ?`,
    [
      technician.id, stamp, duration, dueAt, actor || 'dashboard', stamp, nextStatus, stamp,
      stamp, ticket.id, tenantId,
    ],
  );
  await recordTicketEvent({
    tenantId, ticketId: ticket.id, type: isClaim ? 'claimed' : 'assigned', actor: actor || 'dashboard',
    message: `${isClaim ? 'Claimed by' : 'Assigned to'} ${technician.name} (${technician.whatsapp_phone || 'no WhatsApp number'}) · SLA ${duration} min.`,
  });
  const results = await notifyTicketAssigned({
    tenant: await one(`SELECT * FROM tenants WHERE id = ?`, [tenantId]),
    ticket: { ...ticket, status: nextStatus },
    technician,
    actor: actor || 'dashboard',
    slaMinutes: duration,
    dueAt,
    tokenUrl: tokenInfo?.url,
    customerUrl: customerInfo?.url,
  });
  return { ok: true, technician, token: tokenInfo?.token, url: tokenInfo?.url, customerUrl: customerInfo?.url, results };
}

/** Sends a reply to the customer from the dashboard or a technician's no-login link. */
export async function sendTicketReply({ tenantId, ticket, text, actor, technician, status = '' }) {
  const clean = String(text || '').trim().slice(0, 2000);
  if (!clean) return { ok: false, error: 'Type a reply first.' };
  const tenant = await one(`SELECT * FROM tenants WHERE id = ?`, [tenantId]);
  if (!tenant) return { ok: false, error: 'Workspace not found.' };
  const nextStatus = ALL_STATUSES.has(status) ? status : ticket.status;
  const resolving = isResolvedStatus(nextStatus) && !isResolvedStatus(ticket.status);
  const csatToken = resolving ? randomToken(16) : ticket.csat_token || null;

  await run(
    `UPDATE tickets
        SET status = ?, updated_at = ?, resolved_at = ?, csat_token = ?
      WHERE id = ? AND tenant_id = ?`,
    [
      nextStatus, nowIso(), resolving ? nowIso() : ticket.resolved_at || null, csatToken,
      ticket.id, tenantId,
    ],
  );
  if (resolving) {
    await revokeTicketTokens(ticket.id);
    await recordTicketEvent({ tenantId, ticketId: ticket.id, type: 'resolved', actor: actor || 'system', message: `Marked ${nextStatus}.` });
  }
  const customerInfo = await ensureCustomerToken({ tenantId, ticketId: ticket.id });
  const results = await notifyTicketReply({
    tenant,
    ticket: { ...ticket, status: nextStatus },
    text: clean,
    actor,
    technician,
    customerUrl: customerInfo?.url,
  });
  if (nextStatus !== ticket.status) {
    await recordTicketEvent({ tenantId, ticketId: ticket.id, type: 'status_change', actor: actor || 'system', message: `Status: ${ticket.status} → ${nextStatus}.` });
  }
  if (resolving) {
    await notifyStatusChange({
      tenant, ticket: { ...ticket, status: nextStatus }, status: nextStatus,
      actor: actor || 'system', technician,
      csatUrl: csatToken ? csatUrlFor({ id: ticket.id, csat_token: csatToken }) : '',
    });
  }
  await audit(tenantId, actor || 'system', 'ticket.reply', { id: ticket.id, status: nextStatus });
  return { ok: results.sent, error: results.sent ? '' : 'WhatsApp session is offline - reply was recorded but could not be sent.', results };
}

/** Quick status/progress update (no text required). */
export async function setTicketStatus({ tenantId, ticket, status, actor, technician }) {
  if (!ALL_STATUSES.has(status)) return { ok: false, error: 'Invalid status.' };
  const tenant = await one(`SELECT * FROM tenants WHERE id = ?`, [tenantId]);
  if (!tenant) return { ok: false, error: 'Workspace not found.' };
  const resolving = isResolvedStatus(status) && !isResolvedStatus(ticket.status);
  const csatToken = resolving ? randomToken(16) : ticket.csat_token || null;
  await run(
    `UPDATE tickets SET status = ?, updated_at = ?, resolved_at = ?, csat_token = ? WHERE id = ? AND tenant_id = ?`,
    [status, nowIso(), resolving ? nowIso() : ticket.resolved_at || null, csatToken, ticket.id, tenantId],
  );
  await recordTicketEvent({ tenantId, ticketId: ticket.id, type: 'status_change', actor: actor || 'system', message: `Status: ${ticket.status} → ${status}.` });
  if (resolving) {
    await revokeTicketTokens(ticket.id);
    await recordTicketEvent({ tenantId, ticketId: ticket.id, type: 'resolved', actor: actor || 'system', message: `Marked ${status}.` });
  }
  await notifyStatusChange({
    tenant, ticket: { ...ticket, status }, status, actor: actor || 'system', technician,
    csatUrl: resolving ? csatUrlFor({ id: ticket.id, csat_token: csatToken }) : '',
  });
  await audit(tenantId, actor || 'system', 'ticket.status', { id: ticket.id, status });
  return { ok: true };
}

/** Unassigns a ticket and revokes any active no-login technician links. */
export async function unassignTicket({ tenantId, ticket, actor }) {
  if (!ticket || ticket.tenant_id !== tenantId) return { ok: false, error: 'Ticket not found.' };
  await run(
    `UPDATE tickets
        SET assigned_technician_id = NULL, assigned_at = NULL, sla_minutes = NULL,
            sla_due_at = NULL, assigned_by = NULL, sla_nudged_at = NULL, updated_at = ?
      WHERE id = ? AND tenant_id = ?`,
    [nowIso(), ticket.id, tenantId],
  );
  await revokeTicketTokens(ticket.id, 'unassigned');
  await recordTicketEvent({
    tenantId, ticketId: ticket.id, type: 'unassigned', actor: actor || 'dashboard',
    message: 'Technician unassigned and previous link revoked.',
  });
  await audit(tenantId, actor || 'dashboard', 'ticket.unassigned', { id: ticket.id });
  return { ok: true };
}

export async function recordCsat({ ticketId, token, rating, comment = '' }) {
  const good = rating === 'good' || rating === '1' || rating === '5';
  const value = good ? 'good' : 'bad';
  const cleanComment = String(comment || '').trim().slice(0, 600) || null;
  const updated = await run(
    `UPDATE tickets SET csat = ?, csat_at = ?, csat_comment = ? WHERE id = ? AND csat_token = ? AND csat IS NULL`,
    [value, nowIso(), cleanComment, ticketId, String(token || '')],
  );
  if (!updated.rowsAffected) return { ok: false, error: 'This rating link is invalid or has already been used.' };
  const ticket = await one(`SELECT * FROM tickets WHERE id = ?`, [ticketId]);
  await recordTicketEvent({
    tenantId: ticket.tenant_id, ticketId, type: 'csat',
    actor: ticket.customer_name || ticket.customer_phone || 'customer',
    message: `Customer rating: ${value === 'good' ? '👍 Good' : '👎 Needs work'}${cleanComment ? ` — “${cleanComment}”` : ''}.`,
  });
  await audit(ticket.tenant_id, 'customer', 'ticket.csat', { id: ticketId, ref: ticketRef(ticket), rating: value, comment: cleanComment });
  return { ok: true, ticket, rating: value, comment: cleanComment };
}

export { OPEN_STATUSES, ALL_STATUSES };
