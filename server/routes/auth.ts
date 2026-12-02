import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { hashPassword, verifyPassword } from '../auth/password.js';
import { signSession } from '../auth/jwt.js';
import { requireAuth, type AuthedRequest } from '../auth/middleware.js';
import { config } from '../config.js';
import { ensureDemoUser } from '../db/seed.js';
import { conflict, unauthorized } from '../lib/errors.js';
import { sanitizeSettings, sanitizeUser } from '../lib/sanitize.js';
import { parseBody, timezoneSchema } from '../lib/validation.js';
import { addMessage, createConversation } from '../repos/conversations.js';
import { ensureSettings, getSettings } from '../repos/settings.js';
import { createUser, findUserByEmail, findUserById, updateUser } from '../repos/users.js';
import type { User } from '../types.js';

const router = Router();

const registerSchema = z.object({
  name: z.string().trim().min(2, 'الاسم قصير كتير').max(60, 'الاسم طويل كتير'),
  email: z.email('الإيميل مش صحيح').max(120),
  password: z.string().min(6, 'كلمة المرور لازم تكون ٦ أحرف على الأقل').max(128),
  timezone: timezoneSchema.optional(),
});

const loginSchema = z.object({
  email: z.email('الإيميل مش صحيح').max(120),
  password: z.string().min(1, 'اكتب كلمة المرور').max(128),
});

const profileSchema = z.object({
  name: z.string().trim().min(2, 'الاسم قصير كتير').max(60).optional(),
  timezone: timezoneSchema.optional(),
});

const passwordSchema = z.object({
  currentPassword: z.string().min(1, 'اكتب كلمة المرور الحالية').max(128),
  newPassword: z.string().min(6, 'كلمة المرور الجديدة لازم تكون ٦ أحرف على الأقل').max(128),
});

function setSessionCookie(req: Request, res: Response, token: string): void {
  const forwardedProto = req.headers['x-forwarded-proto'];
  const isHttps = req.secure || forwardedProto === 'https';
  res.cookie(config.sessionCookie, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isHttps,
    maxAge: config.sessionTtlSeconds * 1000,
    path: '/',
  });
}

function authPayload(user: User) {
  return {
    user: sanitizeUser(user),
    settings: sanitizeSettings(getSettings(user.id)),
    token: signSession({ sub: user.id, email: user.email }),
  };
}

// A pre-computed hash so that a login attempt for an unknown e-mail costs the
// same time as one for a known e-mail.
const DUMMY_HASH_PROMISE = hashPassword('cyrus-dummy-password');

router.post('/register', async (req, res) => {
  const body = parseBody(registerSchema, req.body);
  if (findUserByEmail(body.email)) {
    throw conflict('في حساب مسجل بهاد الإيميل. جرب تسجل دخول.');
  }
  const user = createUser({
    email: body.email,
    name: body.name,
    passwordHash: await hashPassword(body.password),
    timezone: body.timezone || 'Asia/Gaza',
  });
  ensureSettings(user.id);

  const conversation = createConversation(user.id, 'أول محادثة');
  addMessage(user.id, conversation.id, {
    role: 'assistant',
    content:
      'أهلاً وسهلاً فيك. أنا CYRUS، مساعدك الشخصي. بنحكي باللهجة الفلسطينية، وبفتكر اللي بتوافق تحفظه، وبعمل لك تذكيرات. اضغط على الميكروفون أو اكتبلي إشي، وشوف شو بقدر أعمل.',
    meta: { provider: 'offline', providerLabel: 'المحرك المحلي', offline: true },
  });

  setSessionCookie(req, res, signSession({ sub: user.id, email: user.email }));
  res.status(201).json(authPayload(user));
});

router.post('/login', async (req, res) => {
  const body = parseBody(loginSchema, req.body);
  const row = findUserByEmail(body.email);
  const ok = row
    ? await verifyPassword(body.password, row.passwordHash)
    : (await verifyPassword(body.password, await DUMMY_HASH_PROMISE), false);
  if (!row || !ok) {
    throw unauthorized('الإيميل أو كلمة المرور غلط');
  }
  ensureSettings(row.id);
  setSessionCookie(req, res, signSession({ sub: row.id, email: row.email }));
  res.json(authPayload(row));
});

router.post('/demo', async (req, res) => {
  const user = await ensureDemoUser();
  setSessionCookie(req, res, signSession({ sub: user.id, email: user.email }));
  res.json(authPayload(user));
});

router.post('/logout', (_req, res) => {
  res.clearCookie(config.sessionCookie, { path: '/' });
  res.json({ ok: true });
});

router.get('/me', requireAuth, (req: AuthedRequest, res) => {
  const user = findUserById(req.user!.id)!;
  res.json({ user: sanitizeUser(user), settings: sanitizeSettings(getSettings(user.id)) });
});

router.patch('/profile', requireAuth, (req: AuthedRequest, res) => {
  const body = parseBody(profileSchema, req.body);
  const user = updateUser(req.user!.id, {
    name: body.name,
    timezone: body.timezone,
  });
  res.json({ user: user ? sanitizeUser(user) : null });
});

router.post('/password', requireAuth, async (req: AuthedRequest, res) => {
  const body = parseBody(passwordSchema, req.body);
  const row = findUserByEmail(req.user!.email);
  if (!row || !(await verifyPassword(body.currentPassword, row.passwordHash))) {
    throw unauthorized('كلمة المرور الحالية غلط');
  }
  updateUser(row.id, { passwordHash: await hashPassword(body.newPassword) });
  res.json({ ok: true });
});

export default router;
