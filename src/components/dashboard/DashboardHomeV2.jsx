/**
 * DashboardHomeV2 — LifeFlow main dashboard (redesigned)
 * =====================================================
 * Same job as DashboardHome.jsx, new visual system.
 *
 * Design source: ui-ux-pro-max search
 *   style      bento-box-grid (rtl_level: full, dark supported)
 *   palette    dark dashboard family, retuned around the brand hue #6C63FF
 *   type       Cairo, Arabic-first scale, 1.6 leading
 *   ux         touch targets >= 44px, 8px between targets, one primary CTA
 *
 * Deliberately dependency-free: props in, markup out. No stores, no
 * react-query, no socket. That keeps it renderable on its own and makes the
 * screen easy to reason about. The data it reads is the same object
 * GET /dashboard already returns (summary, today_tasks, habits, active_goals,
 * week_progress, recent_insights).
 *
 * Order of the screen is the order of the question a person asks at 9am:
 *   1. what do I do now?          → hero
 *   2. how is today going?        → bento (tasks / habits / mood / streak)
 *   3. what is next?              → timeline
 *   4. quick logging              → habits strip
 *   5. why does it matter?        → goal
 *   6. what happened              → feed
 */

import { useMemo, useState } from 'react';
import { Ring, Tile, SectionTitle, priorityOf, clockOf, minutesOf } from '../common/LifeFlowUI';
import {
  AlertTriangle,
  Bell,
  ArrowLeft,
  CalendarDays,
  Check,
  ChevronLeft,
  Circle,
  Clock,
  Flame,
  Flag,
  Heart,
  ListChecks,
  LogIn,
  Moon,
  Play,
  Plus,
  RefreshCw,
  SkipForward,
  Sparkles,
  Target,
  TrendingUp,
  Zap,
} from 'lucide-react';

/** Rule-based pick: overdue first, then soonest due time, then priority. */
function pickNext(tasks, skipped) {
  const rank = { urgent: 0, high: 1, medium: 2, low: 3 };
  const open = tasks.filter(
    (t) => t && t.status !== 'completed' && !skipped.includes(t.id)
  );
  if (!open.length) return null;
  return [...open].sort((a, b) => {
    if (!!b.is_overdue !== !!a.is_overdue) return b.is_overdue ? 1 : -1;
    const ta = clockOf(a);
    const tb = clockOf(b);
    if (ta && tb && ta !== tb) return ta < tb ? -1 : 1;
    if (ta && !tb) return -1;
    if (!ta && tb) return 1;
    return (rank[a.priority] ?? 9) - (rank[b.priority] ?? 9);
  })[0];
}

/* ── screen ────────────────────────────────────────────────────────────── */

