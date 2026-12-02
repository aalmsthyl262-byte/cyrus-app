import { DateTime } from 'luxon';
import { foldPattern, foldWithMap, toOriginalRange } from './arabic.js';

/**
 * Natural-language date/time extraction for Palestinian Arabic.
 *
 * Understands relative durations ("بعد ١٠ دقايق", "بعد ساعتين"), day anchors
 * ("اليوم", "بكرا", "بعد بكرا", "يوم الخميس الجاي"), explicit dates
 * ("٣/١٢", "٥ كانون الثاني") and clock times ("الساعة ٩ وربع الصبح").
 */

export interface TimeSpan {
  start: number;
  end: number;
}

export interface ParsedTime {
  dueAt: number;
  spans: TimeSpan[];
  hasExplicitTime: boolean;
  hasExplicitDay: boolean;
  assumptions: string[];
  isPast: boolean;
}

const B = '(?<![\\p{L}\\p{N}])';
const E = '(?![\\p{L}\\p{N}])';
const rx = (source: string): RegExp => foldPattern(new RegExp(source, 'iu'));

class SpanSet {
  private spans: TimeSpan[] = [];

  overlaps(start: number, end: number): boolean {
    return this.spans.some((s) => start < s.end && end > s.start);
  }

  add(start: number, end: number): boolean {
    if (start >= end || this.overlaps(start, end)) return false;
    this.spans.push({ start, end });
    return true;
  }

  all(): TimeSpan[] {
    return [...this.spans].sort((a, b) => a.start - b.start);
  }
}

const UNIT_MINUTES: Record<string, number> = {
  دقيقه: 1,
  دقايق: 1,
  دقائق: 1,
  دقيقتين: 2,
  ساعه: 60,
  ساعات: 60,
  ساعتين: 120,
  يوم: 1440,
  ايام: 1440,
  يومين: 2880,
  اسبوع: 10080,
  اسابيع: 10080,
  اسبوعين: 20160,
};

const UNIT_MONTHS: Record<string, number> = { شهر: 1, شهور: 1, شهرين: 2 };
const UNIT_YEARS: Record<string, number> = { سنه: 1, سنوات: 1, سنين: 1, سنتين: 2 };

const FRACTION_MINUTES: Record<string, number> = { نص: 30, نصف: 30, ربع: 15, ثلث: 20 };

const REL_PREFIX = '(?:بعد|خلال|كمان)';

const RE_FRACTION = rx(
  `${B}${REL_PREFIX}\\s+(نص|نصف|ربع|ثلث)\\s+(ساعه|دقيقه)${E}`,
);
const RE_DURATION = rx(
  `${B}${REL_PREFIX}\\s+(?:(\\d+)\\s*)?(دقيقه|دقايق|دقائق|دقيقتين|ساعه|ساعتين|ساعات|يوم|يومين|ايام|اسبوع|اسبوعين|اسابيع|شهر|شهرين|شهور|سنه|سنتين|سنوات)(?:\\s*(?:و\\s*)?(نص|نصف|ربع))?(?:\\s*و\\s*(?:(\\d+)\\s*)?(دقيقه|دقايق|دقائق|ساعه|ساعتين|ساعات))?${E}`,
);
const RE_BARE_AFTER = rx(`${B}${REL_PREFIX}\\s+(\\d{1,3})${E}`);

const RE_DAY_ANCHORS: Array<{ re: RegExp; offset: number | 'now' }> = [
  { re: rx(`${B}(?:بعد\\s+)?(?:بكرا|بكره|بكرة|بكر|غدا)${E}`), offset: 1 },
  { re: rx(`${B}اليوم${E}`), offset: 0 },
  { re: rx(`${B}(?:مبارح|امبارح)${E}`), offset: -1 },
  { re: rx(`${B}(?:هسا|الان|هلقيت|هلقيته)${E}`), offset: 'now' },
];

// "بعد بكرا" must win over "بكرا"; handled by trying it first.
const RE_AFTER_TOMORROW = rx(`${B}بعد\\s+(?:بكرا|بكره|بكرة|بكر)${E}`);

