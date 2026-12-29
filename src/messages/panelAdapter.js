import crypto from 'node:crypto';

/**
 * Compatibility adapter for ISP panels (e.g. TWOEM/Wispman) that render their
 * own templates and send every WhatsApp notice as `type: "custom"` with a single
 * `data.text` string. When that rendered text carries a real payable amount and
 * billing cues, we upgrade it to a payment-enabled message type and derive the
 * structured fields Whizpoint needs for Pay Now, M-Pesa STK push, receipts and
 * event inbox reconciliation - without requiring the panel to change headers,
 * message types or callback URLs.
 */

const MAX_AMOUNT = 10_000_000;

const BILLING_CUE =
  /\b(expir\w*|renew\w*|invoice|bill(?:ing|ed)?|suspend\w*|disconnect\w*|terminat\w*|outstanding|overdue|unpaid|arrears|pay\s*now|paybill|to\s*keep\s*connected|subscription)\b/i;

const NON_PAYABLE =
  /\b(payment\s+received|we\s+have\s+received\s+your\s+payment|receipt\s+no|thank\s+you\s+for\s+your\s+payment|password|otp|verification\s+code|welcome\s+to)\b/i;

const ACCOUNT_DIGITS_RE =
  /\b(?:ac|acct|a\/c|account(?:\s*(?:no\.?|number|ref(?:erence)?))?)\s*[:#]?\s*(\d{4,14})\b/i;
const ACCOUNT_GENERAL_RE =
  /\b(?:ac|acct|a\/c|account(?:\s*(?:no\.?|number|ref(?:erence)?))?)\s*[:#]?\s*([A-Za-z0-9_-]{4,24})\b/i;
const PAYBILL_RE = /\bpaybill\s*(?:no\.?|number)?\s*[:#]?\s*(\d{4,9})\b/i;

const AMOUNT_PATTERNS = [
  /\bamount\s*(?:due|payable)?\s*(?:is|:|=)?\s*(?:kes|ksh|shs?)\s*[:.]?\s*([0-9][0-9,]*(?:\.\d{1,2})?)\b/i,
  /\b(?:pay\s+now\s+)?(?:kes|ksh|shs?)\s*[:.]?\s*([0-9][0-9,]*(?:\.\d{1,2})?)\b/i,
  /\b(?:price|amount\s*(?:due|payable)?|outstanding|arrears|renewal\s*(?:fee|amount)|due)\s*(?:is|:|=|of|now)?\s*(?:kes|ksh|shs?)?\s*([0-9][0-9,]*(?:\.\d{1,2})?)\b/i,
  /\bpay\s+(?:now\s+)?(?:kes|ksh|shs?)?\s*([0-9][0-9,]*(?:\.\d{1,2})?)\b/i,
  /\b(?:kes|ksh|shs?)\s*[:.]?\s*([0-9][0-9,]*(?:\.\d{1,2})?)\b/i,
];

function clean(value) {
  if (value == null) return '';
  return String(value).trim();
}

function parseAmount(raw) {
  const value = clean(raw).replace(/,/g, '');
  if (!/^\d+(?:\.\d{1,2})?$/.test(value)) return null;
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0 || number > MAX_AMOUNT) return null;
  return value;
}

/** Hide identifiers/dates/phones so amount patterns cannot mistake them for KES. */
function maskIdentifiers(text) {
  const blank = (match) => ' '.repeat(match.length);
  return String(text)
    .replace(/\b(paybill|ac|acct|a\/c|account(?:\s*(?:no\.?|number|ref(?:erence)?))?)\s*[:#]?\s*\d{4,14}\b/gi, blank)
    .replace(/\b\d{4}-\d{2}-\d{2}(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?\b/g, blank)
    .replace(/\b(?:\+?254|0)\d{8,9}\b/g, blank);
}

function extractAmount(text, data) {
  for (const key of ['amount', 'price', 'amount_due', 'amount_payable', 'total']) {
    const value = parseAmount(data?.[key]);
    if (value) return value;
  }
  const scan = maskIdentifiers(text);
  for (const pattern of AMOUNT_PATTERNS) {
    const match = pattern.exec(scan);
    const value = match && parseAmount(match[1]);
    if (value) return value;
  }
  return null;
}

function extractAccountRef(text, data) {
  for (const key of ['account_ref', 'payment', 'account', 'ac']) {
    const value = clean(data?.[key]);
    if (value) return value.slice(0, 80);
  }
  const digits = ACCOUNT_DIGITS_RE.exec(text);
  if (digits) return digits[1];
  const general = ACCOUNT_GENERAL_RE.exec(text);
  return general ? general[1] : null;
}

function extractCustomerName(text, data) {
  for (const key of ['customer_name', 'fullname', 'name']) {
    const value = clean(data?.[key]);
    if (value) return value.slice(0, 120);
  }
  const withComma = /dear\s+([A-Za-z][A-Za-z.'-]*(?:\s+[A-Za-z][A-Za-z.'-]*){0,5})\s*,/i.exec(text);
  if (withComma) return withComma[1].trim();
  const upperName = /\b[Dd][Ee][Aa][Rr]\s+([A-Z][A-Za-z.'-]*(?:\s+[A-Z][A-Za-z.'-]*){0,5})/.exec(text);
  return upperName ? upperName[1].trim() : null;
}

function extractExpiryDate(text, data) {
  for (const key of ['expiry_date', 'expiration', 'expires_on']) {
    const value = clean(data?.[key]);
    if (value) return value.slice(0, 80);
  }
  const match =
    /\b(?:expir\w*|expiration|expiry|renew\w*)\s+(?:in\s+\d+\s+days?\s+)?on\s+(\d{4}-\d{2}-\d{2}(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?)/i.exec(text) ||
    /\b(?:expir\w*|expiration|expiry)\s*(?:date)?\s*[:=]\s*(\d{4}-\d{2}-\d{2}(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?)/i.exec(text);
  return match ? match[1] : null;
}

function extractPackage(text, data) {
  for (const key of ['package', 'plan', 'namebp']) {
    const value = clean(data?.[key]);
    if (value) return value.slice(0, 120);
  }
  const match = /\byour\s+([A-Za-z0-9][A-Za-z0-9 /-]{1,38}?)\s+(?:plan|package|subscription)\b/i.exec(text);
  return match ? match[1].trim() : null;
}

function extractInvoiceRef(text, data) {
  for (const key of ['invoice_ref', 'invoice_number', 'inv']) {
    const value = clean(data?.[key]);
    if (value) return value.slice(0, 80);
  }
  const link = clean(data?.invoice_link) || clean(data?.link);
  if (link) {
    try {
      const url = new URL(link);
      for (const key of ['invoice', 'invoice_ref', 'inv', 'ref', 'reference']) {
        const value = clean(url.searchParams.get(key));
        if (value) return value.slice(0, 80);
      }
    } catch {
      /* not a URL */
    }
  }
  const match = /\binvoice\s*(?:no\.?|number|ref(?:erence)?)?\s*[:#]?\s*([A-Za-z0-9_-]{3,40})/i.exec(text);
  return match ? match[1] : null;
}

function deriveInvoiceRef({ to, accountRef, paybill, amount, expiryDate }) {
  const cycle = new Date().toISOString().slice(0, 7);
  const basis = [to, accountRef || '', paybill || '', amount, (expiryDate || '').slice(0, 10), cycle].join('|');
  const hash = crypto.createHash('sha256').update(basis).digest('hex').slice(0, 8).toUpperCase();
  return accountRef && /^[A-Za-z0-9_-]+$/.test(accountRef) ? `WP-${accountRef}-${hash.slice(0, 4)}` : `WP-${hash}`;
}

function classify(text) {
  if (/\b(suspend\w*|disconnect\w*|terminat\w*)\b/i.test(text)) return 'suspended';
  if (/\b(expir\w*|renew\w*)\b/i.test(text)) return 'expiry_reminder';
  if (/\b(invoice|bill(?:ing|ed)?|outstanding|overdue|unpaid|arrears|pay\s*now|to\s*keep\s*connected)\b/i.test(text)) {
    return 'invoice';
  }
  return null;
}

/**
 * Returns `{ type, data, rawText, adapter }`. `rawText: true` tells the message
 * service to render `{{text}}` verbatim so the panel's exact wording is kept.
 */
export function adaptPanelMessage({ type, data, to, reference, allowedTypes = null }) {
  const originalData = data && typeof data === 'object' && !Array.isArray(data) ? data : {};
  if (type !== 'custom') return { type, data: originalData, rawText: false, adapter: null };

  const text = clean(originalData.text);
  if (!text || NON_PAYABLE.test(text) || !BILLING_CUE.test(text)) {
    return { type, data: originalData, rawText: false, adapter: null };
  }

  const amount = extractAmount(text, originalData);
  if (!amount) return { type, data: originalData, rawText: false, adapter: null };

  const upgradedType = classify(text);
  if (!upgradedType) return { type, data: originalData, rawText: false, adapter: null };
  if (allowedTypes && !allowedTypes.includes(upgradedType)) {
    return { type, data: originalData, rawText: false, adapter: null };
  }

  const accountRef = extractAccountRef(text, originalData);
  const paybill = clean(originalData.paybill) || PAYBILL_RE.exec(text)?.[1] || null;
  const expiryDate = extractExpiryDate(text, originalData);
  const invoiceRef =
    extractInvoiceRef(text, originalData) ||
    deriveInvoiceRef({ to, accountRef, paybill, amount, expiryDate });

  const enriched = { ...originalData };
  const set = (key, value) => {
    if (value) enriched[key] = value;
  };

  // `text` is preserved verbatim; these structured fields drive buttons,
  // payment intents, STK push, receipts and event inbox payloads.
  set('text', text);
  set('amount', amount);
  set('invoice_ref', invoiceRef);
  set('account_ref', accountRef);
  set('customer_name', extractCustomerName(text, originalData));
  set('expiry_date', expiryDate);
  set('package', extractPackage(text, originalData));
  if (paybill) set('paybill', paybill);
  if (upgradedType === 'suspended' && !clean(enriched.reason)) {
    set('reason', 'subscription expired');
  }

  return {
    type: upgradedType,
    data: enriched,
    rawText: true,
    adapter: {
      source: 'custom',
      upgraded_to: upgradedType,
      derived_amount: amount,
      derived_invoice_ref: invoiceRef,
      derived_account_ref: accountRef || null,
      caller_reference: clean(reference) || null,
    },
  };
}
