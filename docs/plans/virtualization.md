# VZ1–VZ2 — Virtualizing the outliner; the calendar's continuous scrolling

From `TASKS.md`: "Virtualize the outliner" (Outliner, out of Parked
2026-10-08) and "Calendar continuous scrolling mode" (Calendar & dates,
filed 2026-09-28), with your answers of 2026-10-08. VZ1 first: continuous
scrolling and live drag stand on its foundation.

**Status: planned 2026-10-09, overnight; its two questions answered the
same day: the page's top-level rows (A), with `@tanstack/react-virtual`.
Stage 1, the typing cost, shipped 2026-10-09 (below).** The spec listed the library as an
open decision ("Open", the last section); the answer closes it and brings
in the one dependency.

## Measured (packaged app, 2026-10-09)

A Home page of N plain rows, opened from Calendar, headless, on this Mac:

| Rows | Open | DOM nodes | JS heap | 20 characters typed in row 1 |
| ---: | ---: | ---: | ---: | ---: |
| 500 | 256 ms | 4,073 | 109 MB | 26 ms |
| 2,000 | 779 ms | 16,073 | 386 MB | 100 ms |
| 5,000 | 2,104 ms | 40,073 | 1,000 MB | 309 ms |

- Opening grows linearly: about 0.4 ms and 200 KB of heap a row. The cost
  is mounting the rows: React, and each row's hooks and calls. A second
  open costs the same.
- **Typing grows with the page too**: 1.3 ms a character at 500 rows,
  15 ms at 5,000. A keystroke itself costs about 1 ms of script; the save
  after each pause in typing re-renders every row of the list (209 ms of
  `OutlineItem` renders at 5,000 rows), since it bumps the parent's list
  and every row takes new `item` and `siblings` props. That is a bug of
  its own, to fix first: filed under Outliner, with the diagnosis.

### Stage 1 as built (2026-10-09): the save renders nothing it needn't

Measured again, with a long-task observer after each save and a render
counter in the row (a throwaway build): every row rendered **twice** per
save, 10,003 renders on the 5,000-row page, and the save was followed by
two long tasks of about 500 ms each, 1.1 to 2.0 s in all. Memoizing the
row changed nothing at first: the props were equal (one `item` differed,
the typed row's), and the renders came from context. The page around the
list re-renders on the list's own bump (the trail walk reads
`children:<page>` too) and on the graph's settle, and each of those
renders ran down `OutlinerShell` to its providers, two of which wrote
their context value anew on every render (`CollapseProvider`,
`OutlinerProvider`), which every row reads.

Four changes, each needed:

- `useChildren` keeps the object of a row that is as it was
  (`lib/keep-rows.ts`, by the row's text; `keep-rows.test.ts`).
- `OutlineItem` is `memo`'d, with a comparator that reads `siblings` by
  each one's block, placement and position (all the row reads of them),
  `ancestorIds` by its ids, and the decoration overrides by their values.
- `CollapseProvider` and `OutlinerProvider` keep one context value until
  something in it changes (a tick on a collapse change).
- `OutlinerInner`, the list under the title, is `memo`'d, with the
  calendar meta memoized so a calendar page keeps it.

After, on the same pages (packaged app, headless): rows rendered per
save, 5; long tasks after a save, none at 500 and 2,000 rows, 0 to 62 ms
at 5,000; 20 characters typed: 19 to 32 ms at 500, 62 to 152 ms at 2,000,
180 to 430 ms at 5,000. What is left at 5,000 is the keystroke itself on
a 40,000-node document, which stage 3's windowing takes.

## What breaks when a row isn't mounted

The outliner reads its order and its geometry from the rows on screen:

- moving selected rows, keyboard navigation between rows, the marquee,
  expand and collapse all, and a selection's task states read
  `.outline-item-row` elements in DOM order (`canvasHooks.ts`);
- drag and drop finds its targets and their indentation from the rows'
  boxes (`useOutlinerDnD.tsx`);
- the hoist morph starts from the row's text box (`lib/hoist-morph.ts`),
  and focus lands in a row that has to be there (spec §11.3: "the focused
  row stays mounted").

So the foundation is a model of the visible rows, in order with their
depth, read from the data the outline already has, which those features
read in place of the DOM; selection keyed by row, kept while a row is
away (it already is: `SelectionContext` holds ids); the focused row and
the dragged rows pinned mounted; and a morph that falls back to a fade
when its row isn't on screen.

## Question 1: how much is virtualized

- **A. The page's top-level rows** (recommended). Each top-level row and
  its open subtree is one item of variable, measured height;
  `OutlineItem` keeps drawing its own children. It covers the cases that
  asked for it: the Library's thousands of orphans sit at its top level,
  and the continuous calendar is a list of days, each one item. A single
  node expanded to thousands of rows stays unvirtualized. Collapse
  animations, arrivals (U3b) and guides are untouched.
- **B. Every row**: the open tree flattened into one list of rows with
  their depth, all of them virtualized. It covers every shape, and it
  changes how `OutlineItem` renders children, with the collapse motion,
  the guides, arrivals and drag reworked around it. Several sessions, and
  the most regression risk in the renderer.
- **C. No windowing**: `content-visibility: auto` on top-level rows. The
  browser skips their layout and paint off screen, and React still mounts
  every row, which is the measured cost. Cheap, and it doesn't answer the
  numbers above.

## Question 2: which library

- **`@tanstack/react-virtual`** (recommended): headless, a hook and no
  components, variable heights measured from the rows
  (`measureElement`), a custom scroll element (`.app-main`, and the side
  pane's), about 10 KB, MIT. It leaves the markup ours, which rule §10
  needs: the rows stay `OutlineItem`s.
- `react-virtuoso`: variable heights out of the box and sticky group
  headers, but it owns the list's markup and its scroller.
- Our own windowing over the visible-rows model: no dependency, and every
  edge case (scroll anchoring as heights change, jumps to a row) ours to
  write.

## The stages, once answered

1. **The typing cost** (the bug above), on its own. ✅ shipped
   2026-10-09, above.
2. **The visible-rows model**: built from the outline's lists, read by
   selection moves, keyboard navigation, the marquee and expand all in
   place of the DOM. No change on screen; the e2e suite is the check.
3. **Windowing the top level** (A) behind the model, with the focused row
   and dragged rows pinned, and the morph's fallback. A page under a
   threshold (a few hundred top-level rows) renders as today.
4. **VZ2, the continuous calendar**, on it: the days as one list, loaded
   as they near the screen, the day controls sticky with the trail
   (ST1's band).

Live drag and drop (Alongside, phase 1) waits for stage 3.
