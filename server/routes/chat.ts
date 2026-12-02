import { Router } from 'express';
import { z } from 'zod';
import { generateReply } from '../ai/orchestrator.js';
import { requireAuth, type AuthedRequest } from '../auth/middleware.js';
import { scrubRetiredName } from '../lib/forbidden.js';
import { timezoneSchema, parseBody } from '../lib/validation.js';
import {
  addMessage,
  createConversation,
  getConversation,
  listMessages,
  updateConversation,
} from '../repos/conversations.js';
import { listMemories } from '../repos/memories.js';
import { listReminders } from '../repos/reminders.js';
import { getSettings } from '../repos/settings.js';
import { updateUser } from '../repos/users.js';
import type { User } from '../types.js';

const router = Router();
router.use(requireAuth);

const capabilitiesSchema = z.object({
  platform: z.enum(['web', 'android', 'ios', 'unknown']).default('unknown'),
  flashlight: z.boolean().default(false),
  alarm: z.boolean().default(false),
  openApp: z.boolean().default(false),
  notifications: z.boolean().default(false),
  microphone: z.boolean().default(true),
});

const chatSchema = z.object({
  conversationId: z.string().max(64).optional(),
  message: z.string().trim().min(1, 'اكتب إشي أول').max(4000, 'الرسالة طويلة كتير'),
  mode: z.enum(['voice', 'text']).default('text'),
  timezone: timezoneSchema.optional(),
  capabilities: capabilitiesSchema.optional(),
});

function makeTitle(text: string): string {
  const cleaned = text
    .replace(/^(?:يا\s+)?(?:CYRUS|سيرس)[،,\s]*/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  const base = cleaned || text.trim();
  return base.length > 44 ? `${base.slice(0, 44)}…` : base;
}

router.post('/', async (req: AuthedRequest, res) => {
  const body = parseBody(chatSchema, req.body);
  let user: User = req.user!;
  if (body.timezone && body.timezone !== user.timezone) {
    user = updateUser(user.id, { timezone: body.timezone }) ?? user;
  }
  const settings = getSettings(user.id);
  const saveHistory = settings.privacy.saveHistory;

  const existing = body.conversationId ? getConversation(user.id, body.conversationId) : null;
  const conversation = existing ?? (saveHistory ? createConversation(user.id) : null);
  const conversationId = conversation?.id ?? 'ephemeral';

  const history = conversation ? listMessages(user.id, conversation.id, { limit: 30 }) : [];
  const memories = listMemories(user.id, { status: 'approved', limit: 100 });
  const reminders = listReminders(user.id, { status: 'pending', limit: 200 });
  const nowMs = Date.now();
  const text = scrubRetiredName(body.message);

  const userMessage = saveHistory
    ? addMessage(user.id, conversationId, { role: 'user', content: text, meta: { mode: body.mode }, createdAt: nowMs })
    : { id: `tmp-${nowMs}`, conversationId, userId: user.id, role: 'user' as const, content: text, meta: { mode: body.mode }, createdAt: nowMs };

  const reply = await generateReply({
    user,
    settings,
    conversationId,
    text,
    source: body.mode === 'voice' ? 'voice' : 'text',
    history,
    memories,
    reminders,
    state: conversation?.state ?? {},
    capabilities: body.capabilities ?? {
      platform: 'unknown',
      flashlight: false,
      alarm: false,
      openApp: false,
      notifications: false,
      microphone: true,
    },
    nowMs,
  });

  const meta = {
    provider: reply.provider,
    providerLabel: reply.providerLabel,
    offline: reply.offline,
    fallbackFrom: reply.fallbackFrom,
    mode: body.mode,
    latencyMs: reply.latencyMs,
    actions: reply.actions,
    toolResults: reply.toolResults,
    memoryProposal: reply.memoryProposal,
  };
  const createdAt = Math.max(Date.now(), nowMs + 1);
  const replyText = scrubRetiredName(reply.text);

  const assistantMessage = saveHistory
    ? addMessage(user.id, conversationId, { role: 'assistant', content: replyText, meta, createdAt })
    : { id: `tmp-${createdAt}`, conversationId, userId: user.id, role: 'assistant' as const, content: replyText, meta, createdAt };

  if (conversation && saveHistory) {
    updateConversation(user.id, conversation.id, {
      state: reply.state,
      ...(conversation.messageCount === 0 && !conversation.titleCustom ? { title: makeTitle(text) } : {}),
    });
  }

  res.json({
    conversationId,
    saved: saveHistory,
    userMessage,
    assistantMessage,
    reply: {
      provider: reply.provider,
      providerLabel: reply.providerLabel,
      offline: reply.offline,
      fallbackFrom: reply.fallbackFrom,
      latencyMs: reply.latencyMs,
    },
  });
});

export default router;
