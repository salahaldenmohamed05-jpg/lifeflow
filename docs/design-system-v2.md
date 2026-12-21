# LifeFlow — design system v2 (dashboard)

Derived from `ui-ux-pro-max` (MIT) searches run against this app: `--domain style --rtl full`,
`--domain color`, `--domain typography`, `--domain ux`. The tool recommends; the values below are
the ones that fit LifeFlow and are already implemented.

Scope: the main dashboard screen only. As of 2026-12-21 v2 is what opens by default; the old
screens are still in place behind `?dash=v1`, so no other screen was rewritten.

## Why the old screen needed this

The current dashboard stacks ~15 cards in one column with equal weight: hero, overdue banner,
do-now card, streak strip, coach card, summary, engagement bar, weekly achievement, timeline,
behaviour card, goal card, celebration, life feed, weekly narrative, evening CTA. Every card has
its own accent colour and its own radius, emoji stand in for icons, and the first screen asks the
person to read before it tells them what to do.

v2 keeps the same information but ranks it: one action first, then the state of the day, then the
list, then the optional layers.

## Style

**Bento grid, dark first.** Modular tiles of different weight (2x1, 1x1, full width), 20px card
radius, 18px tile radius, 12px gaps, borders instead of glow shadows. Source: `bento-box-grid`,
`rtl_level: full`, dark supported.

Rules that come out of that:

- One primary CTA per screen (the hero). Everything else is a ghost button or a row.
- One accent per meaning: teal = progress/done, amber = streak, rose = overdue/danger,
  purple = the one action. Never two accents in the same card.
- Gradients only in the hero. No `shadow-glow`, no animated background on this screen.
- Icons are Lucide only, 14–20px, stroke 1.75–2.4. No emoji as icons.

## Colour

Tokens live in `src/styles/lifeflow-theme.css`, scoped to `.lf-dash`. Brand hue kept (#6C63FF
family) so it still reads as LifeFlow.

| Token | Dark | Light | Use |
|---|---|---|---|
| `--lf-bg` | `#0A0E17` | `#F6F7FB` | page |
| `--lf-surface` | `#121A2B` | `#FFFFFF` | cards |
| `--lf-surface-2` | `#18223A` | `#F1F4FA` | tiles |
| `--lf-border` | `rgba(255,255,255,.07)` | `rgba(15,23,42,.08)` | hairlines |
| `--lf-text` | `#E9EDF7` | `#0F172A` | primary text |
| `--lf-text-dim` | `#93A1B8` | `#475569` | secondary |
| `--lf-text-faint` | `#7C8CA6` | `#64748B` | micro labels |
| `--lf-primary` | `#6350F0` | `#5B4BE8` | fills (CTA) |
| `--lf-accent` | `#9A8CFF` | `#5B4BE8` | text/icons on dark |
| `--lf-teal` | `#2DD4BF` | `#0D9488` | progress |
| `--lf-amber` | `#FBBF24` | `#B45309` | streak |
| `--lf-rose` | `#FB7185` | `#E11D48` | overdue |
| `--lf-green` | `#34D399` | `#059669` | completed |

Measured contrast on `--lf-surface` (WCAG AA needs 4.5:1 for small text):

- text 14.8:1 · dim 6.7:1 · faint 5.1:1 · teal 9.3:1 · amber 10.4:1 · rose 6.5:1 · accent 6.3:1
- white on `--lf-primary` 5.3:1 (the old `#7C6BFF` with white was 3.9:1 and failed)

Two tokens exist because a colour that is a good fill is a bad text colour on dark:
`--lf-primary` for the button, `--lf-accent` for the label and icon.

## Typography

Cairo, already loaded by the app, full Arabic coverage.

| Role | Size / weight | Notes |
|---|---|---|
| Screen title (greeting) | 22 / 800 | one per screen |
| Hero action | 21 / 800, leading 1.45 | max 2 lines, truncate after |
| Section title | 15 / 700 | |
| Row title | 14 / 600 | |
| Body / helper | 13 / 500 | dim colour |
| Meta | 12 / 500 | |
| Chip | 11 / 600 | |
| Micro label / footnote | 11 / 600 · 10 | faint colour |

