import { config } from '../config.js';
import { one, all, run, nowIso, newId } from '../db.js';
import { randomToken } from '../crypto.js';
import { displayPhone, normalizePhone } from '../phone.js';
import { renderMessage, formatAmount } from '../messages/render.js';
import { manager } from '../wa/manager.js';
import { decryptSettings, isConfigured, stkPush } from './mpesa.js';
import { enqueueWebhook } from '../webhooks.js';

const PENDING_TTL_MS = 30 * 60 * 1000;
const RECENT_PAYMENT_MS = 10 * 60 * 1000;

// Transient Daraja result codes worth retrying silently before bothering the
// customer: 1037 DS timeout (phone unreachable/no answer), 1019 transaction
// expired, 1001 unable to lock subscriber (a concurrent session exists).
const TRANSIENT_CODES = new Set(['1037', '1019', '1001']);
const MAX_AUTO_RETRIES = 2;
const AUTO_RETRY_DELAY_MS = 30 * 1000;

function friendlyFailure(code, desc, payerPhone) {
  const phone = displayPhone(payerPhone || '');
  const retryHint = 'Reply with the M-Pesa number to try again, or tap *Pay Now* on the invoice.';
  switch (String(code)) {
    case '1037':
      return {
        title: 'Payment prompt timed out',
        body: [
          `We sent payment prompts to ${phone} but they were not completed. This usually happens when the phone is switched off, out of network coverage, or the prompt expires before a PIN is entered.`,
          '',
          `Please make sure the phone is on and has network, then watch for the prompt and enter your PIN right away. ${retryHint}`,
        ].join('\n'),
      };
    case '1019':
      return {
        title: 'Payment prompt expired',
        body: [
          `The payment prompt sent to ${phone} expired before a PIN was entered.`,
          '',
          `Please reply and watch for the prompt this time, then enter your PIN right away. ${retryHint}`,
        ].join('\n'),
      };
    case '1032':
      return {
        title: 'Payment cancelled',
        body: `The payment prompt was cancelled on the phone, so no money was taken.\n\nReply with your M-Pesa number whenever you are ready to try again, or tap *Pay Now* on the invoice.`,
      };
    case '2001':
      return {
        title: 'Incorrect PIN',
        body: `The M-Pesa PIN entered on the phone was incorrect, so the payment was not completed.\n\nPlease check the PIN and ${retryHint.charAt(0).toLowerCase() + retryHint.slice(1)}`,
      };
    case '1':
      return {
        title: 'Payment not completed',
        body: `M-Pesa could not complete this payment - this is often due to insufficient balance on the account. Please top up and try again.\n\n${retryHint}`,
      };
    default:
      return {
        title: 'Payment not completed',
        body: `${desc || 'The payment was not completed.'}\n\n${retryHint}`,
      };
  }
}

async function emitPaymentEvent(intent, event, extra = {}) {
  try {
    const keyIds = intent.api_key_id
      ? [intent.api_key_id]
      : (await all(`SELECT id FROM api_keys WHERE tenant_id = ? AND status = 'active'`, [intent.tenant_id])).map((r) => r.id);
    const reference = intent.invoice_ref || intent.account_ref || intent.id;
    await Promise.allSettled(
      keyIds.map((apiKeyId) =>
        enqueueWebhook({
          tenantId: intent.tenant_id,
          apiKeyId,
          messageId: intent.message_id || null,
          event,
          payload: {
            event,
            reference,
            type: 'payment',
            phone: extra.payer_phone || intent.payer_phone || intent.from_phone,
            data: {
              intent_id: intent.id,
              amount: intent.amount,
              currency: 'KES',
              mpesa_receipt: extra.mpesa_receipt || intent.mpesa_receipt || null,
              account_ref: intent.account_ref || null,
              invoice_ref: intent.invoice_ref || null,
              result_code: extra.result_code ?? intent.result_code ?? null,
              result_desc: extra.result_desc || intent.result_desc || null,
              status: extra.status || (event === 'payment_succeeded' ? 'paid' : 'failed'),
            },
          },
        }),
      ),
    );
  } catch (error) {
    console.warn('[payments] event webhook enqueue failed:', error.message);
  }
}

async function notifyFailure(intent, code, desc) {
  await emitPaymentEvent(intent, 'payment_failed', { result_code: code, result_desc: desc, status: 'failed' });
  const tenant = await one(`SELECT * FROM tenants WHERE id = ?`, [intent.tenant_id]);
  const { title, body } = friendlyFailure(code, desc, intent.payer_phone || intent.from_phone);
  await send(intent.session_id, intent.from_phone, { title, body, footer: footerFor(tenant) });
}

