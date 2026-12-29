/**
 * Initialize a full set of test messages for JOSPHAT MBURU across every
 * message type, plus realistic TWOEM/Wispman `custom` templates (Disconnect,
 * 5-Day Overdue, other amount-bearing notices and contact-only reminders) so
 * you can verify Pay Now, STK push, receipts and the event inbox.
 *
 * Dry run (prints all payloads, sends nothing):
 *   npm run init:test -- --dry-run
 *
 * Send to the configured test WhatsApp number:
 *   WHIZPOINT_API_KEY=YOUR_API_KEY npm run init:test
 *
 * Optional overrides:
 *   TEST_TO=2547XXXXXXXX  BASE_URL=https://wam.whizpoint.app  RUN_ID=JM1
 */
import 'dotenv/config';

const dryRun = process.argv.includes('--dry-run') || process.env.DRY_RUN === '1';
const base = (process.env.BASE_URL || process.env.PUBLIC_URL || 'https://wam.whizpoint.app').replace(/\/+$/, '');
const apiKey = process.env.WHIZPOINT_API_KEY || process.env.API_KEY || '';
const to = process.env.TEST_TO || process.env.TEST_NUMBER || '254740841168';
const runId = String(process.env.RUN_ID || Date.now()).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 14);

if (!dryRun && !apiKey) {
  console.error('Missing WHIZPOINT_API_KEY. Use --dry-run to preview, or set WHIZPOINT_API_KEY in your environment.');
  process.exit(1);
}

const name = 'JOSPHAT MBURU';
const amount = '100'; // Small test amount in KES - safe for an STK push test.
const accountRef = 'TEST990011'; // Synthetic Paybill account: never a real customer.
const invoiceRef = `TEST-JM-${runId}`;

// Exact TWOEM payable sentence shared by Disconnect, 5-Day Overdue and any
// other notice that carries `amount {price}`. Whizpoint upgrades all of these
// to payment-enabled `suspended` messages with STK account `{payment}`.
const payableNotice = (name, accountRef, amount) =>
  `Dear  ${name}, your plan has been suspended. Pay now via Paybill 4110925  Ac ${accountRef}   amount ${amount} to keep connected. For support please call 0708 069405.`;

const cases = [
  {
    label: '1/11 invoice (Pay Now + STK)',
    type: 'invoice',
    data: {
      customer_name: name,
      package: 'Test Monthly Plan',
      amount,
      invoice_ref: invoiceRef,
      account_ref: accountRef,
      due_date: '2026-12-31',
    },
  },
  {
    label: '2/11 expiry_reminder (Pay Now + STK)',
    type: 'expiry_reminder',
    data: {
      customer_name: name,
      package: 'Test Monthly Plan',
      amount,
      invoice_ref: `${invoiceRef}-REM`,
      account_ref: accountRef,
      expiry_date: '2026-12-31 14:56:47',
    },
  },
  {
    label: '3/11 suspended (Pay Now + STK)',
    type: 'suspended',
    data: {
      customer_name: name,
      amount,
      invoice_ref: `${invoiceRef}-SUSP`,
      account_ref: accountRef,
      reason: 'test suspension notice',
    },
  },
  {
    label: '4/11 receipt (no Pay Now)',
    type: 'receipt',
    data: {
      customer_name: name,
      package: 'Test Monthly Plan',
      amount,
      receipt_number: `TESTQK${runId.slice(-6)}`,
      invoice_ref: invoiceRef,
      account_ref: accountRef,
      payment_date: '2026-12-29',
      service_status: 'Active',
    },
  },
  {
    label: '5/11 reconnected (no Pay Now)',
    type: 'reconnected',
    data: {
      customer_name: name,
      package: 'Test Monthly Plan',
      valid_until: '2027-01-31',
      invoice_ref: invoiceRef,
    },
  },
  {
    label: '6/11 welcome (no Pay Now)',
    type: 'welcome',
    data: {
      customer_name: name,
      package: 'Test Monthly Plan',
      account_ref: accountRef,
      valid_until: '2027-01-31',
    },
  },
  {
    label: '7/11 custom (contact-only Support button)',
    type: 'custom',
    data: {
      text: `Dear ${name}, this is a test support notice. For help please call 0708 069405.`,
    },
  },
  {
    label: '8/11 TWOEM Disconnect -> auto-upgrades to suspended (Pay Now)',
    type: 'custom',
    data: { text: payableNotice(name, accountRef, amount) },
  },
  {
    label: '9/11 TWOEM 2-Day / 5-Day Reminder -> stays custom (contact button only)',
    type: 'custom',
    data: {
      text: `Dear ${name} your Monthly subscription will expire in 2 days on 2026-12-31 14:56:47 . Pay via Paybill 4110925 Ac ${accountRef} to keep connected. For support please call 0708 069405.`,
    },
  },
  {
    label: '10/11 TWOEM 5-Day Overdue -> auto-upgrades to suspended (Pay Now)',
    type: 'custom',
    data: { text: payableNotice(name, accountRef, amount) },
  },
  {
    label: '11/11 TWOEM other notice with amount -> auto-upgrades to suspended (Pay Now)',
    type: 'custom',
    data: { text: payableNotice(name, accountRef, amount) },
  },
];

console.log(`[init:test] base=${base} to=${to} name=${name} amount=KES ${amount} account=${accountRef} run=${runId}`);

for (const [index, item] of cases.entries()) {
  const reference = `TEST-JM-${runId}-${String(index + 1).padStart(2, '0')}`;
  const payload = { to, type: item.type, reference, data: item.data };

  if (dryRun) {
    console.log(`\n--- ${item.label} ---`);
    console.log(JSON.stringify(payload, null, 2));
    continue;
  }

  const response = await fetch(`${base}/api/v1/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-API-Key': apiKey },
    body: JSON.stringify(payload),
  });
  const body = await response.text();
  console.log(`[${index + 1}/${cases.length}] HTTP ${response.status} ${item.label}`);
  console.log(body);
  if (!response.ok) process.exitCode = 1;
}

if (!dryRun) {
  const events = await fetch(`${base}/api/v1/events?unread=1&limit=20`, {
    headers: { 'X-API-Key': apiKey },
  });
  console.log(`\n[init:test] unread events HTTP ${events.status}:`);
  console.log(await events.text());
  console.log('\nAcknowledge reviewed events with POST /api/v1/events/ack {"ids":["wh_..."]}');
}
