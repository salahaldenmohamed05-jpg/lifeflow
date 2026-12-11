/**
 * VA Agent — the assistant as a person, not a chat box.
 * =====================================================
 * One brain on top of what already exists (assistant routes, chat sessions,
 * proactive monitor, scheduler, notifications/push). It adds the four things
 * that were missing:
 *
 *   1. It starts the conversation (morning plan, evening check-in, nudges).
 *   2. It asks about his day and changes the plan from the answer.
 *   3. It remembers what he said, across sessions, and uses it later.
 *   4. It does the work: create / move / complete tasks, set reminders,
 *      plan the week, log mood.
 *
 * Honesty about the model:
 *   With GEMINI_API_KEY (or GROQ_API_KEY) set, every reply comes from the model
 *   and `source: 'model'`. Without a key, the agent still runs — it answers from
 *   a rule-based Egyptian-Arabic brain and reports `source: 'template'` — so the
 *   UI and the tests can tell the two apart instead of pretending.
 */
'use strict';

const { v4: uuidv4 } = require('uuid');
const { Op } = require('sequelize');
const moment = require('moment-timezone');
const { sequelize } = require('../config/database');
const logger = require('../utils/logger');

const TZ = 'Africa/Cairo';
const MAX_INITIATIONS_PER_DAY = 2;
const QUIET_AFTER_USER_HOURS = 4;

// ─────────────────────────────────────────────────────────────────────────────
// Storage — three small tables, created once, dialect-safe
// ─────────────────────────────────────────────────────────────────────────────
let schemaReady = null;

async function ensureSchema() {
  if (schemaReady) return schemaReady;
  schemaReady = (async () => {
    const ddl = [
      `CREATE TABLE IF NOT EXISTS va_memories (
         id TEXT PRIMARY KEY,
         user_id TEXT NOT NULL,
         fact TEXT NOT NULL,
         kind TEXT,
         source TEXT,
         created_at TEXT,
         last_used_at TEXT
       )`,
      `CREATE TABLE IF NOT EXISTS va_commitments (
         id TEXT PRIMARY KEY,
         user_id TEXT NOT NULL,
         text TEXT NOT NULL,
         due_date TEXT,
         status TEXT DEFAULT 'pending',
         asked_at TEXT,
         created_at TEXT
       )`,
      `CREATE TABLE IF NOT EXISTS va_checkins (
         id TEXT PRIMARY KEY,
         user_id TEXT NOT NULL,
         question TEXT,
         answer TEXT,
         mood TEXT,
         created_at TEXT,
         answered_at TEXT
       )`,
      `CREATE TABLE IF NOT EXISTS va_state (
         user_id TEXT PRIMARY KEY,
         last_user_message_at TEXT,
         last_initiated_at TEXT,
         initiated_day TEXT,
         initiated_count INTEGER DEFAULT 0,
         last_window TEXT
       )`,
    ];
    for (const sql of ddl) {
      try { await sequelize.query(sql); } catch (e) { logger.warn(`[VA] schema: ${e.message}`); }
    }
  })();
  return schemaReady;
}

async function q(sql, replacements) {
  await ensureSchema();
  const [rows] = await sequelize.query(sql, { replacements });
  return rows;
}

const nowIso = () => new Date().toISOString();
// Task.due_date comes back as a Date on SQLite and as 'YYYY-MM-DD' on Postgres;
// compare both the same way or "today" silently looks empty.
const dstr = (v) => (v ? moment(v).tz(TZ).format('YYYY-MM-DD') : null);
const today = () => moment().tz(TZ).format('YYYY-MM-DD');

// ─────────────────────────────────────────────────────────────────────────────
// Memory
// ─────────────────────────────────────────────────────────────────────────────
const STOP = new Set(['انا', 'أنت', 'في', 'على', 'من', 'الى', 'إلى', 'عن', 'مع', 'ده', 'دي', 'كل', 'لو', 'كان', 'هو', 'هي', 'بس', 'يعني', 'بقي', 'بقى']);

function words(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(w => w.length > 2 && !STOP.has(w));
}

async function remember(userId, fact, kind = 'fact', source = 'chat') {
  const clean = String(fact || '').trim();
  if (clean.length < 4) return null;
  const existing = await q(
    `SELECT id FROM va_memories WHERE user_id = ? AND lower(fact) = lower(?) LIMIT 1`,
    [userId, clean]
  );
  if (existing.length) return null;
  const id = uuidv4();
  await q(
    `INSERT INTO va_memories (id, user_id, fact, kind, source, created_at) VALUES (?,?,?,?,?,?)`,
    [id, userId, clean, kind, source, nowIso()]
  );
  return { id, fact: clean, kind };
}

