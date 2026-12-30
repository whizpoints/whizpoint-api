import { config } from '../config.js';
import { all, audit } from '../db.js';
import { displayPhone, isGroupJid, normalizePhone } from '../phone.js';
import { supportPageUrl } from '../messages/render.js';
import { manager } from '../wa/manager.js';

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

export function technicianName(user) {
  if (!user) return 'our technician';
  return String(user.full_name || user.email || '').split('@')[0].trim() || 'our technician';
}

function ticketLinks(ref, phone) {
  const view = `${config.publicUrl}/dashboard/tickets?ref=${encodeURIComponent(ref)}`;
  const assign = `${view}&assign=1`;
  const buttons = [
    { type: 'cta_url', text: 'View Ticket', url: view },
    { type: 'cta_url', text: 'Assign Technician', url: assign },
  ];
  // WhatsApp requires URL buttons before copy buttons; max 3 buttons total.
  if (phone) buttons.push({ type: 'cta_copy', text: 'Copy Phone', code: phone });
  return { view, assign, buttons };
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

function businessName(tenant) {
  return tenant?.business_name || tenant?.businessName || tenant?.name || 'Whizpoint';
}

/**
 * Called when a customer submits the public support page. Announces the new
 * ticket in the tenant's selected WhatsApp group with the sender, a brief and
 * View Ticket / Assign Technician / Copy Phone actions.
 */
export async function notifyGroupNewTicket({ tenant, ticket }) {
  const groupJid = String(tenant?.support_group_jid || '').trim();
  if (!isGroupJid(groupJid) || Number(tenant.group_ticket_notify) === 0) {
    return { sent: false, reason: 'no_group' };
  }
  const session = await onlineSessionFor(tenant);
  if (!session) return { sent: false, reason: 'session_offline' };

  const ref = ticketRef(ticket);
  const link = ticketLinks(ref, ticket.customer_phone || '');
  const message = String(ticket.message || '').replace(/\s+/g, ' ').trim();
  const brief = message.length > 240 ? `${message.slice(0, 237)}…` : message;
  const body = [
    `*NEW SUPPORT TICKET* ${ref}`,
    '',
    `From: ${ticket.customer_name || 'Customer'}${ticket.customer_phone ? ` · ${displayPhone(ticket.customer_phone)}` : ''}`,
    `Category: ${ticket.category || 'general'} · Priority: ${ticket.priority || 'normal'}`,
    `Subject: ${ticket.subject}`,
    `Brief: ${brief}`,
    `Opened: ${formatWhen(ticket.created_at, tenant.timezone)}`,
  ].join('\n');
  const fallback = [
    body,
    '',
    `View ticket: ${link.view}`,
    `Assign technician: ${link.assign}`,
    ticket.customer_phone ? `Customer phone: ${ticket.customer_phone}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const waId = await deliver(session.id, groupJid, {
    title: 'New Support Ticket',
    body,
    footer: `${businessName(tenant)} • Support`,
    buttons: link.buttons,
    fallback,
  });
  await audit(tenant.id, 'system', 'ticket.group_notified', {
    ticket_id: ticket.id,
    ref,
    group_jid: groupJid,
    wa_message_id: waId,
  });
  return { sent: true, waId };
}

/**
 * Called when a ticket is newly assigned to a technician. Replies to the
 * customer on WhatsApp, and reports the technician + SLA deadline to the group.
 */
export async function notifyTicketAssigned({ tenant, ticket, assignee, actor, slaMinutes, dueAt }) {
  const ref = ticketRef(ticket);
  const session = await onlineSessionFor(tenant);
  const results = { customer: false, group: false };
  const name = technicianName(assignee);
  const reveal = Number(tenant.ticket_reveal_technician) !== 0;
  const assigneeText = reveal ? name : 'our support team';
  const slaText = dueAt
    ? `Expected response by *${formatWhen(dueAt, tenant.timezone)}*${slaMinutes ? ` (within ${formatDuration(slaMinutes)})` : ''}.`
    : '';

  const customerPhone = normalizePhone(ticket.customer_phone);
  if (session && customerPhone) {
    const supportUrl = supportPageUrl(tenant);
    const body = [
      `*SUPPORT TICKET UPDATE* ${ref}`,
      '',
      `Hello ${ticket.customer_name || 'there'},`,
      '',
      `We have received your ticket “${ticket.subject}” and assigned it to ${assigneeText}.`,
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
  }

  const groupJid = String(tenant?.support_group_jid || '').trim();
  if (session && isGroupJid(groupJid) && Number(tenant.group_assign_notify) !== 0) {
    const link = ticketLinks(ref, ticket.customer_phone || '');
    const body = [
      `*TICKET ASSIGNED* ${ref}`,
      '',
      `Technician: ${name}${assignee?.email ? ` (${assignee.email})` : ''}`,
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
    const fallback = [
      body,
      '',
      `View ticket: ${link.view}`,
      `Assign technician: ${link.assign}`,
      ticket.customer_phone ? `Customer phone: ${ticket.customer_phone}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    await deliver(session.id, groupJid, {
      title: 'Ticket Assigned',
      body,
      footer: `${businessName(tenant)} • Support`,
      buttons: link.buttons,
      fallback,
    });
    results.group = true;
  }

  await audit(tenant.id, actor || 'system', 'ticket.assigned', {
    ticket_id: ticket.id,
    ref,
    assignee: assignee?.email || null,
    sla_minutes: slaMinutes || null,
    sla_due_at: dueAt || null,
    ...results,
  });
  return results;
}
