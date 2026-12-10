/**
 * Smoke tests — real behaviour against the real HTTP surface
 * ==========================================================
 * These replace the old "phase" scripts as the thing `npm test` runs. They boot
 * the Express app (no listeners, no cron) against a throwaway SQLite file and
 * assert responses, not source code.
 *
 * Run:  npm test
 */

'use strict';

// ── Environment must be set before anything requires the app ───────────────
const fs = require('fs');

const DB_PATH = '/tmp/lifeflow_smoke.db';
process.env.NODE_ENV = 'test';
process.env.USE_SQLITE = 'true';
process.env.SQLITE_PATH = DB_PATH;
process.env.JWT_SECRET = 'test-access-secret-'.padEnd(64, 'a');
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-'.padEnd(64, 'b');
process.env.PAYMOB_HMAC_SECRET = '';       // not configured → callbacks must fail closed
process.env.STRIPE_WEBHOOK_SECRET = '';    // same
process.env.DEMO_MODE = 'true';

const request = require('supertest');
const jwt = require('jsonwebtoken');

let app;
let sequelize;
let token;
let userId;
let taskId;
let habitId;

const auth = () => ({ Authorization: `Bearer ${token}` });

beforeAll(async () => {
  if (fs.existsSync(DB_PATH)) fs.unlinkSync(DB_PATH);
  const db = require('../src/config/database');
  sequelize = db.sequelize;
  await db.connectDB();
  ({ app } = require('../src/index'));
});

afterAll(async () => {
  // Close what the app keeps open so jest can exit on its own.
  try { const mod = require('../src/index'); mod.io?.close(); mod.server?.close(); } catch (_e) {}
  if (sequelize) await sequelize.close();
  if (fs.existsSync(DB_PATH)) { try { fs.unlinkSync(DB_PATH); } catch {} }
});

// ─── Auth ───────────────────────────────────────────────────────────────────
describe('auth', () => {
  test('register returns a token', async () => {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({ name: 'Salah', email: 'smoke@test.local', password: 'Test1234!' });
    expect(res.status).toBeLessThan(300);
    expect(res.body.success).toBe(true);
    expect(typeof res.body.data.accessToken).toBe('string');
    token = res.body.data.accessToken;
    userId = res.body.data.user.id;
  });

  test('me works with the token', async () => {
    const res = await request(app).get('/api/v1/auth/me').set(auth());
    expect(res.status).toBe(200);
    expect(res.body.data.email).toBe('smoke@test.local');
  });

  test('me without a token is rejected', async () => {
    const res = await request(app).get('/api/v1/auth/me');
    expect(res.status).toBe(401);
  });

  test('a token signed with the old hardcoded secret is rejected', async () => {
    const forged = jwt.sign({ id: userId }, 'lifeflow_secret', { expiresIn: '1h' });
    const res = await request(app).get('/api/v1/auth/me').set({ Authorization: `Bearer ${forged}` });
    expect(res.status).toBe(401);
  });
});

// ─── Tasks ──────────────────────────────────────────────────────────────────
describe('tasks', () => {
  test('creates a task whose title has an apostrophe', async () => {
    const res = await request(app)
      .post('/api/v1/tasks')
      .set(auth())
      .send({ title: "Don't forget the keys", priority: 'high' });
    expect(res.status).toBe(201);
    taskId = res.body.data.id;
    expect(res.body.data.title).toBe("Don't forget the keys");
  });

  test('lists the task', async () => {
    const res = await request(app).get('/api/v1/tasks').set(auth());
    expect(res.status).toBe(200);
    const titles = res.body.data.tasks.map(t => t.title);
    expect(titles).toContain("Don't forget the keys");
  });

  test('completes the task', async () => {
    const res = await request(app).patch(`/api/v1/tasks/${taskId}/complete`).set(auth()).send({});
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('completed');
  });

  test('search finds the task', async () => {
    const res = await request(app).get('/api/v1/search?q=keys').set(auth());
    expect(res.status).toBe(200);
    expect(res.body.data.results.some(r => r.title === "Don't forget the keys")).toBe(true);
  });
});

// ─── Habits ─────────────────────────────────────────────────────────────────
describe('habits', () => {
  test('keeps the reminder times it was created with', async () => {
    const res = await request(app)
      .post('/api/v1/habits')
      .set(auth())
      .send({ name: 'قراءة', frequency: 'daily', reminder_times: ['08:00', '21:00'] });
    expect(res.status).toBe(201);
    habitId = res.body.data.id;
    expect(res.body.data.reminder_times).toEqual(['08:00', '21:00']);
  });

  test('first check-in reports day 1, not day 2', async () => {
    const res = await request(app).post(`/api/v1/habits/${habitId}/check-in`).set(auth()).send({});
    expect(res.status).toBe(200);
    expect(res.body.data.habit.current_streak).toBe(1);
    expect(res.body.message).not.toContain('اليوم 2');
  });
});

// ─── Mood ───────────────────────────────────────────────────────────────────
describe('mood', () => {
  test('logs a mood entry', async () => {
    const res = await request(app).post('/api/v1/mood').set(auth())
      .send({ mood_score: 8, emotions: ['سعيد'], note: 'يوم كويس' });
    expect(res.status).toBe(201);
  });
});

