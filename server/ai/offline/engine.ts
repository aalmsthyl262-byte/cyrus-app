import { DateTime } from 'luxon';
import { toArabicDigits } from '../../lib/time.js';
import { createMemory, deleteMemory, getMemory, updateMemory } from '../../repos/memories.js';
import { createReminder, deleteReminder, updateReminder } from '../../repos/reminders.js';
import { patchSettings } from '../../repos/settings.js';
import { updateUser } from '../../repos/users.js';
import type {
  ClientAction,
  ConversationState,
  Memory,
  MemoryProposal,
  Message,
  Reminder,
  ReminderSource,
  Settings,
  ToolResultSummary,
  User,
} from '../../types.js';
import { bestMatch, fold, hasArabic, hasLatin, normalizeArabic, rx, WORD_END as E } from './arabic.js';
import {
  formatClockPalestinian,
  formatDateTimePalestinian,
  MONTHS_LEVANTINE,
  WEEKDAYS_PALESTINIAN,
} from './format.js';
import {
  extractAssistantRename,
  extractExplicitMemory,
  extractInferredMemory,
  extractUserName,
  toCandidate,
  type MemoryCandidate,
} from './memoryParser.js';
import { R } from './responses.js';
import { parseArabicTime, parseReminderText, type ParsedTime } from './timeParser.js';

export interface DeviceCapabilities {
  platform: 'web' | 'android' | 'ios' | 'unknown';
  flashlight: boolean;
  alarm: boolean;
  openApp: boolean;
  notifications: boolean;
  microphone: boolean;
}

export const NO_CAPABILITIES: DeviceCapabilities = {
  platform: 'unknown',
  flashlight: false,
  alarm: false,
  openApp: false,
  notifications: false,
  microphone: true,
};

export interface OfflineInput {
  text: string;
  user: User;
  settings: Settings;
  memories: Memory[];
  reminders: Reminder[];
  history: Message[];
  state: ConversationState;
  nowMs: number;
  source: ReminderSource;
  conversationId: string;
  capabilities: DeviceCapabilities;
  /** A consented, reachable cloud provider exists (only used for a one-time hint). */
  cloudAvailable: boolean;
}

export interface OfflineOutput {
  text: string;
  intent: string;
  actions: ClientAction[];
  toolResults: ToolResultSummary[];
  memoryProposal: MemoryProposal | null;
  state: ConversationState;
}

function interpolate(template: string, vars: Record<string, string>): string {
  return template
    .replace(/\{(\w+)\}/g, (_m, key: string) => vars[key] ?? '')
    .replace(/\s+/g, ' ')
    .replace(/يا\s+([.،!])/g, '$1')
    .replace(/\s+([.،!؟])/g, '$1')
    .trim();
}

const LEAD = '^(?:يا\\s+)?(?:cyrus|سيرس)?\\s*(?:من فضلك|لو سمحت|رجاء)?\\s*';

const RE_LOOKS_LIKE_TIME = rx(
  '(?:\\d|ساعه|دقيقه|دقايق|بكرا|اليوم|بعد|نص|ربع|مسا|مساء|صبح|صباح|ليل|بالليل|ظهر|هسا|الان)',
);

const RE_YES = rx(
  '^(?:نعم|اه|ايوه|ايوو|اي|ايه|تمام|موافق|اكيد|طبعا|صح|يلا|اوك|ok|yes|بدي|احفظه|احفظها|احفظ|تمام والله|طبعا احفظ)',
);
const RE_NO = rx('^(?:لا|لأ|ما بدي|مش بدي|لا شكرا|تجاهل|انسى|انساه|بلا|no)');

const RE_STOP = rx(`${LEAD}(?:اسكت|اسكتي|كفايه|كافي|وقف|اخرس|هدا|stop)${E}`);
const RE_REPEAT = rx(`${LEAD}(?:كرر|عيد|عيدلي|اعاده|اعد|قول كمان مره|شو قلت|شو قلتي)${E}`);

const RE_FORGET = rx(
  `${LEAD}(?:انسى|امسح|احذف|شيل|زيل)\\s*(?:ذكرى|ذكري|الذكرى|المعلومه|معلومه|ان|انو|اني)?\\s*(.*)$`,
);
const RE_FORGET_ALL = rx('^(?:كل شي|كل الذكريات|كل الذكريات|كلشي|كل ذكرى|كل شي عني)$');

const RE_REMIND_ME = rx(`${LEAD}(?:ذكرني|فكرني|نبهني|لا تنسى|ما تنساش|ما تنسش)`);
const RE_REMINDER_NOUN = rx(
  `${LEAD}(?:حطلي|حط\\s+لي|حط|اعمل|اعملي|سوي|سويلي|اضف|ضيف|بدي|اريد|خلي|خليلي)?\\s*(?:تذكير|تذكيرا|تنبيه)`,
);
const RE_ALARM_WORD = rx(`(?:منبه|نبهني|انبهني)`);

