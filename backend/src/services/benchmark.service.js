/**
 * Benchmark Service — Phase 13 (Global Intelligence)
 * ===================================================
 * Compares a user's last 30 days with the platform averages.
 *
 * Every average comes from rows in this database (see platform.aggregates.service).
 * When there are fewer than MIN_SAMPLE_USERS real users the report says so and
 * returns no percentile, instead of ranking the user against constants.
 */

'use strict';

const { Op } = require('sequelize');
const moment  = require('moment-timezone');
const logger  = require('../utils/logger');
const aggregates = require('./platform.aggregates.service');

const {
  MIN_SAMPLE_USERS, computeAggregates, isPublishable,
  notEnoughDataMessage, WEEKDAYS_AR, average, round, getModels,
} = aggregates;

function calcPercentile(userScore, avg, stdDev = 15) {
  if (avg === null || avg === undefined || !stdDev) return null;
  const z = (userScore - avg) / stdDev;
  const percentile = Math.round(50 + 50 * Math.tanh(z * 0.7));
  return Math.min(99, Math.max(1, percentile));
}

function getBenchmarkLabel(percentile) {
  if (percentile === null || percentile === undefined) {
    return { label: 'لسه مفيش مقارنة', icon: '⏳', color: '#6B7280' };
  }
  if (percentile >= 90) return { label: 'متميز جداً', icon: '🏆', color: '#10B981' };
  if (percentile >= 75) return { label: 'أعلى من المتوسط', icon: '⭐', color: '#3B82F6' };
  if (percentile >= 50) return { label: 'متوسط', icon: '📊', color: '#F59E0B' };
  if (percentile >= 25) return { label: 'دون المتوسط', icon: '📉', color: '#F97316' };
  return { label: 'يحتاج تطوير', icon: '🎯', color: '#EF4444' };
}

/**
 * getUserBenchmarkReport(userId, timezone)
 * The user's own numbers always; the comparison only when real platform data
 * exists.
 */
async function getUserBenchmarkReport(userId, timezone = 'Africa/Cairo') {
  try {
    const { ProductivityScore, MoodEntry, EnergyLog, Task, User } = getModels();
    const since30 = moment.tz(timezone).subtract(30, 'days').toDate();
    const since7  = moment.tz(timezone).subtract(7, 'days').toDate();

    const [user, scores, moods, energyLogs, tasks, agg] = await Promise.all([
      User.findByPk(userId, { raw: true }),
      ProductivityScore.findAll({ where: { user_id: userId, score_date: { [Op.gte]: since30 } }, raw: true }),
      MoodEntry.findAll({ where: { user_id: userId, entry_date: { [Op.gte]: since30 } }, raw: true }),
      EnergyLog.findAll({ where: { user_id: userId, log_date: { [Op.gte]: since7 } }, raw: true }),
      Task.findAll({ where: { user_id: userId, [Op.or]: [{ due_date: { [Op.gte]: since30 } }, { completed_at: { [Op.gte]: since30 } }] }, raw: true }),
      computeAggregates(timezone),
    ]);

    const avgProd   = scores.length > 0 ? Math.round(average(scores, r => r.overall_score)) : null;
    const avgMood   = moods.length > 0 ? round(average(moods, m => m.mood_score ?? m.score), 1) : null;
    const avgEnergy = energyLogs.length > 0 ? Math.round(average(energyLogs, e => e.energy_score)) : null;
    const completedTasks = tasks.filter(t => t.status === 'completed').length;
    const taskCompletion = tasks.length > 0 ? Math.round((completedTasks / tasks.length) * 100) : null;

    const available = isPublishable(agg);
    const platform = {
      avg_productivity:    available ? agg.productivity : null,
      avg_mood:            available ? agg.mood : null,
      avg_energy:          available ? agg.energy : null,
      avg_task_completion: available ? agg.task_completion : null,
      avg_habit_consistency: available ? agg.habit_consistency : null,
    };

    const buildMetric = (userScore, platformAvg, extra = {}) => {
      const percentile = available && userScore !== null ? calcPercentile(userScore, platformAvg) : null;
      return {
        user_score: userScore,
        global_avg: platformAvg,
        percentile,
        ...getBenchmarkLabel(percentile),
        gap: userScore !== null && platformAvg !== null ? round(userScore - platformAvg, 1) : null,
        ...extra,
      };
    };

    const metrics = {
      productivity:    buildMetric(avgProd, platform.avg_productivity),
      mood:            buildMetric(avgMood, platform.avg_mood),
      energy:          buildMetric(avgEnergy, platform.avg_energy),
      task_completion: buildMetric(taskCompletion, platform.avg_task_completion),
    };

    const percentiles = Object.values(metrics).map(m => m.percentile).filter(p => p !== null);
    const overallPercentile = percentiles.length
      ? Math.round(percentiles.reduce((a, b) => a + b, 0) / percentiles.length)
      : null;

    // Keyed copy: the Global Intelligence screen reads `bench.comparison[key]`.
    const comparison = {
      productivity:    { user: avgProd,        global: platform.avg_productivity },
      mood:            { user: avgMood,        global: platform.avg_mood },
      energy:          { user: avgEnergy,      global: platform.avg_energy },
      tasks:           { user: taskCompletion, global: platform.avg_task_completion },
    };

    return {
      user_name: user?.name || 'المستخدم',
      available,
      sample_users: agg.sample_users,
      min_sample_users: MIN_SAMPLE_USERS,
      message: available
        ? `المقارنة محسوبة من بيانات ${agg.sample_users} مستخدم في آخر 30 يوم`
        : notEnoughDataMessage(agg),
      overall_percentile: overallPercentile,
      overall_label: getBenchmarkLabel(overallPercentile).label,
      metrics,
      comparison,
      insights: available ? buildBenchmarkInsights(metrics, (user?.name || '').split(' ')[0] || 'أنت') : [],
      global_benchmarks: platform,
      data_points: { productivity: scores.length, mood: moods.length, energy: energyLogs.length, tasks: tasks.length },
      report_period: '30 يوم',
      top_productivity_hours: available && agg.top_hour !== null ? [agg.top_hour] : [],
    };
  } catch (err) {
    logger.error(`benchmark service error: ${err.message}`);
    throw err;
  }
}

