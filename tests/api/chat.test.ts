import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { DateTime } from 'luxon';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ANDROID_CAPS, WEB_CAPS, agent, registerUser } from './helpers.js';

interface MockReply {
  status?: number;
  body: unknown;
}

function startMockProvider(handler: (callNumber: number, body: Record<string, unknown>) => MockReply) {
  const requests: Array<{ headers: http.IncomingHttpHeaders; body: Record<string, unknown> }> = [];
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
    });
    req.on('end', () => {
      const body = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
      requests.push({ headers: req.headers, body });
      const reply = handler(requests.length, body);
      res.writeHead(reply.status ?? 200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(reply.body));
    });
  });
  return new Promise<{ url: string; close: () => void; requests: typeof requests }>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo;
      resolve({ url: `http://127.0.0.1:${port}/v1`, close: () => server.close(), requests });
    });
  });
}

function toolCall(id: string, name: string, args: Record<string, unknown>) {
  return { id, type: 'function', function: { name, arguments: JSON.stringify(args) } };
}

describe('chat — offline engine', () => {
  it('answers a greeting in Palestinian Arabic and persists the exchange', async () => {
    const ag = agent();
    await registerUser(ag);
    const res = await ag.post('/api/chat').send({ message: 'مرحبا كيفك', mode: 'text', capabilities: WEB_CAPS });
    expect(res.status).toBe(200);
    expect(res.body.reply.offline).toBe(true);
    expect(res.body.assistantMessage.content).toMatch(/كيفك|أخبارك|وضعك/);
    expect(res.body.saved).toBe(true);

    const detail = await ag.get(`/api/conversations/${res.body.conversationId}`);
    expect(detail.body.messages).toHaveLength(2);
    expect(detail.body.messages[0].role).toBe('user');
    expect(detail.body.messages[1].role).toBe('assistant');
    expect(detail.body.conversation.title).toContain('مرحبا');
  });

  it('creates a reminder only after the save succeeds', async () => {
    const ag = agent();
    await registerUser(ag);
    const res = await ag.post('/api/chat').send({
      message: 'ذكرني بكرا الساعة ٩ الصبح أشرب دوا',
      mode: 'voice',
      capabilities: WEB_CAPS,
    });
    expect(res.status).toBe(200);
    const meta = res.body.assistantMessage.meta;
    expect(meta.toolResults).toHaveLength(1);
    expect(meta.toolResults[0].tool).toBe('create_reminder');
    expect(meta.toolResults[0].ok).toBe(true);
    expect(res.body.assistantMessage.content).toContain('أشرب دوا');

    const list = await ag.get('/api/reminders?status=pending');
    expect(list.body.reminders).toHaveLength(1);
    expect(list.body.reminders[0].title).toBe('أشرب دوا');
    expect(list.body.reminders[0].source).toBe('voice');
    expect(list.body.reminders[0].dueAt).toBeGreaterThan(Date.now());
  });

  it('asks for the missing time and then saves the reminder', async () => {
    const ag = agent();
    await registerUser(ag);
    const first = await ag.post('/api/chat').send({ message: 'ذكرني أرجع أكلم المحامي', capabilities: WEB_CAPS });
    expect(first.body.assistantMessage.content).toMatch(/ساعة|إمتى/);
    expect((await ag.get('/api/reminders')).body.reminders).toHaveLength(0);

    const second = await ag.post('/api/chat').send({
      conversationId: first.body.conversationId,
      message: 'الساعة ٨ المسا',
      capabilities: WEB_CAPS,
    });
    expect(second.body.assistantMessage.meta.toolResults[0].tool).toBe('create_reminder');
    const list = await ag.get('/api/reminders?status=pending');
    expect(list.body.reminders).toHaveLength(1);
    expect(list.body.reminders[0].title).toBe('أرجع أكلم المحامي');
  });

  it('refuses a reminder in the past', async () => {
    const ag = agent();
    await registerUser(ag);
    const res = await ag.post('/api/chat').send({ message: 'ذكرني مبارح الساعة ٩ أروح عالدكتور', capabilities: WEB_CAPS });
    expect(res.body.assistantMessage.content).toMatch(/راح|خلص/);
    expect((await ag.get('/api/reminders')).body.reminders).toHaveLength(0);
  });

  it('lists, completes and deletes reminders by title', async () => {
    const ag = agent();
    await registerUser(ag);
    await ag.post('/api/chat').send({ message: 'ذكرني بعد ١٠ دقايق أطل على أمي', capabilities: WEB_CAPS });
    await ag.post('/api/chat').send({ message: 'ذكرني بكرا الساعة ١٠ الصبح اجتماع', capabilities: WEB_CAPS });

    const list = await ag.post('/api/chat').send({ message: 'شو عندي تذكيرات', capabilities: WEB_CAPS });
    expect(list.body.assistantMessage.content).toContain('أطل على أمي');
    expect(list.body.assistantMessage.content).toContain('اجتماع');

    const done = await ag.post('/api/chat').send({
      conversationId: list.body.conversationId,
      message: 'خلصت تذكير أطل على أمي',
      capabilities: WEB_CAPS,
    });
    expect(done.body.assistantMessage.meta.toolResults[0].tool).toBe('complete_reminder');
    expect((await ag.get('/api/reminders?status=pending')).body.reminders).toHaveLength(1);

    const deleted = await ag.post('/api/chat').send({
      conversationId: list.body.conversationId,
      message: 'الغي تذكير اجتماع',
      capabilities: WEB_CAPS,
    });
    expect(deleted.body.assistantMessage.meta.toolResults[0].tool).toBe('delete_reminder');
    expect((await ag.get('/api/reminders?status=pending')).body.reminders).toHaveLength(0);
    // The completed reminder is kept in the archive.
    expect((await ag.get('/api/reminders?status=done')).body.reminders).toHaveLength(1);
  });

  it('saves an explicit memory and recalls it later', async () => {
    const ag = agent();
    await registerUser(ag);
    const saved = await ag.post('/api/chat').send({ message: 'تذكر إني بحب القهوة السادة', capabilities: WEB_CAPS });
    expect(saved.body.assistantMessage.meta.toolResults[0].tool).toBe('save_memory');
    expect(saved.body.assistantMessage.content).toContain('القهوة السادة');

    const recall = await ag.post('/api/chat').send({
      conversationId: saved.body.conversationId,
      message: 'شو بتتذكر عني',
      capabilities: WEB_CAPS,
    });
    expect(recall.body.assistantMessage.content).toContain('القهوة السادة');

    const forgotten = await ag.post('/api/chat').send({
      conversationId: saved.body.conversationId,
      message: 'انسى القهوة السادة',
      capabilities: WEB_CAPS,
    });
    expect(forgotten.body.assistantMessage.meta.toolResults[0].tool).toBe('delete_memory');
    expect((await ag.get('/api/memories')).body.memories).toHaveLength(0);
  });

  it('never stores sensitive information without explicit approval', async () => {
    const ag = agent();
    await registerUser(ag);
    const proposed = await ag.post('/api/chat').send({ message: 'تذكر إني مريض سكري', capabilities: WEB_CAPS });
    const proposal = proposed.body.assistantMessage.meta.memoryProposal;
    expect(proposal).toBeTruthy();
    expect(proposal.sensitive).toBe(true);
    expect(proposed.body.assistantMessage.content).toMatch(/حساسة|شخصي/);
    // Nothing is approved yet.
    expect((await ag.get('/api/memories?status=approved')).body.memories).toHaveLength(0);
    expect((await ag.get('/api/memories?status=pending')).body.memories).toHaveLength(1);

    const approved = await ag.post('/api/chat').send({
      conversationId: proposed.body.conversationId,
      message: 'نعم',
      capabilities: WEB_CAPS,
    });
    expect(approved.body.assistantMessage.meta.toolResults[0].tool).toBe('approve_memory');
    const list = await ag.get('/api/memories?status=approved');
    expect(list.body.memories).toHaveLength(1);
    expect(list.body.memories[0].sensitive).toBe(true);
  });

  it('only proposes inferred facts and honours a refusal', async () => {
    const ag = agent();
    await registerUser(ag);
    const proposed = await ag.post('/api/chat').send({ message: 'أنا ساكن في رام الله', capabilities: WEB_CAPS });
    expect(proposed.body.assistantMessage.meta.memoryProposal.content).toBe('ساكن في رام الله');
    expect((await ag.get('/api/memories?status=approved')).body.memories).toHaveLength(0);

    const rejected = await ag.post('/api/chat').send({
      conversationId: proposed.body.conversationId,
      message: 'لا',
      capabilities: WEB_CAPS,
    });
    expect(rejected.body.assistantMessage.content).toMatch(/ما حفظت|بنساها/);
    expect((await ag.get('/api/memories?status=pending')).body.memories).toHaveLength(0);
    expect((await ag.get('/api/memories?status=rejected')).body.memories).toHaveLength(1);
    expect((await ag.get('/api/memories?status=approved')).body.memories).toHaveLength(0);
  });

  it('gates device actions by the reported capabilities', async () => {
    const ag = agent();
    await registerUser(ag);

    const web = await ag.post('/api/chat').send({ message: 'شغل الكشاف', capabilities: WEB_CAPS });
    expect(web.body.assistantMessage.meta.actions).toEqual([]);
    expect(web.body.assistantMessage.content).toMatch(/Android|الموبايل/);

    const android = await ag.post('/api/chat').send({ message: 'شغل الكشاف', capabilities: ANDROID_CAPS });
    expect(android.body.assistantMessage.meta.actions).toEqual([{ type: 'flashlight', on: true }]);

    const alarm = await ag.post('/api/chat').send({ message: 'حطلي منبه الساعة ٧ الصبح', capabilities: ANDROID_CAPS });
    expect(alarm.body.assistantMessage.meta.actions[0]).toMatchObject({ type: 'alarm', hour: 7, minute: 0 });

    const open = await ag.post('/api/chat').send({ message: 'افتح واتساب', capabilities: ANDROID_CAPS });
    expect(open.body.assistantMessage.meta.actions[0]).toMatchObject({ type: 'open_app', name: 'واتساب' });
    const openWeb = await ag.post('/api/chat').send({ message: 'افتح واتساب', capabilities: WEB_CAPS });
    expect(openWeb.body.assistantMessage.meta.actions).toEqual([]);
  });

  it('answers time, date and arithmetic questions', async () => {
    const ag = agent();
    await registerUser(ag);
    const time = await ag.post('/api/chat').send({ message: 'كم الساعة هسا', capabilities: WEB_CAPS });
    expect(time.body.assistantMessage.content).toMatch(/الساعة|الوقت/);
    expect(time.body.assistantMessage.content).toMatch(/الصبح|الظهر|بعد الظهر|المسا|بالليل|قبل الظهر/);
    const math = await ag.post('/api/chat').send({ message: 'كم ٣ ضرب ٥', capabilities: WEB_CAPS });
    expect(math.body.assistantMessage.content).toContain('١٥');
    const date = await ag.post('/api/chat').send({ message: 'شو التاريخ اليوم', capabilities: WEB_CAPS });
    // The answer names the weekday and the Levantine month.
    expect(date.body.assistantMessage.content).toMatch(
      /كانون|شباط|آذار|نيسان|أيار|حزيران|تموز|آب|أيلول|تشرين/,
    );
    expect(date.body.assistantMessage.content).toMatch(/[٠-٩]{4}/);
  });

  it('customises the assistant through conversation', async () => {
    const ag = agent();
    await registerUser(ag);
    await ag.post('/api/chat').send({ message: 'غير اسمك ل زيد', capabilities: WEB_CAPS });
    expect((await ag.get('/api/settings')).body.settings.assistantName).toBe('زيد');

    await ag.post('/api/chat').send({ message: 'اسمي رامي', capabilities: WEB_CAPS });
    expect((await ag.get('/api/auth/me')).body.user.name).toBe('رامي');
  });

  it('scrubs the retired product name from stored messages and replies', async () => {
    const ag = agent();
    await registerUser(ag);
    const retired = String.fromCharCode(78, 73, 75, 79);
    const res = await ag.post('/api/chat').send({ message: `مرحبا يا ${retired}`, capabilities: WEB_CAPS });
    expect(res.body.userMessage.content).not.toContain(retired);
    expect(res.body.userMessage.content).toContain('CYRUS');
    const detail = await ag.get(`/api/conversations/${res.body.conversationId}`);
    expect(JSON.stringify(detail.body)).not.toContain(retired);
  });

  it('does not persist messages when history saving is off', async () => {
    const ag = agent();
    await registerUser(ag);
    await ag.patch('/api/settings').send({ privacy: { saveHistory: false } });
    // The welcome conversation created at registration stays as it was.
    const before = (await ag.get('/api/conversations')).body.conversations;
    expect(before).toHaveLength(1);

    const res = await ag.post('/api/chat').send({ message: 'مرحبا', capabilities: WEB_CAPS });
    expect(res.body.saved).toBe(false);
    const after = (await ag.get('/api/conversations')).body.conversations;
    expect(after).toHaveLength(1);
    const detail = await ag.get(`/api/conversations/${after[0].id}`);
    expect(detail.body.messages).toHaveLength(1);
    expect(detail.body.messages[0].role).toBe('assistant');
  });

  it('validates the request', async () => {
    const ag = agent();
    await registerUser(ag);
    expect((await ag.post('/api/chat').send({ message: '   ' })).status).toBe(400);
    const anon = await agent().post('/api/chat').send({ message: 'مرحبا' });
    expect(anon.status).toBe(401);
  });
});

