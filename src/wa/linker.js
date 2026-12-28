import makeWASocket, { Browsers } from '@whiskeysockets/baileys';
import QRCode from 'qrcode';
import pino from 'pino';
import { config } from '../config.js';
import { randomSessionId } from '../crypto.js';
import { nowIso, run, logSessionEvent } from '../db.js';
import { displayPhone, normalizePhone } from '../phone.js';
import { createAuthState } from './authState.js';
import { encryptBundle } from './store.js';

const logger = pino({ level: 'warn' });
const attempts = new Map();
const ATTEMPT_TTL_MS = 10 * 60 * 1000;

let waVersion;

async function version() {
  if (waVersion !== undefined) return waVersion;
  try {
    const module = await import('@whiskeysockets/baileys');
    const result = await module.fetchLatestBaileysVersion();
    waVersion = result.version;
  } catch {
    waVersion = null;
  }
  return waVersion;
}

function publicAttempt(attempt) {
  return {
    attempt_id: attempt.id,
    mode: attempt.mode,
    status: attempt.status,
    qr: attempt.status === 'qr' ? attempt.qr : null,
    code: attempt.code || null,
    phone: attempt.phone ? displayPhone(attempt.phone) : null,
    session_id: attempt.sessionId || null,
    session_key: attempt.sessionId ? `whizpoint!${attempt.sessionId}` : null,
    linked_at: attempt.linkedAt || null,
    expires_at: new Date(attempt.expiresAt).toISOString(),
    error: attempt.error || null,
  };
}

function closeSocket(attempt) {
  attempt.closing = true;
  try {
    attempt.sock?.ev?.removeAllListeners?.();
    attempt.sock?.end?.(undefined);
  } catch {
    /* already closed */
  }
}

async function sendWithRetry(sock, jid, content, label, tries = 3) {
  for (let index = 1; index <= tries; index += 1) {
    try {
      const sent = await sock.sendMessage(jid, content);
      if (sent?.key?.id) {
        console.log(`[linker] ${label} delivered as ${sent.key.id}`);
        return sent.key.id;
      }
    } catch (error) {
      console.warn(`[linker] ${label} send failed (${index}/${tries}):`, error.message);
    }
    if (index < tries) await new Promise((resolve) => setTimeout(resolve, 1500));
  }
  console.warn(`[linker] ${label} could not be sent`);
  return null;
}

async function sendLinkedMessages(attempt, sessionKey) {
  const sock = attempt.sock;
  if (!sock?.user) return;

  // The freshly opened stream is still running its initial app-state queries.
  // Sending sooner can be accepted locally but dropped by WhatsApp, so give the
  // socket a moment and then send to the phone JID (a device-suffixed self JID
  // can be silently discarded).
  await new Promise((resolve) => setTimeout(resolve, 2500));

  const phone = attempt.phone || normalizePhone(String(sock.user.id || '').split(':')[0].split('@')[0]);
  const jid = phone ? `${phone}@s.whatsapp.net` : sock.user.id;
  const linkedAt = new Date().toLocaleString('en-GB', { timeZone: 'Africa/Nairobi' });

  const first = [
    '*WHATSAPP LINKED SUCCESSFULLY* ✅',
    '',
    `*Number:* ${displayPhone(attempt.phone)}`,
    `*Linked at:* ${linkedAt}`,
    '*Engine status:* Connected — ready for dashboard claiming',
    '',
    'Next step: paste your session ID into the Whizpoint dashboard › WhatsApp Session, then tap *Claim session*.',
  ].join('\n');

  await sendWithRetry(sock, jid, { text: first }, 'confirmation message');

  const second = {
    interactive: {
      header: { title: 'Security notice' },
      body: [
        '*SECURITY NOTICE* 🔐',
        '',
        'Your session key is a login credential for this WhatsApp device. Anyone who has it can send messages as this number.',
        '',
        'Tap *Copy Session Key*, then paste it into the dashboard Session Manager.',
        '',
        'Never share, forward, screenshot for public posting, or paste this key into untrusted chats, websites or support tickets.',
      ].join('\n'),
      footer: `${config.publicUrl.includes('whizpoint') ? 'Whizpoint' : 'Whizpoint API'} • keep this private`,
      nativeFlow: {
        buttons: [
          { type: 'cta_copy', text: 'Copy Session Key', code: sessionKey },
          { type: 'cta_url', text: 'Open Dashboard', url: `${config.publicUrl}/dashboard/session` },
        ],
      },
    },
  };

  const securityId = await sendWithRetry(sock, jid, second, 'security notice');
  if (!securityId) {
    await sendWithRetry(
      sock,
      jid,
      {
        text: [
          '*SECURITY NOTICE* 🔐',
          '',
          'Your session key is a login credential for this WhatsApp device. Do not share it with anyone.',
          '',
          'The copy button could not be delivered in this chat. Return to the Session Linker page in your browser — the key is displayed there for claiming. If you have closed it, open the dashboard Session Manager and request help.',
          '',
          `Dashboard: ${config.publicUrl}/dashboard/session`,
        ].join('\n'),
      },
      'security fallback',
    );
  }
}

