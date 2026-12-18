# The Graph's field values

Backlog, Graph (`f853a3f2`, Ask first): the Graph shows what a field's
values connect, without a spoke to every value that links nothing else.
Filed 2026-10-24 from your Inbox, with a screenshot of the whole graph:
around the clusters of #improvement, #bug and #chore, a fringe of thin
spokes to small nodes, values such as commit hashes (4539f4ee, c3cec8f1)
and the flag Critical. Your words: "this is meaningless most of the time.
there's a lot of numbers, hashes, dates, etc. with nothing inside them and
no connection to anything else on the graph"; consider "hiding values
altogether", "hiding values that connect to nothing else besides that one
node", "which of these are user options, and which are Aleph's set
behaviour", and "how this will overlap/mesh with how typed relations will
be rendered later on".

Planned 2026-11-12; questions at the end.

## What the Graph does today

Every value is a block (spec §5.5, Values are nodes), and the Graph's rule
draws every block at either end of a link (§12.2), a field value's line
from its row among them (§12.3). So each value is a node with a line to
its row. Measured on evalspace's index, 2026-11-12:

| | Nodes | Lines to their rows |
|---|---|---|
| The whole graph | 2,518 | 4,872 lines in all |
| Values in all | 758 | |
| Values with no place in the outline (hora 167, Plan 139, Commit 104, nota 33, idade 25, tempo 24, doses 24, Brings it back 19, and 20 more fields) | 598, every one a leaf | 598 |
| Values that are placed blocks: people, projects, Phase 1, and fixed options | 160, 6 of them leaves | |

The placed values split in two:

- **Nodes in their own right**, a search result field's values: Phase 1
  (691 rows through `iniciativa`), the people under `participantes` and
  `autor`, the companies under `empresa`.
- **Fixed options**, each a row under its definition's `Options`: terminado
  (723 rows) and activo (93) of `estado`, Desktop (163) of `App`, Critical
  (26) of `Flags`. Each is a hub that joins every row carrying it, as a tag
  does.

## What the model already settles

Your two suggestions, "values that connect to nothing else" and "values
altogether", name one set in Aleph. A value with no place of its own has
one holder: picking a saved value another row uses files that value in the
Library (`rebindPropertyValueRef`, `blocks.ts`), so a value two rows share
is a placed block. In evalspace all 598 unplaced values are leaves, and the
model keeps it so. Two cases join something today and keep doing so:

- **A value whose text links elsewhere**, "Directed by [[Chen Ka-wing]]"
  (§5.5): the link counts as the row's.
- **A link into a value from another row**: rare (evalspace has none).

## The shape

