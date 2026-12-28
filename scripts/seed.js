import 'dotenv/config';
import { initDb, one, run, nowIso } from '../src/db.js';
import { hashPassword, randomApiKey, randomToken, sha256Hex } from '../src/crypto.js';
import { MESSAGE_TYPE_KEYS } from '../src/messages/types.js';

function shortId(prefix) {
  return `${prefix}_${randomToken(9).replace(/[^a-z0-9]/gi, '').slice(0, 12)}`;
}

async function main() {
  await initDb();

  const email = String(process.env.ADMIN_EMAIL || 'admin@whizpoint.local').trim().toLowerCase();
  const password = String(process.env.ADMIN_PASSWORD || 'WhizpointAdmin123!');
  const business = String(process.env.BUSINESS_NAME || 'Whizpoint Test ISP').trim();
  const createdAt = nowIso();

  let user = await one(`SELECT * FROM users WHERE email = ?`, [email]);
  let tenantId;

  if (user) {
    tenantId = user.tenant_id;
    console.log(`[seed] account already exists: ${email}`);
  } else {
    tenantId = shortId('t');
    const userId = shortId('u');
    await run(
      `INSERT INTO tenants (id, name, business_name, timezone, created_at) VALUES (?, ?, ?, 'Africa/Nairobi', ?)`,
      [tenantId, business, business, createdAt],
    );
    await run(
      `INSERT INTO users (id, tenant_id, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, 'owner', ?)`,
      [userId, tenantId, email, hashPassword(password), createdAt],
    );
    console.log('[seed] created account');
    console.log(`        email:    ${email}`);
    console.log(`        password: ${password}`);
  }

  const shouldCreateKey =
    process.env.SEED_API_KEY !== 'off' && (process.env.NODE_ENV !== 'production' || process.env.SEED_API_KEY === 'on');

  if (shouldCreateKey) {
    const existing = await one(
      `SELECT id, key_prefix FROM api_keys WHERE tenant_id = ? AND status = 'active' LIMIT 1`,
      [tenantId],
    );
    if (existing) {
      console.log(`[seed] active API key already present (${existing.key_prefix}…). Not creating another.`);
    } else {
      const apiKey = randomApiKey();
      const id = shortId('key');
      await run(
        `INSERT INTO api_keys
          (id, tenant_id, name, key_prefix, key_hash, session_id, webhook_url, webhook_secret_enc, allowed_types, rate_limit_per_min, status, created_at)
         VALUES (?, ?, 'Seed test key', ?, ?, NULL, NULL, NULL, ?, 120, 'active', ?)`,
        [
          id,
          tenantId,
          apiKey.slice(0, 15),
          sha256Hex(apiKey),
          JSON.stringify(MESSAGE_TYPE_KEYS),
          createdAt,
        ],
      );
      console.log('[seed] created an API key (bound to no session yet):');
      console.log(`        ${apiKey}`);
      console.log('[seed] copy it into WHIZPOINT_API_KEY, then bind it to a session in the dashboard.');
      console.log('[seed] this key is shown once. Revoke and recreate if it leaks.');
    }
  } else {
    console.log('[seed] skipped API key creation (SEED_API_KEY=off or production without SEED_API_KEY=on)');
  }

  console.log('[seed] done.');
  console.log(`[seed] open ${process.env.PUBLIC_URL || `http://localhost:${process.env.PORT || 3000}`}/login`);
}

main().catch((error) => {
  console.error('[seed] failed:', error);
  process.exit(1);
});
