import { DateTime } from 'luxon';
import { resolveDueAt } from '../lib/time.js';
import { deleteMemory, createMemory } from '../repos/memories.js';
import { createReminder, deleteReminder, updateReminder } from '../repos/reminders.js';
import { patchSettings } from '../repos/settings.js';
import { updateUser } from '../repos/users.js';
import type {
  ClientAction,
  Memory,
  MemoryCategory,
  MemoryProposal,
  Reminder,
  ReminderSource,
  RepeatRule,
  ToolResultSummary,
  User,
} from '../types.js';
import { bestMatch, normalizeArabic } from './offline/arabic.js';
import { evaluateExpression } from './offline/engine.js';
import { formatDateTimePalestinian } from './offline/format.js';
import { categorizeMemory, detectSensitive } from './offline/sensitive.js';
import type { DeviceCapabilities } from './offline/engine.js';
import type { ToolSpec } from './types.js';

export interface ToolContext {
  user: User;
  timezone: string;
  nowMs: number;
  conversationId: string;
  source: ReminderSource;
  capabilities: DeviceCapabilities;
  memories: Memory[];
  reminders: Reminder[];
  actions: ClientAction[];
  toolResults: ToolResultSummary[];
  memoryProposal: MemoryProposal | null;
}

const CATEGORIES: MemoryCategory[] = [
  'general',
  'preferences',
  'personal',
  'work',
  'health',
  'relationships',
  'goals',
  'other',
];

const REPEATS: RepeatRule[] = ['none', 'daily', 'weekdays', 'weekly', 'monthly'];

export const TOOL_SPECS: ToolSpec[] = [
  {
    name: 'get_current_time',
    description: 'Returns the current local date and time for the user. Use it whenever you need to compute a date.',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'create_reminder',
    description:
      'Saves a reminder and schedules its notification. Call this only after the user clearly asked for a reminder and you know what and when. due_at must be an ISO 8601 local date-time (e.g. 2026-12-03T09:00:00).',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Short reminder title in the user\'s language, e.g. "أشرب دوا".' },
        due_at: { type: 'string', description: 'ISO 8601 local date-time without offset, e.g. 2026-12-03T09:00:00.' },
        repeat: { type: 'string', enum: REPEATS, description: 'Repeat rule; defaults to none.' },
        note: { type: 'string', description: 'Optional extra note.' },
      },
      required: ['title', 'due_at'],
      additionalProperties: false,
    },
  },
  {
    name: 'list_reminders',
    description: 'Lists the user\'s pending reminders.',
    parameters: {
      type: 'object',
      properties: {
        scope: { type: 'string', enum: ['today', 'upcoming', 'overdue', 'all'] },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'complete_reminder',
    description: 'Marks a reminder as done. Identify it by id (preferred) or by its title.',
    parameters: {
      type: 'object',
      properties: { reminder_id: { type: 'string' }, title: { type: 'string' } },
      additionalProperties: false,
    },
  },
  {
    name: 'delete_reminder',
    description: 'Deletes a reminder. Identify it by id (preferred) or by its title.',
    parameters: {
      type: 'object',
      properties: { reminder_id: { type: 'string' }, title: { type: 'string' } },
      additionalProperties: false,
    },
  },
  {
    name: 'save_memory',
    description:
      'Stores a fact about the user for future conversations. Set needs_approval=true for anything sensitive (health, religion, politics, money, identity, private life) or that you merely inferred; it is then only proposed to the user. Only call this when the user asked to remember something or clearly stated a lasting fact.',
    parameters: {
      type: 'object',
      properties: {
        content: { type: 'string', description: 'The fact, written as a short first-person statement in Arabic.' },
        category: { type: 'string', enum: CATEGORIES },
        needs_approval: { type: 'boolean' },
      },
      required: ['content'],
      additionalProperties: false,
    },
  },
  {
    name: 'list_memories',
    description: 'Lists what the user has allowed you to remember, optionally filtered by a query.',
    parameters: {
      type: 'object',
      properties: { query: { type: 'string' } },
      additionalProperties: false,
    },
  },
  {
    name: 'delete_memory',
    description: 'Forgets a stored memory. Identify it by id (preferred) or by its content.',
    parameters: {
      type: 'object',
      properties: { memory_id: { type: 'string' }, content: { type: 'string' } },
      additionalProperties: false,
    },
  },
  {
    name: 'device_action',
    description:
      'Asks the user\'s device to perform an action. Only the actions listed as available in the system prompt can succeed. The device executes it after your reply, so say that you asked for it rather than that it is already done.',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['flashlight_on', 'flashlight_off', 'set_alarm', 'open_app', 'send_notification', 'stop_speaking'],
        },
        hour: { type: 'integer', description: '0-23, for set_alarm.' },
        minute: { type: 'integer', description: '0-59, for set_alarm.' },
        label: { type: 'string', description: 'Alarm label.' },
        app_name: { type: 'string', description: 'Name of the installed app to open, for open_app.' },
        title: { type: 'string', description: 'Notification title, for send_notification.' },
        body: { type: 'string', description: 'Notification body, for send_notification.' },
      },
      required: ['action'],
      additionalProperties: false,
    },
  },
  {
    name: 'update_assistant_name',
    description: 'Changes the nickname the user calls you by. The product name stays CYRUS.',
    parameters: {
      type: 'object',
      properties: { name: { type: 'string' } },
      required: ['name'],
      additionalProperties: false,
    },
  },
  {
    name: 'update_user_name',
    description: 'Updates how the user is addressed, when they tell you their name.',
    parameters: {
      type: 'object',
      properties: { name: { type: 'string' } },
      required: ['name'],
      additionalProperties: false,
    },
  },
  {
    name: 'calculate',
    description: 'Evaluates an arithmetic expression, e.g. "12 * (3 + 4)".',
    parameters: {
      type: 'object',
      properties: { expression: { type: 'string' } },
      required: ['expression'],
      additionalProperties: false,
    },
  },
];

