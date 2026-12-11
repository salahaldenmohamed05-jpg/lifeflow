/**
 * Task Stats — one definition of the numbers, for every screen and the assistant.
 * ===============================================================================
 * The app used to count "overdue" three different ways:
 *   • the dashboard and the tasks screen: due date before today
 *   • the assistant: any due date earlier than this moment, so a task due today
 *     at 09:00 counted as late at 10:00 and the count came out higher
 *   • the nav badge: every open task, with no label
 * So the same account showed 3, 7 and 8 next to each other. This module is the
 * single place that decides what each number means; everything else imports it.
 *
 * Overdue = still open, has a due date, and that date (in the user's timezone)
 * is before today. A task due later today is "today", not overdue.
 */

'use strict';

const moment = require('moment-timezone');

const DEFAULT_TZ = 'Africa/Cairo';

function dayKey(value, tz) {
  if (!value) return null;
  const m = moment(value);
  if (!m.isValid()) return null;
  return m.tz(tz || DEFAULT_TZ).format('YYYY-MM-DD');
}

function isDone(task) {
  return !task || task.status === 'completed';
}

/**
 * @param {Array} tasks  Task rows (Sequelize instances or plain objects)
 * @param {string} tz    IANA timezone, the user's
 */
function computeTaskStats(tasks, tz = DEFAULT_TZ) {
  const zone = tz || DEFAULT_TZ;
  const today = moment().tz(zone).format('YYYY-MM-DD');
  const list = Array.isArray(tasks) ? tasks.filter(Boolean) : [];

  const open = list.filter((t) => !isDone(t));

  const overdue = open.filter((t) => {
    const due = dayKey(t.due_date, zone);
    return Boolean(due) && due < today;
  });

  const todayTasks = open.filter((t) => {
    const due = dayKey(t.due_date, zone);
    const start = dayKey(t.start_time, zone);
    return due === today || start === today;
  });

  const completedToday = list.filter(
    (t) => isDone(t) && (dayKey(t.completed_at, zone) === today || dayKey(t.updatedAt, zone) === today)
  );

  const noDueDate = open.filter((t) => !t.due_date && !t.start_time);

  return {
    today,
    open,
    overdue,
    todayTasks,
    completedToday,
    noDueDate,
    counts: {
      total: list.length,
      open: open.length,
      overdue: overdue.length,
      today: todayTasks.length,
      completedToday: completedToday.length,
      noDueDate: noDueDate.length,
    },
  };
}

/** Calendar days between a due date and today, for "متأخرة ٣ أيام". */
function daysLate(value, tz = DEFAULT_TZ) {
  const due = dayKey(value, tz);
  if (!due) return 0;
  const today = moment().tz(tz || DEFAULT_TZ).format('YYYY-MM-DD');
  return Math.max(0, moment(today).diff(moment(due), 'days'));
}

module.exports = { computeTaskStats, daysLate, dayKey, DEFAULT_TZ };