describe('chat — OpenAI-compatible provider with tools', () => {
  let mock: Awaited<ReturnType<typeof startMockProvider>>;

  beforeAll(async () => {
    const tomorrow9 = DateTime.now()
      .setZone('Asia/Gaza')
      .plus({ days: 1 })
      .set({ hour: 9, minute: 0, second: 0, millisecond: 0 })
      .toFormat("yyyy-LL-dd'T'HH:mm:ss");

    mock = await startMockProvider((callNumber) => {
      if (callNumber === 1) {
        return {
          body: {
            choices: [
              {
                message: {
                  role: 'assistant',
                  content: null,
                  tool_calls: [toolCall('call-1', 'create_reminder', { title: 'أشرب دوا', due_at: tomorrow9 })],
                },
              },
            ],
          },
        };
      }
      return { body: { choices: [{ message: { role: 'assistant', content: 'تمام، حطيتلك التذكير.' } }] } };
    });
  });

  afterAll(() => mock.close());

  it('runs the tool loop, saves the reminder and replies with the model text', async () => {
    const ag = agent();
    await registerUser(ag);
    const configured = await ag.patch('/api/settings').send({
      ai: { mode: 'openai', baseUrl: mock.url, apiKey: 'test-key' },
    });
    expect(configured.body.settings.ai.hasApiKey).toBe(true);

    const res = await ag.post('/api/chat').send({
      message: 'ذكرني بكرا الساعة ٩ أشرب دوا',
      capabilities: WEB_CAPS,
    });
    expect(res.status).toBe(200);
    expect(res.body.reply.offline).toBe(false);
    expect(res.body.reply.provider).toBe('openai');
    expect(res.body.assistantMessage.content).toBe('تمام، حطيتلك التذكير.');
    expect(res.body.assistantMessage.meta.toolResults[0]).toMatchObject({ tool: 'create_reminder', ok: true });

    const list = await ag.get('/api/reminders?status=pending');
    expect(list.body.reminders).toHaveLength(1);
    expect(list.body.reminders[0].title).toBe('أشرب دوا');

    // The first call offered the tools; the second carried the tool result.
    expect(mock.requests).toHaveLength(2);
    expect(mock.requests[0].headers.authorization).toBe('Bearer test-key');
    const tools = mock.requests[0].body.tools as Array<{ function: { name: string } }>;
    expect(tools.map((t) => t.function.name)).toContain('create_reminder');
    const secondMessages = mock.requests[1].body.messages as Array<{ role: string; content?: string }>;
    const toolMessage = secondMessages.find((m) => m.role === 'tool');
    expect(toolMessage?.content).toContain('"ok":true');
    const system = secondMessages.find((m) => m.role === 'system');
    expect(system?.content).toContain('اللهجة الفلسطينية');
  });
});

describe('chat — provider failure', () => {
  let mock: Awaited<ReturnType<typeof startMockProvider>>;

  beforeAll(async () => {
    mock = await startMockProvider(() => ({ status: 500, body: { error: 'boom' } }));
  });

  afterAll(() => mock.close());

  it('falls back to the offline engine and says so', async () => {
    const ag = agent();
    await registerUser(ag);
    await ag.patch('/api/settings').send({ ai: { mode: 'openai', baseUrl: mock.url } });

    const res = await ag.post('/api/chat').send({ message: 'مرحبا كيفك', capabilities: WEB_CAPS });
    expect(res.status).toBe(200);
    expect(res.body.reply.offline).toBe(true);
    expect(res.body.reply.fallbackFrom).toBeTruthy();
    expect(res.body.assistantMessage.content.length).toBeGreaterThan(0);
  });
});
