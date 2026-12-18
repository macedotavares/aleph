# The Library is a node's home; clones look like clones

**Revised 2026-11-19, afternoon** ([`exact-clones.md`](./exact-clones.md),
revised): D5 holds for filing alone. A node's only row is the node, round,
whatever made it, an @-mention included; an untagged node whose only place
is a row made with @ keeps its Library entry, as D5 had it. D4 counts a
field that holds a node as one of its places, for its rows and its values,
and files the node by it while the node has a row; a link with rows under
it is no place, as `clones-pills-links.md`'s decision 2 has it. A listing
draws a node as its rows do.

**Revised 2026-11-19, the night before** (reversed in part that afternoon):
D5 reversed whole, and a link-only row with rows under it counted as a
place.

`TASKS.md`, [CRITICAL] 2026-09-27: two clones of one node behave
differently. In `evalspace.org`, "clone pill inconsistency" is in Home and on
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
  local wrapper (`0d744cb`, 2026-05-05: "so notes don't propagate to every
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
- **D2. Only the Library entry is special** (revised the same day, after
  the first build). Once a node has two or more places outside the Library,
  every one of them is a clone, in look and in behaviour: the row where it
  was written gets no special treatment. Children added under any of them
  are contextual, a local wrapper (Alice mentioned in a meeting: what she
  says stays in the meeting). Real children are added by opening the node,
  or on its Library entry. With one place outside the Library, that row is
  the node: children typed under it go into the node ("Leads Weekly
  #meeting" typed on a day: the notes go into the meeting).
  - The first build kept the row where a node was written special: it drew
    as the node and took children into it, while the @-mention clones drew
    as pills. The user's answer: "as soon as it's in the library and in 2+
    other places, the first non-library placement should be exactly like any
    other. that means same bullet style, same behaviour."
- **D3. The Library entry leaves counts and lists.** Filing makes it
  automatically; the user never placed it. It leaves the reference badge,
  the References panel's "Cloned in", and the Shape criterion's "in more
  than one place".
- **D5. A clone made by an @-mention stays a clone** (user, 2026-09-27,
  after "I'm no longer able to create nodes by @-mention"). A node made or
  mentioned by @ lives in the Library: while one of its places outside the
  Library is a mention's clone, it keeps its Library entry, and that place is
  a clone even as the only one. A row where a node was typed as text is the
  node while it is its one place.
  - A row typed beside the node's own row and brought back to its link
    alone is no mention: it is the node's own place again, as before the
    typing, and so is an undo of the typing (2026-10-19, TASKS.md,
    Outliner: a clipping left a clone). The main process remembers, for the
    session, which wrappers `reifyPlacementToWrapper` made from a node's
    own place (`ownWrappers`), and `convertToClone` makes those an own
    placement; every other row holding a link alone is a mention's clone.
  - The cause, older than this plan: O7's filing let an untagged node's entry
    go once it was down to one place outside the Library. "+ Create" filed
    the new node, leaving the row turned the lone mention into its only
    place, the entry went, and the row became the node: a plain row that
    looked like typed text. A build from before this plan did the same.

## What follows from them

- **D4. One clone rule, for look and behaviour.** A placement is a clone
  when it is outside the Library and its node has two or more places
  outside the Library. A place is one of the node's placements, or one of a
  stand-in's (a row whose whole content is a link to it, such as the wrapper
  an indent under a clone makes), as the Library's filing counts them. Pins
  and trashed parents are no place. A mention's clone is a clone even as
  the only place (D5). A clone draws as a pill with a diamond
  bullet, and Tab, Shift+Enter or a multi-row indent under it makes a local
  wrapper first. Every other row draws as the node: a plain row, a round
  bullet, its text edited in place, children into the node.
  - A node never filed, such as a property definition or a day, keeps the
    older rule: only its reference placements are clones. A definition's
    Fields bindings are pills; its row under Properties takes children into
    the definition.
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
  reference), which the rule still reads for nodes never filed. Fixes the
  heading-swap bug filed the same morning, which came from the
  earliest-inserted rule.
- **Counts**: `referenceCount` leaves out a Library placement wherever it is
  computed (rows, search hits, References entries, the live count), in the
  same batched pass that adds mentions. The raw placement count is kept for
  structure and cleanup: whether an emptied row is trashed still sees every
  placement. On a row in
  the Library view, which is itself not counted, every counted place is an
  "other" place.
- **References**: "Cloned in" skips a parent that is the Library anchor.
- **Search**: Shape's "in more than one place" counts placements outside the
  Library.
- **Filing** (`library-filing.ts`): an untagged node down to one place
  outside the Library keeps its entry when that place is a reference (D5).
- **Clone rule**: `isClonePlacement` in `placements.ts`, the one place it is
  decided. Listing rows carry it as `isClone` (set in the pass that finishes
  their counts); a row keeps it live beside its counts, and the three indent
  gestures ask it before they move anything.

## Found while building

- **Undo put a clone back as the node's own row.** Deleting one rendering
  and undoing it made the placement again without its kind, so an
  @-mention clone came back as an own placement (Tab under it then went into
  the node). `deleteRendering` now returns the kind it removed, and the undo
  replays it. Under the revised rule the kind decides only for a node never
  filed, which is where the fix still matters.
- **Search results draw as the node.** A result row carries the node's
  Library entry when it has one, so under the rule it is the node: a plain
  row, children into the node.
- **A wrapper is still a place.** Reversed 2026-10-06
  ([`clones-pills-links.md`](./clones-pills-links.md), decision 2): a
  wrapper counts only while nothing is under it, and the Library's filing
  still counts it. As first built: an indent under a clone turns that place
  into a wrapper, a block of its own. Counting placements alone, the node's
  other row went back to being the node the moment the first child was
  typed. The rule counts stand-ins, as filing does.

## Out of scope

Pins (a placement under Favorites) still count in the reference badge; the
sidebar's pinned rows keep their own clone rule (R4).

## Tests

- **Unit**: the writer puts a filed node's full heading in the Library and a
  second pass changes nothing (the `elsa marchesi` shape); counts leave the
  Library out; Shape leaves it out.
- **Unit**: the clone rule, for a node in two places outside the Library
  (both clones, the Library entry the node), in one (the node), after a
  place became a wrapper (still a clone), and for a definition (its Fields
  binding a clone, its row under Properties the node); a node made by a lone
  @-mention keeps its Library entry and is a clone there, across a reload,
  and a mention's clone stays one when the typed row goes.
- **E2E**: a tagged node written in Home draws as a plain row with no badge,
  and a child typed under it goes into the node; once it is @-mentioned,
  both rows are pills with a diamond, and a child typed under either stays
  where it was typed; Backspace at the start of the node's only row doesn't
  swallow it; References lists no Library entry; a node made by a lone
  @-mention is a pill, written in full in the Library.

## Docs

SPEC (clones, the Library); the O7 plan gets a pointer to D1's reversal;
`TASKS.md` checks the critical item, the Library item and the heading-swap
bug.
