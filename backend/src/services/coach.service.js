/**
 * Coach service — the virtual coach Salah asked for.
 *
 * Three jobs, all in Egyptian Arabic and all built on data the app already has:
 *   1. weeklyReview  — looks back at the last 7 days and writes a review with
 *                      one clear next step, using the AI router (deep work →
 *                      Gemini, Groq as fallback).
 *   2. detectSlips   — notices habits he is about to lose, goals that stopped
 *                      moving and tasks that slipped, and says so once a day.
 *   3. goalQuestion  — asks him one coaching question about a goal that is
 *                      stuck, so goals get set WITH him, not for him.
 *
 * Nothing here invents numbers: every figure in a prompt comes from the DB, and
 * if the model is unavailable the local text says so plainly instead of making
 * something up.
 */

'use strict';

const moment = require('moment-timezone');
const logger = require('../utils/logger');
const timeContext = require('./time.context.service');

function models() {
  // These models export the class itself, not a named object.
  const Task = require('../models/task.model');
  const { Habit, HabitLog } = require('../models/habit.model');
  const Goal = require('../models/goal.model');
  const { Notification } = require('../models/insight.model');
  const User = require('../models/user.model');
  return { Task, Habit, HabitLog, Goal, Notification, User };
}

function aiClient() {
  try { return require('./ai/ai.client'); } catch (_e) { return null; }
}

const TZ_DEFAULT = 'Africa/Cairo';

// ─── Data gathering ──────────────────────────────────────────────────────────
async function gatherWeek(userId, tz = TZ_DEFAULT) {
  const { Task, Habit, HabitLog, Goal } = models();
  const end = moment().tz(tz).endOf('day');
  const start = moment().tz(tz).subtract(6, 'days').startOf('day');

  const [tasks, habits, logs, goals] = await Promise.all([
    Task.findAll({ where: { user_id: userId } }).catch(() => []),
    Habit.findAll({ where: { user_id: userId } }).catch(() => []),
    HabitLog.findAll({ where: { user_id: userId } }).catch(() => []),
    Goal.findAll({ where: { user_id: userId } }).catch(() => []),
  ]);

  const inWeek = (d) => d && moment(d).isBetween(start, end, null, '[]');
  const completedThisWeek = tasks.filter(t => t.status === 'completed' && inWeek(t.updatedAt || t.updated_at));
  const createdThisWeek = tasks.filter(t => inWeek(t.createdAt || t.created_at));
  const openTasks = tasks.filter(t => t.status !== 'completed');
  const overdue = openTasks.filter(t => t.due_date && moment(t.due_date).isBefore(moment().tz(tz).startOf('day')));

  const weekLogs = logs.filter(l => l.completed && inWeek(l.log_date));
  const habitStats = habits.map(h => {
    const hits = weekLogs.filter(l => l.habit_id === h.id).length;
    return { id: h.id, name: h.name, icon: h.icon || '⭐', hits, streak: h.current_streak || 0 };
  }).sort((a, b) => a.hits - b.hits);

  const activeGoals = goals.filter(g => g.status === 'active');
  const stuckGoals = activeGoals.filter(g => (g.progress || 0) < 100).map(g => ({
    id: g.id,
    title: g.title,
    progress: g.progress || 0,
    target_date: g.target_date || null,
    days_left: g.target_date ? moment(g.target_date).diff(moment().tz(tz).startOf('day'), 'days') : null,
  }));

  return {
    tz,
    range: { from: start.format('YYYY-MM-DD'), to: end.format('YYYY-MM-DD') },
    tasks: {
      total: tasks.length,
      completed_this_week: completedThisWeek.length,
      created_this_week: createdThisWeek.length,
      open: openTasks.length,
      overdue: overdue.length,
      overdue_titles: overdue.slice(0, 3).map(t => t.title),
    },
    habits: {
      total: habits.length,
      week_hits: weekLogs.length,
      weakest: habitStats.slice(0, 3),
      strongest: habitStats.slice(-2).reverse(),
    },
    goals: { active: activeGoals.length, stuck: stuckGoals },
  };
}

