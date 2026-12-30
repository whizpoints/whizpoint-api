import makeWASocket, { Browsers, DisconnectReason, fetchLatestBaileysVersion } from '@whiskeysockets/baileys';
import pino from 'pino';
import { config } from '../config.js';
import { all, one, run, nowIso, logSessionEvent } from '../db.js';
import { phoneFromJid, toTargetJid } from '../phone.js';
import { createAuthState } from './authState.js';
import {
  acquireLease,
  decryptBundle,
  encryptBundle,
  loadSession,
  makeLeaseOwner,
  releaseLease,
  renewLease,
  saveBundle,
  setSessionStatus,
} from './store.js';
import { handleInbound, handleReceipts } from './inbound.js';
import { sendSessionAlert } from '../email.js';

const logger = pino({ level: config.logLevel === 'debug' ? 'debug' : 'warn' });

let cachedVersion;
async function getWaVersion() {
  if (cachedVersion !== undefined) return cachedVersion;
  try {
    const result = await fetchLatestBaileysVersion();
    cachedVersion = result.version;
  } catch {
    cachedVersion = null;
  }
  return cachedVersion;
}

function disconnectCode(lastDisconnect) {
  return (
    lastDisconnect?.error?.output?.statusCode ??
    lastDisconnect?.error?.data?.statusCode ??
    lastDisconnect?.error?.statusCode ??
    null
  );
}

function backoffMs(attempt) {
  return Math.min(30000, 1000 * 2 ** Math.min(attempt, 5)) + Math.floor(Math.random() * 1000);
}

class WhatsAppManager {
  constructor() {
    this.entries = new Map();
    this.timers = new Map();
    this.disconnectTimers = new Map();
    this.leaseOwner = makeLeaseOwner();
    this.heartbeatTimer = null;
    this.hydrateTimer = null;
    this.started = false;
  }

  async init() {
    if (this.started) return;
    this.started = true;
    if (!config.workerEnabled) {
      console.warn('[wa] worker disabled (WHATSAPP_WORKER=off) - sessions will not connect');
      return;
    }
    this.heartbeatTimer = setInterval(() => this.heartbeat().catch(() => {}), config.heartbeatSeconds * 1000);
    const rows = await all(
      `SELECT id FROM wa_sessions
        WHERE bundle_enc IS NOT NULL AND tenant_id IS NOT NULL
          AND status NOT IN ('revoked','logged_out','conflict','unclaimed')
        ORDER BY created_at ASC`,
    );
    for (const row of rows) {
      try {
        await this.startSession(row.id);
      } catch (error) {
        console.error(`[wa] hydrate ${row.id} failed:`, error.message);
      }
    }
    // A previous process may have been killed while holding the session lease.
    // Retry free/expired leases so the account reconnects without a manual
    // restart; the lease update is atomic, so other workers are unaffected.
    this.hydrateTimer = setInterval(
      () => this.hydrateSweep().catch((error) => console.error('[wa] hydrate sweep:', error.message)),
      60 * 1000,
    );
    console.log(`[wa] manager started as ${this.leaseOwner} (${rows.length} session(s) to hydrate)`);
  }

  async hydrateSweep() {
    if (!config.workerEnabled) return;
    const now = new Date().toISOString();
    const rows = await all(
      `SELECT id FROM wa_sessions
        WHERE bundle_enc IS NOT NULL AND tenant_id IS NOT NULL
          AND status NOT IN ('revoked','logged_out','conflict','unclaimed')
          AND (lease_owner IS NULL OR lease_owner = ? OR lease_expires_at IS NULL OR lease_expires_at < ?)`,
      [this.leaseOwner, now],
    );
    for (const row of rows) {
      if (this.entries.has(row.id)) continue;
      await this.startSession(row.id).catch((error) => {
        console.error(`[wa] sweep ${row.id} failed:`, error.message);
      });
    }
  }