export default function DashboardHomeV2({
  dashboardData,
  isLoading = false,
  isError = false,
  onViewChange,
  refetch,
  onHabitToggle,
  nextAction = null,
  sessionExpired = false,
  onSignIn,
}) {
  const [skipped, setSkipped] = useState([]);
  const [logged, setLogged] = useState({});

  const summary = dashboardData?.summary || {};
  const tasks = Array.isArray(dashboardData?.today_tasks) ? dashboardData.today_tasks : [];
  const habits = Array.isArray(dashboardData?.habits) ? dashboardData.habits : [];
  const goals = Array.isArray(dashboardData?.active_goals) ? dashboardData.active_goals : [];
  const insights = Array.isArray(dashboardData?.recent_insights)
    ? dashboardData.recent_insights
    : [];

  const today = dashboardData?.date || {};
  const greeting = dashboardData?.greeting || 'أهلاً بيك';
  const dateLine = [today.day_name, today.formatted].filter(Boolean).join(' · ');

  const doneToday = summary?.tasks?.completed_today ?? tasks.filter((t) => t?.status === 'completed').length;
  const totalToday = summary?.tasks?.total_today ?? tasks.length;
  const overdueCount = summary?.tasks?.overdue ?? tasks.filter((t) => t?.is_overdue).length;
  const habitsDone = summary?.habits?.completed ?? habits.filter((h) => h?.completed_today).length;
  const habitsTotal = summary?.habits?.total ?? habits.length;
  const mood = summary?.mood || {};
  const score = summary?.productivity_score;

  const bestStreak = habits.reduce((m, h) => Math.max(m, h?.current_streak || 0), 0);

  const focusTask = useMemo(
    () => nextAction || pickNext(tasks, skipped),
    [nextAction, tasks, skipped]
  );

  const upcoming = useMemo(
    () =>
      tasks
        .filter((t) => t && t.status !== 'completed' && t.id !== focusTask?.id)
        .slice(0, 4),
    [tasks, focusTask]
  );

  const hour = Number(String(today.time || '').slice(0, 2));
  const isEvening = Number.isFinite(hour) && hour >= 18;

  const go = (view) => {
    if (typeof onViewChange === 'function') onViewChange(view);
  };

  /* ── states ──────────────────────────────────────────────────────────── */

  if (isError) {
    // A dead session is not an empty day: say so and give a way back in,
    // instead of leaving the screen looking like there is nothing to show.
    return (
      <div dir="rtl" className="lf-dash pt-6">
        <div className="lf-card p-6 text-center">
          <AlertTriangle size={22} className="mx-auto mb-3" style={{ color: 'var(--lf-amber)' }} />
          <p className="text-[15px] font-bold mb-1">
            {sessionExpired ? 'انتهت جلستك' : 'مش قادر أجيب بيانات النهاردة'}
          </p>
          <p className="text-[13px] lf-muted mb-4">
            {sessionExpired
              ? 'سجّل الدخول من جديد وهتلاقي بياناتك زي ما هي.'
              : 'جرّب تاني، بياناتك محفوظة.'}
          </p>
          {sessionExpired ? (
            <button type="button" className="lf-cta lf-focusable mx-auto" onClick={() => onSignIn?.()}>
              <LogIn size={16} strokeWidth={2.4} />
              تسجيل الدخول
            </button>
          ) : (
            <button type="button" className="lf-ghost lf-focusable mx-auto" onClick={() => refetch?.()}>
              <RefreshCw size={16} />
              إعادة المحاولة
            </button>
          )}
        </div>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div dir="rtl" className="lf-dash pt-5 space-y-3">
        <div className="h-6 w-40 rounded-lg bg-[var(--lf-surface-2)] animate-pulse" />
        <div className="h-40 rounded-[24px] bg-[var(--lf-surface)] animate-pulse" />
        <div className="grid grid-cols-2 gap-3">
          <div className="h-24 rounded-[18px] bg-[var(--lf-surface-2)] animate-pulse" />
          <div className="h-24 rounded-[18px] bg-[var(--lf-surface-2)] animate-pulse" />
          <div className="h-24 rounded-[18px] bg-[var(--lf-surface-2)] animate-pulse" />
          <div className="h-24 rounded-[18px] bg-[var(--lf-surface-2)] animate-pulse" />
        </div>
      </div>
    );
  }

  const dayPct = totalToday ? (doneToday / totalToday) * 100 : 0;

  return (
    <div dir="rtl" className="lf-dash pb-28">
      {/* ── 1. header ─────────────────────────────────────────────────── */}
      <header className="pt-5 pb-3 flex items-start justify-between gap-3 mx-auto w-full max-w-[1080px]">
        <div className="min-w-0">
          <h1 className="text-[22px] font-extrabold leading-tight truncate">{greeting}</h1>
          <p className="text-[12px] lf-muted mt-0.5 flex items-center gap-1">
            <CalendarDays size={13} strokeWidth={2} />
            <span>{dateLine || 'النهاردة'}</span>
          </p>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          {bestStreak > 0 ? (
            <span className="lf-chip lf-chip--amber lf-num" title="أطول سلسلة">
              <Flame size={12} strokeWidth={2.4} />
              {bestStreak}
            </span>
          ) : null}
          <button
            type="button"
            onClick={() => go('notifications')}
            className="lf-focusable w-11 h-11 rounded-[14px] lf-tile flex items-center justify-center"
            aria-label="الإشعارات"
          >
            <Bell size={18} strokeWidth={1.9} className="lf-muted" />
          </button>
        </div>
      </header>

      <main className="space-y-3 mx-auto w-full max-w-[1080px]">
        {/* ── 2. hero: the one thing to do now ────────────────────────── */}
        <section className="lf-hero p-5" aria-label="افعل الآن">
          <div className="flex items-center gap-2 mb-3">
            <span
              className="w-7 h-7 rounded-[10px] flex items-center justify-center"
              style={{ background: 'var(--lf-primary-soft)', color: 'var(--lf-accent)' }}
            >
              <Zap size={15} strokeWidth={2.4} />
            </span>
            <span className="text-[12px] font-bold" style={{ color: 'var(--lf-accent)' }}>
              افعل الآن
            </span>
            {focusTask?.is_overdue ? (
              <span className="lf-chip lf-chip--rose">متأخرة</span>
            ) : null}
          </div>

          {focusTask ? (
            <>
              <h2 className="text-[21px] font-extrabold leading-[1.45] mb-1.5">
                {focusTask.title || focusTask.name || 'مهمة من غير عنوان'}
              </h2>
              <p className="text-[13px] lf-muted leading-relaxed mb-3 flex items-start gap-1.5">
                <Sparkles size={14} strokeWidth={2} className="mt-[3px] flex-shrink-0" />
                <span>
                  {focusTask.why ||
                    (focusTask.is_overdue
                      ? 'دي أقدم حاجة مفتوحة عندك، خلاصها بيفتح الباقي.'
                      : 'أقرب مهمة لوقتك دلوقتي، وأصغر من إنك تأجلها.')}
                </span>
              </p>

              <div className="flex flex-wrap items-center gap-1.5 mb-4">
                {minutesOf(focusTask) ? (
                  <span className="lf-chip lf-num">
                    <Clock size={12} strokeWidth={2} />
                    {minutesOf(focusTask)} دقيقة
                  </span>
                ) : null}
                <span className="lf-chip">
                  <span
                    className="w-1.5 h-1.5 rounded-full"
                    style={{ background: priorityOf(focusTask).color }}
                  />
                  {priorityOf(focusTask).label}
                </span>
                {clockOf(focusTask) ? (
                  <span className="lf-chip lf-num lf-ltr">{clockOf(focusTask)}</span>
                ) : null}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className="lf-cta lf-focusable flex-1 max-w-[420px]"
                  onClick={() => go('execution')}
                >
                  <Play size={17} strokeWidth={2.4} fill="currentColor" />
                  ابدأ
                </button>
                <button
                  type="button"
                  className="lf-ghost lf-focusable"
                  onClick={() => setSkipped((s) => [...s, focusTask.id])}
                >
                  <SkipForward size={15} strokeWidth={2} />
                  مش دلوقتي
                </button>
              </div>
            </>
          ) : (
            <div className="py-2">
              <h2 className="text-[19px] font-extrabold mb-1">مفيش حاجة مستنياك</h2>
              <p className="text-[13px] lf-muted mb-4">
                يومك فاضي. تضيف مهمة صغيرة تبدأ بيها؟
              </p>
              <button type="button" className="lf-cta lf-focusable w-full" onClick={() => go('tasks')}>
                <Plus size={17} strokeWidth={2.4} />
                أضف مهمة
              </button>
            </div>
          )}
        </section>

        {/* ── 3. bento: how the day is going ──────────────────────────── */}
        <section className="grid grid-cols-2 md:grid-cols-4 gap-3" aria-label="حالة اليوم">
          {/* tasks — the anchor tile, full width */}
          <Tile className="col-span-2 flex items-center gap-4" onClick={() => go('tasks')} label="مهام اليوم">
            <Ring value={dayPct} size={68} stroke={6} color="var(--lf-teal)" />
            <div className="min-w-0 flex-1">
              <p className="lf-micro mb-0.5">مهام النهاردة</p>
              <p className="text-[22px] font-extrabold lf-num leading-none mb-1">
                <span className="lf-ltr">{doneToday} / {totalToday}</span>
              </p>
              <p className="text-[12px] lf-muted truncate">
                {overdueCount > 0
                  ? `${overdueCount} متأخرة عن النهاردة`
                  : totalToday - doneToday > 0
                    ? `فاضل ${totalToday - doneToday} وخلصت`
                    : 'خلصت كل حاجة النهاردة'}
              </p>
            </div>
            <ChevronLeft size={18} className="lf-faint flex-shrink-0" />
          </Tile>

          {/* habits */}
          <Tile className="md:col-span-1" onClick={() => go('habits')} label="العادات">
            <div className="flex items-center justify-between mb-2">
              <p className="lf-micro">العادات</p>
              <Target size={15} strokeWidth={2} style={{ color: 'var(--lf-teal)' }} />
            </div>
            <p className="text-[20px] font-extrabold lf-num leading-none mb-2">
              <span className="lf-ltr">{habitsDone} / {habitsTotal}</span>
            </p>
            <div className="flex items-center gap-1">
              {habits.slice(0, 6).map((h, i) => {
                const done = logged[h.id] ?? h.completed_today;
                return (
                  <span
                    key={h.id ?? i}
                    className="w-1.5 h-1.5 rounded-full"
                    style={{
                      background: done ? 'var(--lf-teal)' : 'var(--lf-border-strong)',
                    }}
                  />
                );
              })}
            </div>
          </Tile>

          {/* mood */}
          <Tile className="md:col-span-1" onClick={() => go('mood')} label="المزاج">
            <div className="flex items-center justify-between mb-2">
              <p className="lf-micro">المزاج</p>
              <Heart size={15} strokeWidth={2} style={{ color: 'var(--lf-rose)' }} />
            </div>
            {mood.has_checked_in ? (
              <>
                <p className="text-[20px] font-extrabold lf-num leading-none mb-1">
                  <span className="lf-ltr">{mood.score ?? '—'}</span>
                  <span className="text-[12px] font-semibold lf-faint"> /10</span>
                </p>
                <p className="text-[11px] lf-muted truncate">سجلت مزاجك النهاردة</p>
              </>
            ) : (
              <>
                <p className="text-[15px] font-bold leading-tight mb-1">سجّل مزاجك</p>
                <p className="text-[11px] lf-muted">10 ثواني ويفرق في ترتيب يومك</p>
              </>
            )}
          </Tile>

          {/* streak */}
          <Tile className="col-span-2 md:col-span-4" onClick={() => go('habits')} label="السلسلة">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span
                  className="w-8 h-8 rounded-[11px] flex items-center justify-center"
                  style={{ background: 'rgba(251,191,36,0.12)', color: 'var(--lf-amber)' }}
                >
                  <Flame size={16} strokeWidth={2.2} />
                </span>
                <div>
                  <p className="text-[13px] font-bold leading-tight">
                    {bestStreak > 0 ? `${bestStreak} يوم متواصل` : 'ابدأ سلسلة النهاردة'}
                  </p>
                  <p className="text-[11px] lf-muted">أطول سلسلة عندك</p>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {Array.from({ length: 7 }).map((_, i) => (
                  <span
                    key={i}
                    className="w-2.5 h-2.5 rounded-full"
                    style={{
                      background: i < Math.min(bestStreak, 7) ? 'var(--lf-amber)' : 'var(--lf-border-strong)',
                      opacity: i < Math.min(bestStreak, 7) ? 1 : 0.7,
                    }}
                  />
                ))}
              </div>
            </div>
          </Tile>
        </section>

        {/* ── 4. timeline ─────────────────────────────────────────────── */}
        <section aria-label="بعد كده">
          <SectionTitle action="كل المهام" onAction={() => go('tasks')}>
            بعد كده
          </SectionTitle>
          <div className="lf-card divide-y" style={{ borderColor: 'var(--lf-border)' }}>
            {upcoming.length ? (
              upcoming.map((t) => {
                const time = clockOf(t);
                const p = priorityOf(t);
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => go('tasks')}
                    className="lf-focusable w-full flex items-center gap-3 px-4 py-3 text-right hover:bg-[var(--lf-surface-2)] transition-colors"
                    style={{ minHeight: 56, borderColor: 'var(--lf-border)' }}
                  >
                    <span
                      className="w-1 h-8 rounded-full flex-shrink-0"
                      style={{ background: p.color }}
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[14px] font-semibold truncate">
                        {t.title || t.name || 'مهمة'}
                      </span>
                      <span className="block text-[11px] lf-muted lf-num">
                        {time ? <span className="lf-ltr">{time}</span> : 'من غير وقت'}
                        {t.is_overdue ? ' · متأخرة' : ''}
                      </span>
                    </span>
                    <span
                      className="w-9 h-9 rounded-full border flex items-center justify-center flex-shrink-0"
                      style={{ borderColor: 'var(--lf-border-strong)' }}
                      aria-hidden="true"
                    >
                      <Check size={15} strokeWidth={2.4} className="lf-faint" />
                    </span>
                  </button>
                );
              })
            ) : (
              <div className="px-4 py-5 text-center">
                <p className="text-[13px] lf-muted">مفيش مهام تانية النهاردة.</p>
              </div>
            )}
          </div>
        </section>

        {/* ── 5. habit quick-log ──────────────────────────────────────── */}
        {habits.length ? (
          <section aria-label="تسجيل العادات">
            <SectionTitle action="كل العادات" onAction={() => go('habits')}>
              سجّل بسرعة
            </SectionTitle>
            <div className="flex gap-2 overflow-x-auto lf-no-scrollbar pb-1">
              {habits.map((h) => {
                const done = logged[h.id] ?? h.completed_today;
                return (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => {
                      const next = !done;
                      setLogged((s) => ({ ...s, [h.id]: next }));
                      onHabitToggle?.(h, next);
                    }}
                    aria-pressed={!!done}
                    className="lf-focusable lf-press flex-shrink-0 flex items-center gap-2 h-12 px-3.5 rounded-[14px] border text-[13px] font-semibold"
                    style={{
                      background: done ? 'rgba(45,212,191,0.12)' : 'var(--lf-surface)',
                      borderColor: done ? 'rgba(45,212,191,0.35)' : 'var(--lf-border)',
                      color: done ? 'var(--lf-teal)' : 'var(--lf-text-dim)',
                    }}
                  >
                    {done ? <Check size={15} strokeWidth={2.6} /> : <Circle size={15} strokeWidth={2} />}
                    <span className="max-w-[9rem] truncate">{h.name || h.title || 'عادة'}</span>
                  </button>
                );
              })}
            </div>
          </section>
        ) : null}

        {/* ── 6. goal context ─────────────────────────────────────────── */}
        {goals.length ? (
          <section aria-label="الهدف">
            <SectionTitle action="كل الأهداف" onAction={() => go('goals')}>
              هدفك
            </SectionTitle>
            <div className="lf-card p-4">
              <div className="flex items-start gap-3 mb-3">
                <span
                  className="w-9 h-9 rounded-[12px] flex items-center justify-center flex-shrink-0"
                  style={{ background: 'var(--lf-primary-soft)', color: 'var(--lf-accent)' }}
                >
                  <Flag size={16} strokeWidth={2.2} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-bold truncate">{goals[0].title || 'هدف'}</p>
                  <p className="text-[11px] lf-muted lf-num">
                    <span className="lf-ltr">
                      {goals[0].completedTasks ?? 0} / {goals[0].linkedTasks ?? 0}
                    </span>{' '}
                    مهمة مرتبطة
                  </p>
                </div>
                <span className="text-[13px] font-bold lf-num" style={{ color: 'var(--lf-teal)' }}>
                  <span className="lf-ltr">{Math.round(goals[0].progress ?? 0)}%</span>
                </span>
              </div>
              <div className="h-1.5 rounded-full overflow-hidden" style={{ background: 'var(--lf-border-strong)' }}>
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${Math.max(2, Math.min(100, Math.round(goals[0].progress ?? 0)))}%`,
                    background: 'var(--lf-teal)',
                  }}
                />
              </div>
            </div>
          </section>
        ) : null}

        {/* ── 7. feed ─────────────────────────────────────────────────── */}
        {insights.length ? (
          <section aria-label="آخر حاجة حصلت">
            <SectionTitle>آخر حاجة حصلت</SectionTitle>
            <div className="lf-card px-4 py-1">
              {insights.slice(0, 3).map((it, i) => (
                <div
                  key={it.id ?? i}
                  className="flex items-start gap-2.5 py-3"
                  style={i ? { borderTop: '1px solid var(--lf-border)' } : undefined}
                >
                  <span
                    className="w-1.5 h-1.5 rounded-full mt-2 flex-shrink-0"
                    style={{ background: 'var(--lf-accent)' }}
                  />
                  <p className="text-[12px] lf-muted leading-relaxed">
                    {it.message || it.text || it.title || 'تحديث'}
                  </p>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {/* ── 8. evening reflection (only when it is actually evening) ── */}
        {isEvening ? (
          <section>
            <div className="lf-card p-4 flex items-center gap-3">
              <span
                className="w-10 h-10 rounded-[13px] flex items-center justify-center flex-shrink-0"
                style={{ background: 'var(--lf-primary-soft)', color: 'var(--lf-accent)' }}
              >
                <Moon size={18} strokeWidth={2} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-bold">وقفة اليوم</p>
                <p className="text-[11px] lf-muted">اكتب سطرين واقفل يومك</p>
              </div>
              <button type="button" className="lf-ghost lf-focusable" onClick={() => go('mood')}>
                ابدأ
                <ArrowLeft size={15} strokeWidth={2} />
              </button>
            </div>
          </section>
        ) : null}

        {/* footer note: what the screen is honest about */}
        <p className="text-[10px] lf-faint text-center pt-2 flex items-center justify-center gap-1">
          <ListChecks size={11} strokeWidth={2} />
          <span className="lf-num">
            <span className="lf-ltr">{summary?.tasks?.pending ?? 0}</span> مهمة مفتوحة إجمالاً
          </span>
          {typeof score === 'number' ? (
            <>
              <span aria-hidden="true">·</span>
              <TrendingUp size={11} strokeWidth={2} />
              <span className="lf-num">
                <span className="lf-ltr">{score}%</span> النهاردة
              </span>
            </>
          ) : null}
        </p>
      </main>
    </div>
  );
}
