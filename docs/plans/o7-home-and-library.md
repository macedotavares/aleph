# O7 — Home, and a Library that files itself

Roadmap Part 3, Stage O7, as redefined with the user on 2026-09-26. The items
under "Next up" in `TASKS.md`.

**Status: shipped 2026-09-26.** The two bugs below shipped first, on their
own (`29f516a`). What the build added to the plan is under "Built" at the
end.

## The model (decided)

The Library stops being a place the user writes to and becomes a registry
the app keeps. It holds four kinds of node:

| Kind | In the Library while | Leaves when |
|---|---|---|
| Tagged | it carries a user tag | the tag goes (then the rules below apply) |
| Clone | untagged, in 2+ live places outside the Library | down to 1 outside place: the Library placement goes |
| Link target with no place | untagged, no place outside, something references it | (becomes an orphan when the last reference goes) |
| Orphan | untagged, no place outside, nothing references it (tagged or not since 2026-11-14) | the user deletes it or moves it to Home |

Deleting a node's last place outside the Library sends it to the trash, as
any delete does. Nothing moves to Home by itself. Revised 2026-11-14 (the
user's answer): a tag alone no longer keeps a node out of the Trash; only a
name does (a field value, a mention, a clipping), and then a toast says the
node stays in the Library, counting what names it, with Show and Delete
everywhere (`deleteDecision`, `useStaysInLibraryToast`). No manual writes to the
Library. **Home** is a new main section, first in the sidebar; the app still
opens on Today.

## Found while planning: two bugs to fix first

Both are live today, independent of O7, and O7 leans on both. They ship as
their own commit, before the stage.

1. **A clone under a deleted parent loses its content on save.** The
   serializer writes a clone's full heading at its earliest-inserted
   placement (`serialize-data.ts`, step 7), and it counts placements whose
   parent is in the trash. When that earliest placement sits under a trashed
   parent, the heading is written nowhere: the other places get link lines,
   and on reload the node comes back as a label with no children. It is also
   why day 25's body moved to the Library earlier (the Library comes first in
   the file, so its placements are inserted first). Fix: only placements the
   writer reaches count, and the earliest of those wins. Preferring the
   Library as well was tried and dropped: it moved every tagged person's
   heading in `ACME.org` out of "People" into the Library top level, a layout
   change nobody asked for. With the fix, `ACME.org` saves byte-identically.
   Consequence for Home: written first under Root, a node placed in Home and
   filed in the Library keeps its full heading in Home, where the user put it,
   and the Library holds the link line.
   **Reversed 2026-09-27** ([`library-home-clones.md`](./library-home-clones.md),
   D1): the Library entry is a filed node's home, so its full heading is
   written there and every other place is a link line. The earliest-inserted
   rule also swapped headings on a second load (the `elsa marchesi` bug).
2. **A block that a saved search targets loses its identity on reload.**
   Search queries (a relation's target, a node clause's value) are not read
   when deciding which blocks keep an `:ID:`. A plain block used as a target
   gets a fresh id on load, and the clause finds nothing. Fix: query targets
   count as links.

## Design

### Home

A new anchor, `HOME_BLOCK_ID = …008`, written as Root's first child, and
first in the sidebar (Material Symbols `home`). An existing workspace gains
it on load; a fresh one is written with it. Its plumbing is the anchors':
shared constants and `ANCHOR_BLOCK_IDS`, the org anchor list, seeding, the
navigation `Section`, the sidebar and section routing, the breadcrumb label
maps (four copies today; merged into one shared map), protected ids, the
pickers (Move to… offers Home, and no longer the Library), graph and search
exclusions.

### The filing rule, in one place

A main-process module, `services/library-filing.ts`, modelled on
`properties-anchor.ts`:

- **Counting.** A node's places outside the Library are its placements under
  a live parent (not trashed, reachable from Root), excluding the Library
  and Favorites (a pin is a bookmark). A wrapper (a row that is only a link
  to X and holds children of its own) counts as a place of X. *References*
  are content links, property values and saved-search targets.
- **`reconcileLibraryFiling(ctx, blockId)`** applies the table above: add or
  remove the Library placement. It never trashes and never moves to Home.
- **Triggers**: placement create / remove / clone / wrapper / trash /
  restore, tag add / remove, tag deletion (every carrier), and an edit that
  changes a sole-link target. Replay of undo goes through the same services,
  so the rule re-runs and the state comes back.
- **`reconcileAllLibraryFiling(db)`**, a load repair pass, applies it to
  the whole workspace and replaces step 9's tag backfill.