  heartbeat() {
    const jobs = [];
    for (const entry of this.entries.values()) {
      if (entry.status === 'online' || entry.status === 'connecting') {
        jobs.push(renewLease(entry.id, this.leaseOwner));
      }
    }
    return Promise.allSettled(jobs);
  }

  isOnline(sessionId) {
    const entry = this.entries.get(sessionId);
    return Boolean(entry && entry.status === 'online' && entry.sock);
  }

  statusOf(sessionId) {
    return this.entries.get(sessionId)?.status || null;
  }

  clearDisconnectAlert(sessionId) {
    const timer = this.disconnectTimers.get(sessionId);
    if (timer) {
      clearTimeout(timer);
      this.disconnectTimers.delete(sessionId);
    }
  }

  scheduleDisconnectAlert(entry, detail) {
    if (this.disconnectTimers.has(entry.id) || entry.shuttingDown) return;
    const delayMs = Math.max(5, config.disconnectAlertDelaySeconds) * 1000;
    const timer = setTimeout(() => {
      this.disconnectTimers.delete(entry.id);
      if (this.isOnline(entry.id) || entry.shuttingDown) return;
      sendSessionAlert({
        tenantId: entry.tenantId,
        sessionId: entry.id,
        phone: entry.phone,
        event: 'disconnected',
        detail,
      }).catch(() => {});
    }, delayMs);
    timer.unref?.();
    this.disconnectTimers.set(entry.id, timer);
  }

  async startSession(sessionId, { force = false } = {}) {
    const row = await loadSession(sessionId);
    if (!row) return { ok: false, error: 'not_found' };
    if (!row.tenant_id) return { ok: false, error: 'unclaimed' };
    if (!row.bundle_enc) return { ok: false, error: 'no_credentials' };
    if (row.status === 'revoked' || row.status === 'logged_out') return { ok: false, error: row.status };

    const pending = this.timers.get(sessionId);
    if (pending) {
      clearTimeout(pending);
      this.timers.delete(sessionId);
    }

    const existing = this.entries.get(sessionId);
    if (existing) {
      if (existing.status === 'online' && !force) return { ok: true, status: 'online' };
      if (!force) return { ok: true, status: existing.status };
      await this.stopEntry(existing, 'restart');
    }

    const leaseOk = await acquireLease(sessionId, this.leaseOwner);
    if (!leaseOk) {
      await logSessionEvent(sessionId, 'lease_denied', 'Another worker instance owns this session');
      return { ok: false, error: 'lease_held' };
    }

    let bundle;
    try {
      bundle = decryptBundle(row.bundle_enc);
      if (!bundle?.creds) throw new Error('bundle has no credentials');
    } catch (error) {
      await setSessionStatus(sessionId, 'error', {
        last_error: `Stored session could not be decrypted: ${error.message}`,
        lease_owner: null,
        lease_expires_at: null,
      });
      await releaseLease(sessionId, this.leaseOwner);
      await logSessionEvent(sessionId, 'bundle_error', error.message);
      sendSessionAlert({
        tenantId: row.tenant_id,
        sessionId,
        phone: row.phone,
        event: 'error',
        detail: `Stored session could not be decrypted: ${error.message}`,
      }).catch(() => {});
      return { ok: false, error: 'bundle_error' };
    }

    const entry = {
      id: sessionId,
      tenantId: row.tenant_id,
      phone: row.phone,
      status: 'connecting',
      sock: null,
      auth: createAuthState(bundle, () => this.schedulePersist(entry)),
      saveTimer: null,
      saveChain: Promise.resolve(),
      reconnects: 0,
      shuttingDown: false,
      stopping: false,
      dead: false,
      lastSavedAt: null,
    };
    this.entries.set(sessionId, entry);
    await setSessionStatus(sessionId, 'connecting');
    await logSessionEvent(sessionId, 'hydrating', { leaseOwner: this.leaseOwner });

    try {
      await this.connectSocket(entry);
    } catch (error) {
      await logSessionEvent(sessionId, 'connect_error', error.message);
      await setSessionStatus(sessionId, 'error', { last_error: error.message });
      await releaseLease(sessionId, this.leaseOwner);
      this.entries.delete(sessionId);
      sendSessionAlert({
        tenantId: row.tenant_id,
        sessionId,
        phone: row.phone,
        event: 'error',
        detail: error.message,
      }).catch(() => {});
      return { ok: false, error: 'connect_error' };
    }
    return { ok: true, status: 'connecting' };
  }

