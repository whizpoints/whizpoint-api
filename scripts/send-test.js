import 'dotenv/config';

const base = (process.env.PUBLIC_URL || `http://localhost:${process.env.PORT || 3000}`).replace(/\/+$/, '');
const apiKey = process.env.WHIZPOINT_API_KEY || process.env.API_KEY || '';
const type = (process.argv[2] || process.env.MESSAGE_TYPE || 'invoice').toLowerCase();
const to = process.argv[3] || process.env.TEST_TO || process.env.TEST_NUMBER || '254740841168';

if (!apiKey) {
  console.error('Missing WHIZPOINT_API_KEY. Run `npm run seed` and copy the printed key into .env.');
  process.exit(1);
}

const reference = process.env.REFERENCE || `TEST-${type.toUpperCase()}-${Date.now()}`;
const support = process.env.SUPPORT_URL || 'https://example.com/support';
const channel = process.env.CHANNEL_URL || 'https://whatsapp.com/channel/0029example';

const samples = {
  invoice: {
    customer_name: 'Test Customer',
    package: 'Unlimited Monthly',
    amount: '1500',
    invoice_ref: reference,
    due_date: '20/12/2026',
    account_ref: 'TEST-ACCOUNT',
    support_url: support,
    channel_url: channel,
  },
  receipt: {
    customer_name: 'Test Customer',
    package: 'Unlimited Monthly',
    amount: '1500',
    invoice_ref: 'INV-1001',
    receipt_number: 'QK12ABCD34',
    account_ref: 'TEST-ACCOUNT',
    payment_date: new Date().toLocaleString('en-GB', { timeZone: 'Africa/Nairobi' }),
    service_status: 'Renewed successfully',
    support_url: support,
  },
  expiry_reminder: {
    customer_name: 'Test Customer',
    package: 'Unlimited Monthly',
    amount: '1500',
    invoice_ref: reference,
    expiry_date: '15/12/2026',
    account_ref: 'TEST-ACCOUNT',
    support_url: support,
  },
  suspended: {
    customer_name: 'Test Customer',
    package: 'Unlimited Monthly',
    amount: '1500',
    invoice_ref: reference,
    account_ref: 'TEST-ACCOUNT',
    reason: 'payment not received',
    support_url: support,
  },
  reconnected: {
    customer_name: 'Test Customer',
    package: 'Unlimited Monthly',
    valid_until: '09/01/2027',
    invoice_ref: reference,
    support_url: support,
  },
  welcome: {
    customer_name: 'Test Customer',
    package: 'Unlimited Monthly',
    account_ref: 'TEST-ACCOUNT',
    valid_until: '09/01/2027',
    support_url: support,
    channel_url: channel,
  },
  custom: {
    text: 'This is a custom Whizpoint test notification. Reply SUPPORT if you need help.',
    support_url: support,
  },
};

if (!samples[type]) {
  console.error(`Unknown type "${type}". Use one of: ${Object.keys(samples).join(', ')}`);
  process.exit(1);
}

const payload = {
  to,
  type,
  reference,
  data: samples[type],
};

// Optional: attach pay_link to test CTA buttons instead of quick replies.
if (process.env.PAY_LINK) {
  payload.data.pay_link = process.env.PAY_LINK;
}

console.log(`[send-test] POST ${base}/api/v1/messages`);
console.log(`[send-test] type=${type} to=${to} reference=${reference}`);

const response = await fetch(`${base}/api/v1/messages`, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'X-API-Key': apiKey,
  },
  body: JSON.stringify(payload),
});

const text = await response.text();
let data;
try {
  data = JSON.parse(text);
} catch {
  data = { raw: text };
}

console.log(`[send-test] HTTP ${response.status}`);
console.log(JSON.stringify(data, null, 2));

if (!response.ok) process.exit(1);
