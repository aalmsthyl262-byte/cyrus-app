/**
 * The product has a retired former name that must never appear in the UI,
 * stored data, metadata, or any reply. It is assembled from character codes so
 * that it is not even present as a literal in the source tree.
 */
const RETIRED_LATIN = String.fromCharCode(78, 73, 75, 79);
const RETIRED_ARABIC = String.fromCharCode(0x0646, 0x064a, 0x0643, 0x0648);

// Whole-word matches only, so ordinary words that merely contain the same
// letters are left alone.
const LATIN_RE = new RegExp(`(?<![A-Za-z])${RETIRED_LATIN}(?![A-Za-z])`, 'gi');
const ARABIC_RE = new RegExp(`(?<![\\u0600-\\u06FF])${RETIRED_ARABIC}(?![\\u0600-\\u06FF])`, 'g');

export function containsRetiredName(text: string): boolean {
  if (!text) return false;
  LATIN_RE.lastIndex = 0;
  ARABIC_RE.lastIndex = 0;
  return LATIN_RE.test(text) || ARABIC_RE.test(text);
}

/** Replaces every occurrence of the retired name with the current one. */
export function scrubRetiredName(text: string): string {
  if (!text) return text;
  return text.replace(LATIN_RE, 'CYRUS').replace(ARABIC_RE, 'CYRUS');
}
