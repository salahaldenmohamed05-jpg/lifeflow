/**
 * TasksViewV2 — LifeFlow tasks screen (redesigned)
 * ===============================================
 * Same job as TasksView.jsx, same design system as DashboardHomeV2.
 *
 * What changed in the hierarchy:
 *   - one progress line instead of a ring + bar + three counters
 *   - one filter axis at a time (scope tabs, then optional category chips)
 *   - three sections that mean something: late / today / done
 *   - one tap target per row (the circle); edit and delete move behind a menu
 *     instead of sitting on every row
 *   - no emoji as UI icons; the app's category emoji is gone from chrome
 *
 * Data: the /dashboard payload (today_tasks) or a `tasks` prop if the caller
 * has the fuller /tasks list. Mutations are optional callbacks — this screen
 * renders and toggles locally, and calls the handler when one is passed.
 */

import { useMemo, useState } from 'react';
import {
  Check,
  Clock,
  ListChecks,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  EmptyState,
  ProgressBar,
  SectionTitle,
  clockOf,
  minutesOf,
  priorityOf,
} from '../common/LifeFlowUI';

const CATEGORY_LABEL = {
  university: 'الجامعة',
  work: 'العمل',
  health: 'الصحة',
  fitness: 'الرياضة',
  finance: 'المالية',
  personal: 'شخصي',
  social: 'اجتماعي',
  learning: 'التطوير',
  other: 'أخرى',
};

function TaskRow({ task, done, onToggle, onMenu, overdue, disabled }) {
  const time = clockOf(task);
  const mins = minutesOf(task);
  const p = priorityOf(task);
  const category = CATEGORY_LABEL[task?.category] || null;

  return (
    <div
      className="flex items-center gap-3 px-3 py-2.5"
      style={{ minHeight: 64, borderTop: '1px solid var(--lf-border)' }}
    >
      <span
        className="w-1 rounded-full flex-shrink-0"
        style={{ height: 34, background: done ? 'var(--lf-border-strong)' : p.color }}
        aria-hidden="true"
      />

      <div className="min-w-0 flex-1">
        <p
          className="text-[14px] font-semibold leading-snug"
          style={{
            color: done ? 'var(--lf-text-faint)' : 'var(--lf-text)',
            textDecoration: done ? 'line-through' : 'none',
            display: '-webkit-box',
            WebkitLineClamp: 2,
            WebkitBoxOrient: 'vertical',
            overflow: 'hidden',
          }}
        >
          {task?.title || task?.name || 'مهمة'}
        </p>
        <p className="text-[11px] lf-muted mt-0.5 flex items-center gap-1.5 flex-wrap">
          {time ? (
            <span className="lf-ltr lf-num">{time}</span>
          ) : (
            <span>من غير وقت</span>
          )}
          {category ? <span aria-hidden="true">·</span> : null}
          {category ? <span>{category}</span> : null}
          {mins ? <span aria-hidden="true">·</span> : null}
          {mins ? (
            <span className="lf-num flex items-center gap-0.5">
              <Clock size={10} strokeWidth={2.2} />
              {mins}د
            </span>
          ) : null}
          {overdue ? (
            <span className="lf-chip lf-chip--rose" style={{ padding: '1px 7px' }}>
              متأخرة
            </span>
          ) : null}
        </p>
      </div>

      <button
        type="button"
        onClick={() => onMenu?.(task)}
        aria-label="خيارات المهمة"
        className="lf-focusable w-11 h-11 rounded-[12px] flex items-center justify-center flex-shrink-0 lf-muted hover:text-[var(--lf-text)] transition-colors"
      >
        <MoreHorizontal size={18} strokeWidth={2} />
      </button>

      <button
        type="button"
        onClick={() => !disabled && onToggle?.(task)}
        disabled={disabled}
        aria-pressed={!!done}
        aria-label={done ? 'إرجاع المهمة' : 'خلصت المهمة'}
        className="lf-focusable lf-press w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0 border"
        style={{
          borderColor: done ? 'transparent' : 'var(--lf-border-strong)',
          background: done ? 'rgba(45,212,191,0.14)' : 'transparent',
          color: done ? 'var(--lf-teal)' : 'var(--lf-text-faint)',
        }}
      >
        <Check size={18} strokeWidth={2.6} />
      </button>
    </div>
  );
}