const RE_WEEKDAY = rx(
  `${B}(?:يوم\\s+)?(?:ال)?(خميس|جمعه|سبت|احد|تنين|اثنين|تلات|ثلاثاء|اربع|اربعاء|حد)(?:\\s+(الجاي|القادم|الجايه|القادمه|ها الاسبوع|هذا الاسبوع))?${E}`,
);
const RE_WEEKDAY_WITH_PREFIX = rx(
  `${B}يوم\\s+(?:ال)?(خميس|جمعه|سبت|احد|تنين|اثنين|تلات|ثلاثاء|اربع|اربعاء|حد)(?:\\s+(الجاي|القادم|الجايه|القادمه|ها الاسبوع|هذا الاسبوع))?${E}`,
);

const WEEKDAY_INDEX: Record<string, number> = {
  حد: 0,
  احد: 0,
  تنين: 1,
  اثنين: 1,
  تلات: 2,
  ثلاثاء: 2,
  اربع: 3,
  اربعاء: 3,
  خميس: 4,
  جمعه: 5,
  سبت: 6,
};

const RE_NUMERIC_DATE = rx(
  `${B}(\\d{1,2})\\s*[\\/\-]\\s*(\\d{1,2})(?:\\s*[\\/\-]\\s*(\\d{2,4}))?${E}`,
);

const MONTH_NAMES: Array<[RegExp, number]> = [
  [rx('كانون\\s+التاني|كانون\\s+الثاني|كانون\\s+ثاني'), 1],
  [rx('شباط'), 2],
  [rx('اذار'), 3],
  [rx('نيسان'), 4],
  [rx('ايار'), 5],
  [rx('حزيران'), 6],
  [rx('تموز'), 7],
  [rx('اب'), 8],
  [rx('ايلول'), 9],
  [rx('تشرين\\s+الاول|تشرين\\s+اول'), 10],
  [rx('تشرين\\s+التاني|تشرين\\s+الثاني|تشرين\\s+ثاني'), 11],
  [rx('كانون\\s+الاول|كانون\\s+اول'), 12],
];

const PERIOD_WORDS: Array<{ re: RegExp; kind: 'am' | 'noon' | 'pm' | 'night' }> = [
  { re: rx(`${B}(?:بعد\\s+الظهر|عصرا|العصر|عصر)${E}`), kind: 'pm' },
  { re: rx(`${B}(?:نص\\s+الليل)${E}`), kind: 'night' },
  { re: rx(`${B}(?:بالليل|الليل|ليلا|ليل)${E}`), kind: 'night' },
  { re: rx(`${B}(?:الصبح|صباحا|صباح|الفجر|بدري)${E}`), kind: 'am' },
  { re: rx(`${B}(?:الظهر|ظهر)${E}`), kind: 'noon' },
  { re: rx(`${B}(?:المسا|مساءا|مساء|المسا)${E}`), kind: 'pm' },
];

const HOUR_WORDS: Record<string, number> = {
  وحده: 1,
  تنين: 2,
  تلات: 3,
  اربع: 4,
  خمس: 5,
  ست: 6,
  سبع: 7,
  تمان: 8,
  تسع: 9,
  عشر: 10,
  حداشر: 11,
  تنعشر: 12,
  اثنعشر: 12,
};

const RE_CLOCK_WITH_HOUR = rx(`${B}(?:ال)?ساعه\\s*(\\d{1,2})(?:\\s*[:.]\\s*(\\d{1,2}))?`);
const RE_CLOCK_COLON = rx(`${B}(\\d{1,2}):(\\d{2})${E}`);
const RE_CLOCK_HOUR_WORD = rx(
  `${B}(?:ال)?ساعه\\s*(وحده|تنين|تلات|اربع|خمس|ست|سبع|تمان|تسع|عشر|حداشر|تنعشر|اثنعشر)${E}`,
);
const RE_CLOCK_BARE_WITH_PERIOD = rx(
  `${B}(\\d{1,2})\\s*(?:و\\s*)?(نص|نصف|ربع)?\\s*(بعد\\s+الظهر|عصرا|العصر|نص\\s+الليل|بالليل|الليل|ليلا|الصبح|صباحا|صباح|الفجر|بدري|الظهر|المسا|مساءا|مساء)${E}`,
);
const RE_CLOCK_AT = rx(`${B}ع\\s*(\\d{1,2})(?:\\s*[:.]\\s*(\\d{1,2}))?${E}`);

