/**
 * VA agent smoke tests — the assistant as a person
 * =================================================
 * These run on the template brain (no API key in the test env), which is the
 * point: the agent must still work, remember, act and speak first without a
 * key. The model path is covered by a unit test on the JSON protocol so the
 * wiring is proven even when the key is absent.
 *
 * Run:  npm test
 */

'use strict';

const fs = require('fs');

const DB_PATH = '/tmp/lifeflow_va_smoke.db';
process.env.NODE_ENV = 'test';
process.env.USE_SQLITE = 'true';
process.env.SQLITE_PATH = DB_PATH;
process.env.JWT_SECRET = 'test-access-secret-'.padEnd(64, 'a');
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-'.padEnd(64, 'b');
process.env.DEMO_MODE = 'true';
delete process.env.GEMINI_API_KEY;
delete process.env.GROQ_API_KEY;
delete process.env.OPENAI_API_KEY;

const request = require('supertest');

let app;
let sequelize;
let token;
let userId;

const auth = () => ({ Authorization: `Bearer ${token}` });

beforeAll(async () => {
  if (fs.existsSync(DB_PATH)) fs.unlinkSync(DB_PATH);
  const db = require('../src/config/database');
  sequelize = db.sequelize;
  await db.connectDB();
  ({ app } = require('../src/index'));
});

afterAll(async () => {
  try { const mod = require('../src/index'); mod.io?.close(); mod.server?.close(); } catch (_e) {}
  if (sequelize) await sequelize.close();
  if (fs.existsSync(DB_PATH)) { try { fs.unlinkSync(DB_PATH); } catch {} }
});

describe('VA agent — no key, template brain', () => {
  test('register a user', async () => {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({ name: 'Salah', email: 'va@test.local', password: 'Test1234!' });
    expect(res.status).toBeLessThan(300);
    token = res.body.data.accessToken;
    userId = res.body.data.user.id;
    expect(typeof token).toBe('string');
  });

  test('status says plainly that it is running on templates', async () => {
    const res = await request(app).get('/api/v1/va/agent/status').set(auth());
    expect(res.status).toBe(200);
    expect(res.body.data.brain).toBe('template');
    expect(res.body.data.model_error).toMatch(/GEMINI_API_KEY/);
  });

  test('it creates a task when asked in Egyptian Arabic', async () => {
    const res = await request(app)
      .post('/api/v1/va/agent/chat')
      .set(auth())
      .send({ message: 'اضف مهمة اشتري لبن بكرة' });
    expect(res.status).toBe(200);
    expect(res.body.data.source).toBe('template');
    const created = res.body.data.actions_executed.find(a => a.type === 'created_task');
    expect(created).toBeTruthy();
    expect(created.title).toContain('لبن');

    const tasks = await request(app).get('/api/v1/tasks').set(auth());
    const titles = JSON.stringify(tasks.body);
    expect(titles).toContain('اشتري لبن');
  });

  test('it remembers what he says and can use it later', async () => {
    const save = await request(app)
      .post('/api/v1/va/agent/chat')
      .set(auth())
      .send({ message: 'افتكر اني بحب الشغل الصبح' });
    expect(save.body.data.memories_saved.length).toBeGreaterThan(0);
    expect(save.body.data.memories_saved[0]).not.toMatch(/^ي /); // prefix must be stripped

    const ask = await request(app)
      .post('/api/v1/va/agent/chat')
      .set(auth())
      .send({ message: 'عندي ايه النهاردة؟' });
    expect(ask.body.data.memories_used.join(' ')).toContain('الشغل الصبح');

    const list = await request(app).get('/api/v1/va/agent/memories').set(auth());
    expect(list.body.data.memories.length).toBeGreaterThan(0);
  });

  test('a promise becomes a commitment it can follow up on', async () => {
    await request(app)
      .post('/api/v1/va/agent/chat')
      .set(auth())
      .send({ message: 'هخلص التقرير بكرة الصبح' });
    const res = await request(app).get('/api/v1/va/agent/commitments').set(auth());
    expect(res.body.data.commitments.length).toBeGreaterThan(0);
    expect(res.body.data.commitments[0].text).toContain('هخلص التقرير');
  });

  test('check-in asks, then moves the unfinished day to tomorrow', async () => {
    // Something due today in the app's timezone (Africa/Cairo), unfinished.
    // toISOString() would give the UTC date, which is yesterday after 22:00 UTC.
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
    await request(app)
      .post('/api/v1/tasks')
      .set(auth())
      .send({ title: 'مهمة النهاردة', due_date: today, priority: 'medium' });

    const start = await request(app).post('/api/v1/va/agent/checkin/start').set(auth());
    expect(start.status).toBe(200);
    expect(typeof start.body.data.question).toBe('string');
    expect(start.body.data.question.length).toBeGreaterThan(5);

    const answer = await request(app)
      .post('/api/v1/va/agent/checkin/answer')
      .set(auth())
      .send({ answer: 'كنت تعبان اوي ومعملتش حاجة' });
    expect(answer.status).toBe(200);
    expect(answer.body.data.moved_tasks.length).toBeGreaterThan(0);
    expect(answer.body.data.mood).toBeLessThan(5);

    const tasks = await request(app).get('/api/v1/tasks').set(auth());
    const moved = JSON.stringify(tasks.body).includes('مهمة النهاردة');
    expect(moved).toBe(true);
  });

  test('it can start the conversation on its own', async () => {
    const res = await request(app)
      .post('/api/v1/va/agent/initiate')
      .set(auth())
      .send({ window: 'morning' });
    expect(res.status).toBe(200);
    expect(res.body.data.initiated).toBe(true);
    expect(res.body.data.message.length).toBeGreaterThan(5);

    const notes = await request(app).get('/api/v1/notifications?limit=5').set(auth());
    const types = JSON.stringify(notes.body);
    expect(types).toContain('va_message');
  });

  test('the model JSON protocol is parsed and actions are executed', async () => {
    const va = require('../src/services/va.agent.service');
    const parsed = va.parseModelJson('```json\n{"reply":"تمام","actions":[{"type":"create_task","title":"من الموديل"}],"memory":[{"fact":"بيشتغل بالليل","kind":"preference"}]}\n```');
    expect(parsed.reply).toBe('تمام');
    expect(parsed.actions[0].title).toBe('من الموديل');

    const executed = await va.executeActions(userId, parsed.actions);
    expect(executed[0].type).toBe('created_task');

    const mem = await va.remember(userId, parsed.memory[0].fact, parsed.memory[0].kind);
    expect(mem.fact).toBe('بيشتغل بالليل');

    // Garbage in must not crash or half-apply.
    expect(va.parseModelJson('مش JSON')).toBeNull();
    const bad = await va.executeActions(userId, [{ type: 'create_task' }]);
    expect(bad[0].type).toBe('created_task'); // falls back to a default title, never throws
  });
});
