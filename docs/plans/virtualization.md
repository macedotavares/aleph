# VZ1–VZ2 — Virtualizing the outliner; the calendar's continuous scrolling

From `TASKS.md`: "Virtualize the outliner" (Outliner, out of Parked
2026-10-08) and "Calendar continuous scrolling mode" (Calendar & dates,
filed 2026-09-28), with your answers of 2026-10-08. VZ1 first: continuous
scrolling and live drag stand on its foundation.

**Status: planned 2026-10-09, overnight; its two questions answered the
same day: the page's top-level rows (A), with `@tanstack/react-virtual`.
Stage 1, the typing cost, shipped 2026-10-09; stage 2, the visible-rows
model, and stage 3, the window over the top level, built the same day
(all three below). VZ1 is shipped. VZ2 shipped 2026-10-16 (the last two
sections: its plan, and as built).** The spec listed the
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
model knows without an element. Done 2026-10-18 for Select All and a
selection's actions (`docs/plans/select-all-windowed.md`: the page's list
gives its rows' facts, and `known()` walks them); the undo wash and the
progressive expand stay on mounted rows.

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
   (ST1's band). ✅ shipped 2026-10-16 (below).

Live drag and drop (Alongside, phase 1) waited for stage 3, and can start.

## VZ2, the continuous calendar: the plan (2026-10-16, overnight)

From `TASKS.md`, Calendar & dates, "Calendar continuous scrolling mode"
(filed 2026-09-28): the days in one continuous page, as an alternative to
a page per day, keeping Previous and Next day and the jump to a day, held
at the top; the days loaded as they near the screen, so a workspace of
years opens at once.

### Your answers (2026-10-13)

- Every day shows. A day with nothing in it shows as its heading, which
  you can type under; typing makes it, as a day is made today.
- Newest first: today at the top, the past below it, future days above.
- The mode is a setting, in Settings › Calendar. No toggle in the day
  controls.
- Each day shows everything its page shows: its rows, its Walks, its
  References.

### The shape: each day is its row

The month's page lists its days as rows (`OutlineItem`, role `calendar`,
depth `day`), each opening onto the day's rows. The continuous calendar
is that list across every month, newest first, each day open and dressed
as a heading, with its Walks and References after its rows. Rule §10:
the day stays the one row primitive, and the heading is a decoration,
`dayHeading` on `Decoration` (`lib/decoration.ts`), beside the group
head's `header`: the day's name at the heading's size, its bullet hidden,
its rows under it with no indent and no guide, always open (a day in the
list has no collapsed state).

The alternative was a stack of day pages: the page's title, its list, its
Walks and References, once per day. It shows the same things, but each
day's heading would be the title's renderer (`CalendarTitle`), which the
audit already files as a second renderer of the hoisted block (R12), so
R12's debt would reach every day; and the day's rows would sit beside the
day in the visible-rows model, where a row needs the day above it to
read its place. As a row, the model nests them under it: its rows, its
Walks (`RANK.walks`) and its References (`RANK.referencesAtRoot`)
register under the day.

