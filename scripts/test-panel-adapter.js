/** Local verification of the TWOEM/Wispman custom-message payment adapter. */
import assert from 'node:assert/strict';
import { adaptPanelMessage } from '../src/messages/panelAdapter.js';
import { renderMessage } from '../src/messages/render.js';

const tenant = { id: 't_test', name: 'TWOEM', slug: 'twoem-test' };

function runCase(label, text, extra = {}, expected = {}) {
  const result = adaptPanelMessage({
    type: 'custom',
    data: { text, ...extra },
    to: '254712345678',
    reference: 'wisp-msg-1',
  });
  assert.equal(result.type, expected.type, `${label}: type`);
  if (expected.type === 'custom') {
    assert.equal(result.rawText, false, `${label}: rawText`);
    console.log(`ok  ${label} -> custom (no Pay Now)`);
    return result;
  }
  assert.equal(result.rawText, true, `${label}: rawText`);
  for (const [key, value] of Object.entries(expected.data || {})) {
    assert.equal(result.data[key], value, `${label}: data.${key}`);
  }
  assert.ok(result.data.invoice_ref, `${label}: invoice_ref`);
  assert.ok(result.data.amount, `${label}: amount`);
  const rendered = renderMessage({
    type: result.type,
    data: result.data,
    tenant,
    messageId: 'msg_test_1',
    templateBody: '{{text}}',
  });
  assert.equal(rendered.body, text, `${label}: verbatim body`);
  assert.ok(rendered.buttons.some((b) => b.type === 'cta_url' && b.text === 'Pay Now'), `${label}: Pay Now button`);
  assert.ok(rendered.buttons.some((b) => b.type === 'cta_copy' && b.code === `PAY ${result.data.invoice_ref}`), `${label}: Copy PAY button`);
  console.log(`ok  ${label} -> ${result.type} | KES ${result.data.amount} | Ac ${result.data.account_ref} | ${result.data.invoice_ref}`);
  return result;
}

const disconnect =
  'Dear  ANN NKUBITU, your plan has been suspended. Pay now via Paybill 4110925  Ac 17474146   amount 1000 to keep connected. For support please call 0708 069405.';
const disconnectResult = runCase('Disconnect (real sample)', disconnect, {}, {
  type: 'suspended',
  data: {
    amount: '1000',
    account_ref: '17474146',
    paybill: '4110925',
    customer_name: 'ANN NKUBITU',
  },
});

const reminder =
  'Dear LUCYANNE KAHIGA your Monthly subscription will expire in 2 days on 2026-12-31 14:56:47 . Pay via Paybill 4110925 Ac 17474263  amount 2500 to keep connected. For support please call 0708 069405.';
runCase('2-Day Reminder with {price}', reminder, {}, {
  type: 'expiry_reminder',
  data: {
    amount: '2500',
    account_ref: '17474263',
    expiry_date: '2026-12-31 14:56:47',
    customer_name: 'LUCYANNE KAHIGA',
    package: 'Monthly',
  },
});

const contactOnlyReminder =
  'Dear LUCYANNE KAHIGA your Monthly subscription will expire in 2 days on 2026-12-31 14:56:47 . Pay via Paybill 4110925 Ac 17474263 to keep connected. For support please call 0708 069405.';
runCase('2-Day / 5-Day Reminder (contact only, no {price})', contactOnlyReminder, {}, { type: 'custom' });
const contactRendered = renderMessage({
  type: 'custom',
  data: { text: contactOnlyReminder },
  tenant,
  messageId: 'msg_contact_1',
});
assert.ok(contactRendered.buttons.some((b) => b.text === 'Support'), 'contact-only reminder has Support button');
assert.equal(contactRendered.buttons.some((b) => b.text === 'Pay Now'), false, 'contact-only reminder has no Pay Now');
console.log('ok  Contact-only reminder has Support button and no Pay Now');

runCase(
  'Disconnect without amount must not treat Paybill/Ac as KES',
  'Dear ANN NKUBITU, your plan has been suspended. Pay now via Paybill 4110925 Ac 17474146. For support please call 0708 069405.',
  {},
  { type: 'custom' },
);

runCase(
  'Follow-up with KES prefix',
  'Dear JOHN DOE, your plan expires in 5 days. Pay KES 2,500 via Paybill 4110925 Ac 17474263. Amount due 2500.',
  {},
  { type: 'expiry_reminder', data: { amount: '2500', account_ref: '17474263' } },
);

runCase(
  'Panel structured data overrides',
  disconnect,
  { price: '1500', payment: '17499999', invoice_ref: 'INV-2026-742' },
  { type: 'suspended', data: { amount: '1500', account_ref: '17499999', invoice_ref: 'INV-2026-742' } },
);

runCase(
  'Receipt stays custom',
  'Dear ANN NKUBITU, payment received. Receipt No: QK12345678 Amount 1000. Thank you for your payment.',
  {},
  { type: 'custom' },
);

const restricted = adaptPanelMessage({
  type: 'custom',
  data: { text: disconnect },
  to: '254712345678',
  reference: 'wisp-1',
  allowedTypes: ['custom'],
});
assert.equal(restricted.type, 'custom', 'API key restricted to custom cannot be auto-upgraded');
console.log('ok  allowedTypes opt-out keeps custom messages contact-only');

// Stability across repeated sends for the same customer/cycle.
const repeat = adaptPanelMessage({ type: 'custom', data: { text: disconnect }, to: '254712345678', reference: 'wisp-msg-2' });
assert.equal(repeat.data.invoice_ref, disconnectResult.data.invoice_ref, 'stable derived invoice_ref per cycle');
console.log('ok  Stable invoice_ref across sends');

console.log('\nAll panel adapter checks passed.');
