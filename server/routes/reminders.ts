import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, type AuthedRequest } from '../auth/middleware.js';
import { formatDateTimePalestinian } from '../ai/offline/format.js';
import { parseReminderText } from '../ai/offline/timeParser.js';
import { badRequest, notFound } from '../lib/errors.js';
import { scrubRetiredName } from '../lib/forbidden.js';
import { nextOccurrence, resolveDueAt } from '../lib/time.js';
import { idParamSchema, parseBody, repeatRules } from '../lib/validation.js';
import {
  createReminder,
  deleteReminder,
  getReminder,
  listReminders,
  listUnseen,
  markSeen,
  updateReminder,
} from '../repos/reminders.js';

const router = Router();
router.use(requireAuth);

const listQuerySchema = z.object({
  status: z.enum(['pending', 'done', 'cancelled', 'all']).optional(),
  unseen: z.enum(['1', 'true']).optional(),
  limit: z.coerce.number().int().min(1).max(1000).optional(),
});

const createSchema = z.object({
  title: z.string().trim().min(1, 'اكتب عنوان التذكير').max(200, 'العنوان طويل كتير'),
  note: z.string().trim().max(500).nullable().optional(),
  dueAt: z.union([z.number(), z.string().min(1)]),
  repeat: z.enum(repeatRules).optional(),
  source: z.enum(['voice', 'text', 'ui']).optional(),
});

const updateSchema = z.object({
  title: z.string().trim().min(1, 'العنوان فاضي').max(200).optional(),
  note: z.string().trim().max(500).nullable().optional(),
  dueAt: z.union([z.number(), z.string().min(1)]).optional(),
  repeat: z.enum(repeatRules).optional(),
  status: z.enum(['pending', 'done', 'cancelled']).optional(),
});

const ackSchema = z.object({ ids: z.array(z.string().min(1).max(64)).min(1).max(100) });

router.get('/', (req: AuthedRequest, res) => {
  const q = parseBody(listQuerySchema, req.query);
  const user = req.user!;
  if (q.unseen) {
    res.json({ reminders: listUnseen(user.id) });
    return;
  }
  res.json({ reminders: listReminders(user.id, { status: q.status ?? 'all', limit: q.limit }) });
});

router.post('/parse', (req: AuthedRequest, res) => {
  const body = parseBody(z.object({ text: z.string().trim().min(1).max(500) }), req.body);
  const user = req.user!;
  const nowMs = Date.now();
  const parsed = parseReminderText(body.text, nowMs, user.timezone);
  res.json({
    title: parsed.title,
    isReminderRequest: parsed.isReminderRequest,
    dueAt: parsed.time?.dueAt ?? null,
    formatted: parsed.time ? formatDateTimePalestinian(parsed.time.dueAt, nowMs, user.timezone) : null,
    assumptions: parsed.time?.assumptions ?? [],
    isPast: parsed.time?.isPast ?? false,
  });
});

router.post('/ack', (req: AuthedRequest, res) => {
  const body = parseBody(ackSchema, req.body);
  const updated = markSeen(req.user!.id, body.ids);
  res.json({ ok: true, updated });
});

router.post('/', (req: AuthedRequest, res) => {
  const body = parseBody(createSchema, req.body);
  const user = req.user!;
  const dueAt = resolveDueAt(body.dueAt, user.timezone);
  if (dueAt === null) throw badRequest('الوقت مش صالح', 'invalid_due_at');
  if (dueAt < Date.now() - 60_000) throw badRequest('الوقت اللي اخترته راح', 'past_due_at');
  const reminder = createReminder(user.id, {
    title: scrubRetiredName(body.title),
    note: body.note ? scrubRetiredName(body.note) : null,
    dueAt,
    repeat: body.repeat ?? 'none',
    source: body.source ?? 'ui',
  });
  res.status(201).json({ reminder });
});

router.patch('/:id', (req: AuthedRequest, res) => {
  const id = parseBody(idParamSchema, req.params.id);
  const body = parseBody(updateSchema, req.body);
  const user = req.user!;
  const current = getReminder(user.id, id);
  if (!current) throw notFound('التذكير مش موجود');

  let dueAt: number | undefined;
  if (body.dueAt !== undefined) {
    const resolved = resolveDueAt(body.dueAt, user.timezone);
    if (resolved === null) throw badRequest('الوقت مش صالح', 'invalid_due_at');
    dueAt = resolved;
  }

  // Completing a repeating reminder rolls it forward instead of closing it.
  if (body.status === 'done' && current.repeat !== 'none' && current.status === 'pending') {
    const nextDue = nextOccurrence(current.dueAt, current.repeat, user.timezone);
    const reminder = updateReminder(user.id, id, {
      dueAt: nextDue,
      notifiedAt: null,
      seenAt: null,
      ...(body.title !== undefined ? { title: scrubRetiredName(body.title) } : {}),
      ...(body.note !== undefined ? { note: body.note ? scrubRetiredName(body.note) : null } : {}),
      ...(body.repeat !== undefined ? { repeat: body.repeat } : {}),
    });
    res.json({ reminder, advanced: true });
    return;
  }

  const reminder = updateReminder(user.id, id, {
    ...(body.title !== undefined ? { title: scrubRetiredName(body.title) } : {}),
    ...(body.note !== undefined ? { note: body.note ? scrubRetiredName(body.note) : null } : {}),
    ...(dueAt !== undefined ? { dueAt } : {}),
    ...(body.repeat !== undefined ? { repeat: body.repeat } : {}),
    ...(body.status !== undefined ? { status: body.status } : {}),
  });
  if (!reminder) throw notFound('التذكير مش موجود');
  res.json({ reminder });
});

router.delete('/:id', (req: AuthedRequest, res) => {
  const id = parseBody(idParamSchema, req.params.id);
  if (!deleteReminder(req.user!.id, id)) throw notFound('التذكير مش موجود');
  res.json({ ok: true });
});

export default router;