What the day's row brings with it, unchanged: its menu (a day's: no move,
no kind, no name, no delete), its fields (the row's properties table,
where the page shows them above its list), its view (V1: the chip and the
list's order, as on its page), its note, its count of references. Its
`+` row is `belowSlotAppend`, the portal's way of giving a row an add row
and keeping it open: the + after its rows, as on its page, the first
keystroke there starting a row. Walks and References follow it.

**A day with no block** (no heading in the file yet) shows a heading of
the same look and the `+` row, and nothing else. A click or a keystroke
there makes the day (`getOrCreateDate`) and its first row in one go, and
the entry becomes the day's row. Scrolling past days makes nothing:
the file gains a day only when you write in it.

### The list

- **Its range**: from a year before the earliest of today and the oldest
  day in the workspace to a year after the latest of today and the newest
  day, one entry per date. (As built, the days ahead stop at a week: see
  The future, capped, below.) Near the bottom, the list grows by a year into
  the past (appended, so nothing on screen moves). A date picked beyond
  the top grows the top to it, and the view lands on it.
- **Windowing**: `RowWindow` (VZ1, stage 3) over the dates, with two
  props it takes from the caller: the estimate (a day: 120 px, measured
  once mounted) and the overscan (two days each way). So a day mounts as
  it nears the screen, and its rows load then (`useChildren` of its
  month, shared by the month's days, then the day's own).
- **Data**: one light read of every day there is, `listCalendarDays`: its
  date, and the day's, month's and year's ids. Read again after each
  write (`GRAPH_CHANGED_TOPIC`), so a day made anywhere (a picked date, a
  capture, another window) takes its place. Each mounted day takes its
  row from its month's children, as the month's page does.
- **Back**: the list keeps its range and the days' measured heights
  across a remount (the virtualizer's `initialMeasurementsCache`), so the
  offset `useHistoryScroll` gives back lands on the same day.

### Where it opens

In the continuous mode the Calendar's own page is the list: the sidebar's
Calendar, Today (Cmd+Shift+2, the palette) and the Calendar crumb open it
at today, its heading just under the trail. A day's link, a Date value, a
day in a month's list and the walks still open the day's page, as any
node's link opens its page, with Previous and Next day there as now. The
years list stays a year's crumb away (a day's page: Calendar › 2026 ›
October). In the paged mode nothing changes.

### The day controls

On the sticky trail's line (ST1), at its right end: Previous day, Today,
Next day and the picker, the day page's buttons, in the band at the top
of the view. The day they count from is the one at the trail's line.
Previous day goes to the day below it, Next day to the day above;
Today and the picker to that day. A near day (mounted) is reached by a
smooth scroll; a far one by a cross-fade, landing at once, so the days
around it load as it shows. With Reduce Motion, every jump lands at once.
The day's heading joins the trail as its first crumb once its own line
has gone under it, so the line reads Calendar › Thursday, 16 October ›
the rows you're in, the day controls at its end. Walks and References
don't join the trail, as on a page.

### The setting

Settings › Calendar, one row: "Continuous scrolling", a Switch (yes/no
is a Switch, D92), off by default. A view setting of this Mac, kept as
the text settings are (`localStorage`, followed across windows by the
`storage` event). The workspace settings entry (App & settings) may move
it into the workspace's own settings later.

### Choices made overnight

These were open in the answers, and are yours to change:

- Days as their rows (above), not a stack of day pages.
- A day's link still opens the day's page; only the Calendar's own entry
  points open the list.
- The Calendar crumb on a day's page opens the list at today.
- The controls on the trail's line, the day they count from the one at
  the line.
- Off by default.

### Limits

- Select All, the progressive expand and a selection's actions reach the
  days around the view, the windowed page's limit (Outliner, VZ1 stage
  3).
- A day's rows render whole: rows under a row aren't windowed. A day of
  hundreds of rows opens as a node of hundreds of rows does.

### Tests

- e2e (`e2e/continuous-calendar.spec.ts`): the setting on, the Calendar
  opens on today's heading under the trail, yesterday below, tomorrow
  above; typing under an empty day makes it, in the file as its datetree
  heading; Previous day, Next day and Today move the day at the line; the
  picker lands on a date beyond the range; a row's page opened and Back
  lands on the same day; the trail names the day; the setting off, the
  Calendar is today's page as before.
- Unit: the range and the index of a date (`lib/day-stream.ts`), and
  `listCalendarDays` over a datetree with a day Emacs wrote out of order.

### VZ2 as built (2026-10-16)

As planned, with what building it taught:

- **The list** is `DayStream` (`components/DayStream.tsx`), at the
  Calendar's root when Settings › Calendar › Continuous scrolling is on
  (`hooks/useCalendarView.ts`, `localStorage`). `listCalendarDays` now
  gives each day's placement, month and year, in date order; the list's
  keys are the days' placement ids, so the window, the visible-rows model
  and the focus pins name the same rows, and a date with no day is the
  stop `stop:day:<date>`. Dates and the range are `lib/day-stream.ts`, in
  UTC so a change of the clocks never makes a day 23 hours long.