function parseData(message) {
  try {
    return JSON.parse(message.payload || '{}').data || {};
  } catch {
    return {};
  }
}

function money(value) {
  const number = Number(String(value == null ? '' : value).replace(/[^0-9.]/g, ''));
  return Number.isFinite(number) && number > 0 ? number : null;
}

export async function loadPaymentSettings(tenantId) {
  const row = await one(`SELECT * FROM payment_settings WHERE tenant_id = ?`, [tenantId]);
  return decryptSettings(row);
}

export function callbackUrl(settings) {
  // Neutral path: Safaricom rejects callback URLs that contain words such as
  // "mpesa", "m-pesa" or "safaricom" (and documents avoiding query/exe/cmd/sql).
  return `${config.publicUrl}/n/${encodeURIComponent(settings.callback_secret)}`;
}

/** Sends a plain chat notice (used for PAY errors such as an unknown reference). */
export async function sendChatNotice({ sessionId, phone, title, body, footer = '' }) {
  return send(sessionId, phone, { title, body, footer });
}

async function send(sessionId, phone, { title = 'Payment', body, footer = '', buttons = [], fallback }) {
  if (!sessionId) return null;
  try {
    return await manager.sendRendered(sessionId, phone, {
      title,
      body,
      footer,
      buttons,
      fallback: fallback || body,
    });
  } catch (error) {
    console.warn('[payments] could not send WhatsApp update:', error.message);
    return null;
  }
}

function footerFor(tenant) {
  return tenant?.businessName || tenant?.business_name || tenant?.name || 'Whizpoint';
}

async function findOrCreateIntent({ tenant, sessionId, fromPhone, message }) {
  let intent = await one(
    `SELECT * FROM payment_intents
      WHERE message_id = ? AND from_phone = ? AND status IN ('created','awaiting_phone','stk_sent')
      ORDER BY created_at DESC LIMIT 1`,
    [message.id, fromPhone],
  );
  if (intent) return intent;

  const data = parseData(message);
  const id = `pi_${randomToken(9).replace(/[^a-z0-9]/gi, '').slice(0, 12)}`;
  const token = randomToken(9);
  await run(
    `INSERT INTO payment_intents
      (id, token, tenant_id, api_key_id, session_id, message_id, from_phone, amount, account_ref, invoice_ref,
       customer_name, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'created', ?, ?)`,
    [
      id,
      token,
      tenant.id,
      message.api_key_id || null,
      sessionId || null,
      message.id,
      fromPhone,
      money(data.amount),
      data.account_ref || null,
      data.invoice_ref || null,
      data.customer_name || null,
      nowIso(),
      nowIso(),
    ],
  );
  return one(`SELECT * FROM payment_intents WHERE id = ?`, [id]);
}

/**
 * Resolves (or lazily creates) the payment intent behind a message. This backs
 * the public `/pay/m/:messageId` entry point that the Pay Now CTA opens, so no
 * intent has to exist when the invoice is first sent.
 */
export async function intentForMessage(message) {
  if (!message) return null;
  const tenant = await one(`SELECT * FROM tenants WHERE id = ?`, [message.tenant_id]);
  if (!tenant) return null;
  let sessionId = null;
  if (message.api_key_id) {
    const key = await one(`SELECT session_id FROM api_keys WHERE id = ?`, [message.api_key_id]);
    sessionId = key?.session_id || null;
  }

  const existing = await one(
    `SELECT id FROM payment_intents
      WHERE message_id = ? AND from_phone = ? AND status IN ('created','awaiting_phone','stk_sent')
      LIMIT 1`,
    [message.id, message.to_phone],
  );

  const intent = await findOrCreateIntent({ tenant, sessionId, fromPhone: message.to_phone, message });

  // The Pay Now CTA opens this page, which is the equivalent of a button tap:
  // report it once per message so webhook consumers still see pay_now_clicked.
  if (intent && !existing) {
    await enqueueWebhook({
      tenantId: message.tenant_id,
      apiKeyId: message.api_key_id,
      messageId: message.id,
      event: 'pay_now_clicked',
      payload: {
        event: 'pay_now_clicked',
        message_id: message.id,
        reference: message.caller_reference,
        type: message.type,
        phone: message.to_phone,
        data: parseData(message),
        clicked_at: nowIso(),
      },
    }).catch(() => {});
  }

  return intent;
}

