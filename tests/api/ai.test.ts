import { describe, expect, it } from 'vitest';
import { agent, registerUser } from './helpers.js';

describe('ai status', () => {
  it('reports the offline engine until cloud consent is granted', async () => {
    const ag = agent();
    await registerUser(ag);

    const status = await ag.get('/api/ai/status');
    expect(status.status).toBe(200);
    expect(status.body.mode).toBe('auto');
    expect(status.body.active).toBe('offline');
    expect(status.body.cloudPendingConsent).toBe(true);
    const ids = status.body.providers.map((p: { id: string }) => p.id);
    expect(ids).toEqual(['pollinations', 'ollama', 'gemini', 'groq', 'openai']);
    // No provider leaks a key.
    expect(JSON.stringify(status.body)).not.toMatch(/apiKey|api_key/i);

    const consented = await ag.patch('/api/settings').send({ ai: { cloudConsent: true } });
    expect(consented.body.settings.ai.cloudConsent).toBe(true);
    const after = await ag.get('/api/ai/status');
    expect(after.body.active).toBe('pollinations');
    expect(after.body.cloudPendingConsent).toBe(false);
  });

  it('honours the explicit offline mode', async () => {
    const ag = agent();
    await registerUser(ag);
    await ag.patch('/api/settings').send({ ai: { mode: 'offline', cloudConsent: true } });
    const status = await ag.get('/api/ai/status');
    expect(status.body.active).toBe('offline');
    expect(status.body.cloudPendingConsent).toBe(false);
  });

  it('reports a clear error when testing an unconfigured provider', async () => {
    const ag = agent();
    await registerUser(ag);
    const res = await ag.post('/api/ai/test').send({ provider: 'gemini' });
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(false);
    expect(res.body.message).toBeTruthy();
  });
});