export default function TasksViewV2({
  dashboardData,
  tasks,
  isLoading = false,
  onViewChange,
  onAddTask,
  onEditTask,
  onDeleteTask,
  onCompleteTask,
  onUncompleteTask,
  onScopeChange,
  allowUndo = true,
}) {
  const [scope, setScope] = useState('today');
  const [category, setCategory] = useState(null);
  const [menuTask, setMenuTask] = useState(null);
  const [toggled, setToggled] = useState({});

  const source = Array.isArray(tasks)
    ? tasks
    : Array.isArray(dashboardData?.today_tasks)
      ? dashboardData.today_tasks
      : [];

  const withDone = useMemo(
    () => source.map((t) => ({ ...t, _done: toggled[t.id] ?? t.status === 'completed' })),
    [source, toggled]
  );

  const open = withDone.filter((t) => !t._done);
  const done = withDone.filter((t) => t._done);

  const todayISO = dashboardData?.date?.today || null;
  const dated = (t) => !!(t?.due_date || t?.due_time);
  const late = open.filter((t) => t.is_overdue);
  const undated = open.filter((t) => !t.is_overdue && !dated(t));
  const scheduled = open.filter((t) => !t.is_overdue && dated(t));
  const today = scheduled.filter((t) => !t.due_date || t.due_date === todayISO);
  const later = scheduled.filter((t) => t.due_date && t.due_date !== todayISO);
  const backlog = undated.length || (dashboardData?.summary?.tasks?.no_due_date ?? 0);

  const totalToday = dashboardData?.summary?.tasks?.total_today ?? withDone.length;
  const doneToday = dashboardData?.summary?.tasks?.completed_today ?? done.length;
  const pct = totalToday ? Math.round((doneToday / totalToday) * 100) : 0;

  const categories = useMemo(() => {
    const counts = {};
    open.forEach((t) => {
      if (!t.category) return;
      counts[t.category] = (counts[t.category] || 0) + 1;
    });
    return Object.entries(counts).sort((a, b) => b[1] - a[1]);
  }, [open]);

  const matchesCategory = (t) => !category || t.category === category;

  const isDone = (task) => !!(toggled[task.id] ?? task.status === 'completed');

  const toggle = (task) => {
    const next = !isDone(task);
    setToggled((s) => ({ ...s, [task.id]: next }));
    if (next) onCompleteTask?.(task);
    else onUncompleteTask?.(task);
  };

  if (isLoading) {
    return (
      <div dir="rtl" className="lf-dash pt-5 space-y-3">
        <div className="h-7 w-32 rounded-lg bg-[var(--lf-surface-2)] animate-pulse" />
        <div className="h-16 rounded-[20px] bg-[var(--lf-surface)] animate-pulse" />
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-16 rounded-[18px] bg-[var(--lf-surface-2)] animate-pulse" />
        ))}
      </div>
    );
  }

  const section = (title, list, opts = {}) =>
    list.length ? (
      <section>
        <SectionTitle count={list.length}>{title}</SectionTitle>
        <div className="lf-card overflow-hidden">
          {list.map((t) => (
            <TaskRow
              key={t.id}
              task={t}
              done={!!opts.done}
              overdue={!!opts.overdue}
              disabled={!!opts.done && !allowUndo}
              onToggle={toggle}
              onMenu={setMenuTask}
            />
          ))}
        </div>
      </section>
    ) : null;

  const nothingAtAll = !withDone.length;

  return (
    <div dir="rtl" className="lf-dash pb-28">
      <div className="mx-auto w-full max-w-[1080px]">
        <header className="pt-5 pb-3 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-[22px] font-extrabold leading-tight">المهام</h1>
            <p className="text-[12px] lf-muted mt-0.5 lf-num">
              <span className="lf-num">{doneToday} من {totalToday}</span> خلصوا النهاردة
            </p>
          </div>
          <button
            type="button"
            onClick={() => onAddTask?.()}
            className="lf-cta lf-focusable flex-shrink-0 px-4"
            style={{ minHeight: 44 }}
          >
            <Plus size={17} strokeWidth={2.6} />
            جديد
          </button>
        </header>

        <main className="space-y-3">
          {/* one progress representation */}
          <div className="lf-card p-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[12px] font-semibold lf-muted">تقدم النهاردة</span>
              <span className="text-[13px] font-bold lf-num" style={{ color: 'var(--lf-teal)' }}>
                <span className="lf-ltr">{pct}%</span>
              </span>
            </div>
            <ProgressBar value={pct} />
            <div className="flex items-center justify-between mt-2 text-[11px] lf-muted">
              <span className="lf-num">
                <span className="lf-ltr">{doneToday}</span> خلصوا
              </span>
              {late.length ? (
                <span className="lf-num" style={{ color: 'var(--lf-rose)' }}>
                  <span className="lf-ltr">{late.length}</span> متأخرة
                </span>
              ) : null}
              <span className="lf-num">
                <span className="lf-ltr">{Math.max(0, totalToday - doneToday)}</span> فاضلين
              </span>
            </div>
          </div>

          {/* scope: one axis, 44px */}
          <div
            className="flex gap-1 p-1 rounded-[16px]"
            style={{ background: 'var(--lf-surface)', border: '1px solid var(--lf-border)' }}
            role="tablist"
          >
            {[
              { id: 'today', label: 'النهاردة' },
              { id: 'all', label: 'كل المهام' },
            ].map((t) => {
              const active = scope === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setScope(t.id);
                    onScopeChange?.(t.id);
                  }}
                  className="lf-focusable flex-1 rounded-[12px] text-[13px] font-bold transition-colors"
                  style={{
                    minHeight: 40,
                    background: active ? 'var(--lf-surface-3)' : 'transparent',
                    color: active ? 'var(--lf-text)' : 'var(--lf-text-dim)',
                  }}
                >
                  {t.label}
                </button>
              );
            })}
          </div>

          {scope === 'today' && categories.length > 1 ? (
            <div className="flex gap-2 overflow-x-auto lf-no-scrollbar pb-0.5">
              <button
                type="button"
                onClick={() => setCategory(null)}
                className="lf-focusable lf-press flex-shrink-0 inline-flex items-center gap-1.5 h-10 px-3 rounded-full text-[12px] font-semibold border"
                style={{
                  borderColor: !category ? 'rgba(45,212,191,0.35)' : 'var(--lf-border)',
                  background: !category ? 'rgba(45,212,191,0.12)' : 'var(--lf-surface)',
                  color: !category ? 'var(--lf-teal)' : 'var(--lf-text-dim)',
                }}
              >
                الكل
              </button>
              {categories.map(([key, n]) => {
                const active = category === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setCategory(active ? null : key)}
                    className="lf-focusable lf-press flex-shrink-0 inline-flex items-center gap-1.5 h-10 px-3 rounded-full text-[12px] font-semibold border"
                    style={{
                      borderColor: active ? 'rgba(45,212,191,0.35)' : 'var(--lf-border)',
                      background: active ? 'rgba(45,212,191,0.12)' : 'var(--lf-surface)',
                      color: active ? 'var(--lf-teal)' : 'var(--lf-text-dim)',
                    }}
                  >
                    {CATEGORY_LABEL[key] || 'أخرى'}
                    <span className="lf-ltr lf-num" style={{ opacity: 0.65 }}>
                      {n}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : null}

          {nothingAtAll ? (
            <EmptyState
              icon={ListChecks}
              title="مفيش مهام النهاردة"
              hint="ابدأ بمهمة واحدة صغيرة، أحسن من قائمة طويلة."
              action="أضف مهمة"
              onAction={() => onAddTask?.()}
            />
          ) : (
            <>
              {section('متأخرة', late.filter(matchesCategory), { overdue: true })}
              {section('النهاردة', today.filter(matchesCategory))}
              {scope === 'all' ? section('قادمة', later.filter(matchesCategory)) : null}
              {scope === 'all' ? section('من غير تاريخ', undated.filter(matchesCategory)) : null}
              {done.length ? section('مكتملة النهاردة', done, { done: true }) : null}

              {scope === 'today' && backlog > 0 ? (
                <button
                  type="button"
                  onClick={() => setScope('all')}
                  className="lf-focusable lf-card lf-press w-full flex items-center justify-between px-4 py-3 text-right"
                  style={{ minHeight: 56 }}
                >
                  <span className="text-[13px] lf-muted">
                    <span className="lf-num lf-ltr">{backlog}</span> مهمة من غير تاريخ محدد
                  </span>
                  <span className="text-[12px] font-semibold" style={{ color: 'var(--lf-teal)' }}>
                    اعرضهم
                  </span>
                </button>
              ) : null}

              {scope === 'all' && !open.length ? (
                <EmptyState icon={Check} title="مفيش حاجة مفتوحة" hint="كل المهام خلصت." />
              ) : null}
            </>
          )}

        </main>
      </div>

      {/* action sheet — one row, one menu, instead of three icons per task */}
      {menuTask ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center"
          onClick={() => setMenuTask(null)}
          role="presentation"
        >
          <div className="absolute inset-0" style={{ background: 'rgba(0,0,0,0.55)' }} />
          <div
            className="relative w-full max-w-[440px] lf-card p-2 mb-4 mx-3"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="px-3 py-2 text-[12px] lf-muted truncate">{menuTask.title}</p>
            <button
              type="button"
              onClick={() => {
                onEditTask?.(menuTask);
                setMenuTask(null);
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
                onDeleteTask?.(menuTask);
                setMenuTask(null);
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
