/**
 * Time context — one source of truth for "what time is it for this person".
 *
 * Everything time-related in the app (assistant replies, the coach, plans) reads
 * from here so nothing guesses: the real clock in his own timezone, the day of
 * the week, where he is in his day, his working hours and his sleep window, and
 * what is actually pressing right now (overdue, due today, marked important).
 *
 * The timezone comes from the user record in the database, not from a constant,
 * so travelling or changing city does not break the answers.
 */

'use strict';

const moment = require('moment-timezone');
const logger = require('../utils/logger');

const FALLBACK_TZ = 'Africa/Cairo';

const WEEKDAY_AR = {
  Sunday: 'الأحد', Monday: 'الاثنين', Tuesday: 'الثلاثاء', Wednesday: 'الأربعاء',
  Thursday: 'الخميس', Friday: 'الجمعة', Saturday: 'السبت',
};

const MONTH_AR = {
  1: 'يناير', 2: 'فبراير', 3: 'مارس', 4: 'أبريل', 5: 'مايو', 6: 'يونيو',
  7: 'يوليو', 8: 'أغسطس', 9: 'سبتمبر', 10: 'أكتوبر', 11: 'نوفمبر', 12: 'ديسمبر',
};

function safeTz(tz) {
  if (!tz || typeof tz !== 'string') return FALLBACK_TZ;
  return moment.tz.zone(tz) ? tz : FALLBACK_TZ;
}

function parseHHMM(value, fallback) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(value || '').trim());
  if (!m) return fallback;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return fallback;
  return { h, m: min };
}

function minutesOfDay(value, fallbackMinutes) {
  // fallbackMinutes is already in minutes, so it must not go through parseHHMM
  // (which expects "HH:MM"). A missing profile value used to produce NaN here.
  const t = parseHHMM(value, null);
  return t ? t.h * 60 + t.m : fallbackMinutes;
}

function partOfDay(hour) {
  if (hour < 5) return { key: 'late_night', ar: 'آخر الليل' };
  if (hour < 12) return { key: 'morning', ar: 'صباحاً' };
  if (hour < 17) return { key: 'afternoon', ar: 'بعد الظهر' };
  if (hour < 21) return { key: 'evening', ar: 'مساءً' };
  return { key: 'night', ar: 'بالليل' };
}

/**
 * Build the time context for a user.
 * @param {string} userId
 * @param {string} [tzOverride] explicit timezone (request-level), else the user's stored one
 */
async function forUser(userId, tzOverride = null) {
  let user = null;
  try {
    const User = require('../models/user.model');
    user = await User.findByPk(userId, {
      attributes: ['name', 'timezone', 'sleep_time', 'work_start_time', 'work_end_time'],
    });
  } catch (e) {
    logger.warn(`[TIME] could not read user ${userId}: ${e.message}`);
  }

  const tz = safeTz(tzOverride || user?.timezone || FALLBACK_TZ);
  const now = moment().tz(tz);
  const hour = now.hour();
  const minute = now.minute();
  const nowMin = hour * 60 + minute;

  const sleepAt = minutesOfDay(user?.sleep_time, 23 * 60);
  const workStart = minutesOfDay(user?.work_start_time, 9 * 60);
  const workEnd = minutesOfDay(user?.work_end_time, 17 * 60);

  // Before 5am he is still up after his bedtime, even though the next 23:00 is
  // 18 hours away — the arithmetic alone would call that "plenty of time left".
  const lateNight = nowMin < 5 * 60;
  const minutesToSleep = lateNight
    ? -((1440 - sleepAt) + nowMin)                 // negative = minutes since bedtime
    : sleepAt - nowMin;
  const minutesLeftToday = Math.max(0, 1440 - nowMin);
  const withinWork = nowMin >= workStart && nowMin < workEnd;
  const awakeMinutesLeft = lateNight ? 0 : Math.max(0, minutesToSleep);

  return {
    timezone: tz,
    timezone_source: tzOverride ? 'request' : (user?.timezone ? 'profile' : 'fallback'),
    now_iso: now.toISOString(),
    local_time: now.format('HH:mm'),
    local_time_12h: now.format('h:mm A'),
    date: now.format('YYYY-MM-DD'),
    weekday_en: now.format('dddd'),
    weekday_ar: WEEKDAY_AR[now.format('dddd')] || now.format('dddd'),
    date_ar: `${now.date()} ${MONTH_AR[now.month() + 1]} ${now.year()}`,   // moment months are 0-based
    part_of_day: partOfDay(hour),
    is_weekend: [5, 6].includes(now.isoWeekday()),   // Friday/Saturday in Egypt
    working_hours: {
      start: user?.work_start_time || '09:00',
      end: user?.work_end_time || '17:00',
      within: withinWork,
    },
    sleep_window: {
      bedtime: user?.sleep_time || '23:00',
      minutes_until: minutesToSleep,                 // can be negative
      past_bedtime: minutesToSleep < 0,
    },
    minutes_left_today: minutesLeftToday,
    awake_minutes_left: awakeMinutesLeft,
  };
}

