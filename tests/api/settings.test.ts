import { describe, expect, it } from 'vitest';
import { agent, registerUser } from './helpers.js';

describe('settings', () => {
  it('returns defaults and applies partial updates', async () => {
    const ag = agent();
    await registerUser(ag);

    const initial = await ag.get('/api/settings');
    expect(initial.status).toBe(200);
    expect(initial.body.settings.assistantName).toBe('CYRUS');
    expect(initial.body.settings.ai.hasApiKey).toBe(false);

    const patched = await ag.patch('/api/settings').send({
      assistantName: 'سيرس',
      style: 'witty',
      personality: { sarcasm: 0.7 },
      voice: { rate: 1.2, continuous: false },
      notifications: { sound: false },
    });
    expect(patched.status).toBe(200);
    expect(patched.body.settings.assistantName).toBe('سيرس');
    expect(patched.body.settings.personality.sarcasm).toBe(0.7);
    // Untouched fields keep their values.
    expect(patched.body.settings.personality.warmth).toBe(initial.body.settings.personality.warmth);
    expect(patched.body.settings.voice.rate).toBe(1.2);
    expect(patched.body.settings.voice.continuous).toBe(false);
    expect(patched.body.settings.notifications.sound).toBe(false);
  });

  it('validates ranges', async () => {
    const ag = agent();
    await registerUser(ag);
    expect((await ag.patch('/api/settings').send({ personality: { warmth: 5 } })).status).toBe(400);
    expect((await ag.patch('/api/settings').send({ voice: { rate: 9 } })).status).toBe(400);
    expect((await ag.patch('/api/settings').send({ assistantName: '' })).status).toBe(400);
    expect((await ag.patch('/api/settings').send({ ai: { mode: 'nope' } })).status).toBe(400);
  });

  it('stores an AI key encrypted and never returns it', async () => {
    const ag = agent();
    await registerUser(ag);
    const secret = 'sk-super-secret-value-1234';

    const patched = await ag.patch('/api/settings').send({ ai: { mode: 'groq', apiKey: secret } });
    expect(patched.status).toBe(200);
    expect(patched.body.settings.ai.hasApiKey).toBe(true);
    expect(patched.body.settings.ai.apiKeyHint).toBe('sk-s••••••••1234');
    expect(JSON.stringify(patched.body)).not.toContain(secret);
    expect(JSON.stringify(patched.body)).not.toContain('apiKeyEnc');

    const fetched = await ag.get('/api/settings');
    expect(JSON.stringify(fetched.body)).not.toContain(secret);

    const cleared = await ag.patch('/api/settings').send({ ai: { clearApiKey: true } });
    expect(cleared.body.settings.ai.hasApiKey).toBe(false);
  });

  it('rejects the retired product name as a nickname', async () => {
    const ag = agent();
    await registerUser(ag);
    const retired = String.fromCharCode(78, 73, 75, 79);
    const res = await ag.patch('/api/settings').send({ assistantName: retired });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('forbidden_name');
    expect((await ag.get('/api/settings')).body.settings.assistantName).toBe('CYRUS');
  });
});
