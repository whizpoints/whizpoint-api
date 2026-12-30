/**
 * Isolated check for support-group notifications, technician assignment and
 * the WhatsApp Management / Team / Tickets pages. Uses a throwaway SQLite file
 * and stubs the Baileys socket; no live WhatsApp messages are sent.
 *
 *   npm run test:tickets
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wp-tickets-'));
process.env.TURSO_DATABASE_URL = `file:${path.join(tmpDir, 'test.db')}`;
process.env.TURSO_AUTH_TOKEN = '';

const { initDb, one, run, client } = await import('../src/db.js');
const { manager } = await import('../src/wa/manager.js');
const { notifyGroupNewTicket, notifyTicketAssigned, ticketRef, formatDuration } = await import('../src/tickets/notify.js');
const { sessionPage, ticketsPage, ticketDetailPage, teamPage } = await import('../src/views/pages.js');

await initDb();

const tenantId = 't_TESTTENANT01';
const sessionId = 'sess_TEST01';
const stamp = new Date().toISOString();
await run(
  `INSERT INTO tenants (id, name, business_name, timezone, created_at) VALUES (?, ?, ?, ?, ?)`,
  [tenantId, 'Test ISP', 'Test ISP', 'Africa/Nairobi', stamp],
);
await run(
  `INSERT INTO wa_sessions (id, tenant_id, phone, status, created_at, updated_at)
   VALUES (?, ?, ?, 'online', ?, ?)`,
  [sessionId, tenantId, '254754783683', stamp, stamp],
);
await run(
  `INSERT INTO wa_groups (session_id, jid, subject, participant_count, updated_at)
   VALUES (?, ?, ?, ?, ?)`,
  [sessionId, '123456789-123456@g.us', 'ISP Support Team', 4, new Date().toISOString()],
);
await run(
  `INSERT INTO users (id, tenant_id, email, full_name, password_hash, role, is_technician, created_at)
   VALUES (?, ?, ?, ?, 'test-hash', 'staff', 1, ?)`,
  ['u_TECH01', tenantId, 'jane@example.com', 'Jane Wanjiku', stamp],
);

const groupJid = '123456789-123456@g.us';
await run(`UPDATE tenants SET support_group_jid = ?, support_group_name = ?, support_group_session_id = ? WHERE id = ?`, [
  groupJid,
  'ISP Support Team',
  sessionId,
  tenantId,
]);

const sent = [];
manager.statusOf = () => 'online';
manager.sendRendered = async (sid, target, rendered) => {
  sent.push({ sid, target, rendered });
  return `WAID-${sent.length}`;
};
manager.sendText = async (sid, target, text) => {
  sent.push({ sid, target, text });
  return `WAID-${sent.length}`;
};

const ticket = {
  id: 'a1b2c3d4e5f60718',
  tenant_id: tenantId,
  customer_name: 'Josphat Mburu',
  customer_phone: '254740841168',
  subject: 'No connection since morning',
  category: 'connection',
  message: 'My internet is down and I cannot log in to the customer portal.',
  status: 'new',
  priority: 'normal',
  created_at: new Date().toISOString(),
};

assert.equal(ticketRef(ticket), 'TKT-A1B2C3D4');
assert.equal(formatDuration(60), '1 hour');
assert.equal(formatDuration(1440), '24 hours');

const tenant = await one(`SELECT * FROM tenants WHERE id = ?`, [tenantId]);
const newResult = await notifyGroupNewTicket({ tenant, ticket });
assert.equal(newResult.sent, true);
const groupMsg = sent.at(-1);
assert.equal(groupMsg.target, groupJid);
assert.match(groupMsg.rendered.body, /TKT-A1B2C3D4/);
assert.match(groupMsg.rendered.body, /Josphat Mburu/);
assert.match(groupMsg.rendered.body, /No connection since morning/);
assert.deepEqual(
  groupMsg.rendered.buttons.map((b) => b.text),
  ['View Ticket', 'Assign Technician', 'Copy Phone'],
);
const { config } = await import('../src/config.js');
assert.equal(groupMsg.rendered.buttons[0].url, `${config.publicUrl}/dashboard/tickets/TKT-A1B2C3D4`);
assert.equal(groupMsg.rendered.buttons[1].url, `${config.publicUrl}/dashboard/tickets/TKT-A1B2C3D4?assign=1`);
assert.equal(groupMsg.rendered.buttons[2].code, '254740841168');

const dueAt = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
const assignResult = await notifyTicketAssigned({
  tenant,
  ticket,
  assignee: { id: 'u_TECH01', email: 'jane@example.com', full_name: 'Jane Wanjiku' },
  actor: 'admin@whizpoint.app',
  slaMinutes: 120,
  dueAt,
});
assert.deepEqual(assignResult, { customer: true, group: true });
const customerMsg = sent.at(-2);
const assignGroupMsg = sent.at(-1);
assert.equal(customerMsg.target, '254740841168');
assert.match(customerMsg.rendered.body, /Jane Wanjiku/);
assert.match(customerMsg.rendered.body, /2 hours/);
assert.equal(assignGroupMsg.target, groupJid);
assert.match(assignGroupMsg.rendered.body, /Jane Wanjiku/);
assert.match(assignGroupMsg.rendered.body, /admin@whizpoint.app/);
assert.match(assignGroupMsg.rendered.body, /2 hours/);

// Opt-outs are respected.
await run(`UPDATE tenants SET group_ticket_notify = 0, group_assign_notify = 0, ticket_reveal_technician = 0 WHERE id = ?`, [tenantId]);
const optedOutTenant = await one(`SELECT * FROM tenants WHERE id = ?`, [tenantId]);
assert.equal((await notifyGroupNewTicket({ tenant: optedOutTenant, ticket })).reason, 'no_group');
sent.length = 0;
await notifyTicketAssigned({
  tenant: optedOutTenant,
  ticket,
  assignee: { email: 'jane@example.com', full_name: 'Jane Wanjiku' },
  actor: 'admin@whizpoint.app',
  slaMinutes: 60,
  dueAt,
});
assert.equal(sent.length, 1);
assert.equal(sent[0].target, '254740841168');
assert.doesNotMatch(sent[0].rendered.body, /Jane Wanjiku/);

const user = {
  id: 'u_OWNER01',
  userId: 'u_OWNER01',
  email: 'admin@whizpoint.app',
  tenantId,
  tenant: { id: tenantId, name: 'Test ISP', businessName: 'Test ISP', timezone: 'Africa/Nairobi' },
};

const sessionHtml = sessionPage({
  user,
  sessions: await import('../src/db.js').then((db) => db.all(`SELECT * FROM wa_sessions WHERE tenant_id = ?`, [tenantId])),
  events: [],
  groups: await import('../src/db.js').then((db) => db.all(`SELECT * FROM wa_groups WHERE session_id = ?`, [sessionId])),
  groupSettings: optedOutTenant,
  query: {},
  workerEnabled: false,
});
assert.match(sessionHtml, /WhatsApp Management/);
assert.match(sessionHtml, /ISP Support Team/);
assert.match(sessionHtml, /123456789-123456@g\.us/);

const ticketsHtml = ticketsPage({
  user,
  rows: [{ ...ticket, assignee_email: 'jane@example.com', sla_due_at: dueAt, sla_minutes: 120 }],
  staff: [{ id: 'u_TECH01', email: 'jane@example.com' }],
  technicians: [{ id: 'u_TECH01', email: 'jane@example.com', full_name: 'Jane Wanjiku' }],
  filters: { status: '', priority: '', assignee: '' },
  stats: { total: 1, newCount: 1, openCount: 0, resolvedCount: 0, unassigned: 0 },
  query: {},
  page: 1,
  hasNext: false,
});
assert.match(ticketsHtml, /href="\/dashboard\/tickets\/TKT-A1B2C3D4"/);
assert.match(ticketsHtml, /Open &rarr;/);
assert.doesNotMatch(ticketsHtml, /<details/);

const detailHtml = ticketDetailPage({
  user,
  ticket: { ...ticket, assignee_email: 'jane@example.com', sla_due_at: dueAt, sla_minutes: 120 },
  staff: [{ id: 'u_TECH01', email: 'jane@example.com' }],
  technicians: [{ id: 'u_TECH01', email: 'jane@example.com', full_name: 'Jane Wanjiku' }],
  query: { assign: '1' },
});
assert.match(detailHtml, /Customer message/);
assert.match(detailHtml, /My internet is down and I cannot log in to the customer portal\./);
assert.match(detailHtml, /Assign &amp; update/);
assert.match(detailHtml, /Jane Wanjiku \(jane@example\.com\)/);
assert.match(detailHtml, /Response duration/);
assert.match(detailHtml, /action="\/dashboard\/tickets\/TKT-A1B2C3D4\/update"/);
assert.match(detailHtml, /action="\/dashboard\/tickets\/TKT-A1B2C3D4\/reply"/);

const teamHtml = teamPage({
  user,
  users: [
    {
      id: 'u_TECH01', tenant_id: tenantId, email: 'jane@example.com', full_name: 'Jane Wanjiku',
      role: 'staff', is_admin: 0, is_suspended: 0, is_technician: 1, created_at: new Date().toISOString(),
    },
  ],
  tenants: [],
  isPlatformAdmin: false,
  revealReset: null,
  query: {},
});
assert.match(teamHtml, /Register as technician|Remove technician/);
assert.match(teamHtml, /technician/);

await client.close();
try {
  fs.rmSync(tmpDir, { recursive: true, force: true });
} catch {
  // SQLite file handle can linger briefly on Windows; temp dir is disposable.
}
console.log('PASS: support tickets / WhatsApp group notifications (all checks passed)');