const RE_MINUTE_MODIFIERS: Array<{ re: RegExp; apply: (m: RegExpExecArray) => number }> = [
  { re: rx('^\\s*و\\s*(?:نص|نصف)'), apply: () => 30 },
  { re: rx('^\\s*و\\s*ربع'), apply: () => 15 },
  { re: rx('^\\s*الا\\s*ربع'), apply: () => -15 },
  {
    re: rx('^\\s*و\\s*(\\d{1,2})(?:\\s*(?:دقيقه|دقايق|دقائق))?'),
    apply: (m) => Number(m[1]),
  },
  { re: rx('^\\s*الا\\s*(\\d{1,2})'), apply: (m) => -Number(m[1]) },
];

interface ClockMatch {
  start: number;
  end: number;
  hour: number;
  minute: number;
  period: 'am' | 'noon' | 'pm' | 'night' | null;
}

function findPeriodNear(folded: string, from: number, to: number): { kind: ClockMatch['period']; span: TimeSpan | null } {
  // Prefer a period word right after the time, then anywhere else.
  const after = folded.slice(from, Math.min(folded.length, to));
  for (const { re, kind } of PERIOD_WORDS) {
    const m = re.exec(after);
    if (m && m.index <= 6) return { kind, span: { start: from + m.index, end: from + m.index + m[0].length } };
  }
  for (const { re, kind } of PERIOD_WORDS) {
    const m = re.exec(folded);
    if (m) return { kind, span: { start: m.index, end: m.index + m[0].length } };
  }
  return { kind: null, span: null };
}

function findClock(folded: string, spans: SpanSet): ClockMatch | null {
  const candidates: Array<{ start: number; end: number; hour: number; minute: number }> = [];

  let m = RE_CLOCK_WITH_HOUR.exec(folded);
  if (m) {
    candidates.push({
      start: m.index,
      end: m.index + m[0].length,
      hour: Number(m[1]),
      minute: m[2] ? Number(m[2]) : 0,
    });
  }
  m = RE_CLOCK_COLON.exec(folded);
  if (m) {
    candidates.push({ start: m.index, end: m.index + m[0].length, hour: Number(m[1]), minute: Number(m[2]) });
  }
  m = RE_CLOCK_HOUR_WORD.exec(folded);
  if (m) {
    candidates.push({
      start: m.index,
      end: m.index + m[0].length,
      hour: HOUR_WORDS[m[1].replace(/\s+/g, ' ')] ?? 0,
      minute: 0,
    });
  }
  m = RE_CLOCK_BARE_WITH_PERIOD.exec(folded);
  if (m) {
    const frac = m[2] ? FRACTION_MINUTES[m[2]] ?? 0 : 0;
    candidates.push({ start: m.index, end: m.index + m[0].length, hour: Number(m[1]), minute: frac });
  }
  m = RE_CLOCK_AT.exec(folded);
  if (m) {
    candidates.push({ start: m.index, end: m.index + m[0].length, hour: Number(m[1]), minute: m[2] ? Number(m[2]) : 0 });
  }

  const valid = candidates
    .filter((c) => c.hour >= 0 && c.hour <= 23 && c.minute >= 0 && c.minute <= 59)
    .sort((a, b) => a.start - b.start);

  for (const candidate of valid) {
    if (spans.overlaps(candidate.start, candidate.end)) continue;
    let { end, minute } = candidate;
    for (const { re, apply } of RE_MINUTE_MODIFIERS) {
      const mod = re.exec(folded.slice(end));
      if (mod) {
        minute += apply(mod);
        end += mod[0].length;
        break;
      }
    }
    if (minute < 0) {
      minute += 60;
      candidate.hour = (candidate.hour + 23) % 24;
    }
    if (minute > 59) {
      minute -= 60;
      candidate.hour = (candidate.hour + 1) % 24;
    }
    const { kind, span } = findPeriodNear(folded, end, end + 18);
    spans.add(candidate.start, end);
    if (span) spans.add(span.start, span.end);
    return { start: candidate.start, end, hour: candidate.hour, minute, period: kind };
  }
  return null;
}