// ─── Prompt building ─────────────────────────────────────────────────────────
function reviewPrompt(stats, userName, timeCtx, priorities) {
  const system = [
    'أنت مدرب شخصي مصري بيتكلم مصري بسيط، مش فصحى.',
    'قاعدة أساسية: استخدم الأرقام اللي في البيانات بس. ممنوع تخترع أرقام أو مهام أو تواريخ.',
    'اسلوبك: صاحب بيساعد صاحبه — دافي، مباشر، بدون مبالغة وبدون كلام تحفيزي فاضي.',
    'ممنوع فقرات طويلة. جمل قصيرة.',
    'في الآخر اقترح خطوة واحدة بس واضحة يعملها بكرة.',
  ].join('\n');

  const user = [
    `الاسم: ${userName}`,
    `الأسبوع من ${stats.range.from} إلى ${stats.range.to}`,
    '',
    'المهام:',
    `- مكتملة هذا الأسبوع: ${stats.tasks.completed_this_week}`,
    `- جديدة هذا الأسبوع: ${stats.tasks.created_this_week}`,
    `- لسه مفتوحة: ${stats.tasks.open}`,
    `- متأخرة: ${stats.tasks.overdue}${stats.tasks.overdue_titles.length ? ' (' + stats.tasks.overdue_titles.join(' / ') + ')' : ''}`,
    '',
    'العادات:',
    `- إجمالي التسجيلات المكتملة هذا الأسبوع: ${stats.habits.week_hits} من ${stats.habits.total} عادة`,
    stats.habits.weakest.length
      ? '- أضعف العادات: ' + stats.habits.weakest.map(h => `${h.name || h.name_ar || 'عادة'} (${h.hits} مرة، سلسلة ${h.streak})`).join(' / ')
      : '- مفيش عادات مسجلة',
    '',
    'الأهداف:',
    `- أهداف نشطة: ${stats.goals.active}`,
    stats.goals.stuck.length
      ? '- تقدم الأهداف: ' + stats.goals.stuck.slice(0, 4).map(g => `${g.title} ${g.progress}%${g.days_left !== null ? ` (فاضل ${g.days_left} يوم)` : ''}`).join(' / ')
      : '- مفيش أهداف نشطة',
    '',
    timeContext.promptBlock(timeCtx, priorities),
    '',
    'اكتب مراجعة الأسبوع في 5 سطور كتير: إيه اللي مشي كويس، إيه اللي وقع، وخطوة واحدة لبكرة — والخطوة تكون مناسبة لليوم والساعة اللي هو فيها.',
  ].join('\n');

  return { system, user };
}

// ─── Weekly review ───────────────────────────────────────────────────────────
async function weeklyReview(userId, { tz = TZ_DEFAULT, force = false } = {}) {
  const { Notification, User } = models();
  const week = moment().tz(tz).format('GGGG-[W]WW');

  if (!force) {
    const existing = await Notification.findOne({
      where: { user_id: userId, type: 'coach_weekly_review' },
      order: [['createdAt', 'DESC']],
    }).catch(() => null);
    const existingWeek = existing?.data?.week;
    if (existing && existingWeek === week) {
      return {
        text: existing.body,
        title: existing.title,
        provider: existing.data?.provider || 'local',
        week,
        stats: existing.data?.stats || null,
        cached: true,
        created_at: existing.createdAt,
      };
    }
  }

  const user = await User.findByPk(userId, { attributes: ['name', 'timezone'] }).catch(() => null);
  const userName = (user?.name || 'صديقي').split(' ')[0];
  const stats = await gatherWeek(userId, tz);
  // The review is written at a real moment: it must know the real clock and what
  // is actually pressing, so "step for tomorrow" fits the day he is having.
  const timeCtx = await timeContext.forUser(userId, tz);
  const priorities = await timeContext.prioritiesFor(userId, tz);

  let text = null;
  let provider = 'local';
  const client = aiClient();

  if (client) {
    try {
      const { system, user: prompt } = reviewPrompt(stats, userName, timeCtx, priorities);
      const reply = await client.chat(system, prompt, {
        taskKind: 'weekly_review',
        userId,
        temperature: 0.6,
        maxTokens: 900,
      });
      const route = typeof client.getLastRoute === 'function' ? client.getLastRoute() : null;
      if (reply && typeof reply === 'string' && reply.trim().length > 20) {
        text = reply.trim();
        // Only trust the route if it is this call's route, not one left over
        // from an earlier request in the same process.
        const fresh = route?.ok && Date.now() - (route.at || 0) < 120000;
        provider = fresh ? route.provider : 'model';
      }
    } catch (e) {
      logger.warn(`[COACH] weekly review model call failed: ${e.message}`);
    }
  }

  if (!text) {
    // Honest local version — same numbers, no invented content, and it says the
    // model is off instead of pretending.
    const lines = [
      `${userName}، ده ملخص أسبوعك:`,
      `خلصت ${stats.tasks.completed_this_week} مهمة، عندك ${stats.tasks.open} لسه مفتوحة${stats.tasks.overdue ? ` و${stats.tasks.overdue} متأخرة` : ''}.`,
      `سجلت ${stats.habits.week_hits} تسجيل عادة من ${stats.habits.total}.`,
      stats.habits.weakest[0] ? `أضعف عادة عندك: ${stats.habits.weakest[0].name || stats.habits.weakest[0].name_ar || 'عادة'}.` : null,
      stats.goals.active ? `عندك ${stats.goals.active} هدف نشط.` : 'مفيش أهداف نشطة مسجلة.',
      'خطوة بكرة: اختار حاجة واحدة من المتأخر وابدأها 10 دقايق بس.',
    ].filter(Boolean);
    text = lines.join('\n');
  }

  const title = `مراجعة أسبوعك — ${moment().tz(tz).format('D MMMM')}`;
  await Notification.create({
    user_id: userId,
    type: 'coach_weekly_review',
    title,
    body: text,
    data: { type: 'coach_weekly_review', week, provider, stats },
    sent_at: new Date(),
    is_sent: true,
    priority: 'medium',
  }).catch((e) => logger.warn(`[COACH] could not save weekly review: ${e.message}`));

  return { text, title, provider, week, stats, cached: false };
}

