/**
 * MoodViewV2 — LifeFlow mood screen (redesigned)
 * ============================================
 * Same design system as the rest of v2.
 *
 * Hierarchy: how you feel right now is the only thing the screen asks for
 * until it is answered. Once it is, the same card becomes the answer (score,
 * emotions, note, the app's read on it) and the numbers move below it.
 *
 * Pure screen: props in, markup out. MoodViewV2Connected owns the API.
 */

import { useMemo, useState } from 'react';
import { Flame, Heart, Sparkles } from 'lucide-react';
import { EmptyState, ProgressBar, SectionTitle } from '../common/LifeFlowUI';

const EMOTIONS = ['مبسوط', 'مرتاح', 'متحمس', 'هادي', 'متوتر', 'تعبان', 'زهقان', 'قلقان'];

const toneOf = (score) =>
  score <= 3 ? 'var(--lf-rose)' : score <= 6 ? 'var(--lf-amber)' : 'var(--lf-teal)';

function DayBars({ entries }) {
  const rows = useMemo(() => {
    const byDate = {};
    (entries || []).forEach((e) => {
      const key = (e?.date || e?.created_at || '').slice(0, 10);
      if (!key) return;
      const score = Number(e?.mood_score ?? e?.score) || 0;
      if (!byDate[key] || score > byDate[key]) byDate[key] = score;
    });
    return Object.entries(byDate)
      .sort((a, b) => (a[0] < b[0] ? -1 : 1))
      .slice(-14);
  }, [entries]);

  if (!rows.length) return null;

  return (
    <div className="flex items-end justify-between gap-1 h-24" aria-label="آخر ١٤ يوم">
      {rows.map(([date, score]) => (
        <div key={date} className="flex-1 flex flex-col items-center gap-1">
          <div
            className="w-full rounded-t-[4px]"
            style={{
              height: `${Math.max(6, (score / 10) * 76)}px`,
              background: toneOf(score),
              opacity: 0.85,
            }}
            title={`${date} · ${score}/10`}
          />
          <span className="text-[9px] lf-faint lf-num">{date.slice(8)}</span>
        </div>
      ))}
    </div>
  );
}

