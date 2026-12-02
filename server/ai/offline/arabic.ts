/**
 * Arabic text helpers shared by the offline engine and the reminder parser.
 *
 * Matching is done on a "folded" copy of the text (diacritics removed, hamza
 * forms unified, taa marbuta → haa, alef maqsura → yaa, Arabic-Indic digits →
 * Latin, and the Levantine consonant shifts ذ→د, ث→ت, ظ→ز). The folded copy
 * keeps the same length as the original so that match indices can be used to
 * slice the user's original words.
 */

const DIACRITICS_RE = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/;
const TATWEEL = '\u0640';

const LETTER_MAP: Record<string, string> = {
  أ: 'ا',
  إ: 'ا',
  آ: 'ا',
  ٱ: 'ا',
  ى: 'ي',
  ؤ: 'و',
  ئ: 'ي',
  ة: 'ه',
  ذ: 'د',
  ث: 'ت',
  ظ: 'ز',
};

const DIGIT_MAP: Record<string, string> = {
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
  '۰': '0',
  '۱': '1',
  '۲': '2',
  '۳': '3',
  '۴': '4',
  '۵': '5',
  '۶': '6',
  '۷': '7',
  '۸': '8',
  '۹': '9',
};

export interface FoldedText {
  /** The folded text (diacritics and tatweel removed). */
  text: string;
  /** `map[i]` is the index in the original string of folded character `i`. */
  map: number[];
}

/**
 * Folds a string for matching and records where every folded character came
 * from, so that a match on the folded text can be mapped back onto the user's
 * original words.
 */
export function foldWithMap(text: string): FoldedText {
  const chars: string[] = [];
  const map: number[] = [];
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (DIACRITICS_RE.test(ch) || ch === TATWEEL) continue;
    chars.push(LETTER_MAP[ch] ?? DIGIT_MAP[ch] ?? ch.toLowerCase());
    map.push(i);
  }
  return { text: chars.join(''), map };
}

/** Folded text without the index map. */
export function fold(text: string): string {
  return foldWithMap(text).text;
}

/** Converts a folded-text range into the corresponding range of the original. */
export function toOriginalRange(folded: FoldedText, start: number, end: number): { start: number; end: number } {
  if (end <= start || !folded.map.length) return { start, end };
  const first = folded.map[Math.min(start, folded.map.length - 1)];
  const last = folded.map[Math.min(end - 1, folded.map.length - 1)];
  return { start: first, end: last + 1 };
}

/** Fold a regex source so that it matches the folded text. */
export function foldPattern(re: RegExp): RegExp {
  let src = '';
  for (let i = 0; i < re.source.length; i += 1) {
    const ch = re.source[i];
    // Only the Arabic letter folding is applied. The source is NOT lower-cased:
    // `\p{L}` must keep its upper-case property name, and Latin letters are
    // matched case-insensitively through the `i` flag instead.
    src += LETTER_MAP[ch] ?? ch;
  }
  const flags = re.flags.includes('i') ? re.flags : `${re.flags}i`;
  return new RegExp(src, flags);
}

/** Normalized, punctuation-free text for intent matching. */
export function normalizeArabic(text: string): string {
  return fold(text)
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function hasArabic(text: string): boolean {
  return /[\u0600-\u06FF]/.test(text);
}

export function hasLatin(text: string): boolean {
  return /[A-Za-z]{2,}/.test(text);
}

/** Simple similarity in [0,1] based on Levenshtein distance. */
export function similarity(a: string, b: string): number {
  if (a === b) return 1;
  if (!a || !b) return 0;
  const m = a.length;
  const n = b.length;
  const prev = new Array<number>(n + 1);
  const curr = new Array<number>(n + 1);
  for (let j = 0; j <= n; j += 1) prev[j] = j;
  for (let i = 1; i <= m; i += 1) {
    curr[0] = i;
    for (let j = 1; j <= n; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= n; j += 1) prev[j] = curr[j];
  }
  return 1 - prev[n] / Math.max(m, n);
}

/** Best fuzzy match of `needle` among `haystack` (token overlap + similarity). */
export function bestMatch(needle: string, haystack: string[]): { item: string; score: number } | null {
  const target = normalizeArabic(needle);
  if (!target) return null;
  let best: { item: string; score: number } | null = null;
  for (const item of haystack) {
    const candidate = normalizeArabic(item);
    if (!candidate) continue;
    let score = similarity(target, candidate);
    if (candidate.includes(target) || target.includes(candidate)) score = Math.max(score, 0.85);
    const targetTokens = target.split(' ');
    const candidateTokens = candidate.split(' ');
    const overlap = targetTokens.filter((t) => candidateTokens.includes(t)).length;
    if (overlap) score = Math.max(score, 0.6 + 0.3 * (overlap / targetTokens.length));
    if (!best || score > best.score) best = { item, score };
  }
  return best;
}

/** Compile a regex written in standard spelling so it matches folded text. */
export const rx = (source: string, flags = 'iu'): RegExp =>
  foldPattern(new RegExp(source, flags));

export const WORD_START = '(?<![\\p{L}\\p{N}])';
export const WORD_END = '(?![\\p{L}\\p{N}])';
