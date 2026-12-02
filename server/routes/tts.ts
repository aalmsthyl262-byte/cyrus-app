import { Router } from 'express';
import { z } from 'zod';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import { requireAuth } from '../auth/middleware.js';
import { parseBody } from '../lib/validation.js';
import { badRequest } from '../lib/errors.js';

const router = Router();
router.use(requireAuth);

export const NEURAL_VOICES = [
  { id: 'ar-JO-SanaNeural', label: 'سناء', dialect: 'شامي / أردني', gender: 'female' },
  { id: 'ar-JO-TaimNeural', label: 'تيم', dialect: 'شامي / أردني', gender: 'male' },
  { id: 'ar-EG-SalmaNeural', label: 'سلمى', dialect: 'مصري', gender: 'female' },
  { id: 'ar-EG-ShakirNeural', label: 'شاكر', dialect: 'مصري', gender: 'male' },
  { id: 'ar-AE-FatimaNeural', label: 'فاطمة', dialect: 'خليجي / إماراتي', gender: 'female' },
  { id: 'ar-AE-HamdanNeural', label: 'حمدان', dialect: 'خليجي / إماراتي', gender: 'male' },
  { id: 'ar-SA-ZariyahNeural', label: 'زارية', dialect: 'فصحى / سعودي', gender: 'female' },
  { id: 'ar-SA-HamedNeural', label: 'حامد', dialect: 'فصحى / سعودي', gender: 'male' },
] as const;

const ALLOWED = new Set<string>(NEURAL_VOICES.map((v) => v.id));
const CACHE = new Map<string, { buf: Buffer; at: number }>();
const MAX_CACHE = 40;

router.get('/voices', (_req, res) => {
  res.json({ voices: NEURAL_VOICES, engine: 'Microsoft Edge Neural TTS', requiresInternet: true });
});

const bodySchema = z.object({
  text: z.string().trim().min(1).max(800),
  voice: z.string().max(80).optional(),
  rate: z.number().min(0.5).max(2).optional(),
  pitch: z.number().min(0.5).max(2).optional(),
});

function escapeXml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

router.post('/', async (req, res) => {
  const body = parseBody(bodySchema, req.body ?? {});
  const voice = body.voice && ALLOWED.has(body.voice) ? body.voice : 'ar-JO-SanaNeural';
  const rate = body.rate ?? 1;
  const pitch = body.pitch ?? 1;
  const key = `${voice}|${rate}|${pitch}|${body.text}`;
  const cached = CACHE.get(key);
  if (cached) {
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('X-Cyrus-TTS-Cache', 'hit');
    res.send(cached.buf);
    return;
  }
  try {
    const tts = new MsEdgeTTS({ connectionTimeoutMs: 10_000, synthesisTimeoutMs: 30_000 });
    await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    const { audioStream } = tts.toStream(escapeXml(body.text), {
      rate: rate >= 1 ? `+${Math.round((rate - 1) * 100)}%` : `-${Math.round((1 - rate) * 100)}%`,
      pitch: pitch >= 1 ? `+${Math.round((pitch - 1) * 50)}%` : `-${Math.round((1 - pitch) * 50)}%`,
    });
    const chunks: Buffer[] = [];
    await new Promise<void>((resolve, reject) => {
      audioStream.on('data', (d: Buffer) => chunks.push(d));
      audioStream.on('end', resolve);
      audioStream.on('close', resolve);
      audioStream.on('error', reject);
    });
    tts.close();
    const buf = Buffer.concat(chunks);
    if (!buf.length) throw new Error('empty audio');
    if (CACHE.size >= MAX_CACHE) CACHE.delete(CACHE.keys().next().value as string);
    CACHE.set(key, { buf, at: Date.now() });
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.send(buf);
  } catch {
    throw badRequest('خدمة الصوت الطبيعي مش متاحة هسا (بتحتاج إنترنت). فعّل الصوت المحلي من الإعدادات كبديل.', 'tts_unavailable');
  }
});

export default router;
