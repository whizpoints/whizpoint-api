import { config } from '../config.js';
import { one, all, run, nowIso } from '../db.js';
import { issueTicketToken, activeTokenForTicket, ensureCustomerToken, tokensDueForReminder } from './tokens.js';
import {
  notifyTechnicianReminder,
  notifySlaOverdue,
  notifyGroupNewTicket,
  notifyCustomerTicketReceived,
} from './notify.js';

let timer = null;

/**
 * Constant reminders until resolved + retries for offline ticket alerts:
 *  - retries pending `group_new` / `customer_confirm` notifications logged while
 *    WhatsApp was offline;
 *  - every technician with an open assigned ticket gets a WhatsApp reminder
 *    (with their no-login link) each `TECHNICIAN_REMINDER_MINUTES` (default 2h);
 *  - a ticket that passes its SLA target nudges the support group once per
 *    SLA period until it is resolved or reassigned.
 */
async function processReminders() {
  // 1. Retry pending notifications queued when WhatsApp was offline.
  const pending = await all(
    `SELECT * FROM ticket_notifications
      WHERE sent_at IS NULL AND attempts < 10
      ORDER BY created_at ASC
      LIMIT 30`,
  );
  for (const job of pending) {
    try {
      const [tenant, ticket] = await Promise.all([
        one(`SELECT * FROM tenants WHERE id = ?`, [job.tenant_id]),
        one(`SELECT * FROM tickets WHERE id = ? AND tenant_id = ?`, [job.ticket_id, job.tenant_id]),
      ]);
      if (!tenant || !ticket) {
        await run(`UPDATE ticket_notifications SET sent_at = ?, last_error = 'missing', updated_at = ? WHERE id = ?`, [nowIso(), nowIso(), job.id]);
        continue;
      }
      const result = job.kind === 'customer_confirm'
        ? await notifyCustomerTicketReceived({
            tenant,
            ticket,
            customerUrl: (await ensureCustomerToken({ tenantId: job.tenant_id, ticketId: job.ticket_id }))?.url || '',
            skipRetryLog: true,
          })
        : await notifyGroupNewTicket({ tenant, ticket, skipRetryLog: true });
      if (result.sent || result.reason === 'no_group' || result.reason === 'no_phone') {
        await run(`UPDATE ticket_notifications SET sent_at = ?, last_error = NULL, updated_at = ? WHERE id = ?`, [nowIso(), nowIso(), job.id]);
      } else {
        await run(
          `UPDATE ticket_notifications SET attempts = attempts + 1, last_error = ?, updated_at = ? WHERE id = ?`,
          [String(result.reason || 'session_offline').slice(0, 500), nowIso(), job.id],
        );
      }
    } catch (error) {
      await run(
        `UPDATE ticket_notifications SET attempts = attempts + 1, last_error = ?, updated_at = ? WHERE id = ?`,
        [String(error.message || 'error').slice(0, 500), nowIso(), job.id],
      ).catch(() => {});
    }
  }

  // 2. Technician open-ticket reminders.
  const rows = await tokensDueForReminder();
  for (const row of rows) {
    try {
      const tenant = await one(`SELECT * FROM tenants WHERE id = ?`, [row.tenant_id]);
      const technician = await one(`SELECT * FROM technicians WHERE id = ? AND tenant_id = ?`, [row.technician_id, row.tenant_id]);
      const ticket = await one(`SELECT * FROM tickets WHERE id = ? AND tenant_id = ?`, [row.ticket_id, row.tenant_id]);
      if (!tenant || !technician || !ticket) continue;

      // Reuse the existing active link so the technician's first link NEVER
      // becomes invalid after a reminder. Extend its expiry while open; only
      // mint a fresh token if the previous one expired or is missing.
      const existing = await activeTokenForTicket(row.ticket_id);
      let url = existing?.url || '';
      const nextExpiry = new Date(Date.now() + Math.max(1, config.technicianTokenTtlHours) * 3600 * 1000).toISOString();
      if (url) {
        await run(
          `UPDATE ticket_access_tokens
              SET last_reminder_at = ?, expires_at = ?, reminder_count = ?
            WHERE token_hash = ? AND revoked_at IS NULL`,
          [nowIso(), nextExpiry, (row.reminder_count || 0) + 1, row.token_hash],
        );
      } else {
        const renewed = await issueTicketToken({
          tenantId: row.tenant_id,
          ticketId: row.ticket_id,
          technicianId: row.technician_id,
        });
        url = renewed?.url || '';
        if (!url) continue;
        await run(
          `UPDATE ticket_access_tokens SET last_reminder_at = ?, reminder_count = ? WHERE ticket_id = ? AND revoked_at IS NULL`,
          [nowIso(), (row.reminder_count || 0) + 1, row.ticket_id],
        );
      }
      await run(
        `UPDATE tickets SET last_technician_reminder_at = ?, reminder_count = ? WHERE id = ?`,
        [nowIso(), (row.reminder_count || 0) + 1, row.ticket_id],
      );
      await notifyTechnicianReminder({
        tenant, ticket, technician, tokenUrl: url, count: (row.reminder_count || 0) + 1,
      });
    } catch (error) {
      console.warn('[tickets] reminder failed:', error.message);
    }
  }

  // 3. SLA overdue nudges: one group nudge per SLA period (checked in JS to
  // avoid SQLite datetime() vs ISO-8601 `T` string comparison mismatch).
  const nowMs = Date.now();
  const overdueCandidates = await all(
    `SELECT t.*, tc.id AS tech_id, tc.name AS tech_name, tc.whatsapp_phone AS tech_phone
       FROM tickets t
       LEFT JOIN technicians tc ON tc.id = t.assigned_technician_id
      WHERE t.assigned_technician_id IS NOT NULL
        AND t.status NOT IN ('resolved','closed')
        AND t.sla_due_at IS NOT NULL
        AND t.sla_due_at <= ?
      LIMIT 100`,
    [new Date(nowMs).toISOString()],
  );
  for (const ticket of overdueCandidates) {
    try {
      if (ticket.sla_nudged_at) {
        const lastNudgeMs = new Date(ticket.sla_nudged_at).getTime();
        const cooldownMs = Math.max(15, Number(ticket.sla_minutes || 60)) * 60 * 1000;
        if (Number.isFinite(lastNudgeMs) && nowMs - lastNudgeMs < cooldownMs) continue;
      }
      const tenant = await one(`SELECT * FROM tenants WHERE id = ?`, [ticket.tenant_id]);
      if (!tenant) continue;
      await run(`UPDATE tickets SET sla_nudged_at = ? WHERE id = ?`, [nowIso(), ticket.id]);
      await notifySlaOverdue({
        tenant, ticket,
        technician: ticket.tech_id ? { id: ticket.tech_id, name: ticket.tech_name, whatsapp_phone: ticket.tech_phone } : null,
      });
    } catch (error) {
      console.warn('[tickets] SLA nudge failed:', error.message);
    }
  }
}

export function startTicketWorker() {
  if (!config.workerEnabled) return;
  const poll = Math.max(30000, config.ticketWorkerPollMs);
  const tick = () => {
    processReminders().catch((error) => console.warn('[tickets] worker pass failed:', error.message));
  };
  // First pass delayed so the app boots before any WhatsApp work starts.
  timer = setInterval(tick, poll);
  timer.unref();
  setTimeout(tick, 15000).unref();
  console.log(`[tickets] reminder worker started (every ${Math.round(poll / 1000)}s, reminders every ${Math.round(config.technicianReminderMinutes)} min)`);
}

export function stopTicketWorker() {
  if (timer) clearInterval(timer);
  timer = null;
}

export { processReminders };
