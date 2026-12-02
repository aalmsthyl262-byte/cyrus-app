import { decryptSecret, maskSecret } from '../services/crypto.js';
import type { Settings, User, UserRow } from '../types.js';

/** User as sent to the browser: the password hash never leaves the server. */
export function sanitizeUser(user: User | UserRow) {
  const { passwordHash: _passwordHash, ...rest } = user as UserRow;
  return rest;
}

export type SanitizedUser = ReturnType<typeof sanitizeUser>;

/** Settings as sent to the browser: the encrypted key never leaves the server. */
export function sanitizeSettings(settings: Settings) {
  const { apiKeyEnc, ...aiRest } = settings.ai;
  const plain = decryptSecret(apiKeyEnc);
  return {
    ...settings,
    ai: {
      ...aiRest,
      hasApiKey: !!plain,
      apiKeyHint: maskSecret(plain),
    },
  };
}

export type SanitizedSettings = ReturnType<typeof sanitizeSettings>;
