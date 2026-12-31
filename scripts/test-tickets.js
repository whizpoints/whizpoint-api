/**
 * Isolated end-to-end check for the upgraded support experience:
 *  - public support page (two-column branded, chips, pre-fill, sticky mobile CTA)
 *  - customer confirmation + group alert + offline retry queue
 *  - lightweight technicians directory (name + WhatsApp number only) + legacy migration
 *  - 3-way assignment + hashed/encrypted no-login technician token + revocation
 *  - colour-coded tickets board, quick-filter tabs, one-click assign, mobile cards
 *  - ticket timeline, quick status/reply updates, and one-tap CSAT rating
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
process.env.WHATSAPP_WORKER = 'off';

const { initDb, one, all, run, client } = await import('../src/db.js');
const { manager } = await import('../src/wa/manager.js');
const { config } = await import('../src/config.js');
const {
  notifyGroupNewTicket,
  notifyCustomerTicketReceived,
  ticketRef,
  formatDuration,
} = await import('../src/tickets/notify.js');
const {
  listTechnicians,
  createTechnician,
  updateTechnician,
  deleteTechnician,
} = await import('../src/tickets/technicians.js');
const {
  assignTicket,
  sendTicketReply,
  setTicketStatus,
  recordCsat,
  csatUrlFor,
} = await import('../src/tickets/service.js');
const { resolveTicketToken, activeTokenForTicket, resolveCustomerToken } = await import('../src/tickets/tokens.js');
const { ticketEvents } = await import('../src/tickets/timeline.js');
const { processReminders } = await import('../src/tickets/worker.js');
const { supportPage } = await import('../src/views/support.js');
const { techniciansPage } = await import('../src/views/technicians-admin.js');
const { technicianTicketPage, technicianClaimedPage, customerTicketPage, csatPage } = await import('../src/views/technician.js');
const { sessionPage, ticketsPage, ticketDetailPage } = await import('../src/views/pages.js');
const { renderMessage } = await import('../src/messages/render.js');

await initDb();

const tenantId = 't_TESTTENANT01';
const sessionId = 'sess_TEST01';
const stamp = new Date().toISOString();
const groupJid = '123456789-123456@g.us';

await run(
  `INSERT INTO tenants (id, name, business_name, timezone, support_group_jid, support_group_name, support_group_session_id, created_at)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  [tenantId, 'Test ISP', 'Test ISP', 'Africa/Nairobi', groupJid, 'ISP Support Team', sessionId, stamp],
);
await run(
  `INSERT INTO wa_sessions (id, tenant_id, phone, status, created_at, updated_at)
   VALUES (?, ?, ?, 'online', ?, ?)`,
  [sessionId, tenantId, '254754783683', stamp, stamp],
);
await run(
  `INSERT INTO wa_groups (session_id, jid, subject, participant_count, updated_at)
   VALUES (?, ?, ?, ?, ?)`,
  [sessionId, groupJid, 'ISP Support Team', 4, stamp],
);
// Legacy technician login user should migrate automatically on initDb().
await run(
  `INSERT INTO users (id, tenant_id, email, full_name, password_hash, role, is_technician, created_at)
   VALUES (?, ?, ?, ?, 'test-hash', 'staff', 1, ?)`,
  ['u_TECH01', tenantId, 'jane@example.com', 'Jane Wanjiku', stamp],
);
await run(
  `INSERT INTO tickets (id, tenant_id, customer_name, customer_phone, subject, category, message, status, priority, assigned_user_id, created_at, updated_at)
   VALUES (?, ?, ?, ?, ?, ?, ?, 'new', 'normal', 'u_TECH01', ?, ?)`,
  ['legacy0000000001', tenantId, 'Legacy Customer', '254700111222', 'Legacy issue', 'connection', 'Migrated assignment check.', stamp, stamp],
);
await initDb();
const migrated = await one(`SELECT * FROM technicians WHERE legacy_user_id = 'u_TECH01'`);
assert.ok(migrated, 'Legacy is_technician user should migrate into technicians table');
const migratedTicket = await one(`SELECT * FROM tickets WHERE id = 'legacy0000000001'`);
assert.equal(migratedTicket.assigned_technician_id, migrated.id);

// Lightweight technician CRUD & phone normalisation.
const techARes = await createTechnician({ tenantId, name: 'Kelvin Ochieng', whatsappPhone: '0740 841 168', actor: 'owner@test.com' });
assert.equal(techARes.ok, true);
assert.equal(techARes.technician.whatsapp_phone, '254740841168');
const dupRes = await createTechnician({ tenantId, name: 'Duplicate Tech', whatsappPhone: '+254740841168', actor: 'owner@test.com' });
assert.equal(dupRes.ok, false);
const techBRes = await createTechnician({ tenantId, name: 'Mary Njeri', whatsappPhone: '0711 222 333', actor: 'owner@test.com' });
assert.equal(techBRes.ok, true);
const updRes = await updateTechnician({ tenantId, id: techARes.technician.id, name: 'Kelvin O.', whatsappPhone: '0740841168', actor: 'owner@test.com' });
assert.equal(updRes.ok, true);
assert.equal(updRes.technician.name, 'Kelvin O.');

const sent = [];
let waOnline = true;
manager.statusOf = () => (waOnline ? 'online' : 'offline');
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
  created_at: stamp,
};
await run(
  `INSERT INTO tickets (id, tenant_id, customer_name, customer_phone, subject, category, message, status, priority, source, created_at, updated_at)
   VALUES (?, ?, ?, ?, ?, ?, ?, 'new', 'normal', 'support_page', ?, ?)`,
  [ticket.id, tenantId, ticket.customer_name, ticket.customer_phone, ticket.subject, ticket.category, ticket.message, stamp, stamp],
);

assert.equal(ticketRef(ticket), 'TKT-A1B2C3D4');
assert.equal(formatDuration(60), '1 hour');
assert.equal(formatDuration(1440), '24 hours');

const tenant = await one(`SELECT * FROM tenants WHERE id = ?`, [tenantId]);

// Offline notification logging & retry queue.
waOnline = false;
const offGroup = await notifyGroupNewTicket({ tenant, ticket });
const offCust = await notifyCustomerTicketReceived({ tenant, ticket });
assert.equal(offGroup.reason, 'session_offline');
assert.equal(offCust.reason, 'session_offline');
const pendingRows = await all(`SELECT * FROM ticket_notifications WHERE ticket_id = ? AND sent_at IS NULL`, [ticket.id]);
assert.equal(pendingRows.length, 2, 'Both offline alerts should be queued for retry');

// Coming back online retries both queued alerts automatically.
waOnline = true;
await processReminders();
const remainingPending = await all(`SELECT * FROM ticket_notifications WHERE ticket_id = ? AND sent_at IS NULL`, [ticket.id]);
assert.equal(remainingPending.length, 0, 'Queued notifications should clear after retry');
const groupMsg = sent.find((m) => m.target === groupJid);
const confirmMsg = sent.find((m) => m.target === '254740841168');
assert.ok(groupMsg && confirmMsg);
assert.match(groupMsg.rendered.body, /TKT-A1B2C3D4/);
assert.deepEqual(
  groupMsg.rendered.buttons.map((b) => b.text),
  ['View Ticket', 'Claim Ticket', 'Copy Phone'],
);
assert.equal(groupMsg.rendered.buttons[0].url, `${config.publicUrl}/dashboard/tickets/TKT-A1B2C3D4`);
assert.equal(groupMsg.rendered.buttons[2].code, '254740841168');
assert.match(confirmMsg.rendered.body, /We have received your request/);
assert.match(confirmMsg.rendered.body, /TKT-A1B2C3D4/);
assert.doesNotMatch(confirmMsg.rendered.body, /[\uD83C-\uDBFF][\uDC00-\uDFFF]/, 'No emojis in ticket confirmation');
const confirmedTicket = await one(`SELECT confirmed_at FROM tickets WHERE id = ?`, [ticket.id]);
assert.ok(confirmedTicket.confirmed_at);

// 3-way assignment: technician (no-login link) + customer (Track & Reply link) + group.
sent.length = 0;
const assignA = await assignTicket({
  tenantId,
  ticket,
  technicianId: techARes.technician.id,
  actor: 'admin@whizpoint.app',
  slaMinutes: 120,
});
assert.equal(assignA.ok, true);
assert.deepEqual(assignA.results, { technician: true, customer: true, group: true });
assert.equal(sent.length, 3);
assert.equal(sent[0].target, '254740841168'); // tech A
assert.match(sent[0].rendered.body, /Ticket Assigned to You/);
assert.doesNotMatch(sent[0].rendered.body, /[\uD83C-\uDBFF][\uDC00-\uDFFF]/, 'No emojis in tech message');
assert.match(sent[0].rendered.buttons[0].url, /\/t\//);
assert.match(sent[1].rendered.body, /Kelvin O\./); // customer
assert.match(sent[1].rendered.body, /2 hours/);
assert.match(sent[1].rendered.buttons[0].url, /\/c\//); // customer tracking/reply link
assert.equal(sent[2].target, groupJid); // group
assert.match(sent[2].rendered.body, /Kelvin O\./);
assert.match(sent[2].rendered.body, /admin@whizpoint\.app/);

// Regression check: running the reminder worker immediately after assignment
// MUST NOT revoke or invalidate the technician's first link!
sent.length = 0;
await processReminders();
assert.equal(sent.length, 0, 'Freshly assigned ticket must not trigger an immediate reminder');
const stillValidFirst = await resolveTicketToken(assignA.token);
assert.ok(!stillValidFirst.error, 'First link must stay valid right after assignment');

// Even when a reminder IS due, it must REUSE the active link instead of revoking it.
await run(`UPDATE ticket_access_tokens SET last_reminder_at = ? WHERE ticket_id = ? AND revoked_at IS NULL`, [
  new Date(Date.now() - 4 * 3600_000).toISOString(),
  ticket.id,
]);
await processReminders();
assert.equal(sent.length, 1, 'Due reminder should notify technician once');
assert.equal(sent[0].rendered.buttons[0].url, assignA.url, 'Reminder must reuse the technician original link');
assert.ok(!(await resolveTicketToken(assignA.token)).error, 'First link stays valid after reminder');

// Customer tracking token resolves cleanly.
const custToken = assignA.customerUrl.split('/c/')[1];
const custResolved = await resolveCustomerToken(decodeURIComponent(custToken));
assert.ok(!custResolved.error && custResolved.ticket.id === ticket.id);

// Verify token is stored hashed + encrypted (no plaintext raw_token).
const tokenRow = await one(`SELECT * FROM ticket_access_tokens WHERE ticket_id = ? AND revoked_at IS NULL`, [ticket.id]);
assert.equal(tokenRow.raw_token, null, 'Plaintext raw_token must not be stored');
assert.ok(tokenRow.token_cipher && tokenRow.token_hash);
const activeLink = await activeTokenForTicket(ticket.id);
assert.equal(activeLink.url, assignA.url);

// Resolving the token works; reassigning revokes the old token.
const resolvedA = await resolveTicketToken(assignA.token);
assert.ok(!resolvedA.error && resolvedA.ticket.id === ticket.id);

const assignB = await assignTicket({
  tenantId,
  ticket,
  technicianId: techBRes.technician.id,
  actor: 'admin@whizpoint.app',
  slaMinutes: 60,
});
assert.equal(assignB.ok, true);
const oldResolved = await resolveTicketToken(assignA.token);
assert.equal(oldResolved.error, 'revoked', 'Previous technician token must be revoked on reassignment');

// Expired token is rejected.
await run(`UPDATE ticket_access_tokens SET expires_at = ? WHERE ticket_id = ? AND revoked_at IS NULL`, [
  new Date(Date.now() - 60_000).toISOString(),
  ticket.id,
]);
assert.equal((await resolveTicketToken(assignB.token)).error, 'expired');
await run(`UPDATE ticket_access_tokens SET expires_at = ? WHERE ticket_id = ? AND revoked_at IS NULL`, [
  new Date(Date.now() + 3600_000).toISOString(),
  ticket.id,
]);

// Reply should notify customer directly with Track & Reply link and NOT spam the group.
const currentTicket = await one(`SELECT * FROM tickets WHERE id = ?`, [ticket.id]);
sent.length = 0;
const replyRes = await sendTicketReply({
  tenantId,
  ticket: currentTicket,
  text: 'I am on my way now.',
  actor: 'Mary Njeri',
  technician: techBRes.technician,
});
assert.equal(replyRes.ok, true);
assert.equal(sent.length, 1, 'Reply must only go to the customer, not spam the group');
assert.match(sent[0].rendered.body, /on my way now/);
assert.match(sent[0].rendered.buttons[0].url, /\/c\//);

// Marking in_progress notifies customer only (no group spam).
sent.length = 0;
await setTicketStatus({
  tenantId,
  ticket: await one(`SELECT * FROM tickets WHERE id = ?`, [ticket.id]),
  status: 'in_progress',
  actor: 'Mary Njeri',
  technician: techBRes.technician,
});
assert.ok(!sent.some((m) => m.target === groupJid), 'in_progress must not spam the support group');

sent.length = 0;
const resolveRes = await setTicketStatus({
  tenantId,
  ticket: await one(`SELECT * FROM tickets WHERE id = ?`, [ticket.id]),
  status: 'resolved',
  actor: 'Mary Njeri',
  technician: techBRes.technician,
});
assert.equal(resolveRes.ok, true);
assert.ok(sent.some((m) => m.target === groupJid), 'resolved should post one clean closure line to the group');
assert.equal((await resolveTicketToken(assignB.token)).error, 'resolved');
const resolvedTicket = await one(`SELECT * FROM tickets WHERE id = ?`, [ticket.id]);
assert.ok(resolvedTicket.csat_token && resolvedTicket.resolved_at);
const csatUrl = csatUrlFor(resolvedTicket);
assert.doesNotMatch(csatUrl, /undefined/);
assert.match(csatUrl, new RegExp(`/csat/${ticket.id}/`));
const custResolveMsg = sent.find((m) => m.target === '254740841168');
assert.ok(custResolveMsg.rendered.buttons[0].url.includes('?rating=good'));

// CSAT works once with optional comment and blocks duplicate voting.
const csat1 = await recordCsat({ ticketId: ticket.id, token: resolvedTicket.csat_token, rating: 'good', comment: 'Super fast fix!' });
assert.equal(csat1.ok, true);
assert.equal(csat1.ticket.csat_comment, 'Super fast fix!');
const csat2 = await recordCsat({ ticketId: ticket.id, token: resolvedTicket.csat_token, rating: 'bad' });
assert.equal(csat2.ok, false);

// Deleting a technician soft-deletes and revokes their links.
assert.equal((await deleteTechnician({ tenantId, id: techARes.technician.id, actor: 'owner@test.com' })).ok, true);
const activeTechs = await listTechnicians(tenantId);
assert.ok(!activeTechs.some((t) => t.id === techARes.technician.id));

// Timeline recorded events.
const events = await ticketEvents(ticket.id, 100);
assert.ok(events.length >= 6, `Expected rich timeline, got ${events.length}`);

// Opt-out flags respected on assignment.
await run(`UPDATE tenants SET group_assign_notify = 0, ticket_reveal_technician = 0 WHERE id = ?`, [tenantId]);
const optedOutTenant = await one(`SELECT * FROM tenants WHERE id = ?`, [tenantId]);
sent.length = 0;
await (await import('../src/tickets/notify.js')).notifyTicketAssigned({
  tenant: optedOutTenant,
  ticket: { ...ticket, status: 'open' },
  technician: techBRes.technician,
  actor: 'admin@whizpoint.app',
  slaMinutes: 60,
  dueAt: new Date(Date.now() + 3600_000).toISOString(),
  tokenUrl: `${config.publicUrl}/t/sample`,
});
const optCust = sent.find((m) => m.target === '254740841168');
assert.doesNotMatch(optCust.rendered.body, /Mary Njeri/);
assert.ok(!sent.some((m) => m.target === groupJid));

// Render checks across all views.
const user = {
  id: 'u_OWNER01',
  userId: 'u_OWNER01',
  email: 'admin@whizpoint.app',
  role: 'owner',
  tenantId,
  tenant: { id: tenantId, name: 'Test ISP', businessName: 'Test ISP', timezone: 'Africa/Nairobi' },
};

const supportHtml = supportPage({ tenant, values: { customer_phone: '0740841168', customer_name: 'Amina' } });
assert.match(supportHtml, /value="0740841168"/);
assert.match(supportHtml, /value="Amina"/);
assert.match(supportHtml, /chip/);
assert.match(supportHtml, /cta-bar/);
assert.match(supportHtml, /inline-err/);

const techsHtml = techniciansPage({ user, technicians: activeTechs, counts: { [techBRes.technician.id]: 1 }, query: {} });
assert.match(techsHtml, /Add technician/);
assert.match(techsHtml, /Mary Njeri/);
assert.doesNotMatch(techsHtml, /name="password"/);

const techLinkHtml = technicianTicketPage({
  tenant,
  ticket: { ...ticket, status: 'open' },
  technician: techBRes.technician,
  events,
  query: {},
  url: `${config.publicUrl}/t/abc`,
});
assert.match(techLinkHtml, /method="post" action="[^"]+\/resolve"/);
assert.match(techLinkHtml, /On my way/);
assert.match(techLinkHtml, /Need account number/);

const claimedHtml = technicianClaimedPage({ tenant, ticket, technician: techBRes.technician, tokenUrl: `${config.publicUrl}/t/abc` });
assert.match(claimedHtml, /claimed/);

const csatHtml = csatPage({ tenant, ticket: { ...resolvedTicket, technician_name: 'Mary Njeri' }, rating: null });
assert.match(csatHtml, /Good/);
assert.match(csatHtml, /Add a short comment/);

const custPageHtml = customerTicketPage({
  tenant,
  ticket: { ...ticket, status: 'open', assigned_technician_id: techBRes.technician.id },
  technician: techBRes.technician,
  events,
  query: {},
  url: assignB.customerUrl,
});
assert.match(custPageHtml, /Reply to this ticket/);
assert.doesNotMatch(custPageHtml, /SLA overdue nudge posted/);

const reviewsHtml = ticketsPage({
  user,
  rows: [{ ...csat1.ticket, technician_name: 'Mary Njeri' }],
  staff: [],
  technicians: activeTechs,
  filters: { status: '', priority: '', assignee: '', tab: 'reviews' },
  stats: { total: 1, newCount: 0, openCount: 0, resolvedCount: 1, unassigned: 0, overdue: 0, reviewsTotal: 1, reviewsGood: 1, reviewsBad: 0 },
  canManageTickets: true,
  query: {},
  page: 1,
  hasNext: false,
});
assert.match(reviewsHtml, /Customer Reviews/);
assert.match(reviewsHtml, /Super fast fix!/);
assert.match(reviewsHtml, /100%/);

// Check upgraded invoice & receipt formatting.
const invRendered = renderMessage({
  type: 'invoice',
  data: { customer_name: 'Amina', amount: 2500, invoice_ref: 'INV-100', due_date: '10 Jan 2027', package: '20 Mbps' },
  tenant,
  messageId: 'm_1',
});
assert.match(invRendered.body, /Invoice/);
assert.match(invRendered.body, /KES 2,500/);
const recRendered = renderMessage({
  type: 'receipt',
  data: { customer_name: 'Amina', amount: 2500, receipt_number: 'RCP-900', invoice_ref: 'INV-100' },
  tenant,
  messageId: 'm_2',
});
assert.match(recRendered.body, /Payment Receipt/);
assert.match(recRendered.body, /RCP-900/);
assert.doesNotMatch(invRendered.body, /[\uD83C-\uDBFF][\uDC00-\uDFFF]/, 'No emojis in invoice');
assert.doesNotMatch(recRendered.body, /[\uD83C-\uDBFF][\uDC00-\uDFFF]/, 'No emojis in receipt');

const sessionHtml = sessionPage({
  user,
  sessions: await all(`SELECT * FROM wa_sessions WHERE tenant_id = ?`, [tenantId]),
  events: [],
  groups: await all(`SELECT * FROM wa_groups WHERE session_id = ?`, [sessionId]),
  groupSettings: optedOutTenant,
  query: {},
  workerEnabled: false,
});
assert.match(sessionHtml, /WhatsApp Management/);
assert.match(sessionHtml, /ISP Support Team/);

const dueSoon = new Date(Date.now() + 10 * 60 * 1000).toISOString();
const ticketsHtml = ticketsPage({
  user,
  rows: [
    { ...ticket, status: 'new', assigned_technician_id: null },
    { ...ticket, id: 'b2b2b2b2b2b2b2b2', status: 'open', assigned_technician_id: techBRes.technician.id, technician_name: 'Mary Njeri', sla_due_at: dueSoon },
  ],
  staff: [],
  technicians: activeTechs,
  filters: { status: '', priority: '', assignee: '', tab: 'all' },
  stats: { total: 2, newCount: 1, openCount: 1, resolvedCount: 0, unassigned: 1, overdue: 1 },
  canManageTickets: true,
  query: {},
  page: 1,
  hasNext: false,
});
assert.match(ticketsHtml, /#ef4444/); // red bar
assert.match(ticketsHtml, /#f59e0b/); // amber bar
assert.match(ticketsHtml, /Unassigned/);
assert.match(ticketsHtml, /Overdue \/ due soon/);
assert.match(ticketsHtml, /tkt-cards/); // mobile card view
assert.match(ticketsHtml, /\/dashboard\/technicians/);
assert.match(ticketsHtml, /\/assign/);

const detailHtml = ticketDetailPage({
  user,
  ticket: { ...csat1.ticket, technician_name: 'Mary Njeri', technician_phone: '254711222333' },
  technicians: activeTechs,
  staff: [],
  events,
  activeLink,
  customerLink: assignB.customerUrl,
  canManageTickets: true,
  query: { assign: '1' },
});
assert.match(detailHtml, /Ticket timeline/);
assert.match(detailHtml, /Mary Njeri/);
assert.match(detailHtml, /Copy link/);
assert.match(detailHtml, /Customer Track &amp; Reply link/);
assert.match(detailHtml, /Super fast fix!/);

await client.close();
try {
  fs.rmSync(tmpDir, { recursive: true, force: true });
} catch {
  // Windows SQLite handle cleanup
}
console.log('PASS: upgraded support experience (all checks passed)');
