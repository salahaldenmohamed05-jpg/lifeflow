/**
 * GoalsViewV2 — LifeFlow goals screen (redesigned)
 * ==============================================
 * Same design system as the dashboard, tasks and habits screens.
 *
 * What changed in the hierarchy:
 *   - one overall progress line, then one card per goal with the number that
 *     matters (progress) as the anchor, instead of a gradient bar plus badges
 *   - edit and delete live behind a "…" menu on the card, not as icons on
 *     every card
 *   - finished goals drop into one quiet section
 *
 * Pure screen: props in, markup out. The connected wrapper
 * (GoalsViewV2Connected.jsx) owns the API and the goal modal.
 */

import { useMemo, useState } from 'react';
import { CalendarDays, Flag, MoreHorizontal, Pencil, Plus, Target, Trash2 } from 'lucide-react';
import { EmptyState, ProgressBar, SectionTitle } from '../common/LifeFlowUI';

function daysLeft(value) {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  const today = new Date();
  const a = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const b = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((a - b) / 86400000);
}

function GoalCard({ goal, onMenu, finished = false }) {
  const pct = Math.max(0, Math.min(100, Math.round(Number(goal?.progress) || 0)));
  const linkedTasks = goal?.linked_tasks?.length ?? goal?.linkedTasks ?? 0;
  const doneTasks = goal?.linked_tasks?.filter((t) => t.status === 'completed').length ?? goal?.completedTasks ?? 0;
  const linkedHabits = goal?.linked_habits?.length ?? 0;
  const doneHabits = goal?.linked_habits?.filter((h) => h.completed_today).length ?? 0;
  const left = finished ? null : daysLeft(goal?.target_date);

  return (
    <div className="lf-card p-4">
      <div className="flex items-start gap-3">
        <span
          className="w-10 h-10 rounded-[13px] flex items-center justify-center flex-shrink-0"
          style={{ background: 'var(--lf-primary-soft)', color: 'var(--lf-accent)' }}
        >
          <Flag size={17} strokeWidth={2.2} />
        </span>

        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-bold leading-snug">{goal?.title || 'هدف'}</p>
          <p className="text-[11px] lf-muted mt-0.5 flex items-center gap-1.5 flex-wrap">
            {linkedTasks > 0 ? (
              <span className="lf-num">
                <span className="lf-ltr">{doneTasks} / {linkedTasks}</span> مهمة
              </span>
            ) : null}
            {linkedTasks > 0 && linkedHabits > 0 ? <span aria-hidden="true">·</span> : null}
            {linkedHabits > 0 ? (
              <span className="lf-num">
                <span className="lf-ltr">{doneHabits} / {linkedHabits}</span> عادة
              </span>
            ) : null}
            {!linkedTasks && !linkedHabits ? <span>من غير حاجة مرتبطة</span> : null}
            {left !== null ? <span aria-hidden="true">·</span> : null}
            {left !== null ? (
              <span
                className="flex items-center gap-0.5 lf-num"
                style={{ color: left < 0 ? 'var(--lf-rose)' : undefined }}
              >
                <CalendarDays size={10} strokeWidth={2.2} />
                {left < 0 ? (
                  <>اتأخر <span className="lf-ltr">{Math.abs(left)}</span> يوم</>
                ) : left === 0 ? (
                  'آخر يوم النهاردة'
                ) : (
                  <>فاضل <span className="lf-ltr">{left}</span> يوم</>
                )}
              </span>
            ) : null}
          </p>
        </div>

        <span className="text-[15px] font-extrabold lf-num flex-shrink-0" style={{ color: 'var(--lf-teal)' }}>
          <span className="lf-ltr">{pct}%</span>
        </span>

        <button
          type="button"
          onClick={() => onMenu?.(goal)}
          aria-label="خيارات الهدف"
          className="lf-focusable w-11 h-11 -me-2 rounded-[12px] flex items-center justify-center flex-shrink-0 lf-muted hover:text-[var(--lf-text)] transition-colors"
        >
          <MoreHorizontal size={18} strokeWidth={2} />
        </button>
      </div>

      <div className="mt-3">
        <ProgressBar value={pct} height={6} />
      </div>
    </div>
  );
}

