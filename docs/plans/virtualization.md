# VZ1–VZ2 — Virtualizing the outliner; the calendar's continuous scrolling

From `TASKS.md`: "Virtualize the outliner" (Outliner, out of Parked
2026-10-08) and "Calendar continuous scrolling mode" (Calendar & dates,
filed 2026-09-28), with your answers of 2026-10-08. VZ1 first: continuous
scrolling and live drag stand on its foundation.

**Status: planned 2026-10-09, overnight; its two questions answered the
same day: the page's top-level rows (A), with `@tanstack/react-virtual`.
Stage 1, the typing cost, shipped 2026-10-09; stage 2, the visible-rows
model, and stage 3, the window over the top level, built the same day
(all three below). VZ1 is shipped; VZ2 is next.** The spec listed the
library as an open decision ("Open", the last section); the answer closes
it and brings in the one dependency.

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

### Stage 2 as built (2026-10-09): the visible-rows model

`lib/visible-rows.ts` holds a `RowsModel`, one per outline shell
(`OutlinerContext`'s `rows`), that answers what the DOM used to: the rows
on screen, in order, each with its identity (its key, block, placement,
parent block, value and field, the Library and listing marks, its task
state, its text), its depth, its parent row, whether it sits in a
References section or a properties table, and whether anything is open
under it. Nothing in it is read from the DOM but each row's own element,
kept for geometry and focus.

It is fed by the renderers, in two kinds of registration:

- **Rows** register themselves in `BlockRowShell`, the one primitive every
  row passes through, with their facts and the row they sit under. The
  parent comes from a context the shell provides to its `below`
  (`RowParentContext`), so nothing is threaded through props: a row is
  under the row whose body it renders in, as in the DOM.
- **Lists** give the order. Each site that renders a sequence of rows
  registers the keys it renders, in order, under the same parent context
  and at a **rank** that says where the sequence sits among the parent's
  sections (`RANK`: a search node's clauses, a portal, the properties
  table, References, inherited fields, the children, the + row, a day's
  walks; References at a page's foot ranks last). A section with several
  lists (fields, subsections, walks) adds its index. The walk emits each
  parent's lists by rank, each list's keys in order, and each key's
  registered row, then what is under it.

The sites: the page's list and its + row (`OutlinerInner`), a row's
children (`OutlineItem`, through `<RowList>` inside its body, both the
plain and the calendar branch), the hoisted title (`HoistTitle`), the
properties table (`BlockPropertiesSection`: each field's key cell, its
values and its + row), a search node's clauses (`SearchClauseRow`), a
portal's row (`PortalView`), References' subsections
(`ReferencesSection`), inherited fields (`InheritedFieldRows`), a day's
walks (`WalkEntry`), the Trash's entries (`TrashView`) and the graph's
preview (`GraphNodePreview`). A row rendered under no list is not on the
page for the model; `unlisted()` names any, and the probe below checks
there are none.

Two refinements of what the DOM gave:

- **Hidden rows** (`RowScopeContext`): a table's key cells and a clause's
  node rows are rows for focus, so the arrows still reach their pills, and
  not rows of the outline for selection or levels, as `visibleRows` left
  them out by class.
- **Stops**: the hoisted title, an empty outline's add row and a field's
  add row register as entries with no row facts. They sit in the order,
  so the keyboard's neighbours come from the model (a field's add row used
  to be placed by document position, since it was no `[data-row-stop]`).

What reads it in place of the DOM: `lib/selection-rows.ts` (every visible
row, a range, the top-most selected, a row's parent), the marquee's rows
(their boxes still from their elements), every selection action (delete,
move, indent, outdent, Move to, the task cycle, Cmd+D, copy, cut, paste,
Select All), the shortcuts (the focused row, the levels and their depths,
the progressive expand and collapse, the hoist's path), the focus keeper
(the row focusables and the remembered row), the row navigation and
merges in `OutlinerContext`, Shift+↑/↓ from a row's text, and the targets
of a tag applied to a selection. Each reads from the model; a row's
element is touched for its box, its focusables and `scrollIntoView` only.

What stays on the DOM, by design: focus itself (`document.activeElement`
and `closest` from it), motion and marks that find a row's element by
id (`undo-mark`, `select-row-text`, `row-leave`), the editor's own
reads, and drag and drop, which stage 3 takes with the dragged rows
pinned.

The check: no change on screen, so the e2e suite, and a probe that opens
Home, a hoisted node with properties and References, a search node, a
day with walks, the Library and the calendar, and holds the model's
order equal to the DOM's `.outline-item-row[data-row-key]` order on each,
with no unlisted row. `visible-rows.test.ts` holds the walk: ranks,
indices, nesting, a key under two parents, hidden rows, stops, a listed
key not mounted, a mounted row not listed.

Checked 2026-10-09 on a copy of the live workspace (the model is on each
shell's container as `__rows`, for a probe): Home, 26 rows; Home with two
levels opened by Cmd+Opt+→, 2,366 rows and 2,918 focusables; today's day
page; the meeting hoisted from it, with its table and References; the
Library, 712 rows; the Tags and Properties section. The model's order
equal to the DOM's on each, the focusables in the same order, no row unlisted. The whole e2e
suite ran on the build.

Two things learned building it. A hook added to a component has to sit
above its early returns: the page's list hook landed under "still
loading, show nothing", and the first render after the load threw React's
error 310 on every page. And on a copy of a large workspace the harness's
`firstWindow` is not the main window: a probe polls the app's windows for
the one that shows the sidebar.

### Stage 3 as built (2026-10-09): windowing the top level

The page's list (`OutlinerInner`) renders through a window once it holds
`WINDOW_FROM` top-level entries (200, `lib/row-window.ts`); under that it
renders as before, every entry mounted. The window
(`components/outliner/RowWindow.tsx`, on `@tanstack/react-virtual`) is a
layout around the same entries: each top-level row is the same
`OutlineItem` with the same props, inside a wrapper the virtualizer
measures. Rule §10 holds: no second renderer, one `renderEntry` for both
paths.

- **The scroller** is `.app-main`, the side pane's too (`outlineScroller`).
  The list's offset from the scroller's top is the virtualizer's
  `scrollMargin`, measured when the list mounts and kept current by a
  ResizeObserver on the scroller's content (the title's tags, an opened
  properties table and the trail bar all move the list).
- **Rows in flow.** The rendered range sits in normal flow between two
  paddings, the space of the entries above and below, so the DOM under the
  window reads as it did: `.outline-item` siblings in order, the guides,
  hover, selection, the marquee. Each wrapper is `flow-root`, so a row's
  margins count in its measured height.
- **Variable heights**: `measureElement` on each wrapper (a
  ResizeObserver), keyed by the entry's key (`getItemKey`), so a collapse,
  an opened subtree or a wrapped line updates the item's size, and a
  reorder keeps the sizes.
- **Pinned entries.** `RowPins` on the shell (`OutlinerContext.pins`): a
  set of top-level keys that stay mounted whatever the scroll, each under
  an owner. The focused row's entry (a `focusin` in the container, the
  row's top-level ancestor in the model), and the dragged rows' entries
  for the drag's life. A pinned entry outside the rendered range renders
  at its own offset, positioned absolutely, off screen by construction
  (it sits beyond the range and its overscan), and comes back into flow
  as the range reaches it. The rows stay mounted, so the editor keeps its
  state, a blur saves as before, and the drag's source rows keep their
  mark.
- **A focus request for a row nothing registered** (a new row at the end
  of a long page, a pending focus after a move) raises `aleph:row-wanted`
  on the container; the window scrolls that block's entry into the range
  when it is a top-level entry's. A row under an unmounted entry can't be
  found this way; every flow that focuses such a row starts from a mounted
  one.
- **The morph's fallback.** A hoist from a link whose row isn't mounted
  finds no origin, so the title fades in (`HoistTitle`'s initial); an
  unhoist whose destination row isn't mounted leaves the title to its exit
  fade. No new code: the origin is read from the DOM, and `morphOrigin`'s
  freshness guards a late mount.
- **Drag and drop reads the model** (stage 2 left it on the DOM): the
  candidate rows, each one's depth, parent and subtree come from
  `VisibleRow`; geometry from `row.el`. The row after an anchor comes from
  the list the anchor sits in (`VisibleRow.listKeys`, `listAt`), which
  names every key the site renders, mounted or not: on a windowed page the
  row after the last mounted one is a real row, so a drop lands before it
  and never at the list's end.
- **The sticky trail** walks up to the page through the window's wrappers.

Known limits, filed under Outliner: Select All, the progressive expand
and collapse, a selection's actions and the undo wash reach the mounted
rows, which on a windowed page are the rows around the view. The model
lists every top-level key, so the next step, if it is wanted, is rows the
model knows without an element.

Measured (packaged app, headless, the shape of the table above: a Home of
N plain rows opened from Calendar; "open" from the click to the first row
in the DOM; nodes and heap read 1.5 s later; 20 characters typed in row
1, wall clock; the scroll to the end until the last row shows):

| Rows | Open | Rows mounted | DOM nodes | JS heap | 20 characters typed | To the end |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 500 | 80 ms | 33 | 371 | 21 MB | 31 ms | 50 ms |
| 2,000 | 89 ms | 33 | 371 | 19 MB | 21 ms | 38 ms |
| 5,000 | 157 ms | 33 | 371 | 22 MB | 26 ms | 52 ms |

Against stage 1's table (256, 779 and 2,104 ms to open; 4,073, 16,073 and
40,073 nodes; 109, 386 and 1,000 MB of heap), the page's cost is the rows
on screen: the view's rows and the overscan, 33 here. What still grows
with N is the list's fetch and the keys the window and the model hold.

The checks: `e2e/windowed-outline.spec.ts`, a page of 400 rows: the rows
around the view mounted and the scroll reaching the rest, in flow; the
focused row kept mounted while the page scrolls away, and taking the
typing; ↓ walking on past the window's edge; Enter on the last row
landing on the new one; a drag landing before the next row in the list;
a hoist from a link to a row off the window fading its title in with no
flight; the sticky trail naming a row whose children are in view.
`visible-rows.test.ts` holds a row's list and the lists under a row, and
`row-window.test.ts` the indexes and the pins. The whole e2e suite ran
on the build.

Two things learned building it. The rows in flow between two paddings
keep the DOM the rest of the outliner reads; every item positioned
absolutely, the virtualizer's usual layout, would have changed what
`.outline-item` siblings, the guides and the marquee see. And a focus's
own scroll aligns the editor's box and leaves a few pixels of its padding
under the scroller's edge, on any page: a check on "in view" allows them.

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
   ✅ built 2026-10-09, above.
3. **Windowing the top level** (A) behind the model, with the focused row
   and dragged rows pinned, and the morph's fallback. A page under a
   threshold (200 top-level rows) renders as today. ✅ built 2026-10-09,
   above.
4. **VZ2, the continuous calendar**, on it: the days as one list, loaded
   as they near the screen, the day controls sticky with the trail
   (ST1's band).

Live drag and drop (Alongside, phase 1) waited for stage 3, and can start.
