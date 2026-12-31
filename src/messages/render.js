import { config } from '../config.js';
import { MESSAGE_TYPES } from './types.js';

const TITLES = {
  invoice: 'Invoice',
  receipt: 'Payment Received',
  expiry_reminder: 'Renewal Reminder',
  suspended: 'Service Suspended',
  reconnected: 'Service Restored',
  welcome: 'Welcome',
  custom: 'Message',
};

const COPY_LABELS = {
  invoice: 'Copy Reference',
  expiry_reminder: 'Copy Reference',
  suspended: 'Copy Reference',
  receipt: 'Copy Receipt No.',
  welcome: 'Copy Account',
};

export function formatAmount(value) {
  if (value == null || value === '') return '';
  const raw = String(value).trim();
  if (/^\d+(\.\d{1,2})?$/.test(raw)) {
    const number = Number(raw);
    const decimals = raw.includes('.') ? Math.min(2, raw.split('.')[1].length) : 0;
    return `KES ${number.toLocaleString('en-KE', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}`;
  }
  return raw;
}

function text(value) {
  return value == null ? '' : String(value).trim();
}

/** Stable public support-page slug for a tenant: `<business>-<id-suffix>`. */
export function supportSlug(tenant) {
  if (!tenant) return 'support';
  if (tenant.slug) return tenant.slug;
  const name = tenant.businessName || tenant.business_name || tenant.name || 'support';
  const base =
    String(name)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'support';
  const suffix = String(tenant.id || '').replace(/[^a-z0-9]/gi, '').slice(-6).toLowerCase();
  return suffix ? `${base}-${suffix}` : base;
}

export function supportPageUrl(tenant) {
  return `${config.publicUrl}/support/${supportSlug(tenant)}`;
}

export function buildContext(type, data, tenant) {
  const ctx = {};
  for (const [key, value] of Object.entries(data || {})) {
    if (value == null) continue;
    ctx[key] = String(value);
  }
  ctx.business_name = tenant?.businessName || tenant?.business_name || tenant?.name || 'Whizpoint';
  // Support button: an explicit custom link wins; otherwise every tenant gets
  // their own public support/ticket page on this domain.
  ctx.support_url =
    text(data?.support_url) || text(tenant?.support_url) || text(tenant?.supportUrl) || (tenant ? supportPageUrl(tenant) : '');
  ctx.channel_url = text(data?.channel_url) || text(tenant?.channel_url) || text(tenant?.channelUrl) || '';
  ctx.website = text(data?.website) || text(tenant?.website) || '';
  ctx.amount_formatted = formatAmount(data?.amount);
  ctx.title = TITLES[type] || 'Message';
  return ctx;
}

export function applyTemplate(body, ctx) {
  return String(body).replace(/\{\{\s*([a-z0-9_]+)\s*\}\}/gi, (_match, key) => {
    const value = ctx[key.toLowerCase()];
    return value == null ? '' : String(value);
  });
}

export function collectPlaceholders(body) {
  const found = new Set();
  String(body).replace(/\{\{\s*([a-z0-9_]+)\s*\}\}/gi, (match, key) => {
    found.add(key.toLowerCase());
    return match;
  });
  return [...found];
}

const RULE = '────────────────────';

