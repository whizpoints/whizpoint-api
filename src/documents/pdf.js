import PDFDocument from 'pdfkit';
import { formatAmount } from '../messages/render.js';

const PAGE = { size: 'A5', margin: 30 };
const WHITE = '#ffffff';

export const DOCUMENT_TYPES = new Set([
  'invoice',
  'receipt',
  'expiry_reminder',
  'suspended',
  'reconnected',
  'welcome',
]);

const TITLES = {
  invoice: 'INVOICE',
  receipt: 'PAYMENT RECEIPT',
  expiry_reminder: 'RENEWAL NOTICE',
  suspended: 'SUSPENSION NOTICE',
  reconnected: 'SERVICE RESTORED',
  welcome: 'WELCOME',
};

function safeColor(value, fallback = '#1d4ed8') {
  const raw = String(value || '').trim();
  return /^#[0-9a-f]{6}$/i.test(raw) ? raw : fallback;
}

function brandColor(tenant) {
  return safeColor(tenant?.accent_color || tenant?.accentColor, '#1d4ed8');
}

function clean(value) {
  return value == null ? '' : String(value).trim();
}

function shortDate(value) {
  const raw = clean(value);
  if (!raw) return '';
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return raw;
  return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

function businessOf(tenant) {
  return clean(tenant?.business_name || tenant?.businessName || tenant?.name) || 'Whizpoint';
}

function contactBits(tenant) {
  const bits = [];
  if (tenant?.website) bits.push(clean(tenant.website).replace(/^https?:\/\//i, '').replace(/\/+$/, ''));
  if (tenant?.email) bits.push(clean(tenant.email));
  if (tenant?.phone) bits.push(clean(tenant.phone));
  return bits;
}

function docMeta(type, data) {
  const rows = [];
  if (type === 'receipt') {
    if (data.receipt_number) rows.push(['Receipt No.', clean(data.receipt_number)]);
    if (data.amount) rows.push(['Amount paid', formatAmount(data.amount)]);
    if (data.payment_date) rows.push(['Payment date', shortDate(data.payment_date)]);
    if (data.invoice_ref) rows.push(['Invoice', clean(data.invoice_ref)]);
    if (data.account_ref) rows.push(['Account', clean(data.account_ref)]);
  } else {
    if (data.invoice_ref) rows.push(['Invoice No.', clean(data.invoice_ref)]);
    if (data.amount) rows.push([type === 'suspended' ? 'Outstanding' : 'Amount due', formatAmount(data.amount)]);
    if (data.due_date) rows.push(['Due date', shortDate(data.due_date)]);
    if (data.expiry_date) rows.push(['Expires', shortDate(data.expiry_date)]);
    if (data.valid_until) rows.push(['Valid until', shortDate(data.valid_until)]);
    if (data.account_ref) rows.push(['Account', clean(data.account_ref)]);
  }
  return rows;
}

function statusLine(type, data) {
  if (type === 'receipt') return 'PAID';
  if (type === 'suspended') return 'SUSPENDED';
  if (type === 'reconnected') return 'ACTIVE';
  if (type === 'invoice' || type === 'expiry_reminder') return 'PAYMENT DUE';
  return 'ACTIVE';
}

function amountLine(type, data) {
  if (!data.amount) return '';
  return `${type === 'receipt' ? 'Amount paid' : 'Total due'}  ${formatAmount(data.amount)}`;
}

/**
 * Builds a compact, branded A5 PDF for a message. Returns a Buffer.
 */
export function buildPdf({ tenant, type, data = {}, rendered = {} }) {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({
        size: PAGE.size,
        margin: PAGE.margin,
        bufferPages: true,
        info: {
          Title: `${TITLES[type] || 'Document'} ${clean(data.invoice_ref || data.receipt_number)}`.trim(),
          Author: businessOf(tenant),
          Creator: 'Whizpoint',
        },
      });

      const chunks = [];
      doc.on('data', (chunk) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const accent = brandColor(tenant);
      const ink = '#101828';
      const muted = '#667085';
      const line = '#e4e7ec';
      const pageWidth = doc.page.width;
      const left = PAGE.margin;
      const right = pageWidth - PAGE.margin;
      const width = right - left;

      // Header band + subtle gold brand accent stripe
      doc.rect(0, 0, pageWidth, 86).fill(accent);
      doc.rect(0, 86, pageWidth, 4).fill('#c8951b');
      doc.fillColor(WHITE).font('Helvetica-Bold').fontSize(16).text(businessOf(tenant), left, 22, {
        width: width - 90,
        ellipsis: true,
      });
      const contact = contactBits(tenant).join('  ·  ');
      if (contact) {
        doc.font('Helvetica').fontSize(7.5).fillColor('#e8efff').text(contact, left, 43, {
          width: width - 90,
          ellipsis: true,
        });
      }
      if (tenant?.address) {
        doc.fontSize(7).fillColor('#dbe6ff').text(clean(tenant.address), left, 55, { width: width - 90, ellipsis: true });
      }

      doc
        .font('Helvetica-Bold')
        .fontSize(9)
        .fillColor(WHITE)
        .text(TITLES[type] || 'DOCUMENT', left, 24, { width, align: 'right' });
      doc
        .font('Helvetica-Bold')
        .fontSize(19)
        .text(clean(data.amount) ? formatAmount(data.amount).replace('KES ', '') : '—', left, 40, {
          width,
          align: 'right',
        });
      doc.font('Helvetica').fontSize(7).text(clean(data.amount) ? 'KES' : '', left, 64, { width, align: 'right' });

      // Meta panel
      let y = 104;
      const meta = docMeta(type, data);
      if (meta.length) {
        const panelHeight = 16 + meta.length * 12;
        doc.roundedRect(left, y, width, panelHeight, 6).fill('#f4f7fd');
        let my = y + 9;
        for (const [label, value] of meta) {
          doc.font('Helvetica').fontSize(7.5).fillColor(muted).text(label, left + 10, my, { width: 110 });
          doc
            .font('Helvetica-Bold')
            .fontSize(7.5)
            .fillColor(ink)
            .text(value, left + 122, my, { width: width - 132, align: 'right', ellipsis: true });
          my += 12;
        }
        y += panelHeight + 14;
      }

      // Bill to
      const customer = clean(data.customer_name);
      if (customer || data.account_ref) {
        doc.font('Helvetica-Bold').fontSize(7).fillColor(muted).text('BILLED TO', left, y);
        y += 11;
        if (customer) {
          doc.font('Helvetica-Bold').fontSize(10).fillColor(ink).text(customer, left, y);
          y += 13;
        }
        if (data.account_ref && type !== 'receipt') {
          doc.font('Helvetica').fontSize(8).fillColor(muted).text(`Account ${clean(data.account_ref)}`, left, y);
          y += 12;
        }
        y += 4;
      }

      // Line items
      doc.moveTo(left, y).lineTo(right, y).strokeColor(line).lineWidth(1).stroke();
      y += 8;
      doc.font('Helvetica-Bold').fontSize(7).fillColor(muted).text('DESCRIPTION', left, y);
      doc.text('AMOUNT', left, y, { width, align: 'right' });
      y += 12;

      const description =
        clean(rendered.title || '') && type !== 'receipt'
          ? clean(data.package || rendered.title || 'Service')
          : clean(data.package || 'Internet service');
      const detail =
        type === 'receipt'
          ? `Payment received${data.invoice_ref ? ` for invoice ${clean(data.invoice_ref)}` : ''}`
          : clean(rendered.title || TITLES[type] || 'Service');

      doc.font('Helvetica-Bold').fontSize(9).fillColor(ink).text(description || 'Service', left, y, { width: width - 100 });
      y += 12;
      doc.font('Helvetica').fontSize(7.5).fillColor(muted).text(detail, left, y, { width: width - 100, ellipsis: true });
      if (data.amount) {
        doc
          .font('Helvetica-Bold')
          .fontSize(10)
          .fillColor(ink)
          .text(formatAmount(data.amount), left, y - 12, { width, align: 'right' });
      }
      y += 18;

      doc.moveTo(left, y).lineTo(right, y).strokeColor(line).lineWidth(1).stroke();
      y += 10;

      // Total
      if (amountLine(type, data)) {
        doc.font('Helvetica-Bold').fontSize(9).fillColor(ink).text(type === 'receipt' ? 'Amount paid' : 'Total due', left, y);
        doc
          .font('Helvetica-Bold')
          .fontSize(13)
          .fillColor(accent)
          .text(formatAmount(data.amount), left, y - 3, { width, align: 'right' });
        y += 26;
      }

      // Status pill
      const status = statusLine(type, data);
      const statusColor = status === 'PAID' || status === 'ACTIVE' ? '#067647' : status === 'SUSPENDED' ? '#b42318' : accent;
      const pillWidth = doc.widthOfString(status) + 18;
      doc.roundedRect(left, y, pillWidth, 16, 8).fill(statusColor);
      doc.font('Helvetica-Bold').fontSize(7).fillColor(WHITE).text(status, left + 9, y + 5, { width: pillWidth - 18, align: 'center' });
      y += 26;

      // Short note
      const note =
        type === 'receipt'
          ? 'Thank you for your payment. This receipt confirms that your account has been credited.'
          : type === 'suspended'
            ? 'Your service is currently suspended. Settle the outstanding balance to restore your connection.'
            : type === 'reconnected'
              ? 'Your service has been restored. Thank you for staying with us.'
              : type === 'expiry_reminder'
                ? 'Please renew before the expiry date to avoid any interruption to your service.'
                : type === 'invoice'
                  ? 'Tap Pay Now on the WhatsApp message to pay instantly with M-Pesa.'
                  : 'Thank you for choosing us. We are glad to have you on board.';
      doc.font('Helvetica').fontSize(8).fillColor(muted).text(note, left, y, { width, align: 'left', lineGap: 2 });

      // Marketing / CTA band above footer
      const promoY = doc.page.height - 104;
      doc.roundedRect(left, promoY, width, 36, 6).fill('#f7f9ff');
      doc.rect(left, promoY, 4, 36).fill('#c8951b');
      const promoTitle = type === 'receipt'
        ? `Thank you for choosing ${businessOf(tenant)}!`
        : 'Need help or want to upgrade your plan?';
      const promoSub = tenant?.channel_url || tenant?.website
        ? `Updates & offers: ${clean(tenant.channel_url || tenant.website).replace(/^https?:\/\//i, '').replace(/\/+$/, '')}`
        : 'Reply SUPPORT on WhatsApp anytime — our team is ready to help.';
      doc.font('Helvetica-Bold').fontSize(7.5).fillColor(ink).text(promoTitle, left + 12, promoY + 8, { width: width - 24, ellipsis: true });
      doc.font('Helvetica').fontSize(6.8).fillColor(muted).text(promoSub, left + 12, promoY + 20, { width: width - 24, ellipsis: true });

      // Footer
      const footerY = doc.page.height - 56;
      doc.moveTo(left, footerY).lineTo(right, footerY).strokeColor(line).lineWidth(1).stroke();
      const footer = contactBits(tenant).join('  ·  ');
      if (footer) {
        doc.font('Helvetica-Bold').fontSize(7).fillColor(ink).text(footer, left, footerY + 8, { width, align: 'center', ellipsis: true });
      }
      doc
        .font('Helvetica')
        .fontSize(6.5)
        .fillColor('#98a2b3')
        .text('Powered by Whizpoint · Instant WhatsApp billing & receipts', left, footerY + 20, { width, align: 'center' });

      doc.end();
    } catch (error) {
      reject(error);
    }
  });
}

function fileSafe(value) {
  return String(value || 'document')
    .replace(/[^a-z0-9._-]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

async function thumbnailFor({ tenant, type, data }) {
  try {
    const { default: sharp } = await import('sharp');
    const accent = brandColor(tenant);
    const business = businessOf(tenant).replace(/[<>&]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' })[c]);
    const title = TITLES[type] || 'DOCUMENT';
    const amount = clean(data.amount) ? formatAmount(data.amount) : '';
    const reference = clean(data.invoice_ref || data.receipt_number);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360">
      <rect width="640" height="360" fill="#ffffff"/>
      <rect width="640" height="128" fill="${accent}"/>
      <text x="40" y="58" font-family="Arial, sans-serif" font-size="26" font-weight="700" fill="#ffffff">${business}</text>
      <text x="600" y="52" text-anchor="end" font-family="Arial, sans-serif" font-size="13" font-weight="700" fill="#dbe6ff">${title}</text>
      <text x="40" y="176" font-family="Arial, sans-serif" font-size="14" fill="#667085">${reference ? `Reference ${reference}` : 'Whizpoint document'}</text>
      <text x="40" y="236" font-family="Arial, sans-serif" font-size="44" font-weight="700" fill="#101828">${amount || '—'}</text>
      <rect x="40" y="280" width="560" height="2" fill="#e4e7ec"/>
      <text x="40" y="312" font-family="Arial, sans-serif" font-size="13" fill="#667085">${clean(tenant?.website || tenant?.email || '').replace(/[<>&]/g, '')}</text>
      <text x="600" y="312" text-anchor="end" font-family="Arial, sans-serif" font-size="12" fill="#98a2b3">A Whizpoint document</text>
    </svg>`;
    return await sharp(Buffer.from(svg)).jpeg({ quality: 58, chromaSubsampling: '4:2:0' }).toBuffer();
  } catch {
    return null;
  }
}

/**
 * Convenience wrapper used by the dispatcher and the payment flow.
 * Returns null if the type should not receive a document.
 */
export async function buildDocumentMessage({ tenant, type, data = {}, rendered = {} }) {
  if (!DOCUMENT_TYPES.has(type)) return null;
  const buffer = await buildPdf({ tenant, type, data, rendered });
  const title = TITLES[type] || 'Document';
  const reference = clean(data.invoice_ref || data.receipt_number || data.account_ref);
  const fileName = `${fileSafe(title)}${reference ? `-${fileSafe(reference)}` : ''}.pdf`;
  const caption =
    type === 'receipt'
      ? `Payment receipt${data.receipt_number ? ` · ${data.receipt_number}` : ''}`
      : `${businessOf(tenant)} · ${title.toLowerCase()}${reference ? ` ${reference}` : ''}`;
  const thumbnail = await thumbnailFor({ tenant, type, data });
  return {
    buffer,
    fileName,
    mimetype: 'application/pdf',
    caption,
    thumbnail,
  };
}