function hour24For(hour: number, period: ClockMatch['period']): number {
  const h = hour % 24;
  switch (period) {
    case 'am':
      return h === 12 ? 0 : h;
    case 'noon':
      return h === 12 ? 12 : h < 12 ? h + 12 : h;
    case 'pm':
      return h < 12 ? h + 12 : h;
    case 'night':
      if (h === 12) return 0;
      return h >= 9 ? h + 12 : h;
    default:
      return h;
  }
}

function parseDuration(folded: string, spans: SpanSet): { minutes: number; months: number; years: number } | null {
  let m = RE_FRACTION.exec(folded);
  if (m) {
    spans.add(m.index, m.index + m[0].length);
    const fraction = FRACTION_MINUTES[m[1]] ?? 30;
    return { minutes: m[2] === 'ساعه' ? fraction : Math.max(1, Math.round(fraction / 60)), months: 0, years: 0 };
  }
  m = RE_DURATION.exec(folded);
  if (m) {
    spans.add(m.index, m.index + m[0].length);
    const count = m[1] ? Number(m[1]) : 1;
    const unit = m[2];
    const fraction = m[3] ? FRACTION_MINUTES[m[3]] ?? 0 : 0;
    let minutes = 0;
    let months = 0;
    let years = 0;
    if (UNIT_MINUTES[unit] !== undefined) minutes += count * UNIT_MINUTES[unit];
    else if (UNIT_MONTHS[unit] !== undefined) months += count * UNIT_MONTHS[unit];
    else if (UNIT_YEARS[unit] !== undefined) years += count * UNIT_YEARS[unit];
    if (fraction) minutes += fraction;
    if (m[5]) {
      const secondCount = m[4] ? Number(m[4]) : 1;
      const secondUnit = m[5];
      if (UNIT_MINUTES[secondUnit] !== undefined) minutes += secondCount * UNIT_MINUTES[secondUnit];
    }
    return { minutes, months, years };
  }
  m = RE_BARE_AFTER.exec(folded);
  if (m) {
    spans.add(m.index, m.index + m[0].length);
    return { minutes: Number(m[1]), months: 0, years: 0 };
  }
  return null;
}

interface DayAnchor {
  date: DateTime;
  explicit: boolean;
  now?: boolean;
  past?: boolean;
}

