import fs from 'node:fs';
import { formatAmount } from '../messages/render.js';

const WIDTH = 1080;
const HEIGHT = 1440;
const PAD = 88;

// WhatsApp document/template branding uses the W emblem only (not the wordmark).
let EMBLEM_URI;
function emblemUri() {
  if (!EMBLEM_URI) {
    const file = new URL('../../public/brand/emblem-64.png', import.meta.url);
    EMBLEM_URI = `data:image/png;base64,${fs.readFileSync(file).toString('base64')}`;
  }
  return EMBLEM_URI;
}

const TITLES = {
  invoice: 'INVOICE',
  receipt: 'PAYMENT RECEIPT',
  expiry_reminder: 'RENEWAL NOTICE',
  suspended: 'SUSPENSION NOTICE',
  reconnected: 'SERVICE RESTORED',
  welcome: 'WELCOME',
};

export const IMAGE_TYPES = new Set(['invoice', 'receipt', 'expiry_reminder', 'suspended', 'reconnected', 'welcome']);

function xml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function clean(value) {
  return value == null ? '' : String(value).trim();
}

function safeColor(value, fallback = '#1d4ed8') {
  const raw = clean(value);
  return /^#[0-9a-f]{6}$/i.test(raw) ? raw : fallback;
}

function shade(hex, amount) {
  const value = parseInt(hex.replace('#', ''), 16);
  const channel = (shift) => {
    const base = (value >> shift) & 0xff;
    const next = amount < 0 ? base * (1 + amount) : base + (255 - base) * amount;
    return Math.max(0, Math.min(255, Math.round(next)));
  };
  return `#${[channel(16), channel(8), channel(0)].map((n) => n.toString(16).padStart(2, '0')).join('')}`;
}

function businessOf(tenant) {
  return clean(tenant?.business_name || tenant?.businessName || tenant?.name) || 'Whizpoint';
}

function contactLine(tenant) {
  return [tenant?.website, tenant?.email, tenant?.phone]
    .map(clean)
    .filter(Boolean)
    .join('   ·   ');
}