const RE_REMINDER_LIST = rx(
  '^(?:شو|ايش|كم)\\s+(?:عندي|عندك|في)\\s+(?:من\\s+)?(?:تذكيرات|تذكير|مواعيد|منبهات)' +
    `|^(?:وريني|فرجيني|اعرض|قائمه|لائحه)\\s+(?:التذكيرات|تذكيراتي|مواعيدي)` +
    '|^(?:تذكيراتي|مواعيدي|التذكيرات)$',
);
const RE_REMINDER_DONE = rx(
  `${LEAD}(?:خلصت|خلص|تم|انتهى|انجزت|سويت)\\s+(?:تذكير|التذكير|منبه)?\\s*(.+)$`,
);
const RE_REMINDER_DONE_EXPLICIT = rx(`${LEAD}(?:خلصت|خلص|تم|انتهى|انجزت|سويت)\\s+(?:تذكير|التذكير)`);
const RE_REMINDER_DELETE = rx(
  `${LEAD}(?:الغي|الغي|امسح|احذف|شيل|احذفلي|الغي\\s+لي|الغ)\\s+(?:تذكير|التذكير|منبه)?\\s*(.+)$`,
);
const RE_REMINDER_DELETE_EXPLICIT = rx(
  `${LEAD}(?:الغي|الغي|امسح|احذف|شيل|احذفلي|الغي\\s+لي|الغ)\\s+(?:تذكير|التذكير|منبه)`,
);

const RE_FLASH_ON = rx('(?:شغل|افتح|ولع|شعل|اضوي|نور)\\s+(?:لي\\s+)?(?:الكشاف|كشاف|الفانوس|فانوس|اضاءه|ضوء)');
const RE_FLASH_OFF = rx('(?:طفي|اغلق|اقفل|سكر|وقف)\\s+(?:لي\\s+)?(?:الكشاف|كشاف|الفانوس|فانوس|اضاءه|ضوء)');
const RE_OPEN_APP = rx(
  `${LEAD}(?:افتح|افتحلي|شغل|شغلي|شغل\\s+لي|فتح|فتحلي)\\s+(?:تطبيق|برنامج|ابلكيشن)?\\s*(.+)$`,
);
const RE_NOTIFICATION = rx(
  '(?:ابعث|ارسل|ابعت|اعمل|جرب)\\s+(?:لي\\s+)?(?:اشعار|تنبيه|رساله تجريبيه|نوتيفيكشن)',
);

const RE_TIME = rx('(?:كم\\s+الساعه|شو\\s+الوقت|شو\\s+الساعه|كم\\s+الوقت|الساعه\\s+كم|وقت\\s+ايش|كم\\s+هسا)');
const RE_DATE = rx(
  '(?:شو\\s+التاريخ|كم\\s+التاريخ|شو\\s+اليوم|اي\\s+يوم|شو\\s+تاريخ|التاريخ\\s+كم|كم\\s+اليوم|شو\\s+النهارده)',
);
const RE_MATH = rx('(?:كم|احسب|قديش|كم\\s+يساوي|كم\\s+بيطلع|احسبلي)\\s+(.+)$');
const RE_MATH_INLINE = /(?<!\d)\d+(?:\.\d+)?\s*[+\-*/×÷%^]\s*\d+/;

const RE_RECALL = rx(
  '(?:شو\\s+بتتذكر|شو\\s+بتفتكر|شو\\s+حافظ|شو\\s+تعرف|شو\\s+بتعرف|شو\\s+عارف|شو\\s+ذاكر|ايش\\s+تذكر|شو\\s+بتتذكره|شو\\s+اللي\\s+بتتذكره)' +
    '\\s*(?:عني|علي|عليا)?' +
    '|^(?:بتتذكرني|بتفتكرني|فاكرني|لسا\\s+بتتذكرني|بتذكرني)$',
);

const RE_GREETING = rx(
  `${LEAD}(?:مرحبا|مرحبه|هلا|اهلا|سلام|السلام عليكم|صباح الخير|صباح النور|مساء الخير|مساء النور|يسعد صباحك|صباحو|مساءو|اهلا وسهلا|نورت|يا هلا|hello|hi)${E}`,
);
const RE_HOW_ARE_YOU = rx(
  '(?:كيفك|شو\\s+اخبارك|كيف\\s+حالك|كيف\\s+الحال|شو\\s+الوضع|شو\\s+القصه|كيف\\s+الوضع|شو\\s+اخبارك\\s+اليوم|كيفك\\s+اليوم|طمني\\s+عنك|شو\\s+وضعك)',
);
const RE_IDENTITY = rx(
  '(?:مين\\s+انت|شو\\s+اسمك|عرفني\\s+على\\s+حالك|من\\s+انت|شو\\s+انتا|مين\\s+انتا|احكيلي\\s+عن\\s+حالك|شو\\s+قصتك|شو\\s+اسمك)',
);
const RE_CAPABILITIES = rx(
  '(?:شو\\s+بتقدر\\s+تعمل|شو\\s+بتعرف\\s+تعمل|شو\\s+خدماتك|كيف\\s+بقدر\\s+استعملك|كيف\\s+اشتغل\\s+عليك|شو\\s+بتفيد|ساعدني|شو\\s+بتعمل|شو\\s+وظيفتك|شو\\s+بامكانك|شو\\s+بقدر\\s+تعمل)',
);
const RE_THANKS = rx(
  `${LEAD}(?:شكرا|شكر|تسلم|تسلملي|مشكور|يعطيك\\s+العافيه|الله\\s+يعافيك|الله\\s+يسلمك|يسلمو|thanks|thank\\s+you)`,
);
const RE_FAREWELL = rx(
  `${LEAD}(?:باي|مع\\s+السلامه|تصبح\\s+على\\s+خير|تصبح\\s+عخير|خلص|يلا\\s+باي|الى\\s+اللقاء|اشوفك|bye|good\\s+night)${E}`,
);
const RE_JOKE = rx('(?:نكتة|نكت|اضحكني|ضحكني|احكيلي\\s+نكت|فرفشني|شو\\s+عندك\\s+نكت|قول\\s+نكت)');
const RE_COMPLIMENT = rx(
  '(?:بحبك|احبك|انت\\s+رائع|انت\\s+ذكي|ذكي\\s+كتير|اشطر|بطل\\s+والله|رهيب|انت\\s+الاحلى|ما\\s+شاء\\s+الله\\s+عليك|تسلم\\s+ايدك|صح\\s+لسانك)',
);
const RE_INSULT = rx(
  '(?:غبي|بتفهمش|ما\\s+بتفهم|حمار|تافه|سخيف|بلا\\s+فايده|ما\\s+فيك\\s+فايده|بايخ|ازعجتني|ملل)',
);
const RE_MADE = rx('(?:مين\\s+عملك|مين\\s+برمجك|مين\\s+سواك|مين\\s+صممك|مين\\s+مطورك|وين\\s+مصنوع)');
const RE_PRIVACY = rx(
  '(?:شو\\s+بتعمل\\s+بمعلوماتي|بتحفظ\\s+كلامي|شو\\s+بتسجل|بتسجل\\s+المحادثات|خصوصيتي|بياناتي|شو\\s+بتسوي\\s+بكلامي)',
);
const RE_DIALECT = rx('(?:باللهجه\\s+الفلسطينيه|لهجه\\s+فلسطينيه|احكي\\s+فلسطيني|احكيلي\\s+فلسطيني|احكي\\s+فلسطيني)');

