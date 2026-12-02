import { describe, expect, it } from 'vitest';
import { agent, registerUser } from './helpers.js';

describe('neural TTS', () => {
  it('lists Arabic neural voices for an authed user only', async () => {
    const anon = await agent().get('/api/tts/voices');
    expect(anon.status).toBe(401);
    const ag = agent();
    const reg = await registerUser(ag, { email: 'tts@test.local' });
    expect(reg.status).toBe(201);
    const res = await ag.get('/api/tts/voices');
    expect(res.status).toBe(200);
    expect(res.body.voices.length).toBeGreaterThanOrEqual(8);
    const ids = res.body.voices.map((v: { id: string }) => v.id);
    expect(ids).toContain('ar-JO-SanaNeural');
    expect(ids).toContain('ar-AE-HamdanNeural');
    expect(ids).toContain('ar-EG-SalmaNeural');
  });
});
