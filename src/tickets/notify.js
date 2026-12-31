import { config } from '../config.js';
import { all, one, audit, nowIso, run } from '../db.js';
import { displayPhone, isGroupJid, normalizePhone } from '../phone.js';
import { supportPageUrl } from '../messages/render.js';
import { manager } from '../wa/manager.js';
import { recordTicketEvent } from './timeline.js';

export const SLA_OPTIONS = [
  { minutes: 15, label: '15 minutes' },
  { minutes: 30, label: '30 minutes' },
  { minutes: 60, label: '1 hour' },
  { minutes: 120, label: '2 hours' },
  { minutes: 240, label: '4 hours' },
  { minutes: 480, label: '8 hours' },
  { minutes: 1440, label: '24 hours' },
];

export function ticketRef(ticket) {
  return `TKT-${String(ticket?.id || '').slice(0, 8).toUpperCase()}`;
}

export function formatDuration(minutes) {
  const value = Number(minutes);
  if (!Number.isFinite(value) || value <= 0) return '';
  const found = SLA_OPTIONS.find((option) => option.minutes === value);
  if (found) return found.label;
  if (value % 60 === 0) return `${value / 60} hour${value === 60 ? '' : 's'}`;
  return `${value} minutes`;
}

export function formatWhen(iso, timezone = 'Africa/Nairobi') {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return String(iso);
  try {
    return new Intl.DateTimeFormat('en-KE', {
      timeZone: timezone || 'Africa/Nairobi',
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 16).replace('T', ' ');
  }
}

export function technicianName(tech) {
  if (!tech) return 'our technician';
  const raw = String(tech.name || tech.full_name || tech.email || '').split('@')[0].trim();
  return raw || 'our technician';
}

function businessName(tenant) {
  return tenant?.business_name || tenant?.businessName || tenant?.name || 'Whizpoint';
}

function trim(value, max) {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function groupLinks(ref, phone, { claim = true } = {}) {
  const view = `${config.publicUrl}/dashboard/tickets/${encodeURIComponent(ref)}`;
  const assign = `${view}?assign=1`;
  const claimUrl = `${config.publicUrl}/claim/${encodeURIComponent(ref)}`;
  const buttons = [
    { type: 'cta_url', text: 'View Ticket', url: view },
    claim
      ? { type: 'cta_url', text: 'Claim Ticket', url: claimUrl }
      : { type: 'cta_url', text: 'Assign Technician', url: assign },
  ];
  // WhatsApp requires URL buttons before copy buttons; max 3 buttons total.
  if (phone) buttons.push({ type: 'cta_copy', text: 'Copy Phone', code: phone });
  return { view, assign, claimUrl, buttons };
}

async function onlineSessionFor(tenant) {
  const rows = await all(
    `SELECT * FROM wa_sessions WHERE tenant_id = ? AND status NOT IN ('revoked','unclaimed')
     ORDER BY created_at DESC`,
    [tenant.id],
  );
  const preferred = String(tenant.support_group_session_id || '');
  const ordered = preferred
    ? [rows.find((row) => row.id === preferred), ...rows.filter((row) => row.id !== preferred)].filter(Boolean)
    : rows;
  return ordered.find((row) => manager.statusOf(row.id) === 'online') || null;
}

/** Delivers a rendered CTA bubble, falling back to plain text if a group rejects buttons. */
async function deliver(sessionId, target, rendered) {
  try {
    const waId = await manager.sendRendered(sessionId, target, rendered);
    if (waId) return waId;
  } catch (error) {
    console.warn(`[tickets] interactive WhatsApp send to ${target} failed: ${error.message}`);
  }
  return manager.sendText(sessionId, target, rendered.fallback || rendered.body);
}

function withLinks(body, links, phone, extra = '') {
  return [
    body,
    '',
    `View ticket: ${links.view}`,
    phone ? `Customer phone: ${phone}` : '',
    extra,
  ]
    .filter(Boolean)
    .join('\n');
}

/* ------------------------- New ticket notifications ----------------------- */

/** Logs a failed ticket notification so the background worker retries it when WhatsApp is online. */
export async function logFailedTicketNotification({ tenantId, ticketId, kind, error = 'session_offline' }) {
  if (!tenantId || !ticketId || !kind) return;
  const stamp = nowIso();
  try {
    const existing = await one(
      `SELECT id, attempts FROM ticket_notifications WHERE ticket_id = ? AND kind = ? AND sent_at IS NULL LIMIT 1`,
      [ticketId, kind],
    );
    if (existing) {
      await run(
        `UPDATE ticket_notifications SET attempts = ?, last_error = ?, updated_at = ? WHERE id = ?`,
        [(existing.attempts || 0) + 1, String(error || '').slice(0, 500), stamp, existing.id],
      );
    } else {
      await run(
        `INSERT INTO ticket_notifications (tenant_id, ticket_id, kind, attempts, last_error, sent_at, created_at, updated_at)
         VALUES (?, ?, ?, 1, ?, NULL, ?, ?)`,
        [tenantId, ticketId, kind, String(error || '').slice(0, 500), stamp, stamp],
      );
    }
    await recordTicketEvent({
      tenantId,
      ticketId,
      type: 'notification_queued',
      actor: 'system',
      message: `${kind === 'customer_confirm' ? 'Customer confirmation' : 'Group alert'} queued for retry (${String(error || 'offline')}).`,
    });
  } catch (err) {
    console.warn('[tickets] failed notification log error:', err.message);
  }
}

async function markNotificationSent(ticketId, kind) {
  try {
    await run(
      `UPDATE ticket_notifications SET sent_at = ?, updated_at = ? WHERE ticket_id = ? AND kind = ? AND sent_at IS NULL`,
      [nowIso(), nowIso(), ticketId, kind],
    );
  } catch {
    // non-fatal
  }
}

/** Announces a new ticket in the tenant's selected WhatsApp group. */
export async function notifyGroupNewTicket({ tenant, ticket, skipRetryLog = false }) {
  const groupJid = String(tenant?.support_group_jid || '').trim();
  if (!isGroupJid(groupJid) || Number(tenant.group_ticket_notify) === 0) {
    return { sent: false, reason: 'no_group' };
  }
  const session = await onlineSessionFor(tenant);
  if (!session) {
    if (!skipRetryLog) {
      await logFailedTicketNotification({ tenantId: tenant.id, ticketId: ticket.id, kind: 'group_new', error: 'session_offline' });
    }
    return { sent: false, reason: 'session_offline' };
  }

  const ref = ticketRef(ticket);
  const links = groupLinks(ref, ticket.customer_phone || '', { claim: true });
  const brief = trim(ticket.message, 500);
  const body = [
    `*NEW SUPPORT TICKET* ${ref}`,
    '',
    `From: ${ticket.customer_name || 'Customer'}${ticket.customer_phone ? ` · ${displayPhone(ticket.customer_phone)}` : ''}`,
    `Category: ${ticket.category || 'general'} · Priority: ${ticket.priority || 'normal'}`,
    `Subject: ${ticket.subject}`,
    `Message: ${brief}`,
    `Opened: ${formatWhen(ticket.created_at, tenant.timezone)}`,
    '',
    'Tap *Claim Ticket* (or reply CLAIM ' + ref + ') to take this ticket.',
  ].join('\n');
  const fallback = withLinks(body, links, ticket.customer_phone || '', `Assign: ${links.assign}\nClaim ticket: ${links.claimUrl}`);

  try {
    const waId = await deliver(session.id, groupJid, {
      title: 'New Support Ticket',
      body,
      footer: `${businessName(tenant)} • Support`,
      buttons: links.buttons,
      fallback,
    });
    await markNotificationSent(ticket.id, 'group_new');
    await audit(tenant.id, 'system', 'ticket.group_notified', {
      ticket_id: ticket.id, ref, group_jid: groupJid, wa_message_id: waId,
    });
    await recordTicketEvent({ tenantId: tenant.id, ticketId: ticket.id, type: 'group_notified', message: 'New ticket announced in WhatsApp support group.' });
    return { sent: true, waId };
  } catch (error) {
    if (!skipRetryLog) {
      await logFailedTicketNotification({ tenantId: tenant.id, ticketId: ticket.id, kind: 'group_new', error: error.message });
    }
    return { sent: false, reason: error.message };
  }
}

/** Immediate WhatsApp confirmation to the customer when they submit the support page. */
export async function notifyCustomerTicketReceived({ tenant, ticket, skipRetryLog = false }) {
  const session = await onlineSessionFor(tenant);
  const phone = normalizePhone(ticket.customer_phone);
  if (!phone) return { sent: false, reason: 'no_phone' };
  if (!session) {
    if (!skipRetryLog) {
      await logFailedTicketNotification({ tenantId: tenant.id, ticketId: ticket.id, kind: 'customer_confirm', error: 'session_offline' });
    }
    return { sent: false, reason: 'session_offline' };
  }
  const ref = ticketRef(ticket);
  const body = [
    `*TICKET RECEIVED* ${ref}`,
    '',
    `Hi ${ticket.customer_name || 'there'},`,
    '',
    `We received your message about “${trim(ticket.subject, 120)}” and sent it straight to our support team.`,
    'A technician will be assigned shortly and you will get another WhatsApp update with their name.',
    '',
    'Keep this reference handy: ' + ref,
  ].join('\n');
  const supportUrl = supportPageUrl(tenant);
  try {
    const waId = await deliver(session.id, phone, {
      title: 'Ticket Received',
      body,
      footer: `${businessName(tenant)} • Support`,
      buttons: [{ type: 'cta_url', text: 'Support', url: supportUrl }],
      fallback: `${body}\n\nSupport: ${supportUrl}`,
    });
    await markNotificationSent(ticket.id, 'customer_confirm');
    await run(`UPDATE tickets SET confirmed_at = ? WHERE id = ?`, [nowIso(), ticket.id]);
    await recordTicketEvent({ tenantId: tenant.id, ticketId: ticket.id, type: 'customer_confirmed', message: 'WhatsApp confirmation sent to customer.' });
    return { sent: true, waId };
  } catch (error) {
    if (!skipRetryLog) {
      await logFailedTicketNotification({ tenantId: tenant.id, ticketId: ticket.id, kind: 'customer_confirm', error: error.message });
    }
    return { sent: false, reason: error.message };
  }
}

/* ------------------------- Assignment notifications ----------------------- */

/**
 * Called when a ticket is assigned or claimed. Notifies the technician (with
 * their no-login link), the customer (with the technician's name) and the group
 * (with who assigned, when and the response duration).
 */
export async function notifyTicketAssigned({ tenant, ticket, technician, actor, slaMinutes, dueAt, tokenUrl }) {
  const ref = ticketRef(ticket);
  const session = await onlineSessionFor(tenant);
  const groupJid = String(tenant?.support_group_jid || '').trim();
  const results = { technician: false, customer: false, group: false };
  const name = technicianName(technician);
  const reveal = Number(tenant.ticket_reveal_technician) !== 0;
  const assigneeText = reveal ? name : 'our support team';
  const slaText = dueAt
    ? `Expected response by *${formatWhen(dueAt, tenant.timezone)}*${slaMinutes ? ` (within ${formatDuration(slaMinutes)})` : ''}.`
    : '';

  // 1. Technician gets the full customer message + no-login update link.
  const techPhone = normalizePhone(technician?.whatsapp_phone);
  if (session && techPhone) {
    const customerPhone = normalizePhone(ticket.customer_phone);
    const body = [
      `*TICKET ASSIGNED TO YOU* ${ref}`,
      '',
      `Hi ${name}, you have been assigned a support ticket from ${businessName(tenant)}.`,
      '',
      `Customer: ${ticket.customer_name || '—'}${customerPhone ? ` · ${displayPhone(customerPhone)}` : ''}`,
      `Subject: ${ticket.subject}`,
      `Category: ${ticket.category || 'general'} · Priority: ${ticket.priority || 'normal'}`,
      `Message: ${trim(ticket.message, 650)}`,
      slaText,
      '',
      'Open the link below to reply to the customer or mark progress / resolved — no login needed.',
    ]
      .filter(Boolean)
      .join('\n');
    const buttons = [];
    if (tokenUrl) buttons.push({ type: 'cta_url', text: 'Open Ticket', url: tokenUrl });
    else buttons.push({ type: 'cta_url', text: 'View Ticket', url: `${config.publicUrl}/dashboard/tickets/${ref}` });
    if (customerPhone) buttons.push({ type: 'cta_copy', text: 'Copy Phone', code: customerPhone });
    const fallback = [
      body,
      '',
      tokenUrl ? `Open ticket (no login): ${tokenUrl}` : `View ticket: ${config.publicUrl}/dashboard/tickets/${ref}`,
      customerPhone ? `Customer phone: ${customerPhone}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    const waId = await deliver(session.id, techPhone, {
      title: 'Ticket Assigned',
      body,
      footer: `${businessName(tenant)} • Support`,
      buttons,
      fallback,
    });
    results.technician = true;
    await recordTicketEvent({ tenantId: tenant.id, ticketId: ticket.id, type: 'technician_notified', actor: actor || 'system', message: `Assignment sent to ${name} on WhatsApp.` });
    void waId;
  }

  // 2. Customer gets their copy naming the technician.
  const customerPhone = normalizePhone(ticket.customer_phone);
  if (session && customerPhone) {
    const supportUrl = supportPageUrl(tenant);
    const body = [
      `*SUPPORT TICKET UPDATE* ${ref}`,
      '',
      `Hello ${ticket.customer_name || 'there'},`,
      '',
      `We have received your ticket “${trim(ticket.subject, 120)}” and assigned it to ${assigneeText}.`,
      slaText,
      '',
      'Reply on this WhatsApp chat any time to add more details.',
    ]
      .filter(Boolean)
      .join('\n');
    await deliver(session.id, customerPhone, {
      title: 'Ticket Assigned',
      body,
      footer: `${businessName(tenant)} • Support`,
      buttons: [{ type: 'cta_url', text: 'Support', url: supportUrl }],
      fallback: `${body}\n\nSupport: ${supportUrl}`,
    });
    results.customer = true;
    await recordTicketEvent({ tenantId: tenant.id, ticketId: ticket.id, type: 'customer_notified', message: `Customer informed of assignment to ${assigneeText}.` });
  }

  // 3. Group gets the audit-style update.
  if (session && isGroupJid(groupJid) && Number(tenant.group_assign_notify) !== 0) {
    const links = groupLinks(ref, ticket.customer_phone || '', { claim: false });
    const body = [
      `*TICKET ASSIGNED* ${ref}`,
      '',
      `Technician: ${name}${technician?.whatsapp_phone ? ` · ${displayPhone(technician.whatsapp_phone)}` : ''}`,
      `Assigned by: ${actor || 'dashboard'} at ${formatWhen(new Date().toISOString(), tenant.timezone)}`,
      dueAt
        ? `Target response: ${formatWhen(dueAt, tenant.timezone)}${slaMinutes ? ` (${formatDuration(slaMinutes)})` : ''}`
        : '',
      `Customer: ${ticket.customer_name || '—'}${ticket.customer_phone ? ` · ${displayPhone(ticket.customer_phone)}` : ''}`,
      `Subject: ${ticket.subject}`,
      `Status: ${ticket.status || 'new'}`,
    ]
      .filter(Boolean)
      .join('\n');
    const waId = await deliver(session.id, groupJid, {
      title: 'Ticket Assigned',
      body,
      footer: `${businessName(tenant)} • Support`,
      buttons: links.buttons,
      fallback: withLinks(body, links, ticket.customer_phone || ''),
    });
    results.group = true;
    await recordTicketEvent({ tenantId: tenant.id, ticketId: ticket.id, type: 'group_assignment_notified', actor: actor || 'system', message: `Group updated with assignment to ${name}.` });
    void waId;
  }

  await audit(tenant.id, actor || 'system', 'ticket.assigned', {
    ticket_id: ticket.id, ref, technician: technician?.id || null, technician_name: name,
    sla_minutes: slaMinutes || null, sla_due_at: dueAt || null, ...results,
  });
  return results;
}

/* ----------------------- Reminders, SLA and resolution -------------------- */

/** Periodic "please update this ticket" WhatsApp reminder with a fresh link. */
export async function notifyTechnicianReminder({ tenant, ticket, technician, tokenUrl, count }) {
  const session = await onlineSessionFor(tenant);
  const phone = normalizePhone(technician?.whatsapp_phone);
  if (!session || !phone || !tokenUrl) return { sent: false };
  const ref = ticketRef(ticket);
  const body = [
    `*TICKET REMINDER (${count || 1})* ${ref}`,
    '',
    `Hi ${technicianName(technician)}, ticket “${trim(ticket.subject, 100)}” for ${ticket.customer_name || 'your customer'} is still open.`,
    ticket.sla_due_at ? `Response target: ${formatWhen(ticket.sla_due_at, tenant.timezone)}.` : '',
    '',
    'Open your ticket link to reply to the customer, mark progress or mark it resolved. You do not need to log in.',
  ]
    .filter(Boolean)
    .join('\n');
  await deliver(session.id, phone, {
    title: 'Open Support Ticket',
    body,
    footer: `${businessName(tenant)} • Support`,
    buttons: [{ type: 'cta_url', text: 'Open Ticket', url: tokenUrl }],
    fallback: `${body}\n\nOpen ticket: ${tokenUrl}`,
  });
  await recordTicketEvent({ tenantId: tenant.id, ticketId: ticket.id, type: 'technician_reminder', actor: 'system', message: `Reminder #${count || 1} sent to ${technicianName(technician)}.` });
  return { sent: true };
}

/** Nudges the group when an assigned ticket passes its SLA target. */
export async function notifySlaOverdue({ tenant, ticket, technician }) {
  const session = await onlineSessionFor(tenant);
  const groupJid = String(tenant?.support_group_jid || '').trim();
  if (!session || !isGroupJid(groupJid) || Number(tenant.group_assign_notify) === 0) return { sent: false };
  const ref = ticketRef(ticket);
  const links = groupLinks(ref, ticket.customer_phone || '', { claim: false });
  const body = [
    `*SLA OVERDUE* ${ref}`,
    '',
    `Assigned to: ${technicianName(technician)}`,
    `Target was: ${formatWhen(ticket.sla_due_at, tenant.timezone)}`,
    `Subject: ${ticket.subject}`,
    `Status: ${ticket.status || 'new'}`,
    '',
    'Please follow up or reassign to another technician.',
  ].join('\n');
  await deliver(session.id, groupJid, {
    title: 'SLA Overdue',
    body,
    footer: `${businessName(tenant)} • Support`,
    buttons: links.buttons,
    fallback: withLinks(body, links, ticket.customer_phone || ''),
  });
  await run(`UPDATE tickets SET sla_nudged_at = ? WHERE id = ?`, [nowIso(), ticket.id]);
  await recordTicketEvent({ tenantId: tenant.id, ticketId: ticket.id, type: 'sla_overdue', actor: 'system', message: 'SLA overdue nudge posted to WhatsApp group.' });
  return { sent: true };
}

/** Sends a technician/admin reply to the customer and updates the group. */
export async function notifyTicketReply({ tenant, ticket, text, actor, technician }) {
  const session = await onlineSessionFor(tenant);
  const phone = normalizePhone(ticket.customer_phone);
  const clean = String(text || '').trim().slice(0, 2000);
  if (!session || !phone || !clean) return { sent: false };
  const ref = ticketRef(ticket);
  const greeting = ticket.customer_name ? `Hi ${ticket.customer_name}, ` : 'Hello, ';
  const customerText = `${greeting}about your ticket “${ticket.subject}” (${ref}):\n\n${clean}\n\n— ${technicianName(technician) === 'our technician' ? businessName(tenant) : technicianName(technician)}`;
  const waId = await manager.sendText(session.id, phone, customerText);
  await recordTicketEvent({ tenantId: tenant.id, ticketId: ticket.id, type: 'reply_out', actor: actor || 'system', message: clean });

  const groupJid = String(tenant?.support_group_jid || '').trim();
  if (isGroupJid(groupJid) && Number(tenant.group_assign_notify) !== 0) {
    const links = groupLinks(ref, ticket.customer_phone || '', { claim: false });
    const body = [
      `*TICKET REPLY SENT* ${ref}`,
      `By: ${actor || technicianName(technician)}`,
      `To: ${ticket.customer_name || 'Customer'}`,
      `Message: ${trim(clean, 450)}`,
    ].join('\n');
    await deliver(session.id, groupJid, {
      title: 'Ticket Reply Sent',
      body,
      footer: `${businessName(tenant)} • Support`,
      buttons: links.buttons,
      fallback: withLinks(body, links, ticket.customer_phone || ''),
    }).catch((error) => console.warn('[tickets] group reply update failed:', error.message));
    await recordTicketEvent({ tenantId: tenant.id, ticketId: ticket.id, type: 'group_reply_notified', actor: actor || 'system', message: 'Group updated with customer reply.' });
  }
  return { sent: true, waId };
}

/** customer replied on WhatsApp -> timeline + technician/group heads-up. */
export async function notifyCustomerInbound({ tenant, ticket, text, tokenUrl }) {
  const ref = ticketRef(ticket);
  const clean = String(text || '').trim().slice(0, 2000);
  await recordTicketEvent({ tenantId: tenant.id, ticketId: ticket.id, type: 'reply_in', actor: ticket.customer_name || ticket.customer_phone || 'customer', message: clean });

  const session = await onlineSessionFor(tenant);
  if (!session) return { sent: false };
  const technician = ticket.assigned_technician_id
    ? await one(`SELECT * FROM technicians WHERE id = ? AND tenant_id = ?`, [ticket.assigned_technician_id, tenant.id])
    : null;
  const techPhone = normalizePhone(technician?.whatsapp_phone);
  if (techPhone && tokenUrl) {
    const body = [
      `*CUSTOMER REPLIED* ${ref}`,
      '',
      `${ticket.customer_name || 'Customer'}: ${trim(clean, 500)}`,
      '',
      'Open your ticket link to reply or mark progress (no login needed).',
    ].join('\n');
    await deliver(session.id, techPhone, {
      title: 'Customer Replied',
      body,
      footer: `${businessName(tenant)} • Support`,
      buttons: [{ type: 'cta_url', text: 'Open Ticket', url: tokenUrl }],
      fallback: `${body}\n\nOpen ticket: ${tokenUrl}`,
    }).catch(() => {});
  }
  const groupJid = String(tenant?.support_group_jid || '').trim();
  if (isGroupJid(groupJid) && Number(tenant.group_assign_notify) !== 0) {
    const links = groupLinks(ref, ticket.customer_phone || '', { claim: false });
    const body = `*CUSTOMER REPLY* ${ref}\n${ticket.customer_name || 'Customer'}: ${trim(clean, 400)}`;
    await deliver(session.id, groupJid, {
      title: 'Customer Reply',
      body,
      footer: `${businessName(tenant)} • Support`,
      buttons: links.buttons,
      fallback: withLinks(body, links, ticket.customer_phone || ''),
    }).catch(() => {});
  }
  return { sent: true };
}

/** Status/progress change posted to the customer and group. */
export async function notifyStatusChange({ tenant, ticket, status, actor, technician, csatUrl }) {
  const session = await onlineSessionFor(tenant);
  if (!session) return { sent: false };
  const ref = ticketRef(ticket);
  const customerPhone = normalizePhone(ticket.customer_phone);
  const labels = {
    in_progress: 'We are now working on your ticket.',
    resolved: 'Your ticket has been marked as resolved.',
    closed: 'Your ticket has been closed.',
    open: 'Your ticket has been reopened.',
    new: 'Your ticket has been received.',
  };
  const line = labels[status] || `Ticket status is now ${status.replace('_', ' ')}.`;
  const reveal = Number(tenant.ticket_reveal_technician) !== 0;
  const who = reveal && technician ? ` by ${technicianName(technician)}` : '';

  if (customerPhone) {
    const body = [
      `*TICKET UPDATE* ${ref}`,
      '',
      `Hi ${ticket.customer_name || 'there'}, ${line}${who}`,
      status === 'resolved' || status === 'closed'
        ? 'Thank you for contacting us. Let us know if you need anything else.'
        : '',
    ]
      .filter(Boolean)
      .join('\n');
    const buttons = [];
    if ((status === 'resolved' || status === 'closed') && csatUrl) {
      buttons.push({ type: 'cta_url', text: '👍 Good', url: `${csatUrl}?rating=good` });
      buttons.push({ type: 'cta_url', text: '👎 Needs work', url: `${csatUrl}?rating=bad` });
    } else {
      buttons.push({ type: 'cta_url', text: 'Support', url: supportPageUrl(tenant) });
    }
    await deliver(session.id, customerPhone, {
      title: 'Ticket Update',
      body,
      footer: `${businessName(tenant)} • Support`,
      buttons,
      fallback: `${body}\n\n${buttons.map((b) => `${b.text}: ${b.url}`).join('\n')}`,
    });
  }

  const groupJid = String(tenant?.support_group_jid || '').trim();
  if (isGroupJid(groupJid) && Number(tenant.group_assign_notify) !== 0) {
    const links = groupLinks(ref, ticket.customer_phone || '', { claim: false });
    const body = `*TICKET ${status.replace('_', ' ').toUpperCase()}* ${ref}\nBy: ${actor || technicianName(technician)}\nTechnician: ${technicianName(technician)}\nCustomer: ${ticket.customer_name || '—'}`;
    await deliver(session.id, groupJid, {
      title: 'Ticket Status Update',
      body,
      footer: `${businessName(tenant)} • Support`,
      buttons: links.buttons,
      fallback: withLinks(body, links, ticket.customer_phone || ''),
    }).catch(() => {});
  }
  return { sent: true };
}