- Arabic line-height 1.45–1.7. Never add `letter-spacing` to Arabic text.
- Numbers use `font-variant-numeric: tabular-nums` (`.lf-num`) so counters don't jitter.
- Numerals and Latin words are wrapped in `dir="ltr"` + `unicode-bidi: isolate` (`.lf-ltr`) so
  `5 / 9` and `22:30` don't reorder inside an Arabic sentence.

## Spacing and shape

4px grid. Page padding 12–16px on mobile (comes from `MobileLayout`), 24px on desktop. Card
padding 16–20px. Gaps 12px. Radii: hero 24, card 20, tile 18, control 14, chip 999.

Touch: every target ≥ 44px tall (`.lf-cta`, `.lf-ghost` are 48px), ≥ 8px between adjacent
targets, 56px rows in the task list.

## Components

- **Hero** (`.lf-hero`) — eyebrow + action title + one-line why + meta chips + primary CTA +
  skip. The skip is local and reversible: it just hides that task for this render.
- **Tile** (`.lf-tile`) — micro label, big number, one supporting line. Whole tile is the tap
  target. Never more than three lines.
- **Chip** (`.lf-chip`, `--amber/--rose/--teal`) — status only, never a button.
- **Ring** — progress only, one per screen, teal.
- **Row** — 56px, priority bar on the inline-start edge, title, time, trailing check.
- **Motion** — 160ms ease-out on press and hover, 420ms on ring fill. All of it is disabled under
  `prefers-reduced-motion`.

## RTL

- `dir="rtl"` on the screen root; every layout uses flex/grid and logical spacing (`ms/me`,
  `ps/pe`, `start/end`), so mirroring needs no per-component work.
- Directional icons mirror: the chevron points left for "forward". `ArrowLeft` is the forward
  arrow in this screen.
- Charts and progress fill from the right (a child with `width: 42%` inside an RTL block already
  starts at the right edge).
- Numbers stay LTR-isolated; Arabic-Indic digits are not forced, the app writes Latin digits.

## What the screen does, in order

1. Greeting + date + streak chip + notifications.
2. Hero: the one task to do now (overdue first, then earliest due time, then priority), with the
   reason and a 48px start button.
3. Bento: today's tasks (ring + counts), habits, mood, streak.
4. "بعد كده": next 3 tasks with time and priority.
5. Quick habit logging: 48px chips, optimistic local state.
6. Goal context: one goal, progress bar, linked/completed counts.
7. Recent activity: 3 lines.
8. Evening reflection, only when the local hour is ≥ 18.
9. Footer: honest global count of open tasks + today's score.

## What is deliberately not here

- The brain/decision engine's chosen action. v2 picks the next task with a rule (overdue → due
  time → priority) unless a `nextAction` prop is passed. Wiring `brainState.currentDecision` in is
  a one-line prop when we want it.
- Charts, analytics, celebrations, coach narrative, weekly review. Those belong on their own
  screens; putting them on the dashboard is what made it unreadable.
- Bottom navigation and header chrome: they stay in `Dashboard.jsx` and are unchanged.

## Files

| File | Change |
|---|---|
| `src/styles/lifeflow-theme.css` | new — tokens and primitives, scoped to `.lf-dash` |
| `src/styles/globals.css` | one added `@import` |
| `src/components/dashboard/DashboardHomeV2.jsx` | new — the screen |
| `src/components/dashboard/Dashboard.jsx` | import, `useDashV2()` flag, view resolution |

v2 opens by default as of 2026-12-21, with no query flag and no environment variable.
`?dash=v1` on the URL (or `NEXT_PUBLIC_DASH_V1=1`) opens the old dashboard.

---

# Screens v2

Same tokens, same primitives (`src/components/common/LifeFlowUI.jsx`), same default switch.
The three screens were checked against each other after the shared primitives were pulled out:
the dashboard render is pixel-identical before and after the refactor.

## Tasks (`TasksViewV2.jsx`)

Hierarchy: header + one progress line → scope tabs (النهاردة / كل المهام) → optional category
chips → متأخرة → النهاردة → (كل المهام: قادمة، من غير تاريخ) → مكتملة النهاردة → backlog link.

