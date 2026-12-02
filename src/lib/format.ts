import type { MemoryCategory, RepeatRule } from './types';

// Levantine month and weekday names, matching the server's reply formatting.
export const MONTHS_LEVANTINE = [
  'كانون الثاني',
  'شباط',
  'آذار',
  'نيسان',
  'أيار',
  'حزيران',
  'تموز',
  'آب',
  'أيلول',
  'تشرين الأول',
  'تشرين الثاني',
  'كانون الأول',
];

/** Sunday = 0 */
export const WEEKDAYS_PALESTINIAN = [
  'الأحد',
  'الإثنين',
  'الثلاثاء',
  'الأربعاء',
  'الخميس',
  'الجمعة',
  'السبت',
];

const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

export function toArabicDigits(value: string | number): string {
  return String(value).replace(/\d/g, (d) => ARABIC_DIGITS[Number(d)]);
}

export function fromArabicDigits(value: string): string {
  return value
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

export function browserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function isValidTimezone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function safeTimezone(tz?: string | null): string {
  return tz && isValidTimezone(tz) ? tz : browserTimezone();
}

interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  weekday: number;
}

const WEEKDAY_INDEX: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

export function zonedParts(ms: number, timeZone: string): ZonedParts {
  const tz = safeTimezone(timeZone);
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'short',
    hourCycle: 'h23',
  }).formatToParts(new Date(ms));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '0';
  return {
    year: Number(get('year')),
    month: Number(get('month')),
    day: Number(get('day')),
    hour: Number(get('hour')) % 24,
    minute: Number(get('minute')),
    weekday: WEEKDAY_INDEX[get('weekday')] ?? 0,
  };
}

