export const MESSAGE_TYPES = {
  invoice: {
    label: 'Invoice',
    summary: 'Bill with amount, due date, account reference and payment actions.',
    required: ['amount', 'invoice_ref'],
    recommends: ['customer_name', 'due_date', 'account_ref', 'package', 'pay_link'],
    copyField: 'account_ref',
    payment: true,
  },
  receipt: {
    label: 'Payment Receipt',
    summary: 'Confirmed payment receipt with M-Pesa receipt number and support actions.',
    required: ['amount', 'receipt_number'],
    recommends: ['customer_name', 'invoice_ref', 'account_ref', 'package', 'payment_date'],
    copyField: 'receipt_number',
    payment: false,
  },
  expiry_reminder: {
    label: 'Expiry Reminder',
    summary: 'Renewal reminder before a package or subscription expires.',
    required: ['amount', 'invoice_ref', 'expiry_date'],
    recommends: ['customer_name', 'account_ref', 'package', 'pay_link'],
    copyField: 'account_ref',
    payment: true,
  },
  suspended: {
    label: 'Suspended / Disconnected',
    summary: 'Service suspension or disconnection notice with a route back to payment.',
    required: ['account_ref'],
    recommends: ['customer_name', 'invoice_ref', 'amount', 'due_date', 'pay_link', 'reason'],
    copyField: 'account_ref',
    payment: true,
  },
  reconnected: {
    label: 'Service Restored',
    summary: 'Confirmation that service has been restored after payment.',
    required: [],
    recommends: ['customer_name', 'package', 'valid_until', 'invoice_ref'],
    copyField: null,
    payment: false,
  },
  welcome: {
    label: 'Welcome / Onboarding',
    summary: 'Welcome message for a newly onboarded customer.',
    required: [],
    recommends: ['customer_name', 'package', 'account_ref', 'valid_until'],
    copyField: 'account_ref',
    payment: false,
  },
  custom: {
    label: 'Custom Notification',
    summary: 'Operator-supplied text with the configured support and channel actions.',
    required: ['text'],
    recommends: [],
    copyField: null,
    payment: false,
  },
};

export const MESSAGE_TYPE_KEYS = Object.keys(MESSAGE_TYPES);

const MAX_FIELD = 500;
const MAX_TEXT = 3500;

export function isMessageType(type) {
  return Object.prototype.hasOwnProperty.call(MESSAGE_TYPES, type);
}

function clean(value) {
  if (value == null) return '';
  return String(value).trim();
}

export function validateMessageInput(type, data) {
  const errors = [];
  if (!isMessageType(type)) {
    return [`Unknown message type "${type}". Allowed types: ${MESSAGE_TYPE_KEYS.join(', ')}`];
  }
  if (data == null || typeof data !== 'object' || Array.isArray(data)) {
    return ['"data" must be an object containing the fields for this message type'];
  }

  for (const field of MESSAGE_TYPES[type].required) {
    if (!clean(data[field])) errors.push(`"data.${field}" is required for type "${type}"`);
  }

  for (const [key, value] of Object.entries(data)) {
    if (value == null) continue;
    if (typeof value === 'object') {
      errors.push(`"data.${key}" must be a string or number`);
      continue;
    }
    const text = String(value);
    if (text.length > (key === 'text' ? MAX_TEXT : MAX_FIELD)) {
      errors.push(`"data.${key}" is too long (max ${key === 'text' ? MAX_TEXT : MAX_FIELD} characters)`);
    }
  }

  for (const urlField of ['pay_link', 'support_url', 'channel_url']) {
    const value = clean(data[urlField]);
    if (!value) continue;
    try {
      const url = new URL(value);
      if (url.protocol !== 'https:' && url.protocol !== 'http:') {
        errors.push(`"data.${urlField}" must be an http(s) URL`);
      }
    } catch {
      errors.push(`"data.${urlField}" is not a valid URL`);
    }
  }

  if (type === 'suspended' && !clean(data.account_ref) && !clean(data.invoice_ref)) {
    errors.push('"data.account_ref" or "data.invoice_ref" is required to identify the suspended account');
  }

  return errors;
}

export function allowedTypesFor(apiKey) {
  try {
    const parsed = JSON.parse(apiKey.allowed_types || '[]');
    const valid = parsed.filter(isMessageType);
    return valid.length ? valid : MESSAGE_TYPE_KEYS;
  } catch {
    return MESSAGE_TYPE_KEYS;
  }
}
