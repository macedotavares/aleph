# U3b — Rows that arrive and leave, undo that shows, views that cross-fade, collapse at once

Phase 1's last stage (`docs/roadmap.md`, U — Interaction polish): the
polish plan's deeper items 3, 5, 6 and 7 (`plans/ui-polish.md` §5). Size
M–L. No schema change, no IPC change.

**Status: shipped 2026-10-05.** Two questions came before it and were
answered the same day:

- **Collapse without the wait** (the polish plan's question 2): **(b)**, a
  click collapses at once. A second click hoists and puts the row's collapse
  state back without animation.
- **The drawn caret** (question 5, the Styling item "Style the caret"): its
  own stage, **U3c**, after U3b. It touches text editing (IME, the end of a
  wrapped line, a selection) and gets its own plan and verification.

The three questions at the end were answered the same day, each as
recommended: a removed row's space closes and pushes the rows below (1a),
views cross-fade through View Transitions (2), and the undo mark is the
accent wash (3). What was built, where it differs from the approach, is
under "As built".

## What the app does today

Measured 2026-10-05 against the packaged app (build of 080445b), with a
recorder that reads the outline on every animation frame. U1's inventory
(`plans/ui-polish.md` §1) is the fuller picture; these are the rows U3b
changes, re-measured after U3a.

| Gesture | Today |
|---|---|
| **Enter at the end of a row** | The new row is on screen 50 ms after the key at full opacity, in its final place. The rows below spring down 28 px, settled by ~280 ms. |
| **Backspace on an empty row** | The row is gone in one frame (47 ms). The rows below spring up. |
| **Undo of that delete** | The row comes back at full opacity in one frame; the rows below spring down. Nothing marks it. The caret goes to the end of the row (`focusBatch`). |
| **One click on a bullet** | The children start to grow **342 ms** after the click: 250 ms for a possible second click (`BlockBullet.tsx:76-81`), then a commit. |
| **Home → Calendar** (sidebar) | One frame with nothing in the view, then the day's title and its rows. `CalendarSection` asks for today's path in an effect and renders nothing until it returns. |
| **Calendar → Home**, **Back**, **Forward** | One frame with the new title and no rows, then the rows. The new outliner's list fetches after its first render. |
| **Hoist, and Back from a hoist** | One step: the title and the rows land together (the hoist primes its list). |
| **Sidebar open and close** | The sidebar slides on `transform` already (U2). The page under it still moves by `left` and `padding-left` on the row spring (`outliner.css:2391`, `:2826`), so the outline reflows on every frame of the slide. |

## The approach

Four items, one PR, a commit each, in this order: collapse first (small,
alone), then rows (the largest, and the ground for undo's restored rows),
then undo, then views (independent of the rest).

### 1. Collapse at once (item 7, S)

`BlockBullet`'s mouse-up toggles at once when the row has something to hide,
and opens a 250 ms window. A mouse-down inside the window hoists. Before it
hoists, it toggles the row back, in the same tick, so React commits the
revert and the hoist together: the view the hoist leaves unmounts, and when
you come back the row mounts as you left it, with no animation
(`CollapsibleBody` mounts at rest).

- A leaf row has nothing to toggle: one click does nothing, as now, and the
  second hoists.
- The hoist morph takes its origin from the row's title, which a collapse
  of the row's children doesn't move, so the morph starts from the right
  place.
- The drag threshold stays: the toggle still fires on mouse-up, only when
  the press didn't become a drag.
- Out of scope: the pill's 250 ms grace (`PillWidget.tsx:84`, a single
  click opens a link and a double click edits it) and the graph's 220 ms.
  Neither is a collapse.

Expanding a row whose children have expanded children of their own: U1
measured those grandchildren arriving after the grow had measured its
height, so they popped in at the end. Checked again during the build; if
it still happens, the toggle primes the lists it reveals (one
`getChildrenOf` call, as a bump does) before it opens.

### 2. Rows arrive and leave (item 3, M–L)

A new row fades in over `base` while the rows below spring aside, as they
do now. A removed row leaves over `quick`. Both decided where the edit
lands, in one place, so no call site has to remember them.

**Which rows.** `DataVersion` already fetches every list a structural edit
touched and hands them over in one commit (U3a). It learns what each list
showed before, from `useChildren`, which tells it the rows it kept. When a
bump lands with travel, it compares:

- **Arriving**: a placement now in a list that was on screen before, and
  on screen nowhere before. A row Tab moved keeps its placement and its
  `layoutId` morph, so it doesn't fade. The rows of a list that appears in
  the same commit (a host that Tab opened) were never in a list on screen,
  so they appear silent: motion rule 3, the container appears at full size.
- **Leaving**: a placement that was in a list still on screen after, and is
  in no list after. A row moved elsewhere on screen is in a list after, and
  morphs.

Rows read the two sets in the commit they mount or unmount in. A bump
without travel (typing's autosave), a navigation and a collapse produce
neither, so rows there appear and go as they do now.

**Two edits opt out**, because their text was already on screen:

- **A split's new row** shows the tail its row held until the commit
  (U3a). Fading it in would dim text that was just there. The split's bump
  names the new row as arriving still.
- **A merge's leaving row** was hidden at the key (`data-leaving`, U3a).
  It leaves as space alone, with no picture: its children moved into the
  surviving row in the same commit, and a picture of them would show them
  twice.

**Arriving** is one prop on the row primitive: `BlockRowShell`'s
`motion.div` mounts at opacity 0 and fades to 1 over `tween()` when its
placement is arriving. The rows below already travel in that commit.

**Leaving** reuses D29's technique for overlays: the live row goes from
React at once, and a picture of it plays the exit. Keeping the live row
mounted through its exit (`AnimatePresence` around the list) would keep its
editor focusable, its blur cleanup armed, its hooks fetching a trashed
block, and its `layoutId` alive beside a moved copy: the duplicates the
comments in `BlockRowShell` record from May. The picture has none of that.

- `BlockRowShell`'s layout-effect cleanup runs while React removes the row,
  before its element leaves the document. If the row is leaving and no row
  above it in the DOM is also leaving (its parent's picture carries it),
  it puts a stand-in in its place in the list, in flow, at the row's
  height.
- The stand-in hosts a closed shadow root, so no lookup finds the picture:
  `querySelector`, the focus keeper, the marquee, a Playwright locator. The
  root carries the page's rules, as D29's layer does, and wraps the copy
  in a chain of `display: contents` boxes with the classes of the row's
  ancestors, so selectors that name an ancestor still match. Inherited
  values (colour, type, tag tints, the theme's tokens) reach it through the
  stand-in, which sits where the row sat. The copy is inert and hidden from
  assistive tech.
- The picture fades over `quick` while the stand-in's height closes on the
  row spring (`--motion-travel`, `--ease-spring`), pushing the rows below
  up. Then it removes itself. The rows below take no travel in that commit,
  since the stand-in holds their place; they are pushed, as a collapse
  pushes them (motion rule 2).
- A row with children open leaves with them in its picture. A selection's
  delete leaves as one stand-in per top row.
- The stand-in is a foreign node in a list React owns. React inserts its
  own rows before its own nodes and removes only its own, so the stand-in
  can sit between them for its 400 ms. A row React appends meanwhile lands
  after it, which is where it belongs once the stand-in is gone.
- jsdom has no animations: there, as in `leaveAsCopy`, nothing is left
  behind.

Not covered, by design: lists that don't come from `useChildren` (search
results, References, a field's values) refresh on their own and keep
appearing in place. Pinned nodes and the hoisted title are parallel
renderers (R4, R12) and get row motion when those land.

### 3. Undo shows what it changed (item 5, M)

**The caret.** An undo that put text back in the row it focuses keeps
today's rule: the caret goes after the text it put back, as in a Mac text
field. Any other undo puts the caret where it was when the step began:
undoing a Tab leaves it at the offset you tabbed from, where today it goes
to the end of the row. `historyStore.batch` records the caret's offset
in the primary row when a step opens. Redo keeps today's rule.

**The mark.** The rows a step touched carry the accent wash for a moment
after an undo or a redo, so you see what changed even when it isn't where
your eyes were.

- Which rows: the blocks and placements the step's commands name, from one
  pure function over the command kinds (`touchedBy`, beside `applyCommand`,
  with a unit test per kind). Every row on screen that shows one of them
  is marked, clones included. A change to a tag's settings marks the tag's
  rows, and leaves the rows of the blocks that carry it alone.
- A restored row arrives (item 2) and is marked; a row the step takes away
  leaves (item 2), with nothing to mark.
- The look: a data attribute set after the step lands, like the bell's
  (`lib/row-bell.ts`), and the wash fading from `--accent-wash` to nothing
  over 600 ms, on a new token, `--motion-mark`. A colour fade with no
  travel, so reduced motion keeps it at the same length: at `quick` it
  would be gone before the eye found it. A design-system entry first.
- A change outside the view isn't scrolled to. Focus goes to the step's
  primary row, which scrolls it into view, as now.

### 4. Views cross-fade (item 6, M)

**One step.** A navigation prepares the view it opens before it switches:
it primes the new outliner's list (the hoist's `primeChildren`) and, for
Calendar, asks for today's path first. The old view stays live during the
fetch (a few milliseconds), and the new one renders whole on its first
frame. This removes the blank frame on its own, with or without the fade.

**The fade.** Same-document View Transitions (`document.startViewTransition`),
which Chromium 152 supports, scoped to the main view: `.app-main` carries a
`view-transition-name` and the rest of the window doesn't take part. The
browser fades a picture of the old view into the new one over `base`. No
copy of the DOM, nothing live twice, nothing for a lookup to find.

- Measured 2026-10-05: naming `.app-main` for a transition leaves its fixed
  children (the graph, the ⌘F overlay) anchored to the window, scrolled or
  not, during a running transition too. The polish plan's warning about a
  `transform` on `.app-main` stands; a transition name is a different thing.
- `::view-transition { pointer-events: none }`, so a click during the fade
  reaches the page.
- Which navigations: section switches (the sidebar, Cmd+1–3, the Library
  and the Tags and Properties section from the profile menu, that
  section's two segments), Back and Forward,
  and the Calendar's day navigation. A hoist and an unhoist keep their
  morph and take no cross-fade, since the two would animate the same title.
  The graph keeps the fade it has (its backdrop and its kept scene), so a
  switch into or out of it runs no view transition.
- Back and Forward put the scroll back (`useHistoryScroll`) before the new
  view's picture is taken, so the fade lands on the scrolled view.
- A second navigation during a fade skips the first to its end.
- Reduced motion: the fade stays, at `quick`.

**The hoist's rows fade in.** U3.1 left this out ("The children's fade is
not built"): when the title morphs, the hoisted block's rows appear in
place at full opacity on the first frame. They fade in over `base`, with
the title's morph. Included here since it is the same kind of change.

**The sidebar's slide.** The sidebar moves on `transform`; the page beside
it moves its edge by `left` and `padding-left`, which reflows the outline
on every frame of the slide. Measured first, on a workspace with 2,000 rows
open: if frames hold, it stays. If they drop, the page's content slides on
a `transform` of an inner wrapper (never `.app-main`, for the fixed
children) from where it was, and lays out once, at the end.

## Verification

Each item has an e2e spec that records the outline frame by frame, as
`one-commit-edits.spec.ts` does, and the existing specs it touches pass.

- **Collapse**: the grow starts within two frames of mouse-up; a double
  click hoists, and Back shows the row as it was, with no animation.
  `progressive-expand.spec.ts`, `hoist-return.spec.ts`.
- **Rows**: Enter's row starts below opacity 1 and reaches it; Tab's row
  stays at 1 on every frame; a split's new row is at 1 from its first
  frame; Backspace on an empty row leaves the row count one lower at once
  (no lookup finds the picture) while the rows below move without a jump;
  a merge never shows its children twice; a selection's delete and an
  undo's restore. `one-commit-edits.spec.ts`, `delete-caret.spec.ts`,
  `selection.spec.ts`, `blur-cleanup.spec.ts`, `paste-lines.spec.ts`.
  `useChildren.test.tsx` for the arriving and leaving sets.
- **Undo**: `touchedBy` per command kind; in e2e, the mark on the rows a
  step touched and on no other, and the caret's offset after undoing Tab
  and Enter. `undo-gestures.spec.ts`.
- **Views**: no frame with an empty view between two sections, through
  Back and Forward, and into the Calendar; a fade runs, and none for a
  hoist or the graph. `history-scroll.spec.ts`, `section-shortcuts.spec.ts`,
  `home-and-library.spec.ts`.
- The whole suite once at the end, in the background.

## The rules

- **§1–2.** Motion props and the stand-in live in the view layer:
  `BlockRowShell`, a `lib/row-leave.ts` beside `lib/overlay-motion.ts`, and
  `DataVersion`, which already decides when rows travel. `touchedBy` is a
  pure function in the history service. No business logic moves.
- **§10.** Arrival and leaving live on the row primitive, so every surface
  whose rows come from `useChildren` gets them. The surfaces that don't are
  named above.
- **The design system.** Three entries before code: rows arrive and leave
  (D43), the undo mark and `--motion-mark` (D44), views cross-fade (D45).
  Motion rule 4 gains the stand-in and its push; rule 2 gains the rows a
  navigation fades in.
- **No orphaned code.** The bullet's timer changes role; nothing it
  replaces is left behind.

## Questions

1. **How a removed row leaves.** (a) Its space closes on the row spring and
   pushes the rows below up, while its picture fades over `quick`. Today's
   collapse moves the rows below the same way. (b) Its picture fades in
   place over `quick` and the rows below spring up over it, as they spring
   today. In (b) the rising rows cross the fading text for about 100 ms.
   Recommended: (a).
2. **View Transitions** become a third animation layer, beside motion and
   CSS, which the polish plan held in reserve for this (§4). The other way
   is motion: a picture of the old view as a DOM copy, which for a long
   outline is thousands of nodes cloned at every switch. Recommended: View
   Transitions, for section switches and Back and Forward only.
3. **The undo mark**: the accent wash over 600 ms, as above, or something
   quieter (the row's text in the accent for the same time)? Recommended:
   the wash, tuned once you see it.

## As built

**Item 1, collapse at once** (2026-10-05). As planned. `BlockBullet`
toggles on mouse-up and keeps a 250 ms window open; a press inside it
hoists, and once the hoist's promise settles the bullet toggles the row
back, so the revert lands on a view that no longer shows the row.
Revised 2026-10-10 (Miguel's answer of 2026-10-08, TASKS.md): the instant
toggle let a double click catch the row halfway through opening, and the
hoist's animation started from there. The toggle now waits 150 ms for a
second press, inside the 250 ms window, which stays: a double click
faster than the wait hoists with nothing toggled, and a slower one still
sees the opening, hoists and puts the row back as before. A pinned
node's bullet in the sidebar takes the same path; its children show and
hide without animation, so its revert is instant.

The late arrival U1 measured was still there: a row whose child was open
grew to 55 px, its children alone, and snapped to 110 px at the end, when
the grandchildren landed a frame later. A child's properties table loads
the same way, a frame after its row (`useBlockProperties` reads them in an
effect), and priming lists would have left it out. So the grow waits:
an opening `CollapsibleBody` holds at zero height until what it
reveals has loaded (`contexts/RevealGate.tsx`). `useChildren` and
`useBlockProperties` hold the nearest opening body while their first read
is out, a body mounted open inside it passes its holds up, and the grow
starts in the commit after the last one lets go, or after 200 ms at most.
One frame per level of nesting: measured, the same row now holds one frame
at zero and grows to 182 px, the property table included, with no step at
the end.
Every disclosure gets it (References, Properties, the search panel, a
row's attachments).

`e2e/bullet-click.spec.ts`: the children mount within 50 ms of mouse-up;
a row with an open child grows in steps that only rise and end below 10 px;
a double click hoists and Back finds the row as it was, closed or open,
with one height on every frame.

**Item 2, rows arrive and leave** (2026-10-05). As planned, with these
details. `lib/row-presence.ts` is the diff, a pure function with its own
test; `DataVersion` keeps what each list showed (`useChildren` reports it
in a layout effect, and says nothing while it loads) and computes the two
sets for every bump that travels. `BlockRowShell` reads them: a row reads
`isArriving` once, as it mounts, and `isLeaving` in its layout-effect
cleanup, which React runs before the row's element leaves the document.
The stand-in and its picture are `lib/row-leave.ts`; the page's rules as a
constructed sheet moved to `lib/page-sheet.ts`, which D29's overlay layer
now shares. Measured: Enter's row fades from 0 to 1 over ~180 ms while the
rows below spring down; Backspace on an empty row leaves a 27 px stand-in,
and the rows below rise with it frame by frame (no step above 5 px) until
it goes at ~270 ms; a deleted row with its children open leaves one
stand-in three rows high and one picture; undo's restored row fades in;
a split's tail and a Tab show no fade on any frame; a merge closes its
line's space with no picture. A screenshot with the stand-in frozen
mid-close shows the picture styled as the row: type, the tag-tinted
bullet, the guide line, clipped from below as the space closes.

Two edges, both as before. Deleting a row's only child unmounts its
children container in the same commit, and the stand-in with it, so that
row goes at once and the rows below spring up. A merge into a closed row
opens it, and its children grow on the body's fast-starting tween while
the rows below travel on the spring, so they overshoot by ~16 px and
settle.

`e2e/row-presence.spec.ts`; `one-commit-edits`, `delete-caret`,
`selection`, `blur-cleanup`, `paste-lines`, `undo-gestures`, `move-to`,
`focus-ring`, `caret-continuity` and `title-enter` pass unchanged.

**Item 3, undo shows what it changed** (2026-10-05). As planned, with one
change to the caret's rule: an undo puts the caret where it stood when the
step began, and the text rule (after what was put back) applies to steps
with no such place, typing above all. Planned the other way round, an
undone split put the caret at the end of the tail it put back, where a
Mac text field puts it at the split. `historyStore.batch` reads the caret
as it opens; a multi-line paste rewrites its row before its step opens, so
it passes the paste point. Before this, undoing a paste put the caret at
the end of the row; undoing a Tab, at the end too. The mark is
`lib/undo-mark.ts` over `services/history/touched.ts`, a Web Animation on
each row a step touched, played in the frame after the step lands, when
rows it brought back have mounted. Screenshots in both themes show the
wash on the row's line, as a selection draws it, fading.

`e2e/undo-shows.spec.ts`: the caret after undoing a Tab, a split and a
paste; the mark on the row a Tab moved and on no other, on a row an undo
brought back, and on nothing for a redo that took the row away.
`undo-gestures`, `undo-coverage`, `undo-wrapper-placement`, `paste-lines`,
`one-commit-edits` and `fields-typing` pass unchanged.

**Item 4, views cross-fade** (2026-10-05). As planned, except how the new
view arrives whole. Priming each destination's list would have left out
its open rows' lists, its rows' properties and the Calendar's path. So the
transition waits for the new view, through a view-level gate fed
by the same holds as an opening row (`createViewGate`). Measured: no frame
of an animation runs while a transition's update is pending, so the wait
is on IPC and timers; Back and Forward's scroll restore takes its frame
before the new picture is taken. Home → Calendar now lands in one frame
with the day's title and its row, under a 180 ms fade, where it showed a
frame with nothing in the view; Calendar → Home, Back and Forward lost
their frame with a title and no rows. A hoist runs no fade and its rows
fade in under the morph.

Two things the plan didn't foresee. The pictures draw above the whole
window, so a scrolled view's rows showed crisp over the frosted band for
the fade's length (screenshot, frozen mid-fade): the group is clipped at
the band, with `--chrome-band` and the titlebar's measures moved from
`.app-layout` to `:root` so the pseudo-elements can read them. And the
sidebar: its slide holds 60 fps with 2,000 rows open, every frame 16–17 ms
(the reflow is cheap; setting the class by hand showed no long frame), so
it stays on `left` and `padding-left`. The frame a toggle starts on took
130–170 ms, though, from React: `App` holds the sidebar's state and renders
the navigation provider, whose value was a new object on every render, and
`AppContent` under it. Either alone kept the stall. With the value held by
`useMemo` and `AppContent` memoised, every frame of a toggle is 16–17 ms.

`e2e/view-fade.spec.ts`: every frame of a switch, Back and Forward shows a
title and rows, and a fade ran; the next day fades in with no blank frame;
a hoist runs no fade and its rows fade in; the graph runs none.
`history-scroll`, `section-shortcuts`, `home-and-library`, `hoist-return`,
`pinned-day`, `typing-survives-switch`, the graph's four specs,
`global-search`, `library-home`, `search-result-gestures`, `mention-pinned`,
`tag-chip` and `chrome-selection` pass unchanged.
