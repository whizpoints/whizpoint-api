import { one, run, nowIso } from '../db.js';
import { newId } from '../db.js';
import { renderMessage } from './render.js';
import { validateMessageInput, allowedTypesFor } from './types.js';
import { adaptPanelMessage } from './panelAdapter.js';

function cleanReference(value) {
  if (value == null) return '';
  return String(value).trim();
}

export function publicMessage(row) {
  if (!row) return null;
  let payload = {};
  let rendered = {};
  try {
    payload = JSON.parse(row.payload || '{}');
  } catch {
    payload = {};
  }
  try {
    rendered = JSON.parse(row.rendered || '{}');
  } catch {
    rendered = {};
  }
  return {
    id: row.id,
    type: row.type,
    to: row.to_phone,
    reference: row.caller_reference,
    status: row.status,
    wa_message_id: row.wa_message_id,
    attempts: row.attempts,
    error: row.error,
    created_at: row.created_at,
    updated_at: row.updated_at,
    payload,
    rendered,
  };
}

export async function createOutboundMessage({ tenant, apiKey, to, type, reference, data, customerId = null, campaignId = null }) {
  const cleanRef = cleanReference(reference);
  if (!cleanRef) {
    return { error: 'reference is required and must identify this message uniquely' };
  }
  if (cleanRef.length > 120) {
    return { error: 'reference is too long (max 120 characters)' };
  }
  if (/[\r\n]/.test(cleanRef)) {
    return { error: 'reference must not contain line breaks' };
  }

  const existing = await one(`SELECT * FROM messages WHERE api_key_id = ? AND caller_reference = ?`, [
    apiKey.id,
    cleanRef,
  ]);
  if (existing) return { message: existing, duplicate: true };

  // Respect the API key's allowed types: a key restricted to `custom` (or to
  // non-payment types) never gets silently upgraded to a payable message.
  const allowedTypes = apiKey ? allowedTypesFor(apiKey) : null;
  const adapted = adaptPanelMessage({ type, data, to, reference: cleanRef, allowedTypes });
  const finalType = adapted.type;
  const finalData = adapted.data;

  const errors = validateMessageInput(finalType, finalData);
  if (errors.length) return { error: errors.join('; '), details: errors };

  const template = adapted.rawText
    ? { body: '{{text}}' }
    : await one(`SELECT body FROM templates WHERE tenant_id = ? AND type = ?`, [tenant.id, finalType]);
  const messageId = newId();
  const rendered = renderMessage({
    type: finalType,
    data: finalData,
    tenant,
    messageId,
    templateBody: template?.body || null,
  });

  try {
    await run(
      `INSERT INTO messages
        (id, tenant_id, api_key_id, type, to_phone, caller_reference, payload, rendered, status, attempts, customer_id, campaign_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'queued', 0, ?, ?, ?, ?)`,
      [
        messageId,
        tenant.id,
        apiKey.id,
        finalType,
        to,
        cleanRef,
        JSON.stringify({
          data: finalData,
          ...(adapted.adapter ? { raw_text: true, adapter: adapted.adapter } : {}),
        }),
        JSON.stringify(rendered),
        customerId || null,
        campaignId || null,
        nowIso(),
        nowIso(),
      ],
    );
  } catch (error) {
    const duplicate = await one(`SELECT * FROM messages WHERE api_key_id = ? AND caller_reference = ?`, [
      apiKey.id,
      cleanRef,
    ]);
    if (duplicate) return { message: duplicate, duplicate: true };
    return { error: `Could not store message: ${error.message}` };
  }

  const row = await one(`SELECT * FROM messages WHERE id = ?`, [messageId]);
  return { message: row, duplicate: false };
}

export async function resendMessage(original, actor) {
  const messageId = newId();
  const reference = `${original.caller_reference || original.id}-r${messageId.slice(0, 6)}`;
  let payload = {};
  try {
    payload = JSON.parse(original.payload || '{}');
  } catch {
    payload = {};
  }
  const template = payload.raw_text
    ? { body: '{{text}}' }
    : await one(`SELECT body FROM templates WHERE tenant_id = ? AND type = ?`, [
        original.tenant_id,
        original.type,
      ]);
  const tenant = await one(`SELECT * FROM tenants WHERE id = ?`, [original.tenant_id]);
  const rendered = renderMessage({
    type: original.type,
    data: payload.data || {},
    tenant,
    messageId,
    templateBody: template?.body || null,
  });
  await run(
    `INSERT INTO messages
      (id, tenant_id, api_key_id, type, to_phone, caller_reference, payload, rendered, status, attempts, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'queued', 0, ?, ?)`,
    [
      messageId,
      original.tenant_id,
      original.api_key_id,
      original.type,
      original.to_phone,
      reference,
      JSON.stringify(payload),
      JSON.stringify(rendered),
      nowIso(),
      nowIso(),
    ],
  );
  return { messageId, reference, actor };
}