const RE_STYLE_WITTY = rx('(?:خليك\\s+فكاهي|فكاهي\\s+اكتر|بدي\\s+اياك\\s+فكاهي|خليك\\s+مرح|اضحكني\\s+شوي)');
const RE_STYLE_FORMAL = rx('(?:احكي\\s+رسمي|خليك\\s+رسمي|بدي\\s+كلام\\s+رسمي|رسمي\\s+شوي)');
const RE_STYLE_PRACTICAL = rx('(?:خليك\\s+عملي|احكي\\s+عملي)');
const RE_STYLE_FRIENDLY = rx('(?:خليك\\s+ودود|خليك\\s+لطيف|خليك\\s+حبوب|ودود\\s+اكتر)');
const RE_STYLE_VERBOSE = rx('(?:احكي\\s+اكتر|فصل|فصللي|تفصيل|طوّل|طوّل\\s+شوي|بدي\\s+تفاصيل)');
const RE_STYLE_CONCISE = rx('(?:اختصر|اختصرلي|باختصار|جواب\\s+قصير|خليك\\s+مختصر)');
const RE_STYLE_SARCASTIC = rx('(?:سخرية|ساخر|خليك\\s+ساخر)');
const RE_STYLE_LESS_SARCASTIC = rx('(?:بلا\\s+سخرية|بدون\\s+سخرية|ما\\s+بدي\\s+سخرية)');

const EMOTIONS: Array<{ key: 'bored' | 'sad' | 'happy' | 'tired' | 'stressed' | 'angry'; re: RegExp }> = [
  { key: 'bored', re: rx('(?:زهقان|زهقانه|ملان|ملانه|مالي\\s+مزاج|زهقت|ملل|ضايق)'), },
  { key: 'sad', re: rx('(?:زعلان|زعلانه|حزين|حزينه|مضايق|متضايق|متضايقه|محبط|محبطه|بكي|بكيت)') },
  { key: 'happy', re: rx('(?:مبسوط|مبسوطه|فرحان|فرحانه|سعيد|سعيده|فرحت|انبسطت)') },
  { key: 'tired', re: rx('(?:تعبان|تعبانه|مرهق|مرهقه|نعسان|نعسانه|تعبت|مانام|ما\\s+نمت)') },
  { key: 'stressed', re: rx('(?:متوتر|متوتره|قلقان|قلقانه|خايف|خايفه|قلق|خوف)') },
  { key: 'angry', re: rx('(?:معصب|معصبه|معصبان|زهقت\\s+منك|منرفز|منرفزه|غضبان|غاضب)') },
];

const ORDINAL_RE = rx(`(?:ال)?(اول|اولي|تاني|تانيه|تالت|تالته|رابع|رابعه|خامس|اخير|اخيره)${E}`);
const ORDINAL_INDEX: Record<string, number> = {
  اول: 0,
  اولي: 0,
  تاني: 1,
  تانيه: 1,
  تالت: 2,
  تالته: 2,
  رابع: 3,
  رابعه: 3,
  خامس: 4,
  اخير: -1,
  اخيره: -1,
};

function ordinalIndex(query: string): number | null {
  const m = ORDINAL_RE.exec(normalizeArabic(query));
  if (!m) return null;
  const index = ORDINAL_INDEX[m[1]];
  return index === undefined ? null : index;
}

// ── Safe arithmetic ──────────────────────────────────────────────────────────

