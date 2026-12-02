import { Router } from 'express';
import { requireAuth, type AuthedRequest } from '../auth/middleware.js';
import { addClient } from '../services/events.js';

const router = Router();

router.get('/', requireAuth, (req: AuthedRequest, res) => {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();
  res.write(`event: connected\ndata: ${JSON.stringify({ time: Date.now() })}\n\n`);

  const remove = addClient(req.user!.id, res);
  const ping = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(ping);
    }
  }, 20_000);

  req.on('close', () => {
    clearInterval(ping);
    remove();
  });
});

export default router;