/** Pick the memories worth putting in front of the model for this message. */
async function recall(userId, message = '', limit = 8) {
  const rows = await q(
    `SELECT id, fact, kind, last_used_at FROM va_memories WHERE user_id = ? ORDER BY created_at DESC LIMIT 60`,
    [userId]
  );
  if (!rows.length) return [];
  const terms = new Set(words(message));
  const scored = rows.map((r) => {
    const w = words(r.fact);
    let score = 0;
    for (const t of w) if (terms.has(t)) score += 2;
    if (score === 0) score = 0.1; // recent-but-unrelated memories still add tone
    return { ...r, score };
  }).sort((a, b) => b.score - a.score).slice(0, limit);

  const ids = scored.map(s => s.id);
  if (ids.length) {
    const marks = ids.map(() => '?').join(',');
    await q(`UPDATE va_memories SET last_used_at = ? WHERE id IN (${marks})`, [nowIso(), ...ids]).catch(() => {});
  }
  return scored;
}

async function listMemories(userId) {
  return q(`SELECT id, fact, kind, created_at FROM va_memories WHERE user_id = ? ORDER BY created_at DESC LIMIT 100`, [userId]);
}

async function forgetMemory(userId, id) {
  await q(`DELETE FROM va_memories WHERE user_id = ? AND id = ?`, [userId, id]);
  return true;
}

