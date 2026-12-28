import { Router } from 'express';
import { getSessionUser } from '../auth.js';
import { linkerPage } from '../views/linker.js';
import { startPairing, getAttempt, cancelAttempt } from '../wa/linker.js';
import { rateLimit, clientIp } from '../ratelimit.js';

export const linkerRouter = Router();

linkerRouter.get('/', async (req, res, next) => {
  try {
    let user = null;
    try {
      user = await getSessionUser(req);
    } catch {
      user = null;
    }
    res.send(linkerPage({ user }));
  } catch (error) {
    next(error);
  }
});

linkerRouter.post('/api/start', async (req, res, next) => {
  try {
    const limiter = rateLimit(`linker:${clientIp(req)}`, 8, 60 * 1000);
    if (!limiter.allowed) {
      return res.status(429).json({ error: 'Too many pairing attempts. Wait a minute and try again.' });
    }
    const mode = String(req.body?.mode || 'qr').toLowerCase();
    const phone = req.body?.phone ? String(req.body.phone) : null;
    const result = await startPairing({ mode, phone });
    if (result.error) return res.status(400).json({ error: result.error });
    return res.json(result.attempt);
  } catch (error) {
    return next(error);
  }
});

linkerRouter.get('/api/attempt/:id', (req, res) => {
  const attempt = getAttempt(req.params.id);
  if (!attempt) {
    return res.status(404).json({ error: 'Pairing attempt not found or expired. Start again.' });
  }
  return res.json(attempt);
});

linkerRouter.post('/api/cancel/:id', (req, res) => {
  const ok = cancelAttempt(req.params.id);
  if (!ok) return res.status(404).json({ error: 'Pairing attempt not found.' });
  return res.json({ cancelled: true });
});