- **A day is its row** with `dayHeading` (`lib/decoration.ts`) and a
  content cell, its name as a button that opens its page, as a group
  head's does. The content cell takes the row through `OutlineItem`'s main
  branch, so the day shows its fields, its view's order and its note; the
  calendar's short branch showed none of them. Its `+` row, Walks and
  References are `belowSlotAppend`, which keeps it open; a day heading
  reads as open whatever the Calendar's collapse state says, since its
  children read that state too. The day takes no drag, Tab or pill of its
  own (`structural`, `draggable`, `pillable` off); its rows learn that
  their parent is a calendar block, so Shift+Tab leaves them in the day.
- **The window** (`RowWindow`) takes the caller's estimate (120 px) and
  overscan (two days), keeps measured heights across a remount
  (`initialMeasurementsCache`, from `takeSnapshot`), and reports the range
  it shows, which grows the list a year into the past near its end. It
  answers an entry's offset and no longer scrolls to an index: the
  virtualizer's `scrollToIndex` keeps re-aiming at its index as heights
  land, and it pulled every later scroll back to today.
- **Moving the view** is the list's own: an entry's offset from the
  window, then a few frames of correction from the entry's own box as its
  neighbours are measured. A near day (mounted) glides, aimed again each
  frame from the day's box, so a height measured on the way moves the aim
  with it; a far one lands under a cross-fade. One movement at a time: a
  new jump, the wheel, a press or a key ends the one under way. The day a
  press counts from is the one at the trail's line, or the day a jump
  under way lands on, so two quick presses of Next day go two days.
- **The line** is the sticky trail's bottom edge. The scroller's
  `scroll-padding-top` sits 8 px lower, and a day placed there left the
  trail reading the day above.
