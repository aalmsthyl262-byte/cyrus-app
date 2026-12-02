import { describe, expect, it } from 'vitest';
import { bestMatch, foldWithMap, normalizeArabic, similarity, toOriginalRange } from '../../server/ai/offline/arabic.js';

describe('arabic helpers', () => {
  it('folds spelling variants to the same form', () => {
    expect(normalizeArabic('ذَكِّرْني')).toBe(normalizeArabic('دكرني'));
    expect(normalizeArabic('ثلاثة')).toBe(normalizeArabic('تلاته'));
    expect(normalizeArabic('القاهرة')).toBe(normalizeArabic('القاهره'));
    expect(normalizeArabic('إسلام')).toBe(normalizeArabic('اسلام'));
    expect(normalizeArabic('١٢٣')).toBe('123');
    expect(normalizeArabic('كيفك؟!')).toBe('كيفك');
  });

  it('maps folded ranges back onto the original text', () => {
    // Diacritics and tatweel are dropped but their positions are remembered.
    const text = 'ذَكِّرْني بكرا';
    const folded = foldWithMap(text);
    expect(folded.text).toBe('دكرني بكرا');
    const start = folded.text.indexOf('بكرا');
    const range = toOriginalRange(folded, start, start + 4);
    expect(text.slice(range.start, range.end)).toBe('بكرا');
  });

  it('scores similarity and finds the best match', () => {
    expect(similarity('قهوة', 'قهوة')).toBe(1);
    expect(similarity('قهوة', 'شاي')).toBeLessThan(0.5);
    const best = bestMatch('القهوه الساده', ['شرب حليب', 'القهوة السادة', 'شراء خبز']);
    expect(best?.item).toBe('القهوة السادة');
    expect(best?.score).toBeGreaterThan(0.8);
  });
});
