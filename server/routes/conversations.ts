import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, type AuthedRequest } from '../auth/middleware.js';
import { notFound } from '../lib/errors.js';
import { idParamSchema, parseBody } from '../lib/validation.js';
import {
  createConversation,
  deleteAllConversations,
  deleteConversation,
  getConversation,
  listConversations,
  listMessages,
  updateConversation,
} from '../repos/conversations.js';

const router = Router();
router.use(requireAuth);

const listQuerySchema = z.object({
  q: z.string().max(120).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
  offset: z.coerce.number().int().min(0).optional(),
});

const createSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
});

const updateSchema = z.object({
  title: z.string().trim().min(1, 'العنوان فاضي').max(120),
});

router.get('/', (req: AuthedRequest, res) => {
  const q = parseBody(listQuerySchema, req.query);
  res.json({ conversations: listConversations(req.user!.id, q) });
});

router.post('/', (req: AuthedRequest, res) => {
  const body = parseBody(createSchema, req.body ?? {});
  const conversation = createConversation(req.user!.id, body.title);
  res.status(201).json({ conversation });
});

router.get('/:id', (req: AuthedRequest, res) => {
  const id = parseBody(idParamSchema, req.params.id);
  const conversation = getConversation(req.user!.id, id);
  if (!conversation) throw notFound('المحادثة مش موجودة');
  res.json({ conversation, messages: listMessages(req.user!.id, id, { limit: 500 }) });
});

router.patch('/:id', (req: AuthedRequest, res) => {
  const id = parseBody(idParamSchema, req.params.id);
  const body = parseBody(updateSchema, req.body);
  const conversation = updateConversation(req.user!.id, id, { title: body.title, titleCustom: true });
  if (!conversation) throw notFound('المحادثة مش موجودة');
  res.json({ conversation });
});

router.delete('/:id', (req: AuthedRequest, res) => {
  const id = parseBody(idParamSchema, req.params.id);
  if (!deleteConversation(req.user!.id, id)) throw notFound('المحادثة مش موجودة');
  res.json({ ok: true });
});

router.delete('/', (req: AuthedRequest, res) => {
  const deleted = deleteAllConversations(req.user!.id);
  res.json({ ok: true, deleted });
});

export default router;