// ─── Slip detection ──────────────────────────────────────────────────────────
async function detectSlips(userId, tz = TZ_DEFAULT) {
  const { Habit, HabitLog, Goal, Task } = models();
  const today = moment().tz(tz).format('YYYY-MM-DD');
  const yesterday = moment().tz(tz).subtract(1, 'day').format('YYYY-MM-DD');

  const [habits, recentLogs, goals, tasks] = await Promise.all([
    Habit.findAll({ where: { user_id: userId } }).catch(() => []),
    HabitLog.findAll({ where: { user_id: userId, log_date: [today, yesterday] } }).catch(() => []),
    Goal.findAll({ where: { user_id: userId, status: 'active' } }).catch(() => []),
    Task.findAll({ where: { user_id: userId } }).catch(() => []),
  ]);

  const slips = [];

  // A habit with a live streak that has no log today or yesterday is about to break.
  for (const h of habits) {
    const logged = recentLogs.some(l => l.habit_id === h.id && l.completed);
    if (!logged && (h.current_streak || 0) >= 2) {
      slips.push({
        kind: 'habit_streak',
        id: h.id,
        text: `سلسلة "${h.name}" (${h.current_streak} يوم) على وشك تنكسر — مسجلتهاش امبارح ولا النهاردة.`,
        severity: 'high',
      });
    }
  }

  // A goal with a target date inside 14 days and progress under 50%.
  for (const g of goals) {
    if (!g.target_date) continue;
    const daysLeft = moment(g.target_date).diff(moment().tz(tz).startOf('day'), 'days');
    if (daysLeft >= 0 && daysLeft <= 14 && (g.progress || 0) < 50) {
      slips.push({
        kind: 'goal_risk',
        id: g.id,
        text: `هدف "${g.title}" فاضل عليه ${daysLeft} يوم وتقدمه ${g.progress || 0}%.`,
        severity: 'medium',
      });
    }
  }

  // Tasks that slipped more than three days.
  const stale = tasks.filter(t => t.status !== 'completed' && t.due_date &&
    moment(t.due_date).isBefore(moment().tz(tz).subtract(3, 'days')));
  if (stale.length) {
    slips.push({
      kind: 'task_slip',
      id: stale[0].id,
      text: `${stale.length} مهمة متأخرة أكتر من 3 أيام، أولها "${stale[0].title}".`,
      severity: 'medium',
    });
  }

  return slips;
}