- **Every way to a day** (your word, 2026-10-16: "when continuous scroll
  is enabled, *every* path to a day node should display it within the
  rolling calendar"), which reverses the choice that a day's link opens
  its page: `ViewBody` renders the one list (`Outliner` with `stream`) for
  the Calendar's own view, its root and every view of a day
  (`isCalendarDayView`: the path Calendar › year › month, as the outline
  knows a day), the day the view names its landing (`landingDayId`). The
  list handles each new view once: a way to a day lands on it, the
  Calendar's own on today, and Back and Forward keep their offset. One
  outliner for all of them, so going to another day only scrolls: a hoist
  from a row in the list (a link, a Date value's bullet) only navigates,
  and the list's outliner keeps its page. The list moves under one view,
  so a way to the day the view already names, after a scroll took the
  list elsewhere, is a repeat the navigation used to drop; it now says so
  (`VIEW_AGAIN_EVENT`) and the list goes back to the day. A day's
  name in the list scrolls to it; a date past the week has its day
  made and joins the days ahead. The effect that moved a calendar page to
  the list when the mode was turned on went with it: a day's view is the
  list now, and a year's or a month's page stays a page.
- **The future, capped** (your answer, 2026-10-16: "cap future dates at 2
  weeks or something. after that, nudge the user into using the calendar
  picker"): the range's top is a week after today (`FUTURE_DAYS`; two
  weeks until your answer of the same evening, "2 weeks of future dates is
  too much"), and
  above it the list holds the days further ahead that exist, newest first
  (`dayList`, `entryIndex`), each under a line saying how far ahead it is
  (`aheadLabel`, "In a week" for eight to ten days out); the list's top
  offers "Later days: pick a date". A date
  the list doesn't hold ahead of the week has its day made (as a step
  makes one on the paged calendar) and joins the days ahead (since the
  same day, Every way to a day, above); Next day from the week's last day grows the range by that
  day. Placing and settling aim at a date and look its entry up at each
  frame: a list reopened from its kept range has no far days until the days
  are read, and their arrival moves every index below them; the list
  places itself once the days are read. This revises "every day shows"
  (2026-10-13) for the days ahead; the past keeps every day.
- **A switch from the Graph** runs no fade, so the list placed itself a
  frame after mount, before its window could give an offset, and stayed at
  its top, a year past the newest day (your steps, 2026-10-16: Calendar,
  Today, Graph, Calendar). The settling frames ask the window again while
  the day isn't mounted.
- **Back and Forward** come back to the day the view stood on and how far
  into it (an anchor read as the list scrolls, kept with the range and the
  heights), a frame after mount: the outline's container takes its ref
  after the effects of the rows inside it.
- **The picker** on the trail stays open as the view scrolls
  (`keepOnScroll`): every other date picker closes on a scroll, and the
  list's own settling and the heights landing scrolled it closed as it
  opened (seen once in the full suite, 2026-10-16).
- **The controls, given room** (your Inbox, 2026-10-16): Previous and Next
  show their chevrons alone (`chevron_left`, `chevron_right`, as macOS
  Calendar's ‹ Today ›), their words the tooltip and the accessible name,
  so the path has the room; the day's own page keeps its words. The
  buttons filled the trail's line and sat on the band's bottom edge, so a
  trail with controls (`.sticky-trail--controls`) takes `--trail-controls-under`
  (8px, `--chrome-inset`'s gap) under its line, and the band and the
  scroll padding grow by it; the line keeps its height, so the path stays
  centred on the buttons. The trail's line is read from its own height
  (`useStickyTrail`), so rows go under at the band's new edge.
- **The controls** keep focus where it was on a press. A note for probes:
  Playwright's `click()` scrolls its target into view first, counting the
  trail's top padding, which moved the view by a few days before every
  press; the specs press by coordinates.
- **Several levels open** (your Inbox, 2026-10-16, critical: "slow down to a crawl"): measured on 30 days of 136 open rows, 1,939 rows mounted, scroll frames at 83 ms (95th percentile) with 98 long tasks. Nearly all of it was layout: every mounted day laid out again whenever the page asked for one, and the sticky trail's crumbs asked on every render (`CrumbPath`'s fit, now on a change of crumbs alone). A day the window has drawn now skips its layout and paint while off screen (`RowWindow`'s `skipOffscreen`, `content-visibility: auto` on `[data-drawn]`), two frames after it mounts, once its first layout recorded its height (`contain-intrinsic-size: auto`), so it stands at that height and never grows as it nears the view. Scroll frames at 17 ms, no long tasks. Then **days mounted by distance**: the window's overscan and keep count pixels for the days (`overscanPx` 1,000, `keepPx` 2,000, `spanByDistance` in `lib/row-window.ts`), in place of 5 days each way and 8 kept, so small days mount several at a time and tall ones one or two. And **cheaper row mounts**: the calls a page makes in one tick cross in one round trip (`aleph:invoke_many`, `send` in `lib/ipc.ts`), each run as a lone call runs, in order and under its window; the pinned list is read once per version for every row (`usePinnedBlocks`); a bullet's tooltip formats its times with formatters made once. Together, with every branch open: 421 rows mounted (from 1,939), the Calendar open in 3.3 s (from 5.3), scroll frames at 17.7 ms, 10 long tasks (from 98), 446 MB at open (from 709). The long tasks left are tall days mounting as the view nears them, up to 114 ms each; the rows inside a day windowed (VZ3) is next.
- **The wheel up** (your recording, 2026-10-16): scrolling up stalled at a
  day. A day mounting above the view first showed its name alone (its
  month's rows load anew for each mount), then its rows; the virtualizer
  doesn't follow a re-measured entry while the view scrolls up, so each
  change moved the view, and a day unmounted before its rows arrived came
  back small the next time. The window now follows any entry re-measured
  wholly above the view, either way (its own rule, less the direction),
  and keeps entries that mounted until the view is `keep` entries past them
  (8 days), with 5 days of overscan, so a day loads before it shows and
  stays loaded nearby. Left then: a day with content loading while the
  wheel climbs fast could step the view back a day once, which the read
  ahead (next) closes. `e2e/continuous-calendar.spec.ts` climbs twenty days
  with rows.
- **The read ahead** (same day, the item you agreed on): the four days past
  each edge of the mounted ones have what they show read before they
  mount (`hooks/useDayPreload.ts`), so a day mounts at its full height in
  its first frame: before it, every day mounted at its name alone (53 px)
  and grew as its month's rows, its rows, their fields, its Walks and
  References came in, each a round trip after the last. A read takes the
  months' and days' lists in one call, then each level of rows under the
  days in one call, four levels and 400 rows at most, each row's fields,
  each field value's block and the definitions their names come from, and
  each day's Walks and References. Each is primed where its hook reads on
  mount: lists through `primeChildren`, the rest beside their hooks
  (`preloadBlockProperties`, `preloadBlock`, `preloadDayWalks`,
  `preloadBlockReferences`). Two things make the primes fit a scroll. A
  list's prime is *shared*: every list that mounts while it lasts reads
  it, since each of a month's days takes its row from the month's list,
  where a hoist's prime is spent by its first reader. And a read ahead
  lasts 30 s, its guard the version its data is for: each notes its
  topic's version before it reads, is dropped if the topic moved
  meanwhile, and is refused at mount if it moved since, so an edit between
  the read and the mount makes the list read fresh. A day is read again
  after 20 s, for what moves with no topic (a clone's text edited
  elsewhere), and when it leaves the mounted ones, since its mount spent
  the primes its hooks drop on their own read. One read runs at a time and
  the newest request waits in place of any older, so a fling through
  months reads the days where it stops. Left out: images and PDF pages,
  which measure once decoded, link previews, and a search node's results.
  `e2e/continuous-calendar.spec.ts` scrolls forty days down and back up
  with References, a field and an open row among them, and holds every day
  at its first frame's height (it fails without the read ahead, each day
  at 53 px first); `useChildren.test.tsx` holds a shared prime served to
  two mounts and a prime read before an edit refused.
- **Where it opens** (your look, 2026-10-16: "I turned on continuous
  calendar scroll, but I see no change"): the sidebar's Calendar and Cmd+2
  reopened the last page you had open in the section, a day's page after a
  step or a link, so the list never showed. In the continuous mode they
  open the list, at today; turned on while a day's, a month's or a year's
  page shows, the view moves to the list, on the day it showed
  (`landStreamAt`).
- **Cmd+.** from a row in a day walks Calendar › year › month › day, from
  the list's `pathTo`: the page holds the days without their months.
- **Dragging**: rows under a day heading are the page's tree for a drop
  (`inPageTree`), though the heading itself is marked as no tree position;
  a drop whose parent would be Calendar itself, between two days, is
  refused, and so, since the same night, is one between two days on a
  month's page or into a year's or a month's row (`intoCalendarLevel`).
- **The trail** reads a titleless page's rows from the start, names its
  first row as a day, and leaves out rows listed in a References or Walks
  section under a row.

Checks: `e2e/continuous-calendar.spec.ts` (seven tests: the setting both
ways, an empty day written into and the file's datetree heading, nothing
made by scrolling, Previous day, Next day and Today, the trail naming the
day, the picker beyond the range, a row's page and Back, ↓ across days and
Shift+Tab staying, a drag into another day and one refused between days);
`lib/day-stream.test.ts`; `calendar-order.test.ts` for the day list.


## VZ3, the rows inside a day: the plan (2026-10-17)

Your answer of 2026-10-16, the fourth of the four ways for the critical
item (TASKS.md, Calendar & dates): window the rows inside a day, a stage
of its own, planned first. VZ2's limit (Limits, above): "A day's rows
render whole". After the first three ways, a day still mounts every open
row it holds: with every branch of the measured fixture open, a day is
136 rows, and each tall day that mounts as the view nears it takes up to
114 ms of one frame. A page whose node holds thousands of open rows (a
Library node, a project) does the same, the limit VZ1's Question 1 named
for its option A.

### What the window has to keep

Everything stage 3 kept for the top level, at any depth: the rows in flow
between two paddings, so the guides, hover, selection and the marquee
read the DOM as before; the focused row and the dragged rows pinned
mounted; the model (`RowsModel`) answering for rows not mounted, for
keyboard navigation, selection moves and expand and collapse all;
`OutlineItem` the one renderer (rule §10); the thread to the active row
(D90), which runs from a list's top to the child on the path through CSS
anchors, so its length follows the paddings; the collapse motion and
arrivals (U3b); a day mounting at its full height from its first frame
(VZ2).

### Decide first

1. **The shape.** Two ways, each with its cost:
   - **Nested windows** (recommended): a children list longer than a
     threshold renders through a window of its own, the same `RowWindow`,
     inside its parent's `.outline-item-children`. Each entry is a child
     row and its open subtree, as a top-level entry is today, so the
     structure, the guides, the thread and the motion stay as they are,
     and a deep tree windows at every level that is long. The fixture's
     day (8 rows, each 4 with 3 under them) would mount the two or three
     top rows in view with their subtrees, about 50 rows of 136. A row
     whose own subtree is long windows inside itself. Nested windows share
     one scroller, each with its offset (`scrollMargin`), measured as
     stage 3 measures the page's. M–L.
   - **Every row flattened**: the open tree as one list of rows with their
     depth, every row an entry (VZ1's Question 1, option B). It covers
     every shape exactly, and it reworks how `OutlineItem` renders its
     children: the indentation, the guides, the thread, the collapse
     motion and drag around a flat list. Several sessions, and the most
     regression risk in the renderer, as VZ1 weighed it.
2. **The reach.** Every page, wherever a long open list is (a Library
   node, a project, a day of the continuous calendar), or the continuous
   calendar's days alone. Recommended: every page, since the window is
   the same and a long node on its own page slows as a day does.
3. **The threshold.** Stage 3 windows a page from 200 top-level rows. A
   nested list is shorter on screen: recommended, from 50 rows, measured
   in the stage against the fixture and a 1,000-row node.

**Your answers, 2026-10-18**: nested windows; every page; from 50 rows to
start, measured in the stage. And before VZ3, as its own PR: Select All
and a selection's actions reach the unmounted rows of a windowed page's
top level (TASKS.md, Outliner), so VZ3's first limit below becomes that
fix extended to every depth. The expansion guard (TASKS.md, Outliner)
comes after VZ3, its threshold measured on VZ3's build.

### Measure first

Where a tall day's mount spends its 114 ms now (React's render, the
answers of its reads, layout), with the probe that measured the critical
item (30 days of 136 open rows, every branch open), so the stage's payoff
is known before code: a day mounting 50 rows of 136 saves the render's
and the reads' share, the layout's being skipped already off screen.

**Measured (2026-10-18, autopilot,** packaged app, headless, a trace over
a scroll down the list): 30 days of 136 rows each (8 rows, each with 4
under it, each of those with 3), every branch open, 4,113 placements under
Calendar. Up to 970 rows mounted at once; 11 long tasks over the scroll,
the longest 270 ms, then 262, 151, 130, 91 ms. Of the 1,308 ms they take,
style recalculation (`UpdateLayoutTree`) is 409 ms (31%), layout 23 ms,
paint 17 ms and the rest of the drawing about 20 ms: the remaining 840 ms
or so (64%) is script, React mounting the rows and their hooks. The
longest: 62 ms of style, 8 of layout, the rest script. So a day mounting
part of its rows saves in proportion on both of the large shares; layout
is already skipped off screen (VZ2's `skipOffscreen`).

**A question before code (2026-10-18, autopilot).** "From 50 rows" counts
the rows under a list, its entries and their open subtrees: the fixture's
day is a list of 8 entries, each 17 rows, which an entry count of 50
would never window, and the shape above ("about 50 rows of 136") windows
it. Nothing the renderer holds counts a list's open subtree before the
list mounts: a row carries no count of its children, and a page's lists
load as their rows mount. Three ways:
   - **The main process counts** (recommended): with the list's children
     it answers each child's open rows, from the open keys the renderer
     sends with the read (the collapse store's keys under the list's
     parent), a recursive count bounded at the threshold. One read, as
     now; exact for a page and for a day alike.
   - **The renderer counts from what it has read**: exact where the lists
     are read already (the continuous calendar's read ahead takes four
     levels), and blind on a page's first mount, the case it is for.
   - **Entries, with a lower bar**: window a list of 8 or more entries
     when any entry is open. Cheap, and it windows short lists all over
     every page, where a window costs more than it saves.

**Your answer, 2026-10-18**: the main process counts. "From 50 rows"
is a list's entries and their open subtrees, answered with the list's
children from the open keys the renderer sends.

### Limits (as planned)

- Select All, a selection's actions and the undo wash reach mounted rows,
  as at the top level (VZ1 stage 3's limits).
- The progressive expand and collapse (Cmd+Option+→ and ←) read the model;
  rows under an unmounted entry are known to it only once their lists are
  read. The Inbox's entry on them in the continuous calendar is looked at
  first (TASKS.md, Calendar & dates).

### VZ3, the autopilot's attempt (2026-10-19): stopped, kept on a branch

Built from your answers and stopped; the work is on the local branch
`vz3-nested-windows` (one commit, off main), so the next attempt starts
from it.

- **The count**: each window's open keys are mirrored in the main process
  (`open-rows.ts`, said from the collapse store's first render, ahead of
  the rows' reads), and each child of a children read carries `openBelow`,
  the rows open under it, bounded. A list knows its size the moment its
  children arrive, the calendar's read-ahead included. Counts are taken at
  the read: rows opened later count at the list's next mount, so a list
  decides once, when it first shows, and never switches while it shows
  (a switch remounts every row, the one being edited included).
- **The window**: `useNestedWindow` puts a list showing 50 rows or more
  through a `RowWindow` of its own; a page's top level windows from 200
  entries as before, or once its open rows reach 50. Pins became ancestor
  chains (`RowsModel.chainOf`) with a focus owner per window, so each
  window keeps its entry on the focused row's path. Entries carrying
  subtrees need overscan and keep in pixels: eight entries of 17 rows each
  were the whole list.
- **Found on the way**: tanstack's virtualizer scrolls its element to its
  initial offset when it attaches (`_willUpdate`, 0 by default), so a
  window mounting mid-scroll sends the page to the top; a nested window
  needs `initialOffset` from the scroller and a `scrollToFn` that acts only
  for a reveal. A day mounting again from estimates of 24 px a row (rows
  measure about 29) came up shorter than it was, and the window above
  pulled the scroll back; measurements kept across a remount and a
  session row height (`rowHeights`) were tried for it.
- **What stopped it**: in the continuous calendar with nested windows in
  the days (30 days of 136 open rows, the fixture of Measure first), the
  scroll still jumps to 0 now and then: no scroll call (every scroll
  method and setter trapped), no error, the page height unchanged, and
  two frames before it the outer window unmounts days in bulk. Bisected
  to the nested windows; the outer window's scroll corrections and a
  forced layout inside a skipped day were ruled out. And the probe's long
  tasks varied more from run to run than between the builds, so the
  payoff wasn't shown either.
- **The probes**, on the branch in `scripts/vz3-probes`: `measure.spec.ts`
  (the fixture, a scroll down the list, long tasks, rows mounted, each
  jump with its frame) and `probe.spec.ts` (a 136-row page, opened, left
  and opened again). Run from a scratch folder with `node_modules` linked
  (memory: scratch e2e probes).

**Your answer, 2026-10-19**: TQ first, VZ3 after TQ4, the branch kept.
The expansion guard goes ahead of VZ3, its threshold measured on today's
build and again once VZ3 lands.
