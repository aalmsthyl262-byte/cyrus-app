import { describe, expect, it } from 'vitest';
import { containsRetiredName, scrubRetiredName } from '../../server/lib/forbidden.js';
import { decryptSecret, encryptSecret, maskSecret } from '../../server/services/crypto.js';
import { nextOccurrence, resolveDueAt, toArabicDigits } from '../../server/lib/time.js';

describe('secret storage', () => {
  it('round-trips and does not leak the plaintext', () => {
    const plain = 'AIzaSyTestKey-0123456789';
    const enc = encryptSecret(plain);
    expect(enc).not.toContain(plain);
    expect(enc.startsWith('v1:')).toBe(true);
    expect(decryptSecret(enc)).toBe(plain);
    expect(decryptSecret('v1:bad:data')).toBe('');
    expect(decryptSecret('')).toBe('');
    // Two encryptions of the same value differ (random IV).
    expect(encryptSecret(plain)).not.toBe(enc);
  });

  it('masks secrets', () => {
    expect(maskSecret('abcdefghij')).toBe('abcd••••••••ghij');
    expect(maskSecret('short')).toBe('••••••••');
    expect(maskSecret('')).toBe('');
  });
});

describe('retired product name', () => {
  const latin = String.fromCharCode(78, 73, 75, 79);
  const arabic = String.fromCharCode(0x0646, 0x064a, 0x0643, 0x0648);

  it('detects and scrubs it in both scripts, whole words only', () => {
    expect(containsRetiredName(`مرحبا ${latin}`)).toBe(true);
    expect(containsRetiredName(`مرحبا ${arabic}`)).toBe(true);
    expect(containsRetiredName('Nikon camera')).toBe(false);
    expect(scrubRetiredName(`اسمي ${latin} القديم`)).toBe('اسمي CYRUS القديم');
    expect(scrubRetiredName(`اسمي ${arabic} القديم`)).toBe('اسمي CYRUS القديم');
    expect(scrubRetiredName('CYRUS')).toBe('CYRUS');
  });
});

describe('time helpers', () => {
  it('resolves due times', () => {
    const iso = resolveDueAt('2026-12-03T09:00:00', 'Asia/Gaza');
    expect(new Date(iso!).toISOString()).toBe('2026-12-03T07:00:00.000Z');
    expect(resolveDueAt(1796281200000, 'Asia/Gaza')).toBe(1796281200000);
    expect(resolveDueAt(1796281200, 'Asia/Gaza')).toBe(1796281200000);
    expect(resolveDueAt('nope', 'Asia/Gaza')).toBeNull();
  });

  it('computes the next occurrence of repeating reminders', () => {
    const start = Date.parse('2026-12-03T07:00:00Z'); // Thursday 09:00 Gaza
    expect(new Date(nextOccurrence(start, 'daily', 'Asia/Gaza', start)).toISOString()).toBe('2026-12-04T07:00:00.000Z');
    expect(new Date(nextOccurrence(start, 'weekly', 'Asia/Gaza', start)).toISOString()).toBe('2026-12-10T07:00:00.000Z');
    // Friday 2026-12-04 is skipped: the working week is Sunday–Thursday.
    expect(new Date(nextOccurrence(start, 'weekdays', 'Asia/Gaza', start)).toISOString()).toBe('2026-12-06T07:00:00.000Z');
    expect(new Date(nextOccurrence(start, 'monthly', 'Asia/Gaza', start)).toISOString()).toBe('2027-01-03T07:00:00.000Z');
    expect(nextOccurrence(start, 'none', 'Asia/Gaza', start)).toBe(start);
  });

  it('converts digits', () => {
    expect(toArabicDigits('2026')).toBe('٢٠٢٦');
  });
});
