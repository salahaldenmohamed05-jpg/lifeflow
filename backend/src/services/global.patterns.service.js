/**
 * Global Patterns Service — Phase 13
 * ===================================
 * Aggregates anonymized behavioral data to build platform benchmarks and lets a
 * user compare their metrics against them.
 *
 * IMPORTANT: every number returned here is computed from rows in this database.
 * Metrics the app cannot measure yet (sleep hours, burnout prevalence, exercise
 * impact) come back as null and are listed in `unavailable_metrics` so the UI can
 * say "غير متاح" instead of showing a made-up figure.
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

/**
 * getGlobalInsights()
 * Platform-wide behavioural patterns, computed from real usage.
 */
async function getGlobalInsights() {
  try {
    const agg = await computeAggregates('Africa/Cairo');
    const available = isPublishable(agg);

    const benchmarks = {
      avg_productivity_score: available ? agg.productivity : null,
      avg_mood_score:         available ? agg.mood : null,
      avg_energy_score:       available ? agg.energy : null,
      avg_task_completion:    available ? agg.task_completion : null,
      avg_habit_consistency:  available ? agg.habit_consistency : null,
      // Not measured by LifeFlow yet — never invent these.
      sleep_hours_peak:       null,
      best_exercise_impact:   null,
      burnout_prevalence:     null,
      labels: {
        avg_productivity_score: 'متوسط نقاط الإنتاجية',
        avg_mood_score:          'متوسط المزاج (من 10)',
        avg_energy_score:        'متوسط الطاقة (من 100)',
        avg_task_completion:     'معدل إتمام المهام %',
        avg_habit_consistency:   'اتساق العادات %',
      },
    };

    // Only patterns that are actually visible in the data.
    const top_patterns = [];
    if (available && agg.top_hour !== null) {
      top_patterns.push({
        pattern:    'ساعات الإنجاز',
        finding:    `أكتر ساعة بيخلص فيها المستخدمون مهامهم هي ${agg.top_hour}:00`,
        confidence: Math.min(0.95, round(0.5 + agg.completed_tasks_30d / 200, 2)),
        icon:       '⏰',
        source:     `${agg.completed_tasks_30d} مهمة مكتملة في آخر 30 يوم`,
      });
    }
    if (available && agg.best_weekday_index !== null) {
      top_patterns.push({
        pattern:    'أيام الأسبوع',
        finding:    `${WEEKDAYS_AR[agg.best_weekday_index]} هو أعلى يوم إنجاز على المنصة`,
        confidence: Math.min(0.95, round(0.5 + agg.completed_tasks_30d / 200, 2)),
        icon:       '📅',
        source:     `${agg.completed_tasks_30d} مهمة مكتملة في آخر 30 يوم`,
      });
    }
    if (available && agg.habit_consistency !== null) {
      top_patterns.push({
        pattern:    'العادات',
        finding:    `متوسط الالتزام بالعادات ${agg.habit_consistency}% في آخر 30 يوم`,
        confidence: 0.8,
        icon:       '💪',
        source:     'سجلات العادات الفعلية',
      });
    }

    return {
      generated_at: new Date().toISOString(),
      title: 'رؤى من مستخدمي LifeFlow',
      available,
      sample_users: agg.sample_users,
      min_sample_users: MIN_SAMPLE_USERS,
      message: available
        ? `محسوبة من بيانات ${agg.sample_users} مستخدم في آخر 30 يوم`
        : notEnoughDataMessage(agg),
      benchmarks,
      unavailable_metrics: ['sleep_hours_peak', 'best_exercise_impact', 'burnout_prevalence'],
      top_patterns,
      // Advice, not statistics — these are suggestions and are safe to show always.
      productivity_tips: [
        { tip: 'ابدأ يومك بمهمة واحدة مهمة قبل فتح البريد الإلكتروني', impact: 'عالي', category: 'focus' },
        { tip: 'استخدم تقنية Pomodoro — 25 دقيقة عمل + 5 استراحة', impact: 'عالي', category: 'focus' },
        { tip: 'لا تعمل أكثر من 4-5 ساعات عميقة يومياً', impact: 'متوسط', category: 'energy' },
        { tip: 'المشي 20 دقيقة بعد الغداء يرفع التركيز', impact: 'عالي', category: 'energy' },
        { tip: 'اكتب مهام الغد قبل نومك — يوفر 10 دقائق صباحاً', impact: 'متوسط', category: 'planning' },
      ],
    };
  } catch (err) {
    logger.error(`getGlobalInsights error: ${err.message}`);
    throw err;
  }
}

/**
 * getUserBenchmark(userId, timezone)
 * The user's own 30-day numbers, compared with the platform averages when those
 * are backed by enough real users.
 */