- One progress representation (bar + three counters in a single row). The old screen had a ring,
  a bar and three more counters in two separate cards.
- One tap target per row: the 44px completion circle, on the **trailing** edge. Edit and delete moved
  behind a 44px "…" that opens an action sheet, instead of three icons sitting on every row.
- Rows are split by meaning: overdue (rose), today (text), later, undated, done (dimmed, struck
  through). Tasks with no date are no longer mixed into "today".
- Category chips carry the count and no emoji; the app's category emoji is gone from chrome.
- 64px rows, 12px padding, priority shown as a 3px bar on the **inline-start** edge, which is the
  right edge in this RTL screen.

## Habits (`HabitsViewV2.jsx`)

Hierarchy: header + one progress line (with the longest streak) → فاضلة النهاردة → خلصت النهاردة.

- The habits still to do come first; the finished ones drop into one quiet, dimmed section instead
  of every card repeating "أُنجزت اليوم".
- One 44px action per row, on the **trailing** edge to match the tasks screen: a check for boolean
  habits, a real stepper (− / value / +) for count habits, instead of a "+1" button that hid the target.
- The habit's own emoji stays, because it is the user's data, but it sits in a 44px tile tinted with
  the colour the habit was created with, so it reads as an avatar rather than decoration.
- Streak and frequency sit in the meta line; the count target is stated once.

## Row anatomy, the same on every screen

| Edge | What sits there |
|---|---|
| inline-start (right in RTL) | priority bar (tasks), habit avatar tile (habits) |
| middle | title, then one meta line |
| trailing (left in RTL) | secondary control ("…" menu), then the primary 44px action at the edge |

The dashboard timeline uses the same anatomy: priority bar at the start, check at the end.

## Wiring

`Dashboard.jsx` maps each view to its connected screen by default; `?dash=v1` or
`NEXT_PUBLIC_DASH_V1=1` renders the existing views unchanged.

| View | v2 screen | Connected wrapper | Endpoints |
|---|---|---|---|
| dashboard | DashboardHomeV2 | DashboardHomeV2Connected | GET /dashboard (prop) + POST /habits/:id/check-in |
| tasks | TasksViewV2 | TasksViewV2Connected | GET /tasks/smart-view, GET /tasks/all, POST /tasks, PUT /tasks/:id, PATCH /tasks/:id/complete, DELETE /tasks/:id |
| habits | HabitsViewV2 | HabitsViewV2Connected | GET /habits/today-summary, POST /habits/:id/check-in, POST /habits/:id/log, POST /habits |
| goals | GoalsViewV2 | GoalsViewV2Connected | GET /goals, POST /goals, PUT /goals/:id, DELETE /goals/:id |
| daily_flow / execution | ExecutionViewV2 | ExecutionViewV2Connected | GET /daily-flow/status, GET /daily-flow/plan, POST /daily-flow/start-day, complete-block, skip-block, end-day |
| mood | MoodViewV2 | MoodViewV2Connected | GET /mood/today, GET /mood/analytics?days=30, GET /mood/history?days=14, POST /mood/check-in |
| insights / analytics | AnalyticsViewV2 | AnalyticsViewV2Connected | GET /performance/dashboard, GET /performance/history?days=30, GET /analytics/summary, GET /analytics/overview, GET /insights, GET /insights/productivity-tips |

`performance` deliberately keeps the old screen; only `insights` and `analytics` move to v2.

The pure screens stay props-only and renderable on their own; each `*Connected.jsx` file is the
only place that touches react-query, the API, toasts and the app's stores. Add and edit reuse the
existing modals (`AddTaskModal`, `EditTaskModal`, `AddHabitModal`, `GoalModal`), which are now
exported from their original views rather than duplicated.

Two honesty rules fell out of the real API:

- Habit check-in is one-way for the day (the endpoint is idempotent and has no undo), so the habits
  screen gets `allowUndo={false}` and a finished habit shows a check that does not pretend to
  toggle back.
- Task completion does have a way back (`PUT /tasks/:id {status:'pending'}`), so the tasks screen
  keeps its undo and calls that.
