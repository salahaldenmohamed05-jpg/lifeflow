/**
 * Push routes — enable phone notifications from the web app.
 *
 *   GET  /api/v1/push/public-key   → { enabled, publicKey, platformNotes }
 *   POST /api/v1/push/subscribe    → save the browser subscription
 *   POST /api/v1/push/unsubscribe  → forget this device
 *   GET  /api/v1/push/devices      → which devices are subscribed
 *   POST /api/v1/push/test         → send a real push right now
 */
'use strict';

const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth.middleware');
const { writeLimiter } = require('../middleware/rateLimiter');
const webpushService = require('../services/webpush.service');
const logger = require('../utils/logger');

router.use(protect);

router.get('/public-key', (req, res) => {
  const s = webpushService.status();
  res.json({
    success: true,
    data: {
      enabled: s.enabled,
      publicKey: s.publicKey,
      lastError: s.lastError,
      platformNotes: s.platformNotes,
    },
  });
});

router.post('/subscribe', writeLimiter, async (req, res) => {
  try {
    const sub = req.body?.subscription || req.body;
    const saved = await webpushService.saveSubscription(req.user.id, sub, req.headers['user-agent'], req.body?.platform);
    res.status(201).json({ success: true, data: { id: saved.id, platform: saved.platform } });
  } catch (error) {
    logger.error(`[PUSH] subscribe error: ${error.message}`);
    res.status(error.statusCode || 500).json({ success: false, message: error.statusCode ? error.message : 'فشل في تفعيل الإشعارات' });
  }
});

router.post('/unsubscribe', writeLimiter, async (req, res) => {
  try {
    const removed = await webpushService.removeSubscription(req.user.id, req.body?.endpoint);
    res.json({ success: true, data: { removed } });
  } catch (error) {
    logger.error(`[PUSH] unsubscribe error: ${error.message}`);
    res.status(500).json({ success: false, message: 'فشل في إيقاف الإشعارات' });
  }
});

router.get('/devices', async (req, res) => {
  try {
    const devices = await webpushService.listDevices(req.user.id);
    res.json({ success: true, data: { devices, count: devices.length } });
  } catch (error) {
    logger.error(`[PUSH] devices error: ${error.message}`);
    res.status(500).json({ success: false, message: 'فشل في جلب الأجهزة' });
  }
});

router.post('/test', writeLimiter, async (req, res) => {
  try {
    const result = await webpushService.sendToUser(req.user.id, {
      title: 'LifeFlow 🔔',
      body: 'لو وصلتك الرسالة دي، الإشعارات شغالة على الجهاز ده.',
      type: 'test',
      tag: 'lifeflow-test',
      priority: 'high',
      url: '/?view=notifications',
    });

    if (result.skipped) {
      return res.status(409).json({
        success: false,
        message: result.reason === 'no devices'
          ? 'مفيش جهاز مفعّل للإشعارات. فعّل الإشعارات الأول.'
          : 'الإشعارات مش مفعّلة على السيرفر (VAPID keys ناقصة).',
        data: result,
      });
    }

    res.json({
      success: result.sent > 0,
      message: result.sent > 0 ? `اتبعت لـ ${result.sent} جهاز` : 'الإرسال فشل',
      data: result,
    });
  } catch (error) {
    logger.error(`[PUSH] test error: ${error.message}`);
    res.status(500).json({ success: false, message: 'فشل في إرسال الإشعار' });
  }
});

module.exports = router;
