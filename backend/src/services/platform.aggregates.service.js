/**
 * Platform Aggregates — real numbers only
 * =======================================
 * The Global Intelligence screen used to show hardcoded "platform statistics"
 * (متوسط الإنتاجية 58، انتشار الاحتراق 34%، ساعات نوم الذروة 7.5h) and a fake
 * "أنت أفضل من 21% من المستخدمين عالمياً" percentile. None of it came from
 * data; it was a constant in the source file.
 *
 * This module computes the same figures from the rows actually in the database.
 * When there are not enough real users to make an average meaningful it says so
 * (available: false + sample_users) instead of inventing a number.
 */

'use strict';

const { Op } = require('sequelize');
const moment = require('moment-timezone');
const logger = require('../utils/logger');

/** Below this many distinct users we do not publish a "platform average". */
const MIN_SAMPLE_USERS = 5;

function getModels() {
  const ProductivityScore = require('../models/productivity_score.model');
  const MoodEntry         = require('../models/mood.model');
  const EnergyLog         = require('../models/energy_log.model');
  const Task              = require('../models/task.model');
  const User              = require('../models/user.model');
  const { Habit, HabitLog } = require('../models/habit.model');
  return { ProductivityScore, MoodEntry, EnergyLog, Task, User, Habit, HabitLog };
}

function average(rows, pick) {
  const values = rows.map(pick).filter(v => typeof v === 'number' && !Number.isNaN(v));
  if (values.length === 0) return null;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

function round(value, digits = 0) {
  if (value === null || value === undefined) return null;
  const f = 10 ** digits;
  return Math.round(value * f) / f;
}

/**
 * Aggregate every active user's last 30 days into one snapshot.
 * Returns { sample_users, productivity, mood, energy, task_completion,
 *           habit_consistency, top_hours, best_weekday } — each metric is null
 * when nothing real backs it.
 */
async function computeAggregates(timezone = 'Africa/Cairo') {
  const { ProductivityScore, MoodEntry, EnergyLog, Task, User, Habit, HabitLog } = getModels();
  const since30 = moment.tz(timezone).subtract(30, 'days').format('YYYY-MM-DD');

  const [scores, moods, energyLogs, tasks, habitLogs, activeHabits, activeUsers] = await Promise.all([
    ProductivityScore.findAll({ where: { score_date: { [Op.gte]: since30 } }, raw: true }),
    MoodEntry.findAll({ where: { entry_date: { [Op.gte]: since30 } }, raw: true }),
    EnergyLog.findAll({ where: { log_date: { [Op.gte]: since30 } }, raw: true }),
    Task.findAll({ where: { createdAt: { [Op.gte]: moment.tz(timezone).subtract(30, 'days').toDate() } }, raw: true }),
    HabitLog.findAll({ where: { log_date: { [Op.gte]: since30 }, completed: true }, raw: true }),
    Habit.count({ where: { is_active: true } }),
    User.count({ where: { is_active: true } }),
  ]);

  const contributingUsers = new Set();
  [...scores, ...moods, ...energyLogs, ...tasks].forEach(r => {
    if (r.user_id) contributingUsers.add(r.user_id);
  });

  const completedTasks = tasks.filter(t => t.status === 'completed');
  const taskCompletion = tasks.length > 0
    ? round((completedTasks.length / tasks.length) * 100)
    : null;

  // Habit consistency: completed check-ins ÷ (active habits × 30 days)
  const habitConsistency = activeHabits > 0
    ? round((habitLogs.length / (activeHabits * 30)) * 100)
    : null;

  // Real "when do people finish things" pattern
  const hourCounts = new Array(24).fill(0);
  const weekdayCounts = new Array(7).fill(0);
  completedTasks.forEach(t => {
    if (!t.completed_at) return;
    const m = moment(t.completed_at);
    if (!m.isValid()) return;
    hourCounts[m.hour()] += 1;
    weekdayCounts[m.day()] += 1;
  });
  const topHour = completedTasks.length >= 10
    ? hourCounts.indexOf(Math.max(...hourCounts))
    : null;
  const bestWeekdayIndex = completedTasks.length >= 10
    ? weekdayCounts.indexOf(Math.max(...weekdayCounts))
    : null;

  return {
    sample_users: contributingUsers.size,
    active_users: activeUsers,
    productivity: round(average(scores, r => r.overall_score)),
    mood: round(average(moods, r => r.mood_score), 1),
    energy: round(average(energyLogs, r => r.energy_score)),
    task_completion: taskCompletion,
    habit_consistency: habitConsistency,
    completed_tasks_30d: completedTasks.length,
    top_hour: topHour,
    best_weekday_index: bestWeekdayIndex,
  };
}

function isPublishable(agg) {
  return agg.sample_users >= MIN_SAMPLE_USERS;
}

function notEnoughDataMessage(agg) {
  return `لسه في ${agg.sample_users} مستخدم بس عندهم بيانات على المنصة. ` +
         `المقارنة بتظهر لما يوصلوا ${MIN_SAMPLE_USERS} على الأقل، عشان الأرقام تبقى حقيقية.`;
}

const WEEKDAYS_AR = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

module.exports = {
  MIN_SAMPLE_USERS,
  computeAggregates,
  isPublishable,
  notEnoughDataMessage,
  WEEKDAYS_AR,
  average,
  round,
  getModels,
};
