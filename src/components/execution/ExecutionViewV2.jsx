/**
 * ExecutionViewV2 — LifeFlow "نفّذ" screen (redesigned)
 * ===================================================
 * Same design system as the other v2 screens.
 *
 * What this screen is for: one block at a time. The old flow spread the same
 * job across five stages (start → plan → execute → reward → narrative) with a
 * different layout for each. Here it is one screen with two states:
 *
 *   idle    → start the day (one button, three lines saying what happens)
 *   active  → the current block is the hero: what it is, how long, a timer,
 *             and the only two honest actions (خلصت / تخطى). The rest of the
 *             plan sits under it as a quiet list.
 *
 * The timer is local (it counts down from the block's duration in the browser);
 * nothing is written to the server until the block is completed or skipped.
 */

import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckSquare,
  Coffee,
  Flag,
  Pause,
  Play,
  SkipForward,
  Target,
  Timer,
  Zap,
} from 'lucide-react';
import { ProgressBar, SectionTitle } from '../common/LifeFlowUI';

const TYPE = {
  task: { label: 'مهمة', Icon: CheckSquare, color: 'var(--lf-teal)' },
  habit: { label: 'عادة', Icon: Target, color: 'var(--lf-amber)' },
  break: { label: 'بريك', Icon: Coffee, color: 'var(--lf-accent)' },
  focus: { label: 'تركيز', Icon: Timer, color: 'var(--lf-primary)' },
};

const PRIORITY_LABEL = {
  urgent: 'عاجل',
  high: 'مهم',
  medium: 'عادي',
  low: 'هادئ',
};

