# R4: the sidebar's rows through `OutlineItem`

`docs/architecture-audit.md`, R4: `SidebarPinnedTree.PinnedNode` is a
parallel row renderer. It builds its own row (`BlockBullet` and a
`button.sidebar-pinned-title`) and never asks the decoration contract
anything, so a pinned node shows none of its kind's affordances: a pinned
field definition no settings rows, a pinned search node no results' look.
CLAUDE.md §10. TASKS.md, Sidebar: R4 first, then the pinned nodes' drag
("from anywhere on the item, animated live; the search clause rendering
work is the reference"); as `OutlineItem`s the pins take the rows' move
keys too. Your answer, 2026-10-18: the autopilot may take R4, then the
drag.

Planned 2026-10-19 by the autopilot. Nothing is built yet: making the rows
`OutlineItem`s changes how they behave in four places the item leaves
open, so the questions come first.

## What the rows do today

Pinned and Recent (`SidebarPinnedSection`, `SidebarRecentSection`) draw
each node as `PinnedNode`: the bullet (the node's glyph, a chevron when it
has children, a click on it folding them), its label on one line, cut with
an ellipsis, `formatBlockLabel`'s (a day reads "Friday, 25 September"), and
the whole row opens the node as a jump (no path). Open, a pin lists its
children, or a search node's results, as more rows of the same kind,
indented 14px a level. Right-click on a top pin offers Unpin alone; Recent's
rows and a pin's children have no menu. Nothing in the sidebar edits.

## The shape

`PinnedNode` goes; each row is an `OutlineItem` in a sidebar context, a
decoration (`sidebarRow()` beside `listingRow()` in `lib/decoration.ts`):

- `structural: false` (Tab never reparents a pin), `motion: false`,
  `pillable: false`, `notes: false`, `referenceCount: false`;
  `belowSlots: ['children']`, so an open row lists what it lists today;
- the sidebar's type and density: the label at the sidebar items' size and
  `--leading-label`, one line with an ellipsis, the bullet in the sidebar's
  14px indent, as `.sidebar-pinned-*` draws them now, which go;
- the label is `formatBlockLabel`'s, as the outline's day rows read;
- the row's collapse keys stay `sidebar-pinned:<id>` in the sidebar's own
  `CollapseProvider`, so what you had open stays open.

The drag (the next item) is then `draggable` on the top pins alone, a move
of their placement under Favorites (`recordMovePlacement` undoes it),
animated as the outline's rows move.

## Motion

None new in R4: a row opens and folds on the disclosure's tween, as an
outline row does. The drag brings the outline's live reorder.

## Questions before code

1. **A press on a pin's label**: opens the node, as today (recommended:
   the sidebar is for going places; the label stays read-only, a
   `editors: false` row whose press is the jump), or places the caret, as
   in the outline, the bullet opening it.
2. **What an open pin shows**: its children (or a search's results) alone,
   as today (recommended), or what an open row shows in the outline: its
   fields, a definition's settings rows, a search's panel.
3. **The menu**: the block's own row menu with Unpin added to it
   (recommended: everything is a node, and Show in graph, Copy link and the
   rest come with it), or Unpin alone, as today.
4. **The move keys**: Cmd+Shift+↑ and ↓ reorder a pin that has the
   keyboard (recommended, as the item's filing said), which needs a row to
   take focus without a caret; or the drag alone.

## Tests

- `e2e/sidebar-pins.spec.ts` (new): a pinned definition, search node and
  day read as their outline rows' glyphs and labels; a press opens the
  node; an open pin lists its children; the menu's Unpin; Recent's rows
  the same.
- The audit: R4 marked shipped, the parallel renderer gone.
