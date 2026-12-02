import { DateTime } from 'luxon';
import { hashPassword } from '../auth/password.js';
import { addMessage, createConversation } from '../repos/conversations.js';
import { createMemory } from '../repos/memories.js';
import { createReminder, updateReminder } from '../repos/reminders.js';
import { ensureSettings } from '../repos/settings.js';
import { createUser, findUserByEmail } from '../repos/users.js';
import type { User } from '../types.js';

export const DEMO_EMAIL = 'demo@cyrus.app';
export const DEMO_PASSWORD = 'cyrus1234';
const DEMO_NAME = 'سامي منصور';
const DEMO_TIMEZONE = 'Asia/Gaza';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/**
 * Realistic demo content so the app feels alive on first load: a few
 * conversations in Palestinian Arabic, approved and pending memories, and
 * upcoming / overdue / completed reminders.
 */
export function seedDemoData(userId: string): void {
  const now = Date.now();
  const tz = DEMO_TIMEZONE;
  const at = (offsetMs: number): number => now + offsetMs;

  // ── Memories ──────────────────────────────────────────────────────────────
  createMemory(userId, {
    content: 'بشتغل مهندس برمجيات',
    category: 'work',
    source: 'user',
    status: 'approved',
    pinned: true,
  });
  createMemory(userId, { content: 'بحب القهوة السادة', category: 'preferences', source: 'user' });
  createMemory(userId, { content: 'ساكن في رام الله', category: 'personal', source: 'user' });
  createMemory(userId, {
    content: 'بطلع مشي بالليل لما يكون الجو صافي',
    category: 'preferences',
    source: 'assistant',
  });
  createMemory(userId, { content: 'بكره الصوت العالي', category: 'preferences', source: 'assistant' });
  createMemory(userId, { content: 'عندي أخت اسمها رنا', category: 'relationships', source: 'user' });

  // Two proposals waiting for the user's decision (one of them sensitive).
  createMemory(userId, {
    content: 'بفكر يسافر عتركيا الشهر الجاي',
    category: 'goals',
    source: 'assistant',
    status: 'pending',
  });
  createMemory(userId, {
    content: 'عنده حساسية من المكسرات',
    category: 'health',
    source: 'assistant',
    status: 'pending',
    sensitive: true,
  });

  // ── Reminders ─────────────────────────────────────────────────────────────
  const today = DateTime.fromMillis(now, { zone: tz });
  const tomorrow9 = today.plus({ days: 1 }).set({ hour: 9, minute: 0, second: 0, millisecond: 0 }).toMillis();
  const inTwoDays11 = today.plus({ days: 2 }).set({ hour: 11, minute: 0, second: 0, millisecond: 0 }).toMillis();
  const inFourDays18 = today.plus({ days: 4 }).set({ hour: 18, minute: 0, second: 0, millisecond: 0 }).toMillis();
  const callRana = at(45 * 60 * 1000);
  let callMom = at(3 * HOUR);
  if (DateTime.fromMillis(callMom, { zone: tz }).hour >= 21) {
    callMom = today.plus({ days: 1 }).set({ hour: 10, minute: 0, second: 0, millisecond: 0 }).toMillis();
  }

  createReminder(userId, {
    title: 'أروح عالدكتور',
    note: 'موعد الساعة ٩، خذ التحاليل معك',
    dueAt: tomorrow9,
    source: 'voice',
  });
  createReminder(userId, { title: 'مكالمة مع رنا', dueAt: callRana, source: 'text' });
  createReminder(userId, { title: 'أطل على أمي', dueAt: callMom, source: 'voice' });
  createReminder(userId, { title: 'اجتماع الفريق', note: 'مراجعة خطة الربع القادم', dueAt: inTwoDays11, source: 'ui' });
  createReminder(userId, { title: 'دفع فاتورة الكهرباء', dueAt: inFourDays18, source: 'ui' });

  const done = createReminder(userId, {
    title: 'شراء قهوة',
    dueAt: at(-1 * DAY),
    source: 'ui',
  });
  updateReminder(userId, done.id, { status: 'done', notifiedAt: at(-1 * DAY), seenAt: at(-1 * DAY) });

  const overdue = createReminder(userId, {
    title: 'تجديد اشتراك الجيم',
    dueAt: at(-1 * DAY - 2 * HOUR),
    source: 'ui',
  });
  updateReminder(userId, overdue.id, { notifiedAt: at(-1 * DAY - 2 * HOUR), seenAt: at(-1 * DAY - 2 * HOUR) });

  // ── Conversations ─────────────────────────────────────────────────────────
  const c1 = createConversation(userId, 'تذكيرات الصباح');
  addMessage(userId, c1.id, {
    role: 'user',
    content: 'هلا يا CYRUS، كيفك اليوم؟',
    createdAt: at(-1 * HOUR),
  });
  addMessage(userId, c1.id, {
    role: 'assistant',
    content: 'هلا والله يا سامي. الحمد لله منيح، وأنت كيفك؟ شو خططك لليوم؟',
    meta: { provider: 'offline', providerLabel: 'المحرك المحلي', offline: true, mode: 'voice' },
    createdAt: at(-1 * HOUR + 2000),
  });
  addMessage(userId, c1.id, {
    role: 'user',
    content: 'ذكرني بكرا الساعة تسعة الصبح أروح عالدكتور',
    createdAt: at(-1 * HOUR + 60_000),
  });
  addMessage(userId, c1.id, {
    role: 'assistant',
    content: 'تمام، حطيتلك تذكير: «أروح عالدكتور» — بكرا الساعة ٩ الصبح. صحتك أهم من أي شغل، لا تنسى.',
    meta: {
      provider: 'offline',
      providerLabel: 'المحرك المحلي',
      offline: true,
      mode: 'voice',
      toolResults: [{ tool: 'create_reminder', ok: true, summary: 'أروح عالدكتور — بكرا الساعة ٩ الصبح' }],
    },
    createdAt: at(-1 * HOUR + 62_000),
  });
  addMessage(userId, c1.id, {
    role: 'user',
    content: 'شو عندي تذكيرات هلأ؟',
    createdAt: at(-1 * HOUR + 120_000),
  });
  addMessage(userId, c1.id, {
    role: 'assistant',
    content: 'عندك تذكير واحد: «أروح عالدكتور» — بكرا الساعة ٩ الصبح.',
    meta: { provider: 'offline', providerLabel: 'المحرك المحلي', offline: true, mode: 'voice' },
    createdAt: at(-1 * HOUR + 122_000),
  });

  const c2 = createConversation(userId, 'قهوة وحوار');
  addMessage(userId, c2.id, {
    role: 'user',
    content: 'شو بتتذكر عني؟',
    createdAt: at(-1 * DAY),
  });
  addMessage(userId, c2.id, {
    role: 'assistant',
    content:
      'بعرف عنك هيك:\n• بشتغل مهندس برمجيات\n• بحب القهوة السادة\n• ساكن في رام الله\n• بطلع مشي بالليل لما يكون الجو صافي\n• بكره الصوت العالي',
    meta: { provider: 'offline', providerLabel: 'المحرك المحلي', offline: true, mode: 'text' },
    createdAt: at(-1 * DAY + 2000),
  });
  addMessage(userId, c2.id, {
    role: 'user',
    content: 'صح، الله يعطيك العافية. احكيلي نكتة',
    createdAt: at(-1 * DAY + 60_000),
  });
  addMessage(userId, c2.id, {
    role: 'assistant',
    content:
      'واحد راح عالدكتور قاله: كل ما بشرب قهوة بوجعني عيني. الدكتور قاله: يا حجي، غيّر الفنجان... مش القهوة.',
    meta: { provider: 'offline', providerLabel: 'المحرك المحلي', offline: true, mode: 'text' },
    createdAt: at(-1 * DAY + 62_000),
  });

  const c3 = createConversation(userId, 'تجهيز سفر');
  addMessage(userId, c3.id, {
    role: 'user',
    content: 'بفكر أسافر عتركيا الشهر الجاي. ذكرني بعد يومين أحجز الفندق',
    createdAt: at(-2 * DAY),
  });
  addMessage(userId, c3.id, {
    role: 'assistant',
    content: 'حلو، رحلة بتستاهل. حطيتلك تذكير: «أحجز الفندق» — بعد يومين.\n\nتحب أحفظ إنك بفكر تسافر عتركيا؟',
    meta: {
      provider: 'offline',
      providerLabel: 'المحرك المحلي',
      offline: true,
      mode: 'voice',
      toolResults: [{ tool: 'create_reminder', ok: true, summary: 'أحجز الفندق — بعد يومين' }],
      memoryProposal: {
        id: 'demo-proposal',
        content: 'بفكر يسافر عتركيا الشهر الجاي',
        category: 'goals',
        sensitive: false,
      },
    },
    createdAt: at(-2 * DAY + 2000),
  });
  addMessage(userId, c3.id, {
    role: 'user',
    content: 'أيوه احفظ',
    createdAt: at(-2 * DAY + 60_000),
  });
  addMessage(userId, c3.id, {
    role: 'assistant',
    content: 'تمام، حفظتها.',
    meta: { provider: 'offline', providerLabel: 'المحرك المحلي', offline: true, mode: 'voice' },
    createdAt: at(-2 * DAY + 62_000),
  });
}

export async function ensureDemoUser(): Promise<User> {
  const existing = findUserByEmail(DEMO_EMAIL);
  if (existing) return existing;
  const user = createUser({
    email: DEMO_EMAIL,
    name: DEMO_NAME,
    passwordHash: await hashPassword(DEMO_PASSWORD),
    timezone: DEMO_TIMEZONE,
  });
  ensureSettings(user.id);
  seedDemoData(user.id);
  return user;
}
