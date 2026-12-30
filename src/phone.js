import { config } from './config.js';

/**
 * Normalises Kenyan (and general international) phone numbers to digits only.
 * Accepts 07..., 01..., +254..., 254..., 00254..., and bare 9-digit numbers.
 * Returns null when the number cannot be normalised safely.
 */
export function normalizePhone(raw, defaultCC = config.defaultCountryCode) {
  if (raw == null) return null;
  let s = String(raw).trim();
  if (!s) return null;
  s = s.replace(/[\s().-]/g, '');
  if (!/^\+?\d+$/.test(s)) return null;

  const hadPlus = s.startsWith('+');
  let digits = s.replace(/\D/g, '');

  if (digits.startsWith('00')) digits = digits.slice(2);

  if (hadPlus) {
    return digits.length >= 8 && digits.length <= 15 ? digits : null;
  }

  if (digits.startsWith('0')) {
    if (digits.length === 10 || digits.length === 11) return defaultCC + digits.slice(1);
    return null;
  }

  if (digits.startsWith(defaultCC) && digits.length >= defaultCC.length + 8 && digits.length <= 15) {
    return digits;
  }

  if (digits.length === 9) return defaultCC + digits;

  if (digits.length >= 10 && digits.length <= 15) return digits;

  return null;
}

export function isPlausiblePhone(phone) {
  return typeof phone === 'string' && /^\d{10,15}$/.test(phone);
}

export function toJid(phone) {
  return `${phone}@s.whatsapp.net`;
}

export function isGroupJid(jid) {
  return typeof jid === 'string' && /^\d+(?:-\d+)?@g\.us$/.test(jid.trim());
}

/** Accepts a phone number or an existing @g.us group JID. */
export function toTargetJid(target) {
  const value = String(target || '').trim();
  return isGroupJid(value) ? value : toJid(value);
}

export function phoneFromJid(jid) {
  if (!jid) return null;
  const user = String(jid).split('@')[0].split(':')[0];
  return /^\d+$/.test(user) ? user : null;
}

export function maskPhone(phone) {
  if (!phone) return '';
  const s = String(phone);
  if (s.length < 6) return s;
  return `${s.slice(0, 4)} *** ${s.slice(-3)}`;
}

export function displayPhone(phone) {
  if (!phone) return '';
  const s = String(phone);
  if (s.startsWith('254') && s.length === 12) {
    return `+254 ${s.slice(3, 6)} ${s.slice(6, 9)} ${s.slice(9)}`;
  }
  return `+${s}`;
}