function joinSections(parts) {
  return parts
    .filter((p) => p !== null && p !== undefined)
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function defaultBody(type, ctx) {
  const hello = ctx.customer_name ? `Hello ${ctx.customer_name},` : 'Hello,';
  const amount = ctx.amount_formatted || ctx.amount || '';
  const business = ctx.business_name;
  const website = ctx.website ? String(ctx.website).replace(/^https?:\/\//i, '').replace(/\/+$/, '') : '';

  switch (type) {
    case 'invoice': {
      const details = [
        `*Amount due:* ${amount}`,
        ctx.package ? `*Package:* ${ctx.package}` : null,
        ctx.due_date ? `*Due date:* ${ctx.due_date}` : null,
        ctx.account_ref ? `*Account:* ${ctx.account_ref}` : null,
      ].filter(Boolean);
      return joinSections([
        '*Invoice*',
        ctx.invoice_ref ? `*Reference:* ${ctx.invoice_ref}` : null,
        RULE,
        '',
        hello,
        '',
        `Your invoice from *${business}* is ready.`,
        '',
        details.join('\n'),
        '',
        RULE,
        ctx.pay_link
          ? 'Tap *Pay Now* below to pay securely with M-Pesa.'
          : `Tap *Pay Now* to pay with M-Pesa, or reply *PAY ${ctx.invoice_ref || ''}*.`,
        website ? `*Website:* ${website}` : null,
      ]);
    }
    case 'receipt': {
      const details = [
        `*Amount paid:* ${amount}`,
        ctx.package ? `*Package:* ${ctx.package}` : null,
        ctx.invoice_ref ? `*Invoice:* ${ctx.invoice_ref}` : null,
        ctx.account_ref ? `*Account:* ${ctx.account_ref}` : null,
        ctx.payment_date ? `*Date:* ${ctx.payment_date}` : null,
        ctx.service_status ? `*Service status:* ${ctx.service_status}` : null,
      ].filter(Boolean);
      return joinSections([
        '*Payment Receipt*',
        ctx.receipt_number ? `*Receipt No:* ${ctx.receipt_number}` : null,
        RULE,
        '',
        hello,
        '',
        `Thank you for your payment to *${business}*.`,
        '',
        details.join('\n'),
        '',
        RULE,
        'Please keep this receipt for your records.',
        website ? `*Website:* ${website}` : null,
      ]);
    }
    case 'expiry_reminder': {
      const details = [
        `*Renewal amount:* ${amount}`,
        ctx.invoice_ref ? `*Invoice:* ${ctx.invoice_ref}` : null,
        ctx.account_ref ? `*Account:* ${ctx.account_ref}` : null,
      ].filter(Boolean);
      return joinSections([
        '*Renewal Reminder*',
        RULE,
        '',
        hello,
        '',
        `Your *${ctx.package || 'internet'}* package expires on *${ctx.expiry_date}*.`,
        '',
        details.join('\n'),
        '',
        RULE,
        ctx.pay_link
          ? 'Tap *Pay Now* below to renew and stay connected.'
          : `Tap *Pay Now* to renew, or reply *PAY ${ctx.invoice_ref || ''}*.`,
      ]);
    }
    case 'suspended': {
      const details = [
        amount ? `*Balance due:* ${amount}` : null,
        ctx.invoice_ref ? `*Invoice:* ${ctx.invoice_ref}` : null,
        ctx.account_ref ? `*Account:* ${ctx.account_ref}` : null,
      ].filter(Boolean);
      return joinSections([
        '*Service Suspended*',
        RULE,
        '',
        hello,
        '',
        `Your service has been suspended${ctx.reason ? `: ${ctx.reason}` : '.'}`,
        details.length ? `\n${details.join('\n')}` : null,
        '',
        RULE,
        ctx.invoice_ref
          ? ctx.pay_link
            ? 'Tap *Pay Now* to restore your connection.'
            : `Tap *Pay Now* to restore your connection, or reply *PAY ${ctx.invoice_ref}*.`
          : 'Reply *SUPPORT* and our team will help restore your connection.',
      ]);
    }
    case 'reconnected': {
      const details = [
        ctx.package ? `*Package:* ${ctx.package}` : null,
        ctx.valid_until ? `*Valid until:* ${ctx.valid_until}` : null,
        ctx.invoice_ref ? `*Invoice:* ${ctx.invoice_ref}` : null,
      ].filter(Boolean);
      return joinSections([
        '*Service Restored*',
        RULE,
        '',
        hello,
        '',
        `Your *${business}* connection is active and ready to use.`,
        details.length ? `\n${details.join('\n')}` : null,
        '',
        RULE,
        'Thank you for staying with us.',
      ]);
    }
    case 'welcome': {
      const details = [
        ctx.account_ref ? `*Account:* ${ctx.account_ref}` : null,
        ctx.valid_until ? `*Valid until:* ${ctx.valid_until}` : null,
      ].filter(Boolean);
      return joinSections([
        `*Welcome to ${business}*`,
        RULE,
        '',
        hello,
        '',
        `Your *${ctx.package || 'internet'}* account is now active.`,
        details.length ? `\n${details.join('\n')}` : null,
        '',
        RULE,
        'Reply *SUPPORT* anytime you need assistance.',
      ]);
    }
    case 'custom':
    default:
      return ctx.text || '';
  }
}

function planButtons(type, ctx, messageId) {
  const copyValue = ctx[MESSAGE_TYPES[type]?.copyField] || ctx.account_ref || ctx.receipt_number || '';
  const copyLabel = COPY_LABELS[type] || 'Copy';
  const support = ctx.support_url;
  const channel = ctx.channel_url;

  if (MESSAGE_TYPES[type]?.payment) {
    // CTA-only: WhatsApp drops tappable reply buttons from a linked business
    // account (ack 405). Pay Now opens the secure payment page in one tap; the
    // M-Pesa prompt and receipt still happen in WhatsApp. URL buttons must come
    // before copy buttons or WhatsApp rejects the whole bubble.
    const payUrl = ctx.pay_url;
    const buttons = [{ type: 'cta_url', text: 'Pay Now', url: payUrl }];
    if (support) buttons.push({ type: 'cta_url', text: 'Support', url: support });
    else if (channel) buttons.push({ type: 'cta_url', text: 'View Channel', url: channel });
    // Copying the whole `PAY INV-1234` text means the customer just pastes it
    // into this chat - no typing the reference by hand, no mistakes.
    const paymentRef = ctx.invoice_ref || ctx.account_ref || '';
    if (paymentRef) buttons.push({ type: 'cta_copy', text: 'Copy PAY text', code: `PAY ${paymentRef}` });
    else if (copyValue) buttons.push({ type: 'cta_copy', text: copyLabel, code: copyValue });
    return buttons.slice(0, 3);
  }

  if (type === 'receipt') {
    // WhatsApp rejects native-flow CTA sets whose first button is `cta_copy`
    // (ack 405) on a linked business account. Keep a URL button first and the
    // copy action last so the bubble is accepted.
    const buttons = [];
    if (support) buttons.push({ type: 'cta_url', text: 'Support', url: support });
    if (channel) buttons.push({ type: 'cta_url', text: 'View Channel', url: channel });
    if (copyValue) buttons.push({ type: 'cta_copy', text: copyLabel, code: copyValue });
    return buttons.slice(0, 3);
  }

  const buttons = [];
  if (support) buttons.push({ type: 'cta_url', text: 'Support', url: support });
  if (channel) buttons.push({ type: 'cta_url', text: 'View Channel', url: channel });
  return buttons.slice(0, 3);
}

function buildFallback(type, ctx, buttons) {
  // The body already contains every detail, and the CTA buttons carry the
  // actions. Repeating the reference, amount or support link as text is the
  // clutter customers see above the buttons, so payment and receipt messages
  // rely on the body alone.
  if (MESSAGE_TYPES[type]?.payment || type === 'receipt') return '';

  // Other types only need a text hint when no URL button is available at all
  // (for example a business with no support or channel URL saved).
  if ((buttons || []).some((button) => button.type === 'cta_url')) return '';

  const lines = [];
  const copyValue = ctx[MESSAGE_TYPES[type]?.copyField] || ctx.account_ref || ctx.receipt_number || '';
  const copyLabel = COPY_LABELS[type] || 'Reference';
  if (copyValue) lines.push(`${copyLabel}: ${copyValue}`);
  if (ctx.support_url) lines.push(`Support: ${ctx.support_url}`);
  if (ctx.channel_url) lines.push(`Channel: ${ctx.channel_url}`);

  return [ctx.text || '', lines.filter(Boolean).join('\n')].filter(Boolean).join('\n\n');
}

export function renderMessage({ type, data, tenant, messageId, templateBody }) {
  const ctx = buildContext(type, data, tenant);
  if (MESSAGE_TYPES[type]?.payment) {
    // A client-supplied pay_link wins; otherwise Pay Now opens the secure pay
    // page for this message. The page creates the payment intent on first tap.
    ctx.pay_url = ctx.pay_link || `${config.publicUrl}/s/m/${messageId}`;
  }
  let body = templateBody ? applyTemplate(templateBody, ctx) : defaultBody(type, ctx);
  if (type === 'custom' && !body) body = ctx.text || '';

  const business = ctx.business_name;
  const footerParts = [business];
  if (ctx.support_url) footerParts.push('Support available');
  const footer = footerParts.join(' • ');

  const buttons = planButtons(type, ctx, messageId);
  const fallbackInstructions = buildFallback(type, ctx, buttons);
  const fallback = [body, fallbackInstructions].filter(Boolean).join('\n\n');
  const paymentType = Boolean(MESSAGE_TYPES[type]?.payment);
  const buttonPrompt = paymentType
    ? 'Pay securely with M-Pesa'
    : type === 'receipt'
      ? 'Receipt actions'
      : `${TITLES[type] || 'Message'} options`;

  return {
    title: TITLES[type] || 'Message',
    body,
    footer,
    buttons,
    buttonPrompt,
    fallback,
    copyLabel: COPY_LABELS[type] || null,
    copyValue: ctx[MESSAGE_TYPES[type]?.copyField] || ctx.account_ref || ctx.receipt_number || '',
    context: {
      business_name: business,
      support_url: ctx.support_url,
      channel_url: ctx.channel_url,
      copy_label: COPY_LABELS[type] || null,
    },
  };
}
