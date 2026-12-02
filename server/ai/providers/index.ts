import { config } from '../../config.js';
import { decryptSecret } from '../../services/crypto.js';
import type { Settings } from '../../types.js';
import type { LlmProvider, ProviderId } from '../types.js';
import { GeminiProvider } from './gemini.js';
import { OpenAICompatibleProvider } from './openaiCompatible.js';

export const PROVIDER_LABELS: Record<ProviderId, string> = {
  pollinations: 'Pollinations — مجاني بدون مفتاح',
  ollama: 'Ollama — محلي ومفتوح المصدر',
  gemini: 'Google Gemini — الباقة المجانية',
  groq: 'Groq — الباقة المجانية',
  openai: 'OpenAI-compatible — أي خادم متوافق',
};

export const PROVIDER_DESCRIPTIONS: Record<ProviderId, string> = {
  pollinations: 'خدمة عامة مجانية بدون مفتاح. تُرسل المحادثة إلى خوادم خارجية.',
  ollama: 'نماذج مفتوحة المصدر تعمل على جهازك. لا تخرج البيانات من شبكتك.',
  gemini: 'يحتاج مفتاح API من Google AI Studio (باقة مجانية متاحة).',
  groq: 'يحتاج مفتاح API من Groq (باقة مجانية متاحة).',
  openai: 'أي خادم يقبل صيغة OpenAI: LM Studio، OpenRouter، أو غيرها.',
};

function isLocalUrl(url: string): boolean {
  try {
    const { hostname } = new URL(url);
    if (['localhost', '127.0.0.1', '::1', '0.0.0.0'].includes(hostname)) return true;
    if (hostname.endsWith('.local')) return true;
    return /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(hostname);
  } catch {
    return false;
  }
}

export interface ProviderInfo {
  id: ProviderId;
  label: string;
  description: string;
  model: string;
  configured: boolean;
  /** Data leaves the user's own machine / network. */
  cloud: boolean;
  requiresKey: boolean;
  needsConsent: boolean;
  keySource: 'none' | 'env' | 'user' | 'missing';
  endpoint: string;
}

export function describeProviders(settings: Settings): ProviderInfo[] {
  const ai = settings.ai;
  const userKey = decryptSecret(ai.apiKeyEnc);
  const p = config.providers;
  const ollamaHost = ai.baseUrl || p.ollamaHost;
  const openaiBase = ai.baseUrl || p.openaiBaseUrl;

  const base = (id: ProviderId, model: string, endpoint: string, cloud: boolean, keySource: ProviderInfo['keySource']): ProviderInfo => ({
    id,
    label: PROVIDER_LABELS[id],
    description: PROVIDER_DESCRIPTIONS[id],
    model,
    endpoint,
    cloud,
    requiresKey: keySource !== 'none',
    keySource,
    configured: keySource !== 'missing' && !!endpoint,
    needsConsent: cloud && !ai.cloudConsent,
  });

  return [
    base('pollinations', ai.models.pollinations || p.pollinationsModel, p.pollinationsBase, true, 'none'),
    base('ollama', ai.models.ollama || p.ollamaModel, ollamaHost, false, 'none'),
    base(
      'gemini',
      ai.models.gemini || p.geminiModel,
      'https://generativelanguage.googleapis.com',
      true,
      userKey ? 'user' : p.geminiApiKey ? 'env' : 'missing',
    ),
    base(
      'groq',
      ai.models.groq || p.groqModel,
      'https://api.groq.com/openai/v1',
      true,
      userKey ? 'user' : p.groqApiKey ? 'env' : 'missing',
    ),
    base(
      'openai',
      ai.models.openai || p.openaiModel,
      openaiBase,
      !isLocalUrl(openaiBase),
      openaiBase ? (userKey ? 'user' : p.openaiApiKey ? 'env' : 'none') : 'missing',
    ),
  ];
}

function build(id: ProviderId, settings: Settings, userKey: string): LlmProvider {
  const ai = settings.ai;
  const p = config.providers;
  switch (id) {
    case 'pollinations':
      return new OpenAICompatibleProvider(
        'pollinations',
        PROVIDER_LABELS.pollinations,
        p.pollinationsBase,
        '',
        ai.models.pollinations || p.pollinationsModel,
      );
    case 'ollama': {
      const host = (ai.baseUrl || p.ollamaHost).replace(/\/$/, '');
      return new OpenAICompatibleProvider(
        'ollama',
        PROVIDER_LABELS.ollama,
        host.endsWith('/v1') ? host : `${host}/v1`,
        '',
        ai.models.ollama || p.ollamaModel,
      );
    }
    case 'gemini':
      return new GeminiProvider(userKey || p.geminiApiKey, ai.models.gemini || p.geminiModel);
    case 'groq':
      return new OpenAICompatibleProvider(
        'groq',
        PROVIDER_LABELS.groq,
        'https://api.groq.com/openai/v1',
        userKey || p.groqApiKey,
        ai.models.groq || p.groqModel,
      );
    case 'openai':
      return new OpenAICompatibleProvider(
        'openai',
        PROVIDER_LABELS.openai,
        ai.baseUrl || p.openaiBaseUrl,
        userKey || p.openaiApiKey,
        ai.models.openai || p.openaiModel,
      );
  }
}

/**
 * Picks the provider to use for this user. Returns `null` when the built-in
 * offline engine should answer (no provider configured, consent not granted,
 * or the user explicitly chose "offline").
 */
export function resolveProvider(settings: Settings): { provider: LlmProvider; cloud: boolean } | null {
  const mode = settings.ai.mode;
  if (mode === 'offline') return null;
  const infos = describeProviders(settings);
  const userKey = decryptSecret(settings.ai.apiKeyEnc);
  const order: ProviderId[] =
    mode === 'auto' ? ['pollinations', 'ollama', 'gemini', 'groq', 'openai'] : [mode];
  for (const id of order) {
    const info = infos.find((candidate) => candidate.id === id);
    if (!info || !info.configured || info.needsConsent) continue;
    return { provider: build(id, settings, userKey), cloud: info.cloud };
  }
  return null;
}

/** True when a cloud provider is configured but blocked only by consent. */
export function cloudProviderPendingConsent(settings: Settings): boolean {
  if (settings.ai.mode === 'offline') return false;
  return describeProviders(settings).some((info) => info.cloud && info.configured && info.needsConsent);
}
