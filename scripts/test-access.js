import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wp-roles-'));
process.env.TURSO_DATABASE_URL = `file:${path.join(tmpDir, 'roles.db')}`;
process.env.TURSO_AUTH_TOKEN = '';
process.env.PORT = '4398';
process.env.PUBLIC_URL = 'http://localhost:4399';
process.env.ADMIN_EMAILS = 'dev@whizpoint.app';
process.env.WHATSAPP_WORKER = 'off';

const db = await import('../src/db.js');
const { randomToken } = await import('../src/crypto.js');
const { hashSessionToken } = await import('../src/auth.js');

await db.initDb();
const stamp = new Date().toISOString();
const t1 = 't_TENANT01';
const t2 = 't_TENANT02';
const ownerId = 'u_OWNER01';
const staffId = 'u_STAFF01';
const platformId = 'u_PLATFORM1';
const otherUserId = 'u_OTHER01';
const ticketId = 'a1b2c3d4e5f60718';
const otherTicketId = 'b2c3d4e5f6071809';

await db.run(`INSERT INTO tenants (id, name, business_name, created_at) VALUES (?, ?, ?, ?)`, [t1, 'Alpha ISP', 'Alpha ISP', stamp]);
await db.run(`INSERT INTO tenants (id, name, business_name, created_at) VALUES (?, ?, ?, ?)`, [t2, 'Beta ISP', 'Beta ISP', stamp]);
for (const [id, tenant, email, role, isAdmin] of [
  [ownerId, t1, 'owner@alpha.com', 'owner', 0],
  [staffId, t1, 'tech@alpha.com', 'staff', 0],
  [platformId, t1, 'dev@whizpoint.app', 'owner', 1],
  [otherUserId, t2, 'secret@beta.com', 'owner', 0],
]) {
  await db.run(`INSERT INTO users (id, tenant_id, email, password_hash, role, is_admin, created_at) VALUES (?, ?, ?, 'hash', ?, ?, ?)`, [
    id, tenant, email, role, isAdmin, stamp,
  ]);
}
await db.run(`INSERT INTO tickets (id, tenant_id, customer_name, customer_phone, subject, message, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, [
  ticketId, t1, 'Josphat', '254740841168', 'No connection', 'Unassigned ticket body.', stamp, stamp,
]);
await db.run(`INSERT INTO tickets (id, tenant_id, customer_name, customer_phone, subject, message, assigned_user_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, [
  otherTicketId, t1, 'Mary', '254711223344', 'Other ticket', 'Assigned to owner.', ownerId, stamp, stamp,
]);

const cookies = {};
for (const [key, userId] of [['owner', ownerId], ['staff', staffId], ['platform', platformId]]) {
  const token = randomToken(32);
  await db.run(`INSERT INTO auth_sessions (token_hash, user_id, tenant_id, expires_at, created_at) VALUES (?, ?, ?, ?, ?)`, [
    hashSessionToken(token), userId, t1, new Date(Date.now() + 86400000).toISOString(), stamp,
  ]);
  cookies[key] = `wp_session=${encodeURIComponent(token)}`;
}

const { buildApp } = await import('../server.js');
const server = buildApp().listen(4399);
const get = (who, pathname) => fetch('http://localhost:4399' + pathname, { headers: { cookie: cookies[who] }, redirect: 'manual' });
const post = (who, pathname, body = '') => fetch('http://localhost:4399' + pathname, {
  method: 'POST', headers: { cookie: cookies[who], 'content-type': 'application/x-www-form-urlencoded' }, body, redirect: 'manual',
});

// Staff: tickets only.
assert.match((await get('staff', '/dashboard')).headers.get('location'), /\/dashboard\/tickets/);
assert.match((await get('staff', '/dashboard/logs')).headers.get('location'), /\/dashboard\/tickets/);
assert.match((await get('staff', '/dashboard/team')).headers.get('location'), /\/dashboard\/tickets/);
assert.match((await get('staff', '/dashboard/session')).headers.get('location'), /\/dashboard\/tickets/);
assert.match((await get('staff', '/dashboard/api-keys')).headers.get('location'), /\/dashboard\/tickets/);
assert.match((await get('staff', '/docs')).headers.get('location'), /\/dashboard\/tickets/);
assert.match((await get('staff', '/linker')).headers.get('location'), /\/dashboard\/tickets/);
const staffTickets = await (await get('staff', '/dashboard/tickets')).text();
assert.match(staffTickets, /Support Tickets/);
assert.doesNotMatch(staffTickets, /System Logs|Team &amp; Users|WhatsApp Management|API Keys|Integration Docs/);
assert.match(staffTickets, /TKT-A1B2C3D4/);
assert.doesNotMatch(staffTickets, /TKT-B2C3D4E5/);
assert.equal((await get('staff', '/dashboard/tickets/TKT-B2C3D4E5')).status, 302);

// Platform: overview + session status + logs, read-only, no other businesses' users.
const platOverview = await (await get('platform', '/dashboard')).text();
assert.match(platOverview, /Linked WhatsApp sessions/);
assert.doesNotMatch(platOverview, /Create API key|Message log|Team &amp; Users|Integration Docs|secret@beta\.com/);
assert.equal((await get('platform', '/dashboard/logs')).status, 200);
const platSession = await (await get('platform', '/dashboard/session')).text();
assert.match(platSession, /Session Status/);
assert.doesNotMatch(platSession, /Claim a session|Pull groups|Copy key|Unlink/);
assert.match((await post('platform', '/dashboard/session/claim', 'session_key=whizpoint!abc123def456')).headers.get('location'), /read-only/);
assert.match((await get('platform', '/dashboard/team')).headers.get('location'), /\/dashboard\/logs/);
assert.match((await get('platform', '/dashboard/tickets')).headers.get('location'), /\/dashboard\/logs/);
assert.match((await get('platform', '/dashboard/api-keys')).headers.get('location'), /\/dashboard\/logs/);
assert.match((await get('platform', '/linker')).headers.get('location'), /\/dashboard\/logs/);

// Owner: full workspace, but only own tenant's users.
const ownerTeam = await (await get('owner', '/dashboard/team')).text();
assert.match(ownerTeam, /owner@alpha\.com/);
assert.match(ownerTeam, /tech@alpha\.com/);
assert.doesNotMatch(ownerTeam, /secret@beta\.com/);
assert.equal((await get('owner', '/dashboard/logs')).status, 200);
assert.equal((await get('owner', '/dashboard/session')).status, 200);

server.close();
await db.client.close();
try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
console.log('PASS: role-based access (staff tickets-only, platform minimal/read-only, owner own-tenant only)');
process.exit(0);
