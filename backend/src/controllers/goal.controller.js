/**
 * Goal Controller — LifeFlow
 * ===========================
 * Raw-SQL goal store. The SQL here is written against the ACTUAL goals table
 * (Sequelize model `goal.model.js` with `underscored: true`):
 *
 *   id, user_id, title, description, category, target_date, progress, status,
 *   milestones, tags, last_update_note, goal_type, time_horizon, success_metric,
 *   linked_behaviors, linked_task_ids, source, auto_progress, priority_score,
 *   smart_criteria, eisenhower_quadrant, created_at, updated_at
 *
 * Rules that keep this file from drifting again:
 *   - timestamps are created_at / updated_at (snake_case), never createdAt
 *   - only columns listed in WRITABLE / JSON_FIELDS are ever touched
 *   - every JSON column is written as a string and parsed on read
 *
 * The same helpers are used by /api/v1/goals and by the legacy /adaptive/goals
 * routes so both surfaces read and write one table the same way.
 */
'use strict';

const { randomUUID } = require('crypto');
const logger = require('../utils/logger');

function getDb() {
  return require('../config/database').sequelize;
}

/** Columns a client may write directly. */
const WRITABLE = [
  'title', 'description', 'category', 'target_date', 'status', 'progress',
  'goal_type', 'time_horizon', 'last_update_note', 'source',
  'eisenhower_quadrant', 'priority_score', 'auto_progress',
];

/** Columns stored as JSON text. */
const JSON_FIELDS = [
  'milestones', 'tags', 'success_metric', 'smart_criteria',
  'linked_behaviors', 'linked_task_ids',
];

function tryParse(value, fallback) {
  if (value === null || value === undefined || value === '') return fallback;
  if (typeof value === 'object') return value;
  try { return JSON.parse(value); } catch { return fallback; }
}

/** Normalise a DB row for the API: parse JSON columns. */
function shape(row) {
  if (!row) return null;
  const out = { ...row };
  out.milestones       = tryParse(row.milestones, []);
  out.tags             = tryParse(row.tags, []);
  out.success_metric   = tryParse(row.success_metric, {});
  out.smart_criteria   = tryParse(row.smart_criteria, {});
  out.linked_behaviors = tryParse(row.linked_behaviors, []);
  out.linked_task_ids  = tryParse(row.linked_task_ids, []);
  return out;
}

function clampProgress(value) {
  const n = parseInt(value, 10);
  if (Number.isNaN(n)) return null;
  return Math.min(100, Math.max(0, n));
}

// ─────────────────────────────────────────────────────────────────────────────
// Data helpers (shared by both route surfaces)
// ─────────────────────────────────────────────────────────────────────────────

async function listForUser(userId, { status, category } = {}) {
  const db = getDb();
  let sql = `SELECT * FROM goals WHERE user_id = ?`;
  const params = [userId];
  if (status)   { sql += ` AND status = ?`;   params.push(status); }
  if (category) { sql += ` AND category = ?`; params.push(category); }
  sql += ` ORDER BY created_at DESC LIMIT 200`;
  const [rows] = await db.query(sql, { replacements: params });
  return rows.map(shape);
}

async function getForUser(userId, goalId) {
  const db = getDb();
  const [rows] = await db.query(
    `SELECT * FROM goals WHERE id = ? AND user_id = ?`,
    { replacements: [goalId, userId] }
  );
  return rows.length ? shape(rows[0]) : null;
}

