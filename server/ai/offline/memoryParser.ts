import type { MemoryCategory } from '../../types.js';
import { fold, foldWithMap, rx, toOriginalRange, WORD_END as E } from './arabic.js';
import { categorizeMemory, detectSensitive } from './sensitive.js';

export interface MemoryCandidate {
  content: string;
  category: MemoryCategory;
  explicit: boolean;
  sensitive: boolean;
}

const RE_EXPLICIT = rx(
  '^[\\s،,.:!؟?\\-]*' +
    '(?:يا\\s+)?(?:cyrus|سيرس)?[\\s،,]*' +
    '(?:من فضلك|لو سمحت|رجاء)?[\\s،,]*' +
    '(تذكر|افتكر|احفظ|حفظ|سجل|خلي\\s+ببالك|خلي\\s+في\\s+بالك|لا\\s+تنسى|ما\\s+تنساش|ما\\s+تنسش|احفظلي|احفظ\\s+لي)' +
    '[\\s،,:]*' +
    '(?:(?:اني|انه|انو|باني|بانه|بأن|إنه|هاد|هاي|هالشي|هالشيء|هالمعلومه|ان|لي|لي\\s+اني|لي\\s+انه|لي\\s+انو)\\s+)?' +
    '[\\s،,:]*' +
    '(.+)$',
  'iud',
);

const RE_USER_NAME = rx(
  '^(?:انا\\s+)?(?:اسمي|معك|معكي|ناديني|نادني)\\s+([\\p{L}][\\p{L}\\s\\-\']{1,28})$',
  'iud',
);

const RE_ASSISTANT_RENAME = rx(
  '^(?:يا\\s+)?(?:cyrus|سيرس)?[\\s،,]*' +
    '(?:(?:غير|غيّر)\\s+اسمك|اسمك\\s+(?:من\\s+هلأ|من\\s+هسا|صار|يكون|خلي|خلي\\s+يكون)|سمي\\s+حالك|سمي\\s+نفسك|ناديلك\\s+باسم)' +
    '[\\s،,:]*' +
    '(?:ل|لـ|الى|إلى|ب)?\\s*' +
    '([\\p{L}][\\p{L}\\s\\-\']{1,28})$',
  'iud',
);

interface InferredRule {
  re: RegExp;
  category: MemoryCategory;
}

const INFERRED_RULES: InferredRule[] = [
  { re: rx(`^(?:انا\\s+)?(?:بحب|احب)\\s+(.+)$`), category: 'preferences' },
  { re: rx(`^(?:انا\\s+)?(?:بكره|اكره|ما\\s+بحب|مش\\s+بحب)\\s+(.+)$`), category: 'preferences' },
  { re: rx(`^(?:انا\\s+)?(?:بشتغل|اشتغل|بدرس|ادرس)\\s+(.+)$`), category: 'work' },
  { re: rx(`^(?:انا\\s+)?(?:ساكن|ساكنه|عيش|بعيش)\\s+(?:في|ب)?\\s*(.+)$`), category: 'personal' },
  { re: rx(`^(?:انا\\s+)?عمري\\s+(\\d{1,3})\\s*(?:سنه|سنوات|عام)?$`), category: 'personal' },
  { re: rx(`^(?:انا\\s+)?(متزوج|متزوجه|اعزب|عزباء|ارمل|ارمله)$`), category: 'relationships' },
  {
    re: rx(
      `^(?:انا\\s+)?(?:عندي|معاي)\\s+(?:ولد|بنت|اولاد|اخ|اخت|اخوه|اخوات|صاحب|صاحبه|كلب|قطه|سياره|دراجه)${E}.*$`,
    ),
    category: 'relationships',
  },
  {
    re: rx(
      `^(?:انا\\s+)?(?:بفكر|خطتي|هدفي|بدي)\\s+(?:اتعلم|اشتري|اسافر|ابني|اخلص|اشتغل\\s+على|افتح)\\s+.+$`,
    ),
    category: 'goals',
  },
];

const RE_QUESTION_START = rx('^(?:شو|ليش|كيف|هل|امتى|ايمتا|وين|من\\s+وين|ايش|كم|مين|قديش|طب\\s+شو)');
const RE_ADDRESSED_TO_ASSISTANT = rx('^(?:ك|اك|انت|انتي|حضرتك|cyrus|سيرس|انك|انو|ان)');
const RE_HAS_TIME = rx('(?:الساعه|بكرا|بعد\\s+\\d|اليوم|هسا|دقايق|ساعه|ساعتين|دقيقه)');

function clean(text: string): string {
  return text
    .replace(/^[\s،,.:!؟?\-]+/, '')
    .replace(/[\s،,.:!؟?\-]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** "تذكر إنك بحب القهوة" → "بحب القهوة" */
function capture(text: string, re: RegExp, group: number): string | null {
  const folded = foldWithMap(text);
  const m = re.exec(folded.text);
  if (!m) return null;
  const range = m.indices?.[group];
  if (!range) return m[group] ?? null;
  const original = toOriginalRange(folded, range[0], range[1]);
  return text.slice(original.start, original.end);
}

export function extractExplicitMemory(text: string): string | null {
  const raw = capture(text, RE_EXPLICIT, 2);
  if (raw === null) return null;
  const content = clean(raw);
  return content.length >= 2 ? content : null;
}

export function extractUserName(text: string): string | null {
  const raw = capture(text, RE_USER_NAME, 1);
  if (raw === null) return null;
  const name = clean(raw);
  return name.length >= 2 ? name : null;
}

export function extractAssistantRename(text: string): string | null {
  const raw = capture(text, RE_ASSISTANT_RENAME, 1);
  if (raw === null) return null;
  const name = clean(raw);
  return name.length >= 2 ? name : null;
}

/**
 * Personal facts the user states without asking to be remembered. These are
 * only ever *proposed*; nothing is stored until the user approves.
 */
export function extractInferredMemory(text: string): MemoryCandidate | null {
  const folded = fold(text);
  const trimmed = text.trim();
  if (trimmed.length > 160 || /[؟?]/.test(trimmed)) return null;
  if (RE_QUESTION_START.test(folded) || RE_HAS_TIME.test(folded)) return null;

  for (const rule of INFERRED_RULES) {
    const m = rule.re.exec(folded);
    if (!m) continue;
    // The content after the verb must not be about the assistant itself.
    const tail = m[1] ?? '';
    if (RE_ADDRESSED_TO_ASSISTANT.test(tail.trim())) return null;
    const content = clean(trimmed.replace(/^أنا\s+/, '').replace(/^انا\s+/, ''));
    if (content.length < 3) return null;
    return {
      content,
      category: rule.category === 'general' ? categorizeMemory(content) : rule.category,
      explicit: false,
      sensitive: detectSensitive(content).sensitive,
    };
  }
  return null;
}

export function toCandidate(content: string, explicit: boolean, category?: MemoryCategory): MemoryCandidate {
  return {
    content,
    category: category ?? categorizeMemory(content),
    explicit,
    sensitive: detectSensitive(content).sensitive,
  };
}
