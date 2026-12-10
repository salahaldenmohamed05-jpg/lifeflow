/**
 * Internal routes — the two things a hosted deployment needs and a long-running
 * server got for free: a place to store the AI key, and a heartbeat that runs
 * the reminder jobs that used to run on the server's own timer.
 */
const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth.middleware');
const runtimeSettings = require('../services/runtime.settings.service');
const scheduler = require('../services/scheduler.service');
const logger = require('../utils/logger');

// ── AI key ────────────────────────────────────────────────────────────────
router.get('/ai-key', protect, (req, res) => {
  res.json({
    success: true,
    data: {
      configured: Boolean(process.env.GEMINI_API_KEY || process.env.GROQ_API_KEY),
      gemini: Boolean(process.env.GEMINI_API_KEY),
      groq: Boolean(process.env.GROQ_API_KEY),
    },
  });
});

router.post('/ai-key', protect, async (req, res, next) => {
  try {
    const key = String(req.body?.key || '').trim();
    if (key.length < 20) {
      return res.status(400).json({ success: false, message: 'المفتاح غير صالح — انسخه كامل من Google AI Studio' });
    }
    // Groq keys start with gsk_; everything else is a Google AI Studio key.
    // One field, two providers, no extra screen for him to learn.
    const setting = key.startsWith('gsk_') ? 'GROQ_API_KEY' : 'GEMINI_API_KEY';
    await runtimeSettings.setSetting(setting, key);
    logger.info(`[SETTINGS] ${key.startsWith('gsk_') ? 'Groq' : 'Gemini'} key saved from the app`);
    res.json({ success: true, data: { configured: true } });
  } catch (err) {
    next(err);
  }
});

// ── AI router ─────────────────────────────────────────────────────────────
// Which provider handles which kind of task, and what the log says about how
// each one has actually done. Shown in the app so the split is visible.
router.get('/router', protect, async (req, res) => {
  try {
    const aiClient = require('../services/ai/ai.client');
    await aiClient.refreshRouterStats();
    res.json({ success: true, data: aiClient.getRouterSnapshot() });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ── Heartbeat ─────────────────────────────────────────────────────────────
// Called by an external pinger every few minutes. Each job below is already
// idempotent (a reminder is sent at most once a day, inside a 5-minute window),
// so extra calls are harmless.
async function runTick(req, res) {
  const started = Date.now();
  const ran = [];
  const failed = [];
  const io = global.__lifeflow_io || null;

  const jobs = [
    ['taskReminders', () => scheduler.checkTaskReminders()],
    ['habitReminders', () => scheduler.checkHabitReminders()],
    ['overdueTasks', () => scheduler.checkOverdueTasks()],
  ];

  try {
    const va = require('../services/va.agent.service');
    jobs.push(['vaTick', () => va.runTick(io)]);
    jobs.push(['vaFollowUps', () => va.runFollowUps(io)]);
  } catch (e) {
    failed.push(`va:${e.message}`);
  }

  // The coach rides the same heartbeat: notices a slipping streak or a stalled
  // goal once a day, and writes the weekly review on Friday. Both are idempotent.
  try {
    const coach = require('../services/coach.service');
    jobs.push(['coachTick', () => coach.runTick(io)]);
  } catch (e) {
    failed.push(`coach:${e.message}`);
  }

  for (const [name, job] of jobs) {
    try {
      await job();
      ran.push(name);
    } catch (err) {
      failed.push(`${name}:${err.message}`);
    }
  }

  res.json({
    success: true,
    data: { ran, failed, ms: Date.now() - started, at: new Date().toISOString() },
  });
}

router.post('/tick', runTick);
router.get('/tick', runTick);

module.exports = router;
