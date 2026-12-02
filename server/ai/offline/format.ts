import { DateTime } from 'luxon';
import { toArabicDigits } from '../../lib/time.js';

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

// Colloquial Palestinian weekday names (Sunday = 0).
export const WEEKDAYS_PALESTINIAN = [
  'الأحد',
  'الإثنين',
  'الثلاثاء',
  'الأربعاء',
  'الخميس',
  'الجمعة',
  'السبت',
];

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

function minutesPhrase(minutes: number, hour: number): { text: string; hourShift: number } {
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
export function formatClockPalestinian(dt: DateTime): string {
  const { text, hourShift } = minutesPhrase(dt.minute, dt.hour);
  const adjustedHour = (dt.hour + hourShift) % 24;
  return `${toArabicDigits(hour12(adjustedHour))}${text} ${periodName(adjustedHour)}`;
}

/** "اليوم" / "بكرا" / "بعد بكرا" / "يوم الخميس" / "٣ كانون الأول" */
export function formatDayPalestinian(dt: DateTime, now: DateTime): string {
  const a = dt.startOf('day');
  const b = now.startOf('day');
  const diff = Math.round(a.diff(b, 'days').days);
  if (diff === 0) return 'اليوم';
  if (diff === 1) return 'بكرا';
  if (diff === 2) return 'بعد بكرا';
  if (diff === -1) return 'مبارح';
  if (diff > 2 && diff <= 7) return `يوم ${WEEKDAYS_PALESTINIAN[dt.weekday % 7]}`;
  const month = MONTHS_LEVANTINE[dt.month - 1];
  const yearPart = dt.year !== now.year ? ` ${toArabicDigits(dt.year)}` : '';
  return `${toArabicDigits(dt.day)} ${month}${yearPart}`;
}

/** "بكرا الساعة ٩ وربع الصبح" */
export function formatDateTimePalestinian(dueMs: number, nowMs: number, timezone: string): string {
  const dt = DateTime.fromMillis(dueMs, { zone: timezone });
  const now = DateTime.fromMillis(nowMs, { zone: timezone });
  if (!dt.isValid) return 'وقت غير معروف';
  return `${formatDayPalestinian(dt, now)} الساعة ${formatClockPalestinian(dt)}`;
}

/** "بعد ساعتين" / "بعد ١٠ دقايق" / "قبل ٣ دقايق" */
export function formatRelativePalestinian(targetMs: number, nowMs: number): string {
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

/** "أ، ب، و ج" */
export function joinArabic(items: string[]): string {
  if (items.length === 0) return '';
  if (items.length === 1) return items[0];
  return `${items.slice(0, -1).join('، ')}، و${items[items.length - 1]}`;
}

export function formatClockDigital(dt: DateTime): string {
  return `${toArabicDigits(hour12(dt.hour))}:${toArabicDigits(String(dt.minute).padStart(2, '0'))} ${periodName(dt.hour)}`;
}