async function createForUser(userId, body = {}) {
  const db = getDb();
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  if (!title) throw Object.assign(new Error('عنوان الهدف مطلوب'), { statusCode: 400 });

  const id  = randomUUID();
  const now = new Date().toISOString();

  const row = {
    title,
    description:      body.description ?? null,
    category:         body.category || 'general',
    target_date:      body.target_date || null,
    status:           body.status || 'active',
    progress:         clampProgress(body.progress) ?? 0,
    goal_type:        body.goal_type || 'outcome',
    time_horizon:     body.time_horizon || 'monthly',
    last_update_note: body.last_update_note ?? null,
    source:           body.source || 'user_created',
    eisenhower_quadrant: body.eisenhower_quadrant || 'important',
    priority_score:   Number.isFinite(+body.priority_score) ? +body.priority_score : 50,
    auto_progress:    body.auto_progress === false ? 0 : 1,
    milestones:       JSON.stringify(tryParse(body.milestones, [])),
    tags:             JSON.stringify(tryParse(body.tags, [])),
    success_metric:   JSON.stringify(tryParse(body.success_metric, {})),
    smart_criteria:   JSON.stringify(tryParse(body.smart_criteria, {})),
    linked_behaviors: JSON.stringify(tryParse(body.linked_behaviors ?? body.linked_habit_ids, [])),
    linked_task_ids:  JSON.stringify(tryParse(body.linked_task_ids, [])),
  };

  const cols = ['id', 'user_id', ...Object.keys(row), 'created_at', 'updated_at'];
  const vals = [id, userId, ...Object.values(row), now, now];
  const placeholders = cols.map(() => '?').join(',');

  await db.query(
    `INSERT INTO goals (${cols.join(',')}) VALUES (${placeholders})`,
    { replacements: vals }
  );

  logger.info(`[GOALS] Created goal "${title}" for user ${userId}`);
  return getForUser(userId, id);
}

async function updateForUser(userId, goalId, body = {}) {
  const db = getDb();
  const existing = await getForUser(userId, goalId);
  if (!existing) return null;

  const sets = [];
  const vals = [];

  for (const col of WRITABLE) {
    if (body[col] === undefined) continue;
    sets.push(`${col} = ?`);
    vals.push(col === 'progress' ? clampProgress(body[col]) : body[col]);
  }
  // The UI posts manual_progress; treat it as progress.
  if (body.manual_progress !== undefined && body.progress === undefined) {
    sets.push('progress = ?');
    vals.push(clampProgress(body.manual_progress));
  }
  for (const col of JSON_FIELDS) {
    const incoming = body[col] ?? (col === 'linked_behaviors' ? body.linked_habit_ids : undefined);
    if (incoming === undefined) continue;
    sets.push(`${col} = ?`);
    vals.push(JSON.stringify(tryParse(incoming, [])));
  }

  const nextProgress = body.progress !== undefined ? clampProgress(body.progress)
    : body.manual_progress !== undefined ? clampProgress(body.manual_progress)
    : null;
  if (nextProgress === 100 && existing.status !== 'completed') {
    sets.push('status = ?'); vals.push('completed');
  }

  if (sets.length === 0) return existing;

  sets.push('updated_at = ?');
  vals.push(new Date().toISOString());
  vals.push(goalId, userId);

  await db.query(
    `UPDATE goals SET ${sets.join(', ')} WHERE id = ? AND user_id = ?`,
    { replacements: vals }
  );
  return getForUser(userId, goalId);
}

async function setProgressForUser(userId, goalId, progress, note) {
  const db = getDb();
  const existing = await getForUser(userId, goalId);
  if (!existing) return null;

  const next = clampProgress(progress) ?? existing.progress ?? 0;
  const status = next === 100 ? 'completed' : (existing.status === 'completed' ? 'active' : existing.status);

  const sets = ['progress = ?', 'status = ?', 'updated_at = ?'];
  const vals = [next, status, new Date().toISOString()];
  if (note) { sets.push('last_update_note = ?'); vals.push(note); }
  vals.push(goalId, userId);

  await db.query(
    `UPDATE goals SET ${sets.join(', ')} WHERE id = ? AND user_id = ?`,
    { replacements: vals }
  );
  return getForUser(userId, goalId);
}

