import { describe, expect, it } from 'vitest';
import { agent, registerUser } from './helpers.js';

describe('conversations', () => {
  it('supports list, create, read, rename and delete', async () => {
    const ag = agent();
    await registerUser(ag);

    // Registration leaves a welcome conversation behind.
    const initial = await ag.get('/api/conversations');
    expect(initial.body.conversations).toHaveLength(1);

    const created = await ag.post('/api/conversations').send({ title: 'محادثة تجريبية' });
    expect(created.status).toBe(201);
    const id = created.body.conversation.id;

    const list = await ag.get('/api/conversations');
    expect(list.body.conversations).toHaveLength(2);

    const detail = await ag.get(`/api/conversations/${id}`);
    expect(detail.status).toBe(200);
    expect(detail.body.messages).toEqual([]);

    const renamed = await ag.patch(`/api/conversations/${id}`).send({ title: 'عنوان جديد' });
    expect(renamed.body.conversation.title).toBe('عنوان جديد');
    expect(renamed.body.conversation.titleCustom).toBe(true);

    const search = await ag.get('/api/conversations?q=جديد');
    expect(search.body.conversations).toHaveLength(1);

    expect((await ag.delete(`/api/conversations/${id}`)).status).toBe(200);
    expect((await ag.get(`/api/conversations/${id}`)).status).toBe(404);
    expect((await ag.get('/api/conversations')).body.conversations).toHaveLength(1);
  });

  it('validates and isolates', async () => {
    const a = agent();
    const b = agent();
    await registerUser(a, { email: 'ca@test.local' });
    await registerUser(b, { email: 'cb@test.local' });
    const created = await a.post('/api/conversations').send({});
    const id = created.body.conversation.id;

    expect((await a.patch(`/api/conversations/${id}`).send({ title: '' })).status).toBe(400);
    expect((await b.get(`/api/conversations/${id}`)).status).toBe(404);
    expect((await b.delete(`/api/conversations/${id}`)).status).toBe(404);
  });
});
