import { describe, expect, it } from 'vitest';
import { checkDueReminders } from '../../server/services/scheduler.js';
import { agent, registerUser } from './helpers.js';

describe('reminders', () => {
  it('supports the full CRUD flow', async () => {
    const ag = agent();
    await registerUser(ag);
    const dueAt = Date.now() + 60 * 60 * 1000;

    const created = await ag.post('/api/reminders').send({ title: 'أطل على أمي', dueAt, note: 'خذ خبز' });
    expect(created.status).toBe(201);
    expect(created.body.reminder.status).toBe('pending');
    const id = created.body.reminder.id;

    const list = await ag.get('/api/reminders?status=pending');
    expect(list.body.reminders).toHaveLength(1);

    const patched = await ag.patch(`/api/reminders/${id}`).send({ title: 'أطل على أمي وأختي', dueAt: dueAt + 60_000 });
    expect(patched.status).toBe(200);
    expect(patched.body.reminder.title).toBe('أطل على أمي وأختي');

    const done = await ag.patch(`/api/reminders/${id}`).send({ status: 'done' });
    expect(done.body.reminder.status).toBe('done');
    expect((await ag.get('/api/reminders?status=pending')).body.reminders).toHaveLength(0);
    expect((await ag.get('/api/reminders?status=done')).body.reminders).toHaveLength(1);

    expect((await ag.delete(`/api/reminders/${id}`)).status).toBe(200);
    expect((await ag.get('/api/reminders')).body.reminders).toHaveLength(0);
  });

  it('accepts an ISO local date-time and rejects the past', async () => {
    const ag = agent();
    await registerUser(ag);

    const iso = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
    const ok = await ag.post('/api/reminders').send({ title: 'شرب دوا', dueAt: iso });
    expect(ok.status).toBe(201);

    const past = await ag.post('/api/reminders').send({ title: 'شي راح', dueAt: Date.now() - 600_000 });
    expect(past.status).toBe(400);
    expect(past.body.error).toBe('past_due_at');

    const garbage = await ag.post('/api/reminders').send({ title: 'شي', dueAt: 'not-a-date' });
    expect(garbage.status).toBe(400);
    expect((await ag.post('/api/reminders').send({ title: '   ', dueAt: Date.now() + 1000 })).status).toBe(400);
  });

  it('parses natural-language reminder text', async () => {
    const ag = agent();
    await registerUser(ag);

    const parsed = await ag.post('/api/reminders/parse').send({ text: 'ذكرني بكرا الساعة ٩ الصبح أشرب دوا' });
    expect(parsed.status).toBe(200);
    expect(parsed.body.isReminderRequest).toBe(true);
    expect(parsed.body.title).toBe('أشرب دوا');
    expect(typeof parsed.body.dueAt).toBe('number');
    expect(parsed.body.dueAt).toBeGreaterThan(Date.now());
    expect(parsed.body.formatted).toContain('بكرا');

    const none = await ag.post('/api/reminders/parse').send({ text: 'كيفك' });
    expect(none.body.dueAt).toBeNull();
    expect(none.body.isReminderRequest).toBe(false);
  });

  it('rolls repeating reminders forward when completed', async () => {
    const ag = agent();
    await registerUser(ag);
    const dueAt = Date.now() + 60 * 60 * 1000;
    const created = await ag.post('/api/reminders').send({ title: 'تمارين', dueAt, repeat: 'daily' });
    const id = created.body.reminder.id;

    const done = await ag.patch(`/api/reminders/${id}`).send({ status: 'done' });
    expect(done.status).toBe(200);
    expect(done.body.advanced).toBe(true);
    expect(done.body.reminder.status).toBe('pending');
    expect(done.body.reminder.dueAt).toBeGreaterThan(dueAt);
  });

  it('announces due reminders once and exposes them as unseen', async () => {
    const ag = agent();
    await registerUser(ag);
    // Insert a reminder that is already due through the natural-language path
    // is not possible (the API rejects the past), so create it in the future
    // and travel forward by calling the scheduler with a later timestamp.
    const dueAt = Date.now() + 60_000;
    const created = await ag.post('/api/reminders').send({ title: 'اتصال', dueAt });
    const id = created.body.reminder.id;

    expect(checkDueReminders(dueAt - 1000)).toBe(0);
    expect(checkDueReminders(dueAt + 1000)).toBe(1);
    // A second pass must not announce it again.
    expect(checkDueReminders(dueAt + 2000)).toBe(0);

    const unseen = await ag.get('/api/reminders?unseen=1');
    expect(unseen.body.reminders.map((r: { id: string }) => r.id)).toContain(id);

    const ack = await ag.post('/api/reminders/ack').send({ ids: [id] });
    expect(ack.body.updated).toBe(1);
    expect((await ag.get('/api/reminders?unseen=1')).body.reminders).toHaveLength(0);
  });

  it('keeps reminders private between users', async () => {
    const a = agent();
    const b = agent();
    await registerUser(a, { email: 'ra@test.local' });
    await registerUser(b, { email: 'rb@test.local' });
    const created = await a.post('/api/reminders').send({ title: 'خاص', dueAt: Date.now() + 60_000 });
    const id = created.body.reminder.id;
    expect((await b.get('/api/reminders')).body.reminders).toHaveLength(0);
    expect((await b.patch(`/api/reminders/${id}`).send({ status: 'done' })).status).toBe(404);
    expect((await b.delete(`/api/reminders/${id}`)).status).toBe(404);
  });
});