/**
 * Called when a customer taps Pay Now on an invoice/reminder/suspension message.
 * Creates (or reuses) a unique payment token and asks for the paying number.
 */
export async function startPayFlow({ tenant, sessionId, fromPhone, message, payerPhone = null }) {
  const settings = await loadPaymentSettings(tenant.id);
  if (!isConfigured(settings)) {
    await send(sessionId, fromPhone, {
      title: 'Payments not set up',
      body: `Online M-Pesa payments are not configured for ${footerFor(tenant)} yet. Please contact support to pay this invoice.`,
      footer: footerFor(tenant),
    });
    return { ok: false, error: 'not_configured' };
  }

  const data = parseData(message);
  const amount = money(data.amount);
  if (!amount) {
    await send(sessionId, fromPhone, {
      title: 'Nothing to pay',
      body: 'This message has no payable amount. Please contact support if you believe this is a mistake.',
      footer: footerFor(tenant),
    });
    return { ok: false, error: 'no_amount' };
  }

  const intent = await findOrCreateIntent({ tenant, sessionId, fromPhone, message });

  if (intent.status === 'stk_sent') {
    const age = Date.now() - new Date(intent.updated_at).getTime();
    if (age < RECENT_PAYMENT_MS) {
      await send(sessionId, fromPhone, {
        title: 'Check your phone',
        body: `A payment prompt for ${formatAmount(amount)} was already sent to ${displayPhone(
          intent.payer_phone || '',
        )}. Enter your M-Pesa PIN to complete it.`,
        footer: footerFor(tenant),
      });
      return { ok: true, intent, alreadySent: true };
    }
  }

  // `PAY INV-123 07XX...`: the customer already gave the number, so skip the
  // prompt and send the STK push straight away.
  const directPayer = payerPhone ? normalizePhone(payerPhone) : null;
  if (directPayer) {
    await run(`UPDATE payment_intents SET session_id = ?, api_key_id = ?, updated_at = ? WHERE id = ?`, [
      sessionId || null,
      message.api_key_id || null,
      nowIso(),
      intent.id,
    ]);
    const pushed = await pushForIntent({ ...intent, session_id: sessionId || intent.session_id }, directPayer);
    return { ...pushed, intent };
  }

  await run(
    `UPDATE payment_intents SET status = 'awaiting_phone', session_id = ?, api_key_id = ?, updated_at = ? WHERE id = ?`,
    [sessionId || null, message.api_key_id || null, nowIso(), intent.id],
  );

  const reference = data.invoice_ref || data.account_ref || '';
  const body = [
    `Invoice${reference ? ` ${reference}` : ''} · ${formatAmount(amount)}`,
    '',
    'Reply with the M-Pesa number to pay from (for example 07XX XXX XXX).',
    '',
    'We will send a payment prompt to that phone. Enter your M-Pesa PIN to complete the payment, and your receipt will arrive here automatically.',
  ].join('\n');

  await send(sessionId, fromPhone, {
    title: `Pay ${formatAmount(amount)}`,
    body,
    footer: footerFor(tenant),
    fallback: body,
  });

  return { ok: true, intent };
}

