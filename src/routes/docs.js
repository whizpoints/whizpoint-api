import { Router } from 'express';
import { getSessionUser } from '../auth.js';
import { config } from '../config.js';
import { docsPage } from '../views/docs.js';

export const docsRouter = Router();

docsRouter.get('/docs', async (req, res, next) => {
  try {
    let user = null;
    try {
      user = await getSessionUser(req);
    } catch {
      user = null;
    }
    // The public docs should always show the origin the caller actually used
    // (e.g. https://wam.whizpoint.app), not a stale PUBLIC_URL env value.
    const host = String(req.get('host') || '').toLowerCase();
    const base = /^[a-z0-9.-]+(:\d{1,5})?$/.test(host)
      ? `${req.protocol}://${host}`
      : config.publicUrl;
    res.send(docsPage({ user, base }));
  } catch (error) {
    next(error);
  }
});
