import { getDb, now } from '../db/index.js';
import type { AssistantStyle, Settings } from '../types.js';

export const DEFAULT_SETTINGS: Omit<Settings, 'updatedAt'> = {
  assistantName: 'CYRUS',
  style: 'friendly',
  personality: {
    warmth: 0.75,
    humor: 0.5,
    sarcasm: 0.25,
    formality: 0.2,
    verbosity: 0.45,
    empathy: 0.8,
  },
  voice: {
    ttsEnabled: true,
    autoSpeak: true,
    rate: 1,
    pitch: 1,
    sttLanguage: 'auto',
    continuous: true,
    bargeIn: true,
    voiceURI: '',
  },
  ai: {
    mode: 'auto',
    cloudConsent: false,
    temperature: 0.7,
    baseUrl: '',
    apiKeyEnc: '',
    models: {
      pollinations: 'openai',
      ollama: 'llama3.1',
      gemini: 'gemini-2.5-flash',
      groq: 'llama-3.3-70b-versatile',
      openai: 'gpt-4o-mini',
    },
  },
  notifications: {
    enabled: true,
    sound: true,
    leadMinutes: 0,
  },
  privacy: {
    memorySuggestions: true,
    autoApproveExplicit: true,
    saveHistory: true,
  },
};

export const STYLE_PRESETS: Record<AssistantStyle, Settings['personality']> = {
  friendly: { warmth: 0.8, humor: 0.5, sarcasm: 0.2, formality: 0.15, verbosity: 0.45, empathy: 0.85 },
  practical: { warmth: 0.45, humor: 0.15, sarcasm: 0.1, formality: 0.45, verbosity: 0.2, empathy: 0.5 },
  witty: { warmth: 0.65, humor: 0.9, sarcasm: 0.65, formality: 0.1, verbosity: 0.4, empathy: 0.65 },
  formal: { warmth: 0.4, humor: 0.1, sarcasm: 0.05, formality: 0.9, verbosity: 0.5, empathy: 0.55 },
};

function parseJson<T>(raw: string | undefined | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

/** Recursively merge `patch` into `base`; unknown keys are dropped. */
function mergeKnown<T extends object>(base: T, patch: unknown): T {
  if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) return base;
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  for (const [key, value] of Object.entries(patch as Record<string, unknown>)) {
    if (value === undefined || !(key in out)) continue;
    const current = out[key];
    if (
      value !== null &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      current !== null &&
      typeof current === 'object' &&
      !Array.isArray(current)
    ) {
      out[key] = mergeKnown(current as object, value);
    } else {
      out[key] = value;
    }
  }
  return out as T;
}

interface SettingsRow {
  assistant_name: string;
  style: string;
  personality: string;
  voice: string;
  ai: string;
  notifications: string;
  privacy: string;
  updated_at: number;
}

export function getSettings(userId: string): Settings {
  const row = getDb().prepare('SELECT * FROM settings WHERE user_id = ?').get(userId) as
    | SettingsRow
    | undefined;
  if (!row) return { ...DEFAULT_SETTINGS, updatedAt: now() };
  const d = DEFAULT_SETTINGS;
  return {
    assistantName: row.assistant_name || d.assistantName,
    style: (row.style as AssistantStyle) || d.style,
    personality: mergeKnown(d.personality, parseJson(row.personality, {})),
    voice: mergeKnown(d.voice, parseJson(row.voice, {})),
    ai: mergeKnown(d.ai, parseJson(row.ai, {})),
    notifications: mergeKnown(d.notifications, parseJson(row.notifications, {})),
    privacy: mergeKnown(d.privacy, parseJson(row.privacy, {})),
    updatedAt: row.updated_at,
  };
}

export function saveSettings(userId: string, next: Omit<Settings, 'updatedAt'>): Settings {
  const ts = now();
  getDb()
    .prepare(
      `INSERT INTO settings (user_id, assistant_name, style, personality, voice, ai, notifications, privacy, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         assistant_name = excluded.assistant_name,
         style = excluded.style,
         personality = excluded.personality,
         voice = excluded.voice,
         ai = excluded.ai,
         notifications = excluded.notifications,
         privacy = excluded.privacy,
         updated_at = excluded.updated_at`,
    )
    .run(
      userId,
      next.assistantName,
      next.style,
      JSON.stringify(next.personality),
      JSON.stringify(next.voice),
      JSON.stringify(next.ai),
      JSON.stringify(next.notifications),
      JSON.stringify(next.privacy),
      ts,
    );
  return { ...next, updatedAt: ts };
}

/** Apply a partial update (already validated) on top of the stored settings. */
export function patchSettings(userId: string, patch: Record<string, unknown>): Settings {
  const current = getSettings(userId);
  const merged = mergeKnown(current, patch) as Settings;
  return saveSettings(userId, merged);
}

export function ensureSettings(userId: string): Settings {
  const row = getDb().prepare('SELECT user_id FROM settings WHERE user_id = ?').get(userId);
  if (!row) return saveSettings(userId, DEFAULT_SETTINGS);
  return getSettings(userId);
}
