/**
 * HabitsViewV2 — LifeFlow habits screen (redesigned)
 * =================================================
 * Same job as HabitsView.jsx, same design system as DashboardHomeV2.
 *
 * What changed in the hierarchy:
 *   - the habits you still have to do come first, the finished ones collapse
 *     into one quiet section instead of every card shouting "أُنجزت اليوم"
 *   - one row = one habit, one 44px action on the inline-end edge; the
 *     count habits get a real stepper instead of a "+1" button
 *   - a single progress line at the top, not a bar plus a ring plus badges
 *   - the habit's own emoji stays (it is the user's data), but it sits in a
 *     tinted tile using the colour the habit was created with, so it reads as
 *     an avatar, not as UI decoration
 *
 * Data: the /dashboard payload (habits, each with completed_today) or a
 * `habits` prop. Mutations are optional callbacks; the screen also toggles
 * locally so it renders and feels alive without a backend.
 */

import { useMemo, useState } from 'react';
import { Check, Flame, Minus, Plus, Target } from 'lucide-react';
import { EmptyState, ProgressBar, SectionTitle } from '../common/LifeFlowUI';

const FREQ_LABEL = {
  daily: 'يومي',
  weekly: 'أسبوعي',
  monthly: 'شهري',
  custom: 'مخصص',
};

function tint(hex, alpha) {
  if (!hex || typeof hex !== 'string' || !hex.startsWith('#') || hex.length !== 7) {
    return 'rgba(124,107,255,0.14)';
  }
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

function HabitRow({ habit, done, value, onToggle, onStep, allowUndo = true }) {
  const isCount = habit?.habit_type === 'count';
  const target = Math.max(1, Number(habit?.target_value) || 1);
  const current = value ?? (Number(habit?.current_value) || (done ? target : 0));
  const streak = Number(habit?.current_streak) || 0;
  const name = habit?.name_ar || habit?.name || 'عادة';
  const color = habit?.color || '#7C6BFF';

  return (
    <div
      className="flex items-center gap-3 px-3 py-2.5"
      style={{ minHeight: 68, borderTop: '1px solid var(--lf-border)' }}
    >
      <span
        className="w-11 h-11 rounded-[14px] flex items-center justify-center flex-shrink-0 text-[20px]"
        style={{ background: tint(color, done ? 0.10 : 0.16), opacity: done ? 0.65 : 1 }}
        aria-hidden="true"
      >
        {habit?.icon || '•'}
      </span>

      <div className="min-w-0 flex-1">
        <p
          className="text-[14px] font-semibold leading-snug truncate"
          style={{ color: done ? 'var(--lf-text-faint)' : 'var(--lf-text)' }}
        >
          {name}
        </p>
        <p className="text-[11px] lf-muted mt-0.5 flex items-center gap-1.5">
          {streak > 0 ? (
            <span className="flex items-center gap-0.5 lf-num" style={{ color: 'var(--lf-amber)' }}>
              <Flame size={11} strokeWidth={2.4} />
              <span className="lf-ltr">{streak}</span>
            </span>
          ) : null}
          {streak > 0 ? <span aria-hidden="true">·</span> : null}
          <span>{FREQ_LABEL[habit?.frequency_type] || 'يومي'}</span>
          {isCount ? (
            <>
              <span aria-hidden="true">·</span>
              <span className="lf-num">
                الهدف <span className="lf-ltr">{target}</span> {habit?.count_label || ''}
              </span>
            </>
          ) : null}
        </p>
      </div>

      {isCount ? (
        <div className="flex items-center gap-1 flex-shrink-0">
          <button
            type="button"
            onClick={() => onStep?.(habit, -1)}
            aria-label="أنقص واحد"
            className="lf-focusable w-10 h-10 rounded-[12px] flex items-center justify-center border lf-muted"
            style={{ borderColor: 'var(--lf-border)' }}
          >
            <Minus size={15} strokeWidth={2.4} />
          </button>
          <span
            className="lf-num text-[14px] font-bold w-9 text-center"
            style={{ color: done ? 'var(--lf-teal)' : 'var(--lf-text)' }}
          >
            <span className="lf-ltr">{current}</span>
          </span>
          <button
            type="button"
            onClick={() => onStep?.(habit, 1)}
            aria-label="زود واحد"
            className="lf-focusable w-10 h-10 rounded-[12px] flex items-center justify-center border"
            style={{
              borderColor: done ? 'rgba(45,212,191,0.35)' : 'var(--lf-border)',
              background: done ? 'rgba(45,212,191,0.12)' : 'transparent',
              color: done ? 'var(--lf-teal)' : 'var(--lf-text-dim)',
            }}
          >
            <Plus size={15} strokeWidth={2.4} />
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => !(done && !allowUndo) && onToggle?.(habit)}
          disabled={done && !allowUndo}
          aria-pressed={!!done}
          aria-label={done ? 'إلغاء التسجيل' : 'سجّل العادة'}
          className="lf-focusable lf-press w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0 border"
          style={{
            borderColor: done ? 'transparent' : 'var(--lf-border-strong)',
            background: done ? 'rgba(45,212,191,0.14)' : 'transparent',
            color: done ? 'var(--lf-teal)' : 'var(--lf-text-faint)',
          }}
        >
          <Check size={18} strokeWidth={2.6} />
        </button>
      )}
    </div>
  );
}

