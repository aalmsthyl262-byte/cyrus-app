import cookieParser from 'cookie-parser';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';
import { HttpError } from './lib/errors.js';
import aiRouter from './routes/ai.js';
import authRouter from './routes/auth.js';
import chatRouter from './routes/chat.js';
import conversationsRouter from './routes/conversations.js';
import eventsRouter from './routes/events.js';
import healthRouter from './routes/health.js';
import memoriesRouter from './routes/memories.js';
import remindersRouter from './routes/reminders.js';
import settingsRouter from './routes/settings.js';
import ttsRouter from './routes/tts.js';

/**
 * The Android app (Capacitor) runs from `https://localhost` and calls this API
 * cross-origin, so those origins are always allowed. Loopback origins are
 * allowed for local development. Anything else must be listed in CORS_ORIGINS.
 */
function isAllowedOrigin(origin: string): boolean {
  if (config.corsOrigins.includes(origin)) return true;
  if (origin === 'https://localhost' || origin === 'capacitor://localhost' || origin === 'http://localhost') return true;
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
}

function cors(req: Request, res: Response, next: NextFunction): void {
  const origin = req.headers.origin;
  if (origin && isAllowedOrigin(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Max-Age', '600');
  }
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
}

function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.code, message: err.message });
    return;
  }
  if (err && typeof err === 'object' && (err as { type?: string }).type === 'entity.parse.failed') {
    res.status(400).json({ error: 'bad_json', message: 'الطلب مش صالح' });
    return;
  }
  console.error('[server] unhandled error:', err);
  res.status(500).json({ error: 'internal', message: 'صار خطأ بالخادم. جرب كمان مرة.' });
}

export function createApp(): express.Express {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(cors);
  app.use(express.json({ limit: '256kb' }));
  app.use(cookieParser());

  app.use('/api/health', healthRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/conversations', conversationsRouter);
  app.use('/api/memories', memoriesRouter);
  app.use('/api/reminders', remindersRouter);
  app.use('/api/settings', settingsRouter);
  app.use('/api/ai', aiRouter);
  app.use('/api/chat', chatRouter);
  app.use('/api/events', eventsRouter);
  app.use('/api/tts', ttsRouter);
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'not_found', message: 'المسار مش موجود' });
  });

  // In production the built SPA is served from the same origin.
  const dist = path.join(config.rootDir, 'dist');
  if (fs.existsSync(dist)) {
    app.use(express.static(dist, { index: false, maxAge: '1h' }));
    app.use((req, res, next) => {
      if (req.method === 'GET' && !req.path.startsWith('/api')) {
        res.sendFile(path.join(dist, 'index.html'));
        return;
      }
      next();
    });
  }

  app.use(errorHandler);
  return app;
}
