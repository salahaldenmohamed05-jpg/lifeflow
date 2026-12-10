/**
 * Smart ordering — what should be at the top of المهام and العادات right now.
 *
 * The order is computed from the clock, not the alphabet: overdue first, then what
 * is due today and fits the hour he is actually in, then what is important. It is
 * recalculated on every read (and the screens refetch as the day moves), so a task
 * climbs the list at 4pm without anyone reordering it by hand.
 *
 * Pure functions: no DB access, no side effects. The controllers hand in rows and
 * the time context; this returns a sorted copy.
 */

'use strict';

const moment = require('moment-timezone');

const PRIORITY_WEIGHT = { urgent: 4, high: 3, medium: 2, low: 1 };

function minutesOf(hhmm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || '').trim());
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

function dueMinutes(task, tz) {
  if (!task.due_date) return null;
  const d = moment(task.due_date).tz(tz);
  if (!d.isValid()) return null;
  // A date with no time sorts to the start of its day.
  return d.hours() * 60 + d.minutes();
}

function sameDay(a, b, tz) {
  return moment(a).tz(tz).isSame(moment(b).tz(tz), 'day');
}

/**
 * Score one task for "right now". Lower score = higher on the list.
 */
function scoreTask(task, ctx) {
  const tz = ctx.timezone;
  const now = moment().tz(tz);
  const nowMin = now.hours() * 60 + now.minutes();
  const prio = PRIORITY_WEIGHT[task.priority] || PRIORITY_WEIGHT.medium;

  let bucket;
  let detail;

  const due = task.due_date ? moment(task.due_date).tz(tz) : null;

  if (due && due.isBefore(now.clone().startOf('day'))) {
    bucket = 0;                                        // overdue
    detail = now.diff(due, 'days');
  } else if (due && sameDay(due, now, tz)) {
    const dm = dueMinutes(task, tz);
    const window = dm === null ? null : dm - nowMin;
    if (window !== null && window >= 0 && window <= 120) {
      bucket = 1;                                      // due within the next two hours
      detail = window;
    } else if (window !== null && window < 0) {
      bucket = 2;                                      // due earlier today, still open
      detail = window;
    } else {
      bucket = 3;                                      // later today
      detail = window === null ? 0 : window;
    }
  } else if (!due) {
    bucket = 5;                                      // no date at all
    detail = 0;
  } else {
    bucket = 4;                                      // future date
    detail = due.diff(now, 'days');
  }

  // A task that fits the hour he is in gets a nudge up; one that does not fit
  // (a 9am task at 11pm) does not.
  const fitsNow = bucket <= 3 && (!ctx.sleep_window?.past_bedtime);
  const score = bucket * 1000 - prio * 25 + Math.min(99, Math.abs(detail || 0));
  return { bucket, score, fits_now: fitsNow, priority: prio };
}

function orderTasks(tasks, ctx) {
  if (!Array.isArray(tasks) || !ctx) return tasks || [];
  return tasks
    .map((t, i) => ({ t, i, s: scoreTask(t, ctx) }))
    .sort((a, b) => (a.s.score - b.s.score) || (a.i - b.i))
    .map(x => x.t);
}

/**
 * Habits: the ones about to break a streak come first, then habits not logged yet
 * that suit this part of the day, then the rest by streak.
 */
function scoreHabit(habit, ctx, loggedToday) {
  const streak = habit.current_streak || 0;
  const done = !!loggedToday;
  let bucket;
  if (done) bucket = 4;
  else if (streak >= 2) bucket = 0;                    // about to lose a streak
  else bucket = 1;

  const preferred = String(habit.preferred_time || habit.time_of_day || '').toLowerCase();
  const part = ctx.part_of_day?.key || 'morning';
  const suitsNow =
    (preferred === 'morning' && part === 'morning') ||
    (preferred === 'afternoon' && part === 'afternoon') ||
    (preferred === 'evening' && ['evening', 'night'].includes(part)) ||
    (preferred === 'anytime' || preferred === '');

  const score = bucket * 1000 + (suitsNow ? 0 : 200) - streak * 5;
  return { score, suits_now: suitsNow };
}

function orderHabits(habits, ctx, loggedHabitIds = []) {
  if (!Array.isArray(habits) || !ctx) return habits || [];
  const logged = new Set(loggedHabitIds);
  return habits
    .map((h, i) => ({ h, i, s: scoreHabit(h, ctx, logged.has(h.id)) }))
    .sort((a, b) => (a.s.score - b.s.score) || (a.i - b.i))
    .map(x => x.h);
}

module.exports = { orderTasks, orderHabits, scoreTask, scoreHabit, PRIORITY_WEIGHT };