function findDayAnchor(folded: string, spans: SpanSet, now: DateTime): DayAnchor | null {
  const afterTomorrow = RE_AFTER_TOMORROW.exec(folded);
  if (afterTomorrow && spans.add(afterTomorrow.index, afterTomorrow.index + afterTomorrow[0].length)) {
    return { date: now.startOf('day').plus({ days: 2 }), explicit: true };
  }
  for (const { re, offset } of RE_DAY_ANCHORS) {
    const m = re.exec(folded);
    if (m && spans.add(m.index, m.index + m[0].length)) {
      if (offset === 'now') return { date: now, explicit: true, now: true };
      return { date: now.startOf('day').plus({ days: offset }), explicit: true, past: offset < 0 };
    }
  }
  const numeric = RE_NUMERIC_DATE.exec(folded);
  if (numeric && spans.add(numeric.index, numeric.index + numeric[0].length)) {
    const day = Number(numeric[1]);
    const month = Number(numeric[2]);
    let year = numeric[3] ? Number(numeric[3]) : now.year;
    if (year < 100) year += 2000;
    const dt = DateTime.fromObject({ day, month, year }, { zone: now.zoneName ?? 'utc' });
    if (dt.isValid) {
      const roll = dt < now.startOf('day') && !numeric[3] ? dt.plus({ years: 1 }) : dt;
      return { date: roll, explicit: true, past: roll < now };
    }
  }
  for (const [monthRe, monthNumber] of MONTH_NAMES) {
    const monthMatch = monthRe.exec(folded);
    if (!monthMatch) continue;
    const before = folded.slice(Math.max(0, monthMatch.index - 12), monthMatch.index);
    const dayMatch = /(\d{1,2})\s*$/.exec(before);
    if (!dayMatch) continue;
    const start = monthMatch.index - dayMatch[0].length;
    const end = monthMatch.index + monthMatch[0].length;
    if (!spans.add(start, end)) continue;
    const yearMatch = /^\s*(\d{4})/.exec(folded.slice(end));
    let year = now.year;
    if (yearMatch) {
      year = Number(yearMatch[1]);
      spans.add(end, end + yearMatch[0].length);
    }
    const dt = DateTime.fromObject({ day: Number(dayMatch[1]), month: monthNumber, year }, { zone: now.zoneName ?? 'utc' });
    if (!dt.isValid) continue;
    const roll = dt < now.startOf('day') && !yearMatch ? dt.plus({ years: 1 }) : dt;
    return { date: roll, explicit: true, past: roll < now };
  }
  for (const re of [RE_WEEKDAY_WITH_PREFIX, RE_WEEKDAY]) {
    const m = re.exec(folded);
    if (!m) continue;
    // Bare weekday names must be unambiguous; prefixed ones may use any name.
    if (re === RE_WEEKDAY && !['خميس', 'جمعه', 'سبت'].includes(m[1])) continue;
    if (!spans.add(m.index, m.index + m[0].length)) continue;
    const target = WEEKDAY_INDEX[m[1]];
    if (target === undefined) continue;
    const todayIndex = now.weekday % 7;
    let delta = (target - todayIndex + 7) % 7;
    const wantsNextWeek = !!m[2];
    // "الخميس الجاي" said on a Thursday means next week's Thursday.
    if (delta === 0 && wantsNextWeek) delta = 7;
    return { date: now.startOf('day').plus({ days: delta }), explicit: true };
  }
  return null;
}

export function parseArabicTime(text: string, nowMs: number, timezone: string): ParsedTime | null {
  const foldedText = foldWithMap(text);
  const folded = foldedText.text;
  const originalSpans = (): TimeSpan[] =>
    spans.all().map((span) => toOriginalRange(foldedText, span.start, span.end));
  const now = DateTime.fromMillis(nowMs, { zone: timezone });
  if (!now.isValid) return null;
  const spans = new SpanSet();
  const assumptions: string[] = [];

  const duration = parseDuration(folded, spans);
  if (duration) {
    let due = now.plus({ minutes: duration.minutes, months: duration.months, years: duration.years });
    if (duration.minutes === 0 && duration.months === 0 && duration.years === 0) {
      // Never schedule exactly "now" — give the user a minute.
      due = now.plus({ minutes: 1 });
    }
    return {
      dueAt: Math.max(due.toMillis(), nowMs + 30_000),
      spans: originalSpans(),
      hasExplicitTime: false,
      hasExplicitDay: false,
      assumptions,
      isPast: false,
    };
  }

  const anchor = findDayAnchor(folded, spans, now);
  const clock = findClock(folded, spans);

  if (!anchor && !clock) return null;

  let due: DateTime;
  let hasExplicitTime = false;

  if (anchor?.now && !clock) {
    due = now.plus({ minutes: 1 });
    assumptions.push('now');
  } else if (clock) {
    hasExplicitTime = true;
    const withPeriod = hour24For(clock.hour, clock.period);
    const baseDay = anchor ? anchor.date : now.startOf('day');
    due = baseDay.set({ hour: withPeriod, minute: clock.minute, second: 0, millisecond: 0 });

    if (!clock.period && clock.hour !== 12) {
      const h = clock.hour % 12;
      const am = baseDay.set({ hour: h, minute: clock.minute, second: 0, millisecond: 0 });
      const pm = baseDay.set({ hour: h + 12, minute: clock.minute, second: 0, millisecond: 0 });
      const amAhead = am.toMillis() > nowMs;
      const pmAhead = pm.toMillis() > nowMs;
      let chooseAm: boolean;
      if (anchor) {
        // With an explicit day: 1–5 are usually afternoon, 6–11 morning.
        chooseAm = h >= 6 ? amAhead || !pmAhead : amAhead && am.diff(now, 'hours').hours <= 4;
      } else if (h >= 6) {
        chooseAm = amAhead || !pmAhead;
      } else {
        chooseAm = amAhead && am.diff(now, 'hours').hours <= 4;
      }
      due = chooseAm ? am : pm;
      assumptions.push(chooseAm ? 'am' : 'pm');
      if (!anchor && due.toMillis() <= nowMs) {
        due = due.plus({ days: 1 });
        assumptions.push('next_day');
      }
    } else if (due.toMillis() <= nowMs && !anchor?.past) {
      due = due.plus({ days: 1 });
      assumptions.push('next_day');
    }
  } else {
    // Day known, hour not given: default to 9 in the morning.
    due = anchor!.date.set({ hour: 9, minute: 0, second: 0, millisecond: 0 });
    assumptions.push('default_hour');
    if (due.toMillis() <= nowMs && !anchor!.past) {
      if (anchor!.explicit && anchor!.date.hasSame(now, 'day')) {
        // "يوم الأربعاء" said on Wednesday after 9 a.m. means later today, not
        // tomorrow: use the next half-hour slot that is still on the same day.
        let slot = now.plus({ minutes: 1 }).startOf('minute');
        const remainder = slot.minute % 30;
        if (remainder) slot = slot.plus({ minutes: 30 - remainder });
        due = slot.hasSame(now, 'day') ? slot : due.plus({ days: 1 });
      } else {
        due = due.plus({ days: 1 });
      }
      assumptions.push('next_day');
    }
  }

  return {
    dueAt: due.toMillis(),
    spans: originalSpans(),
    hasExplicitTime,
    hasExplicitDay: !!anchor,
    assumptions,
    isPast: due.toMillis() < nowMs,
  };
}