async function pushForIntent(intent, payerPhone, opts = {}) {
  const quiet = Boolean(opts.quiet);
  const settings = await loadPaymentSettings(intent.tenant_id);
  const tenant = await one(`SELECT * FROM tenants WHERE id = ?`, [intent.tenant_id]);
  const chatPhone = intent.from_phone;

  if (!isConfigured(settings)) {
    if (!quiet) {
      await send(intent.session_id, chatPhone, {
        title: 'Payments not set up',
        body: 'Online M-Pesa payments are not configured for this business yet. Please contact support.',
        footer: footerFor(tenant),
      });
    }
    return { ok: false, error: 'not_configured' };
  }

  try {
    const result = await stkPush({
      settings,
      phone: payerPhone,
      amount: intent.amount,
      // ISP panels use a per-customer Paybill account (e.g. TWOEM `{payment}`)
      // for reconciliation, so it wins over the internal invoice reference.
      accountRef: intent.account_ref || intent.invoice_ref || 'PAYMENT',
      description: 'Payment',
      callbackUrl: callbackUrl(settings),
    });

    await run(
      `UPDATE payment_intents
          SET status = 'stk_sent', payer_phone = ?, checkout_request_id = ?, merchant_request_id = ?,
              result_code = NULL, result_desc = NULL, retry_count = ?, updated_at = ?
        WHERE id = ?`,
      [
        payerPhone,
        result.checkout_request_id,
        result.merchant_request_id,
        quiet ? Number(intent.retry_count || 0) : 0,
        nowIso(),
        intent.id,
      ],
    );

    if (!quiet) {
      await send(intent.session_id, chatPhone, {
        title: 'Check your phone',
        body: [
          `A payment prompt for ${formatAmount(intent.amount)} is on its way to ${displayPhone(payerPhone)}.`,
          '',
          'Enter your M-Pesa PIN on that phone now to complete the payment. If you don’t see the prompt within a minute, check the phone is on and has network — we’ll update you here either way.',
          '',
          'Your receipt will arrive here automatically once the payment succeeds.',
        ].join('\n'),
        footer: footerFor(tenant),
      });
    }

    return { ok: true, result };
  } catch (error) {
    // Keep the conversation open: the customer can reply with another number
    // in WhatsApp (or retry on the secure page) without starting over.
    await run(
      `UPDATE payment_intents SET status = 'awaiting_phone', result_desc = ?, updated_at = ? WHERE id = ?`,
      [String(error.message || error), nowIso(), intent.id],
    );
    if (!quiet) {
      await send(intent.session_id, chatPhone, {
        title: 'We couldn’t send the payment prompt',
        body: `M-Pesa could not send a payment prompt to ${displayPhone(payerPhone)}. Please make sure that number is an active M-Pesa line with network coverage.\n\nReply with an M-Pesa number to try again, or contact support if the problem continues.`,
        footer: footerFor(tenant),
      });
    }
    return { ok: false, error: error.message };
  }
}

/**
 * Handles free text while a payment is waiting for the payer's phone number.
 * Returns true when the message belonged to the payment conversation.
 */
export async function handlePaymentText({ tenantId, sessionId, fromPhone, text }) {
  const intent = await one(
    `SELECT * FROM payment_intents
      WHERE tenant_id = ? AND from_phone = ? AND status = 'awaiting_phone'
      ORDER BY updated_at DESC LIMIT 1`,
    [tenantId, fromPhone],
  );
  if (!intent) return false;

  if (Date.now() - new Date(intent.updated_at).getTime() > PENDING_TTL_MS) {
    await run(`UPDATE payment_intents SET status = 'expired', updated_at = ? WHERE id = ?`, [nowIso(), intent.id]);
    return false;
  }

  const clean = String(text || '').trim();
  // A typed PAY command belongs to the PAY handler, never to the phone-number
  // prompt - otherwise `PAY INV-123` just gets "not a valid phone number".
  if (/^pay(?:\s|$)/i.test(clean)) return false;
  if (/^(cancel|stop|exit)$/i.test(clean)) {
    await run(`UPDATE payment_intents SET status = 'cancelled', updated_at = ? WHERE id = ?`, [nowIso(), intent.id]);
    const tenant = await one(`SELECT * FROM tenants WHERE id = ?`, [intent.tenant_id]);
    await send(sessionId, fromPhone, {
      title: 'Payment cancelled',
      body: 'No payment was taken. Tap *Pay Now* on your invoice whenever you are ready.',
      footer: footerFor(tenant),
    });
    return true;
  }

  const phone = normalizePhone(clean);
  if (!phone) {
    await send(sessionId, fromPhone, {
      title: 'Enter an M-Pesa number',
      body: `"${clean.slice(0, 40)}" is not a valid phone number. Send the M-Pesa number to pay from, for example 07XX XXX XXX, or reply CANCEL.`,
    });
    return true;
  }

  await run(`UPDATE payment_intents SET session_id = ?, updated_at = ? WHERE id = ?`, [
    sessionId || intent.session_id,
    nowIso(),
    intent.id,
  ]);
  await pushForIntent({ ...intent, session_id: sessionId || intent.session_id }, phone);
  return true;
}

export async function useThisNumber({ tenantId, sessionId, fromPhone, token }) {
  const intent = await one(`SELECT * FROM payment_intents WHERE token = ? AND tenant_id = ?`, [token, tenantId]);
  if (!intent) return { ok: false, error: 'not_found' };
  if (intent.status === 'paid') return { ok: false, error: 'already_paid' };
  await run(`UPDATE payment_intents SET session_id = ?, updated_at = ? WHERE id = ?`, [
    sessionId || intent.session_id,
    nowIso(),
    intent.id,
  ]);
  return pushForIntent({ ...intent, session_id: sessionId || intent.session_id }, intent.from_phone || fromPhone);
}

