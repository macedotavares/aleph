# Diamonds for exact clones

Backlog item `01a1f17a-0c3e` (Outliner), filed and answered 2026-11-19.
Built overnight the same day.

## Why

A tagged node, "A VERY LONG ROW", stood on 18 November alone: one row, and
its Library entry. It showed the diamond. The row was a link-only row that
had turned into a clone of the node at 13:45, and the node's own row on
that day was deleted at 13:56. A mention's clone kept its diamond as the
node's only place (D5 in [`library-home-clones.md`](./library-home-clones.md),
2026-09-27; decision 3 in [`clones-pills-links.md`](./clones-pills-links.md),
2026-10-06). Your words: "i want the library (and its consequences) to be as
invisible as possible", and "diamonds are for exact clones. so @mentions
only, or link-only rows (like the ones for names containing meeting notes).
nothing else warrants a diamond."

## Decisions (yours, 2026-11-19)

1. **A diamond marks a node shown as a whole row in two or more places
   outside the Library.** A row shows a node whole when it is the node's
   own row, an @-mention alone on a row, or a link-only row, with or without
   notes under it. Each of those rows takes the diamond, the original
   included. The Library entry, a tag, a field value and a mention inside a
   sentence never count. A node's only row is round, whatever made it.
   Marta's row on 10 October goes round: 22 sentences name her, and no
   other row shows her.
2. **A link-only row that becomes a clone reads its node's name.** "Aaron
   Sorel" where you typed "aaron"; your words stay in the file.
3. **An untagged node whose only row is a mention leaves the Library**, as
   a typed row's node does: its text is written at its row.

This reverses D5 and decision 3, and decision 2 of `clones-pills-links.md`,
by which a link-only row with notes under it was no place of its node and
drew as a plain row.

## Settled here

- **A link-only row** is a row whose whole text is one link to a node,
  outside the Library's top level, with no tag, field, note or task box of
  its own. Rows under it are allowed: they are its notes. A code block is
  never one. In showoff all 23 such rows qualify.
- **A day is never a clone.** Days, definitions, tags and anchors are never
  filed, and keep the older rule: only a reference placement with another
  place is a clone. A link-only row naming one stays a row holding a link.
- **A link-only row that is a clone** draws as a clone pill: its node's name,
  the diamond in its node's tag colour, its node's tags after it. A
  double-click edits the node's name everywhere, with the "editing in N
  places" warning. `#` tags the node. Its notes stay its own: Tab, Enter and
  Shift+Enter under it work on its rows, as they did. Typing beside the pill
  writes the character into the row, which becomes a sentence holding the
  link (round, plain). Two Backspaces delete the row, with its notes, to the
  Trash, where an undo finds them. Its bullet opens the node's page, as any
  clone's does.
- **One row**: a link-only row whose node shows whole nowhere else draws as
  it did: a row holding the link, with a round bullet. A link-only row with
  no rows under it, while you type it, dresses as a pill (the virtual pill)
  and takes the diamond only when the node shows whole elsewhere, so leaving
  the row changes nothing on screen.
- **Filing**: the Library's filing loses D5's exception. A node down to one
  placement outside the Library, untagged, leaves it, and that placement
  becomes the node's own (`is_reference = 0`), which is how a load reads
  the full heading the writer then puts there. The session's memory of the
  wrappers made from a node's own place (`ownWrappers`) stays: what shows no
  longer reads it, and it keeps the line a wrapper folds back into
  `[[id:…]]`, which Emacs reads, where a mention's is `[[ref:…]]`. A load
  files differently, so `LOAD_VERSION` rises.

## States and motion

| State | Bullet | Text |
|---|---|---|
| A node's only whole row | dot | the node's text (its own row), or the link (a link-only row) |
| Two or more whole rows | diamond, each row | a pill reading the node's name |
| A link-only row typed, before leaving it | dot, or the diamond when the node shows elsewhere | the virtual pill, as now |

A row moves between them when a whole row of its node comes or goes,
anywhere: the glyph swaps at once and the pill takes the row's text cell,
as a clone's does today (D30 has no motion for a glyph). Nothing new moves.

## Shape

- `@aleph/shared`: `BlockWithPlacement.cloneOf`, the node a link-only row
  draws as a clone of.
- `services/placements.ts`: `cloneRule` (filed: two or more places);
  `batchPlaceCounts` counts link-only rows with notes; `finishRows` sets
  `cloneOf`; `linkRowCloneOf` for a row no list brought, and a link-only row
  typed (`link_row_clone_of`).
- `services/library-filing.ts`: D5's exception goes; the last placement
  outside becomes the node's own when the entry goes.
- `change-sets.ts`: a node whose places changed names its link-only rows,
  whose look follows its count.
- `org-sync/snapshot.ts` and the phone (`RowView.swift`): the phone draws
  the diamond from the snapshot's `clone` alone (it drew one for every
  reference and every sole link), and a link-only clone reads its node's
  title.
- `OutlineItem.tsx`: a link-only clone is a pill over its node's text; its
  editor is bound to the node while it is one; its blur, merges and typing
  beside it act on the row.

## Tests

`library-home.test.ts` (the rule over every kind of whole row, filing,
`cloneOf`), `change-sets.test.ts` (a link-only row's look follows its node's
count), `kept-index.test.ts` (a node leaving the Library loads back as
kept), `snapshot.test.ts`, `outline-edit.test.ts`, and the e2e specs for
clones and the Library: a link-only row with notes becomes a pill reading
the node's name when the node gets a second row, edits the name on a
double-click, keeps its notes, and turns round again when the other row
goes; a tagged node's lone mention is round.
