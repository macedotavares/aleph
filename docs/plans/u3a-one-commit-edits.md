# U3a — One-commit structural edits

Phase 1's first open stage (`docs/roadmap.md`, U — Interaction polish): the
polish plan's deeper item 2 (`plans/ui-polish.md` §5). Size M. No schema
change.

**Status: planned 2026-09-29.** The three questions at the end were answered the same day, each as recommended: all three filed items join the stage, one commit lives in `DataVersion`, and a merge hides the leaving row at the key.

## The problem

A structural edit writes through IPC, then every list on screen it touched
fetches its children again, each on its own. The lists land in separate
React commits, so for a frame or more the outline shows a state that never
existed.

- **Merge** (Backspace at a row's start, Delete at its end). The surviving
  row shows the joined text at once. The leaving row keeps its text until a
  global refetch removes it, and its children move in a later commit still.
  U1 measured the joined text on screen twice.
- **Split** (Enter mid-text). The editor cuts the row to its head at the
  key (`useBlockEditor.ts:491`). The tail comes back in a new row about
  35 ms later, after two writes and a refetch.
- **A selection's move** (Cmd+Shift+↑/↓) and **delete**, **undo** and
  **redo**: a global bump, so every list on screen refetches alone.
- **Move to…** on one row, and **drop**: the source and destination lists
  refetch alone, so a frame can show the row in both, or in neither.
- **Row travel under a held key** (U2, "as built"): single frames of
  11–14 px at 40–70 ms between presses, as commits land.

Tab, Shift+Tab, and a selection's indent, outdent and Move to… already land
in one commit. They fetch every list they touched first and hand them over
together (`setChildrenOverride` in `OutlineItem.tsx`, `repaintTogether` in
`canvasHooks.ts`). U3a makes that the rule for every structural edit.

## The approach

### 1. One commit, at the source

Today each call site that wants one commit prefetches its lists and stashes
them. Recommended: move this into `DataVersion`, so a bump of `children:`
topics always fetches those lists first and then notifies them together.
Every call site gets it with no change of its own, and a new one can't
forget it.

- `bump(['children:a', 'children:b'])` fetches `a` and `b` in one IPC call,
  stashes both, then notifies. Other topics (`block:`, `tags:`) notify at
  once, as now.
- `bump()` with no topics (undo, redo, a merge, a selection's delete)
  fetches every children list mounted at that moment, then notifies
  everything. `useChildren` registers its parent while it is mounted.
- One new IPC call, `getChildrenOf(parentIds)`: one round trip for many
  lists, typed in `@aleph/shared` first. A page with 200 open lists costs
  one call.
- A stash records the topic's version it was fetched for. A list that
  unmounts before reading its stash leaves nothing a later mount could read.
  Today's one-shot stash can do that: a stale list, read at the next mount.
- Two bumps of one list in flight share a fetch, and the later one wins.
- The per-site code goes: Tab's and Shift+Tab's prefetches and
  `repaintTogether`. The hoist's prefetch stays, renamed `primeChildren`,
  since it fills a list before that list mounts.

The alternative is the prefetch at each remaining call site, as the polish
plan first wrote it. It's a smaller diff, and the rule stays a convention
each new edit has to remember.

Out of scope, and left as they are: lists that don't come from
`useChildren` (search results, References, value rows) refetch on their
own, and a row's live counts and clone bullet (`OutlineItem.tsx:576`) can
arrive a frame after the row itself.

### 2. Merge: the leaving row hides in the frame the text joins

With §1, one commit removes the leaving row and moves its children. The
joined text still shows at the key, so the leaving row's text would show
twice until that commit. Two ways:

- **(a) Hide the leaving row's line** in the frame the text joins. It keeps
  its height, so nothing moves yet. The commit removes it and the rows below
  close up. The caret is in the joined row at once, so typing goes there.
  Its children stay on screen until they move, in the same commit.
- **(b) Hold the join** until the commit: nothing changes for the length of
  the writes (three to six IPC calls), then everything changes at once. Keys
  typed in the wait land in the leaving row.

Recommended: (a).

### 3. Split: the tail stays until its row arrives

- The editor keeps the tail in the row at the key. The commit that mounts
  the new row also cuts the old one to its head, so the tail goes from one
  row to the next in one frame.
- Text typed between Enter and that commit goes to the new row, at the
  caret's landing place (its start). Today it lands at the end of the head,
  in the row above, which is a bug of its own. Holding the cut would make it
  worse: the text would sit between head and tail, and the cut would drop
  it. Other keys in that window are ignored, as today.
- Enter at a row's start or end touches one list, so it already lands in
  one commit.

### 4. Drop

The drop's lists land together through §1. Two filed bugs live in the same
function, `performPlacementToPlacement` (`useOutlinerDnD.tsx:698`): a drag
of several rows records one undo step per row, and a drop under a clone
makes the row a child of the node on every page, where Tab makes a local
wrapper first. Question 1 asks whether they join U3a.

### 5. Undo and redo

Through §1's `bump()`. The caret's return and the restored row's morph are
U3b's ("undo shows what it changed").

## Measuring it

- **A scratch probe first**, against the packaged app, with U2's frame
  recorder: for each gesture, every frame's rows (placement ids and text)
  from the key to 300 ms after. A frame fails when a row shows in two
  places or in none, when two rows show the same text, or when a split's
  tail is in neither row.
- **Kept as `e2e/one-commit-edits.spec.ts`**, one case per gesture: merge
  back and forward, with and without children; split; Tab and Shift+Tab
  (the regression guard); a selection's move, delete and Move to…; Move
  to… on one row; a drop of one row and of several; undo and redo of each.
  Each case that U1 measured as a glitch fails on today's build.
- **The held Cmd+Shift+↓ measurement from U2**, run again and reported as
  it comes out. U3a fixes when the lists land; whether that removes the
  11–14 px frames is for the measurement to say.
- **`DataVersion` unit tests**: a bump of two lists notifies once, after
  both arrive; a stash left by an unmounted list isn't read at the next
  mount; a global bump covers every mounted list.

## Questions

1. **Filed items on the same code.** Three `TASKS.md` items (Outliner,
   filed 2026-09-29 by the spec audit) sit in functions U3a rewrites: a
   drag of several rows records one undo step per row; a drop under a clone
   skips the local wrapper; a refused merge does nothing, silently, where
   other refused gestures shake the row. Recommended: take all three in,
   each in its own commit within the stage.
2. **Where one-commit lives.** In `DataVersion`, for every bump (§1,
   recommended), or at each call site.
3. **Merge.** Hide the leaving row at the key ((a), recommended), or hold
   the join until the commit ((b)).