  async connectSocket(entry) {
    const version = await getWaVersion();
    const options = {
      auth: entry.auth.state,
      logger,
      browser: Browsers.ubuntu('Chrome'),
      markOnlineOnConnect: false,
      syncFullHistory: false,
      generateHighQualityLinkPreview: false,
      connectTimeoutMs: 60000,
      defaultQueryTimeoutMs: 60000,
      keepAliveIntervalMs: 25000,
      retryRequestDelayMs: 2000,
    };
    if (version) options.version = version;

    const sock = makeWASocket(options);
    entry.sock = sock;

    sock.ev.on('creds.update', () => {
      entry.auth.saveCreds();
    });

    sock.ev.on('connection.update', (update) => {
      this.onConnectionUpdate(entry, update).catch((error) => {
        console.error(`[wa] ${entry.id} connection handler:`, error.message);
      });
    });

    sock.ev.on('messages.upsert', async ({ messages, type }) => {
      for (const msg of messages || []) {
        try {
          if (msg.key?.fromMe) continue;
          // 'notify' is a live message. 'append' arrives during history sync
          // (e.g. sent while the socket was briefly down) - accept only fresh
          // ones so old chat history is never replayed as new commands.
          const ts = Number(msg.messageTimestamp || 0) * 1000;
          const fresh = !ts || Date.now() - ts < 5 * 60 * 1000;
          if (type !== 'notify' && !fresh) continue;
          console.log(`[wa] ${entry.id} inbound ${type} from ${msg.key?.remoteJid || '?'}`);
          // Resolve WhatsApp privacy IDs (@lid) to phone-number JIDs so chat
          // flows (PAY, phone replies) match the recipient we sent to.
          const remoteJid = String(msg.key?.remoteJid || '');
          if (remoteJid.endsWith('@lid')) {
            let pnJid = String(msg.key?.remoteJidAlt || '').endsWith('@s.whatsapp.net')
              ? String(msg.key.remoteJidAlt)
              : null;
            if (!pnJid) {
              try {
                const pn = await entry.sock.signalRepository?.lidMapping?.getPNForLID(remoteJid);
                if (pn) pnJid = /^\d+$/.test(String(pn)) ? `${pn}@s.whatsapp.net` : String(pn);
              } catch {
                /* fall through with unresolved LID */
              }
            }
            console.log(`[wa] ${entry.id} LID ${remoteJid} -> ${pnJid || 'unresolved'}`);
            if (pnJid) msg.key = { ...msg.key, remoteJid: pnJid };
          }
          await handleInbound({ sessionId: entry.id, tenantId: entry.tenantId, msg });
        } catch (error) {
          console.error(`[wa] ${entry.id} inbound:`, error.message);
        }
      }
    });

    sock.ev.on('messages.update', (updates) => {
      for (const update of updates || []) {
        if (update?.update?.status !== 0) continue;
        const id = update.key?.id;
        const code = update.update?.messageStubParameters?.[0] || 'unknown';
        console.warn(`[wa] ${entry.id} WhatsApp rejected message ${id} (ack ${code})`);
        // Do not leave a rejected bubble marked as sent.
        run(
          `UPDATE messages SET status = 'failed', error = ?, updated_at = ? WHERE wa_message_id = ?`,
          [`WhatsApp rejected the message (ack ${code})`, nowIso(), id],
        ).catch(() => {});
      }
    });

    sock.ev.on('message-receipt.update', async (updates) => {
      try {
        await handleReceipts({ tenantId: entry.tenantId, updates });
      } catch (error) {
        console.error(`[wa] ${entry.id} receipts:`, error.message);
      }
    });
  }