async function finalize(attempt) {
  if (attempt.finalized) return;
  attempt.finalized = true;
  attempt.status = 'linking';

  let sessionId = null;
  try {
    attempt.phone = attempt.phone || normalizePhone(attempt.sock?.user?.id?.split(':')[0]);
    sessionId = randomSessionId();
    const createdAt = nowIso();
    const leaseOwner = `linker:${attempt.id}`;
    const leaseExpires = new Date(Date.now() + 90 * 1000).toISOString();

    // Hold a lease while the temporary socket is alive so a production worker
    // can never connect the same credentials concurrently (which would be a 440).
    await run(
      `INSERT INTO wa_sessions
        (id, tenant_id, phone, label, status, bundle_enc, bundle_version, lease_owner, lease_expires_at, created_at, updated_at)
       VALUES (?, NULL, ?, ?, 'linking', ?, 1, ?, ?, ?, ?)`,
      [
        sessionId,
        attempt.phone || null,
        `Linked ${createdAt}`,
        encryptBundle(attempt.auth.snapshot()),
        leaseOwner,
        leaseExpires,
        createdAt,
        createdAt,
      ],
    );

    attempt.sessionId = sessionId;
    attempt.linkedAt = createdAt;
    await logSessionEvent(sessionId, 'linking', { phone: attempt.phone, mode: attempt.mode });

    await sendLinkedMessages(attempt, `whizpoint!${sessionId}`);

    // Capture Signal keys created while sending, then let WhatsApp acknowledge
    // the stanzas before the temporary socket is torn down. Closing too soon can
    // abort a stanza that sendMessage() already resolved locally.
    await run(
      `UPDATE wa_sessions SET bundle_enc = ?, updated_at = ? WHERE id = ? AND tenant_id IS NULL`,
      [encryptBundle(attempt.auth.snapshot()), nowIso(), sessionId],
    ).catch(() => {});

    await new Promise((resolve) => setTimeout(resolve, 5000));
    closeSocket(attempt);
    // Give WhatsApp a moment to release the old stream before a worker may connect.
    await new Promise((resolve) => setTimeout(resolve, 800));

    await run(
      `UPDATE wa_sessions
          SET status = CASE WHEN tenant_id IS NULL THEN 'unclaimed' ELSE status END,
              lease_owner = NULL, lease_expires_at = NULL, updated_at = ?
        WHERE id = ? AND lease_owner = ?`,
      [nowIso(), sessionId, leaseOwner],
    );

    attempt.status = 'linked';
    await logSessionEvent(sessionId, 'linked', { phone: attempt.phone, mode: attempt.mode });
    console.log(`[linker] session whizpoint!${sessionId} created for ${attempt.phone}`);
  } catch (error) {
    attempt.status = 'error';
    attempt.error = `Could not finish linking: ${error.message}`;
    console.error('[linker] finalize failed:', error);
    if (sessionId) {
      await run(`DELETE FROM wa_sessions WHERE id = ? AND tenant_id IS NULL`, [sessionId]).catch(() => {});
    }
    closeSocket(attempt);
  }
}

const RETRYABLE_CLOSE = new Set([408, 428, 440, 503, 504]);
const MAX_RESTARTS = 3;

function closeCode(lastDisconnect) {
  return (
    lastDisconnect?.error?.output?.statusCode ??
    lastDisconnect?.error?.data?.statusCode ??
    lastDisconnect?.error?.statusCode ??
    null
  );
}

