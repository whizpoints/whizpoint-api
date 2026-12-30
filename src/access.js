import { config } from './config.js';

/**
 * Role buckets:
 *  - platform: developer / platform admin -> logs + minimal critical status,
 *    never another business's user directory.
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

const SECTIONS = {
  platform: new Set(['overview', 'session', 'logs']),
  owner: new Set([
    'overview', 'session', 'test', 'messages', 'customers', 'bulk', 'tickets',
    'keys', 'templates', 'docs', 'team', 'logs', 'settings',
  ]),
  staff: new Set(['tickets']),
};

export function canAccessSection(user, key) {
  return SECTIONS[roleBucket(user)].has(key);
}

export function homeForRole(user) {
  const bucket = roleBucket(user);
  return bucket === 'staff' ? '/dashboard/tickets' : bucket === 'platform' ? '/dashboard/logs' : '/dashboard';
}
