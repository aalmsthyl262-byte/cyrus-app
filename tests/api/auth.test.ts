import { describe, expect, it } from 'vitest';
import { DEMO_EMAIL, DEMO_PASSWORD } from '../../server/db/seed.js';
import { agent, registerUser } from './helpers.js';

describe('auth', () => {
  it('registers, returns a session cookie and rejects duplicates', async () => {
    const ag = agent();
    const res = await registerUser(ag, { email: 'dup@test.local' });
    expect(res.status).toBe(201);
    expect(res.body.user.email).toBe('dup@test.local');
    expect(res.body.token).toBeTruthy();
    expect(res.headers['set-cookie']?.[0]).toContain('cyrus_session');
    // The settings payload never contains an API key field.
    expect(JSON.stringify(res.body.settings)).not.toContain('apiKeyEnc');
    // …and the user payload never contains the password hash.
    expect(JSON.stringify(res.body)).not.toContain('passwordHash');
    expect(JSON.stringify(res.body)).not.toContain('scrypt$');

    const again = await registerUser(ag, { email: 'dup@test.local' });
    expect(again.status).toBe(409);
  });

  it('validates the registration payload', async () => {
    const ag = agent();
    const res = await ag.post('/api/auth/register').send({ name: 'a', email: 'nope', password: '123' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('validation_error');
  });

  it('logs in with the right password only', async () => {
    const ag = agent();
    await registerUser(ag, { email: 'login@test.local', password: 'password123' });

    const bad = await ag.post('/api/auth/login').send({ email: 'login@test.local', password: 'wrong-password' });
    expect(bad.status).toBe(401);

    const good = await ag.post('/api/auth/login').send({ email: 'login@test.local', password: 'password123' });
    expect(good.status).toBe(200);
    expect(good.body.user.email).toBe('login@test.local');
  });

  it('protects /me and accepts a bearer token', async () => {
    const ag = agent();
    const res = await registerUser(ag, { email: 'bearer@test.local' });
    const token = res.body.token as string;

    const anon = await agent().get('/api/auth/me');
    expect(anon.status).toBe(401);

    const withBearer = await agent().get('/api/auth/me').set('Authorization', `Bearer ${token}`);
    expect(withBearer.status).toBe(200);
    expect(withBearer.body.user.email).toBe('bearer@test.local');
  });

  it('provides a seeded demo account', async () => {
    const ag = agent();
    const res = await ag.post('/api/auth/demo');
    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe(DEMO_EMAIL);

    const memories = await ag.get('/api/memories');
    expect(memories.body.memories.length).toBeGreaterThanOrEqual(6);
    const reminders = await ag.get('/api/reminders');
    expect(reminders.body.reminders.length).toBeGreaterThanOrEqual(5);
    const conversations = await ag.get('/api/conversations');
    expect(conversations.body.conversations.length).toBeGreaterThanOrEqual(3);

    // The demo account also works with the documented password.
    const login = await agent().post('/api/auth/login').send({ email: DEMO_EMAIL, password: DEMO_PASSWORD });
    expect(login.status).toBe(200);
  });

  it('updates the profile and the password', async () => {
    const ag = agent();
    await registerUser(ag, { email: 'profile@test.local', password: 'password123' });

    const patch = await ag.patch('/api/auth/profile').send({ name: 'رامي', timezone: 'Africa/Tripoli' });
    expect(patch.status).toBe(200);
    expect(patch.body.user.name).toBe('رامي');
    expect(patch.body.user.timezone).toBe('Africa/Tripoli');

    const badTz = await ag.patch('/api/auth/profile').send({ timezone: 'Not/AZone' });
    expect(badTz.status).toBe(400);

    const wrong = await ag.post('/api/auth/password').send({ currentPassword: 'nope', newPassword: 'newpassword' });
    expect(wrong.status).toBe(401);

    const ok = await ag.post('/api/auth/password').send({ currentPassword: 'password123', newPassword: 'newpassword' });
    expect(ok.status).toBe(200);

    const relogin = await agent().post('/api/auth/login').send({ email: 'profile@test.local', password: 'newpassword' });
    expect(relogin.status).toBe(200);
  });

  it('logs out', async () => {
    const ag = agent();
    await registerUser(ag, { email: 'logout@test.local' });
    const res = await ag.post('/api/auth/logout');
    expect(res.status).toBe(200);
    const me = await ag.get('/api/auth/me');
    expect(me.status).toBe(401);
  });
});
