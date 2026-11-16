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

Planned 2026-10-19 by the autopilot. Built 2026-11-16, with the drag, on
your answers of 2026-11-13 and 2026-11-16 (Answers, and As built, below).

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

## Answers

Your answers, 2026-11-13, to the four questions:

1. A click on a pin's name opens it, as today.
2. An unfolded pin lists its rows, or a search's results, alone, as today.
3. Right-click gives the node's full row menu, with Unpin added.
4. Pins reorder by the drag alone: no move keys, and no focus in the
   sidebar.

Your answers, 2026-11-16, to three left open:

5. A pin itself has no Delete: the pin is the node's place under Pinned,
   which Delete would remove, as Unpin does. The rows under an open pin,
   and Recent's rows, keep Delete as in the outline.
6. The pin itself follows the pointer, as a tab does (D73), held inside
   Pinned, settling into its slot on the row spring. (The search clauses'
   drag, the item's reference, moves a faded picture of the row.)
7. A sidebar row shows its name alone, its bullet in its tags' colour.

## As built

- **The dress.** `OutlinerShell` takes `sidebar`, carried by the
  outline's context; `OutlineItem` gives every row under such a shell
  `sidebarRow()` (`lib/decoration.ts`): a listing's capabilities, the
  children slot alone, no note, task, mentions or reference count, and
  `sidebar: true`, which sets the content cell to the name
  (`SidebarName`, `.sidebar-row-name`: the day's date, a tag's name, else
  `blockTitleText`), hides the tag chips, and keeps a bullet's hoist from
  flying the title. A press on the name calls the list's `onHoist`, a jump
  by `pin` or `recent`, after Cmd and Shift (`useOpenElsewhere`). The
  sidebar's hidden editor carries no `data-block-id`, since an undo finds
  a block's editor by it and the sidebar comes first in the page; the row
  lookups that searched the whole page (the hoist's flight, the palette's
  outline actions) look in `.app-main`.
- **What a row draws under it** now follows its decoration everywhere:
  the search panel and the view chip `editors`, the inverse relations the
  `references` slot, the image previews a content cell. The Trash, whose
  rows are a listing's, loses the search panel of a trashed search node
  and its inverse relations with it.
- **The menu** is the row's own `BlockMenu`. On a pin (a sidebar row under
  Favorites) the entries are all but `delete`; Move to… and Duplicate are
  off on every sidebar row, which is no tree position (`structural`).
- **The reads.** `getPinnedBlocks` completes its rows (`completeRows`: the
  block whole, its view, its facts), and a calendar pin carries its chain,
  which its role reads; `recentNodes` completes its rows too. A reload of
  a window with nine pins read 36 times where it read 51: the per-pin
  breadcrumbs and five lists' reads are gone. `row-facts.test.ts` holds
  the pinned rows to the reads they replace.
- **The drag** (`PinnedRow`, `PinnedRows`): motion's `Reorder`, the pins a
  layout group of their own (the rows inside them in none), a press on a
  pin's own row starting it (`useDragControls`), Pinned its bounds only
  while pressed. Let go, the pin takes a key between its new neighbours
  (`generateKeyBetween`) through `recordMovePlacement`, one undo step; the
  order is held until the read after the move lands it. A click after a
  drag is swallowed.
- **Collapse.** A top row's fold keeps its key, `sidebar-pinned:<id>`, in
  each section's store; a row under it takes the outline's key, so what
  was open under a pin opens closed once.

## Tests

- `e2e/sidebar-pins.spec.ts`: the rows' glyph, tint and name, no chips;
  an open search pin lists its results without its panel, a page its rows;
  a press opens the node; the menu with Unpin and no Delete on a pin, Delete
  on a row under it; Unpin; the drag, the press opening nothing, the file's
  order, Cmd+Z; a pin opening leaves the others in place; the bullet on its
  name's line, both themes.
- The sidebar's other specs (`sidebar-sections`, `sidebar-recent`,
  `pinned-day`, `live-search`, `open-elsewhere`, `library-out-of-paths`,
  `page-change`, `tag-colours`) read the new classes.
