/**
 * AnalyticsViewV2 — LifeFlow analytics screen (redesigned)
 * ======================================================
 * Same design system as the rest of v2. One screen, one reading order:
 *
 *   score today → what it is made of → the numbers → the trend → what the app
 *   noticed
 *
 * The old screen spread this over four tabs (overview, insights, performance,
 * audit) with a chart library, a radial gauge, a radar chart and gradient
 * cards. Tabs hid the numbers behind a choice the user did not know how to
 * make; here the overview is the screen, and the weekly audit stays a premium
 * feature reached from its own row.
 *
 * Pure screen: props in, markup out. AnalyticsViewV2Connected owns the API.
 */

import { useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart2,
  ChevronLeft,
  Lightbulb,
  Minus,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { EmptyState, ProgressBar, SectionTitle } from '../common/LifeFlowUI';

const scoreTone = (v) =>
  v >= 80 ? 'var(--lf-teal)' : v >= 50 ? 'var(--lf-amber)' : 'var(--lf-rose)';

function Trend({ rows, range }) {
  const bars = useMemo(() => {
    const list = Array.isArray(rows) ? rows.slice(-range) : [];
    return list.map((r) => ({
      date: (r?.date || r?.score_date || '').slice(0, 10),
      value: Number(r?.overall_score ?? r?.score ?? r?.productivity_score) || 0,
    }));
  }, [rows, range]);

  if (!bars.length) return null;
  const max = Math.max(...bars.map((b) => b.value), 100);

  return (
    <div className="flex items-end gap-1 h-28" aria-label="منحنى الأداء">
      {bars.map((b) => (
        <div key={b.date} className="flex-1 flex flex-col items-center gap-1">
          <span className="text-[9px] lf-faint lf-num">{b.value}</span>
          <div
            className="w-full rounded-t-[4px]"
            style={{
              height: `${Math.max(6, (b.value / max) * 76)}px`,
              background: scoreTone(b.value),
              opacity: 0.85,
            }}
            title={`${b.date} · ${b.value}/100`}
          />
          <span className="text-[9px] lf-faint lf-num">{b.date.slice(8)}</span>
        </div>
      ))}
    </div>
  );
}

export default function AnalyticsViewV2({
  todayScore,
  history7,
  history30,
  summary,
  overview,
  insights,
  isLoading = false,
  isPremium = false,
  isGenerating = false,
  onGenerateInsights,
  onViewChange,
}) {
  const [range, setRange] = useState(7);

  const overall = Number(todayScore?.overall_score) || 0;
  const delta = Number(todayScore?.score_delta) || 0;
  const DeltaIcon = delta > 0 ? ArrowUpRight : delta < 0 ? ArrowDownRight : Minus;

  const tasks = summary?.tasks || overview?.task_completion || {};
  const habits = summary?.habits || overview?.habit_completion || {};
  const mood = summary?.mood || overview?.mood || {};
  const onTime = overview?.on_time || {};

  const subScores = [
    { label: 'الإنتاجية', value: Number(todayScore?.productivity_score) || 0, color: 'var(--lf-accent)' },
    { label: 'التركيز', value: Number(todayScore?.focus_score) || 0, color: 'var(--lf-teal)' },
    { label: 'الاتساق', value: Number(todayScore?.consistency_score) || 0, color: 'var(--lf-amber)' },
  ];

  const topInsights = Array.isArray(insights) ? insights.slice(0, 3) : [];

  if (isLoading) {
    return (
      <div dir="rtl" className="lf-dash pt-5 space-y-3">
        <div className="h-7 w-32 rounded-lg bg-[var(--lf-surface-2)] animate-pulse" />
        <div className="h-40 rounded-[24px] bg-[var(--lf-surface)] animate-pulse" />
        <div className="h-28 rounded-[18px] bg-[var(--lf-surface-2)] animate-pulse" />
      </div>
    );
  }

  return (
    <div dir="rtl" className="lf-dash pb-28">
      <div className="mx-auto w-full max-w-[1080px]">
        <header className="pt-5 pb-3 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-[22px] font-extrabold leading-tight">التحليلات</h1>
            <p className="text-[12px] lf-muted mt-0.5">أرقام النهاردة واللي فات</p>
          </div>
          <div
            className="flex gap-1 p-1 rounded-[14px] flex-shrink-0"
            style={{ background: 'var(--lf-surface)', border: '1px solid var(--lf-border)' }}
            role="tablist"
          >
            {[7, 30].map((r) => (
              <button
                key={r}
                type="button"
                role="tab"
                aria-selected={range === r}
                onClick={() => setRange(r)}
                className="lf-focusable rounded-[10px] text-[12px] font-bold px-3 lf-num"
                style={{
                  minHeight: 34,
                  background: range === r ? 'var(--lf-surface-3)' : 'transparent',
                  color: range === r ? 'var(--lf-text)' : 'var(--lf-text-dim)',
                }}
              >
                {r === 7 ? '7 أيام' : '30 يوم'}
              </button>
            ))}
          </div>
        </header>

        <main className="space-y-3">
          {/* today's score */}
          <section className="lf-hero p-5">
            <div className="flex items-center gap-2 mb-3">
              <span
                className="w-7 h-7 rounded-[10px] flex items-center justify-center"
                style={{ background: 'var(--lf-primary-soft)', color: 'var(--lf-accent)' }}
              >
                <TrendingUp size={15} strokeWidth={2.4} />
              </span>
              <span className="text-[13px] font-bold" style={{ color: 'var(--lf-accent)' }}>
                أداء النهاردة
              </span>
              {todayScore?.score_date ? (
                <span className="lf-chip lf-num lf-ltr">{String(todayScore.score_date).slice(5)}</span>
              ) : null}
            </div>

            <div className="flex items-end gap-2 mb-4">
              <span className="lf-num text-[40px] font-extrabold leading-none" style={{ color: scoreTone(overall) }}>
                <span className="lf-ltr">{overall || '—'}</span>
              </span>
              <span className="text-[13px] lf-muted mb-1">من 100</span>
              {delta !== 0 ? (
                <span
                  className="flex items-center gap-0.5 text-[12px] font-bold mb-1.5 lf-num"
                  style={{ color: delta > 0 ? 'var(--lf-teal)' : 'var(--lf-rose)' }}
                >
                  <DeltaIcon size={13} strokeWidth={2.4} />
                  <span className="lf-ltr">{Math.abs(delta)}</span>
                </span>
              ) : null}
            </div>

            <div className="space-y-2.5">
              {subScores.map((s) => (
                <div key={s.label}>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[11px] lf-muted">{s.label}</span>
                    <span className="text-[11px] font-bold lf-num">
                      <span className="lf-ltr">{s.value}</span>
                    </span>
                  </div>
                  <ProgressBar value={s.value} color={s.color} height={5} />
                </div>
              ))}
            </div>
          </section>

          {/* the numbers */}
          <section className="grid grid-cols-2 gap-3" aria-label="أرقام اليوم">
            <div className="lf-tile p-4">
              <p className="lf-micro mb-1">المهام</p>
              <p className="text-[19px] font-extrabold lf-num leading-none">
                <span className="lf-ltr">{tasks.completed || 0} / {tasks.total || 0}</span>
              </p>
              {Number(tasks.overdue || overview?.overdue?.count) > 0 ? (
                <p className="text-[10px] mt-1 lf-num" style={{ color: 'var(--lf-rose)' }}>
                  <span className="lf-ltr">{tasks.overdue || overview?.overdue?.count}</span> متأخرة
                </p>
              ) : null}
            </div>
            <div className="lf-tile p-4">
              <p className="lf-micro mb-1">العادات</p>
              <p className="text-[19px] font-extrabold lf-num leading-none">
                <span className="lf-ltr">{habits.completed || 0} / {habits.total || 0}</span>
              </p>
              {Number(habits.percentage || habits.rate) > 0 ? (
                <p className="text-[10px] mt-1 lf-num" style={{ color: 'var(--lf-teal)' }}>
                  <span className="lf-ltr">{habits.percentage || habits.rate}%</span>
                </p>
              ) : null}
            </div>
            <div className="lf-tile p-4">
              <p className="lf-micro mb-1">المزاج</p>
              <p className="text-[19px] font-extrabold lf-num leading-none">
                {mood.has_checked_in ? (
                  <>
                    <span className="lf-ltr">{mood.score || mood.average || '—'}</span>
                    <span className="text-[11px] lf-faint"> /10</span>
                  </>
                ) : (
                  <span className="text-[13px] font-bold">لسه</span>
                )}
              </p>
              {!mood.has_checked_in ? (
                <p className="text-[10px] mt-1 lf-muted">مسجلتش النهاردة</p>
              ) : null}
            </div>
            <div className="lf-tile p-4">
              <p className="lf-micro mb-1">في الوقت</p>
              <p className="text-[19px] font-extrabold lf-num leading-none">
                <span className="lf-ltr">{onTime.rate || 0}%</span>
              </p>
              {Number(onTime.total) > 0 ? (
                <p className="text-[10px] mt-1 lf-muted lf-num">
                  <span className="lf-ltr">{onTime.on_time || 0} / {onTime.total}</span>
                </p>
              ) : null}
            </div>
          </section>

          {/* trend */}
          <section>
            <SectionTitle>آخر {range === 7 ? '7 أيام' : '30 يوم'}</SectionTitle>
            <div className="lf-card p-4">
              {range === 7 && Array.isArray(history7) && history7.length ? (
                <Trend rows={history7} range={7} />
              ) : Array.isArray(history30) && history30.length ? (
                <Trend rows={history30} range={range} />
              ) : (
                <p className="text-[12px] lf-muted text-center py-6">مفيش بيانات كفاية لسه</p>
              )}
            </div>
          </section>

          {/* what the app noticed */}
          <section>
            <SectionTitle
              action={isPremium ? (isGenerating ? 'بيجهز…' : 'رؤى جديدة') : null}
              onAction={onGenerateInsights}
            >
              اللي لاحظته
            </SectionTitle>

            {!isPremium ? (
              <div className="lf-card p-4 flex items-center gap-3">
                <span
                  className="w-9 h-9 rounded-[12px] flex items-center justify-center flex-shrink-0"
                  style={{ background: 'rgba(251,191,36,0.12)', color: 'var(--lf-amber)' }}
                >
                  <Lightbulb size={16} strokeWidth={2.2} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-bold">الرؤى الأسبوعية للمشتركين</p>
                  <p className="text-[11px] lf-muted">تحليل أعمق لسلوكك مع توصيات</p>
                </div>
              </div>
            ) : topInsights.length ? (
              <div className="space-y-2">
                {topInsights.map((ins, i) => (
                  <div key={ins.id ?? i} className="lf-card p-4">
                    <p className="text-[12px] leading-relaxed">{ins.title || ins.content || ins.description || ins.summary || 'رؤية'}</p>
                    {ins.content && ins.title ? (
                      <p className="text-[11px] lf-muted mt-1 leading-relaxed">{ins.content}</p>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState
                icon={Sparkles}
                title="لسه مفيش رؤى"
                hint="اطلب رؤى جديدة بعد ما تسجل كام يوم."
                action={isGenerating ? 'بيجهز…' : 'اطلب رؤى'}
                onAction={onGenerateInsights}
              />
            )}
          </section>

          {isPremium ? (
            <button
              type="button"
              onClick={() => onViewChange?.('performance')}
              className="lf-focusable lf-card lf-press w-full flex items-center gap-3 px-4 py-3 text-right"
              style={{ minHeight: 56 }}
            >
              <span
                className="w-9 h-9 rounded-[12px] flex items-center justify-center flex-shrink-0"
                style={{ background: 'var(--lf-surface-2)', color: 'var(--lf-accent)' }}
              >
                <BarChart2 size={16} strokeWidth={2.2} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-bold">التقرير الأسبوعي</span>
                <span className="block text-[11px] lf-muted">تدقيق أسبوعي للي عملته</span>
              </span>
              <ChevronLeft size={16} className="lf-faint flex-shrink-0" />
            </button>
          ) : null}
        </main>
      </div>
    </div>
  );
}
