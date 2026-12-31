import { getInteractiveResponse } from '@whiskeysockets/baileys';
import { all, one, run, nowIso } from '../db.js';
import { normalizePhone, phoneFromJid } from '../phone.js';
import { enqueueWebhook } from '../webhooks.js';
import { randomId } from '../crypto.js';
import {
  cancelPayment,
  handlePaymentText,
  sendChatNotice,
  startPayFlow,
  useThisNumber,
} from '../payments/flow.js';
import { supportPageUrl } from '../messages/render.js';
import { config } from '../config.js';
import { notifyCustomerInbound } from '../tickets/notify.js';
import { activeTokenForTicket } from '../tickets/tokens.js';

/**
 * Finds the newest open ticket for this customer phone (created from the
 * support page) and threads their WhatsApp reply into it. Returns true when the
 * message was consumed as a ticket reply.
 */
async function handleTicketReplyText({ tenantId, phone, raw }) {
  const ticket = await one(
    `SELECT * FROM tickets
      WHERE tenant_id = ? AND customer_phone = ? AND status NOT IN ('resolved','closed')
      ORDER BY created_at DESC LIMIT 1`,
    [tenantId, phone],
  );
  if (!ticket) return false;
  const tenant = await one(`SELECT * FROM tenants WHERE id = ?`, [tenantId]);
  if (!tenant) return false;
  const tokenRow = await activeTokenForTicket(ticket.id);
  const tokenUrl = tokenRow?.url || '';
  await run(
    `UPDATE tickets SET status = CASE WHEN status = 'new' THEN 'open' ELSE status END, updated_at = ? WHERE id = ?`,
    [nowIso(), ticket.id],
  );
  await notifyCustomerInbound({
    tenant,
    ticket: { ...ticket, customer_phone: phone },
    text: raw,
    tokenUrl,
  }).catch((error) => console.warn('[tickets] inbound relay failed:', error.message));
  return true;
}

const PAYMENT_TYPES = ['invoice', 'expiry_reminder', 'suspended'];
const ACTION_MAP = { pay_now: 'pay_now_clicked', cancel: 'cancel_clicked' };

function unwrapMessage(message) {
  let current = message || {};
  for (let i = 0; i < 5; i += 1) {
    const inner =
      current.ephemeralMessage?.message ||
      current.viewOnceMessage?.message ||
      current.viewOnceMessageV2?.message ||
      current.viewOnceMessageV2Extension?.message ||
      current.documentWithCaptionMessage?.message ||
      current.editedMessage?.message?.protocolMessage?.editedMessage ||
      null;
    if (!inner) break;
    current = inner;
  }
  return current;
}

function extractText(msg) {
  const message = unwrapMessage(msg?.message);
  return (
    message.conversation ||
    message.extendedTextMessage?.text ||
    message.imageMessage?.caption ||
    message.videoMessage?.caption ||
    message.documentMessage?.caption ||
    ''
  );
}

function parseButtonId(id) {
  const match = /^wp:([A-Za-z0-9_-]+):(pay_now|cancel|use|cancelpay)$/.exec(String(id || ''));
  if (!match) return null;
  return { key: match[1], action: match[2] };
}

async function findMessageForPhone(tenantId, phone, reference, paymentOnly) {
  const args = [tenantId, phone];
  let sql = `SELECT * FROM messages WHERE tenant_id = ? AND to_phone = ?`;
  if (paymentOnly) {
    sql += ` AND type IN ('invoice','expiry_reminder','suspended')`;
  }
  sql += ` ORDER BY created_at DESC LIMIT 1`;

  const ref = reference ? String(reference).trim().toLowerCase() : '';
  if (!ref) return one(sql, args);

  // Customers quote the invoice/account reference printed in the message, which
  // lives in the payload - not necessarily the caller's idempotency reference.
  // Match loosely against recent messages, and never fall back to a different
  // invoice when an explicit reference was given.
  const rows = await all(
    `SELECT * FROM messages WHERE tenant_id = ? AND to_phone = ?
       ${paymentOnly ? `AND type IN ('invoice','expiry_reminder','suspended')` : ''}
     ORDER BY created_at DESC LIMIT 100`,
    args,
  );
  for (const row of rows) {
    if (String(row.caller_reference || '').toLowerCase() === ref) return row;
    try {
      const data = JSON.parse(row.payload || '{}').data || {};
      const candidates = [data.invoice_ref, data.account_ref, data.receipt_number];
      if (candidates.some((value) => value && String(value).trim().toLowerCase() === ref)) return row;
    } catch {
      /* keep looking */
    }
  }
  return null;
}

