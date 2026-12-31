import { displayPhone } from '../phone.js';
import { layout, escapeHtml, fmtDate, flashFromQuery } from './layout.js';

/**
 * Lightweight technician directory (Name + WhatsApp number only).
 * Technicians do not get dashboard logins — they receive single-ticket links
 * on WhatsApp when assigned.
 */
export function techniciansPage({ user, technicians = [], counts = {}, query = {} }) {
  const tz = user?.tenant?.timezone || 'Africa/Nairobi';

  const rowsHtml = technicians.length
    ? technicians
        .map((tech) => {
          const openCount = Number(counts[tech.id] || 0);
          return `<tr>
            <td>
              <strong>${escapeHtml(tech.name)}</strong>
              ${tech.legacy_user_id ? '<br /><span class="pill" style="margin-top:4px;display:inline-flex">migrated</span>' : ''}
            </td>
            <td class="mono nowrap">${tech.whatsapp_phone ? escapeHtml(displayPhone(tech.whatsapp_phone)) : '<span class="dim">Add WhatsApp number</span>'}</td>
            <td class="nowrap"><span class="pill ${openCount > 0 ? 'pill-blue' : ''}">${openCount} open</span></td>
            <td class="nowrap muted">${escapeHtml(fmtDate(tech.created_at, tz))}</td>
            <td class="right">
              <div class="btn-row" style="justify-content:flex-end">
                ${tech.whatsapp_phone ? `<button type="button" class="btn btn-ghost btn-sm" data-copy="${escapeHtml(tech.whatsapp_phone)}" data-label="Copy">Copy</button>` : ''}
                <details style="display:inline-block;padding:0;border:0;background:transparent;box-shadow:none">
                  <summary class="btn btn-ghost btn-sm" style="list-style:none">Edit</summary>
                  <div class="card" style="margin-top:8px;min-width:260px;text-align:left;padding:14px">
                    <form method="post" action="/dashboard/technicians/${encodeURIComponent(tech.id)}/update">
                      <div class="field"><label>Name</label><input class="input" name="name" value="${escapeHtml(tech.name)}" required maxlength="120" /></div>
                      <div class="field"><label>WhatsApp number</label><input class="input" name="whatsapp_phone" type="tel" value="${escapeHtml(tech.whatsapp_phone || '')}" placeholder="07XX XXX XXX" required /></div>
                      <button class="btn btn-sm" type="submit">Save changes</button>
                    </form>
                  </div>
                </details>
                <form method="post" action="/dashboard/technicians/${encodeURIComponent(tech.id)}/delete" data-confirm="Remove ${escapeHtml(tech.name)} from technicians? Any active links sent to them will stop working." data-confirm-label="Remove" data-confirm-danger="1">
                  <button class="btn btn-ghost btn-sm" type="submit">Remove</button>
                </form>
              </div>
            </td>
          </tr>`;
        })
        .join('')
    : `<tr><td colspan="5"><div class="empty"><strong>No technicians yet</strong>Add a name and WhatsApp number on the left to start assigning tickets with one click.</div></td></tr>`;

  return layout({
    title: 'Technicians',
    user,
    active: 'tickets',
    body: `
      ${flashFromQuery(query)}
      <div class="split" style="margin-bottom:16px">
        <div>
          <a class="muted" href="/dashboard/tickets" style="font-size:13px">&larr; Back to Support Tickets</a>
          <h2 style="margin:6px 0 4px">Technicians</h2>
          <p class="card-sub" style="margin:0">Name and WhatsApp number only — no email, password, or dashboard login. When you assign a ticket, they get a private link on WhatsApp to reply and mark it resolved.</p>
        </div>
        <span class="pill pill-blue">${technicians.length} active</span>
      </div>

      <div class="grid grid-1-2" style="align-items:start">
        <div class="card">
          <h2>Add technician</h2>
          <p class="card-sub">Numbers are normalised to international format automatically (e.g. 0740 000 000 &rarr; 254740000000).</p>
          <form method="post" action="/dashboard/technicians">
            <div class="field">
              <label for="tech-name">Name</label>
              <input class="input" id="tech-name" name="name" placeholder="e.g. Jane Wanjiku" required maxlength="120" />
            </div>
            <div class="field">
              <label for="tech-phone">WhatsApp number</label>
              <input class="input" id="tech-phone" name="whatsapp_phone" type="tel" inputmode="tel" placeholder="07XX XXX XXX" required />
            </div>
            <button class="btn btn-block" type="submit">Add technician</button>
          </form>
        </div>

        <div class="card">
          <div class="split" style="margin-bottom:12px">
            <div>
              <h2>Directory</h2>
              <p class="card-sub" style="margin:0">Available immediately in the ticket assignment picker.</p>
            </div>
          </div>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Name</th><th>WhatsApp</th><th>Open tickets</th><th>Added</th><th class="right">Actions</th></tr></thead>
              <tbody>${rowsHtml}</tbody>
            </table>
          </div>
        </div>
      </div>
    `,
  });
}