const RE_COMMAND_PREFIX = rx(
  '^[\\s،,.:!؟?\\-]*' +
    '(?:يا\\s+)?' +
    '(?:cyrus|سيرس)?[\\s،,]*' +
    '(?:من فضلك|لو سمحت|رجاء)?[\\s،,]*' +
    '(?:' +
    '(' +
    '(?:ذكرني|دكرني|فكرني|نبهني|لا تنسى|ما تنساش|ما تنسش)' +
    '|' +
    '(?:(?:حطلي|حط\\s+لي|حط|اعمل|اعملي|سوي|سويلي|اضف|ضيف|بدي|اريد|خلي|خليلي)\\s+)?(?:تذكير|تذكيرا|منبه|تنبيه)' +
    ')' +
    ')?' +
    '[\\s،,:]*' +
    '(?:لي\\s+)?' +
    '(?:(?:ب|ل|ع|على|عشان|لان|لأن|ان|إن|انه|انو|بانه|بأن|إنه|في|من)\\s+)?',
);

export interface ParsedReminderText {
  title: string;
  time: ParsedTime | null;
  isReminderRequest: boolean;
}

function removeSpans(text: string, spans: TimeSpan[]): string {
  if (!spans.length) return text;
  const sorted = [...spans].sort((a, b) => a.start - b.start);
  let out = '';
  let cursor = 0;
  for (const span of sorted) {
    if (span.start > cursor) out += text.slice(cursor, span.start);
    cursor = Math.max(cursor, span.end);
  }
  out += text.slice(cursor);
  return out;
}

export function parseReminderText(text: string, nowMs: number, timezone: string): ParsedReminderText {
  const time = parseArabicTime(text, nowMs, timezone);
  const withoutTime = removeSpans(text, time?.spans ?? []);
  const foldedText = foldWithMap(withoutTime);
  const prefix = RE_COMMAND_PREFIX.exec(foldedText.text);
  let title = withoutTime;
  if (prefix && prefix[0].length) {
    title = withoutTime.slice(toOriginalRange(foldedText, 0, prefix[0].length).end);
  }
  title = title
    .replace(/^[\s،,.:!؟?\-]+/, '')
    .replace(/^(?:و\s+)/, '')
    .replace(/^(?:عشان|لان|لأن|انو|إنه|بانه|بأن)\s+/, '')
    .replace(/[\s،,.:!؟?\-]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();
  const isReminderRequest = !!prefix && !!prefix[1];
  return { title, time, isReminderRequest };
}