/** Offset of `timeZone` relative to UTC at the given instant, in ms. */
function zoneOffsetMs(ms: number, timeZone: string): number {
  const p = zonedParts(ms, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
  return asUtc - Math.floor(ms / 60000) * 60000;
}

export function periodName(hour24: number): string {
  if (hour24 >= 4 && hour24 < 11) return 'الصبح';
  if (hour24 === 11) return 'قبل الظهر';
  if (hour24 >= 12 && hour24 < 14) return 'الظهر';
  if (hour24 >= 14 && hour24 < 17) return 'بعد الظهر';
  if (hour24 >= 17 && hour24 < 21) return 'المسا';
  return 'بالليل';
}

function hour12(hour24: number): number {
  const h = hour24 % 12;
  return h === 0 ? 12 : h;
}

function minutesPhrase(minutes: number): { text: string; hourShift: number } {
  if (minutes === 0) return { text: '', hourShift: 0 };
  if (minutes === 15) return { text: ' وربع', hourShift: 0 };
  if (minutes === 30) return { text: ' ونص', hourShift: 0 };
  if (minutes === 45) return { text: ' إلا ربع', hourShift: 1 };
  if (minutes === 1) return { text: ' ودقيقة', hourShift: 0 };
  if (minutes === 2) return { text: ' ودقيقتين', hourShift: 0 };
  if (minutes <= 10) return { text: ` و${toArabicDigits(minutes)} دقايق`, hourShift: 0 };
  return { text: ` و${toArabicDigits(minutes)} دقيقة`, hourShift: 0 };
}

/** "٩ وربع الصبح" */
export function formatClock(ms: number, timeZone: string): string {
  const p = zonedParts(ms, timeZone);
  const { text, hourShift } = minutesPhrase(p.minute);
  const hour = (p.hour + hourShift) % 24;
  return `${toArabicDigits(hour12(hour))}${text} ${periodName(hour)}`;
}

/** "٩:٠٥ المسا" */
export function formatClockDigital(ms: number, timeZone: string): string {
  const p = zonedParts(ms, timeZone);
  return `${toArabicDigits(hour12(p.hour))}:${toArabicDigits(String(p.minute).padStart(2, '0'))} ${periodName(p.hour)}`;
}

function dayNumber(ms: number, timeZone: string): number {
  const p = zonedParts(ms, timeZone);
  return Math.floor(Date.UTC(p.year, p.month - 1, p.day) / 86_400_000);
}

/** "اليوم" / "بكرا" / "يوم الخميس" / "٣ كانون الأول" */
export function formatDay(ms: number, timeZone: string, nowMs = Date.now()): string {
  const p = zonedParts(ms, timeZone);
  const diff = dayNumber(ms, timeZone) - dayNumber(nowMs, timeZone);
  if (diff === 0) return 'اليوم';
  if (diff === 1) return 'بكرا';
  if (diff === 2) return 'بعد بكرا';
  if (diff === -1) return 'مبارح';
  if (diff > 2 && diff <= 7) return `يوم ${WEEKDAYS_PALESTINIAN[p.weekday]}`;
  const nowYear = zonedParts(nowMs, timeZone).year;
  const yearPart = p.year !== nowYear ? ` ${toArabicDigits(p.year)}` : '';
  return `${toArabicDigits(p.day)} ${MONTHS_LEVANTINE[p.month - 1]}${yearPart}`;
}

/** "بكرا الساعة ٩ وربع الصبح" */
export function formatDateTime(ms: number, timeZone: string, nowMs = Date.now()): string {
  return `${formatDay(ms, timeZone, nowMs)} الساعة ${formatClock(ms, timeZone)}`;
}

/** "بعد ساعتين" / "قبل ٣ دقايق" */
export function formatRelative(targetMs: number, nowMs = Date.now()): string {
  const diffMin = Math.round((targetMs - nowMs) / 60000);
  const abs = Math.abs(diffMin);
  const prefix = diffMin >= 0 ? 'بعد' : 'قبل';
  if (abs < 1) return 'هسا';
  if (abs === 1) return `${prefix} دقيقة`;
  if (abs === 2) return `${prefix} دقيقتين`;
  if (abs < 11) return `${prefix} ${toArabicDigits(abs)} دقايق`;
  if (abs < 60) return `${prefix} ${toArabicDigits(abs)} دقيقة`;
  const hours = Math.round(abs / 60);
  if (hours === 1) return `${prefix} ساعة`;
  if (hours === 2) return `${prefix} ساعتين`;
  if (hours <= 10) return `${prefix} ${toArabicDigits(hours)} ساعات`;
  const days = Math.round(hours / 24);
  if (days === 1) return `${prefix} يوم`;
  if (days === 2) return `${prefix} يومين`;
  if (days <= 10) return `${prefix} ${toArabicDigits(days)} أيام`;
  return `${prefix} ${toArabicDigits(days)} يوم`;
}

/** Value for `<input type="datetime-local">` in the user's timezone. */
export function toLocalInput(ms: number, timeZone: string): string {
  const p = zonedParts(ms, timeZone);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

/** Parses a `datetime-local` value as wall-clock time in the user's timezone. */
export function fromLocalInput(value: string, timeZone: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value.trim());
  if (!m) return null;
  const [, y, mo, d, h, mi] = m;
  const wall = Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi));
  let guess = wall - zoneOffsetMs(wall, timeZone);
  guess = wall - zoneOffsetMs(guess, timeZone);
  return Number.isFinite(guess) ? guess : null;
}

export const REPEAT_LABELS: Record<RepeatRule, string> = {
  none: 'مرة وحدة',
  daily: 'كل يوم',
  weekdays: 'أيام الدوام',
  weekly: 'كل أسبوع',
  monthly: 'كل شهر',
};

export const CATEGORY_LABELS: Record<MemoryCategory, string> = {
  general: 'عام',
  preferences: 'تفضيلات',
  personal: 'شخصي',
  work: 'شغل',
  health: 'صحة',
  relationships: 'علاقات',
  goals: 'أهداف',
  other: 'تاني',
};

export function greeting(timeZone: string, name?: string): string {
  const hour = zonedParts(Date.now(), timeZone).hour;
  const base = hour >= 4 && hour < 11 ? 'صباح الخير' : hour >= 11 && hour < 17 ? 'نهارك سعيد' : 'مسا الخير';
  return name ? `${base} يا ${name}` : base;
}

/** Removes characters a speech engine would read aloud literally. */
export function speakableText(text: string): string {
  return text
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[*_#`~>|]/g, ' ')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
