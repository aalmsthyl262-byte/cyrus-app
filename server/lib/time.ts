import { DateTime } from 'luxon';
import type { RepeatRule } from '../types.js';

/** Accepts epoch ms, epoch seconds, or an ISO string (optionally without offset). */
export function resolveDueAt(input: string | number, timezone: string): number | null {
  if (typeof input === 'number') {
    if (!Number.isFinite(input)) return null;
    const value = Math.trunc(input);
    // 10-digit values are epoch seconds; anything larger is epoch milliseconds.
    return Math.abs(value) < 1e11 ? value * 1000 : value;
  }
  const s = String(input ?? '').trim();
  if (!s) return null;
  if (/^\d{13}$/.test(s)) return Number(s);
  if (/^\d{10}$/.test(s)) return Number(s) * 1000;
  const iso = DateTime.fromISO(s, { zone: timezone });
  if (iso.isValid) return iso.toMillis();
  const rfc = DateTime.fromRFC2822(s, { zone: timezone });
  if (rfc.isValid) return rfc.toMillis();
  return null;
}

/** Next occurrence of a repeating reminder, strictly after `from`. */
export function nextOccurrence(dueAt: number, repeat: RepeatRule, timezone: string, from = Date.now()): number {
  let dt = DateTime.fromMillis(dueAt, { zone: timezone });
  const floor = DateTime.fromMillis(from, { zone: timezone });
  let guard = 0;
  do {
    switch (repeat) {
      case 'daily':
        dt = dt.plus({ days: 1 });
        break;
      case 'weekdays':
        dt = dt.plus({ days: 1 });
        // The Palestinian working week runs Sunday–Thursday.
        while (dt.weekday === 5 || dt.weekday === 6) dt = dt.plus({ days: 1 });
        break;
      case 'weekly':
        dt = dt.plus({ weeks: 1 });
        break;
      case 'monthly':
        dt = dt.plus({ months: 1 });
        break;
      default:
        return dueAt;
    }
    guard += 1;
  } while (dt.toMillis() <= floor.toMillis() && guard < 2000);
  return dt.toMillis();
}

export function toArabicDigits(value: string | number): string {
  return String(value).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
}

export function fromArabicDigits(value: string): string {
  return value
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}