async function recordAction({ message, action, phone, sessionId, tenantId }) {
  const eventName = ACTION_MAP[action];
  if (!eventName || !message) return;

  const recent = await one(
    `SELECT id FROM button_events
      WHERE message_id = ? AND action = ? AND phone = ?
        AND created_at >= ? LIMIT 1`,
    [message.id, action, phone, new Date(Date.now() - 120000).toISOString()],
  );
  if (recent) return;

  let payload = {};
  try {
    payload = JSON.parse(message.payload || '{}');
  } catch {
    payload = {};
  }
  const data = payload.data || {};
  const clickedAt = nowIso();

  await run(
    `INSERT INTO button_events (id, tenant_id, api_key_id, message_id, action, phone, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [`ev_${randomId(8)}`, tenantId, message.api_key_id, message.id, action, phone, clickedAt],
  );

  await enqueueWebhook({
    tenantId,
    apiKeyId: message.api_key_id,
    messageId: message.id,
    event: eventName,
    payload: {
      event: eventName,
      message_id: message.id,
      reference: message.caller_reference,
      type: message.type,
      phone,
      session_id: sessionId,
      data,
      clicked_at: clickedAt,
    },
  });

  console.log(`[wa] ${eventName} for ${message.type} ${message.caller_reference || message.id} from ${phone}`);
}

export async function handleInbound({ sessionId, tenantId, msg }) {
  if (!msg?.message || msg.key?.fromMe) return;
  let remoteJid = String(msg.key?.remoteJid || '');
  // WhatsApp now addresses many DMs by privacy ID (@lid) instead of phone
  // number. Baileys carries the phone-number JID in remoteJidAlt; the manager
  // also resolves LIDs via its signal repository before calling us.
  if (remoteJid.endsWith('@lid')) {
    const alt = String(msg.key?.remoteJidAlt || '');
    if (alt.endsWith('@s.whatsapp.net')) remoteJid = alt;
  }
  // Handle CLAIM TKT-XXXXXXXX inside the configured support group as well.
  if (remoteJid.endsWith('@g.us')) {
    const rawGroup = extractText(msg).trim();
    const claimGroupMatch = /^CLAIM\s+(TKT-[A-Za-z0-9]{8})$/i.exec(rawGroup);
    if (!claimGroupMatch) return;
    const participantJid = String(msg.key?.participantAlt || msg.key?.participant || '');
    const senderPhone = phoneFromJid(participantJid);
    const tenant = await one(`SELECT * FROM tenants WHERE id = ?`, [tenantId]);
    if (!tenant || tenant.support_group_jid !== remoteJid) return;
    const short = claimGroupMatch[1].slice(4).toLowerCase();
    const ticket = await one(
      `SELECT * FROM tickets WHERE tenant_id = ? AND id LIKE ? AND status NOT IN ('resolved','closed')`,
      [tenantId, `${short}%`],
    );
    if (!ticket || ticket.assigned_technician_id) return;
    const tech = senderPhone
      ? await one(
          `SELECT * FROM technicians WHERE tenant_id = ? AND whatsapp_phone = ? AND active = 1`,
          [tenantId, senderPhone],
        )
      : null;
    if (tech) {
      const { assignTicket } = await import('../tickets/service.js');
      await assignTicket({
        tenantId, ticket, technicianId: tech.id, actor: `${tech.name} (WhatsApp group claim)`,
        slaMinutes: ticket.sla_minutes || 60, isClaim: true,
      });
    }
    return;
  }
  if (!remoteJid.endsWith('@s.whatsapp.net')) {
    console.log(`[wa] inbound ignored (non-phone jid): ${remoteJid || '(none)'}`);
    return;
  }
  const phone = phoneFromJid(remoteJid);
  if (!phone) return;

  const interactive = getInteractiveResponse(msg);
  const parsed = interactive?.id ? parseButtonId(interactive.id) : null;

  if (parsed) {
    if (parsed.action === 'use') {
      await useThisNumber({ tenantId, sessionId, fromPhone: phone, token: parsed.key });
      return;
    }
    if (parsed.action === 'cancelpay') {
      await cancelPayment({ tenantId, fromPhone: phone, token: parsed.key });
      return;
    }

    const message = await one(`SELECT * FROM messages WHERE id = ? AND tenant_id = ?`, [parsed.key, tenantId]);
    if (message) {
      await recordAction({ message, action: parsed.action, phone, sessionId, tenantId });
      if (parsed.action === 'pay_now') {
        const tenant = await one(`SELECT * FROM tenants WHERE id = ?`, [tenantId]);
        if (tenant) await startPayFlow({ tenant, sessionId, fromPhone: phone, message });
      }
    }
    return;
  }

  const raw = extractText(msg).trim();
  if (!raw) {
    console.log(
      `[wa] inbound non-text from ${phone}: ${Object.keys(unwrapMessage(msg.message) || {}).join(',') || '(empty)'}`,
    );
    return;
  }
  console.log(`[wa] inbound text from ${phone}: ${raw.slice(0, 80)}`);

  // PAY commands run first. A chat with an "awaiting phone number" payment must
  // not swallow `PAY INV-1234` as if it were a typed phone number.
  const payMatch = /^PAY(?:\s+(.+))?$/i.exec(raw);
  if (payMatch) {
    const reference = payMatch[1] ? payMatch[1].trim() : null;
    // `PAY 07XX XXX XXX` carries the paying number already; `PAY INV-1234`
    // carries the invoice reference. A phone-shaped reference targets the
    // latest payable message and goes straight to the STK push.
    const payerPhone = reference ? normalizePhone(reference) : null;
    const message = await findMessageForPhone(tenantId, phone, payerPhone ? null : reference, true);
    if (message) {
      await recordAction({ message, action: 'pay_now', phone, sessionId, tenantId });
      const tenant = await one(`SELECT * FROM tenants WHERE id = ?`, [tenantId]);
      if (tenant) await startPayFlow({ tenant, sessionId, fromPhone: phone, message, payerPhone });
    } else {
      // Never fail silently: tell the customer what to do next.
      const tenant = await one(`SELECT * FROM tenants WHERE id = ?`, [tenantId]);
      console.log(`[wa] PAY reference not found for ${phone}: ${reference || '(latest)'}`);
      await sendChatNotice({
        sessionId,
        phone,
        title: 'Invoice not found',
        body: reference
          ? `We could not find invoice ${reference} for this number. Check the reference on your invoice and try again, or reply *PAY* alone.`
          : 'We could not find an unpaid invoice for this number. Reply *PAY* with your invoice reference, for example PAY INV-1234.',
        footer: tenant?.business_name || tenant?.businessName || tenant?.name || 'Whizpoint',
      });
    }
    return;
  }

  // `SUPPORT` in chat sends the business's public support/ticket page link.
  if (/^support$/i.test(raw)) {
    const tenant = await one(`SELECT * FROM tenants WHERE id = ?`, [tenantId]);
    const prefilled = `${supportPageUrl(tenant)}?phone=${encodeURIComponent(phone)}`;
    await sendChatNotice({
      sessionId,
      phone,
      title: 'Support',
      body: `Need help? Open your support page to raise a ticket:\n${prefilled}`,
      footer: tenant?.business_name || tenant?.name || 'Whizpoint',
    });
    return;
  }

  // A technician claiming a ticket from the group: "CLAIM TKT-XXXXXXXX".
  const claimMatch = /^CLAIM\s+(TKT-[A-Za-z0-9]{8})$/i.exec(raw);
  if (claimMatch) {
    const short = claimMatch[1].slice(4).toLowerCase();
    const ticket = await one(
      `SELECT * FROM tickets WHERE tenant_id = ? AND id LIKE ? AND status NOT IN ('resolved','closed')`,
      [tenantId, `${short}%`],
    );
    const tenant = await one(`SELECT * FROM tenants WHERE id = ?`, [tenantId]);
    if (ticket && !ticket.assigned_technician_id) {
      const tech = await one(
        `SELECT * FROM technicians WHERE tenant_id = ? AND whatsapp_phone = ? AND active = 1`,
        [tenantId, phone],
      );
      if (tech) {
        const { assignTicket } = await import('../tickets/service.js');
        await assignTicket({
          tenantId, ticket, technicianId: tech.id, actor: `${tech.name} (WhatsApp claim)`,
          slaMinutes: ticket.sla_minutes || 60, isClaim: true,
        });
        await sendChatNotice({
          sessionId, phone,
          title: 'Ticket claimed',
          body: `You have claimed ${claimMatch[1].toUpperCase()}. Check your WhatsApp for your private ticket link to update the customer.`,
          footer: tenant?.business_name || 'Whizpoint',
        });
        return;
      }
      // A technician not in the directory gets the claim page instead.
      await sendChatNotice({
        sessionId, phone,
        title: 'Claim ticket',
        body: `Open this link to claim ${claimMatch[1].toUpperCase()}:\n${config.publicUrl}/claim/${claimMatch[1].toUpperCase()}`,
        footer: tenant?.business_name || 'Whizpoint',
      });
      return;
    }
  }

  // If this chat is in the middle of a payment, a typed phone number starts the
  // STK push and CANCEL closes the flow.
  if (await handlePaymentText({ tenantId, sessionId, fromPhone: phone, text: raw })) return;

  // Any other text from a customer with an open ticket threads into that ticket
  // (technician + group are notified) instead of being silently dropped.
  if (await handleTicketReplyText({ tenantId, phone, raw })) return;

  if (/^CANCEL$/i.test(raw)) {
    const message = await findMessageForPhone(tenantId, phone, null, false);
    if (message) {
      await recordAction({ message, action: 'cancel', phone, sessionId, tenantId });
    }
  }
}

export async function handleReceipts({ tenantId, updates }) {
  for (const update of updates || []) {
    const status = update?.receipt?.receiptTimestamp ? 3 : 2;
    if (status < 2) continue;
    const waId = update?.key?.id;
    if (!waId) continue;
    const message = await one(
      `SELECT * FROM messages WHERE wa_message_id = ? AND tenant_id = ? LIMIT 1`,
      [waId, tenantId],
    );
    if (!message) continue;
    if (message.status === 'sent') {
      await run(`UPDATE messages SET status = 'delivered', updated_at = ? WHERE id = ?`, [nowIso(), message.id]);
      const already = await one(
        `SELECT id FROM webhook_deliveries WHERE message_id = ? AND event = 'delivered' LIMIT 1`,
        [message.id],
      );
      if (!already) {
        await enqueueWebhook({
          tenantId,
          apiKeyId: message.api_key_id,
          messageId: message.id,
          event: 'delivered',
          payload: {
            event: 'delivered',
            message_id: message.id,
            reference: message.caller_reference,
            type: message.type,
            phone: message.to_phone,
            delivered_at: nowIso(),
          },
        });
      }
    }
  }
}