/**
 * What is actually pressing right now, from his own data.
 */
async function prioritiesFor(userId, tz) {
  try {
    const Task = require('../models/task.model');
    const tasks = await Task.findAll({ where: { user_id: userId } }).catch(() => []);
    const open = tasks.filter(t => t.status !== 'completed');
    const now = moment().tz(safeTz(tz));
    const endOfDay = now.clone().endOf('day');
    const startOfDay = now.clone().startOf('day');

    const overdue = open.filter(t => t.due_date && moment(t.due_date).isBefore(startOfDay));
    const dueToday = open.filter(t => t.due_date && moment(t.due_date).isBetween(startOfDay, endOfDay, null, '[]'));
    const important = open.filter(t => t.priority === 'high');

    return {
      open: open.length,
      overdue: overdue.length,
      overdue_titles: overdue.slice(0, 3).map(t => t.title),
      due_today: dueToday.length,
      due_today_titles: dueToday.slice(0, 3).map(t => t.title),
      high_priority: important.length,
      high_priority_titles: important.slice(0, 3).map(t => t.title),
      top: (overdue[0] || important[0] || dueToday[0] || open[0])?.title || null,
    };
  } catch (e) {
    logger.warn(`[TIME] priorities failed: ${e.message}`);
    return null;
  }
}

/**
 * The block we hand to a model, so it plans against the real clock.
 */
function promptBlock(ctx, priorities = null) {
  if (!ctx) return '';
  const lines = [
    'الوقت الحقيقي دلوقتي (استخدمه زي ما هو، ممنوع تخمّن وقت تاني):',
    `- الساعة: ${ctx.local_time} (${ctx.local_time_12h}) — ${ctx.part_of_day.ar}`,
    `- اليوم: ${ctx.weekday_ar} ${ctx.date_ar} (${ctx.weekday_en})`,
    `- التوقيت: ${ctx.timezone}${ctx.timezone_source === 'profile' ? ' (من بروفايله)' : ''}`,
    `- ساعات شغله: ${ctx.working_hours.start}–${ctx.working_hours.end}${ctx.working_hours.within ? ' (دلوقتي داخل الشغل)' : ' (دلوقتي برّه الشغل)'}`,
    `- موعد نومه: ${ctx.sleep_window.bedtime}${ctx.sleep_window.past_bedtime ? ' (فات موعد نومه)' : ` (فاضل ${ctx.sleep_window.minutes_until} دقيقة)`}`,
    `- فاضل من يومه: ${ctx.minutes_left_today} دقيقة، منها ${ctx.awake_minutes_left} دقيقة قبل النوم`,
  ];
  if (priorities) {
    lines.push('', 'المهم دلوقتي من بياناته:');
    lines.push(`- متأخر: ${priorities.overdue}${priorities.overdue_titles.length ? ' — ' + priorities.overdue_titles.join(' / ') : ''}`);
    lines.push(`- مستحق النهاردة: ${priorities.due_today}${priorities.due_today_titles.length ? ' — ' + priorities.due_today_titles.join(' / ') : ''}`);
    lines.push(`- أولوية عالية: ${priorities.high_priority}${priorities.high_priority_titles.length ? ' — ' + priorities.high_priority_titles.join(' / ') : ''}`);
    if (priorities.top) lines.push(`- أهم حاجة: "${priorities.top}"`);
  }
  lines.push(
    '',
    'قواعد الوقت اللي لازم تلتزم بها:',
    '- أي خطة اقترحها لازم تدخل في الوقت الفاضل فعلاً. لو فاضل ٣٠ دقيقة قبل نومه، متقترحش عليه ٣ ساعات شغل.',
    '- بعد موعد نومه أو في آخر الليل: اقترح حاجة صغيرة أو راحة أو تأجيل لبكرة، ومتقولوش يبدأ شغل طويل.',
    '- برّه ساعات شغله: متتكلمش كأنه في وسط الشغل.',
    '- التحية حسب الساعة بالظبط: من الفجر لحد ١٢ الظهر "صباح الخير"، من ١٢ لـ ٥ العصر "نهارك سعيد" أو بدون تحية خالص، بعد ٥ العصر "مساء الخير". ممنوع تقول "مساء الخير" قبل ٥ العصر أو "صباح الخير" بعد الظهر.',
  );
  return lines.join('\n');
}

module.exports = {
  forUser,
  prioritiesFor,
  promptBlock,
  safeTz,
  partOfDay,
  FALLBACK_TZ,
};
