import { DateTime } from 'luxon';
import { describe, expect, it } from 'vitest';
import { parseArabicTime, parseReminderText } from '../../server/ai/offline/timeParser.js';

const TZ = 'Asia/Gaza';
const NOW = DateTime.fromISO('2026-12-02T10:00:00', { zone: TZ }).toMillis(); // Wednesday

function at(iso: string): number {
  return DateTime.fromISO(iso, { zone: TZ }).toMillis();
}

describe('parseArabicTime', () => {
  const cases: Array<[string, string]> = [
    ['بكرا الساعة ٩ الصبح', '2026-12-03T09:00'],
    ['بعد ١٠ دقايق', '2026-12-02T10:10'],
    ['بعد ساعتين', '2026-12-02T12:00'],
    ['بعد نص ساعة', '2026-12-02T10:30'],
    ['بعد ربع ساعة', '2026-12-02T10:15'],
    ['بعد ساعة ونص', '2026-12-02T11:30'],
    ['بعد ٣ أيام', '2026-12-05T10:00'],
    ['بعد يومين', '2026-12-04T10:00'],
    ['اليوم الساعة ٩ المسا', '2026-12-02T21:00'],
    ['الساعة ٣', '2026-12-02T15:00'],
    ['الساعة ٧', '2026-12-02T19:00'],
    ['الساعة ١٢ الظهر', '2026-12-02T12:00'],
    ['الساعة ١٠ إلا ربع بالليل', '2026-12-02T21:45'],
    ['بكرا الساعة ٩ وربع', '2026-12-03T09:15'],
    ['بكرا الساعة 9:30', '2026-12-03T09:30'],
    ['يوم الخميس', '2026-12-03T09:00'],
    ['يوم الحد الجاي', '2026-12-06T09:00'],
    // Said on a Wednesday at 10:00 with no hour: 9 a.m. has passed, so the
    // next half-hour slot on the same day (10:30) is used.
    ['يوم الأربعاء', '2026-12-02T10:30'],
    ['٣/١٢', '2026-12-03T09:00'],
    ['٥ كانون الأول', '2026-12-05T09:00'],
    ['بعد بكرا الساعة ٨ المسا', '2026-12-04T20:00'],
    ['الساعة تنين بعد الظهر', '2026-12-02T14:00'],
    ['الساعة ٦ ونص الصبح', '2026-12-03T06:30'],
    ['ع ٩ الصبح', '2026-12-03T09:00'],
    ['بعد ٣ ساعات', '2026-12-02T13:00'],
    ['بعد أسبوع', '2026-12-09T10:00'],
  ];

  it.each(cases)('parses %s', (text, expected) => {
    const parsed = parseArabicTime(text, NOW, TZ);
    expect(parsed).not.toBeNull();
    expect(parsed!.dueAt).toBe(at(expected));
    expect(parsed!.isPast).toBe(false);
  });

  it('flags times in the past', () => {
    const parsed = parseArabicTime('مبارح الساعة ٩', NOW, TZ);
    expect(parsed?.isPast).toBe(true);
  });

  it('returns null when no time is mentioned', () => {
    expect(parseArabicTime('أرجع أكلم المحامي', NOW, TZ)).toBeNull();
  });

  it('marks the default hour assumption', () => {
    const parsed = parseArabicTime('يوم الخميس', NOW, TZ);
    expect(parsed?.assumptions).toContain('default_hour');
    expect(parsed?.hasExplicitTime).toBe(false);
  });
});

describe('parseReminderText', () => {
  it('extracts the title and the time', () => {
    const r = parseReminderText('ذكرني بكرا الساعة ٩ الصبح أشرب دوا', NOW, TZ);
    expect(r.isReminderRequest).toBe(true);
    expect(r.title).toBe('أشرب دوا');
    expect(r.time?.dueAt).toBe(at('2026-12-03T09:00'));
  });

  it('handles "حطلي تذكير ... عشان ..."', () => {
    const r = parseReminderText('حطلي تذكير يوم الخميس عشان أروح عالبنك', NOW, TZ);
    expect(r.title).toBe('أروح عالبنك');
    expect(r.time?.dueAt).toBe(at('2026-12-03T09:00'));
  });

  it('handles a leading vocative and the assistant name', () => {
    const r = parseReminderText('يا CYRUS ذكرني بعد ١٠ دقايق أطل على أمي', NOW, TZ);
    expect(r.title).toBe('أطل على أمي');
    expect(r.time?.dueAt).toBe(at('2026-12-02T10:10'));
  });

  it('keeps the action verb in the title', () => {
    const r = parseReminderText('ذكرني أرجع أكلم المحامي', NOW, TZ);
    expect(r.title).toBe('أرجع أكلم المحامي');
    expect(r.time).toBeNull();
  });

  it('does not treat a plain sentence as a reminder request', () => {
    const r = parseReminderText('اليوم الجو كتير حلو', NOW, TZ);
    expect(r.isReminderRequest).toBe(false);
  });

  it('handles speech-to-text spelling (دكرني)', () => {
    const r = parseReminderText('دكرني بكرا الساعة ٩ الصبح أشرب دوا', NOW, TZ);
    expect(r.isReminderRequest).toBe(true);
    expect(r.title).toBe('أشرب دوا');
  });

  it('handles the time at the end of the sentence', () => {
    const r = parseReminderText('ذكرني أشرب دوا الساعة ٩ الصبح', NOW, TZ);
    expect(r.title).toBe('أشرب دوا');
  });
});
