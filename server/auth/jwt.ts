import jwt from 'jsonwebtoken';
import { config } from '../config.js';

export interface SessionPayload {
  sub: string;
  email: string;
}

export function signSession(payload: SessionPayload): string {
  return jwt.sign(payload, config.jwtSecret, { expiresIn: config.sessionTtlSeconds });
}

export function verifySession(token: string): SessionPayload | null {
  try {
    const decoded = jwt.verify(token, config.jwtSecret) as SessionPayload;
    if (!decoded || typeof decoded.sub !== 'string') return null;
    return { sub: decoded.sub, email: decoded.email };
  } catch {
    return null;
  }
}