export function evaluateExpression(expr: string): number | null {
  // Only digits, operators, parentheses and spaces may appear. This keeps
  // arbitrary text (e.g. "alert(1)") from being reduced to a number.
  if (!/^[\d+\-*/%^().\s]+$/.test(expr)) return null;
  const tokens = expr.match(/\d+(?:\.\d+)?|[+\-*/%^()]/g);
  if (!tokens || tokens.length < 3) return null;

  const prec: Record<string, number> = { '+': 1, '-': 1, '*': 2, '/': 2, '%': 2, '^': 3 };
  const rightAssoc = new Set(['^']);
  const output: string[] = [];
  const ops: string[] = [];
  let expectValue = true;

  for (const token of tokens) {
    if (/^\d/.test(token)) {
      if (!expectValue) return null;
      output.push(token);
      expectValue = false;
    } else if (token === '(') {
      if (!expectValue) return null;
      ops.push(token);
    } else if (token === ')') {
      if (expectValue) return null;
      while (ops.length && ops[ops.length - 1] !== '(') output.push(ops.pop()!);
      if (!ops.length) return null;
      ops.pop();
    } else {
      if (expectValue) {
        if (token === '-') {
          output.push('0');
        } else {
          return null;
        }
      }
      while (ops.length) {
        const top = ops[ops.length - 1];
        if (top === '(') break;
        const higher = rightAssoc.has(token) ? prec[top] > prec[token] : prec[top] >= prec[token];
        if (!higher) break;
        output.push(ops.pop()!);
      }
      ops.push(token);
      expectValue = true;
    }
  }
  if (expectValue) return null;
  while (ops.length) {
    const op = ops.pop()!;
    if (op === '(') return null;
    output.push(op);
  }

  const stack: number[] = [];
  for (const token of output) {
    if (/^\d/.test(token)) {
      stack.push(Number(token));
      continue;
    }
    const b = stack.pop();
    const a = stack.pop();
    if (a === undefined || b === undefined) return null;
    let value: number;
    switch (token) {
      case '+':
        value = a + b;
        break;
      case '-':
        value = a - b;
        break;
      case '*':
        value = a * b;
        break;
      case '/':
        if (b === 0) return null;
        value = a / b;
        break;
      case '%':
        if (b === 0) return null;
        value = a % b;
        break;
      case '^':
        value = a ** b;
        break;
      default:
        return null;
    }
    if (!Number.isFinite(value)) return null;
    stack.push(value);
  }
  if (stack.length !== 1) return null;
  return stack[0];
}