function buildBenchmarkInsights(metrics, name) {
  const insights = [];
  const scored = Object.entries(metrics).filter(([, m]) => m.percentile !== null);
  if (scored.length === 0) return insights;

  const best = [...scored].sort((a, b) => b[1].percentile - a[1].percentile)[0];
  const weak = [...scored].sort((a, b) => a[1].percentile - b[1].percentile)[0];

  insights.push({
    icon: '💪',
    title: `أقوى مجال عندك: ${translateDim(best[0])}`,
    message: `أعلى من ${best[1].percentile}% من مستخدمي المنصة`,
  });

  if (weak[1].percentile < 50 && weak[0] !== best[0]) {
    insights.push({
      icon: '🎯',
      title: `فرصة التحسين: ${translateDim(weak[0])}`,
      message: `أقل من متوسط المنصة بفارق ${Math.abs(weak[1].gap ?? 0)}`,
    });
  }
  return insights;
}

function translateDim(dim) {
  const map = { productivity: 'الإنتاجية', mood: 'المزاج', energy: 'الطاقة', task_completion: 'إنجاز المهام' };
  return map[dim] || dim;
}

/**
 * getGlobalTrends()
 * Real patterns when the data supports them; the rest is returned as clearly
 * labelled published research rather than platform statistics.
 */
async function getGlobalTrends() {
  let agg = { sample_users: 0 };
  try { agg = await computeAggregates('Africa/Cairo'); } catch (e) { logger.warn(`getGlobalTrends: ${e.message}`); }

  const available = isPublishable(agg);

  return {
    available,
    sample_users: agg.sample_users,
    message: available
      ? `محسوبة من بيانات ${agg.sample_users} مستخدم`
      : notEnoughDataMessage(agg),
    weekly_patterns: {
      most_productive_day: available && agg.best_weekday_index !== null
        ? WEEKDAYS_AR[agg.best_weekday_index] : null,
      peak_hours: available && agg.top_hour !== null ? [agg.top_hour] : [],
      note: available ? null : 'محتاجين بيانات أكتر لتحديد الأيام والساعات',
    },
    global_stats: {
      avg_productivity:    available ? agg.productivity : null,
      avg_mood:            available ? agg.mood : null,
      avg_energy:          available ? agg.energy : null,
      avg_task_completion: available ? agg.task_completion : null,
      avg_habit_consistency: available ? agg.habit_consistency : null,
      completed_tasks_30d: agg.completed_tasks_30d ?? 0,
    },
    // Published findings, not platform data — labelled as such in the UI.
    research_insights: [
      'الدماغ يعمل بكفاءة أعلى بعد نوم 7-8 ساعات',
      'التمرين 20 دقيقة يرفع التركيز لساعات',
      'العمل العميق يحتاج حوالي 23 دقيقة للتركيز الكامل بعد كل مقاطعة',
    ],
    research_note: 'دي نتائج أبحاث منشورة، مش أرقام من مستخدمي التطبيق',
  };
}

module.exports = {
  getUserBenchmarkReport,
  getGlobalTrends,
  MIN_SAMPLE_USERS,
};