// ─── Goals (the screen that was completely dead) ────────────────────────────
describe('goals', () => {
  let goalId;

  test('creates a goal', async () => {
    const res = await request(app)
      .post('/api/v1/goals')
      .set(auth())
      .send({ title: 'اتعلم البرمجة', category: 'learning', target_date: '2027-03-01', linked_task_ids: [] });
    expect(res.status).toBe(201);
    expect(res.body.data.title).toBe('اتعلم البرمجة');
    goalId = res.body.data.id;
  });

  test('lists the goal', async () => {
    const res = await request(app).get('/api/v1/goals').set(auth());
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.data.map(g => g.id)).toContain(goalId);
  });

  test('reads one goal', async () => {
    const res = await request(app).get(`/api/v1/goals/${goalId}`).set(auth());
    expect(res.status).toBe(200);
    expect(res.body.data.id).toBe(goalId);
  });

  test('updates a goal', async () => {
    const res = await request(app).put(`/api/v1/goals/${goalId}`).set(auth())
      .send({ title: 'اتعلم البرمجة والتصميم' });
    expect(res.status).toBe(200);
    expect(res.body.data.title).toBe('اتعلم البرمجة والتصميم');
  });

  test('updates progress', async () => {
    const res = await request(app).patch(`/api/v1/goals/${goalId}/progress`).set(auth())
      .send({ progress: 40 });
    expect(res.status).toBe(200);
    expect(res.body.data.progress).toBe(40);
  });

  test('the legacy /adaptive/goals surface returns the same goal', async () => {
    const res = await request(app).get('/api/v1/adaptive/goals').set(auth());
    expect(res.status).toBe(200);
    expect(res.body.data.goals.map(g => g.id)).toContain(goalId);
    expect(JSON.stringify(res.body)).not.toContain('خدمة الأهداف غير متاحة');
  });

  test('the legacy /adaptive/goals surface can create too', async () => {
    const res = await request(app).post('/api/v1/adaptive/goals').set(auth())
      .send({ title: 'هدف تاني' });
    expect(res.status).toBe(201);
    expect(res.body.data.title).toBe('هدف تاني');
  });

  test('deletes a goal', async () => {
    const res = await request(app).delete(`/api/v1/goals/${goalId}`).set(auth());
    expect(res.status).toBe(200);
    const after = await request(app).get('/api/v1/goals').set(auth());
    expect(after.body.data.map(g => g.id)).not.toContain(goalId);
  });
});

// ─── Endpoints that used to call methods that did not exist ─────────────────
describe('adaptive intelligence', () => {
  test('optimization answers', async () => {
    const res = await request(app).get('/api/v1/adaptive/optimization').set(auth());
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  test('benchmark is honest about having no platform data yet', async () => {
    const res = await request(app).get('/api/v1/adaptive/benchmark').set(auth());
    expect(res.status).toBe(200);
    expect(res.body.data.available).toBe(false);
    expect(res.body.data.overall_percentile).toBeNull();
    expect(res.body.data.comparison).toBeDefined();
  });

  test('global insights publish no invented averages', async () => {
    const res = await request(app).get('/api/v1/adaptive/global-insights').set(auth());
    expect(res.status).toBe(200);
    expect(res.body.data.available).toBe(false);
    expect(res.body.data.benchmarks.avg_productivity_score).toBeNull();
    expect(res.body.data.benchmarks.burnout_prevalence).toBeNull();
  });

  test('global trends publish no invented numbers', async () => {
    const res = await request(app).get('/api/v1/adaptive/global-trends').set(auth());
    expect(res.status).toBe(200);
    expect(res.body.data.available).toBe(false);
    expect(res.body.data.global_stats.avg_productivity).toBeNull();
  });
});

// ─── Payments fail closed ───────────────────────────────────────────────────
describe('payments', () => {
  test('paymob callback is refused when no HMAC secret is configured', async () => {
    const res = await request(app)
      .post('/api/v1/subscription/paymob/callback')
      .send({
        obj: { id: 1, success: true, amount_cents: 14999, order: { id: 2, merchant_order_id: `LF_${userId.slice(0, 8)}_premium_monthly_1` } },
        hmac: 'deadbeef',
      });
    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);

    const me = await request(app).get('/api/v1/auth/me').set(auth());
    expect(me.body.data.subscription_plan).not.toBe('premium');
  });

  test('stripe webhook is refused when no webhook secret is configured', async () => {
    const res = await request(app)
      .post('/api/v1/phase7/subscription/webhook')
      .send({ type: 'checkout.session.completed' });
    expect(res.status).toBe(503);
  });
});

// ─── Core screens still answer ──────────────────────────────────────────────
describe('core screens', () => {
  test('dashboard', async () => {
    const res = await request(app).get('/api/v1/dashboard').set(auth());
    expect(res.status).toBe(200);
    expect(res.body.data).toBeTruthy();
  });

  test('brain state', async () => {
    const res = await request(app).get('/api/v1/brain/state').set(auth());
    expect(res.status).toBe(200);
  });

  test('export json', async () => {
    const res = await request(app).post('/api/v1/export/json').set(auth()).send({});
    expect(res.status).toBe(200);
    expect(res.body.summary).toBeDefined();
  });
});