async function connect(attempt) {
  // Reuse the same auth state across restarts so the credentials registered by
  // WhatsApp during pairing survive the 515 "restart required" close.
  if (!attempt.auth) attempt.auth = createAuthState(null, () => {});
  const auth = attempt.auth;
  const options = {
    auth: auth.state,
    logger,
    browser: Browsers.ubuntu('Chrome'),
    markOnlineOnConnect: false,
    syncFullHistory: false,
    connectTimeoutMs: 60000,
    defaultQueryTimeoutMs: 60000,
    keepAliveIntervalMs: 25000,
  };
  const v = await version();
  if (v) options.version = v;

  // Drop the previous socket (and its listeners) before opening a new stream.
  const previous = attempt.sock;
  if (previous) {
    try {
      previous.ev?.removeAllListeners?.();
    } catch {
      /* already detached */
    }
    try {
      previous.end(undefined);
    } catch {
      /* already closed */
    }
  }

  const sock = makeWASocket(options);
  attempt.sock = sock;
  attempt.restarts = attempt.restarts || 0;

  async function requestCode() {
    if (attempt.mode !== 'code' || !attempt.phone || attempt.finalized || attempt.closing) return;
    // Allow one pairing-code request per socket, but never ask twice for a code
    // that WhatsApp already issued on this attempt.
    if (attempt.code || attempt.codeRequestedOn === sock) return;
    attempt.codeRequestedOn = sock;
    try {
      const code = await sock.requestPairingCode(attempt.phone);
      if (code) {
        attempt.code = code;
        if (attempt.status !== 'linked' && !attempt.finalized) attempt.status = 'code';
      }
    } catch (error) {
      attempt.codeRequestedOn = null;
      console.warn('[linker] pairing code request failed:', error.message);
    }
  }

  sock.ev.on('connection.update', async (update) => {
    try {
      const { connection, qr, lastDisconnect } = update;
      if (qr && !attempt.closing && !attempt.finalized && sock === attempt.sock) {
        attempt.qr = await QRCode.toDataURL(qr, { margin: 1, width: 320, color: { dark: '#0b1220', light: '#ffffff' } });
        if (attempt.mode === 'qr') attempt.status = 'qr';
        if (attempt.mode === 'code' && !attempt.code) {
          if (attempt.status !== 'code') attempt.status = 'starting';
          await requestCode();
        }
      }
      if (connection === 'open' && !attempt.closing && !attempt.finalized) {
        await finalize(attempt);
      }
      if (connection === 'close' && !attempt.closing && !attempt.finalized) {
        const code = closeCode(lastDisconnect);
        // 515 is normal right after a successful QR scan or pairing-code entry:
        // WhatsApp asks the client to restart, then the stream opens with the
        // newly registered credentials. Without this restart the link never
        // completes and the dashboard never receives a session.
        const retryable = code === 515 || RETRYABLE_CLOSE.has(code);
        if (retryable && attempt.restarts < MAX_RESTARTS) {
          attempt.restarts += 1;
          console.warn(
            `[linker] stream closed (${code ?? 'unknown'}), restarting with saved credentials (${attempt.restarts}/${MAX_RESTARTS})`,
          );
          if (attempt.status === 'qr' || attempt.status === 'code') attempt.status = 'starting';
          attempt.error = 'Finishing the link — keep WhatsApp open for a moment.';
          setTimeout(() => {
            if (attempt.closing || attempt.finalized) return;
            connect(attempt).catch((error) => {
              attempt.status = 'error';
              attempt.error = `Reconnect failed: ${error.message}`;
              closeSocket(attempt);
            });
          }, code === 515 ? 1200 : 2500);
          return;
        }
        if (code === 401) {
          attempt.status = 'error';
          attempt.error = 'WhatsApp rejected the link (401). Start a new pairing attempt.';
        } else {
          attempt.status = 'error';
          attempt.error = `Connection closed${code ? ` (${code})` : ''}. Start a new pairing attempt.`;
        }
        closeSocket(attempt);
      }
    } catch (error) {
      console.error('[linker] connection update:', error.message);
    }
  });

  if (attempt.mode === 'code' && !attempt.code) {
    setTimeout(() => {
      if (sock === attempt.sock) requestCode();
    }, 1500);
  }
}

export async function startPairing({ mode, phone }) {
  if (mode !== 'qr' && mode !== 'code') {
    return { error: 'Choose either QR code or 8-digit pairing code' };
  }
  let normalized = null;
  if (mode === 'code') {
    normalized = normalizePhone(phone);
    if (!normalized) {
      return { error: 'Enter a valid WhatsApp number with country code (for example 254740841168)' };
    }
  }

  const attempt = {
    id: Math.random().toString(36).slice(2, 12) + Date.now().toString(36).slice(-4),
    mode,
    phone: normalized,
    status: 'starting',
    qr: null,
    code: null,
    error: null,
    sessionId: null,
    linkedAt: null,
    finalized: false,
    closing: false,
    codeRequestedOn: null,
    restarts: 0,
    expiresAt: Date.now() + ATTEMPT_TTL_MS,
    createdAt: Date.now(),
  };
  attempts.set(attempt.id, attempt);

  try {
    await connect(attempt);
  } catch (error) {
    attempt.status = 'error';
    attempt.error = `Could not start WhatsApp pairing: ${error.message}`;
    closeSocket(attempt);
  }

  return { attempt: publicAttempt(attempt) };
}

export function getAttempt(id) {
  const attempt = attempts.get(id);
  if (!attempt) return null;
  return publicAttempt(attempt);
}

export function cancelAttempt(id) {
  const attempt = attempts.get(id);
  if (!attempt) return false;
  if (attempt.status !== 'linked') {
    attempt.status = 'cancelled';
    attempt.error = 'Pairing cancelled';
  }
  closeSocket(attempt);
  setTimeout(() => attempts.delete(id), 5000);
  return true;
}

export function startLinkerCleanup() {
  setInterval(async () => {
    const now = Date.now();
    for (const [id, attempt] of attempts) {
      if (now > attempt.expiresAt) {
        if (attempt.status !== 'linked') {
          attempt.status = 'expired';
          attempt.error = 'Pairing window expired. Start a new attempt.';
        }
        closeSocket(attempt);
        attempts.delete(id);
      }
    }
    try {
      const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      await run(
        `DELETE FROM wa_sessions
          WHERE tenant_id IS NULL AND created_at < ?`,
        [cutoff],
      );
    } catch {
      /* housekeeping only */
    }
  }, 30000).unref();
}
