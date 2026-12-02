import { Router } from 'express';
import { z } from 'zod';
import { cloudProviderPendingConsent, describeProviders, resolveProvider } from '../ai/providers/index.js';
import { requireAuth, type AuthedRequest } from '../auth/middleware.js';
import { aiModes, parseBody } from '../lib/validation.js';
import { getSettings } from '../repos/settings.js';
import type { Settings } from '../types.js';

const router = Router();
router.use(requireAuth);

router.get('/status', (req: AuthedRequest, res) => {
  const settings = getSettings(req.user!.id);
  const providers = describeProviders(settings);
  const resolved = resolveProvider(settings);
  res.json({
    mode: settings.ai.mode,
    cloudConsent: settings.ai.cloudConsent,
    active: resolved ? resolved.provider.id : 'offline',
    activeLabel: resolved ? resolved.provider.label : 'المحرك المحلي',
    activeModel: resolved ? resolved.provider.model : null,
    cloudPendingConsent: cloudProviderPendingConsent(settings),
    providers,
  });
});

router.post('/test', async (req: AuthedRequest, res) => {
  const body = parseBody(z.object({ provider: z.enum(aiModes).optional() }), req.body ?? {});
  const stored = getSettings(req.user!.id);
  const settings: Settings =
    body.provider && body.provider !== 'auto'
      ? { ...stored, ai: { ...stored.ai, mode: body.provider } }
      : stored;
  const resolved = resolveProvider(settings);
  if (!resolved) {
    res.json({
      ok: false,
      message: 'المزود مش مفعّل. تأكد من المفتاح، أو من الموافقة على الإرسال السحابي، أو اختر مزوداً ثاني.',
    });
    return;
  }
  const started = Date.now();
  try {
    const reply = await resolved.provider.chat(
      [
        { role: 'system', content: 'أجب بجملة قصيرة واحدة باللهجة الفلسطينية.' },
        { role: 'user', content: 'قل: مرحبا، أنا جاهز.' },
      ],
      [],
      { signal: AbortSignal.timeout(25_000), temperature: 0.2 },
    );
    res.json({
      ok: true,
      provider: resolved.provider.id,
      model: resolved.provider.model,
      latencyMs: Date.now() - started,
      sample: reply.text,
    });
  } catch (err) {
    res.json({
      ok: false,
      provider: resolved.provider.id,
      latencyMs: Date.now() - started,
      message: err instanceof Error ? err.message : String(err),
    });
  }
});

export default router;