  async onConnectionUpdate(entry, update) {
    const { connection, lastDisconnect, qr } = update || {};

    if (qr && !entry.shuttingDown) {
      entry.status = 'connecting';
      await setSessionStatus(entry.id, 'connecting', {
        last_error: 'WhatsApp requested a new QR - stored credentials may be invalid',
      });
      await logSessionEvent(entry.id, 'qr_requested', 'Credentials rejected; session needs re-pairing');
      sendSessionAlert({
        tenantId: entry.tenantId,
        sessionId: entry.id,
        phone: entry.phone,
        event: 'qr_requested',
        detail: 'WhatsApp requested a new QR scan — stored credentials may be invalid.',
      }).catch(() => {});
      return;
    }

    if (connection === 'open') {
      entry.status = 'online';
      entry.reconnects = 0;
      const phone = phoneFromJid(entry.sock?.user?.id) || entry.phone;
      entry.phone = phone;
      await run(
        `UPDATE wa_sessions
            SET status = 'online', phone = ?, last_error = NULL, last_seen_at = ?, lease_owner = ?, lease_expires_at = ?, updated_at = ?
          WHERE id = ?`,
        [
          phone || null,
          nowIso(),
          this.leaseOwner,
          new Date(Date.now() + config.leaseSeconds * 1000).toISOString(),
          nowIso(),
          entry.id,
        ],
      );
      await logSessionEvent(entry.id, 'online', { phone, leaseOwner: this.leaseOwner });
      await this.persistNow(entry);
      this.clearDisconnectAlert(entry.id);
      sendSessionAlert({
        tenantId: entry.tenantId,
        sessionId: entry.id,
        phone,
        event: 'recovered',
      }).catch(() => {});
      console.log(`[wa] ${entry.id} online as ${phone}`);
      // Keep the WhatsApp Management group picker warm on every connection.
      this.fetchGroups(entry.id).catch((error) => {
        console.warn(`[wa] group sync failed for ${entry.id}:`, error.message);
      });
      return;
    }

    if (connection === 'close' && !entry.shuttingDown && !entry.dead) {
      const code = disconnectCode(lastDisconnect);
      const rawMessage = lastDisconnect?.error?.message || 'connection closed';
      entry.sock = null;

      if (code === DisconnectReason.loggedOut || code === 401) {
        entry.dead = true;
        await run(
          `UPDATE wa_sessions
              SET status = 'logged_out', bundle_enc = NULL, lease_owner = NULL, lease_expires_at = NULL,
                  last_error = ?, updated_at = ?
            WHERE id = ?`,
          ['WhatsApp device logged out (401). Re-pair this number.', nowIso(), entry.id],
        );
        await logSessionEvent(entry.id, 'logged_out', rawMessage);
        this.clearDisconnectAlert(entry.id);
        this.entries.delete(entry.id);
        sendSessionAlert({
          tenantId: entry.tenantId,
          sessionId: entry.id,
          phone: entry.phone,
          event: 'logged_out',
          detail: rawMessage,
        }).catch(() => {});
        console.warn(`[wa] ${entry.id} logged out; credentials cleared`);
        return;
      }

      if (code === DisconnectReason.connectionReplaced || code === 440) {
        entry.dead = true;
        await run(
          `UPDATE wa_sessions
              SET status = 'conflict', lease_owner = NULL, lease_expires_at = NULL, last_error = ?, updated_at = ?
            WHERE id = ?`,
          ['Session replaced by another connection (440). Stop duplicate workers using this session.', nowIso(), entry.id],
        );
        await logSessionEvent(entry.id, 'conflict', rawMessage);
        this.clearDisconnectAlert(entry.id);
        this.entries.delete(entry.id);
        sendSessionAlert({
          tenantId: entry.tenantId,
          sessionId: entry.id,
          phone: entry.phone,
          event: 'conflict',
          detail: rawMessage,
        }).catch(() => {});
        console.warn(`[wa] ${entry.id} replaced (440); reconnect suppressed`);
        return;
      }

      entry.status = 'reconnecting';
      await run(`UPDATE wa_sessions SET status = 'reconnecting', last_error = ?, updated_at = ? WHERE id = ?`, [
        `${code || 'unknown'}: ${rawMessage}`,
        nowIso(),
        entry.id,
      ]);
      await logSessionEvent(entry.id, 'reconnecting', { code, message: rawMessage });
      await this.persistNow(entry).catch(() => {});
      this.scheduleDisconnectAlert(entry, `${code || 'unknown'}: ${rawMessage}`);
      this.scheduleReconnect(entry, code);
    }
  }