function normalizeMath(text: string): string {
  return fold(text)
    .replace(/ضرب|×|في/g, '*')
    .replace(/قسم|÷|على/g, '/')
    .replace(/زائد/g, '+')
    .replace(/ناقص/g, '-')
    .replace(/باقي/g, '%')
    .replace(/اس/g, '^')
    .replace(/[^\d+\-*/%^().\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatNumber(value: number): string {
  const rounded = Number.isInteger(value) ? value : Math.round(value * 100) / 100;
  return toArabicDigits(rounded);
}

// ── Engine context ───────────────────────────────────────────────────────────

class Ctx {
  out: OfflineOutput;
  normalized: string;

  constructor(public input: OfflineInput) {
    this.normalized = normalizeArabic(input.text);
    this.out = {
      text: '',
      intent: 'unknown',
      actions: [],
      toolResults: [],
      memoryProposal: null,
      state: {
        ...input.state,
        lastVariants: { ...(input.state.lastVariants ?? {}) },
      },
    };
  }

  get tz(): string {
    return this.input.user.timezone;
  }

  get now(): DateTime {
    return DateTime.fromMillis(this.input.nowMs, { zone: this.tz });
  }

  get firstName(): string {
    return this.input.user.name.split(/\s+/)[0] || '';
  }

  get assistantName(): string {
    return this.input.settings.assistantName || 'CYRUS';
  }

  pick(key: keyof typeof R, vars: Record<string, string> = {}): string {
    const variants = R[key] as readonly string[];
    const last = this.out.state.lastVariants?.[key];
    let index = Math.floor(Math.random() * variants.length);
    if (variants.length > 1 && index === last) index = (index + 1) % variants.length;
    this.out.state.lastVariants = { ...(this.out.state.lastVariants ?? {}), [key]: index };
    return interpolate(variants[index], { name: this.firstName, ...vars });
  }

  reply(intent: string, text: string): boolean {
    this.out.intent = intent;
    this.out.text = text;
    return true;
  }

  tool(tool: string, ok: boolean, summary: string): void {
    this.out.toolResults.push({ tool, ok, summary });
  }

  when(dueAt: number): string {
    return formatDateTimePalestinian(dueAt, this.input.nowMs, this.tz);
  }

  clock(dueAt: number): string {
    return formatClockPalestinian(DateTime.fromMillis(dueAt, { zone: this.tz }));
  }
}

// ── Handlers ─────────────────────────────────────────────────────────────────

function handleFollowUp(c: Ctx, text: string, n: string): boolean {
  const pending = c.input.state.pending;
  if (!pending) return false;

  if (pending.kind === 'await_reminder_time') {
    const time = parseArabicTime(text, c.input.nowMs, c.tz);
    if (!time) {
      // A short answer that still looks like a time gets a second chance;
      // anything else means the user moved on.
      if (RE_LOOKS_LIKE_TIME.test(n)) {
        return c.reply('reminder.time_again', c.pick('reminderTimeAgain'));
      }
      c.out.state.pending = null;
      return false;
    }
    return scheduleReminder(c, pending.title, time, pending.source);
  }

  if (pending.kind === 'await_reminder_title') {
    const title = text.trim().replace(/[،,.:!؟?]+$/, '');
    if (!title) return c.reply('reminder.need_title', c.pick('reminderNeedTitle'));
    if (pending.dueAt > 0) {
      const time = parseArabicTime(title, c.input.nowMs, c.tz);
      return scheduleReminder(
        c,
        title,
        time && !time.isPast
          ? time
          : {
              dueAt: pending.dueAt,
              spans: [],
              hasExplicitTime: true,
              hasExplicitDay: true,
              assumptions: [],
              isPast: false,
            },
        pending.source,
      );
    }
    c.out.state.pending = { kind: 'await_reminder_time', title, source: pending.source };
    return c.reply('reminder.need_time', c.pick('reminderNeedTime'));
  }

  if (pending.kind === 'await_memory_confirm') {
    const isNo = RE_NO.test(n);
    const isYes = !isNo && RE_YES.test(n);
    if (!isNo && !isYes) {
      // The user moved on to something else.
      c.out.state.pending = null;
      return false;
    }
    c.out.state.pending = null;
    const memory = getMemory(c.input.user.id, pending.memoryId);
    if (!memory) return c.reply('memory.gone', c.pick('memoryGone'));
    if (isYes) {
      updateMemory(c.input.user.id, memory.id, { status: 'approved' });
      c.tool('approve_memory', true, memory.content);
      return c.reply('memory.approved', c.pick('memoryApproved'));
    }
    updateMemory(c.input.user.id, memory.id, { status: 'rejected' });
    return c.reply('memory.rejected', c.pick('memoryRejected'));
  }

  if (pending.kind === 'await_forget_all') {
    const isNo = RE_NO.test(n);
    const isYes = !isNo && RE_YES.test(n);
    if (!isNo && !isYes) {
      c.out.state.pending = null;
      return false;
    }
    c.out.state.pending = null;
    if (isNo) return c.reply('memory.forget_all_cancelled', c.pick('memoryRejected'));
    let deleted = 0;
    for (const memory of c.input.memories) {
      if (deleteMemory(c.input.user.id, memory.id)) deleted += 1;
    }
    c.tool('delete_memories', true, `${deleted}`);
    return c.reply('memory.forget_all', c.pick('memoryForgetAllDone'));
  }

  return false;
}

function handleStop(c: Ctx): boolean {
  if (!RE_STOP.test(c.normalized)) return false;
  c.out.actions.push({ type: 'stop_speaking' });
  return c.reply('control.stop', c.pick('stop'));
}

function handleRepeat(c: Ctx): boolean {
  if (!RE_REPEAT.test(c.normalized)) return false;
  const last = [...c.input.history].reverse().find((m) => m.role === 'assistant');
  if (!last) return c.reply('control.repeat', c.pick('repeatMissing'));
  return c.reply('control.repeat', last.content);
}

function saveMemory(c: Ctx, candidate: MemoryCandidate): boolean {
  const { user, settings } = c.input;
  const duplicate = c.input.memories.find(
    (m) => normalizeArabic(m.content) === normalizeArabic(candidate.content),
  );
  if (duplicate) {
    return c.reply('memory.duplicate', c.pick('memoryDuplicate', { content: duplicate.content }));
  }

  const needsApproval = candidate.sensitive
    ? true
    : candidate.explicit
      ? !settings.privacy.autoApproveExplicit
      : true;

  const memory = createMemory(user.id, {
    content: candidate.content,
    category: candidate.category,
    source: 'assistant',
    status: needsApproval ? 'pending' : 'approved',
    sensitive: candidate.sensitive,
  });

  if (needsApproval) {
    c.out.memoryProposal = {
      id: memory.id,
      content: memory.content,
      category: memory.category,
      sensitive: memory.sensitive,
    };
    c.out.state.pending = { kind: 'await_memory_confirm', memoryId: memory.id };
    return c.reply(
      'memory.proposed',
      candidate.sensitive
        ? c.pick('memorySensitiveConfirm')
        : c.pick('memoryProposal', { content: memory.content }),
    );
  }
  c.tool('save_memory', true, memory.content);
  return c.reply('memory.saved', c.pick('memorySaved', { content: memory.content }));
}

function handleExplicitMemory(c: Ctx, text: string): boolean {
  // A time expression turns "لا تنسى ..." into a reminder instead.
  if (parseArabicTime(text, c.input.nowMs, c.tz)) return false;
  const content = extractExplicitMemory(text);
  if (!content) return false;
  return saveMemory(c, toCandidate(content, true));
}

function handleForget(c: Ctx, _text: string, n: string): boolean {
  const m = RE_FORGET.exec(n);
  if (!m) return false;
  const query = (m[1] || '').trim();
  if (!query) return false;

  if (RE_FORGET_ALL.test(query)) {
    c.out.state.pending = { kind: 'await_forget_all' };
    return c.reply('memory.forget_all_confirm', c.pick('memoryForgetAllConfirm'));
  }

  let target: Memory | null = null;
  const index = ordinalIndex(query);
  const listed = c.input.state.lastListedMemories;
  if (index !== null && listed && listed.length) {
    const id = index === -1 ? listed[listed.length - 1] : listed[index];
    target = c.input.memories.find((mem) => mem.id === id) ?? null;
  }
  if (!target) {
    const best = bestMatch(query, c.input.memories.map((mem) => mem.content));
    if (best && best.score >= 0.5) {
      target = c.input.memories.find((mem) => mem.content === best.item) ?? null;
    }
  }
  if (!target) return c.reply('memory.not_found', c.pick('memoryNotFound'));

  deleteMemory(c.input.user.id, target.id);
  c.out.state.lastListedMemories = (c.out.state.lastListedMemories ?? []).filter((id) => id !== target!.id);
  c.tool('delete_memory', true, target.content);
  return c.reply('memory.forgotten', c.pick('memoryForgotten', { content: target.content }));
}

function scheduleReminder(c: Ctx, title: string, time: ParsedTime, source: ReminderSource): boolean {
  if (time.isPast) return c.reply('reminder.past', c.pick('reminderPast'));

  const reminder = createReminder(c.input.user.id, {
    title,
    dueAt: time.dueAt,
    source,
    conversationId: c.input.conversationId,
  });
  c.out.state.pending = null;
  c.tool('create_reminder', true, `${reminder.title} — ${c.when(reminder.dueAt)}`);

  const when = c.when(reminder.dueAt);
  let text = c.pick('reminderCreated', { title: reminder.title, when });
  if (time.assumptions.includes('default_hour')) {
    text += ` ${c.pick('reminderAssumedHour', { clock: c.clock(reminder.dueAt) })}`;
  } else if (time.assumptions.includes('next_day')) {
    text += ` ${c.pick('reminderRolledForward', { when })}`;
  }
  return c.reply('reminder.created', text);
}

function handleReminderCreate(c: Ctx, text: string, n: string): boolean {
  if (!RE_REMIND_ME.test(n) && !RE_REMINDER_NOUN.test(n)) return false;
  if (n.includes('منبه')) return false; // handled as an alarm

  const parsed = parseReminderText(text, c.input.nowMs, c.tz);
  const title = parsed.title;

  if (parsed.time && parsed.time.isPast) {
    return c.reply('reminder.past', c.pick('reminderPast'));
  }
  if (!parsed.time && !title) {
    c.out.state.pending = { kind: 'await_reminder_title', dueAt: 0, source: c.input.source };
    return c.reply('reminder.need_title', c.pick('reminderNeedTitle'));
  }
  if (!parsed.time) {
    // "نبهني الساعة ٧" with nothing to remember is an alarm, not a reminder.
    if (RE_ALARM_WORD.test(n)) return false;
    c.out.state.pending = { kind: 'await_reminder_time', title, source: c.input.source };
    return c.reply('reminder.need_time', c.pick('reminderNeedTime'));
  }
  if (!title) {
    if (RE_ALARM_WORD.test(n)) return false;
    c.out.state.pending = { kind: 'await_reminder_title', dueAt: parsed.time.dueAt, source: c.input.source };
    return c.reply('reminder.need_title', c.pick('reminderNeedTitle'));
  }
  return scheduleReminder(c, title, parsed.time, c.input.source);
}

function listReminders(c: Ctx): boolean {
  const pending = [...c.input.reminders].sort((a, b) => a.dueAt - b.dueAt);
  if (!pending.length) return c.reply('reminder.list', c.pick('reminderNone'));
  c.out.state.lastListedReminders = pending.slice(0, 6).map((r) => r.id);
  if (pending.length === 1) {
    return c.reply(
      'reminder.list',
      c.pick('reminderOne', { title: pending[0].title, when: c.when(pending[0].dueAt) }),
    );
  }
  const lines = pending.slice(0, 6).map((r) => `• «${r.title}» — ${c.when(r.dueAt)}`);
  const extra = pending.length > 6 ? `\nو${toArabicDigits(pending.length - 6)} كمان.` : '';
  return c.reply('reminder.list', `${c.pick('reminderMany', { count: toArabicDigits(pending.length) })}\n${lines.join('\n')}${extra}`);
}

function findReminder(c: Ctx, query: string): Reminder | null {
  const index = ordinalIndex(query);
  const listed = c.input.state.lastListedReminders;
  if (index !== null && listed && listed.length) {
    const id = index === -1 ? listed[listed.length - 1] : listed[index];
    const found = c.input.reminders.find((r) => r.id === id);
    if (found) return found;
  }
  const best = bestMatch(query, c.input.reminders.map((r) => r.title));
  if (best && best.score >= 0.5) return c.input.reminders.find((r) => r.title === best.item) ?? null;
  return null;
}

function handleReminderDone(c: Ctx, _text: string, n: string): boolean {
  const m = RE_REMINDER_DONE.exec(n);
  if (!m) return false;
  const explicit = RE_REMINDER_DONE_EXPLICIT.test(n);
  const query = (m[1] || '').trim();
  if (!query) return false;
  const reminder = findReminder(c, query);
  if (!reminder) {
    return explicit ? c.reply('reminder.not_found', c.pick('reminderNotFound')) : false;
  }
  updateReminder(c.input.user.id, reminder.id, { status: 'done' });
  c.tool('complete_reminder', true, reminder.title);
  return c.reply('reminder.done', c.pick('reminderDone', { title: reminder.title }));
}

function handleReminderDelete(c: Ctx, _text: string, n: string): boolean {
  const m = RE_REMINDER_DELETE.exec(n);
  if (!m) return false;
  const explicit = RE_REMINDER_DELETE_EXPLICIT.test(n);
  const query = (m[1] || '').trim();
  if (!query) return false;
  const reminder = findReminder(c, query);
  if (!reminder) {
    return explicit ? c.reply('reminder.not_found', c.pick('reminderNotFound')) : false;
  }
  deleteReminder(c.input.user.id, reminder.id);
  c.tool('delete_reminder', true, reminder.title);
  return c.reply('reminder.deleted', c.pick('reminderDeleted', { title: reminder.title }));
}

function handleDevice(c: Ctx, _text: string, n: string): boolean {
  const caps = c.input.capabilities;

  if (RE_FLASH_ON.test(n)) {
    if (!caps.flashlight) return c.reply('device.flashlight', c.pick('flashlightUnsupported'));
    c.out.actions.push({ type: 'flashlight', on: true });
    return c.reply('device.flashlight', c.pick('flashlightOn'));
  }
  if (RE_FLASH_OFF.test(n)) {
    if (!caps.flashlight) return c.reply('device.flashlight', c.pick('flashlightUnsupported'));
    c.out.actions.push({ type: 'flashlight', on: false });
    return c.reply('device.flashlight', c.pick('flashlightOff'));
  }

  if (RE_NOTIFICATION.test(n)) {
    if (!caps.notifications) return c.reply('device.notification', c.pick('notificationUnsupported'));
    c.out.actions.push({
      type: 'notification',
      title: c.assistantName,
      body: 'إشعار تجريبي من CYRUS — كل إشي شغّال.',
    });
    return c.reply('device.notification', c.pick('notification'));
  }

  // Alarms: an explicit "منبه", or "نبهني" with a time and nothing to remember.
  if (RE_ALARM_WORD.test(n)) {
    const parsed = parseReminderText(c.input.text, c.input.nowMs, c.tz);
    const wantsAlarm = n.includes('منبه') || (!parsed.title && !!parsed.time);
    if (wantsAlarm) {
      if (!caps.alarm) return c.reply('device.alarm', c.pick('alarmUnsupported'));
      if (!parsed.time) return c.reply('device.alarm', c.pick('alarmNoTime'));
      if (parsed.time.isPast) return c.reply('reminder.past', c.pick('reminderPast'));
      const dt = DateTime.fromMillis(parsed.time.dueAt, { zone: c.tz });
      c.out.actions.push({ type: 'alarm', hour: dt.hour, minute: dt.minute, label: c.assistantName });
      return c.reply('device.alarm', c.pick('alarm', { clock: c.clock(parsed.time.dueAt) }));
    }
  }

  const open = RE_OPEN_APP.exec(n);
  if (open) {
    const name = (open[1] || '').trim();
    if (!name || name.length > 40) return false;
    if (!caps.openApp) return c.reply('device.open_app', c.pick('openAppUnsupported'));
    c.out.actions.push({ type: 'open_app', name });
    return c.reply('device.open_app', c.pick('openApp', { name }));
  }

  return false;
}

function handleSettings(c: Ctx, text: string, n: string): boolean {
  const rename = extractAssistantRename(text);
  if (rename) {
    patchSettings(c.input.user.id, { assistantName: rename });
    c.input.settings.assistantName = rename;
    return c.reply('settings.rename', c.pick('renamed', { name: rename }));
  }

  const userName = extractUserName(text);
  if (userName) {
    updateUser(c.input.user.id, { name: userName });
    c.input.user.name = userName;
    return c.reply('settings.user_name', c.pick('userName', { name: userName }));
  }

  if (RE_STYLE_WITTY.test(n)) {
    patchSettings(c.input.user.id, { style: 'witty' });
    return c.reply('settings.style', c.pick('styleWitty'));
  }
  if (RE_STYLE_FORMAL.test(n)) {
    patchSettings(c.input.user.id, { style: 'formal' });
    return c.reply('settings.style', c.pick('styleFormal'));
  }
  if (RE_STYLE_PRACTICAL.test(n)) {
    patchSettings(c.input.user.id, { style: 'practical' });
    return c.reply('settings.style', c.pick('stylePractical'));
  }
  if (RE_STYLE_FRIENDLY.test(n)) {
    patchSettings(c.input.user.id, { style: 'friendly' });
    return c.reply('settings.style', c.pick('styleFriendly'));
  }
  if (RE_STYLE_VERBOSE.test(n)) {
    patchSettings(c.input.user.id, { personality: { verbosity: 0.9 } });
    return c.reply('settings.style', c.pick('styleVerbose'));
  }
  if (RE_STYLE_CONCISE.test(n)) {
    patchSettings(c.input.user.id, { personality: { verbosity: 0.1 } });
    return c.reply('settings.style', c.pick('styleConcise'));
  }
  if (RE_STYLE_LESS_SARCASTIC.test(n)) {
    patchSettings(c.input.user.id, { personality: { sarcasm: 0 } });
    return c.reply('settings.style', c.pick('styleLessSarcastic'));
  }
  if (RE_STYLE_SARCASTIC.test(n)) {
    patchSettings(c.input.user.id, { personality: { sarcasm: 0.7 } });
    return c.reply('settings.style', c.pick('styleSarcastic'));
  }
  return false;
}

function handleInfo(c: Ctx, text: string, n: string): boolean {
  if (RE_TIME.test(n)) {
    return c.reply('info.time', c.pick('time', { clock: formatClockPalestinian(c.now) }));
  }
  if (RE_DATE.test(n)) {
    const now = c.now;
    return c.reply(
      'info.date',
      c.pick('date', {
        weekday: WEEKDAYS_PALESTINIAN[now.weekday % 7],
        day: toArabicDigits(now.day),
        month: MONTHS_LEVANTINE[now.month - 1],
        year: toArabicDigits(now.year),
      }),
    );
  }
  const m = RE_MATH.exec(n);
  const candidate = m ? m[1] : RE_MATH_INLINE.test(text) ? text : null;
  if (candidate) {
    const value = evaluateExpression(normalizeMath(candidate));
    if (value === null) {
      return m ? c.reply('info.math', c.pick('mathError')) : false;
    }
    return c.reply('info.math', c.pick('math', { result: formatNumber(value) }));
  }
  return false;
}

function handleRecall(c: Ctx, _text: string, n: string): boolean {
  if (!RE_RECALL.test(n)) return false;
  const memories = c.input.memories;
  if (!memories.length) return c.reply('memory.recall', c.pick('memoryRecallNone'));
  c.out.state.lastListedMemories = memories.slice(0, 8).map((m) => m.id);
  const lines = memories.slice(0, 8).map((m) => `• ${m.content}`);
  const extra = memories.length > 8 ? `\nو${toArabicDigits(memories.length - 8)} كمان.` : '';
  return c.reply('memory.recall', `${c.pick('memoryRecall')}\n${lines.join('\n')}${extra}`);
}

function handleSocial(c: Ctx, _text: string, n: string): boolean {
  const greeting = RE_GREETING.test(n);
  const howAreYou = RE_HOW_ARE_YOU.test(n);

  if (greeting && howAreYou) {
    return c.reply('social.greeting', c.pick('greetingAndHowAreYou'));
  }
  if (greeting) {
    const hour = c.now.hour;
    const isMorning = /صباح/.test(n) || (hour >= 4 && hour < 12 && !/مساء/.test(n));
    const isEvening = /مساء/.test(n) || (!isMorning && hour >= 17);
    if (isMorning) return c.reply('social.greeting', c.pick('greetingMorning'));
    if (isEvening) return c.reply('social.greeting', c.pick('greetingEvening'));
    return c.reply('social.greeting', c.pick('greeting'));
  }
  if (howAreYou) return c.reply('social.how_are_you', c.pick('howAreYou'));

  if (RE_IDENTITY.test(n)) {
    const renamed = c.assistantName.trim().toUpperCase() !== 'CYRUS';
    return c.reply(
      'social.identity',
      renamed ? c.pick('identityRenamed', { assistant: c.assistantName }) : c.pick('identity', { assistant: 'CYRUS' }),
    );
  }
  if (RE_CAPABILITIES.test(n)) return c.reply('social.capabilities', c.pick('capabilities'));
  if (RE_THANKS.test(n)) return c.reply('social.thanks', c.pick('thanks'));
  if (RE_FAREWELL.test(n)) return c.reply('social.farewell', c.pick('farewell'));
  if (RE_JOKE.test(n)) return c.reply('social.joke', c.pick('jokes'));
  if (RE_COMPLIMENT.test(n)) return c.reply('social.compliment', c.pick('compliment'));
  if (RE_INSULT.test(n)) return c.reply('social.insult', c.pick('insult'));
  if (RE_MADE.test(n)) return c.reply('social.made', c.pick('made'));
  if (RE_PRIVACY.test(n)) return c.reply('social.privacy', c.pick('privacy'));
  if (RE_DIALECT.test(n)) return c.reply('social.dialect', c.pick('dialect'));
  return false;
}

function handleEmotion(c: Ctx, _text: string, n: string): boolean {
  for (const emotion of EMOTIONS) {
    if (emotion.re.test(n)) {
      return c.reply(`emotion.${emotion.key}`, c.pick(emotion.key));
    }
  }
  return false;
}

function handleInferredMemory(c: Ctx, text: string): boolean {
  if (!c.input.settings.privacy.memorySuggestions) return false;
  const candidate = extractInferredMemory(text);
  if (!candidate) return false;
  return saveMemory(c, candidate);
}

function handleEnglish(c: Ctx, text: string): boolean {
  if (hasArabic(text) || !hasLatin(text)) return false;
  const lower = text.toLowerCase();
  if (/^(hi|hello|hey|good\s+(morning|evening))/.test(lower)) return c.reply('english.hello', c.pick('englishHello'));
  if (/^(thanks|thank you)/.test(lower)) return c.reply('english.thanks', c.pick('englishThanks'));
  if (/(who are you|what are you|your name)/.test(lower)) return c.reply('english.identity', c.pick('englishIdentity'));
  return c.reply('english.other', c.pick('englishOther'));
}

function handleUnknown(c: Ctx): boolean {
  let text = c.pick('unknown');
  const state = c.out.state;
  if (c.input.cloudAvailable && !state.cloudHintShown) {
    text += ` ${c.pick('cloudHint')}`;
    state.cloudHintShown = true;
  }
  return c.reply('unknown', text);
}

// ── Entry point ──────────────────────────────────────────────────────────────

export function runOffline(input: OfflineInput): OfflineOutput {
  const c = new Ctx(input);
  const text = input.text.trim();
  const n = normalizeArabic(text);

  if (!text) {
    c.reply('empty', c.pick('empty'));
    return c.out;
  }

  // Every handler receives (context, original text, normalized text).
  const handlers: Array<(ctx: Ctx, t: string, normalized: string) => boolean> = [
    handleFollowUp,
    (ctx) => handleStop(ctx),
    (ctx) => handleRepeat(ctx),
    handleExplicitMemory,
    handleForget,
    (ctx, _t, normalized) => {
      if (!RE_REMINDER_LIST.test(normalized)) return false;
      return listReminders(ctx);
    },
    handleReminderDone,
    handleReminderDelete,
    handleReminderCreate,
    handleDevice,
    handleSettings,
    handleInfo,
    handleRecall,
    handleSocial,
    handleEmotion,
    handleInferredMemory,
    handleEnglish,
  ];

  for (const handler of handlers) {
    if (handler(c, text, n)) return c.out;
  }

  handleUnknown(c);
  return c.out;
}