- The mood check-in is an upsert (`findOrCreate` then `update` on the same `entry_date`), so a mood
  logged today can be corrected: the logged card carries a "تعديل" action that reopens the same form
  pre-filled with today's score, emotions and note, and the button reads "حدّث مزاجك".
- The mood score has no default. The old screen opened on 7; here nothing is selected until the
  person taps a number, and the button stays disabled, so an untouched form cannot record a mood
  nobody felt.

What is still not wired: the dashboard's "ابدأ" opens the execution view but does not preselect a
block (the execution screen always works on `current_block` from the plan); the daily flow's
narrative stage and the reward moment are not rebuilt, closing the day hands back to the dashboard;
and the goals screen does not expose the manual progress slider the old card had, because progress
is now computed from linked tasks and habits.

## Goals (`GoalsViewV2.jsx`)

Hierarchy: header → one line for the average progress of the goals still being worked on → one card
per goal (title, what it is linked to, the percentage as the anchor, a bar) → finished goals in one
dimmed section. Edit and delete sit behind a "…" menu on the card.

The old screen showed a gradient bar plus a badge per card and a separate "overall progress" card;
it also averaged finished goals into the average, which flattered the number. The average here is
over active goals only, and the card says so.

## Execution (`ExecutionViewV2.jsx`)

One screen, two states, instead of the five-stage flow:

- **idle**: "ابدأ يومك", three lines saying what will happen, one button.
- **active**: progress line, then the current block as the hero (type, title, priority, a local
  countdown, and only two actions: خلصت / تخطى), then the rest of the plan as a quiet list, and a
  way to close the day.

The timer is explicitly local: it counts down in the browser from the block's duration and writes
nothing to the server until the block is completed or skipped. The label says so rather than
implying a tracked session.

## Mood (`MoodViewV2.jsx`)

Two states, one card: the check-in form, or today's saved mood.

- **not logged yet**: "إزيك النهاردة؟", a 1–10 row of 44px tap targets, emotion chips, an optional
  note, one button.
- **logged**: today's score as the anchor, the note, the AI recommendation if the API returned one,
  and a "تعديل" button that reopens the form pre-filled.

Below the card, three tiles (30-day average, streak, total check-ins) and a 14-day bar chart where
bar colour is the score band (7–10 teal, 4–6 amber, 1–3 rose) with a legend under the chart, since
colour is the only encoding there. The chart runs oldest to newest right to left, so the newest day
sits at the inline-start edge.

The old screen stacked a score slider, emotion chips, an energy/stress/focus trio and a journal box
in one long column with no saved state shown. The trio is gone: the API accepts `energy_level`,
`stress_level`, `focus_level` and `journal_entry`, and only the journal maps onto something a person
would type here, so the note field sends that. Adding the three back is a one-line change per field
if he wants them.

## Analytics (`AnalyticsViewV2.jsx`)

Header with a 7 / 30 day switch, then today's performance score as the hero (score out of 100, the
change from the previous period, and the three sub-scores as labelled bars), four stat tiles (habits
done, tasks done with the overdue count, on-time share, today's mood), the trend for the chosen
range, insights, and a quiet row that opens the weekly report.

The old screen was a long scroll of gradient cards with a premium paywall covering the whole page
when the plan was not premium. Here the paywall is per-block: the insights block is the only gated
part, and it says so in place instead of hiding the numbers. The trend bars scale from 0, not from
the minimum, so a 52 next to a 74 reads as a real gap.

## Verification

- All seven screens (dashboard, tasks, habits, goals, execution, mood, analytics) render at 390px and
  360px from the real components, not screenshots of a mockup.
- The dashboard render is pixel-identical to the version he approved, before and after the shared
  primitives were extracted and after every later change.
- A smoke build mounts the six connected screens inside a real QueryClient with no backend: they
  render their empty/idle states instead of crashing, which exercises the wiring's imports, hooks and
  failure paths. The success paths need his API to exercise.
- The Arabic copy was read back on the rendered screens, not only in the source: the execution hero
  reads "البلوك الحالي · تركيز" (no "البولك" anywhere in `src/`), day counts use the plural that
  matches the number ("7 أيام", "30 يوم"), and "تقدم النهاردة" is the one wording across screens.
