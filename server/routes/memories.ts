import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, type AuthedRequest } from '../auth/middleware.js';
import { notFound } from '../lib/errors.js';
import { idParamSchema, memoryCategories, parseBody } from '../lib/validation.js';
import {
  createMemory,
  deleteMemory,
  getMemory,
  listMemories,
  updateMemory,
} from '../repos/memories.js';

const router = Router();
router.use(requireAuth);

const listQuerySchema = z.object({
  status: z.enum(['approved', 'pending', 'rejected', 'all']).optional(),
  category: z.enum([...memoryCategories, 'all']).optional(),
  q: z.string().max(120).optional(),
  limit: z.coerce.number().int().min(1).max(500).optional(),
});

const createSchema = z.object({
  content: z.string().trim().min(2, 'اكتب شو بدك أحفظ').max(500, 'الذكرى طويلة كتير'),
  category: z.enum(memoryCategories).optional(),
  pinned: z.boolean().optional(),
  sensitive: z.boolean().optional(),
});

const updateSchema = z.object({
  content: z.string().trim().min(2, 'اكتب شو بدك أحفظ').max(500).optional(),
  category: z.enum(memoryCategories).optional(),
  status: z.enum(['approved', 'pending', 'rejected']).optional(),
  pinned: z.boolean().optional(),
  sensitive: z.boolean().optional(),
});

router.get('/', (req: AuthedRequest, res) => {
  const q = parseBody(listQuerySchema, req.query);
  res.json({ memories: listMemories(req.user!.id, q) });
});

router.post('/', (req: AuthedRequest, res) => {
  const body = parseBody(createSchema, req.body);
  // A memory the user adds by hand is explicit approval by definition.
  const memory = createMemory(req.user!.id, {
    content: body.content,
    category: body.category ?? 'general',
    source: 'user',
    status: 'approved',
    sensitive: body.sensitive ?? false,
    pinned: body.pinned ?? false,
  });
  res.status(201).json({ memory });
});

router.patch('/:id', (req: AuthedRequest, res) => {
  const id = parseBody(idParamSchema, req.params.id);
  const body = parseBody(updateSchema, req.body);
  const memory = updateMemory(req.user!.id, id, body);
  if (!memory) throw notFound('الذكرى مش موجودة');
  res.json({ memory });
});

router.delete('/:id', (req: AuthedRequest, res) => {
  const id = parseBody(idParamSchema, req.params.id);
  if (!deleteMemory(req.user!.id, id)) throw notFound('الذكرى مش موجودة');
  res.json({ ok: true });
});

router.get('/:id', (req: AuthedRequest, res) => {
  const id = parseBody(idParamSchema, req.params.id);
  const memory = getMemory(req.user!.id, id);
  if (!memory) throw notFound('الذكرى مش موجودة');
  res.json({ memory });
});

export default router;