async function removeForUser(userId, goalId) {
  const db = getDb();
  const existing = await getForUser(userId, goalId);
  if (!existing) return null;
  await db.query(`DELETE FROM goals WHERE id = ? AND user_id = ?`, { replacements: [goalId, userId] });
  return existing;
}

// ─────────────────────────────────────────────────────────────────────────────
// HTTP handlers
// ─────────────────────────────────────────────────────────────────────────────

/** GET /api/v1/goals */
exports.listGoals = async (req, res) => {
  try {
    const goals = await listForUser(req.user.id, {
      status: req.query.status,
      category: req.query.category,
    });
    res.json({ success: true, data: goals, count: goals.length });
  } catch (error) {
    logger.error(`[GOALS] listGoals error: ${error.message}`);
    res.status(500).json({ success: false, message: 'فشل في جلب الأهداف' });
  }
};

/** POST /api/v1/goals */
exports.createGoal = async (req, res) => {
  try {
    const goal = await createForUser(req.user.id, req.body || {});
    res.status(201).json({ success: true, data: goal, message: 'تم إنشاء الهدف بنجاح ✅' });
  } catch (error) {
    logger.error(`[GOALS] createGoal error: ${error.message}`);
    res.status(error.statusCode || 500).json({ success: false, message: error.statusCode ? error.message : 'فشل في إنشاء الهدف' });
  }
};

/** GET /api/v1/goals/:id */
exports.getGoal = async (req, res) => {
  try {
    const goal = await getForUser(req.user.id, req.params.id);
    if (!goal) return res.status(404).json({ success: false, message: 'الهدف غير موجود' });
    res.json({ success: true, data: goal });
  } catch (error) {
    logger.error(`[GOALS] getGoal error: ${error.message}`);
    res.status(500).json({ success: false, message: 'فشل في جلب الهدف' });
  }
};

/** PUT /api/v1/goals/:id */
exports.updateGoal = async (req, res) => {
  try {
    const goal = await updateForUser(req.user.id, req.params.id, req.body || {});
    if (!goal) return res.status(404).json({ success: false, message: 'الهدف غير موجود' });
    res.json({ success: true, data: goal, message: 'تم تحديث الهدف ✅' });
  } catch (error) {
    logger.error(`[GOALS] updateGoal error: ${error.message}`);
    res.status(500).json({ success: false, message: 'فشل في تحديث الهدف' });
  }
};

/** DELETE /api/v1/goals/:id */
exports.deleteGoal = async (req, res) => {
  try {
    const removed = await removeForUser(req.user.id, req.params.id);
    if (!removed) return res.status(404).json({ success: false, message: 'الهدف غير موجود' });
    res.json({ success: true, message: `تم حذف الهدف "${removed.title}" ✅` });
  } catch (error) {
    logger.error(`[GOALS] deleteGoal error: ${error.message}`);
    res.status(500).json({ success: false, message: 'فشل في حذف الهدف' });
  }
};

/** PATCH /api/v1/goals/:id/progress */
exports.updateProgress = async (req, res) => {
  try {
    const progress = req.body?.progress ?? req.body?.manual_progress;
    if (progress === undefined || Number.isNaN(parseInt(progress, 10))) {
      return res.status(400).json({ success: false, message: 'يرجى تحديد نسبة التقدم (0-100)' });
    }
    const goal = await setProgressForUser(req.user.id, req.params.id, progress, req.body?.note);
    if (!goal) return res.status(404).json({ success: false, message: 'الهدف غير موجود' });
    res.json({ success: true, data: goal, message: `تقدم الهدف: ${goal.progress}%` });
  } catch (error) {
    logger.error(`[GOALS] updateProgress error: ${error.message}`);
    res.status(500).json({ success: false, message: 'فشل في تحديث تقدم الهدف' });
  }
};

// Shared helpers — used by the legacy /adaptive/goals routes so they read the
// same table instead of a service method that never existed.
exports.helpers = { listForUser, getForUser, createForUser, updateForUser, setProgressForUser, removeForUser };
