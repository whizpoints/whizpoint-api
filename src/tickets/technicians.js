import { all, one, run, nowIso, newId, audit } from '../db.js';
import { normalizePhone } from '../phone.js';

export async function listTechnicians(tenantId, { includeInactive = false } = {}) {
  return all(
    `SELECT id, tenant_id, name, whatsapp_phone, active, created_at, updated_at
       FROM technicians
      WHERE tenant_id = ? ${includeInactive ? '' : 'AND active = 1'}
      ORDER BY name COLLATE NOCASE ASC`,
    [tenantId],
  );
}

export async function findTechnician(tenantId, technicianId) {
  if (!technicianId) return null;
  return one(
    `SELECT * FROM technicians WHERE id = ? AND tenant_id = ? AND active = 1`,
    [technicianId, tenantId],
  );
}

export async function findTechnicianByPhone(tenantId, phone) {
  const normalized = normalizePhone(phone);
  if (!normalized) return null;
  return one(
    `SELECT * FROM technicians WHERE tenant_id = ? AND whatsapp_phone = ? AND active = 1 LIMIT 1`,
    [tenantId, normalized],
  );
}

export function technicianDisplayName(tech) {
  if (!tech) return 'our technician';
  return String(tech.name || '').trim() || 'our technician';
}

export async function createTechnician({ tenantId, name, whatsappPhone, actor }) {
  const cleanName = String(name || '').trim().slice(0, 120);
  const phone = normalizePhone(whatsappPhone);
  if (!cleanName) return { ok: false, error: 'Enter the technician’s name.' };
  if (!phone) return { ok: false, error: 'Enter a valid WhatsApp number, for example 0740 000 000.' };
  const duplicate = await one(
    `SELECT id FROM technicians WHERE tenant_id = ? AND whatsapp_phone = ? AND active = 1 LIMIT 1`,
    [tenantId, phone],
  );
  if (duplicate) return { ok: false, error: 'A technician with that WhatsApp number already exists.' };
  const id = `tech_${newId()}`;
  const stamp = nowIso();
  await run(
    `INSERT INTO technicians (id, tenant_id, name, whatsapp_phone, active, created_at, updated_at)
     VALUES (?, ?, ?, ?, 1, ?, ?)`,
    [id, tenantId, cleanName, phone, stamp, stamp],
  );
  await audit(tenantId, actor || 'system', 'technician.created', { id, name: cleanName, whatsapp_phone: phone });
  return { ok: true, technician: { id, tenant_id: tenantId, name: cleanName, whatsapp_phone: phone, active: 1 } };
}

export async function updateTechnician({ tenantId, id, name, whatsappPhone, actor }) {
  const tech = await findTechnician(tenantId, id);
  if (!tech) return { ok: false, error: 'Technician not found.' };
  const cleanName = String(name || '').trim().slice(0, 120);
  const phone = normalizePhone(whatsappPhone);
  if (!cleanName) return { ok: false, error: 'Enter the technician’s name.' };
  if (!phone) return { ok: false, error: 'Enter a valid WhatsApp number, for example 0740 000 000.' };
  const duplicate = await one(
    `SELECT id FROM technicians WHERE tenant_id = ? AND whatsapp_phone = ? AND active = 1 AND id != ? LIMIT 1`,
    [tenantId, phone, id],
  );
  if (duplicate) return { ok: false, error: 'Another technician already uses that WhatsApp number.' };
  await run(
    `UPDATE technicians SET name = ?, whatsapp_phone = ?, updated_at = ? WHERE id = ? AND tenant_id = ?`,
    [cleanName, phone, nowIso(), id, tenantId],
  );
  await audit(tenantId, actor || 'system', 'technician.updated', { id, name: cleanName, whatsapp_phone: phone });
  return { ok: true, technician: { ...tech, name: cleanName, whatsapp_phone: phone } };
}

export async function deleteTechnician({ tenantId, id, actor }) {
  const tech = await findTechnician(tenantId, id);
  if (!tech) return { ok: false, error: 'Technician not found.' };
  await run(`UPDATE technicians SET active = 0, updated_at = ? WHERE id = ? AND tenant_id = ?`, [nowIso(), id, tenantId]);
  await run(`UPDATE ticket_access_tokens SET revoked_at = ? WHERE technician_id = ? AND revoked_at IS NULL`, [nowIso(), id]);
  await audit(tenantId, actor || 'system', 'technician.deleted', { id, name: tech.name });
  return { ok: true };
}
