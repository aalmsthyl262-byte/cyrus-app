import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, type AuthedRequest } from '../auth/middleware.js';
import { badRequest } from '../lib/errors.js';
import { containsRetiredName } from '../lib/forbidden.js';
import { sanitizeSettings } from '../lib/sanitize.js';
import { aiModes, assistantStyles, parseBody } from '../lib/validation.js';
import { getSettings, patchSettings } from '../repos/settings.js';
import { encryptSecret } from '../services/crypto.js';

const router = Router();
router.use(requireAuth);

const unit = z.number().min(0).max(1);

const settingsPatchSchema = z.object({
  assistantName: z.string().trim().min(1, 'الاسم فاضي').max(30, 'الاسم طويل كتير').optional(),
  style: z.enum(assistantStyles).optional(),
  personality: z
    .object({
      warmth: unit.optional(),
      humor: unit.optional(),
      sarcasm: unit.optional(),
      formality: unit.optional(),
      verbosity: unit.optional(),
      empathy: unit.optional(),
    })
    .optional(),
  voice: z
    .object({
      ttsEnabled: z.boolean().optional(),
      autoSpeak: z.boolean().optional(),
      rate: z.number().min(0.5).max(2).optional(),
      pitch: z.number().min(0.5).max(2).optional(),
      sttLanguage: z.string().max(16).optional(),
      continuous: z.boolean().optional(),
      bargeIn: z.boolean().optional(),
      voiceURI: z.string().max(200).optional(),
    })
    .optional(),
  ai: z
    .object({
      mode: z.enum(aiModes).optional(),
      cloudConsent: z.boolean().optional(),
      temperature: z.number().min(0).max(1.5).optional(),
      baseUrl: z.string().trim().max(300).optional(),
      models: z
        .object({
          pollinations: z.string().trim().max(120).optional(),
          ollama: z.string().trim().max(120).optional(),
          gemini: z.string().trim().max(120).optional(),
          groq: z.string().trim().max(120).optional(),
          openai: z.string().trim().max(120).optional(),
        })
        .optional(),
      // Write-only: the key is encrypted on the server and never returned.
      apiKey: z.string().trim().max(300).optional(),
      clearApiKey: z.boolean().optional(),
    })
    .optional(),
  notifications: z
    .object({
      enabled: z.boolean().optional(),
      sound: z.boolean().optional(),
    })
    .optional(),
  privacy: z
    .object({
      memorySuggestions: z.boolean().optional(),
      autoApproveExplicit: z.boolean().optional(),
      saveHistory: z.boolean().optional(),
    })
    .optional(),
});

router.get('/', (req: AuthedRequest, res) => {
  res.json({ settings: sanitizeSettings(getSettings(req.user!.id)) });
});

router.patch('/', (req: AuthedRequest, res) => {
  const body = parseBody(settingsPatchSchema, req.body ?? {});
  if (body.assistantName && containsRetiredName(body.assistantName)) {
    throw badRequest('هاد الاسم مش مسموح. اختر اسم ثاني.', 'forbidden_name');
  }

  const { ai, ...rest } = body;
  const patch: Record<string, unknown> = { ...rest };
  if (ai) {
    const { apiKey, clearApiKey, ...aiRest } = ai;
    patch.ai = { ...aiRest };
    if (apiKey) patch.ai = { ...(patch.ai as object), apiKeyEnc: encryptSecret(apiKey) };
    if (clearApiKey) patch.ai = { ...(patch.ai as object), apiKeyEnc: '' };
  }

  const settings = patchSettings(req.user!.id, patch);
  res.json({ settings: sanitizeSettings(settings) });
});

export default router;
