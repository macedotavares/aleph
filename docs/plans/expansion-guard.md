# The expansion guard

From the backlog, Outliner: "Progressive expansion: introduce some
guardrails that stop Aleph before it performs an expansion that would reveal
too many items, enough to slow it down considerably. Tell the user why, and
offer them an alternative." (filed 2026-10-18), with your answers:

- A toast says why, since the warning is about the whole outline, with two
  ways on: **Proceed**, which runs the step, and **Hoist into this row**
  (the caret's row as its page); any other key or click dismisses it
  (2026-10-18).
- The autopilot designs the toast and builds the guard; you judge the toast
  after (2026-10-18).
- The guard goes ahead of VZ3: its threshold measured on today's build,
  where a day mounts every row, and measured again once VZ3 lands
  (2026-10-19).

**Status: built 2026-10-20 by the autopilot**, for your look at the toast.

## The measure

On the packaged build, hidden, with a copy of `evalspace.org`:

| Step | Rows the step reveals (the count below) | Rows on screen after | Window frozen | Scroll frames after (p95) |
|---|---|---|---|---|
| Done, first level | 530 | 569 | 1.1 s (0.48 s of long tasks) | 22 ms |
| Done, second level | 2,348 | 5,180 | 5.4 s (4.1 s of long tasks) | 147 ms |
| 50 plain rows, 10 children each | 500 | 550 | 0.36 s | 23 ms |
| … 20 each | 1,000 | 1,050 | 0.51 s | 23 ms |
| … 30 each | 1,500 | 1,550 | 0.70 s | 18 ms |
| … 40 each | 2,000 | 2,050 | 1.0 s | 19 ms |
| … 60 each | 3,000 | 3,050 | 1.6 s | 18 ms |

A plain row costs about 0.45 ms to show; a tagged row with its fields'
values open costs about twice as much per row on screen. The slowdown is
the freeze while the step renders; scrolling stays smooth until about 5,000
rows are mounted.

## The design

- **The count.** Before a step of Cmd+Opt+→ opens the rows at the deepest
  level, the main process counts what opening them shows: each block's
  children and its fields' values, a level down, the trash left out
  (`countRowsUnder`, `services/placements.ts`). It answers in a few
  milliseconds.
- **The line.** 1,000 rows (`GUARD_ROWS`, `lib/expansion-guard.ts`): Done's
  first level (530) opens at once, its second (2,348) asks; a thousand plain
  rows open in half a second.
- **The question.** Past the line, nothing opens, and the toast says
  "2,348 rows would open at once, enough to slow Aleph down." with Proceed
  (⌥⌘→) and, when the caret is in a row, Hoist into this row (⌘.). The
  keys are the step's own and the hoist's: pressing Cmd+Opt+→ again
  proceeds. Any other key, or a press anywhere outside the toast, sends it
  away, and that key or press does what it always does.
- **In order.** Steps wait for the one before to land and its rows to reach
  the outline, so two quick presses still open two levels.

## States and motion

The toast is D103's, with actions (design-system, D103, revised
2026-10-20):

- **Hidden**: nothing on screen.
- **Asking**: it rises 8px and fades in over `base`, as D103's does; its
  line, then two ghost buttons with their keys in `--ink-faint`. It takes
  the pointer, never the focus: the caret stays in its row, so the keys
  still reach it. It holds until answered.
- **Answered or dismissed**: it fades out over `slow`; Proceed's rows open
  as a step does, Hoist's page flies in as a hoist does.
- **Replaced**: another toast while it shows takes its place, as D103's do.
- Reduced motion: it fades, with no rise.

## Later

- Measured again once VZ3 windows a day's rows: the line may move.
- The count reads a level down. A row opened before keeps its state, so a
  step can show more than the count when rows under it were left open.