function mmss(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

function BlockRow({ block }) {
  const t = TYPE[block?.type] || TYPE.task;
  const done = block?.status === 'completed';
  const skipped = block?.status === 'skipped';
  return (
    <div
      className="flex items-center gap-3 px-3 py-2.5"
      style={{ minHeight: 56, borderTop: '1px solid var(--lf-border)' }}
    >
      <span
        className="w-9 h-9 rounded-[11px] flex items-center justify-center flex-shrink-0"
        style={{
          background: done || skipped ? 'var(--lf-surface-3)' : 'var(--lf-surface-2)',
          color: done ? 'var(--lf-teal)' : skipped ? 'var(--lf-text-faint)' : t.color,
        }}
      >
        {done ? <Check size={16} strokeWidth={2.6} /> : <t.Icon size={16} strokeWidth={2} />}
      </span>
      <div className="min-w-0 flex-1">
        <p
          className="text-[13px] font-semibold truncate"
          style={{
            color: done || skipped ? 'var(--lf-text-faint)' : 'var(--lf-text)',
            textDecoration: skipped ? 'line-through' : 'none',
          }}
        >
          {block?.title || block?.name || 'نشاط'}
        </p>
        <p className="text-[11px] lf-muted lf-num">
          {t.label} · <span className="lf-ltr">{block?.duration || 0}</span>د
        </p>
      </div>
    </div>
  );
}

export default function ExecutionViewV2({
  state = 'loading',
  plan,
  currentBlock,
  progress,
  isLoading = false,
  isMutating = false,
  onStartDay,
  onCompleteBlock,
  onSkipBlock,
  onEndDay,
}) {
  const blocks = plan?.blocks || [];
  const total = progress?.total ?? blocks.length;
  const completed = progress?.completed ?? blocks.filter((b) => b.status === 'completed').length;
  const pct = total ? Math.round((completed / total) * 100) : 0;

  const duration = Math.max(1, Number(currentBlock?.duration) || 25);
  const [left, setLeft] = useState(duration * 60);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    setLeft(duration * 60);
    setRunning(false);
  }, [currentBlock?.id, duration]);

  useEffect(() => {
    if (!running) return undefined;
    const id = setInterval(() => {
      setLeft((v) => {
        if (v <= 1) {
          setRunning(false);
          return 0;
        }
        return v - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [running]);

  const remaining = useMemo(
    () => blocks.filter((b) => b.status !== 'completed' && b.id !== currentBlock?.id),
    [blocks, currentBlock]
  );

  if (isLoading || state === 'loading') {
    return (
      <div dir="rtl" className="lf-dash pt-5 space-y-3">
        <div className="h-7 w-36 rounded-lg bg-[var(--lf-surface-2)] animate-pulse" />
        <div className="h-52 rounded-[24px] bg-[var(--lf-surface)] animate-pulse" />
        <div className="h-40 rounded-[20px] bg-[var(--lf-surface-2)] animate-pulse" />
      </div>
    );
  }

  /* ── idle: the day has not started ──────────────────────────────────── */
  if (state === 'idle') {
    return (
      <div dir="rtl" className="lf-dash pb-28">
        <div className="mx-auto w-full max-w-[1080px]">
          <header className="pt-5 pb-3">
            <h1 className="text-[22px] font-extrabold leading-tight">نفّذ</h1>
            <p className="text-[12px] lf-muted mt-0.5">يومك لسه ما بدأش</p>
          </header>

          <main className="space-y-3">
            <section className="lf-hero p-5">
              <div className="flex items-center gap-2 mb-3">
                <span
                  className="w-7 h-7 rounded-[10px] flex items-center justify-center"
                  style={{ background: 'var(--lf-primary-soft)', color: 'var(--lf-accent)' }}
                >
                  <Zap size={15} strokeWidth={2.4} />
                </span>
                <span className="text-[12px] font-bold" style={{ color: 'var(--lf-accent)' }}>
                  ابدأ يومك
                </span>
              </div>
              <h2 className="text-[20px] font-extrabold leading-snug mb-2">
                هرتّب لك يومك في بلوكات قصيرة
              </h2>
              <ul className="space-y-2 mb-4">
                {[
                  'مهامك وعاداتك النهاردة بتتحول لبلوكات بوقت',
                  'بتشتغل على بلوك واحد في المرة، مش على القائمة كلها',
                  'تقدر تخطى أو تأجل أي بلوك من غير ما اليوم يقع',
                ].map((line) => (
                  <li key={line} className="flex items-start gap-2 text-[13px] lf-muted leading-relaxed">
                    <Check size={14} strokeWidth={2.4} className="mt-[3px] flex-shrink-0" style={{ color: 'var(--lf-teal)' }} />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                onClick={() => onStartDay?.()}
                disabled={isMutating}
                className="lf-cta lf-focusable w-full"
                style={{ opacity: isMutating ? 0.6 : 1 }}
              >
                <Play size={17} strokeWidth={2.4} fill="currentColor" />
                ابدأ اليوم
              </button>
            </section>
          </main>
        </div>
      </div>
    );
  }

  /* ── done: the day was closed ────────────────────────────────────────── */
  if (state === 'done') {
    return (
      <div dir="rtl" className="lf-dash pb-28">
        <div className="mx-auto w-full max-w-[1080px]">
          <header className="pt-5 pb-3">
            <h1 className="text-[22px] font-extrabold leading-tight">يومك اتقفل</h1>
            <p className="text-[12px] lf-muted mt-0.5">شوف ملخص النهاردة في التحليلات</p>
          </header>
          <main className="space-y-3">
            <div className="lf-card p-5 text-center">
              <p className="text-[34px] font-extrabold lf-num leading-none mb-1" style={{ color: 'var(--lf-teal)' }}>
                <span className="lf-ltr">{pct}%</span>
              </p>
              <p className="text-[13px] lf-muted">
                <span className="lf-num lf-ltr">{completed} / {total}</span> بلوك خلصوا
              </p>
            </div>
          </main>
        </div>
      </div>
    );
  }

  /* ── active ──────────────────────────────────────────────────────────── */
  const t = TYPE[currentBlock?.type] || TYPE.task;
  const finished = !currentBlock;

  return (
    <div dir="rtl" className="lf-dash pb-28">
      <div className="mx-auto w-full max-w-[1080px]">
        <header className="pt-5 pb-3 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-[22px] font-extrabold leading-tight">خطة النهاردة</h1>
            <p className="text-[12px] lf-muted mt-0.5 lf-num">
              <span className="lf-num">{completed} من {total}</span> بلوك خلصوا
            </p>
          </div>
          <button
            type="button"
            onClick={() => onEndDay?.()}
            disabled={isMutating}
            className="lf-ghost lf-focusable flex-shrink-0"
            style={{ minHeight: 44 }}
          >
            <Flag size={15} strokeWidth={2.2} />
            اقفل اليوم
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
              <span className="lf-num"><span className="lf-ltr">{completed}</span> خلصوا</span>
              <span className="lf-num"><span className="lf-ltr">{Math.max(0, total - completed)}</span> فاضلين</span>
            </div>
          </div>

          {finished ? (
            <section className="lf-card p-5 text-center">
              <p className="text-[15px] font-bold mb-1">خلصت كل البلوكات</p>
              <p className="text-[12px] lf-muted mb-4">اقفل يومك عشان تشوف الملخص.</p>
              <button
                type="button"
                onClick={() => onEndDay?.()}
                disabled={isMutating}
                className="lf-cta lf-focusable w-full"
              >
                اقفل اليوم
              </button>
            </section>
          ) : (
            <section className="lf-hero p-5">
              <div className="flex items-center gap-2 mb-3">
                <span
                  className="w-7 h-7 rounded-[10px] flex items-center justify-center"
                  style={{ background: 'rgba(45,212,191,0.14)', color: t.color }}
                >
                  <t.Icon size={15} strokeWidth={2.4} />
                </span>
                <span className="text-[13px] font-bold" style={{ color: t.color }}>
                  البلوك الحالي · {t.label}
                </span>
                {currentBlock?.priority ? (
                  <span className="lf-chip">{PRIORITY_LABEL[currentBlock.priority] || currentBlock.priority}</span>
                ) : null}
              </div>

              <h2 className="text-[21px] font-extrabold leading-[1.45] mb-3">
                {currentBlock?.title || currentBlock?.name || 'نشاط'}
              </h2>

              <div className="flex items-center gap-3 mb-1">
                <span
                  className="lf-num text-[30px] font-extrabold leading-none"
                  style={{ color: left === 0 ? 'var(--lf-amber)' : 'var(--lf-text)' }}
                >
                  <span className="lf-ltr">{mmss(left)}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setRunning((r) => !r)}
                  className="lf-focusable lf-press w-11 h-11 rounded-full flex items-center justify-center border"
                  style={{ borderColor: 'var(--lf-border-strong)', color: 'var(--lf-text-dim)' }}
                  aria-label={running ? 'وقفة' : 'ابدأ المؤقت'}
                >
                  {running ? <Pause size={16} strokeWidth={2.4} /> : <Play size={16} strokeWidth={2.4} />}
                </button>
              </div>
              <p className="text-[12px] lf-faint mb-4">
                مؤقت محلي، بيعد على جهازك · البلوك <span className="lf-num">{currentBlock?.duration || 0}</span> دقيقة
              </p>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onCompleteBlock?.(currentBlock)}
                  disabled={isMutating}
                  className="lf-cta lf-focusable flex-1 max-w-[420px]"
                  style={{ opacity: isMutating ? 0.6 : 1 }}
                >
                  <Check size={17} strokeWidth={2.6} />
                  خلصت
                </button>
                <button
                  type="button"
                  onClick={() => onSkipBlock?.(currentBlock)}
                  disabled={isMutating}
                  className="lf-ghost lf-focusable"
                >
                  <SkipForward size={15} strokeWidth={2} />
                  تخطى
                </button>
              </div>
            </section>
          )}

          {remaining.length ? (
            <section>
              <SectionTitle count={remaining.length}>بعد كده</SectionTitle>
              <div className="lf-card overflow-hidden">
                {remaining.slice(0, 8).map((b) => (
                  <BlockRow key={b.id} block={b} />
                ))}
              </div>
            </section>
          ) : null}
        </main>
      </div>
    </div>
  );
}