export default function HabitsViewV2({
  dashboardData,
  habits,
  isLoading = false,
  onAddHabit,
  onCheckIn,
  onLogValue,
  allowUndo = true,
}) {
  const [toggled, setToggled] = useState({});
  const [values, setValues] = useState({});

  const source = Array.isArray(habits)
    ? habits
    : Array.isArray(dashboardData?.habits)
      ? dashboardData.habits
      : [];

  const list = useMemo(
    () =>
      source.map((h) => {
        const target = Math.max(1, Number(h?.target_value) || 1);
        const done =
          toggled[h.id] ?? h.completed_today ?? (Number(h?.current_value) >= target);
        return { ...h, _done: !!done };
      }),
    [source, toggled]
  );

  const open = list.filter((h) => !h._done);
  const done = list.filter((h) => h._done);
  const pct = list.length ? Math.round((done.length / list.length) * 100) : 0;
  const longest = list.reduce((m, h) => Math.max(m, Number(h?.longest_streak) || 0), 0);

  const toggle = (habit) => {
    setToggled((s) => ({ ...s, [habit.id]: !(s[habit.id] ?? habit.completed_today) }));
    onCheckIn?.(habit);
  };

  const step = (habit, delta) => {
    const target = Math.max(1, Number(habit?.target_value) || 1);
    const base = values[habit.id] ?? Number(habit?.current_value) ?? 0;
    const next = Math.max(0, Math.min(target, base + delta));
    setValues((v) => ({ ...v, [habit.id]: next }));
    setToggled((s) => ({ ...s, [habit.id]: next >= target }));
    onLogValue?.(habit, next);
  };

  if (isLoading) {
    return (
      <div dir="rtl" className="lf-dash pt-5 space-y-3">
        <div className="h-7 w-28 rounded-lg bg-[var(--lf-surface-2)] animate-pulse" />
        <div className="h-20 rounded-[20px] bg-[var(--lf-surface)] animate-pulse" />
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-[68px] rounded-[18px] bg-[var(--lf-surface-2)] animate-pulse" />
        ))}
      </div>
    );
  }

  return (
    <div dir="rtl" className="lf-dash pb-28">
      <div className="mx-auto w-full max-w-[1080px]">
        <header className="pt-5 pb-3 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-[22px] font-extrabold leading-tight">العادات</h1>
            <p className="text-[12px] lf-muted mt-0.5 lf-num">
              <span className="lf-num">{done.length} من {list.length}</span> ·{' '}
              <span className="lf-ltr">{pct}%</span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => onAddHabit?.()}
            className="lf-cta lf-focusable flex-shrink-0 px-4"
            style={{ minHeight: 44 }}
          >
            <Plus size={17} strokeWidth={2.6} />
            جديد
          </button>
        </header>

        <main className="space-y-3">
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
                <span className="lf-ltr">{done.length}</span> خلصوا
              </span>
              {longest > 0 ? (
                <span className="lf-num flex items-center gap-1" style={{ color: 'var(--lf-amber)' }}>
                  <Flame size={11} strokeWidth={2.4} />
                  أطول سلسلة <span className="lf-ltr">{longest}</span>
                </span>
              ) : null}
              <span className="lf-num">
                <span className="lf-ltr">{open.length}</span> فاضلين
              </span>
            </div>
          </div>

          {!list.length ? (
            <EmptyState
              icon={Target}
              title="مفيش عادات لسه"
              hint="عادة واحدة صغيرة بتتكرر أحسن من عشرة بتتنسي."
              action="أضف عادة"
              onAction={() => onAddHabit?.()}
            />
          ) : (
            <>
              {open.length ? (
                <section>
                  <SectionTitle count={open.length}>فاضلة النهاردة</SectionTitle>
                  <div className="lf-card overflow-hidden">
                    {open.map((h) => (
                      <HabitRow
                        key={h.id}
                        habit={h}
                        done={false}
                        value={values[h.id]}
                        onToggle={toggle}
                        onStep={step}
                        allowUndo={allowUndo}
                      />
                    ))}
                  </div>
                </section>
              ) : (
                <div className="lf-card p-4 text-center">
                  <p className="text-[14px] font-bold mb-0.5">خلصت كل عاداتك النهاردة</p>
                  <p className="text-[12px] lf-muted">دي أحسن حاجة هتشوفها في اليوم.</p>
                </div>
              )}

              {done.length ? (
                <section>
                  <SectionTitle count={done.length}>خلصت النهاردة</SectionTitle>
                  <div className="lf-card overflow-hidden" style={{ opacity: 0.85 }}>
                    {done.map((h) => (
                      <HabitRow
                        key={h.id}
                        habit={h}
                        done
                        value={values[h.id]}
                        onToggle={toggle}
                        onStep={step}
                        allowUndo={allowUndo}
                      />
                    ))}
                  </div>
                </section>
              ) : null}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
