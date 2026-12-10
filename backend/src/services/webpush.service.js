/**
 * Web Push service — real notifications on the phone, tab closed.
 * ===============================================================
 * Uses the standard Web Push protocol with VAPID keys, so there is no
 * Firebase project and no third-party account to set up. The keys are
 * generated once (start.sh does it on first run) and live in backend/.env:
 *
 *   VAPID_PUBLIC_KEY   sent to the browser so it can subscribe
 *   VAPID_PRIVATE_KEY  stays on the server, signs each push
 *   VAPID_SUBJECT      mailto: or https: contact for the push service
 *
 * What works where:
 *   Android Chrome / Edge / Firefox — works with the tab closed.
 *   iOS Safari 16.4+ — works only after "Add to Home Screen"; a plain Safari
 *                      tab cannot receive push at all.
 *   Desktop Chrome / Edge / Firefox — works with the tab closed.
 *
 * If the keys are missing the service reports available:false and every
 * caller keeps working (the in-app notification row and Socket.IO still fire).
 */
'use strict';

const { v4: uuidv4 } = require('uuid');
const logger = require('../utils/logger');

let webpush = null;
let libLoaded = false;
let ready = false;
let publicKey = null;
let lastError = null;
let sentCount = 0;
let failCount = 0;

function lib() {
  if (!libLoaded) {
    libLoaded = true;
    try {
      webpush = require('web-push');
    } catch (e) {
      webpush = null;
      lastError = 'web-push not installed';
      logger.warn(`[PUSH] web-push module missing (${e.message}) — phone notifications are off`);
    }
  }
  return webpush;
}

function init() {
  if (ready) return true;
  const w = lib();
  if (!w) return false;

  const pub = (process.env.VAPID_PUBLIC_KEY || '').trim();
  const priv = (process.env.VAPID_PRIVATE_KEY || '').trim();
  const subject = (process.env.VAPID_SUBJECT || 'mailto:noreply@lifeflow.app').trim();

  if (!pub || !priv) {
    lastError = 'VAPID keys missing';
    logger.warn('[PUSH] VAPID keys missing — phone notifications are off. Run ./start.sh once, or set VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY in backend/.env');
    return false;
  }

  try {
    w.setVapidDetails(subject, pub, priv);
    publicKey = pub;
    ready = true;
    lastError = null;
    logger.info('[PUSH] ✅ Web push ready — reminders can reach the phone with the tab closed');
  } catch (e) {
    lastError = e.message;
    logger.error(`[PUSH] VAPID setup failed: ${e.message}`);
  }
  return ready;
}

function isEnabled() {
  return init();
}

function getPublicKey() {
  return init() ? publicKey : null;
}

function status() {
  return {
    enabled: isEnabled(),
    publicKey: ready ? publicKey : null,
    sentCount,
    failCount,
    lastError,
    // What the user should expect on each platform, kept here so the UI and
    // the API tell the same story.
    platformNotes: {
      androidChrome: 'يعمل مع التطبيق مقفول',
      ios: 'لازم تضيف التطبيق للشاشة الرئيسية (iOS 16.4 أو أحدث)',
    },
  };
}

function model() {
  return require('../models/push_subscription.model');
}

/** Save (or refresh) one device subscription. */
async function saveSubscription(userId, subscription, userAgent, platformHint) {
  const PushSubscription = model();
  const endpoint = subscription?.endpoint;
  const p256dh = subscription?.keys?.p256dh;
  const auth = subscription?.keys?.auth;

  if (!endpoint || !p256dh || !auth) {
    const err = new Error('subscription غير صالح: لازم endpoint و keys');
    err.statusCode = 400;
    throw err;
  }

  const existing = await PushSubscription.findOne({ where: { endpoint } });
  const platform = ['android', 'ios', 'desktop'].includes(platformHint)
    ? platformHint
    : /android/i.test(userAgent || '') ? 'android'
    : /iphone|ipad|ipod/i.test(userAgent || '') ? 'ios'
    : 'desktop';

  if (existing) {
    await existing.update({
      user_id: userId,
      p256dh,
      auth,
      user_agent: userAgent || existing.user_agent,
      platform,
      failure_count: 0,
    });
    logger.info(`[PUSH] Subscription refreshed for user ${userId} (${platform})`);
    return existing;
  }

  const created = await PushSubscription.create({
    id: uuidv4(),
    user_id: userId,
    endpoint,
    p256dh,
    auth,
    user_agent: userAgent || null,
    platform,
    failure_count: 0,
  });
  logger.info(`[PUSH] New device subscribed for user ${userId} (${platform})`);
  return created;
}

async function removeSubscription(userId, endpoint) {
  const PushSubscription = model();
  const where = endpoint ? { endpoint, user_id: userId } : { user_id: userId };
  return PushSubscription.destroy({ where });
}

async function listDevices(userId) {
  const PushSubscription = model();
  const rows = await PushSubscription.findAll({ where: { user_id: userId }, order: [['createdAt', 'DESC']] });
  return rows.map(r => ({
    id: r.id,
    platform: r.platform,
    user_agent: r.user_agent,
    created_at: r.createdAt,
    last_used_at: r.last_used_at,
    failure_count: r.failure_count,
  }));
}

/**
 * Send one push to every device of a user.
 * Never throws: a push failure must not break the reminder that triggered it.
 */
async function sendToUser(userId, payload) {
  const result = { sent: 0, failed: 0, removed: 0, skipped: true, reason: null };

  if (!isEnabled()) {
    result.reason = lastError || 'push disabled';
    return result;
  }

  let subs = [];
  try {
    const PushSubscription = model();
    subs = await PushSubscription.findAll({ where: { user_id: userId } });
  } catch (e) {
    logger.error(`[PUSH] could not load subscriptions: ${e.message}`);
    result.reason = e.message;
    return result;
  }

  if (subs.length === 0) {
    result.reason = 'no devices';
    return result;
  }

  result.skipped = false;
  const body = JSON.stringify({
    title: payload.title || 'LifeFlow',
    body: payload.body || '',
    url: payload.url || '/',
    type: payload.type || 'lifeflow',
    tag: payload.tag || payload.type || 'lifeflow',
    priority: payload.priority || 'medium',
    data: payload.data || {},
  });

  for (const sub of subs) {
    try {
      await webpush.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        body,
        { TTL: 60 * 60 * 12, urgency: payload.priority === 'urgent' ? 'high' : 'normal' }
      );
      sentCount++;
      result.sent++;
      await sub.update({ last_used_at: new Date(), failure_count: 0 }).catch(() => {});
    } catch (e) {
      failCount++;
      result.failed++;
      const code = e.statusCode;
      if (code === 404 || code === 410) {
        // The browser threw the subscription away — drop the row so we stop
        // trying, and so the UI can show that the device needs re-enabling.
        await sub.destroy().catch(() => {});
        result.removed++;
        logger.info(`[PUSH] Removed dead subscription (${code}) for user ${userId}`);
      } else {
        await sub.update({ failure_count: (sub.failure_count || 0) + 1 }).catch(() => {});
        logger.warn(`[PUSH] send failed (${code || 'network'}): ${e.message}`);
      }
    }
  }

  return result;
}

module.exports = {
  init,
  isEnabled,
  getPublicKey,
  status,
  saveSubscription,
  removeSubscription,
  listDevices,
  sendToUser,
};