  scheduleReconnect(entry, code) {
    if (this.timers.has(entry.id) || entry.dead) return;
    const delay = code === DisconnectReason.restartRequired || code === 515 ? 1500 : backoffMs(entry.reconnects);
    entry.reconnects += 1;
    const timer = setTimeout(async () => {
      this.timers.delete(entry.id);
      try {
        await this.startSession(entry.id, { force: true });
      } catch (error) {
        console.error(`[wa] ${entry.id} reconnect failed:`, error.message);
      }
    }, delay);
    this.timers.set(entry.id, timer);
    logSessionEvent(entry.id, 'reconnect_scheduled', { delay, code }).catch(() => {});
  }

  schedulePersist(entry) {
    if (entry.dead) return;
    if (entry.saveTimer) clearTimeout(entry.saveTimer);
    entry.saveTimer = setTimeout(() => {
      entry.saveTimer = null;
      this.persistNow(entry).catch((error) => console.error(`[wa] ${entry.id} persist:`, error.message));
    }, 400);
  }

  async persistNow(entry) {
    if (!entry.auth || !entry.tenantId || entry.dead) return;
    const snapshot = entry.auth.snapshot();
    const ciphertext = encryptBundle(snapshot);
    const phone = entry.phone || null;
    entry.saveChain = entry.saveChain
      .then(() => saveBundle(entry.id, ciphertext, phone))
      .then(() => {
        entry.lastSavedAt = nowIso();
      })
      .catch((error) => {
        console.error(`[wa] ${entry.id} save bundle failed:`, error.message);
        run(`UPDATE wa_sessions SET last_error = ?, updated_at = ? WHERE id = ?`, [
          `Credential persistence failed: ${error.message}`,
          nowIso(),
          entry.id,
        ]).catch(() => {});
      });
    await entry.saveChain;
  }

  async stopEntry(entry, reason) {
    if (entry.stopping) return;
    entry.stopping = true;
    entry.shuttingDown = true;
    if (entry.saveTimer) {
      clearTimeout(entry.saveTimer);
      entry.saveTimer = null;
    }
    const timer = this.timers.get(entry.id);
    if (timer) {
      clearTimeout(timer);
      this.timers.delete(entry.id);
    }
    this.clearDisconnectAlert(entry.id);
    try {
      await this.persistNow(entry);
    } catch {
      /* persistence errors are already logged */
    }
    try {
      if (entry.sock) {
        entry.sock.ev?.removeAllListeners?.();
        entry.sock.end(undefined);
      }
    } catch {
      /* socket already closed */
    }
    await releaseLease(entry.id, this.leaseOwner);
    if (this.entries.get(entry.id) === entry) this.entries.delete(entry.id);
    await logSessionEvent(entry.id, 'stopped', reason).catch(() => {});
  }

  onlineEntry(sessionId) {
    const entry = this.entries.get(sessionId);
    if (!entry || entry.status !== 'online' || !entry.sock) {
      const error = new Error('WhatsApp session is not online');
      error.code = 'SESSION_OFFLINE';
      throw error;
    }
    return entry;
  }