**A value that lives only in its field is drawn as part of its row.** It
has no node. What its text links to draws from its row ("Directed by
[[Chen Ka-wing]]": the film's line to Chen Ka-wing), and a link into it
draws to its row. A Date value's row keeps its line to each day the date
falls in (Show days), so the 167 `hora` values leave and the meetings
still reach their days. A value that keeps children (FD5) leaves too; its
children are rows, and draw as any row does.

What stays: tagged rows, tags, days, rows at either end of a link, and
every placed value, Phase 1 and the people included. A line from a row to
a placed value is a field's line, which "Edges named by their field"
(`docs/plans/edges-by-field.md`) names, points and filters: once the
unplaced values leave, every field line left joins two nodes that are
something in their own right, and a folded value's own links carry its
field's name from its row. Hiding a busy relation such as `iniciativa`
(Phase 1's 691 lines) is that plan's Fields picker.

**The fixed options** get a switch of their own, "Show options", off by
default (question 2). An option is an untagged row under a definition's
`Options`; it keeps its node, and the window hides it, its lines with it,
as Show tags hides a tag.

## Building it

- **The rule, whole and by block**: `projectGraph` (`services/graph.ts`)
  leaves out a value with no placement and moves its links to its holder;
  the kept graph's per-block rule (`services/graph-kept.ts`, `Keep`) the
  same, and `graph-kept.test.ts` holds the two equal over its walk, which
  gains values with links and links into values.
- **What logs a block for the settle** (migration v24's triggers, a new
  migration): a value's text changing logs its holder; a link into a value
  logs the linking row, which reads the holder. The new migration logs
  `all`, so every kept graph is built again at its first settle.
- **Places**: a folded value's saved place is dropped as a node's is when
  it leaves the graph.
- **Fixed options**: a node kind of their own,
  `GRAPH_NODE_OPTION` in `@aleph/shared`, which the window hides as it
  hides tags and days (`hiddenBy`).
- **Tests**: `graph-data.test.ts` (a leaf value has no node; a value's
  link draws from its row; a link into a value draws to its row; a Date
  value's row keeps its day), `graph-kept.test.ts`'s walk, and the Graph's
  e2e specs, whose workspaces gain a value.
- **Docs**: spec §12.2 and §12.3.

## Motion

The first open after the update builds the kept graph again: the folded
values are gone from the first frame, and every other node opens where it
was saved. With fewer forces on them the clusters draw in slightly over the
layout's settle, as after a write today. An option hub behind a switch
leaves and comes back as a tag does under Show tags: it fades, holds its
place pinned, and the visible layout settles again.

## Built, 2026-11-12

- **The rule**: `drawnAs` and `foldedInto` in `services/graph.ts`, which
  `projectGraph` applies to every edge at once and the kept graph's `Keep`
  to each block it reads again (`edgesFrom`, `linksTo`). A value is folded
  while a field names it, it has no placement, no tag, and is in no trash.
  An option is an untagged row under an `Options` container, or under a row
  placed there, never by reference (`OPTION_SQL`, `Keep.isOption`).
- **The settle**: migration v25 adds `graph_folded` (each folded value with
  its holders, as the last settle read them) and triggers that log the
  block a value names as its field gains or loses it, and the rows that move
  between an option's two levels. A logged block folded now or before has
  every row it was drawn as, before and now, read again with its links in.
  The migration logs `all`, so each kept graph is built again at its first
  settle; `LOAD_VERSION` stays 8, its recorded digest moved, as with v24.
- **The window**: `GRAPH_NODE_OPTION`, the card's Show options under Show
  tags, off by default, hiding the options and their lines as Show days
  does its days; "Show in graph" on an option turns it on, and the Graph's
  search finds options.
- **Measured** on a copy of evalspace's index: 2,518 nodes and 4,872 lines
  before, 1,920 and 4,274 after; 598 values folded; 18 options with 1,109
  lines, hidden until Show options. The first settle's build took 68 ms.
- **Checked by** `graph-data.test.ts` (a value's links from its row, a
  link to a value landing on its row, a value with a place drawing again,
  options to two levels, a tagged option a row), `graph-kept.test.ts`'s
  walk, which makes values with links, links to values, values held by
  values, values placed and tagged, and options and their groups, and holds
  the kept graph to the whole rule after each step (four seeds at 1,500
  steps), and `e2e/graph-values.spec.ts`. `kept-index.test.ts`'s snapshot
  leaves out an untagged node whose only lines reach a day the index keeps
  and the files leave out, as it leaves out the day: once its values drew
  no node, the meeting in its Date case was held in the graph by that day
  alone. `e2e/date-value-link.spec.ts`'s graph case now holds the value's
  absence and the row's line to its day; the value block's page, which the
  graph's double-click opened, has no route from the Graph now.

## Questions before code

1. **A switch, or Aleph's behaviour.** Values that live only in their
   field always fold into their rows (recommended), or a "Show values"
   switch in the card, off by default.
   *Your answer, 2026-11-12: always folded.*
2. **The fixed options** (terminado, Desktop, Critical): they follow Show
   tags (recommended), stay as today, get a switch of their own, or leave
   the Graph.
   *Your answer, 2026-11-12: a switch of their own.* Taken by Claude: it
   reads "Show options", sits under Show tags, and is off by default, as
   Show tags is. An option row that carries a tag is a node in its own
   right and stays whatever the switch says, as a tagged value does.
