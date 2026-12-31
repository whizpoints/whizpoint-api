import { config, APP_NAME, brandAsset } from './config.js';
import { all, one } from './db.js';
import { displayPhone } from './phone.js';

const BREVO_ENDPOINT = 'https://api.brevo.com/v3/smtp/email';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const lastSentAt = new Map();
const alertedSessions = new Set();

export function isEmailConfigured() {
  return Boolean(config.brevo.apiKey && config.brevo.fromEmail);
}

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function parseRecipients(input) {
  const rawList = Array.isArray(input) ? input : String(input || '').split(/[;,]/);
  const seen = new Set();
  const out = [];
  for (const item of rawList) {
    const email = String(item || '').trim().toLowerCase();
    if (!email || !EMAIL_RE.test(email) || seen.has(email)) continue;
    seen.add(email);
    out.push(email);
  }
  return out;
}

function filterRoutable(emails) {
  return emails.filter((email) => !email.endsWith('.local') && !email.endsWith('.invalid'));
}

function emailShell({ title, tone = '#1d4ed8', preheader = '', bodyHtml, actionLabel, actionUrl, footerNote }) {
  const button =
    actionLabel && actionUrl
      ? `<p style="margin:24px 0 8px"><a href="${escapeHtml(actionUrl)}" style="display:inline-block;background:${tone};color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:11px 18px;border-radius:8px">${escapeHtml(actionLabel)}</a></p>`
      : '';
  return `<!doctype html>
<html>
  <body style="margin:0;padding:0;background:#f4f6fb;font-family:system-ui,-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#101828">
    ${preheader ? `<div style="display:none;max-height:0;overflow:hidden">${escapeHtml(preheader)}</div>` : ''}
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:28px 16px">
      <tr>
        <td align="center">
          <table role="presentation" width="560" cellspacing="0" cellpadding="0" style="max-width:560px;width:100%;background:#ffffff;border:1px solid #e4e7ec;border-radius:12px;overflow:hidden">
            <tr>
              <td style="background:${tone};padding:18px 24px;color:#ffffff">
                <img src="${escapeHtml(brandAsset('logo-light.png'))}" alt="${escapeHtml(APP_NAME)}" width="144" height="48" style="display:block;height:44px;width:auto;max-width:100%;border:0" />
                <div style="font-size:20px;font-weight:700;margin-top:12px">${escapeHtml(title)}</div>
              </td>
            </tr>
            <tr>
              <td style="padding:24px;font-size:14px;line-height:1.6;color:#344054">
                ${bodyHtml}
                ${button}
              </td>
            </tr>
            <tr>
              <td style="padding:14px 24px;background:#f9fafb;border-top:1px solid #eaecf0;font-size:12px;color:#667085">
                ${escapeHtml(footerNote || `Sent by ${APP_NAME} (${config.publicUrl})`)}
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

/**
 * Sends a transactional email via Brevo's HTTP API.
 * Never throws: callers can fire-and-forget without crashing workers.
 */
export async function sendEmail({ to, subject, html, text, fromEmail, fromName, tags = [], replyTo }) {
  if (!isEmailConfigured()) {
    return { ok: false, skipped: true, error: 'Brevo email is not configured (BREVO_API_KEY / BREVO_FROM_EMAIL missing).' };
  }

  const recipients = filterRoutable(parseRecipients(to));
  if (!recipients.length) {
    return { ok: false, skipped: true, error: 'No routable recipient email addresses.' };
  }

  const payload = {
    sender: {
      email: fromEmail || config.brevo.fromEmail,
      name: fromName || config.brevo.fromName || APP_NAME,
    },
    to: recipients.map((email) => ({ email })),
    subject: String(subject || `${APP_NAME} notification`).slice(0, 200),
    htmlContent: html || undefined,
    textContent: text || undefined,
  };
  if (Array.isArray(tags) && tags.length) payload.tags = tags;
  if (replyTo && EMAIL_RE.test(replyTo)) payload.replyTo = { email: replyTo };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(BREVO_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'api-key': config.brevo.apiKey,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message = data.message || data.code || `HTTP ${response.status}`;
      console.warn(`[email] Brevo send failed (${response.status}): ${message}`);
      return { ok: false, status: response.status, error: message };
    }
    console.log(`[email] sent "${payload.subject}" to ${recipients.join(', ')} (${data.messageId || 'ok'})`);
    return { ok: true, messageId: data.messageId || null, recipients };
  } catch (error) {
    console.warn(`[email] Brevo request error: ${error.message}`);
    return { ok: false, error: error.message };
  } finally {
    clearTimeout(timer);
  }
}

export async function resolveAlertRecipients(tenantId) {
  const found = [];
  if (tenantId) {
    try {
      const tenant = await one(`SELECT email FROM tenants WHERE id = ?`, [tenantId]);
      if (tenant?.email) found.push(tenant.email);
      const owners = await all(`SELECT email FROM users WHERE tenant_id = ? AND role = 'owner'`, [tenantId]);
      for (const owner of owners) {
        if (owner?.email) found.push(owner.email);
      }
    } catch (error) {
      console.warn('[email] could not load tenant alert recipients:', error.message);
    }
  }
  if (config.alertEmail) {
    found.push(...config.alertEmail.split(/[;,]/));
  }
  return filterRoutable(parseRecipients(found));
}

const SESSION_ALERT_META = {
  disconnected: {
    tone: '#b42318',
    label: 'WhatsApp disconnected',
    heading: 'WhatsApp session is offline',
    actionLabel: 'Open Session Manager',
    path: '/dashboard/session',
    summary: 'Your linked WhatsApp number has been offline longer than the grace window. Outbound messages stay queued until it reconnects.',
  },
  logged_out: {
    tone: '#b42318',
    label: 'WhatsApp logged out (401)',
    heading: 'Action required: re-link WhatsApp',
    actionLabel: 'Re-link WhatsApp',
    path: '/linker',
    summary: 'WhatsApp logged this device out (code 401) and stored credentials were cleared. Re-pair the number in the Session Linker and claim the new session key.',
  },
  conflict: {
    tone: '#b54708',
    label: 'WhatsApp session conflict (440)',
    heading: 'Session replaced by another connection',
    actionLabel: 'Open Session Manager',
    path: '/dashboard/session',
    summary: 'Another worker or process connected with the same WhatsApp credentials (code 440). Reconnects are paused to avoid a conflict loop. Stop the duplicate worker, then click Restart.',
  },
  qr_requested: {
    tone: '#b54708',
    label: 'WhatsApp credentials rejected',
    heading: 'WhatsApp requested a new QR scan',
    actionLabel: 'Re-link WhatsApp',
    path: '/linker',
    summary: 'WhatsApp rejected the stored session credentials and asked for a fresh QR scan. Re-pair this number to resume sending.',
  },
  error: {
    tone: '#b42318',
    label: 'WhatsApp session error',
    heading: 'WhatsApp session encountered an error',
    actionLabel: 'Open Session Manager',
    path: '/dashboard/session',
    summary: 'The WhatsApp worker could not start or maintain this session. Review the error details in your dashboard.',
  },
  recovered: {
    tone: '#067647',
    label: 'WhatsApp back online',
    heading: 'WhatsApp session recovered',
    actionLabel: 'Open Session Manager',
    path: '/dashboard/session',
    summary: 'Your linked WhatsApp session is back online and queued messages are resuming delivery.',
  },
};

export async function sendSessionAlert({ tenantId, sessionId, phone, event, detail = '' }) {
  if (!isEmailConfigured()) return { ok: false, skipped: true };
  const meta = SESSION_ALERT_META[event];
  if (!meta) return { ok: false, skipped: true };

  if (event === 'recovered') {
    if (!alertedSessions.has(sessionId)) return { ok: false, skipped: true };
    alertedSessions.delete(sessionId);
  } else {
    const cooldownMs = Math.max(1, config.alertCooldownMinutes) * 60 * 1000;
    const key = `${sessionId}:${event}`;
    const last = lastSentAt.get(key) || 0;
    if (Date.now() - last < cooldownMs) return { ok: false, skipped: true, error: 'cooldown' };
    lastSentAt.set(key, Date.now());
    alertedSessions.add(sessionId);
  }

  const recipients = await resolveAlertRecipients(tenantId);
  if (!recipients.length) {
    console.warn(`[email] no alert recipient for session ${sessionId} (${event}); set tenant contact email or ALERT_EMAIL`);
    return { ok: false, skipped: true, error: 'no_recipients' };
  }

  let businessName = APP_NAME;
  if (tenantId) {
    const tenant = await one(`SELECT business_name, name FROM tenants WHERE id = ?`, [tenantId]).catch(() => null);
    businessName = tenant?.business_name || tenant?.name || APP_NAME;
  }

  const phoneLabel = phone ? displayPhone(phone) : 'Unknown number';
  const when = new Date().toLocaleString('en-GB', { timeZone: 'Africa/Nairobi' });
  const actionUrl = `${config.publicUrl}${meta.path}`;
  const detailText = detail ? String(detail).slice(0, 600) : '';

  const subject = `[${businessName}] ${meta.label} — ${phoneLabel}`;
  const html = emailShell({
    title: meta.heading,
    tone: meta.tone,
    preheader: `${meta.label} for ${phoneLabel}`,
    actionLabel: meta.actionLabel,
    actionUrl,
    bodyHtml: `
      <p style="margin:0 0 14px">${escapeHtml(meta.summary)}</p>
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f9fafb;border:1px solid #eaecf0;border-radius:8px;margin:12px 0">
        <tr><td style="padding:10px 14px;font-size:13px;border-bottom:1px solid #eaecf0"><strong>Account:</strong> ${escapeHtml(businessName)}</td></tr>
        <tr><td style="padding:10px 14px;font-size:13px;border-bottom:1px solid #eaecf0"><strong>Number:</strong> ${escapeHtml(phoneLabel)}</td></tr>
        <tr><td style="padding:10px 14px;font-size:13px;border-bottom:1px solid #eaecf0"><strong>Session ID:</strong> <span style="font-family:monospace">whizpoint!${escapeHtml(sessionId)}</span></td></tr>
        <tr><td style="padding:10px 14px;font-size:13px${detailText ? ';border-bottom:1px solid #eaecf0' : ''}"><strong>Time (EAT):</strong> ${escapeHtml(when)}</td></tr>
        ${detailText ? `<tr><td style="padding:10px 14px;font-size:13px"><strong>Details:</strong> ${escapeHtml(detailText)}</td></tr>` : ''}
      </table>
    `,
  });

  const text = [
    `${meta.heading}`,
    '',
    meta.summary,
    '',
    `Account: ${businessName}`,
    `Number: ${phoneLabel}`,
    `Session ID: whizpoint!${sessionId}`,
    `Time (EAT): ${when}`,
    detailText ? `Details: ${detailText}` : '',
    '',
    `${meta.actionLabel}: ${actionUrl}`,
  ]
    .filter((line) => line !== undefined)
    .join('\n');

  return sendEmail({
    to: recipients,
    subject,
    html,
    text,
    tags: ['whatsapp-alert', event],
  });
}

export async function sendTicketNotificationEmail({ tenant, ticket, ticketRef }) {
  if (!isEmailConfigured()) return { ok: false, skipped: true };
  const recipients = await resolveAlertRecipients(tenant?.id);
  if (!recipients.length) return { ok: false, skipped: true };

  const businessName = tenant?.business_name || tenant?.businessName || tenant?.name || APP_NAME;
  const actionUrl = `${config.publicUrl}/dashboard/tickets`;
  const subject = `[${businessName}] New support ticket ${ticketRef}: ${ticket.subject}`;

  const html = emailShell({
    title: `New support ticket ${ticketRef}`,
    tone: '#1d4ed8',
    preheader: `${ticket.customer_name}: ${ticket.subject}`,
    actionLabel: 'Open Support Tickets',
    actionUrl,
    bodyHtml: `
      <p style="margin:0 0 12px">A customer submitted a new ticket on your public support page.</p>
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f9fafb;border:1px solid #eaecf0;border-radius:8px;margin:12px 0">
        <tr><td style="padding:10px 14px;font-size:13px;border-bottom:1px solid #eaecf0"><strong>From:</strong> ${escapeHtml(ticket.customer_name)} (${escapeHtml(displayPhone(ticket.customer_phone || ''))})</td></tr>
        ${ticket.customer_email ? `<tr><td style="padding:10px 14px;font-size:13px;border-bottom:1px solid #eaecf0"><strong>Email:</strong> ${escapeHtml(ticket.customer_email)}</td></tr>` : ''}
        <tr><td style="padding:10px 14px;font-size:13px;border-bottom:1px solid #eaecf0"><strong>Category:</strong> ${escapeHtml(ticket.category)}</td></tr>
        <tr><td style="padding:10px 14px;font-size:13px"><strong>Subject:</strong> ${escapeHtml(ticket.subject)}</td></tr>
      </table>
      <p style="margin:12px 0 0;white-space:pre-wrap;background:#f9fafb;padding:12px 14px;border-radius:8px;border:1px solid #eaecf0">${escapeHtml(ticket.message)}</p>
    `,
  });

  const text = [
    `New support ticket ${ticketRef} for ${businessName}`,
    `From: ${ticket.customer_name} (${displayPhone(ticket.customer_phone || '')})`,
    ticket.customer_email ? `Email: ${ticket.customer_email}` : '',
    `Category: ${ticket.category}`,
    `Subject: ${ticket.subject}`,
    '',
    ticket.message,
    '',
    `View ticket: ${actionUrl}`,
  ]
    .filter(Boolean)
    .join('\n');

  return sendEmail({
    to: recipients,
    subject,
    html,
    text,
    replyTo: ticket.customer_email || undefined,
    tags: ['support-ticket'],
  });
}

export async function sendPaymentReceiptEmail({ to, tenant, intent, receiptNumber, amount }) {
  if (!isEmailConfigured()) return { ok: false, skipped: true };
  const businessName = tenant?.business_name || tenant?.businessName || tenant?.name || APP_NAME;
  const amountText = amount != null ? `KES ${Number(amount).toLocaleString('en-KE')}` : '';
  const subject = `Payment Receipt ${receiptNumber} — ${businessName}`;
  const html = emailShell({
    title: 'Payment Received',
    tone: '#067647',
    preheader: `Receipt ${receiptNumber} ${amountText}`,
    bodyHtml: `
      <p style="margin:0 0 12px">Hello ${escapeHtml(intent?.customer_name || 'Customer')},</p>
      <p style="margin:0 0 12px">Thank you for your payment to <strong>${escapeHtml(businessName)}</strong>.</p>
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f9fafb;border:1px solid #eaecf0;border-radius:8px;margin:12px 0">
        <tr><td style="padding:10px 14px;font-size:13px;border-bottom:1px solid #eaecf0"><strong>M-Pesa Receipt:</strong> ${escapeHtml(receiptNumber)}</td></tr>
        ${amountText ? `<tr><td style="padding:10px 14px;font-size:13px;border-bottom:1px solid #eaecf0"><strong>Amount:</strong> ${escapeHtml(amountText)}</td></tr>` : ''}
        ${intent?.invoice_ref ? `<tr><td style="padding:10px 14px;font-size:13px;border-bottom:1px solid #eaecf0"><strong>Invoice:</strong> ${escapeHtml(intent.invoice_ref)}</td></tr>` : ''}
        ${intent?.account_ref ? `<tr><td style="padding:10px 14px;font-size:13px"><strong>Account:</strong> ${escapeHtml(intent.account_ref)}</td></tr>` : ''}
      </table>
    `,
    footerNote: `Receipt sent by ${businessName} via ${APP_NAME}`,
  });

  return sendEmail({
    to,
    subject,
    html,
    text: `Payment received by ${businessName}. Receipt: ${receiptNumber}. ${amountText ? `Amount: ${amountText}.` : ''}`,
    fromEmail: config.brevo.receiptsFromEmail || config.brevo.fromEmail,
    fromName: businessName,
    tags: ['payment-receipt'],
  });
}

export async function sendTestEmail({ to, tenant }) {
  const businessName = tenant?.businessName || tenant?.business_name || tenant?.name || APP_NAME;
  const html = emailShell({
    title: 'Brevo Email Alerts Connected',
    tone: '#067647',
    preheader: 'Test alert email from Whizpoint',
    actionLabel: 'Open Dashboard Settings',
    actionUrl: `${config.publicUrl}/dashboard/settings`,
    bodyHtml: `
      <p style="margin:0 0 12px">Your Brevo email integration for <strong>${escapeHtml(businessName)}</strong> is working.</p>
      <p style="margin:0">You will receive automatic alerts when a WhatsApp session disconnects, logs out (401), hits a conflict (440), or recovers — plus notifications for new support tickets.</p>
    `,
  });
  return sendEmail({
    to,
    subject: `[${businessName}] Test email alert from ${APP_NAME}`,
    html,
    text: `Your Brevo email integration for ${businessName} is working. Disconnection, logout, conflict, recovery, and ticket alerts are enabled.`,
    tags: ['test-email'],
  });
}