- **Orphan is computed, never stored**: untagged, in the Library, no place
  outside, no reference. No column, no org encoding; it cannot drift.
  Revised 2026-11-14 (the user's answer): tagged or not, in the Library, no
  place outside, nothing naming it. A field value or a mention is a place a
  node stands, so a named entry is no orphan; a tag no longer keeps one
  unmarked. The chip's tooltip reads "Nothing names this, and it has no
  place outside the Library."

### No manual writes to the Library

Enforced in the main process (create, move and placement services refuse a
user write into or out of the Library; the filing module writes directly),
with the affordances hidden in the renderer:

- The Library root has no `+` row. Tab, Shift+Tab, drag and Move to… cannot
  land a row at its top level, or take one out of it; Move to… offers Home
  as a destination. Cmd+Shift+↑/↓ still reorders.
- Enter on a top-level Library row does nothing (Q2); hoist the node to add
  under it. A multi-line paste there joins into the row's text; Enter in its
  note does nothing.
- Inside a Library node, everything works as anywhere else: its children
  are the node's.
- A node created from an @-mention is a link target with no place: filed in
  the Library by the rule (as it is today, through the module).

### Deleting

A `deleteRendering` service decides it once, in the main process: another
place remains → detach this one (the rule may remove the Library entry); the
last place outside the Library → trash the node, unless a property value
still uses it (then it lives on as that value, as today). The renderer
records exactly the one command that ran. Deleting a top-level Library row:
Q1.

### Orphans: marker and filter (approved 2026-09-26)

- **Marker: a trailing "Orphan" chip** on the row, the chip the type
  mismatch already uses (`row-inline-chip`), so no new primitive. Its
  tooltip says why: "Nothing links here, and it has no place outside the
  Library." The row's text stays at full strength, so it reads as content
  that needs a decision.
- **Filter: a segmented control under the Library title**, "All · Orphans
  (N)", the `SegmentedControl` the Tags / Properties switcher used.
  "Orphans" lists only them, flat, each still a full row with its menu (Delete, Move to… Home).

## Questions

- **Q1. Deleting a top-level Library row** of a node that also lives
  elsewhere (a clone, or a tagged node placed somewhere). **Decided in
  part (user, 2026-09-26):** the node is deleted, after a warning that says
  in how many places it appears, and what it leaves behind is plain text: each
  other place becomes an ordinary row holding the node's text, and each
  mention keeps its label as plain text. No link, no pill. Each of those
  rows gets its own copy of the node's children, the whole subtree,
  independent from then on (user, 2026-09-26).
  **Revised 2026-11-14 (user):** two ways, the wipe first. Delete
  everywhere, the dialog's main button (Enter): the node goes to the Trash
  with its rows, every other place of it is taken out, and each row that
  stood for it goes to the Trash with its rows. Keep plain copies, beside
  it, is the way above. Both ways a mention and a field value keep its name
  as plain text (`library-dissolve.ts`, `useLibraryDissolve.tsx`).
- **Q2. Enter at the end of a top-level Library row. Decided (user,
  2026-09-26): nothing happens.** To add under a Library node, hoist it. A
  multi-line paste there joins its lines into the row's text, and Enter in
  its note does nothing either.

Defaults, unless the user says otherwise: a wrapper counts as a place of its
target; a pin does not; a property value is a reference (so a node used as
one is never an orphan), and keeps its node alive when its last place is
deleted.

## Migration

Existing workspaces change once, on load: untagged Library nodes with one
place outside lose their Library entry (their body moves to that place in
the file); untagged Library-only nodes stay, as link targets or orphans.
`ACME.org` today: 313 Library children, 80 tagged, 147 link lines, 86
untagged headings. The user does not need it preserved; a backup is taken
before the first launch on real data anyway.

## Tests

- Unit: the two bug fixes (a clone under a trashed parent keeps its body;
  a search target keeps its id), the filing table (each row and each
  trigger), the load pass on a legacy file, `deleteRendering`, undo of each
  trigger.
- E2E, new `home-and-library.spec.ts`: Home first in the sidebar, the app on
  Today; no `+` in the Library; a second place files a node, deleting one
  un-files it, undo files it again; an orphan shows its chip and the filter
  finds it; Move to… Home takes it out.
- E2E migration: the fixtures that write untagged rows under `** Library`
  (`block-notes`, `search-node-title`, `selection`, `move-to`, `title-row`,
  `property-value-pills`, `clone-of-clone`, `focus-ring`, `link-label`,
  `search-criteria`, `search-tag-clause`) move them to `** Home`. The
  `CLONE_ROW` fixture places its clone twice outside the Library.

## Docs

SPEC §3.2 (anchors), §6.2 (Library), a new Home section, §7.2–7.3
(promotion, demotion), §10.2 / §11.10 (mention-create); CLAUDE.md's anchor
list; `design-system.md` (Move to… destinations; the orphan chip);
`pickCanonicalPlacement`'s comment.

## Built (2026-09-26)

Beyond the plan, decided while building:

- **A stand-in alone does not let the entry go.** A row whose whole content
  is a link to X counts as a place of X. When that row is X's only place,
  the Library entry stays: without it X has no placement of its own, and
  the file has nowhere to write it. Only X's own placement lets the entry go.
- **Undo of a move out of the Library** is the one move into it the main
  process allows (`restoringLibrary`, set by history replay). A tagged node
  or a clone moved out was filed again by the rule; putting the row back
  drops that second entry.
- **Deleting a Library row repoints the placement rows** at the copies in
  place of deleting them, so undo points them back and the file comes back
  byte for byte (tested). A child the copies shared loses the places they
  gave it on undo.
- **Merges stop at the Library's top level too.** Backspace at the start of
  a top-level Library row, or Delete at the end of the row above one, would
  have deleted a Library node without the warning.
- **An emptied top-level Library row** goes on blur or Backspace only when
  it is an orphan; anything else there is used somewhere.
- **Shift+Enter on a top-level Library row** still makes a first child: the
  children are the node's, as inside any Library node.
- **A marquee delete of Library rows** asks once, with the counts summed.
- **`convertToClone` lost its `libraryPosition` parameter**, end to end:
  the filing module places Library entries now.
- **Cost.** Opening the Library computes the orphans over every Library row
  (a few queries each). Fine at hundreds of rows; revisit with the
  virtualization item if the Library grows to thousands.