// ─────────────────────────────────────────────────────────────────────────────
// Context — what the agent knows about him right now
// ─────────────────────────────────────────────────────────────────────────────
async function buildContext(userId) {
  const Task = require('../models/task.model');
  const { Habit } = require('../models/habit.model');
  const MoodEntry = require('../models/mood.model');
  const Goal = require('../models/goal.model');

  const day = today();
  const tomorrow = moment().tz(TZ).add(1, 'day').format('YYYY-MM-DD');

  const [openTasks, doneToday, habits, moods, goals, pendingCommitments, state] = await Promise.all([
    Task.findAll({
      where: { user_id: userId, status: { [Op.in]: ['pending', 'in_progress'] } },
      order: [['due_date', 'ASC']],
      limit: 25,
      attributes: ['id', 'title', 'due_date', 'due_time', 'priority', 'status', 'category'],
    }).catch(() => []),
    Task.count({ where: { user_id: userId, status: 'completed', completed_at: { [Op.gte]: `${day}T00:00:00` } } }).catch(() => 0),
    Habit.findAll({ where: { user_id: userId, is_active: true }, limit: 20, attributes: ['id', 'name', 'current_streak', 'target_time'] }).catch(() => []),
    MoodEntry.findAll({ where: { user_id: userId }, order: [['entry_date', 'DESC']], limit: 7, attributes: ['entry_date', 'mood_score', 'energy_level'] }).catch(() => []),
    Goal.findAll({ where: { user_id: userId, status: 'active' }, limit: 10, attributes: ['id', 'title', 'target_date', 'progress'] }).catch(() => []),
    q(`SELECT id, text, due_date FROM va_commitments WHERE user_id = ? AND status = 'pending' ORDER BY due_date ASC LIMIT 10`, [userId]).catch(() => []),
    q(`SELECT * FROM va_state WHERE user_id = ? LIMIT 1`, [userId]).catch(() => []),
  ]);

  const overdue = openTasks.filter(t => dstr(t.due_date) && dstr(t.due_date) < day);
  const dueToday = openTasks.filter(t => dstr(t.due_date) === day);

  return {
    now: moment().tz(TZ).format('YYYY-MM-DD HH:mm'),
    day,
    tomorrow,
    tasks: openTasks.map(t => ({ id: t.id, title: t.title, due: dstr(t.due_date), time: t.due_time, priority: t.priority })),
    dueToday: dueToday.length,
    overdue: overdue.map(t => ({ id: t.id, title: t.title, due: dstr(t.due_date) })),
    completedToday: doneToday,
    habits: habits.map(h => ({ id: h.id, name: h.name || h.name_ar || 'عادة', streak: h.current_streak })),
    moods: moods.map(m => ({ date: m.entry_date, score: m.mood_score, energy: m.energy_level })),
    goals: goals.map(g => ({ id: g.id, title: g.title, target: g.target_date, progress: g.progress })),
    commitments: pendingCommitments,
    state: state[0] || null,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Model access
// ─────────────────────────────────────────────────────────────────────────────
function modelAvailable() {
  return !!(process.env.GEMINI_API_KEY || process.env.GROQ_API_KEY || process.env.OPENAI_API_KEY);
}

function persona(ctx, memories) {
  return `انت "لَيف" — المساعد الشخصي بتاع ${ctx.name || 'صاحب الحساب'} جوه تطبيق LifeFlow.
بتتكلم مصري عادي زي صاحب بيفهمه، مش روبوت ومش فصحى. جمل قصيرة، دافية، من غير مبالغة ولا رموز كتير.
قاعدة أساسية: متقولش إنك عملت حاجة وانت معملهاش. لو عايز تعمل حاجة، حطها في actions وهي هتتنفذ فعلاً.

الوقت دلوقتي: ${ctx.now} (${TZ}).
المهام المفتوحة: ${JSON.stringify(ctx.tasks.slice(0, 12))}
متأخرة: ${JSON.stringify(ctx.overdue.slice(0, 5))}
اتعمل النهاردة: ${ctx.completedToday}
العادات: ${JSON.stringify(ctx.habits.slice(0, 8))}
آخر مزاج: ${JSON.stringify(ctx.moods.slice(0, 3))}
الأهداف: ${JSON.stringify(ctx.goals.slice(0, 5))}
وعود قالها قبل كده: ${JSON.stringify(ctx.commitments)}

اللي فاكره عنه من كلامه قبل كده:
${memories.length ? memories.map(m => `- ${m.fact}`).join('\n') : '- (لسه مفيش)'}

ردّك لازم يكون JSON بس، بالشكل ده بالظبط:
{"reply":"الرد المصري","actions":[],"memory":[]}

الـ actions المسموحة:
{"type":"create_task","title":"...","due_date":"YYYY-MM-DD","due_time":"HH:mm","priority":"low|medium|high|urgent"}
{"type":"complete_task","title":"..."} أو {"type":"complete_task","task_id":"..."}
{"type":"move_task","title":"...","due_date":"YYYY-MM-DD"}
{"type":"remind","text":"...","at":"YYYY-MM-DD HH:mm"}
{"type":"plan_day","tasks":[{"title":"...","due_time":"HH:mm","priority":"medium"}]}
{"type":"log_mood","score":1-10}

في memory حط أي حاجة قالها عن نفسه وتستاهل تفتكرها (تفضيلات، مواعيده، حالته، وعود): [{"fact":"...","kind":"preference|person|commitment|health"}]
لو مفيش، سيبها [].
متحطش أكتر من 3 actions في الرد الواحد.`;
}

function parseModelJson(raw) {
  if (!raw) return null;
  let text = String(raw).trim();
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) text = fence[1].trim();
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    const parsed = JSON.parse(text.slice(start, end + 1));
    if (!parsed || typeof parsed.reply !== 'string') return null;
    return {
      reply: parsed.reply.trim(),
      actions: Array.isArray(parsed.actions) ? parsed.actions.slice(0, 3) : [],
      memory: Array.isArray(parsed.memory) ? parsed.memory.slice(0, 3) : [],
    };
  } catch (_e) {
    return null;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Actions — the part that actually does something
// ─────────────────────────────────────────────────────────────────────────────
async function findTask(userId, { task_id, title }) {
  const Task = require('../models/task.model');
  if (task_id) {
    const byId = await Task.findOne({ where: { id: task_id, user_id: userId } });
    if (byId) return byId;
  }
  if (!title) return null;
  const open = await Task.findAll({
    where: { user_id: userId, status: { [Op.in]: ['pending', 'in_progress'] } },
    order: [['due_date', 'ASC']],
    limit: 40,
  });
  const needle = String(title).trim();
  return open.find(t => t.title.includes(needle)) || open.find(t => needle.includes(t.title)) || null;
}

async function executeActions(userId, actions = []) {
  const Task = require('../models/task.model');
  const done = [];
  for (const a of actions) {
    try {
      if (!a || !a.type) continue;
      if (a.type === 'create_task') {
        const created = await Task.create({
          user_id: userId,
          title: String(a.title || '').slice(0, 200) || 'مهمة',
          due_date: a.due_date || today(),
          due_time: a.due_time || null,
          priority: ['low', 'medium', 'high', 'urgent'].includes(a.priority) ? a.priority : 'medium',
          category: a.category || 'personal',
          status: 'pending',
        });
        done.push({ type: 'created_task', id: created.id, title: created.title, due: created.due_date });
      } else if (a.type === 'complete_task') {
        const t = await findTask(userId, a);
        if (t) { await t.update({ status: 'completed', completed_at: new Date() }); done.push({ type: 'completed_task', title: t.title }); }
      } else if (a.type === 'move_task') {
        const t = await findTask(userId, a);
        if (t) { await t.update({ due_date: a.due_date || today() }); done.push({ type: 'moved_task', title: t.title, to: a.due_date }); }
      } else if (a.type === 'remind') {
        const id = uuidv4();
        await q(`INSERT INTO va_commitments (id, user_id, text, due_date, status, created_at) VALUES (?,?,?,?,?,?)`,
          [id, userId, String(a.text || 'تذكير').slice(0, 200), a.at || `${today()} 09:00`, 'pending', nowIso()]);
        done.push({ type: 'reminder_set', text: a.text, at: a.at });
      } else if (a.type === 'plan_day' && Array.isArray(a.tasks)) {
        const created = [];
        for (const t of a.tasks.slice(0, 6)) {
          const row = await Task.create({
            user_id: userId,
            title: String(t.title || '').slice(0, 200) || 'مهمة',
            due_date: t.due_date || today(),
            due_time: t.due_time || null,
            priority: ['low', 'medium', 'high', 'urgent'].includes(t.priority) ? t.priority : 'medium',
            status: 'pending',
          });
          created.push(row.title);
        }
        done.push({ type: 'planned_day', count: created.length, titles: created });
      } else if (a.type === 'log_mood') {
        const MoodEntry = require('../models/mood.model');
        const score = Math.max(1, Math.min(10, parseInt(a.score, 10) || 5));
        const [row] = await MoodEntry.findOrCreate({
          where: { user_id: userId, entry_date: today() },
          defaults: { user_id: userId, entry_date: today(), mood_score: score, entry_time: moment().tz(TZ).format('HH:mm') },
        });
        if (row.mood_score !== score) await row.update({ mood_score: score });
        done.push({ type: 'logged_mood', score });
      }
    } catch (e) {
      logger.warn(`[VA] action ${a.type} failed: ${e.message}`);
      done.push({ type: 'failed', action: a.type, error: e.message });
    }
  }
  return done;
}

// ─────────────────────────────────────────────────────────────────────────────
// Rule-based brain — what runs when there is no model key
// ─────────────────────────────────────────────────────────────────────────────
function templateBrain(message, ctx) {
  const m = String(message || '').trim();
  const lower = m.toLowerCase();

  const addTask = m.match(/^(?:اضف|أضف|ضيف|عايز|عاوز|لازم|فكرني)\s+(?:مهمة\s+)?(.+)$/i);
  const complete = m.match(/^(?:خلصت|انجزت|أنجزت|عملت|تم)\s+(.+)$/i);
  const move = m.match(/(?:اجل|أجل|أجّل|أخر|أخّر)\s+(.+?)\s+(?:لـ|ل|لي|إلى)?\s*(بكرة|غدا|غداً|النهاردة|اليوم)?/i);
  const rememberMatch = m.match(/^(?:افتكر|افتكرى|خلي بالك|سجل)\s+(?:اني|أني|إني|ان|إن|أن)?\s*(.+)$/i);
  const moodMatch = m.match(/(?:مزاجي|حاسس|حالتي)\s*(.+)$/i);
  const askDay = /(?:يومي|خطتي|عندي ايه|فاضل ايه|النهاردة)/i.test(m);
  const thanks = /^(?:شكرا|شكراً|تسلم|تمام|ماشي)\b/i.test(m);

  if (rememberMatch && rememberMatch[1].length > 3) {
    return {
      reply: `تمام، حفظتها: "${rememberMatch[1].trim()}". هفتكرها بعدين.`,
      actions: [],
      memory: [{ fact: rememberMatch[1].trim(), kind: 'fact' }],
    };
  }

  if (complete && complete[1]) {
    return {
      reply: `عاش! خلصت "${complete[1].trim()}" — سجلتها كمكتملة.`,
      actions: [{ type: 'complete_task', title: complete[1].trim() }],
      memory: [],
    };
  }

  if (move && move[1]) {
    const toTomorrow = /بكرة|غدا|غداً/.test(m);
    return {
      reply: toTomorrow ? `ماشي، أجلت "${move[1].trim()}" لبكرة.` : `ماشي، نقلت "${move[1].trim()}".`,
      actions: [{ type: 'move_task', title: move[1].trim(), due_date: toTomorrow ? ctx.tomorrow : ctx.day }],
      memory: [],
    };
  }

  if (addTask && addTask[1] && addTask[1].length > 2) {
    const title = addTask[1].replace(/\s+(بكرة|غدا|غداً|النهاردة|اليوم)\s*$/i, '').trim();
    const toTomorrow = /بكرة|غدا|غداً/.test(m);
    return {
      reply: `تمام، ضفت "${title}"${toTomorrow ? ' لبكرة' : ' النهاردة'}.`,
      actions: [{ type: 'create_task', title, due_date: toTomorrow ? ctx.tomorrow : ctx.day, priority: 'medium' }],
      memory: [],
    };
  }

  if (moodMatch && moodMatch[1]) {
    const text = moodMatch[1];
    const low = /تعبان|زهقان|مش تمام|وحش|مجهد|قلقان/.test(text);
    const high = /تمام|حلو|مبسوط|جامد|كويس/.test(text);
    return {
      reply: low
        ? 'حاسس بيك. خلينا نخفف النهاردة: هنشيل حاجة واحدة من القايمة ونخلي الباقي على قد الطاقة.'
        : high ? 'حلو! يوم كويس يستاهل نستغله — نبدأ بأهم حاجة؟' : 'تمام، سجلت حالتك. تحب نعدل خطة النهاردة؟',
      actions: [{ type: 'log_mood', score: low ? 3 : high ? 8 : 5 }],
      memory: [{ fact: `قال عن حاله: ${text.slice(0, 120)}`, kind: 'health' }],
    };
  }

  if (askDay) {
    const lines = [];
    if (ctx.overdue.length) lines.push(`عندك ${ctx.overdue.length} متأخرة: ${ctx.overdue.slice(0, 3).map(t => `"${t.title}"`).join('، ')}`);
    if (ctx.dueToday) lines.push(`${lines.length ? 'و' : ''}${ctx.dueToday} مهمة النهاردة`);
    if (ctx.habits.length) lines.push(`${lines.length ? 'و' : ''}عادات: ${ctx.habits.slice(0, 3).map(h => h.name || h.name_ar || 'عادة').join('، ')}`);
    return {
      reply: lines.length
        ? `بص على يومك: ${lines.join('، ')}. نبدأ بأنهي واحدة؟`
        : 'قايمتك فاضية النهاردة. تحب نضيف حاجة؟',
      actions: [],
      memory: [],
    };
  }

  if (/(?:هعمل|هخلص|هجهز|هذاكر|هروح|هكلم|هبعت)\s+/.test(m)) {
    return {
      reply: 'تمام، سجلتها وعد. هسألك عليها بكرة — ولو مشيت في طريق تاني قولي وأنا أعدلها.',
      actions: [],
      memory: [],
    };
  }

  if (thanks) {
    return { reply: 'العفو. لو عايز نرتب حاجة قولي.', actions: [], memory: [] };
  }

  return {
    reply: 'سامعك. قولي إيه اللي في دماغك وأنا أظبطه — مهمة، ميعاد، أو نعيد ترتيب اليوم. (لما تحط مفتاح الموديل هبقى أفهم وأرد أحسن من كده)',
    actions: [],
    memory: [],
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Chat
// ─────────────────────────────────────────────────────────────────────────────
async function touchUser(userId) {
  await ensureSchema();
  const existing = await q(`SELECT user_id FROM va_state WHERE user_id = ?`, [userId]);
  if (existing.length) {
    await q(`UPDATE va_state SET last_user_message_at = ? WHERE user_id = ?`, [nowIso(), userId]);
  } else {
    await q(`INSERT INTO va_state (user_id, last_user_message_at) VALUES (?,?)`, [userId, nowIso()]);
  }
}

async function chat(userId, message, opts = {}) {
  const ctx = await buildContext(userId);
  const User = require('../models/user.model');
  const user = await User.findByPk(userId, { attributes: ['id', 'name'] }).catch(() => null);
  if (user?.name) ctx.name = user.name.split(' ')[0];

  const memories = await recall(userId, message);
  await touchUser(userId);

  let reply = null;
  let actions = [];
  let memory = [];
  let source = 'template';
  let modelError = null;

  if (modelAvailable()) {
    try {
      const aiClient = require('./ai/ai.client');
      const raw = await aiClient.chat(persona(ctx, memories), message, { temperature: 0.6, maxTokens: 800 });
      const parsed = parseModelJson(raw);
      if (parsed) {
        reply = parsed.reply;
        actions = parsed.actions;
        memory = parsed.memory;
        source = 'model';
      } else {
        modelError = 'model reply was not JSON';
      }
    } catch (e) {
      modelError = e.message;
      logger.warn(`[VA] model call failed: ${e.message}`);
    }
  }

  if (!reply) {
    const fb = templateBrain(message, ctx);
    reply = fb.reply;
    actions = fb.actions;
    memory = fb.memory;
    source = 'template';
  }

  const executed = await executeActions(userId, actions);
  const saved = [];
  for (const mem of memory) {
    const rec = await remember(userId, mem.fact, mem.kind || 'fact').catch(() => null);
    if (rec) saved.push(rec.fact);
  }

  // Commitments: if he promised something, keep it so we can follow up.
  const promise = String(message).match(/(?:هعمل|هخلص|هجهز|هذاكر|هروح|هكلم|هبعت)\s+(.{3,120})/);
  if (promise) {
    await q(`INSERT INTO va_commitments (id, user_id, text, due_date, status, created_at) VALUES (?,?,?,?,?,?)`,
      [uuidv4(), userId, promise[0].slice(0, 200), ctx.tomorrow, 'pending', nowIso()]).catch(() => {});
  }

  return {
    reply,
    source,
    model_error: modelError,
    actions_executed: executed,
    memories_used: memories.map(m => m.fact),
    memories_saved: saved,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Check-in — asks about the day, then changes the plan
// ─────────────────────────────────────────────────────────────────────────────
async function startCheckIn(userId) {
  await ensureSchema();
  const ctx = await buildContext(userId);
  const open = await q(`SELECT id FROM va_checkins WHERE user_id = ? AND answered_at IS NULL ORDER BY created_at DESC LIMIT 1`, [userId]);
  if (open.length) {
    const row = await q(`SELECT question, created_at FROM va_checkins WHERE id = ?`, [open[0].id]);
    return { question: row[0]?.question, source: 'pending', created_at: row[0]?.created_at };
  }

  let question = ctx.overdue.length
    ? `إيه اللي حصل في "${ctx.overdue[0].title}"؟ عايز نأجلها لبكرة ولا نقسمها؟`
    : `يومك كان عامل إيه؟ خلصت إيه من اللي كان في دماغك؟`;
  let source = 'template';

  if (modelAvailable()) {
    try {
      const aiClient = require('./ai/ai.client');
      const raw = await aiClient.chat(
        `انت مساعد مصري بيسأل صاحبه عن يومه. اكتب سؤال واحد قصير (سطر أو اتنين) مبني على حاله.
المهام: ${JSON.stringify(ctx.tasks.slice(0, 8))}. متأخرة: ${JSON.stringify(ctx.overdue)}. مزاج آخر أيام: ${JSON.stringify(ctx.moods)}.
اكتب السؤال بس، من غير مقدمات.`,
        'اسألني عن يومي',
        { temperature: 0.7, maxTokens: 120 }
      );
      if (raw && raw.trim().length > 8) { question = raw.trim().slice(0, 300); source = 'model'; }
    } catch (_e) { /* keep template */ }
  }

  const id = uuidv4();
  await q(`INSERT INTO va_checkins (id, user_id, question, created_at) VALUES (?,?,?,?)`, [id, userId, question, nowIso()]);
  return { id, question, source };
}

function heuristicCheckIn(answer) {
  const text = String(answer || '');
  const low = /تعبان|زهقان|مرهق|مش قادر|وحش|مجهد|قلقان|مضغوط/.test(text);
  const high = /تمام|حلو|مبسوط|جامد|كويس|منجز|خلصت كتير/.test(text);
  const moved = /(?:أجل|اجل|أخر|مش خلصت|معملتش|لسه)/.test(text);
  return {
    moodScore: low ? 3 : high ? 8 : 5,
    moveUnfinished: low || moved,
    summary: low ? 'يوم تقيل' : high ? 'يوم كويس' : 'يوم عادي',
  };
}

async function answerCheckIn(userId, answer) {
  await ensureSchema();
  const Task = require('../models/task.model');
  const open = await q(`SELECT id FROM va_checkins WHERE user_id = ? AND answered_at IS NULL ORDER BY created_at DESC LIMIT 1`, [userId]);
  const ctx = await buildContext(userId);

  let parsed = heuristicCheckIn(answer);
  let reply = null;
  let source = 'template';
  let moveList = [];
  let memory = [];

  if (modelAvailable()) {
    try {
      const aiClient = require('./ai/ai.client');
      const raw = await aiClient.chat(
        `انت مساعد مصري. صاحبك رد على سؤال عن يومه. افهم رده وقرر:
1) مزاجه من 1 لـ 10
2) هل نأجل المهام اللي مخلصتش لبكرة
3) رد قصير دافي (سطرين) فيه خطة عملية
مهام النهاردة: ${JSON.stringify(ctx.tasks.filter(t => String(t.due) === ctx.day))}
رد بـ JSON بس: {"mood":1-10,"move_unfinished":true|false,"reply":"...","memory":["..."]}`,
        String(answer).slice(0, 800),
        { temperature: 0.5, maxTokens: 400 }
      );
      const parsedModel = parseModelJson(raw);
      if (parsedModel) {
        const m = raw.match(/"mood"\s*:\s*(\d+)/);
        parsed = {
          moodScore: m ? Math.max(1, Math.min(10, parseInt(m[1], 10))) : parsed.moodScore,
          moveUnfinished: /"move_unfinished"\s*:\s*true/.test(raw),
          summary: 'من كلامه',
        };
        reply = parsedModel.reply;
        memory = parsedModel.memory;
        source = 'model';
      }
    } catch (_e) { /* template path */ }
  }

  if (parsed.moveUnfinished) {
    const candidates = await Task.findAll({
      where: { user_id: userId, status: { [Op.in]: ['pending', 'in_progress'] } },
      limit: 40,
    });
    const todays = candidates.filter(t => dstr(t.due_date) === ctx.day);
    for (const t of todays) {
      await t.update({ due_date: ctx.tomorrow, reschedule_count: (t.reschedule_count || 0) + 1 }).catch(() => {});
      moveList.push(t.title);
    }
  }

  await executeActions(userId, [{ type: 'log_mood', score: parsed.moodScore }]);
  for (const fact of memory) await remember(userId, fact, 'health').catch(() => {});

  if (!reply) {
    if (parsed.moveUnfinished && moveList.length) {
      reply = `فهمتك، ${parsed.summary}. أجلت ${moveList.length} حاجة لبكرة عشان اليوم يبقى أخف، وسجلت مزاجك. خد ليلتك وارتاح.`;
    } else if (parsed.moveUnfinished) {
      reply = `فهمتك، ${parsed.summary}. مفيش حاجة مفتوحة النهاردة، فمفيش حاجة أأجلها — سجلت مزاجك وخلينا نبدأ بكرة بهدوء.`;
    } else {
      reply = `تمام، سجلت يومك (${parsed.summary}). اللي فاضل صغير — نخلصه بكره بصفا ذهن.`;
    }
  }

  if (open.length) {
    await q(`UPDATE va_checkins SET answer = ?, mood = ?, answered_at = ? WHERE id = ?`,
      [String(answer).slice(0, 2000), String(parsed.moodScore), nowIso(), open[0].id]);
  }

  return { reply, source, moved_tasks: moveList, mood: parsed.moodScore };
}

// ─────────────────────────────────────────────────────────────────────────────
// Initiation — the agent speaks first
// ─────────────────────────────────────────────────────────────────────────────
async function decideWindow(ctx) {
  const hour = moment().tz(TZ).hours();
  const state = ctx.state || {};
  const initiatedDay = state.initiated_day || '';
  const count = initiatedDay === ctx.day ? (state.initiated_count || 0) : 0;
  if (count >= MAX_INITIATIONS_PER_DAY) return null;

  const lastUser = state.last_user_message_at ? moment(state.last_user_message_at) : null;
  if (lastUser && moment().diff(lastUser, 'hours') < QUIET_AFTER_USER_HOURS) return null;

  const lastInit = state.last_initiated_at ? moment(state.last_initiated_at) : null;
  if (lastInit && moment().diff(lastInit, 'hours') < 3) return null;

  if (hour >= 7 && hour < 11 && count === 0) return 'morning';
  if (hour >= 20 && hour < 23) {
    const done = await q(`SELECT id FROM va_checkins WHERE user_id = ? AND created_at >= ? LIMIT 1`, [ctx.userId || '', `${ctx.day}T00:00:00`]).catch(() => []);
    if (!done.length) return 'evening';
  }
  if (ctx.overdue.length >= 2 && hour >= 11 && hour < 20) return 'nudge';
  return null;
}

async function composeMessage(userId, ctx, window) {
  const fallback = {
    morning: ctx.dueToday || ctx.overdue.length
      ? `صباح الخير ☀️ عندك ${ctx.dueToday} مهمة النهاردة${ctx.overdue.length ? ` و${ctx.overdue.length} متأخرة` : ''}. نبدأ بأنهي واحدة؟`
      : 'صباح الخير ☀️ يومك فاضي. تحب نحط 3 حاجات بس ونخلصهم؟',
    evening: 'يومك كان عامل إيه؟ قولي اللي خلصته واللي لأ، وأنا أرتب بكرة على أساسه.',
    nudge: ctx.overdue.length
      ? `فيه ${ctx.overdue.length} حاجة معلقة من أيام فاتت: ${ctx.overdue.slice(0, 2).map(t => `"${t.title}"`).join('، ')}. نأجلها ولا نقفلها؟`
      : 'لسه فاضل حاجات بسيطة النهاردة. نخلصها؟',
  }[window];

  if (!modelAvailable()) return { message: fallback, source: 'template' };

  try {
    const aiClient = require('./ai/ai.client');
    const raw = await aiClient.chat(
      `انت "لَيف" مساعد مصري بيكلم صاحبه الأول (مش رد على سؤال). اكتب رسالة واحدة قصيرة (سطرين بالكتير) مناسبة للوقت.
الوقت: ${ctx.now}. المهام النهاردة: ${ctx.dueToday}. متأخرة: ${JSON.stringify(ctx.overdue.slice(0, 3))}. عادات: ${JSON.stringify(ctx.habits.slice(0, 3))}.
متعملش مقدمات ولا شرح، واقترح خطوة واحدة عملية.`,
      window === 'evening' ? 'ابدأ تسألني عن يومي' : 'ابدأ تكلمني',
      { temperature: 0.8, maxTokens: 160 }
    );
    if (raw && raw.trim().length > 6) return { message: raw.trim().slice(0, 400), source: 'model' };
  } catch (_e) { /* fallback */ }
  return { message: fallback, source: 'template' };
}

async function deliver(userId, title, body, type = 'va_message', data = {}) {
  const { Notification } = require('../models/insight.model');
  let notif = null;
  try {
    notif = await Notification.create({
      user_id: userId, type, title, body, data: { ...data, from: 'va' }, sent_at: new Date(), is_sent: true,
    });
  } catch (e) { logger.warn(`[VA] notification save failed: ${e.message}`); }

  try {
    const webpushService = require('./webpush.service');
    await webpushService.sendToUser(userId, {
      title, body, type: 'va_message', tag: 'lifeflow-va', priority: 'high', url: '/?view=assistant',
      data: { ...data, from: 'va' },
    });
  } catch (_e) { /* push is optional */ }

  return notif;
}

async function initiateFor(userId, opts = {}) {
  const ctx = await buildContext(userId);
  ctx.userId = userId;
  const User = require('../models/user.model');
  const user = await User.findByPk(userId, { attributes: ['id', 'name'] }).catch(() => null);
  if (user?.name) ctx.name = user.name.split(' ')[0];

  const window = opts.window || await decideWindow(ctx);
  if (!window) return { skipped: true, reason: 'no window' };

  const composed = await composeMessage(userId, ctx, window);

  if (window === 'evening') await startCheckIn(userId);

  await deliver(userId, window === 'evening' ? 'لَيف بيسأل عن يومك 💬' : 'لَيف', composed.message, 'va_message', { window });

  const day = ctx.day;
  const state = ctx.state || {};
  const count = (state.initiated_day === day ? (state.initiated_count || 0) : 0) + 1;
  await ensureSchema();
  if (state.user_id) {
    await q(`UPDATE va_state SET last_initiated_at = ?, initiated_day = ?, initiated_count = ?, last_window = ? WHERE user_id = ?`,
      [nowIso(), day, count, window, userId]);
  } else {
    await q(`INSERT INTO va_state (user_id, last_initiated_at, initiated_day, initiated_count, last_window) VALUES (?,?,?,?,?)`,
      [userId, nowIso(), day, count, window]);
  }

  return { initiated: true, window, message: composed.message, source: composed.source };
}

/** Fire due reminders and follow up on promises. Runs from the scheduler. */
async function runFollowUps(io) {
  await ensureSchema();
  const now = moment().tz(TZ);
  const rows = await q(`SELECT * FROM va_commitments WHERE status = 'pending' LIMIT 200`).catch(() => []);
  const fired = [];
  for (const c of rows) {
    const due = c.due_date ? moment(c.due_date, ['YYYY-MM-DD HH:mm', 'YYYY-MM-DD', moment.ISO_8601], true) : null;
    if (!due || !due.isValid() || due.isAfter(now)) continue;
    const title = c.due_date && c.due_date.length > 10 ? 'تذكير ⏰' : 'لسه فاكر؟ 👀';
    const body = c.due_date && c.due_date.length > 10
      ? c.text
      : `انت قلت "${c.text}" — عملتها ولا نأجلها؟`;
    await deliver(c.user_id, title, body, 'va_followup', { commitment_id: c.id });
    await q(`UPDATE va_commitments SET status = ?, asked_at = ? WHERE id = ?`,
      [c.due_date && c.due_date.length > 10 ? 'done' : 'asked', nowIso(), c.id]);
    io?.to(`user_${c.user_id}`)?.emit('va_followup', { text: c.text });
    fired.push({ user_id: c.user_id, text: c.text });
  }
  return fired;
}

async function runTick(io) {
  const User = require('../models/user.model');
  const users = await User.findAll({ where: { is_active: true }, attributes: ['id'], limit: 200 }).catch(() => []);
  const out = [];
  for (const u of users) {
    try {
      const r = await initiateFor(u.id);
      if (r.initiated) out.push({ user_id: u.id, ...r });
    } catch (e) {
      logger.warn(`[VA] tick failed for ${u.id}: ${e.message}`);
    }
  }
  const followUps = await runFollowUps(io);
  return { initiated: out, follow_ups: followUps };
}

async function status(userId) {
  await ensureSchema();
  const [memories, commitments, checkins, state] = await Promise.all([
    q(`SELECT count(*) AS n FROM va_memories WHERE user_id = ?`, [userId]),
    q(`SELECT count(*) AS n FROM va_commitments WHERE user_id = ? AND status IN ('pending','asked')`, [userId]),
    q(`SELECT count(*) AS n FROM va_checkins WHERE user_id = ?`, [userId]),
    q(`SELECT * FROM va_state WHERE user_id = ?`, [userId]),
  ]);
  return {
    brain: modelAvailable() ? 'model' : 'template',
    model_error: modelAvailable() ? null : 'GEMINI_API_KEY غير موجود — الردود من القواعد الجاهزة',
    memories: Number(memories[0]?.n || 0),
    commitments: Number(commitments[0]?.n || 0),
    checkins: Number(checkins[0]?.n || 0),
    last_user_message_at: state[0]?.last_user_message_at || null,
    last_initiated_at: state[0]?.last_initiated_at || null,
    last_window: state[0]?.last_window || null,
  };
}

module.exports = {
  ensureSchema,
  chat,
  remember,
  recall,
  listMemories,
  forgetMemory,
  buildContext,
  startCheckIn,
  answerCheckIn,
  initiateFor,
  runTick,
  runFollowUps,
  status,
  // exported for tests
  parseModelJson,
  executeActions,
  templateBrain,
  modelAvailable,
};
