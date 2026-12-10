/**
 * Coach routes — the virtual coach in the app.
 *
 *   GET  /api/v1/coach/weekly        → this week's review (?refresh=1 to rewrite)
 *   GET  /api/v1/coach/slips         → what the coach thinks is slipping now
 *   GET  /api/v1/coach/goal-question → one coaching question about a stuck goal
 *   GET  /api/v1/coach/state         → everything above in one call
 */

'use strict';

const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth.middleware');
const coach = require('../services/coach.service');
const timeContext = require('../services/time.context.service');
const logger = require('../utils/logger');

router.get('/weekly', protect, async (req, res) => {
  try {
    const refresh = ['1', 'true', 'yes'].includes(String(req.query.refresh || '').toLowerCase());
    const tz = req.user?.timezone || 'Africa/Cairo';
    const result = await coach.weeklyReview(req.user.id, { tz, force: refresh });
    res.json({ success: true, data: result });
  } catch (e) {
    logger.error('[COACH] weekly error:', e.message);
    res.status(500).json({ success: false, message: e.message });
  }
});

router.get('/slips', protect, async (req, res) => {
  try {
    const tz = req.user?.timezone || 'Africa/Cairo';
    const slips = await coach.detectSlips(req.user.id, tz);
    res.json({ success: true, data: { slips, count: slips.length } });
  } catch (e) {
    logger.error('[COACH] slips error:', e.message);
    res.status(500).json({ success: false, message: e.message });
  }
});

router.get('/goal-question', protect, async (req, res) => {
  try {
    const tz = req.user?.timezone || 'Africa/Cairo';
    const result = await coach.goalQuestion(req.user.id, { tz, goalId: req.query.goal_id || null });
    res.json({ success: true, data: result });
  } catch (e) {
    logger.error('[COACH] goal-question error:', e.message);
    res.status(500).json({ success: false, message: e.message });
  }
});

// What the app believes about time for this user — used to prove the answers
// are built on the real clock rather than a guess.
router.get('/time', protect, async (req, res) => {
  try {
    const ctx = await timeContext.forUser(req.user.id, req.query.tz || null);
    const priorities = await timeContext.prioritiesFor(req.user.id, ctx.timezone);
    res.json({ success: true, data: { context: ctx, priorities, prompt: timeContext.promptBlock(ctx, priorities) } });
  } catch (e) {
    logger.error('[COACH] time error:', e.message);
    res.status(500).json({ success: false, message: e.message });
  }
});

router.get('/state', protect, async (req, res) => {
  try {
    const tz = req.user?.timezone || 'Africa/Cairo';
    const [week, slips] = await Promise.all([
      coach.gatherWeek(req.user.id, tz),
      coach.detectSlips(req.user.id, tz),
    ]);
    res.json({ success: true, data: { week, slips } });
  } catch (e) {
    logger.error('[COACH] state error:', e.message);
    res.status(500).json({ success: false, message: e.message });
  }
});

module.exports = router;