  /**
   * Pulls every WhatsApp group this linked number participates in and caches
   * the list in `wa_groups` so the dashboard can show a dropdown without
   * holding a live socket open.
   */
  async fetchGroups(sessionId) {
    const entry = this.onlineEntry(sessionId);
    const groups = await entry.sock.groupFetchAllParticipating();
    const rows = Object.entries(groups || {}).map(([jid, meta]) => ({
      jid,
      subject: String(meta?.subject || jid.split('@')[0]),
      participant_count: Array.isArray(meta?.participants) ? meta.participants.length : 0,
    }));
    const stamp = nowIso();
    await run(`DELETE FROM wa_groups WHERE session_id = ?`, [sessionId]);
    for (const row of rows) {
      await run(
        `INSERT OR REPLACE INTO wa_groups (session_id, jid, subject, participant_count, updated_at)
         VALUES (?, ?, ?, ?, ?)`,
        [sessionId, row.jid, row.subject, row.participant_count, stamp],
      );
    }
    console.log(`[wa] ${sessionId} synced ${rows.length} group(s)`);
    return rows;
  }

  /**
   * Plain text. Used for button-free notices and for the rare message whose
   * full text exceeds WhatsApp's 1024-character interactive body limit.
   */
  async sendText(sessionId, phone, text) {
    const entry = this.onlineEntry(sessionId);
    const sent = await entry.sock.sendMessage(toTargetJid(phone), { text: String(text || '') });
    return sent?.key?.id || null;
  }

  /**
   * Sends one interactive message: an optional image header, the body text and
   * up to three call-to-action buttons.
   *
   * WhatsApp's server rejects native quick replies, legacy reply buttons and
   * lists from a linked business account (ack 405); CTA buttons and image
   * headers are the reliable combination. URL buttons must come before copy
   * buttons or the whole bubble is rejected.
   */
  async sendInteractive(sessionId, phone, { image, body, footer, buttons }) {
    const entry = this.onlineEntry(sessionId);
    const ordered = [
      ...buttons.filter((button) => button.type !== 'cta_copy'),
      ...buttons.filter((button) => button.type === 'cta_copy'),
    ].slice(0, 3);

    // A CTA set made up only of copy buttons is rejected (ack 405); every set
    // needs at least one URL button.
    if (!ordered.some((button) => button.type === 'cta_url')) {
      console.warn(`[wa] ${sessionId} skipped copy-only button set (WhatsApp rejects it)`);
      return null;
    }

    const interactive = {
      body: String(body || ''),
      footer: footer || undefined,
      nativeFlow: {
        buttons: ordered.map((button) =>
          button.type === 'cta_copy'
            ? { type: 'cta_copy', text: button.text, code: button.code }
            : { type: 'cta_url', text: button.text, url: button.url },
        ),
      },
    };
    if (image?.buffer) interactive.header = { image: image.buffer };

    const sent = await entry.sock.sendMessage(toTargetJid(phone), { interactive });
    console.log(`[wa] ${sessionId} interactive message accepted as ${sent?.key?.id || 'unknown'}`);
    return sent?.key?.id || null;
  }

  /**
   * Delivers a rendered message as a single bubble: branded image header, full
   * text and CTA buttons together. Falls back to image/text only when there are
   * no buttons. WhatsApp caps interactive bodies at 1024 characters, so the
   * rare longer message keeps its buttons in the first bubble and sends the
   * full text as a second message rather than losing content.
   */
  async sendRendered(sessionId, phone, rendered, options = {}) {
    this.onlineEntry(sessionId);

    const full = String(rendered.fallback || rendered.body || '');
    const allButtons = (rendered.buttons || []).filter((button) => button && button.type);
    // Copy-only CTA sets are rejected by WhatsApp, so treat them as no buttons.
    const buttons = allButtons.some((button) => button.type === 'cta_url') ? allButtons : [];
    const image = options.image;
    const caption = full.length <= 1024 ? full : '';

    if (buttons.length) {
      const waId = await this.sendInteractive(sessionId, phone, {
        image,
        body: caption || full.slice(0, 1024),
        footer: rendered.footer || null,
        buttons,
      });
      if (!caption) await this.sendText(sessionId, phone, full);
      return waId;
    }

    if (image?.buffer) {
      const waId = await this.sendImage(sessionId, phone, {
        buffer: image.buffer,
        mimetype: image.mimetype || 'image/jpeg',
        caption: caption || String(rendered.title || 'Your document').slice(0, 120),
      });
      if (!caption) await this.sendText(sessionId, phone, full);
      return waId;
    }

    return this.sendText(sessionId, phone, full);
  }

