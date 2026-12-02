import dotenv from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

dotenv.config();

const rootDir = path.resolve(import.meta.dirname, '..');
const dataDir = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.join(rootDir, 'data');

fs.mkdirSync(dataDir, { recursive: true });

/**
 * Secrets are read from the environment when provided. Otherwise they are
 * generated once and persisted (0600) so that sessions and encrypted provider
 * keys survive a restart. They never leave the server.
 */
function loadSecrets(): { jwtSecret: string; appSecret: string } {
  const fromEnv = {
    jwtSecret: process.env.JWT_SECRET || '',
    appSecret: process.env.APP_SECRET || '',
  };
  if (fromEnv.jwtSecret && fromEnv.appSecret) return fromEnv;

  const file = path.join(dataDir, '.secrets.json');
  let stored: Partial<{ jwtSecret: string; appSecret: string }> = {};
  try {
    if (fs.existsSync(file)) stored = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    stored = {};
  }
  const secrets = {
    jwtSecret: fromEnv.jwtSecret || stored.jwtSecret || crypto.randomBytes(48).toString('hex'),
    appSecret: fromEnv.appSecret || stored.appSecret || crypto.randomBytes(48).toString('hex'),
  };
  if (!fromEnv.jwtSecret || !fromEnv.appSecret) {
    fs.writeFileSync(file, JSON.stringify(secrets, null, 2), { mode: 0o600 });
  }
  return secrets;
}

const secrets = loadSecrets();

export const config = {
  rootDir,
  dataDir,
  port: Number(process.env.PORT || 3001),
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd: (process.env.NODE_ENV || 'development') === 'production',
  dbPath: process.env.DB_PATH ? path.resolve(process.env.DB_PATH) : path.join(dataDir, 'cyrus.db'),
  jwtSecret: secrets.jwtSecret,
  appSecret: secrets.appSecret,
  sessionCookie: 'cyrus_session',
  sessionTtlSeconds: 60 * 60 * 24 * 30,
  corsOrigins: (process.env.CORS_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  providers: {
    pollinationsBase: process.env.POLLINATIONS_BASE || 'https://text.pollinations.ai/openai',
    pollinationsModel: process.env.POLLINATIONS_MODEL || 'openai',
    ollamaHost: process.env.OLLAMA_HOST || '',
    ollamaModel: process.env.OLLAMA_MODEL || 'llama3.1',
    geminiApiKey: process.env.GEMINI_API_KEY || '',
    geminiModel: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
    groqApiKey: process.env.GROQ_API_KEY || '',
    groqModel: process.env.GROQ_MODEL || 'llama-3.3-70b-versatile',
    openaiBaseUrl: process.env.OPENAI_BASE_URL || '',
    openaiApiKey: process.env.OPENAI_API_KEY || '',
    openaiModel: process.env.OPENAI_MODEL || 'gpt-4o-mini',
  },
} as const;
