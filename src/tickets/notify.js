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

const RULE = '────────────────────';

function labelCase(value) {
  const s = String(value || '').replace(/_/g, ' ').trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
}

/** Announces a new ticket in the tenant's selected WhatsApp group (neat & compact). */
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
  const brief = trim(ticket.message, 320);
  const body = [
    '*New Support Ticket*',
    `*Reference:* ${ref}`,
    RULE,
    '',
    `*Customer:* ${ticket.customer_name || 'Customer'}`,
    ticket.customer_phone ? `*Phone:* ${displayPhone(ticket.customer_phone)}` : '',
    `*Category:* ${labelCase(ticket.category || 'general')}`,
    `*Subject:* ${ticket.subject}`,
    '',
    '*Message*',
    brief,
    '',
    RULE,
    `Opened ${formatWhen(ticket.created_at, tenant.timezone)}`,
  ]
    .filter((line) => line !== undefined && line !== null)
    .join('\n')
    .replace(/\n{3,}/g, '\n\n');
  const fallback = withLinks(body, links, ticket.customer_phone || '', `Assign: ${links.assign}\nClaim ticket: ${links.claimUrl}`);

  try {
    const waId = await deliver(session.id, groupJid, {
      title: `New Ticket - ${ref}`,
      body,
      footer: `${businessName(tenant)} Support`,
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
export async function notifyCustomerTicketReceived({ tenant, ticket, customerUrl = '', skipRetryLog = false }) {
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
  const link = customerUrl || supportPageUrl(tenant);
  const body = [
    '*Ticket Received*',
    `*Reference:* ${ref}`,
    RULE,
    '',
    `Hello ${ticket.customer_name || 'there'},`,
    '',
    `Thank you for contacting *${businessName(tenant)}*. We have received your request regarding *${trim(ticket.subject, 120)}*.`,
    '',
    'A technician will be assigned shortly and we will send you an update right here.',
    '',
    RULE,
    customerUrl
      ? 'Tap *Track & Reply* below to follow progress or add more details.'
      : 'Our support team will reach out to you shortly.',
  ].join('\n');
  try {
    const waId = await deliver(session.id, phone, {
      title: `Ticket Received - ${ref}`,
      body,
      footer: `${businessName(tenant)} Support`,
      buttons: [{ type: 'cta_url', text: customerUrl ? 'Track & Reply' : 'Support', url: link }],
      fallback: `${body}\n\n${customerUrl ? 'Track & Reply' : 'Support'}: ${link}`,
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
 * Called when a ticket is assigned or claimed. Notifies:
 *  1. Technician (private no-login link + full message)
 *  2. Customer (technician name + Track & Reply link)
 *  3. Group (single concise assignment summary)
 */
export async function notifyTicketAssigned({ tenant, ticket, technician, actor, slaMinutes, dueAt, tokenUrl, customerUrl = '' }) {
  const ref = ticketRef(ticket);
  const session = await onlineSessionFor(tenant);
  const groupJid = String(tenant?.support_group_jid || '').trim();
  const results = { technician: false, customer: false, group: false };
  const name = technicianName(technician);
  const reveal = Number(tenant.ticket_reveal_technician) !== 0;
  const assigneeText = reveal ? `*${name}*` : 'our support team';
  const targetLine = dueAt
    ? `${formatWhen(dueAt, tenant.timezone)}${slaMinutes ? ` (${formatDuration(slaMinutes)})` : ''}`
    : '';

  // 1. Technician gets the full customer message + private update link.
  const techPhone = normalizePhone(technician?.whatsapp_phone);
  if (session && techPhone) {
    const customerPhone = normalizePhone(ticket.customer_phone);
    const techBody = [
      '*Ticket Assigned to You*',
      `*Reference:* ${ref}`,
      RULE,
      '',
      [
        `*Customer:* ${ticket.customer_name || 'Customer'}`,
        customerPhone ? `*Phone:* ${displayPhone(customerPhone)}` : '',
        `*Category:* ${labelCase(ticket.category || 'general')}`,
        `*Subject:* ${ticket.subject}`,
        targetLine ? `*Respond by:* ${targetLine}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
      '',
      '*Message*',
      trim(ticket.message, 550),
      '',
      RULE,
      'Tap *Open Ticket* to reply or mark resolved. No login required.',
    ].join('\n');
    const buttons = [];
    if (tokenUrl) buttons.push({ type: 'cta_url', text: 'Open Ticket', url: tokenUrl });
    else buttons.push({ type: 'cta_url', text: 'View Ticket', url: `${config.publicUrl}/dashboard/tickets/${ref}` });
    if (customerPhone) buttons.push({ type: 'cta_copy', text: 'Copy Phone', code: customerPhone });
    const fallback = [
      techBody,
      '',
      tokenUrl ? `Open ticket: ${tokenUrl}` : `View ticket: ${config.publicUrl}/dashboard/tickets/${ref}`,
      customerPhone ? `Phone: ${customerPhone}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    await deliver(session.id, techPhone, {
      title: `Assigned - ${ref}`,
      body: techBody,
      footer: `${businessName(tenant)} Support`,
      buttons,
      fallback,
    });
    results.technician = true;
    await recordTicketEvent({ tenantId: tenant.id, ticketId: ticket.id, type: 'technician_notified', actor: actor || 'system', message: `Assignment sent to ${name} on WhatsApp.` });
  }

  // 2. Customer gets technician's name + dedicated Track & Reply link.
  const customerPhone = normalizePhone(ticket.customer_phone);
  if (session && customerPhone) {
    const link = customerUrl || supportPageUrl(tenant);
    const body = [
      '*Ticket Assigned*',
      `*Reference:* ${ref}`,
      RULE,
      '',
      `Hello ${ticket.customer_name || 'there'},`,
      '',
      `Your request has been assigned to ${assigneeText}.`,
      targetLine ? `*Expected response:* ${targetLine}` : '',
      '',
      RULE,
      customerUrl
        ? 'Tap *Track & Reply* below to follow progress or send a reply.'
        : 'We will update you here as soon as there is progress.',
    ].filter((line) => line !== undefined).join('\n').replace(/\n{3,}/g, '\n\n');
    await deliver(session.id, customerPhone, {
      title: `Ticket Assigned - ${ref}`,
      body,
      footer: `${businessName(tenant)} Support`,
      buttons: [{ type: 'cta_url', text: customerUrl ? 'Track & Reply' : 'Support', url: link }],
      fallback: `${body}\n\n${customerUrl ? 'Track & Reply' : 'Support'}: ${link}`,
    });
    results.customer = true;
    await recordTicketEvent({ tenantId: tenant.id, ticketId: ticket.id, type: 'customer_notified', message: `Customer informed of assignment to ${reveal ? name : 'our support team'}.` });
  }

  // 3. Group gets one clean, quiet assignment summary.
  if (session && isGroupJid(groupJid) && Number(tenant.group_assign_notify) !== 0) {
    const links = groupLinks(ref, ticket.customer_phone || '', { claim: false });
    const details = [
      `*Technician:* ${name}`,
      `*Assigned by:* ${actor || 'dashboard'}`,
      targetLine ? `*Target:* ${targetLine}` : '',
      `*Customer:* ${ticket.customer_name || 'Customer'}`,
      `*Subject:* ${ticket.subject}`,
    ]
      .filter(Boolean)
      .join('\n');
    const body = ['*Ticket Assigned*', `*Reference:* ${ref}`, RULE, '', details].join('\n');
    await deliver(session.id, groupJid, {
      title: `Assigned - ${ref}`,
      body,
      footer: `${businessName(tenant)} Support`,
      buttons: links.buttons,
      fallback: withLinks(body, links, ticket.customer_phone || ''),
    });
    results.group = true;
    await recordTicketEvent({ tenantId: tenant.id, ticketId: ticket.id, type: 'group_assignment_notified', actor: actor || 'system', message: `Group updated with assignment to ${name}.` });
  }

  await audit(tenant.id, actor || 'system', 'ticket.assigned', {
    ticket_id: ticket.id, ref, technician: technician?.id || null, technician_name: name,
    sla_minutes: slaMinutes || null, sla_due_at: dueAt || null, ...results,
  });
  return results;
}

/* ----------------------- Reminders, SLA and resolution -------------------- */

/** Quiet WhatsApp reminder reusing the technician's active link. */
export async function notifyTechnicianReminder({ tenant, ticket, technician, tokenUrl, count }) {
  const session = await onlineSessionFor(tenant);
  const phone = normalizePhone(technician?.whatsapp_phone);
  if (!session || !phone || !tokenUrl) return { sent: false };
  const ref = ticketRef(ticket);
  const details = [
    `*Customer:* ${ticket.customer_name || 'Customer'}`,
    `*Subject:* ${ticket.subject}`,
    ticket.sla_due_at ? `*Target:* ${formatWhen(ticket.sla_due_at, tenant.timezone)}` : '',
  ]
    .filter(Boolean)
    .join('\n');
  const body = [
    `*Open Ticket Reminder*`,
    `*Reference:* ${ref}`,
    RULE,
    '',
    details,
    '',
    RULE,
    'This ticket is still open. Tap *Open Ticket* to reply or mark resolved.',
  ].join('\n');
  await deliver(session.id, phone, {
    title: `Reminder - ${ref}`,
    body,
    footer: `${businessName(tenant)} Support`,
    buttons: [{ type: 'cta_url', text: 'Open Ticket', url: tokenUrl }],
    fallback: `${body}\n\nOpen ticket: ${tokenUrl}`,
  });
  await recordTicketEvent({ tenantId: tenant.id, ticketId: ticket.id, type: 'technician_reminder', actor: 'system', message: `Reminder #${count || 1} sent to ${technicianName(technician)}.` });
  return { sent: true };
}

/** Single concise group nudge when an assigned ticket passes its SLA target. */
export async function notifySlaOverdue({ tenant, ticket, technician }) {
  const session = await onlineSessionFor(tenant);
  const groupJid = String(tenant?.support_group_jid || '').trim();
  if (!session || !isGroupJid(groupJid) || Number(tenant.group_assign_notify) === 0) return { sent: false };
  const ref = ticketRef(ticket);
  const links = groupLinks(ref, ticket.customer_phone || '', { claim: false });
  const body = [
    '*SLA Overdue*',
    `*Reference:* ${ref}`,
    RULE,
    '',
    `*Technician:* ${technicianName(technician)}`,
    `*Due was:* ${formatWhen(ticket.sla_due_at, tenant.timezone)}`,
    `*Customer:* ${ticket.customer_name || 'Customer'}`,
    `*Subject:* ${ticket.subject}`,
    '',
    RULE,
    'Please follow up or reassign this ticket.',
  ].join('\n');
  await deliver(session.id, groupJid, {
    title: `SLA Overdue - ${ref}`,
    body,
    footer: `${businessName(tenant)} Support`,
    buttons: links.buttons,
    fallback: withLinks(body, links, ticket.customer_phone || ''),
  });
  await run(`UPDATE tickets SET sla_nudged_at = ? WHERE id = ?`, [nowIso(), ticket.id]);
  await recordTicketEvent({ tenantId: tenant.id, ticketId: ticket.id, type: 'sla_overdue', actor: 'system', message: 'SLA overdue nudge posted to WhatsApp group.' });
  return { sent: true };
}

/**
 * Sends a technician/admin reply directly to the customer (with their Track & Reply link).
 * Does NOT spam the support group — replies are logged in the ticket timeline.
 */
export async function notifyTicketReply({ tenant, ticket, text, actor, technician, customerUrl = '' }) {
  const session = await onlineSessionFor(tenant);
  const phone = normalizePhone(ticket.customer_phone);
  const clean = String(text || '').trim().slice(0, 2000);
  if (!session || !phone || !clean) return { sent: false };
  const ref = ticketRef(ticket);
  const reveal = Number(tenant.ticket_reveal_technician) !== 0;
  const sender = reveal && technicianName(technician) !== 'our technician' ? technicianName(technician) : businessName(tenant);
  const body = [
    '*Support Reply*',
    `*Reference:* ${ref}`,
    RULE,
    '',
    clean,
    '',
    `*From:* ${sender}`,
    '',
    RULE,
    customerUrl
      ? 'Tap *View & Reply* below to continue this conversation.'
      : 'Thank you for your patience.',
  ].join('\n');
  const link = customerUrl || supportPageUrl(tenant);
  const waId = await deliver(session.id, phone, {
    title: `Reply - ${ref}`,
    body,
    footer: `${businessName(tenant)} Support`,
    buttons: [{ type: 'cta_url', text: customerUrl ? 'View & Reply' : 'Support', url: link }],
    fallback: `${body}\n\n${customerUrl ? 'View & Reply' : 'Support'}: ${link}`,
  });
  await recordTicketEvent({ tenantId: tenant.id, ticketId: ticket.id, type: 'reply_out', actor: actor || 'system', message: clean });
  return { sent: true, waId };
}

/** Customer replied via their /c/<token> link -> timeline + assigned technician ping (no group spam). */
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
      '*Customer Reply*',
      `*Reference:* ${ref}`,
      RULE,
      '',
      `*Customer:* ${ticket.customer_name || 'Customer'}`,
      '',
      trim(clean, 450),
      '',
      RULE,
      'Tap *Open Ticket* to respond.',
    ].join('\n');
    await deliver(session.id, techPhone, {
      title: `Customer Reply - ${ref}`,
      body,
      footer: `${businessName(tenant)} Support`,
      buttons: [{ type: 'cta_url', text: 'Open Ticket', url: tokenUrl }],
      fallback: `${body}\n\nOpen ticket: ${tokenUrl}`,
    }).catch(() => {});
  }
  return { sent: true };
}

/**
 * Status/progress change posted to the customer.
 * Group is only pinged on resolution/closure to keep the group calm and readable.
 * Note: Only the CSAT rating buttons use thumbs emojis, per user preference.
 */
export async function notifyStatusChange({ tenant, ticket, status, actor, technician, csatUrl }) {
  const session = await onlineSessionFor(tenant);
  if (!session) return { sent: false };
  const ref = ticketRef(ticket);
  const customerPhone = normalizePhone(ticket.customer_phone);
  const isDone = status === 'resolved' || status === 'closed';
  const labels = {
    in_progress: 'Our team is actively working on your request.',
    resolved: 'Your support request has been resolved.',
    closed: 'Your support ticket has been closed.',
    open: 'Your support ticket has been reopened.',
    new: 'Your support request has been received.',
  };
  const line = labels[status] || `Your ticket status is now ${labelCase(status)}.`;
  const reveal = Number(tenant.ticket_reveal_technician) !== 0;
  const who = reveal && technician ? `\n*Handled by:* ${technicianName(technician)}` : '';

  if (customerPhone) {
    const body = [
      isDone ? '*Ticket Resolved*' : '*Ticket Update*',
      `*Reference:* ${ref}`,
      RULE,
      '',
      `Hello ${ticket.customer_name || 'there'},`,
      '',
      `${line}${who}`,
      isDone ? `\n${RULE}\nHow was our support? Tap below to leave a quick rating and comment.` : '',
    ].join('\n').replace(/\n{3,}/g, '\n\n').trim();
    const buttons = [];
    if (isDone && csatUrl) {
      buttons.push({ type: 'cta_url', text: '👍 Good', url: `${csatUrl}?rating=good` });
      buttons.push({ type: 'cta_url', text: '👎 Needs work', url: `${csatUrl}?rating=bad` });
    } else {
      buttons.push({ type: 'cta_url', text: 'Support', url: supportPageUrl(tenant) });
    }
    await deliver(session.id, customerPhone, {
      title: `Ticket ${isDone ? 'Resolved' : 'Update'} - ${ref}`,
      body,
      footer: `${businessName(tenant)} Support`,
      buttons,
      fallback: `${body}\n\n${buttons.map((b) => `${b.text}: ${b.url}`).join('\n')}`,
    });
  }

  // Keep the group quiet: only announce resolution/closure.
  const groupJid = String(tenant?.support_group_jid || '').trim();
  if (isDone && isGroupJid(groupJid) && Number(tenant.group_assign_notify) !== 0) {
    const links = groupLinks(ref, ticket.customer_phone || '', { claim: false });
    const body = [
      '*Ticket Resolved*',
      `*Reference:* ${ref}`,
      RULE,
      '',
      `*Resolved by:* ${actor || technicianName(technician)}`,
      `*Customer:* ${ticket.customer_name || 'Customer'}`,
      `*Subject:* ${ticket.subject}`,
    ].join('\n');
    await deliver(session.id, groupJid, {
      title: `Resolved - ${ref}`,
      body,
      footer: `${businessName(tenant)} Support`,
      buttons: [links.buttons[0]],
      fallback: withLinks(body, links, ''),
    }).catch(() => {});
  }
  return { sent: true };
}