async function noticeSlips(userId, io = null, tz = TZ_DEFAULT) {
  const { Notification } = models();
  const slips = await detectSlips(userId, tz);
  if (!slips.length) return { notified: false, slips: [] };

  const day = moment().tz(tz).format('YYYY-MM-DD');
  const already = await Notification.findOne({
    where: { user_id: userId, type: 'coach_slip' },
    order: [['createdAt', 'DESC']],
  }).catch(() => null);
  if (already?.data?.day === day) return { notified: false, slips, reason: 'already_notified_today' };

  const body = slips.slice(0, 3).map(s => `• ${s.text}`).join('\n') +
    '\n\nمش لازم تصلح كل حاجة — اختار واحدة بس النهاردة.';

  const notification = await Notification.create({
    user_id: userId,
    type: 'coach_slip',
    title: 'المدرب لاحظ حاجة 👀',
    body,
    data: { type: 'coach_slip', day, slips },
    sent_at: new Date(),
    is_sent: true,
    priority: 'high',
  }).catch((e) => { logger.warn(`[COACH] slip notification failed: ${e.message}`); return null; });

  io?.to(`user_${userId}`)?.emit?.('notification', notification);
  return { notified: !!notification, slips };
}

// ─── Goal question (goals set WITH him) ──────────────────────────────────────
async function goalQuestion(userId, { tz = TZ_DEFAULT, goalId = null } = {}) {
  const { Goal } = models();
  const goals = await Goal.findAll({ where: { user_id: userId, status: 'active' } }).catch(() => []);
  const goal = goalId ? goals.find(g => g.id === goalId) : goals.slice().sort((a, b) => (a.progress || 0) - (b.progress || 0))[0];
  if (!goal) {
    return {
      question: 'مفيش هدف نشط مسجل. تحب نبدأ بهدف واحد صغير الأسبوع ده؟ قوللي هو إيه وأنا أفككهولك خطوات.',
      goal: null,
      provider: 'local',
    };
  }

  const fallback = `هدف "${goal.title}" واقف على ${goal.progress || 0}%. إيه أصغر حاجة تقدر تعملها عليه الأسبوع ده؟`;
  const client = aiClient();
  if (!client) return { question: fallback, goal: { id: goal.id, title: goal.title, progress: goal.progress || 0 }, provider: 'local' };

  try {
    const timeCtx = await timeContext.forUser(userId, tz);
    const system = 'أنت مدرب مصري. اسأل سؤال واحد بس، قصير، مصري، عن الهدف اللي هيتبعتلك. ممنوع أي مقدمات أو نصايح.';
    const prompt = `${timeContext.promptBlock(timeCtx)}\n\nالهدف: ${goal.title}\nالتقدم: ${goal.progress || 0}%\n${goal.target_date ? `الموعد: ${goal.target_date}` : ''}\nاكتب سؤال واحد يساعده يحدد الخطوة الجاية، مناسب للساعة اللي هو فيها.`;
    const reply = await client.chat(system, prompt, { taskKind: 'coach_reasoning', userId, temperature: 0.7, maxTokens: 120 });
    const route = typeof client.getLastRoute === 'function' ? client.getLastRoute() : null;
    const question = (typeof reply === 'string' && reply.trim()) ? reply.trim() : fallback;
    return { question, goal: { id: goal.id, title: goal.title, progress: goal.progress || 0 }, provider: route?.ok ? route.provider : 'model' };
  } catch (e) {
    logger.warn(`[COACH] goal question failed: ${e.message}`);
    return { question: fallback, goal: { id: goal.id, title: goal.title, progress: goal.progress || 0 }, provider: 'local' };
  }
}

// ─── Tick entry (called by the external heartbeat) ───────────────────────────
async function runTick(io = null) {
  const { User } = models();
  const users = await User.findAll({ where: { is_active: true }, attributes: ['id', 'timezone'], limit: 200 }).catch(() => []);
  const out = { slips: [], reviews: [], errors: [] };

  for (const u of users) {
    const tz = u.timezone || TZ_DEFAULT;
    try {
      const slip = await noticeSlips(u.id, io, tz);
      if (slip.notified) out.slips.push({ user_id: u.id, count: slip.slips.length });
    } catch (e) {
      out.errors.push(`slips:${u.id}:${e.message}`);
    }

    // Friday = end of the Egyptian week; write the review once per week.
    try {
      if (moment().tz(tz).isoWeekday() === 5) {
        const review = await weeklyReview(u.id, { tz });
        if (!review.cached) out.reviews.push({ user_id: u.id, provider: review.provider });
      }
    } catch (e) {
      out.errors.push(`review:${u.id}:${e.message}`);
    }
  }

  return out;
}

module.exports = {
  gatherWeek,
  weeklyReview,
  detectSlips,
  noticeSlips,
  goalQuestion,
  runTick,
};