export default function GoalsViewV2({
  goals,
  isLoading = false,
  onAddGoal,
  onEditGoal,
  onDeleteGoal,
}) {
  const [menuGoal, setMenuGoal] = useState(null);

  const list = Array.isArray(goals) ? goals : [];
  const active = useMemo(
    () => list.filter((g) => (Number(g?.progress) || 0) < 100 && g?.status !== 'completed'),
    [list]
  );
  const finished = useMemo(
    () => list.filter((g) => (Number(g?.progress) || 0) >= 100 || g?.status === 'completed'),
    [list]
  );
  // average over the goals still being worked on; a finished goal at 100% would
  // otherwise flatter the number
  const avgBase = active.length ? active : list;
  const avg = avgBase.length
    ? Math.round(avgBase.reduce((s, g) => s + (Number(g?.progress) || 0), 0) / avgBase.length)
    : 0;

  if (isLoading) {
    return (
      <div dir="rtl" className="lf-dash pt-5 space-y-3">
        <div className="h-7 w-28 rounded-lg bg-[var(--lf-surface-2)] animate-pulse" />
        <div className="h-20 rounded-[20px] bg-[var(--lf-surface)] animate-pulse" />
        {[0, 1].map((i) => (
          <div key={i} className="h-28 rounded-[20px] bg-[var(--lf-surface-2)] animate-pulse" />
        ))}
      </div>
    );
  }

  return (
    <div dir="rtl" className="lf-dash pb-28">
      <div className="mx-auto w-full max-w-[1080px]">
        <header className="pt-5 pb-3 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-[22px] font-extrabold leading-tight">الأهداف</h1>
            <p className="text-[12px] lf-muted mt-0.5 lf-num">
              <span className="lf-ltr">{list.length}</span> أهداف ·{' '}
              <span className="lf-ltr">{finished.length}</span> خلصوا
            </p>
          </div>
          <button
            type="button"
            onClick={() => onAddGoal?.()}
            className="lf-cta lf-focusable flex-shrink-0 px-4"
            style={{ minHeight: 44 }}
          >
            <Plus size={17} strokeWidth={2.6} />
            هدف جديد
          </button>
        </header>

        <main className="space-y-3">
          {list.length ? (
            <div className="lf-card p-4">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[12px] font-semibold lf-muted">متوسط تقدم اللي شغال عليه</span>
                <span className="text-[13px] font-bold lf-num" style={{ color: 'var(--lf-teal)' }}>
                  <span className="lf-ltr">{avg}%</span>
                </span>
              </div>
              <ProgressBar value={avg} />
            </div>
          ) : null}

          {!list.length ? (
            <EmptyState
              icon={Target}
              title="مفيش أهداف لسه"
              hint="الهدف بيربط المهام الصغيرة بحاجة كبيرة، والمهمة بتبقى ليها معنى."
              action="أنشئ هدف"
              onAction={() => onAddGoal?.()}
            />
          ) : (
            <>
              {active.length ? (
                <section className="space-y-3">
                  <SectionTitle count={active.length}>شغال عليها</SectionTitle>
                  {active.map((g) => (
                    <GoalCard key={g.id} goal={g} onMenu={setMenuGoal} />
                  ))}
                </section>
              ) : null}

              {finished.length ? (
                <section className="space-y-3">
                  <SectionTitle count={finished.length}>خلصت</SectionTitle>
                  <div style={{ opacity: 0.75 }} className="space-y-3">
                    {finished.map((g) => (
                      <GoalCard key={g.id} goal={g} onMenu={setMenuGoal} finished />
                    ))}
                  </div>
                </section>
              ) : null}
            </>
          )}
        </main>
      </div>

      {menuGoal ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center"
          onClick={() => setMenuGoal(null)}
          role="presentation"
        >
          <div className="absolute inset-0" style={{ background: 'rgba(0,0,0,0.55)' }} />
          <div
            className="relative w-full max-w-[440px] lf-card p-2 mb-4 mx-3"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="px-3 py-2 text-[12px] lf-muted truncate">{menuGoal.title}</p>
            <button
              type="button"
              onClick={() => {
                onEditGoal?.(menuGoal);
                setMenuGoal(null);
              }}
              className="lf-focusable w-full flex items-center gap-2.5 px-3 rounded-[12px] text-[14px] font-semibold hover:bg-[var(--lf-surface-2)]"
              style={{ minHeight: 48 }}
            >
              <Pencil size={16} strokeWidth={2} className="lf-muted" />
              تعديل
            </button>
            <button
              type="button"
              onClick={() => {
                onDeleteGoal?.(menuGoal);
                setMenuGoal(null);
              }}
              className="lf-focusable w-full flex items-center gap-2.5 px-3 rounded-[12px] text-[14px] font-semibold hover:bg-[var(--lf-surface-2)]"
              style={{ minHeight: 48, color: 'var(--lf-rose)' }}
            >
              <Trash2 size={16} strokeWidth={2} />
              حذف
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
