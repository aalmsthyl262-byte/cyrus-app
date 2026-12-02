import type { NextFunction, Request, Response } from 'express';
import { config } from '../config.js';
import { findUserById } from '../repos/users.js';
import type { User } from '../types.js';
import { verifySession } from './jwt.js';

export interface AuthedRequest extends Request {
  user?: User;
}

export function extractToken(req: Request): string | null {
  const auth = req.headers.authorization;
  if (auth && auth.toLowerCase().startsWith('bearer ')) {
    const token = auth.slice(7).trim();
    if (token) return token;
  }
  const cookie = req.cookies?.[config.sessionCookie];
  if (typeof cookie === 'string' && cookie) return cookie;
  // Server-sent events cannot send custom headers, so a query token is allowed
  // for that endpoint only (see routes/events.ts).
  const queryToken = req.query?.token;
  if (typeof queryToken === 'string' && queryToken) return queryToken;
  return null;
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const token = extractToken(req);
  if (!token) {
    res.status(401).json({ error: 'unauthorized', message: 'لازم تسجل دخول أول' });
    return;
  }
  const payload = verifySession(token);
  if (!payload) {
    res.status(401).json({ error: 'unauthorized', message: 'الجلسة خلصت، سجل دخول من جديد' });
    return;
  }
  const user = findUserById(payload.sub);
  if (!user) {
    res.status(401).json({ error: 'unauthorized', message: 'الحساب مش موجود' });
    return;
  }
  req.user = user;
  next();
}
