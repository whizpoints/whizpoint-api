import { config } from './config.js';

/**
 * Role buckets:
 *  - platform: developer / platform admin -> full management of their own
 *    business plus platform-wide System Logs (never other businesses' users).
 *  - owner: business owner -> full management of their own workspace.
 *  - staff: staff / technician -> tickets only.
 */
export function isPlatformRole(user) {
  return Boolean(user?.isAdmin) || config.adminEmails.includes(String(user?.email || '').toLowerCase());
}

export function roleBucket(user) {
  if (isPlatformRole(user)) return 'platform';
  if (user?.role === 'owner') return 'owner';
  return 'staff';
}

const OWNER_SECTIONS = new Set([
  'overview', 'session', 'test', 'messages', 'customers', 'bulk', 'tickets',
  'keys', 'templates', 'docs', 'team', 'logs', 'settings',
]);

const SECTIONS = {
  platform: OWNER_SECTIONS,
  owner: OWNER_SECTIONS,
  staff: new Set(['tickets']),
};

export function canAccessSection(user, key) {
  return SECTIONS[roleBucket(user)].has(key);
}

export function homeForRole(user) {
  return roleBucket(user) === 'staff' ? '/dashboard/tickets' : '/dashboard';
}
