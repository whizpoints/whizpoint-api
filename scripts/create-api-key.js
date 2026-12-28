import 'dotenv/config';
import { initDb, all, one, run, nowIso, audit } from '../src/db.js';
import { config } from '../src/config.js';
import { randomApiKey, randomToken, sha256Hex, encryptJson } from '../src/crypto.js';
import { MESSAGE_TYPE_KEYS, isMessageType } from '../src/messages/types.js';

/* Create a dashboard-equivalent API key from the CLI. The plaintext key and
   webhook secret are printed once; only their hashes/encrypted form are stored.

   Usage:
     node scripts/create-api-key.js --name "ISP Panel"
     node scripts/create-api-key.js --name "ISP Panel" --webhook-url https://isp.example.com/whizpoint
     node scripts/create-api-key.js --name "ISP Panel" --types invoice,receipt --rate 120
*/

function arg(name, fallback = '') {
  const flag = `--${name}`;
  const index = process.argv.indexOf(flag);
  return index >= 0 ? String(process.argv[index + 1] || '').trim() : fallback;
}

async function main() {
  await initDb();

  const name = arg('name', 'ISP Management Integration');
  const webhookUrl = arg('webhook-url', '');
  if (webhookUrl) {
    let parsed;
    try {
      parsed = new URL(webhookUrl);
    } catch {
      throw new Error('--webhook-url must be a valid http(s) URL');
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('--webhook-url must be http(s)');
    }
  }

  const requestedTypes = arg('types', '');
  const types = requestedTypes
    ? requestedTypes.split(',').map((t) => t.trim()).filter((t) => {
        if (!isMessageType(t)) throw new Error(`Unknown message type: ${t}`);
        return true;
      })
    : MESSAGE_TYPE_KEYS;
  if (!types.length) throw new Error('No valid message types provided');

  const rate = Math.min(600, Math.max(1, Number(arg('rate', config.rateLimitPerMinute)) || config.rateLimitPerMinute));

  const tenants = await all(`SELECT * FROM tenants ORDER BY created_at ASC LIMIT 10`);
  const tenant = arg('tenant')
    ? tenants.find((t) => t.id === arg('tenant') || t.slug === arg('tenant'))
    : tenants[0];
  if (!tenant) throw new Error('No tenant found');

  const sessions = await all(`SELECT * FROM wa_sessions WHERE tenant_id = ? ORDER BY updated_at DESC`, [tenant.id]);
  const sessionId = arg('session');
  let session = sessionId ? sessions.find((s) => s.id === sessionId) : sessions.find((s) => s.status === 'online') || sessions[0];
  if (sessionId && !session) throw new Error(`Session not found for tenant ${tenant.id}: ${sessionId}`);
  if (session?.status === 'revoked') throw new Error('Selected WhatsApp session is revoked');

  const apiKey = randomApiKey();
  const secret = randomToken(24);
  const id = `key_${randomToken(8).replace(/[^a-z0-9]/gi, '').slice(0, 12)}`;

  await run(
    `INSERT INTO api_keys
      (id, tenant_id, name, key_prefix, key_hash, session_id, webhook_url, webhook_secret_enc, allowed_types, rate_limit_per_min, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)`,
    [
      id,
      tenant.id,
      name,
      apiKey.slice(0, 15),
      sha256Hex(apiKey),
      session?.id || null,
      webhookUrl || null,
      encryptJson({ secret }, config.encryptionKey),
      JSON.stringify(types),
      rate,
      nowIso(),
    ],
  );

  await audit(tenant.id, 'cli', 'api_key.create', { id, name });

  console.log(JSON.stringify({
    id,
    name,
    tenant_id: tenant.id,
    api_key: apiKey,
    webhook_secret: secret,
    webhook_url: webhookUrl || null,
    session: session ? { id: session.id, phone: session.phone, status: session.status } : null,
    allowed_types: types,
    rate_limit_per_min: rate,
    base_url: config.publicUrl,
    note: 'Shown once. Store the API key and webhook secret securely on your server.',
  }, null, 2));
}

main().catch((error) => {
  console.error('[create-api-key] failed:', error.message);
  process.exit(1);
});
