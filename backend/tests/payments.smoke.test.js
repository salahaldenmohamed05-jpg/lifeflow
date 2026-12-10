/**
 * Payment signature tests
 * =======================
 * Separate file on purpose: PAYMOB_HMAC_SECRET is read when the service module
 * loads, so "configured" and "not configured" cannot be tested in one process.
 * Jest gives every test file its own module registry.
 *
 * Proves the callback verifies a real HMAC and rejects a wrong one — not just
 * that it blocks everything.
 */

'use strict';

const fs = require('fs');
const crypto = require('crypto');

const DB_PATH = '/tmp/lifeflow_payments.db';
const HMAC_SECRET = 'paymob-test-hmac-secret';

process.env.NODE_ENV = 'test';
process.env.USE_SQLITE = 'true';
process.env.SQLITE_PATH = DB_PATH;
process.env.JWT_SECRET = 'test-access-secret-'.padEnd(64, 'c');
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-'.padEnd(64, 'd');
process.env.PAYMOB_HMAC_SECRET = HMAC_SECRET;
process.env.STRIPE_WEBHOOK_SECRET = '';
process.env.DEMO_MODE = 'true';

const request = require('supertest');

let app;
let sequelize;
let token;
let userId;

function signPaymob(payload, secret = HMAC_SECRET) {
  const obj = payload.obj;
  const fields = [
    obj.amount_cents, obj.created_at, obj.currency, obj.error_occured,
    obj.has_parent_transaction, obj.id, obj.integration_id, obj.is_3d_secure,
    obj.is_auth, obj.is_capture, obj.is_refunded, obj.is_standalone_payment,
    obj.is_voided, obj.order?.id, obj.owner, obj.pending,
    obj.source_data?.pan, obj.source_data?.sub_type, obj.source_data?.type,
    obj.success,
  ].join('');
  return crypto.createHmac('sha512', secret).update(fields).digest('hex');
}

function paymobBody(merchantOrderId) {
  return {
    obj: {
      id: 998877,
      success: true,
      pending: false,
      amount_cents: 14999,
      created_at: '2026-12-10T00:00:00Z',
      currency: 'EGP',
      error_occured: false,
      has_parent_transaction: false,
      integration_id: 12345,
      is_3d_secure: true,
      is_auth: false,
      is_capture: false,
      is_refunded: false,
      is_standalone_payment: true,
      is_voided: false,
      owner: 42,
      order: { id: 555, merchant_order_id: merchantOrderId },
      source_data: { pan: '2346', sub_type: 'MasterCard', type: 'card' },
    },
  };
}

beforeAll(async () => {
  if (fs.existsSync(DB_PATH)) fs.unlinkSync(DB_PATH);
  const db = require('../src/config/database');
  sequelize = db.sequelize;
  await db.connectDB();
  ({ app } = require('../src/index'));

  const reg = await request(app)
    .post('/api/v1/auth/register')
    .send({ name: 'Salah', email: 'pay@test.local', password: 'Test1234!' });
  token = reg.body.data.accessToken;
  userId = reg.body.data.user.id;
});

afterAll(async () => {
  // Close what the app keeps open so jest can exit on its own.
  try { const mod = require('../src/index'); mod.io?.close(); mod.server?.close(); } catch (_e) {}
  if (sequelize) await sequelize.close();
  if (fs.existsSync(DB_PATH)) { try { fs.unlinkSync(DB_PATH); } catch {} }
});

const merchantId = () => `LF_${userId.slice(0, 8)}_premium_monthly_1`;

test('a callback with a wrong signature is rejected and changes nothing', async () => {
  const body = paymobBody(merchantId());
  body.hmac = signPaymob(body, 'the-wrong-secret');

  const res = await request(app).post('/api/v1/subscription/paymob/callback').send(body);
  expect(res.status).toBe(401);

  const me = await request(app).get('/api/v1/auth/me').set({ Authorization: `Bearer ${token}` });
  expect(me.body.data.subscription_plan).not.toBe('premium');
});

test('a callback with a missing signature is rejected', async () => {
  const body = paymobBody(merchantId());
  const res = await request(app).post('/api/v1/subscription/paymob/callback').send(body);
  expect(res.status).toBe(401);
});

test('a callback with the correct signature is accepted and activates the plan', async () => {
  const body = paymobBody(merchantId());
  body.hmac = signPaymob(body);

  const res = await request(app).post('/api/v1/subscription/paymob/callback').send(body);
  expect(res.status).toBe(200);
  expect(res.body.success).toBe(true);

  const me = await request(app).get('/api/v1/auth/me').set({ Authorization: `Bearer ${token}` });
  expect(me.body.data.subscription_plan).toBe('premium');
  expect(me.body.data.subscription_status).toBe('active');
});
