# The Library is a node's home; clones look like clones

`TASKS.md`, [CRITICAL] 2026-09-27: two clones of one node behave
differently. In `showoff.org`, "clone pill inconsistency" is in Home and on
27 September. Enter and Tab after the pill add a child to the node in Home,
and make a link-only node on the day. Filed with it, the Inbox's
"leave the Library placement out of reference counts and lists".

## Why it happens (explained 2026-09-27, before any code)

The node sits in four places, of two kinds:

- **Home**: the node's own placement, where it was written (`is_reference
  = 0`). Children added under it go into the node. The file holds its full
  heading there.
- **Library**: O7's filing entry, also a plain placement.
- **28 September**: a reference placement (`[[ref:…]]`), made when an
  @-mention alone on a row was left. Children added under it go into a new
  local wrapper (`72869db`, 2026-05-05: "so notes don't propagate to every
  placement of the canonical").
- **27 September**: was a reference too; the Tab turned it into that
  wrapper.

Both rows draw as the same clone pill with the same diamond, because the
look follows the rendering count, and the Library entry alone makes a
filed node's own row count as "placed twice". Nothing on screen tells the
two kinds apart.

## Decisions (2026-09-27, user)

- **D1. The Library entry is the node's home.** Once a node is in the
  Library, for any reason, its full heading is written there and every other
  placement is a link line. Reverses O7's "a node filed in the Library keeps
  its full heading where the user put it"
  ([`o7-home-and-library.md`](./o7-home-and-library.md)).
- **D2. Behaviour stays.** Children added under the row where a node was
  written go into the node ("Leads Weekly #meeting" typed on a day: the
  notes go into the meeting). Children added under a clone made by an
  @-mention are contextual: a local wrapper, as today (Alice mentioned in a
  meeting: what she says stays in the meeting). Real children are added by
  opening the node, or on its Library entry.
- **D3. The Library entry leaves counts and lists.** Filing makes it
  automatically; the user never placed it. It leaves the reference badge,
  the References panel's "Cloned in", and the Shape criterion's "in more
  than one place".

## What follows from them

- **D4. The look follows the kind of placement** (derived; it is what makes
  D2 visible). A row draws as a clone (pill, diamond bullet) when it is a
  reference placement. The node's own placements, where it was written and
  its Library entry, draw as the node: a plain row, a round bullet, its text
  edited in place. Dropping the Library from the count alone is not enough:
  a node written in Home and @-mentioned once still has two renderings
  outside the Library, so its own row would stay a pill.
  - Property value cells, a sole-link row before it becomes a clone, and a
    property's key cell keep their own rules.
- **Guards for the node's own row.** A plain row merges with Backspace at
  its start or Delete at the end of the row above, and a merge trashes the
  row's block. No node that appears elsewhere reached that path while it was
  a pill. A merge now refuses when the block that would go has tags, other
  renderings, references (links or values) or properties.

## Shape

- **Writer** (`serialize-data.ts`, step 7): the full heading goes to the
  node's Library placement when it has one reachable, else, as now, to the
  earliest one inserted. Definitions stay forced under Properties. A link
  line keeps its scheme (`id:` for the node's own placement, `ref:` for a
  reference), so D2 survives a reload. Fixes the heading-swap bug filed the
  same morning, which came from the earliest-inserted rule.
- **Counts**: `referenceCount` leaves out a Library placement wherever it is
  computed (rows, search hits, References entries, the live count), in the
  same batched pass that adds mentions. The raw placement count is kept for
  structure and cleanup: whether an emptied row is trashed, and whether Tab
  under a reference makes a wrapper, still see every placement. On a row in
  the Library view, which is itself not counted, every counted place is an
  "other" place.
- **References**: "Cloned in" skips a parent that is the Library anchor.
- **Search**: Shape's "in more than one place" counts placements outside the
  Library.
- **Row look**: `OutlineItem`'s `isPill` and bullet take `isReference` from
  the placement.

## Found while building

- **Undo put a clone back as the node's own row.** Deleting one rendering
  and undoing it made the placement again without its kind, so an
  @-mention clone came back as an own placement (Tab under it then went into
  the node). `deleteRendering` now returns the kind it removed, and the undo
  replays it. D4 would have made the slip visible: the row came back plain.
- **Search results draw as the node.** A result row carries its block's own
  placement, and children typed under it already went into the node, so a
  filed node in a search node is a plain row now, the same as an unfiled
  one.
- **Old clones written with `id:`.** A link line from before the `ref:`
  scheme loads as an own placement, and draws plain. Children typed under
  it went into the node already.

## Out of scope

Pins (a placement under Favorites) still count as a place; the sidebar's
pinned rows keep their own clone rule (R4).

## Tests

- **Unit**: the writer puts a filed node's full heading in the Library and a
  second pass changes nothing (the `elsa marchesi` shape); counts leave the
  Library out; Shape leaves it out.
- **E2E**: a tagged node written in Home draws as a plain row with no badge,
  and a child typed under it goes into the node; an @-mention of it draws as
  a pill, and a child under that makes a wrapper; Backspace at the start of
  the node's own row doesn't swallow it; References lists no Library entry.

## Docs

SPEC (clones, the Library); the O7 plan gets a pointer to D1's reversal;
`TASKS.md` checks the critical item, the Library item and the heading-swap
bug.
