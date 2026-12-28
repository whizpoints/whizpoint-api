import { Router } from 'express';
import { getSessionUser } from '../auth.js';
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
    res.send(docsPage({ user }));
  } catch (error) {
    next(error);
  }
});