async function getUserBenchmark(userId, timezone = 'Africa/Cairo') {
  try {
    const { ProductivityScore, MoodEntry, EnergyLog, Task } = getModels();
    const since30 = moment.tz(timezone).subtract(30, 'days').toDate();

    const [scores, moodEntries, energyLogs, tasks, agg] = await Promise.all([
      ProductivityScore.findAll({ where: { user_id: userId, score_date: { [Op.gte]: since30 } }, raw: true }),
      MoodEntry.findAll({ where: { user_id: userId, entry_date: { [Op.gte]: since30 } }, raw: true }),
      EnergyLog.findAll({ where: { user_id: userId, log_date: { [Op.gte]: since30 } }, raw: true }),
      Task.findAll({ where: { user_id: userId, [Op.or]: [{ due_date: { [Op.gte]: since30 } }, { completed_at: { [Op.gte]: since30 } }] }, raw: true }),
      computeAggregates(timezone),
    ]);

    const userMetrics = {
      productivity_score: scores.length > 0
        ? Math.round(average(scores, r => r.overall_score)) : null,
      mood_score: moodEntries.length > 0
        ? round(average(moodEntries, m => m.mood_score), 1) : null,
      energy_score: energyLogs.length > 0
        ? Math.round(average(energyLogs, e => e.energy_score)) : null,
      task_completion: tasks.length > 0
        ? Math.round((tasks.filter(t => t.status === 'completed').length / tasks.length) * 100) : null,
    };

    const available = isPublishable(agg);
    const global = available ? {
      productivity: agg.productivity,
      mood:         agg.mood,
      energy:       agg.energy,
      task_completion: agg.task_completion,
    } : { productivity: null, mood: null, energy: null, task_completion: null };

    const comparisons = available ? [
      buildComparison('الإنتاجية', userMetrics.productivity_score, global.productivity, 'نقطة', '📊'),
      buildComparison('المزاج',    userMetrics.mood_score,           global.mood,         'من 10', '😊'),
      buildComparison('الطاقة',    userMetrics.energy_score,         global.energy,       'نقطة', '⚡'),
      buildComparison('إتمام المهام', userMetrics.task_completion,   global.task_completion, '%', '✅'),
    ].filter(c => c.user_value !== null) : [];

    const overallRank = available ? calcOverallRank(userMetrics, global) : null;

    return {
      user_id:         userId,
      generated_at:    moment.tz(timezone).toISOString(),
      data_period:     '30 يوم',
      available,
      sample_users:    agg.sample_users,
      min_sample_users: MIN_SAMPLE_USERS,
      message: available
        ? `المقارنة محسوبة من بيانات ${agg.sample_users} مستخدم`
        : notEnoughDataMessage(agg),
      user_metrics:    userMetrics,
      global_averages: global,
      comparisons,
      overall_rank:    overallRank,
      percentile_label: overallRank === null
        ? null
        : overallRank >= 80 ? 'أفضل 20% من المستخدمين' : overallRank >= 60 ? 'فوق المتوسط' : overallRank >= 40 ? 'حول المتوسط' : 'تحت المتوسط — فرصة للتحسين',
      encouragement:   available
        ? buildEncouragement(overallRank, comparisons)
        : 'سجّل مهامك وعاداتك ومزاجك كل يوم، وأرقامك هنا هتبقى أدق.',
      data_quality:    scores.length >= 7 ? 'جيد' : 'محدود — واصل استخدام التطبيق لنتائج أدق',
    };
  } catch (err) {
    logger.error(`getUserBenchmark error: ${err.message}`);
    throw err;
  }
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function buildComparison(label, userVal, globalVal, unit, icon) {
  if (userVal === null || globalVal === null || globalVal === undefined) {
    return { label, user_value: userVal, global_avg: globalVal ?? null, unit, icon, status: 'no_data', diff: 0 };
  }
  const diff = parseFloat((userVal - globalVal).toFixed(1));
  return {
    label, icon, unit,
    user_value:  userVal,
    global_avg:  globalVal,
    diff,
    status:      diff > 3 ? 'above_avg' : diff < -3 ? 'below_avg' : 'avg',
    status_label: diff > 3 ? `فوق المتوسط بـ ${Math.abs(diff)} ${unit}` : diff < -3 ? `تحت المتوسط بـ ${Math.abs(diff)} ${unit}` : 'حول المتوسط',
    bar_user:    Math.min(100, Math.round((userVal / (globalVal * 1.5)) * 100)),
    bar_global:  Math.round((globalVal / (globalVal * 1.5)) * 100),
  };
}

function calcOverallRank(user, global) {
  let points = 0; let total = 0;
  if (user.productivity_score !== null && global.productivity) { points += (user.productivity_score / global.productivity) * 25; total += 25; }
  if (user.mood_score !== null && global.mood)                 { points += (user.mood_score / global.mood) * 25; total += 25; }
  if (user.energy_score !== null && global.energy)             { points += (user.energy_score / global.energy) * 25; total += 25; }
  if (user.task_completion !== null && global.task_completion) { points += (user.task_completion / global.task_completion) * 25; total += 25; }
  if (total === 0) return null;
  return Math.min(99, Math.round((points / total) * 100));
}

function buildEncouragement(rank, comparisons) {
  if (rank === null) return 'اجمع بيانات أكتر لتعرف مكانك بين المستخدمين.';
  const above = comparisons.filter(c => c.status === 'above_avg').length;
  if (rank >= 80) return `أنت في أفضل ${100 - rank}% من مستخدمي LifeFlow — أداء استثنائي! 🏆`;
  if (above >= 2) return `أنت أفضل من المتوسط في ${above} مجالات — استمر وطور الباقي! 💪`;
  if (rank >= 50) return `أداؤك فوق المتوسط — مع قليل من التركيز ستتخطى الـ 80% القادمة 🚀`;
  return `لديك فرصة رائعة للتطور — ركّز على تحسين مجال واحد هذا الأسبوع وستلاحظ الفرق 🌱`;
}

module.exports = { getGlobalInsights, getUserBenchmark };