function shortDate(value) {
  const raw = clean(value);
  if (!raw) return '';
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return raw;
  return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

function wrap(value, maxChars, maxLines = 2) {
  const words = clean(value).split(/\s+/).filter(Boolean);
  const lines = [];
  let current = '';
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (`${current} ${word}`.length <= maxChars) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word;
      if (lines.length === maxLines) break;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  if (lines.length === maxLines && words.length) {
    const joined = lines.join(' ');
    if (joined.length < clean(value).length) {
      lines[maxLines - 1] = `${lines[maxLines - 1].replace(/[.,;:]$/, '')}…`;
    }
  }
  return lines;
}

function rowsFor(type, data) {
  const rows = [];
  const push = (label, value) => {
    const text = clean(value);
    if (text) rows.push([label, text]);
  };
  if (type === 'receipt') {
    push('Receipt number', data.receipt_number);
    push('Amount paid', data.amount ? formatAmount(data.amount) : '');
    push('Payment date', shortDate(data.payment_date));
    push('Invoice', data.invoice_ref);
    push('Account', data.account_ref);
  } else if (type === 'reconnected') {
    push('Package', data.package);
    push('Valid until', shortDate(data.valid_until));
    push('Invoice', data.invoice_ref);
    push('Account', data.account_ref);
  } else if (type === 'welcome') {
    push('Account', data.account_ref);
    push('Package', data.package);
    push('Valid until', shortDate(data.valid_until));
  } else {
    push('Invoice number', data.invoice_ref);
    push('Due date', shortDate(data.due_date));
    push('Expires', shortDate(data.expiry_date));
    push('Account', data.account_ref);
    push('Package', data.package);
  }
  return rows.slice(0, 4);
}

function statusFor(type, data) {
  if (type === 'receipt') return { text: 'PAID', color: '#0a7a4a' };
  if (type === 'suspended') return { text: 'SUSPENDED', color: '#b42318' };
  if (type === 'reconnected') return { text: 'ACTIVE', color: '#0a7a4a' };
  if (type === 'welcome') return { text: 'ACTIVE', color: '#0a7a4a' };
  return { text: 'PAYMENT DUE', color: '#8a5b08' };
}

function amountLabel(type) {
  if (type === 'receipt') return 'AMOUNT PAID';
  if (type === 'suspended') return 'OUTSTANDING';
  if (type === 'reconnected' || type === 'welcome') return 'SERVICE STATUS';
  return 'AMOUNT DUE';
}

function heroValue(type, data) {
  if (type === 'reconnected') return 'Restored';
  if (type === 'welcome') return 'Welcome';
  return clean(data.amount) ? formatAmount(data.amount) : '—';
}

function totalLabel(type) {
  if (type === 'receipt') return 'TOTAL PAID';
  if (type === 'suspended') return 'TOTAL OUTSTANDING';
  if (type === 'reconnected' || type === 'welcome') return 'ACCOUNT STATUS';
  return 'TOTAL DUE';
}

function totalValue(type, data) {
  if (type === 'reconnected') return 'Active';
  if (type === 'welcome') return 'Active';
  return clean(data.amount) ? formatAmount(data.amount) : '—';
}

function totalSub(type) {
  if (type === 'receipt') return 'Payment received and applied to the account';
  if (type === 'reconnected') return 'Your connection has been restored';
  if (type === 'welcome') return 'Your account is ready to use';
  if (type === 'suspended') return 'Settle this balance to restore service';
  return 'Pay securely with M-Pesa from this chat';
}

function noteFor(type) {
  if (type === 'receipt') return 'Thank you for your payment. This receipt confirms that your account has been credited.';
  if (type === 'suspended') return 'Your service is currently suspended. Settle the outstanding balance to restore your connection immediately.';
  if (type === 'reconnected') return 'Your service has been restored and is ready to use. Thank you for staying with us.';
  if (type === 'expiry_reminder') return 'Please renew before the expiry date to avoid any interruption to your service.';
  if (type === 'invoice') return 'Tap Pay Now in WhatsApp to pay instantly with M-Pesa. Your receipt will arrive in the same chat.';
  return 'Thank you for choosing us. We are glad to have you on board.';
}

function cardSvg({ tenant, type, data }) {
  const accent = safeColor(tenant?.accent_color || tenant?.accentColor, '#1d4ed8');
  const accentDark = shade(accent, -0.35);
  const ink = '#0e1b3a';
  const muted = '#6b7a99';
  const line = '#e3e8f2';
  const panel = '#f6f8fd';
  const business = businessOf(tenant);
  const contacts = contactLine(tenant);
  const status = statusFor(type, data);
  const rows = rowsFor(type, data);
  const customer = clean(data.customer_name);
  const account = clean(data.account_ref);

  let y = 452;
  let billedBlock = '';
  if (customer || account) {
    billedBlock += `<text x="${PAD}" y="${y}" font-size="15" font-weight="700" letter-spacing="2.5" fill="${muted}">BILLED TO</text>`;
    if (customer) {
      billedBlock += `<text x="${PAD}" y="${y + 44}" font-size="32" font-weight="700" fill="${ink}">${xml(wrap(customer, 34, 1)[0] || customer)}</text>`;
    }
    if (account) {
      billedBlock += `<text x="${PAD}" y="${y + 78}" font-size="19" fill="${muted}">Account ${xml(account)}</text>`;
    }
    y += customer ? 112 : 74;
  }

  const panelTop = y;
  const panelHeight = 26 + rows.length * 52 + 16;
  let details = `<rect x="${PAD}" y="${panelTop}" width="${WIDTH - PAD * 2}" height="${panelHeight}" rx="24" fill="${panel}"/>`;
  rows.forEach(([label, value], index) => {
    const rowY = panelTop + 40 + index * 52;
    details += `<text x="${PAD + 30}" y="${rowY}" font-size="19" fill="${muted}">${xml(label)}</text>`;
    details += `<text x="${WIDTH - PAD - 30}" y="${rowY}" font-size="20" font-weight="700" text-anchor="end" fill="${ink}">${xml(wrap(value, 38, 1)[0] || value)}</text>`;
    if (index < rows.length - 1) {
      details += `<line x1="${PAD + 30}" y1="${rowY + 18}" x2="${WIDTH - PAD - 30}" y2="${rowY + 18}" stroke="${line}" stroke-width="1"/>`;
    }
  });

  const totalTop = panelTop + panelHeight + 34;
  const totalHeight = 148;
  const totalPanel = `
    <rect x="${PAD}" y="${totalTop}" width="${WIDTH - PAD * 2}" height="${totalHeight}" rx="26" fill="${accent}" fill-opacity="0.07" stroke="${accent}" stroke-opacity="0.16" stroke-width="1.5"/>
    <rect x="${PAD}" y="${totalTop}" width="8" height="${totalHeight}" rx="4" fill="${accent}"/>
    <text x="${PAD + 36}" y="${totalTop + 52}" font-size="16" font-weight="700" letter-spacing="2.2" fill="${accent}">${xml(totalLabel(type))}</text>
    <text x="${PAD + 36}" y="${totalTop + 92}" font-size="19" fill="${muted}">${xml(totalSub(type))}</text>
    <text x="${WIDTH - PAD - 36}" y="${totalTop + 88}" font-size="46" font-weight="700" text-anchor="end" fill="${accent}">${xml(totalValue(type, data))}</text>
  `;

  const noteTop = totalTop + totalHeight + 52;
  const noteLines = wrap(noteFor(type), 74, 3);
  const note = noteLines
    .map((line, index) => `<text x="${PAD}" y="${noteTop + index * 34}" font-size="21" fill="${muted}">${xml(line)}</text>`)
    .join('');

  const promoTop = Math.min(1148, noteTop + noteLines.length * 34 + 34);
  const channelText = clean(tenant?.channel_url || tenant?.website || '');
  const promoHeading = type === 'receipt' ? 'Thank you for choosing ' + business : 'Fast, reliable service you can count on';
  const promoSub = channelText
    ? `Follow updates & offers · ${channelText.replace(/^https?:\/\//i, '').replace(/\/+$/, '')}`
    : `Need help or want to upgrade your plan? Reply SUPPORT anytime.`;
  const promoCard = `
    <rect x="${PAD}" y="${promoTop}" width="${WIDTH - PAD * 2}" height="106" rx="22" fill="${accent}" fill-opacity="0.06" stroke="${accent}" stroke-opacity="0.18" stroke-width="1.5"/>
    <rect x="${PAD}" y="${promoTop}" width="6" height="106" rx="3" fill="#c8951b"/>
    <text x="${PAD + 30}" y="${promoTop + 44}" font-size="22" font-weight="700" fill="${ink}">${xml(wrap(promoHeading, 46, 1)[0] || promoHeading)}</text>
    <text x="${PAD + 30}" y="${promoTop + 78}" font-size="18" fill="${muted}">${xml(wrap(promoSub, 62, 1)[0] || promoSub)}</text>
  `;

  const footerY = 1296;
  const footer = `
    <line x1="${PAD}" y1="${footerY}" x2="${WIDTH - PAD}" y2="${footerY}" stroke="${line}" stroke-width="1.5"/>
    <text x="${WIDTH / 2}" y="${footerY + 46}" font-size="20" font-weight="600" fill="${ink}" text-anchor="middle">${xml(contacts || business)}</text>
    <text x="${WIDTH / 2}" y="${footerY + 80}" font-size="16" fill="#9aa7bd" text-anchor="middle">Powered by Whizpoint · Instant WhatsApp billing &amp; receipts</text>
  `;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0.7" y2="1">
      <stop offset="0" stop-color="#f7f9ff"/>
      <stop offset="0.55" stop-color="#eef3fe"/>
      <stop offset="1" stop-color="#fdf6e7"/>
    </linearGradient>
    <linearGradient id="hero" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${accent}"/>
      <stop offset="1" stop-color="${accentDark}"/>
    </linearGradient>
    <linearGradient id="goldBar" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#c8951b"/>
      <stop offset="1" stop-color="#f6d67f"/>
    </linearGradient>
    <linearGradient id="glass" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffffff" stop-opacity="0.22"/>
      <stop offset="1" stop-color="#ffffff" stop-opacity="0.06"/>
    </linearGradient>
    <filter id="shadow" x="-20%" y="-20%" width="140%" height="150%">
      <feDropShadow dx="0" dy="22" stdDeviation="34" flood-color="#12224a" flood-opacity="0.16"/>
    </filter>
    <clipPath id="card">
      <rect x="40" y="40" width="${WIDTH - 80}" height="${HEIGHT - 80}" rx="40"/>
    </clipPath>
  </defs>

  <rect width="${WIDTH}" height="${HEIGHT}" fill="url(#bg)"/>
  <rect x="40" y="40" width="${WIDTH - 80}" height="${HEIGHT - 80}" rx="40" fill="#ffffff" filter="url(#shadow)"/>

  <g clip-path="url(#card)">
    <rect x="40" y="40" width="${WIDTH - 80}" height="372" fill="url(#hero)"/>
    <rect x="40" y="404" width="${WIDTH - 80}" height="8" fill="url(#goldBar)"/>
    <circle cx="930" cy="96" r="190" fill="#ffffff" fill-opacity="0.07"/>
    <circle cx="1000" cy="40" r="130" fill="#ffffff" fill-opacity="0.05"/>

    <text x="${PAD}" y="142" font-size="44" font-weight="700" fill="#ffffff">${xml(wrap(business, 26, 1)[0] || business)}</text>
    ${contacts ? `<text x="${PAD}" y="186" font-size="19" fill="#dbe7ff">${xml(wrap(contacts, 52, 1)[0] || contacts)}</text>` : ''}
    ${clean(tenant?.address) ? `<text x="${PAD}" y="216" font-size="17" fill="#c6d8f7">${xml(wrap(tenant.address, 60, 1)[0] || tenant.address)}</text>` : ''}

    <image x="${WIDTH - PAD - 84}" y="76" width="84" height="84" href="${emblemUri()}" preserveAspectRatio="xMidYMid meet"/>
    <rect x="${WIDTH - PAD - 206}" y="186" width="206" height="46" rx="23" fill="url(#glass)" stroke="#ffffff" stroke-opacity="0.18"/>
    <text x="${WIDTH - PAD - 103}" y="215" font-size="16" font-weight="700" letter-spacing="1.6" fill="#ffffff" text-anchor="middle">${xml(TITLES[type] || 'DOCUMENT')}</text>

    <text x="${PAD}" y="292" font-size="15" font-weight="700" letter-spacing="3" fill="#cfe0ff">${xml(amountLabel(type))}</text>
    <text x="${PAD}" y="356" font-size="56" font-weight="700" fill="#ffffff">${xml(heroValue(type, data))}</text>

    <rect x="${WIDTH - PAD - 206}" y="286" width="206" height="52" rx="26" fill="${status.color}"/>
    <text x="${WIDTH - PAD - 103}" y="320" font-size="16" font-weight="700" letter-spacing="1.4" fill="#ffffff" text-anchor="middle">${xml(status.text)}</text>
  </g>

  ${billedBlock}
  ${details}
  ${totalPanel}
  ${note}
  ${promoCard}
  ${footer}
</svg>`;
}

async function renderJpeg(svg) {
  const { default: sharp } = await import('sharp');
  return sharp(Buffer.from(svg), { density: 144 })
    .resize(WIDTH, HEIGHT, { fit: 'contain' })
    .flatten({ background: '#ffffff' })
    .jpeg({ quality: 90, chromaSubsampling: '4:4:4' })
    .toBuffer();
}

function fileSafe(value) {
  return String(value || 'document')
    .replace(/[^a-z0-9._-]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

/**
 * Builds the high-resolution, branded image that follows every transactional
 * message. The full message text travels as the image caption so the customer
 * always receives the words even when WhatsApp suppresses button bubbles.
 */
export async function buildDocumentMessage({ tenant, type, data = {}, rendered = {} }) {
  if (!IMAGE_TYPES.has(type)) return null;
  let buffer;
  try {
    buffer = await renderJpeg(cardSvg({ tenant, type, data }));
  } catch (error) {
    console.warn('[documents] image render failed:', error.message);
    return null;
  }
  const title = TITLES[type] || 'Document';
  const reference = clean(data.invoice_ref || data.receipt_number || data.account_ref);
  const fileName = `${fileSafe(title)}${reference ? `-${fileSafe(reference)}` : ''}.jpg`;
  const caption =
    type === 'receipt'
      ? `Payment receipt${data.receipt_number ? ` · ${data.receipt_number}` : ''}`
      : `${businessOf(tenant)} · ${title.toLowerCase()}${reference ? ` ${reference}` : ''}`;
  return {
    buffer,
    fileName,
    mimetype: 'image/jpeg',
    caption: clean(rendered.fallback) ? String(rendered.fallback).slice(0, 1024) : caption,
  };
}