const str = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');
const num = (value: unknown): number | null => {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : null;
};

function findReminder(ctx: ToolContext, args: Record<string, unknown>): Reminder | null {
  const id = str(args.reminder_id);
  if (id) {
    const byId = ctx.reminders.find((r) => r.id === id);
    if (byId) return byId;
  }
  const title = str(args.title);
  if (!title) return null;
  const best = bestMatch(title, ctx.reminders.map((r) => r.title));
  if (best && best.score >= 0.5) return ctx.reminders.find((r) => r.title === best.item) ?? null;
  return null;
}

export async function executeTool(
  name: string,
  args: Record<string, unknown>,
  ctx: ToolContext,
): Promise<Record<string, unknown>> {
  switch (name) {
    case 'get_current_time': {
      const now = DateTime.fromMillis(ctx.nowMs, { zone: ctx.timezone });
      return {
        ok: true,
        iso: now.toFormat("yyyy-LL-dd'T'HH:mm:ss"),
        formatted: formatDateTimePalestinian(ctx.nowMs, ctx.nowMs, ctx.timezone),
        weekday: now.weekdayLong,
        timezone: ctx.timezone,
      };
    }

    case 'create_reminder': {
      const title = str(args.title);
      if (!title) return { ok: false, error: 'missing_title', message: 'عنوان التذكير ناقص.' };
      const dueAt = resolveDueAt(str(args.due_at), ctx.timezone);
      if (!dueAt) {
        return {
          ok: false,
          error: 'invalid_time',
          message: 'صيغة الوقت مش واضحة. استخدم صيغة ISO 8601 مثل 2026-12-03T09:00:00.',
        };
      }
      if (dueAt < ctx.nowMs - 60_000) {
        return { ok: false, error: 'past', message: 'الوقت اللي حددته راح. اسأل المستخدم عن وقت جديد.' };
      }
      const repeat = REPEATS.includes(args.repeat as RepeatRule) ? (args.repeat as RepeatRule) : 'none';
      const reminder = createReminder(ctx.user.id, {
        title,
        note: str(args.note) || null,
        dueAt,
        repeat,
        source: ctx.source,
        conversationId: ctx.conversationId,
      });
      const formatted = formatDateTimePalestinian(reminder.dueAt, ctx.nowMs, ctx.timezone);
      ctx.toolResults.push({ tool: 'create_reminder', ok: true, summary: `${reminder.title} — ${formatted}` });
      return {
        ok: true,
        reminder: {
          id: reminder.id,
          title: reminder.title,
          due_at: DateTime.fromMillis(reminder.dueAt, { zone: ctx.timezone }).toFormat("yyyy-LL-dd'T'HH:mm:ss"),
          formatted,
          repeat: reminder.repeat,
        },
      };
    }

    case 'list_reminders': {
      const scope = str(args.scope) || 'all';
      const now = DateTime.fromMillis(ctx.nowMs, { zone: ctx.timezone });
      const startOfDay = now.startOf('day').toMillis();
      const endOfDay = now.endOf('day').toMillis();
      const list = ctx.reminders
        .filter((r) => {
          if (scope === 'today') return r.dueAt >= startOfDay && r.dueAt <= endOfDay;
          if (scope === 'overdue') return r.dueAt < ctx.nowMs;
          if (scope === 'upcoming') return r.dueAt >= ctx.nowMs;
          return true;
        })
        .sort((a, b) => a.dueAt - b.dueAt)
        .slice(0, 20)
        .map((r) => ({
          id: r.id,
          title: r.title,
          due_at: DateTime.fromMillis(r.dueAt, { zone: ctx.timezone }).toFormat("yyyy-LL-dd'T'HH:mm:ss"),
          formatted: formatDateTimePalestinian(r.dueAt, ctx.nowMs, ctx.timezone),
          repeat: r.repeat,
        }));
      return { ok: true, count: list.length, reminders: list };
    }

    case 'complete_reminder':
    case 'delete_reminder': {
      const reminder = findReminder(ctx, args);
      if (!reminder) return { ok: false, error: 'not_found', message: 'ما لقيت تذكير مطابق.' };
      if (name === 'complete_reminder') {
        updateReminder(ctx.user.id, reminder.id, { status: 'done' });
        ctx.toolResults.push({ tool: 'complete_reminder', ok: true, summary: reminder.title });
      } else {
        deleteReminder(ctx.user.id, reminder.id);
        ctx.toolResults.push({ tool: 'delete_reminder', ok: true, summary: reminder.title });
      }
      return { ok: true, reminder: { id: reminder.id, title: reminder.title } };
    }

    case 'save_memory': {
      const content = str(args.content);
      if (content.length < 2) return { ok: false, error: 'empty', message: 'المحتوى فاضي.' };
      const duplicate = ctx.memories.find((m) => normalizeArabic(m.content) === normalizeArabic(content));
      if (duplicate) return { ok: true, duplicate: true, memory: { id: duplicate.id, content: duplicate.content } };
      const category = CATEGORIES.includes(args.category as MemoryCategory)
        ? (args.category as MemoryCategory)
        : categorizeMemory(content);
      const sensitive = detectSensitive(content).sensitive;
      const needsApproval = sensitive || args.needs_approval === true;
      const memory = createMemory(ctx.user.id, {
        content,
        category,
        source: 'assistant',
        status: needsApproval ? 'pending' : 'approved',
        sensitive,
      });
      if (needsApproval) {
        ctx.memoryProposal = { id: memory.id, content: memory.content, category: memory.category, sensitive };
      } else {
        ctx.toolResults.push({ tool: 'save_memory', ok: true, summary: memory.content });
      }
      return {
        ok: true,
        saved: !needsApproval,
        pending_approval: needsApproval,
        sensitive,
        memory: { id: memory.id, content: memory.content, category: memory.category },
      };
    }

    case 'list_memories': {
      const query = normalizeArabic(str(args.query));
      const list = ctx.memories
        .filter((m) => !query || normalizeArabic(m.content).includes(query))
        .slice(0, 30)
        .map((m) => ({ id: m.id, content: m.content, category: m.category }));
      return { ok: true, count: list.length, memories: list };
    }

    case 'delete_memory': {
      const id = str(args.memory_id);
      let target = id ? ctx.memories.find((m) => m.id === id) ?? null : null;
      if (!target) {
        const content = str(args.content);
        if (content) {
          const best = bestMatch(content, ctx.memories.map((m) => m.content));
          if (best && best.score >= 0.5) target = ctx.memories.find((m) => m.content === best.item) ?? null;
        }
      }
      if (!target) return { ok: false, error: 'not_found', message: 'ما لقيت ذكرى مطابقة.' };
      deleteMemory(ctx.user.id, target.id);
      ctx.toolResults.push({ tool: 'delete_memory', ok: true, summary: target.content });
      return { ok: true, memory: { id: target.id, content: target.content } };
    }

    case 'device_action': {
      const action = str(args.action);
      const caps = ctx.capabilities;
      const unsupported = (what: string): Record<string, unknown> => ({
        ok: false,
        error: 'unsupported',
        message: `${what} غير متاح على هذه المنصة. اشرح للمستخدم بوضوح أنه يحتاج تطبيق Android.`,
      });
      switch (action) {
        case 'flashlight_on':
        case 'flashlight_off':
          if (!caps.flashlight) return unsupported('الكشاف');
          ctx.actions.push({ type: 'flashlight', on: action === 'flashlight_on' });
          break;
        case 'set_alarm': {
          if (!caps.alarm) return unsupported('المنبه');
          const hour = num(args.hour);
          const minute = num(args.minute) ?? 0;
          if (hour === null || hour < 0 || hour > 23 || minute < 0 || minute > 59) {
            return { ok: false, error: 'invalid_time', message: 'الساعة أو الدقائق غير صالحة.' };
          }
          ctx.actions.push({ type: 'alarm', hour, minute, label: str(args.label) || 'CYRUS' });
          break;
        }
        case 'open_app': {
          if (!caps.openApp) return unsupported('فتح التطبيقات');
          const appName = str(args.app_name);
          if (!appName) return { ok: false, error: 'missing_app', message: 'اسم التطبيق ناقص.' };
          ctx.actions.push({ type: 'open_app', name: appName });
          break;
        }
        case 'send_notification': {
          if (!caps.notifications) return unsupported('الإشعارات');
          ctx.actions.push({
            type: 'notification',
            title: str(args.title) || 'CYRUS',
            body: str(args.body) || 'إشعار من CYRUS',
          });
          break;
        }
        case 'stop_speaking':
          ctx.actions.push({ type: 'stop_speaking' });
          break;
        default:
          return { ok: false, error: 'unknown_action', message: 'الأمر غير معروف.' };
      }
      return {
        ok: true,
        queued: true,
        note: 'سيُنفَّذ الأمر على جهاز المستخدم بعد ردك. قل إنك طلبت التنفيذ ولا تؤكد أنه اكتمل.',
      };
    }

    case 'update_assistant_name': {
      const name = str(args.name).slice(0, 30);
      if (name.length < 2) return { ok: false, error: 'invalid_name' };
      patchSettings(ctx.user.id, { assistantName: name });
      ctx.toolResults.push({ tool: 'update_assistant_name', ok: true, summary: name });
      return { ok: true, name };
    }

    case 'update_user_name': {
      const name = str(args.name).slice(0, 60);
      if (name.length < 2) return { ok: false, error: 'invalid_name' };
      updateUser(ctx.user.id, { name });
      ctx.toolResults.push({ tool: 'update_user_name', ok: true, summary: name });
      return { ok: true, name };
    }

    case 'calculate': {
      const expression = str(args.expression).replace(/[^\d+\-*/%^().\s]/g, ' ').replace(/\s+/g, ' ').trim();
      const result = evaluateExpression(expression);
      if (result === null) return { ok: false, error: 'invalid_expression', message: 'ما قدرت أحسب التعبير.' };
      return { ok: true, result };
    }

    default:
      return { ok: false, error: 'unknown_tool', message: `الأداة ${name} غير موجودة.` };
  }
}
