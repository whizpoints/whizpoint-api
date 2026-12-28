import { config } from '../config.js';
import { decryptJson } from '../crypto.js';

const tokenCache = new Map();
const EAT_OFFSET_MINUTES = 180; // Kenya is UTC+3 with no daylight saving.

export function baseUrl(environment) {
  return environment === 'production' ? 'https://api.safaricom.co.ke' : 'https://sandbox.safaricom.co.ke';
}

export function mpesaTimestamp(date = new Date()) {
  const shifted = new Date(date.getTime() + EAT_OFFSET_MINUTES * 60 * 1000);
  const pad = (value) => String(value).padStart(2, '0');
  return (
    String(shifted.getUTCFullYear()) +
    pad(shifted.getUTCMonth() + 1) +
    pad(shifted.getUTCDate()) +
    pad(shifted.getUTCHours()) +
    pad(shifted.getUTCMinutes()) +
    pad(shifted.getUTCSeconds())
  );
}

export function stkPassword(shortcode, passkey, timestamp) {
  return Buffer.from(`${shortcode}${passkey}${timestamp}`).toString('base64');
}

function basicAuth(key, secret) {
  return `Basic ${Buffer.from(`${key}:${secret}`).toString('base64')}`;
}

/**
 * Turns a stored payment_settings row into a usable object with decrypted
 * credentials. Returns null when the row is missing or the ciphertext cannot be
 * read with the current encryption key.
 */
export function decryptSettings(row) {
  if (!row) return null;
  try {
    return {
      ...row,
      enabled: Boolean(row.enabled),
      consumer_key: decryptJson(row.consumer_key_enc, config.encryptionKey),
      consumer_secret: decryptJson(row.consumer_secret_enc, config.encryptionKey),
      passkey: decryptJson(row.passkey_enc, config.encryptionKey),
    };
  } catch (error) {
    console.warn('[mpesa] stored credentials could not be decrypted:', error.message);
    return null;
  }
}

export function isBuyGoods(settings) {
  return settings?.transaction_type === 'buygoods';
}

export function isConfigured(settings) {
  if (!settings || !settings.enabled) return false;
  if (!settings.consumer_key || !settings.consumer_secret || !settings.passkey) return false;
  // Paybill: the paybill number is both BusinessShortCode and PartyB.
  // Buy Goods: BusinessShortCode is the store/head-office number and PartyB is
  // the till number - they are two different values.
  if (isBuyGoods(settings)) return Boolean(settings.shortcode && settings.till_number);
  return Boolean(settings.shortcode);
}

async function accessToken(settings) {
  const cacheKey = `${settings.environment || 'sandbox'}:${settings.consumer_key}`;
  const cached = tokenCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now() + 30_000) return cached.token;

  const response = await fetch(
    `${baseUrl(settings.environment)}/oauth/v1/generate?grant_type=client_credentials`,
    { headers: { Authorization: basicAuth(settings.consumer_key, settings.consumer_secret) } },
  );
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.access_token) {
    throw new Error(data.errorMessage || data.error_description || 'M-Pesa authentication failed. Check the consumer key and secret.');
  }
  const ttl = Number(data.expires_in || 3599) * 1000;
  tokenCache.set(cacheKey, { token: data.access_token, expiresAt: Date.now() + ttl });
  return data.access_token;
}

function accountReference(value) {
  const cleaned = String(value || 'PAYMENT')
    .replace(/[^a-z0-9]/gi, '')
    .slice(0, 12);
  return cleaned || 'PAYMENT';
}

/**
 * Sends an STK push. `settings` must be the decrypted object.
 * Returns { merchant_request_id, checkout_request_id, response_description, customer_message }.
 */
export async function stkPush({ settings, phone, amount, accountRef, description, callbackUrl }) {
  const buyGoods = isBuyGoods(settings);
  const shortcode = String(settings.shortcode || '');
  const tillNumber = String(settings.till_number || '');
  if (!shortcode) throw new Error('The M-Pesa business shortcode is missing.');
  if (buyGoods && !tillNumber) throw new Error('The M-Pesa till number is missing.');
  if (buyGoods && tillNumber === shortcode) {
    throw new Error('The store shortcode and till number must be different.');
  }

  const token = await accessToken(settings);
  const timestamp = mpesaTimestamp();
  const transactionType = buyGoods ? 'CustomerBuyGoodsOnline' : 'CustomerPayBillOnline';

  const payload = {
    // Paybill: BusinessShortCode = Paybill number.
    // Buy Goods: BusinessShortCode = store/head-office number, PartyB = till.
    BusinessShortCode: shortcode,
    Password: stkPassword(shortcode, settings.passkey, timestamp),
    Timestamp: timestamp,
    TransactionType: transactionType,
    Amount: Math.max(1, Math.round(Number(amount))),
    PartyA: phone,
    PartyB: buyGoods ? tillNumber : shortcode,
    PhoneNumber: phone,
    CallBackURL: callbackUrl,
    AccountReference: accountReference(accountRef),
    TransactionDesc: String(description || 'Payment').slice(0, 20),
  };

  const response = await fetch(`${baseUrl(settings.environment)}/mpesa/stkpush/v1/processrequest`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || String(data.ResponseCode) !== '0') {
    const message =
      data.errorMessage ||
      data.error_description ||
      data.ResponseDescription ||
      data.CustomerMessage ||
      'M-Pesa rejected the STK push request.';
    throw new Error(message);
  }

  return {
    merchant_request_id: data.MerchantRequestID || null,
    checkout_request_id: data.CheckoutRequestID || null,
    response_code: data.ResponseCode,
    response_description: data.ResponseDescription,
    customer_message: data.CustomerMessage,
  };
}

/**
 * Safaricom posts the result to our callback URL. Normalise the shape so the
 * rest of the app never has to know about the Daraja envelope.
 */
export function parseCallback(body) {
  const cb = body?.Body?.stkCallback;
  if (!cb) return null;

  const items = Array.isArray(cb.CallbackMetadata?.Item) ? cb.CallbackMetadata.Item : [];
  const item = (name) => {
    const found = items.find((entry) => entry?.Name === name);
    return found ? found.Value : undefined;
  };

  const amount = item('Amount') ?? cb.Amount;
  const receipt = item('MpesaReceiptNumber') ?? cb.MpesaReceiptNumber;
  const phone = item('PhoneNumber') ?? cb.PayerPhoneNumber ?? cb.PhoneNumber;

  return {
    merchant_request_id: cb.MerchantRequestID || null,
    checkout_request_id: String(cb.CheckoutRequestID || '').trim(),
    result_code: String(cb.ResultCode ?? ''),
    result_desc: String(cb.ResultDesc || '').trim(),
    amount: amount == null ? null : String(amount),
    mpesa_receipt: receipt ? String(receipt) : null,
    transaction_date: item('TransactionDate') ?? cb.TransactionDate ?? null,
    payer_phone: phone ? String(phone) : null,
  };
}
