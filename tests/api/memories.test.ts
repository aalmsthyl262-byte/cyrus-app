import { describe, expect, it } from 'vitest';
import { agent, registerUser } from './helpers.js';

describe('memories', () => {
  it('supports the full CRUD flow', async () => {
    const ag = agent();
    await registerUser(ag);

    const created = await ag.post('/api/memories').send({ content: 'بحب القهوة السادة', category: 'preferences' });
    expect(created.status).toBe(201);
    expect(created.body.memory.status).toBe('approved');
    expect(created.body.memory.source).toBe('user');
    const id = created.body.memory.id;

    const list = await ag.get('/api/memories');
    expect(list.body.memories).toHaveLength(1);

    const filtered = await ag.get('/api/memories?q=قهوة');
    expect(filtered.body.memories).toHaveLength(1);
    const none = await ag.get('/api/memories?q=شاي');
    expect(none.body.memories).toHaveLength(0);

    const patched = await ag.patch(`/api/memories/${id}`).send({ content: 'بحب القهوة السادة بدون سكر', pinned: true });
    expect(patched.status).toBe(200);
    expect(patched.body.memory.pinned).toBe(true);

    const pending = await ag.get('/api/memories?status=pending');
    expect(pending.body.memories).toHaveLength(0);
    const approve = await ag.patch(`/api/memories/${id}`).send({ status: 'pending' });
    expect(approve.body.memory.status).toBe('pending');
    expect((await ag.get('/api/memories?status=pending')).body.memories).toHaveLength(1);

    const removed = await ag.delete(`/api/memories/${id}`);
    expect(removed.status).toBe(200);
    expect((await ag.get('/api/memories')).body.memories).toHaveLength(0);
  });

  it('validates input and returns 404 for unknown ids', async () => {
    const ag = agent();
    await registerUser(ag);
    expect((await ag.post('/api/memories').send({ content: 'x' })).status).toBe(400);
    expect((await ag.patch('/api/memories/does-not-exist').send({ pinned: true })).status).toBe(404);
    expect((await ag.delete('/api/memories/does-not-exist')).status).toBe(404);
  });

  it('keeps memories private between users', async () => {
    const a = agent();
    const b = agent();
    await registerUser(a, { email: 'a@test.local' });
    await registerUser(b, { email: 'b@test.local' });

    const created = await a.post('/api/memories').send({ content: 'سر صغير' });
    const id = created.body.memory.id;

    expect((await b.get('/api/memories')).body.memories).toHaveLength(0);
    expect((await b.patch(`/api/memories/${id}`).send({ content: 'تغيير' })).status).toBe(404);
    expect((await b.delete(`/api/memories/${id}`)).status).toBe(404);
  });
});
