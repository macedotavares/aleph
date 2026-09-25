# O4 — Focus continuity & titles as rows

Roadmap Part 3, Stage O4. Backlog lines [242–244] of
`docs/archive/fixes-and-improvements.md`.

The first bullet ("something is always focused", [245]) shipped on
2026-09-25 with `docs/plans/keyboard-focus-continuity.md`. What remains:

- the hoisted title is reachable with ArrowUp / ArrowDown [243];
- the title's right-click menu is the row's menu, built by the same
  component, so a change to one reaches both. Main sections excluded [244].

## Where things stand

`HoistTitle` (`components/Outliner.tsx`) is its own renderer: a
contentEditable `.hoist-title` with no `data-block-id`, so
`OutlinerContext.getFocusables` never sees it and no row's ArrowUp can reach
it. It has no `onContextMenu`.

The row's menu is assembled inside `OutlineItem`, twice (the calendar branch
and the main branch). The block-derived entries already come from one hook,
`useBlockMenuActions`. The rest is wired by hand at each site: Add tag, Move
to… (with its picker, single and batch), Edit label (with its editor), Delete,
and the search node's "Turn into plain block", which the row overrides to keep
the results as children.

## Design

### A. The title joins the row order

- `.hoist-title` carries `data-block-id={blockId}` and `data-title-row`. It
  matches the existing `FOCUSABLE` selector, so it sits first in document
  order and a row's ArrowUp lands in it with no change to the rows.
- The title's own keydown handles plain ArrowUp / ArrowDown the way
  `useBlockEditor` does: `ctx.focusPrev(col)` / `ctx.focusNext(col)`. The
  tag autocomplete keeps priority while it is open.
- `getPrevEditorInfo` / `getNextEditorInfo` skip `[data-title-row]`.
  Backspace at the start of the first row must not merge that row's text into
  the title.
- The focus keeper already treats every `FOCUSABLE` as a row, so these fall
  out: deleting the first row resumes on the title (the row above it); a
  keyboard hoist (Cmd+.) resumes on the title, because the view changed and
  the title is the first focusable. The keeper's `titleFocusable` special case
  becomes redundant and goes.
- A childless view's + row is an arrow stop (`data-row-stop`, in
  `FOCUSABLE`), using `AddBlockRow`'s existing typable mode: ArrowDown from
  the title lands on it with the drawn caret, a key starts the first row with
  that character, Enter adds an empty one. Arriving writes nothing. Found by
  the user after the first pass: without it a childless title was a dead end.
- Side effect, wanted: `history-store` finds a block's DOM by
  `[data-block-id]`, so undoing a title rename now repaints the title.

### B. One menu component

New `components/BlockMenu.tsx`, always mounted by its surface, owning
everything a menu opens:

- `BlockContextMenu`, with `useBlockMenuActions` called inside it;
- the Move to… picker (single placement, and the batch form);
- the link-label editor for a right-clicked pill.

The surface passes what only it knows: the menu position, the placement the
rendering stands for (null hides Move to…), protection, `onTagPage`, Add tag,
Delete and its label, the batch, the pill and its editor. `OutlineItem`'s two
sites become two `<BlockMenu>`s; `HoistTitle` renders a third.

"Turn into plain block" for a search node materialises the results as
children on every surface. That is a fact about the block, so it moves out of
`OutlineItem` into `useBlockMenuActions`, as a service function the row's
Backspace-on-empty path calls too. Value cells gain it: today a search node
used as a property value loses its results when turned plain.

### C. What the title's entries do

The title stands for the block's row in the parent view: the placement under
`hoistStack[last]` (the breadcrumb parent, which is the canonical one for a
clone). The title reads it with `useChildren(parent)`, so bumps keep it fresh.

- **Add tag** opens the row's boxed tag input in the title's tag line. The
  input moves out of `OutlineItem` into `components/BlockTagInput.tsx`, used
  by both. The title's `#` autocomplete is unchanged.
- **Move to…** moves that placement. The view stays on the block and the
  breadcrumbs follow it: `Outliner` re-resolves them and navigates, and its
  view-sync effect now also reacts to a changed stack for the same block.
- **Delete block** does what the row in the parent view does, then returns to
  the parent. Deleting a rendering moves out of `OutlineItem` into
  `hooks/useDeleteRendering.tsx`: several placements → detach this one; the
  last → trash or orphan; a tag block → the confirm dialog and a tag delete.
  The row keeps its own focus handling around it.
- **Pin, Show in graph, Turn into…** come from `useBlockMenuActions`.
- A hoisted block with no placement of its own (a value shown under its
  field's owner) has no Move to…, and Delete is disabled. Same as a value row
  offers for the placement it lacks.

### Not in scope

- **Calendar titles** (year, month, day) render as `.section-title` with the
  calendar nav, the same element the main sections use, and the Calendar
  section lands on Today. Left as they are; a question for the user.
- **Enter on the title** creating a first child. Not asked; titles stay
  single-line with Enter swallowed.
- **Rendering the title through `OutlineItem`.** The full §10 fix. The title
  stays its own renderer with shared menu, tag input and delete; filed as an
  audit item (R12) with what the row's gestures would need to switch off.

## Verification

E2E `e2e/title-row.spec.ts`:

1. ArrowUp from the first row lands in the title; ArrowDown returns; typing
   edits the title.
2. Backspace at the start of the first row leaves the title's text alone.
3. Deleting the only child with Backspace leaves focus in the title.
4. Cmd+. on a focused row hoists it with the caret in the title.
5. Right-click the title and the same block's row in the parent view: the
   same entries.
6. Title menu: Add tag, Move to… (breadcrumbs follow), Delete (back to the
   parent, org file updated, undo restores).
7. A tag page's title → Delete asks, and deletes the tag.

Then the full e2e suite, `pnpm -r typecheck`, `vitest`.