export async function cancelPayment({ tenantId, fromPhone, token }) {
  const intent = token
    ? await one(`SELECT * FROM payment_intents WHERE token = ? AND tenant_id = ?`, [token, tenantId])
    : await one(
        `SELECT * FROM payment_intents WHERE tenant_id = ? AND from_phone = ? AND status IN ('created','awaiting_phone')
          ORDER BY updated_at DESC LIMIT 1`,
        [tenantId, fromPhone],
      );
  if (!intent) return { ok: false, error: 'not_found' };
  await run(`UPDATE payment_intents SET status = 'cancelled', updated_at = ? WHERE id = ?`, [nowIso(), intent.id]);
  const tenant = await one(`SELECT * FROM tenants WHERE id = ?`, [intent.tenant_id]);
  await send(intent.session_id, intent.from_phone, {
    title: 'Payment cancelled',
    body: 'No payment was taken. Tap *Pay Now* on your invoice whenever you are ready.',
    footer: footerFor(tenant),
  });
  return { ok: true };
}

/**
 * Used by the public /pay/:token page. Returns a friendly result for the page.
 */
export async function startPublicPayment({ token, phone }) {
  const intent = await one(`SELECT * FROM payment_intents WHERE token = ?`, [token]);
  if (!intent) return { ok: false, error: 'This payment link is not valid.' };
  if (intent.status === 'paid') return { ok: false, error: 'This invoice has already been paid. Thank you.' };
  const payer = normalizePhone(phone);
  if (!payer) return { ok: false, error: 'Enter a valid M-Pesa phone number, for example 07XX XXX XXX.' };

  // A page refresh must not fire a second STK prompt for the same number.
  if (
    intent.status === 'stk_sent' &&
    intent.payer_phone === payer &&
    Date.now() - new Date(intent.updated_at).getTime() < 90 * 1000
  ) {
    return {
      ok: true,
      message: `A payment prompt was already sent to ${displayPhone(payer)}. Check your phone and enter your M-Pesa PIN.`,
    };
  }

  const result = await pushForIntent(intent, payer);
  if (result.ok) {
    return { ok: true, message: `A payment prompt was sent to ${displayPhone(payer)}. Enter your M-Pesa PIN to pay.` };
  }
  if (result.error === 'not_configured') {
    return { ok: false, error: 'Online M-Pesa payments are not set up for this business yet. Please contact support.' };
  }
  return { ok: false, error: result.error || 'Could not start the payment. Please try again.' };
}

