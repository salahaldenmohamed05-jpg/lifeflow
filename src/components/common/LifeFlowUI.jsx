/**
 * LifeFlow UI — shared primitives for the v2 screens
 * ==================================================
 * One place for the pieces the dashboard, tasks and habits screens all use,
 * so the three of them cannot drift apart.
 *
 * Tokens live in src/styles/lifeflow-theme.css (.lf-* classes). Nothing here
 * adds a dependency: React + the Lucide icons the app already has.
 */

import { ChevronLeft } from 'lucide-react';

/* ── data formatting shared by every list row ──────────────────────────── */

export const PRIORITY = {
  urgent: { label: 'عاجل', color: 'var(--lf-rose)' },
  high: { label: 'مهم', color: 'var(--lf-amber)' },
  medium: { label: 'عادي', color: 'var(--lf-teal)' },
  low: { label: 'هادئ', color: 'var(--lf-text-faint)' },
};

export function priorityOf(task) {
  return PRIORITY[task?.priority] || PRIORITY.medium;
}

export function clockOf(task) {
  const raw = task?.due_time || task?.dueTime;
  if (!raw) return null;
  const m = String(raw).match(/(\d{1,2}):(\d{2})/);
  return m ? `${m[1].padStart(2, '0')}:${m[2]}` : null;
}

export function minutesOf(task) {
  const v = task?.estimated_minutes ?? task?.estimatedMinutes;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/* ── primitives ────────────────────────────────────────────────────────── */

export function Ring({ value, size = 64, stroke = 6, color = 'var(--lf-teal)', label }) {
  const pct = Math.max(0, Math.min(100, Math.round(value || 0)));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative flex-shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--lf-border-strong)"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c - (c * pct) / 100}
          style={{ transition: 'stroke-dashoffset 420ms ease-out' }}
        />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">
        <span className="lf-num text-[15px] font-bold">{label ?? `${pct}%`}</span>
      </div>
    </div>
  );
}

export function Tile({ children, className = '', onClick, label }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      aria-label={label}
      className={`lf-tile lf-press lf-focusable text-right p-4 ${
        onClick ? 'cursor-pointer' : ''
      } ${className}`}
    >
      {children}
    </Tag>
  );
}

export function SectionTitle({ children, action, onAction, count }) {
  return (
    <div className="flex items-center justify-between mb-2 px-1">
      <h2 className="text-[15px] font-bold flex items-center gap-1.5">
        {children}
        {typeof count === 'number' ? (
          <span className="lf-num text-[12px] font-semibold lf-faint">{count}</span>
        ) : null}
      </h2>
      {action ? (
        <button
          type="button"
          onClick={onAction}
          className="lf-focusable flex items-center gap-0.5 text-[12px] font-semibold lf-muted hover:text-[var(--lf-text)] transition-colors"
        >
          {action}
          <ChevronLeft size={14} strokeWidth={2} />
        </button>
      ) : null}
    </div>
  );
}

export function ProgressBar({ value, color = 'var(--lf-teal)', height = 6 }) {
  const pct = Math.max(0, Math.min(100, Math.round(value || 0)));
  return (
    <div
      className="w-full rounded-full overflow-hidden"
      style={{ height, background: 'var(--lf-border-strong)' }}
      role="progressbar"
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className="h-full rounded-full"
        style={{ width: `${pct}%`, background: color, transition: 'width 420ms ease-out' }}
      />
    </div>
  );
}

export function EmptyState({ icon: Icon, title, hint, action, onAction }) {
  return (
    <div className="lf-card p-6 text-center">
      {Icon ? <Icon size={22} className="mx-auto mb-3 lf-faint" strokeWidth={1.8} /> : null}
      <p className="text-[15px] font-bold mb-1">{title}</p>
      {hint ? <p className="text-[13px] lf-muted mb-4">{hint}</p> : null}
      {action ? (
        <button type="button" className="lf-ghost lf-focusable mx-auto" onClick={onAction}>
          {action}
        </button>
      ) : null}
    </div>
  );
}
