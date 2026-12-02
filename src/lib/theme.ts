export interface AccentTheme { id: string; label: string; accent: string; accent2: string; deep: string }
export const ACCENT_THEMES: AccentTheme[] = [
  { id: 'blue', label: 'أزرق عميق', accent: '#38e1ff', accent2: '#1e5bff', deep: '#061a4a' },
  { id: 'purple', label: 'بنفسجي', accent: '#c084fc', accent2: '#7c3aed', deep: '#2e1065' },
  { id: 'gold', label: 'ذهبي', accent: '#fbbf24', accent2: '#d97706', deep: '#451a03' },
  { id: 'emerald', label: 'أخضر زمردي', accent: '#34d399', accent2: '#059669', deep: '#022c22' },
  { id: 'crimson', label: 'أحمر قرمزي', accent: '#fb7185', accent2: '#e11d48', deep: '#4c0519' },
];
const KEY = 'cyrus.accent';
export function getAccentId(): string { try { return localStorage.getItem(KEY) || 'blue'; } catch { return 'blue'; } }
export function setAccentId(id: string): void { try { localStorage.setItem(KEY, id); } catch { /* ignore */ } }
export function themeById(id: string): AccentTheme { return ACCENT_THEMES.find((t) => t.id === id) ?? ACCENT_THEMES[0]; }
export function applyAccent(id: string): AccentTheme {
  const t = themeById(id);
  const root = document.documentElement;
  root.dataset.accent = t.id;
  root.style.setProperty('--accent', t.accent);
  root.style.setProperty('--accent-2', t.accent2);
  root.style.setProperty('--accent-deep', t.deep);
  return t;
}