export default function MoodViewV2({
  today,
  stats,
  log,
  isLoading = false,
  isSaving = false,
  onLog,
}) {
  const [score, setScore] = useState(null);
  const [emotions, setEmotions] = useState(null);
  const [note, setNote] = useState(null);
  const [editing, setEditing] = useState(false);

  const logged = !!today?.logged_today;
  const todayScore = Number(today?.mood_score) || null;

  // The check-in endpoint upserts, so an entry that exists can be corrected.
  // Until the user touches a control, the form shows what is already saved.
  const savedEmotions = Array.isArray(today?.emotions) ? today.emotions : [];
  const scoreValue = score ?? todayScore ?? null;
  const emotionValue = emotions ?? savedEmotions;
  const noteValue = note ?? today?.note ?? '';
  const showForm = !logged || editing;

  const toggleEmotion = (e) =>
    setEmotions(
      emotionValue.includes(e) ? emotionValue.filter((x) => x !== e) : [...emotionValue, e]
    );

  const save = () => {
    if (!scoreValue) return;
    onLog?.({ score: scoreValue, emotions: emotionValue, note: noteValue });
    setEditing(false);
    setScore(null);
    setEmotions(null);
    setNote(null);
  };

  if (isLoading) {
    return (
      <div dir="rtl" className="lf-dash pt-5 space-y-3">
        <div className="h-7 w-28 rounded-lg bg-[var(--lf-surface-2)] animate-pulse" />
        <div className="h-52 rounded-[24px] bg-[var(--lf-surface)] animate-pulse" />
        <div className="h-24 rounded-[18px] bg-[var(--lf-surface-2)] animate-pulse" />
      </div>
    );
  }

  return (
    <div dir="rtl" className="lf-dash pb-28">
      <div className="mx-auto w-full max-w-[1080px]">
        <header className="pt-5 pb-3 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-[22px] font-extrabold leading-tight">المزاج</h1>
            <p className="text-[12px] lf-muted mt-0.5">
              {logged && todayScore ? (
                <>
                  مسجل النهاردة <span className="lf-num">{todayScore}</span>/10
                </>
              ) : (
                'لسه مسجلتش النهاردة'
              )}
            </p>
          </div>
          {stats?.streak > 0 ? (
            <span className="lf-chip lf-chip--amber lf-num flex-shrink-0">
              <Flame size={12} strokeWidth={2.4} />
              {stats.streak}
            </span>
          ) : null}
        </header>

        <main className="space-y-3">
          {!showForm ? (
            <section className="lf-hero p-5">
              <div className="flex items-center gap-2 mb-3">
                <span
                  className="w-7 h-7 rounded-[10px] flex items-center justify-center"
                  style={{ background: 'var(--lf-primary-soft)', color: 'var(--lf-accent)' }}
                >
                  <Heart size={15} strokeWidth={2.4} />
                </span>
                <span className="text-[13px] font-bold" style={{ color: 'var(--lf-accent)' }}>
                  مزاجك النهاردة
                </span>
                <button
                  type="button"
                  onClick={() => setEditing(true)}
                  className="lf-focusable lf-press ms-auto text-[12px] font-bold px-3 h-8 rounded-[10px]"
                  style={{
                    background: 'var(--lf-surface-2)',
                    border: '1px solid var(--lf-border)',
                    color: 'var(--lf-text-dim)',
                  }}
                >
                  تعديل
                </button>
              </div>

              <div className="flex items-end gap-2 mb-3">
                <span
                  className="lf-num text-[38px] font-extrabold leading-none"
                  style={{ color: toneOf(todayScore || 0) }}
                >
                  <span className="lf-ltr">{todayScore || '—'}</span>
                </span>
                <span className="text-[13px] lf-muted mb-1">من 10</span>
              </div>

              {today?.note ? (
                <p className="text-[13px] lf-muted leading-relaxed mb-2">{today.note}</p>
              ) : null}
              {today?.ai_insight ? (
                <p className="text-[12px] leading-relaxed flex items-start gap-1.5" style={{ color: 'var(--lf-accent)' }}>
                  <Sparkles size={13} strokeWidth={2} className="mt-[3px] flex-shrink-0" />
                  <span>{today.ai_insight}</span>
                </p>
              ) : null}
            </section>
          ) : (
            <section className="lf-hero p-5">
              <h2 className="text-[19px] font-extrabold leading-snug mb-1">
                {logged ? 'عدّل مزاج النهاردة' : 'إزيك النهاردة؟'}
              </h2>
              <p className="text-[12px] lf-muted mb-4">10 ثواني، وده اللي بيخلي ترتيب يومك أذكى.</p>

              <div className="grid grid-cols-10 gap-1 mb-4" role="group" aria-label="درجة المزاج">
                {Array.from({ length: 10 }).map((_, i) => {
                  const v = i + 1;
                  const active = scoreValue === v;
                  return (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setScore(v)}
                      aria-pressed={active}
                      className="lf-focusable lf-press rounded-[10px] text-[13px] font-bold lf-num"
                      style={{
                        height: 44,
                        background: active ? toneOf(v) : 'var(--lf-surface-2)',
                        color: active ? '#0A0E17' : 'var(--lf-text-dim)',
                        border: '1px solid ' + (active ? 'transparent' : 'var(--lf-border)'),
                      }}
                    >
                      {v}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap gap-1.5 mb-4">
                {EMOTIONS.map((e) => {
                  const active = emotionValue.includes(e);
                  return (
                    <button
                      key={e}
                      type="button"
                      onClick={() => toggleEmotion(e)}
                      aria-pressed={active}
                      className="lf-focusable lf-press h-10 px-3 rounded-full text-[12px] font-semibold border"
                      style={{
                        background: active ? 'rgba(45,212,191,0.12)' : 'transparent',
                        borderColor: active ? 'rgba(45,212,191,0.35)' : 'var(--lf-border)',
                        color: active ? 'var(--lf-teal)' : 'var(--lf-text-dim)',
                      }}
                    >
                      {e}
                    </button>
                  );
                })}
              </div>

              <textarea
                value={noteValue}
                onChange={(e) => setNote(e.target.value)}
                placeholder="تحب تكتب حاجة؟ (اختياري)"
                rows={2}
                className="w-full rounded-[14px] p-3 text-[13px] mb-3 lf-focusable"
                style={{
                  background: 'var(--lf-surface-2)',
                  border: '1px solid var(--lf-border)',
                  color: 'var(--lf-text)',
                  resize: 'none',
                }}
              />

              <button
                type="button"
                onClick={save}
                disabled={isSaving || !scoreValue}
                className="lf-cta lf-focusable w-full"
                style={{ opacity: isSaving || !scoreValue ? 0.5 : 1 }}
              >
                {logged ? 'حدّث مزاجك' : 'سجّل مزاجك'}
              </button>
            </section>
          )}

          <section className="grid grid-cols-3 gap-3" aria-label="إحصائيات المزاج">
            {[
              { label: 'متوسط ٣٠ يوم', value: stats?.average ? stats.average.toFixed(1) : '—' },
              { label: 'السلسلة', value: stats?.streak || 0 },
              { label: 'تسجيلات', value: stats?.total_entries || 0 },
            ].map((s) => (
              <div key={s.label} className="lf-tile p-3 text-center">
                <p className="text-[18px] font-extrabold lf-num leading-none mb-1">
                  <span className="lf-ltr">{s.value}</span>
                </p>
                <p className="text-[10px] lf-muted">{s.label}</p>
              </div>
            ))}
          </section>

          {Array.isArray(log) && log.length ? (
            <section>
              <SectionTitle>آخر أسبوعين</SectionTitle>
              <div className="lf-card p-4">
                <DayBars entries={log} />
                <div
                  className="flex items-center gap-3 mt-3 pt-3"
                  style={{ borderTop: '1px solid var(--lf-border)' }}
                >
                  {[
                    { tone: 'var(--lf-teal)', label: '7–10' },
                    { tone: 'var(--lf-amber)', label: '4–6' },
                    { tone: 'var(--lf-rose)', label: '1–3' },
                  ].map((l) => (
                    <span key={l.label} className="flex items-center gap-1.5 text-[10px] lf-muted">
                      <span className="w-2 h-2 rounded-[3px]" style={{ background: l.tone }} />
                      <span className="lf-num">
                        <span className="lf-ltr">{l.label}</span>
                      </span>
                    </span>
                  ))}
                </div>
              </div>
            </section>
          ) : (
            <EmptyState
              icon={Heart}
              title="لسه مفيش تاريخ"
              hint="سجّل مزاجك كام يوم وهتلاقي هنا خط بيبان."
            />
          )}
        </main>
      </div>
    </div>
  );
}