  async sendDocument(sessionId, phone, document) {
    const entry = this.entries.get(sessionId);
    if (!entry || entry.status !== 'online' || !entry.sock) {
      const error = new Error('WhatsApp session is not online');
      error.code = 'SESSION_OFFLINE';
      throw error;
    }
    const content = {
      document: document.buffer,
      mimetype: document.mimetype || 'application/pdf',
      fileName: document.fileName || 'document.pdf',
      caption: document.caption || undefined,
    };
    if (document.thumbnail) content.jpegThumbnail = document.thumbnail;
    const sent = await entry.sock.sendMessage(toTargetJid(phone), content);
    return sent?.key?.id || null;
  }

  async sendImage(sessionId, phone, image) {
    const entry = this.entries.get(sessionId);
    if (!entry || entry.status !== 'online' || !entry.sock) {
      const error = new Error('WhatsApp session is not online');
      error.code = 'SESSION_OFFLINE';
      throw error;
    }
    const sent = await entry.sock.sendMessage(toTargetJid(phone), {
      image: image.buffer,
      caption: image.caption || undefined,
      mimetype: image.mimetype || 'image/jpeg',
    });
    return sent?.key?.id || null;
  }

  async restartForTenant(sessionId, tenantId) {
    const row = await loadSession(sessionId);
    if (!row || row.tenant_id !== tenantId) {
      const error = new Error('Session not found for this account');
      error.code = 'NOT_FOUND';
      throw error;
    }
    if (row.status === 'revoked') throw Object.assign(new Error('Session is revoked'), { code: 'REVOKED' });

    const entry = this.entries.get(sessionId);
    if (entry) await this.stopEntry(entry, 'restart');
    await setSessionStatus(sessionId, 'connecting', { last_error: null });
    const result = await this.startSession(sessionId, { force: true });
    if (!result.ok) throw Object.assign(new Error(`Could not restart session: ${result.error}`), { code: result.error });
    return result;
  }

  async unlinkForTenant(sessionId, tenantId) {
    const row = await loadSession(sessionId);
    if (!row || row.tenant_id !== tenantId) {
      const error = new Error('Session not found for this account');
      error.code = 'NOT_FOUND';
      throw error;
    }
    const entry = this.entries.get(sessionId);
    if (entry) {
      entry.shuttingDown = true;
      entry.dead = true;
      try {
        if (entry.sock) await entry.sock.logout();
      } catch {
        /* already disconnected */
      }
      await this.stopEntry(entry, 'unlink');
    }
    await run(
      `UPDATE wa_sessions
          SET status = 'revoked', bundle_enc = NULL, lease_owner = NULL, lease_expires_at = NULL,
              last_error = 'Unlinked by operator', updated_at = ?
        WHERE id = ?`,
      [nowIso(), sessionId],
    );
    await logSessionEvent(sessionId, 'revoked', 'Unlinked from the dashboard');
  }

  async shutdown() {
    const entries = [...this.entries.values()];
    for (const entry of entries) {
      try {
        await this.stopEntry(entry, 'shutdown');
      } catch {
        /* best effort */
      }
    }
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    this.heartbeatTimer = null;
    if (this.hydrateTimer) clearInterval(this.hydrateTimer);
    this.hydrateTimer = null;
  }
}

export const manager = new WhatsAppManager();