async function sendReceipt(intent) {
  const tenant = await one(`SELECT * FROM tenants WHERE id = ?`, [intent.tenant_id]);
  if (!tenant) return;

  const data = {
    customer_name: intent.customer_name || '',
    amount: intent.amount != null ? String(intent.amount) : '',
    receipt_number: intent.mpesa_receipt || '',
    invoice_ref: intent.invoice_ref || '',
    account_ref: intent.account_ref || '',
    payment_date: new Date().toISOString().slice(0, 10),
    service_status: 'Active',
  };

  const messageId = newId();
  const template = await one(`SELECT body FROM templates WHERE tenant_id = ? AND type = 'receipt'`, [tenant.id]);
  const rendered = renderMessage({
    type: 'receipt',
    data,
    tenant,
    messageId,
    templateBody: template?.body || null,
  });

  let waId = null;
  try {
    let image = null;
    try {
      const { buildDocumentMessage } = await import('../documents/proof.js');
      image = await buildDocumentMessage({ tenant, type: 'receipt', data, rendered });
    } catch (imageError) {
      console.warn('[payments] receipt image failed:', imageError.message);
    }
    waId = await manager.sendRendered(intent.session_id, intent.from_phone, rendered, { image });
    console.log(`[payments] receipt ${intent.mpesa_receipt || intent.id} accepted as ${waId || 'unknown'}`);
  } catch (error) {
    console.warn('[payments] receipt send failed:', error.message);
  }

  if (intent.api_key_id) {
    await run(
      `INSERT INTO messages
        (id, tenant_id, api_key_id, type, to_phone, caller_reference, payload, rendered, status, wa_message_id, attempts, created_at, updated_at)
       VALUES (?, ?, ?, 'receipt', ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      [
        messageId,
        tenant.id,
        intent.api_key_id,
        intent.from_phone,
        `pay-${intent.id}`,
        JSON.stringify({ data, payment_intent_id: intent.id }),
        JSON.stringify(rendered),
        waId ? 'sent' : 'failed',
        waId,
        nowIso(),
        nowIso(),
      ],
    ).catch(() => {});
  }
}

/**
 * Called from the M-Pesa callback. Idempotent: a repeated callback for an
 * already-paid intent does not send a second receipt.
 */
export async function finalizePayment(parsed) {
  if (!parsed?.checkout_request_id) return { ok: false, error: 'missing_checkout_id' };

  const intent = await one(`SELECT * FROM payment_intents WHERE checkout_request_id = ? LIMIT 1`, [
    parsed.checkout_request_id,
  ]);
  if (!intent) {
    console.warn('[payments] callback for unknown checkout id:', parsed.checkout_request_id);
    return { ok: false, error: 'unknown_intent' };
  }
  if (intent.status === 'paid') return { ok: true, duplicate: true };

  const success = String(parsed.result_code) === '0' && Boolean(parsed.mpesa_receipt);
  if (success) {
    const payerPhone = parsed.payer_phone || intent.from_phone;
    await run(
      `UPDATE payment_intents
          SET status = 'paid', mpesa_receipt = ?, result_code = ?, result_desc = ?,
              payer_phone = ?, paid_at = ?, updated_at = ?
        WHERE id = ?`,
      [
        parsed.mpesa_receipt,
        String(parsed.result_code),
        parsed.result_desc || 'Success',
        payerPhone,
        nowIso(),
        nowIso(),
        intent.id,
      ],
    );
    await emitPaymentEvent(
      { ...intent, payer_phone: payerPhone, mpesa_receipt: parsed.mpesa_receipt, result_code: parsed.result_code, result_desc: parsed.result_desc },
      'payment_succeeded',
      { mpesa_receipt: parsed.mpesa_receipt, result_code: parsed.result_code, result_desc: parsed.result_desc || 'Success', status: 'paid', payer_phone: payerPhone },
    );
    await sendReceipt({ ...intent, mpesa_receipt: parsed.mpesa_receipt, payer_phone: payerPhone }).catch((error) => {
      console.warn('[payments] receipt delivery failed:', error.message);
    });
    return { ok: true };
  }

  const code = String(parsed.result_code);
  const retries = Number(intent.retry_count || 0);
  const payerPhone = intent.payer_phone || intent.from_phone;

  // Transient failures (prompt never reached/completed on the phone) are
  // retried silently - the customer already gave us the number, so there is
  // no need to ask again or alarm them after the first timeout.
  if (TRANSIENT_CODES.has(code) && retries < MAX_AUTO_RETRIES) {
    await run(
      `UPDATE payment_intents
          SET status = 'stk_sent', result_code = ?, result_desc = ?, retry_count = ?,
              checkout_request_id = NULL, updated_at = ?
        WHERE id = ?`,
      [code, parsed.result_desc || 'Payment failed', retries + 1, nowIso(), intent.id],
    );
    console.log(
      `[payments] intent ${intent.id} failed (${code}); silent retry ${retries + 1}/${MAX_AUTO_RETRIES} in ${AUTO_RETRY_DELAY_MS / 1000}s`,
    );
    const timer = setTimeout(async () => {
      try {
        const fresh = await one(`SELECT * FROM payment_intents WHERE id = ?`, [intent.id]);
        if (!fresh || fresh.status === 'paid' || fresh.status === 'cancelled' || fresh.checkout_request_id) {
          console.log(`[payments] auto-retry skipped for intent ${intent.id} (status ${fresh?.status || 'gone'})`);
          return;
        }
        const result = await pushForIntent(fresh, fresh.payer_phone || fresh.from_phone, { quiet: true });
        if (!result.ok) await notifyFailure(fresh, code, parsed.result_desc);
      } catch (error) {
        console.warn('[payments] auto-retry failed:', error.message);
      }
    }, AUTO_RETRY_DELAY_MS);
    timer.unref?.();
    return { ok: true, retry_scheduled: true };
  }

  // Retries exhausted (or a non-transient failure): tell the customer in plain
  // language what happened and how to recover. Keep the conversation open so
  // the next typed number starts a fresh prompt without resending PAY.
  await run(
    `UPDATE payment_intents SET status = 'awaiting_phone', result_code = ?, result_desc = ?, retry_count = 0, updated_at = ? WHERE id = ?`,
    [code, parsed.result_desc || 'Payment failed', nowIso(), intent.id],
  );
  await notifyFailure({ ...intent, payer_phone: payerPhone }, code, parsed.result_desc);
  return { ok: true };
}
