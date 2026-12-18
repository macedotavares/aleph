# EA4 — The Trash from the index

The efficiency refactor's second stage
([`efficiency-refactor.md`](./efficiency-refactor.md), EA4), taking E4 of
the ledger ([`docs/efficiency-audit.md`](../efficiency-audit.md)): opening
the Trash reads every past version back from History, 6.9 / 23 / 32 / 69 s
at 6k / 25k / 50k / 100k with evalspace's History, and a heap of 1.6 GB at
100k. Planned 2026-10-22.

**Decided**: the trashed rows live in `.aleph/trash.org` (question 1 of the
refactor plan, your answer of 2026-10-22). The Trash lists from the index
whole; its window comes with EA10's, and paging is acceptable there, the
Trash above all (your answer of 2026-10-22). The trash holds every row
under a trashed block, each naming the entry it went with (your answer of
2026-10-22, the thorough option: [The rows a trashed block holds](#the-rows-a-trashed-block-holds)).

## What changes

Today a trashed block's rows stay for the session, the next open drops them
(`compactUnwritten`), and the Trash reads each back from the newest version
of the file that holds it (TV1). The trash list itself, ids and times, is
`.aleph/trash.json` (V2).

From EA4 a trashed block keeps its rows in the index across opens, and
`.aleph/trash.org` holds them as Org: the file a rebuild loads beside the
org file, so the index stays what a load of the folder builds. The Trash
lists from the index with no read of History. `trash.json` goes.

## The file

Each entry of the Trash is a top-level heading, newest first, written as
the org file would write the block where it stood: its drawer, its note,
its rows under it. A trashed tag is written as a tag (its colour, what it
extends, its task setting), a trashed field as a definition (its type and
options). Two keys of the trash's own close its drawer:

```org
* Lunch with [[id:fd…05][Ana]]  :meeting:
:PROPERTIES:
:ID: 0b7c…
:CREATED: [2026-10-20 Mon 10:14]
:UPDATED: [2026-10-21 Tue 09:02]
:TRASHED: [2026-10-22 Thu 14:31]
:TRASHED_FROM: [[id:…0008][Home]] after [[id:fd…04][Ana]]
:TRASHED_FROM+: [[id:…0006][Library]]
:END:
** what was said
```

- `:TRASHED:` is when it went, to the minute, as Org writes a time. The
  index keeps the millisecond for the session; a rebuild has the minute, as
  it has for `:CREATED:`.
- `:TRASHED_FROM:` is each place it held, its home first: the parent, and
  the row before it there, or none when it was first. A place held by
  reference ends with `reference`. The labels are the blocks' text, kept
  current as the org file's links are. Since 2026-11-15 the places follow
  the canonical order (`CANONICAL_ORDER` in `services/placements.ts`), so a
  tagged row's Library place comes first, where the org file writes its
  heading, and the example above would list the Library first. In the order
  they were made, a row typed on a page and tagged there listed the page
  first, and a load, which makes the Library's place first, swapped the two.
  The first place carries no `reference`: a load puts the heading there as
  the block's own place, as the org file writes a block whose only place is
  a reference (a wrapper under a clone), so the mark came back without it.
- Inside an entry, a row that lives elsewhere too (a clone, a tagged row the
  Library files) is a placement line, as in the org file; a block trashed on
  its own inside an entry keeps its own `:TRASHED:`.
- A trashed block with nothing to show is not written, and the next open
  drops it: one with no place left (a field's own value), and an empty row
  (no text, nothing under it, no values, no tags), which the Trash never
  listed.

Hidden as `.trash` is in Obsidian: Emacs's id search and a search of the
notes leave the deleted rows out, and Emacs opens the file on purpose.
History doesn't track it: it holds each row's versions from before.

## The load

`loadWorkspace(db, content, { trash })` reads the two files as one outline.
Each entry goes back under the parent its first place names, after the row
it names; its other places become placement lines there. Then the load's
passes run as for any file, the entries in the trash (their `:TRASHED:`
times seeded first, so every pass sees them trashed). A place whose row
before it is gone goes last under its parent; an entry with no parent left
goes to the Library, as Restore files an orphan. An entry whose id the org
file holds again (put back in Emacs) is dropped: the org file wins, as it
does over the trash today.

What a load never keeps is a reference to a field or tag in the trash: the
writer leaves those out of both files (a field's key falls back to its name,
a hidden mark or a view's field goes, a tag's `:EXTENDS:` or task setting
leaves it out), so a load reads them as ad hoc or gone. So:

- the load reads field keys against the live definitions only, and a Fields
  binding to a trashed definition binds nothing;
- an open whose index holds such a reference (a definition or a tag deleted
  in the session) rebuilds, once, as today's open rebuilds after one
  (`needsRebuild`).

The load's passes that untrash (a heading that came back, a value pointing
at a trashed block) leave the entries alone, and so does the open that
keeps the index.

## The open

The index records the trash file's hash as it records the org file's
(`aleph_file_state`, V2). Per open:

- **As recorded**: a kept index stands. Its trash rows the file doesn't
  hold go, with their rows: the blocks with nothing to show.
- **Changed since, or never recorded** (another Mac, a moved folder, the
  backlog's script, a hand edit): the index is rebuilt from the two files,
  the trash file's entries joined by this Mac's own entries newer than its
  record, rendered from the old index: the rule V2 keeps for `trash.json`.
- **Missing**: the index stands, and the file is written.
- **Unreadable**: the index stands, the failure is logged, and the next
  write replaces it.

A rebuild ends by writing the trash file from the new index when it
differs, as it writes the org file.

## The session

After each save, the trash file is written when a write touched what it
holds: an entry's rows, a row in or out of the trash, a place's parent or
neighbour, a link's target, a definition or a tag. The writer's triggers
already record those ids (P2); the trash keeps the set its last render
read. A trash file changed outside Aleph is never written over: the next
open or reload joins it. A reload (LR1) takes the trash file with the org
file, the session's pending trash included.

## The rows a trashed block holds

Asked on 2026-10-22, once the build showed it. A trashed block's rows that
aren't trashed themselves were left out of the outline and of search, and
still counted elsewhere: a meeting's notes trashed, a row under them
mentioning Ana kept its place in Ana's References, her reference count,
inverse relations and the Graph. Until EA4 the next open dropped such rows;
from EA4 they stay until the trash is emptied. Your answer: the most
thorough option.

- **Held rows.** Every row that hangs only under a trashed block (an entry)
  has a trash row of its own naming that entry (`trash.root_id`, migration
  v12), its time the entry's. So every statement that leaves the trash out
  (about 200) leaves them out too, with nothing changed in any of them. A
  row with a place outside the trash lives on, and so does what hangs under
  it.
- **Derived.** `settleTrashHeld` brings the held rows to what the entries
  hold, walked down by placements, a row no live block reaches: after a
  trash, a restore, a delete for good and a tag's delete; in the session
  after any write that adds or takes an entry or a place touching the trash
  (temporary triggers, `TrashHeldWatch`); at every open; and in the load,
  before its passes and after them.
- **Deleting a tag** trashes the tag block, and its `Fields` and `Template`
  are held with it. A field its `Fields` binds lives under Properties and
  stays: the bug of the same evening ends here.
- **The Trash** lists entries alone; a held row shows under its entry.
  Restore brings the entry back, and its held rows with it.
- **The trash file** is unchanged: entries and blocks trashed on their own
  carry `:TRASHED:`, held rows are the rows under them, and a load settles
  them as the session does.

## The Trash view

`listTrashEntries` lists from the index: the same entries the file writes,
newest first, with where each was and when it went, duplicates from one
place as one, read with a fixed number of statements per entry.
`reviveTrashed`, `copyTrashedSubtree`, `lostIds`, the scratch index of a
version, the progress line ("Reading N of M back from history…") and its
channel go. Restore, Delete for good and Empty trash work on the index, and
the next save writes the file.

**States and motion**: the view's list shows when it is read, as before;
the reading line goes, since the list takes a few milliseconds. No motion
changes.

## Outside Aleph

- `scripts/backlog.ts` loads the two files, makes its ops, writes both, and
  refuses a trash file that changed while it ran or that a load would
  rewrite.
- **Evalspace's `trash.json`** needs no script. A new build's first open is a
  rebuild, and a rebuild with no trash file loads the trash rendered from
  the index it kept, which still holds every block trashed in the session
  before (compaction comes at an open). Evalspace's 15 entries all went
  tonight, in the session the new build follows: simulated on a copy of its
  index and folder, the first open kept 10 of them, the 5 dropped having no
  place left. A workspace whose trash went in an earlier session keeps those
  rows in History alone: the friend's, if they had one.

## Tests

- `packages/org`: the trash keys read back; an entry grafted after its row,
  first, last when its row is gone, into the Library with no parent; extra
  places as placement lines, by reference; an entry the org file holds again
  dropped.
- `org-sync/trash-render.test.ts`: a render of the trash loads back and
  renders the same text: rows with children, tags and fields; a clone and a
  tagged row; a tag and a definition; two trashed neighbours; a block
  trashed inside another.
- `org-sync/kept-index.test.ts`: the trash compared whole, its rows and the
  trash file's text, both opens reading one folder; a relaunch after a
  delete, twice; a deleted tag and a deleted field rebuild once, then keep.
- `services/trash-view.test.ts` (from `history/`): listed after a relaunch
  with no History; a fresh index beside the folder lists, restores, empties;
  Delete for good, an empty row, duplicates, widths.
- e2e `trash-view.spec.ts`: after a relaunch the row lists at once, with no
  reading line; with the app's data gone, the folder's trash file lists it.
- **The probe**: opening the Trash on the grown workspaces with History runs
  no git command and a number of statements independent of History's
  length, at 6k, 25k and 50k (100k by hand), and the same after a new build.

## Limits

- A value's own block with rows under it (FD5), on a trashed row, isn't held:
  the walk follows placements. Its rows count as before until the trash is
  emptied.

- A field restored from the Trash after a relaunch comes back with its own
  declaration and its bindings to the live tags; the rows that hold values
  in it bind to it again at the next full load (File › Rebuild Index), as
  today. In the session, undo and Restore bring them back whole.
- Two Macs with the trash open at once: the trash file is the last
  writer's, joined at each open by this Mac's newer entries. EA13's document
  replaces it.
- The trash file is rewritten whole when it changes, as the org file is
  until EA12.

## As built (2026-10-22 and 23)

- **`packages/org`**: `:TRASHED:` and `:TRASHED_FROM:` are reserved keys,
  read into `OrgBlock.trashedAt` and `trashedFrom`; `formatTrashPlace` and
  `parseTrashPlace` write and read a place; `graftTrash` puts each entry
  back in the parsed org file, after its row, by a merge per parent of the
  org file's children and the entries naming their row before, so two
  trashed neighbours keep their order whichever the file lists first;
  `serializeTrash` writes the entries, each heading's renderer closing its
  drawer with the trash's lines.
- **The render** (`org-sync/trash-render.ts`): `trashShown` and
  `trashEntries`, which the view lists by too; `renderTrash` walks each
  entry's rows, a block the org file writes (from the save's `written`) or
  one written earlier in the trash as a placement line, and reads their
  data through `SerializeModel.loadScope`, the model's read of a set of
  blocks with trashed rows included and each value's count read across the
  index. A trashed definition or tag is an entry of its own, written by
  `renderDefinition` or `renderTag`. `RenderedTrash.reads` names what it
  read, for the session to render again when a write reaches it.
- **The load** takes `trash`: the trash seeded first, oldest first (two
  that went in the same minute list in the file's order); pass 1 leaves the
  trash file's blocks in the trash; pass 6, which untrashed what a value
  pointed at, goes, as compaction and pass 5 settle a value's block now;
  field keys, `:REQUIRED:` and tag names resolve against live definitions
  and tags; a binding to a trashed definition, or in a trashed tag, binds
  nothing.
- **The open**: the kept path needs the trash file as recorded
  (`trashFileStands`) and no reference into the trash
  (`namesTrashedSchema`), and writes a missing or unreadable trash file
  again from the index; a rebuild loads `trashToLoad`'s text, the folder's,
  its join with the old index's newer entries (`joinTrash`), or the old
  index's own; `writeWorkspaceFiles` writes the trash file, then the org
  file, then records both, the blocks neither holds in `org_unwritten`
  (`unwrittenBeside`). Compaction drops their trash rows first.
- **The session**: `TrashFile` renders after each save when the writer's
  change set (`OrgWriter.render().touched`, a copy's read included) reaches
  what the last render read, a block entered or left the trash, or a
  definition or tag changed; it writes before the org file, never over a
  file changed outside since its record; the idle check renders it afresh
  and writes it when it lagged. A reload takes the session's trash when a
  save was waiting, joined to another writer's file.
- **The view**: `listTrashEntries` lists from the index; the reading line,
  `TrashProgress`, `aleph:trash-progress`, `reviveTrashed`,
  `copyTrashedSubtree`, `lostIds` and `VersionIndexes.scratchDb` are gone.
- **Found on the way**: deleting a tag put in the trash the fields its
  `Fields` bind, since the delete walked every placement under the tag and a
  binding is a placement of the definition itself; that evening's delete of
  `taginventada` trashed `assunto` (bound by four other tags) and `cidade`,
  likely your Inbox item of the same evening ("Deleting a tag promises that
  fields will be kept…"). The held rows end it: the delete trashes the tag
  block alone. A restore binds a field to live tags alone
  (`reconcileTagFields` leaves a trashed tag's Fields alone).
- **Held rows** (the section above): `services/trash-held.ts`,
  `settleTrashHeld` and `TrashHeldWatch`; `trash.root_id`, migration v12;
  `liveAmong(…, 'entries')`, the trash's entries alone counted, for the
  settle; `trashShown` reads entries alone.
- **Tests**: `packages/org/src/trash.test.ts`;
  `org-sync/trash-render.test.ts`; `org-sync/kept-index.test.ts`, the trash
  file's text and the listing compared, five new cases;
  `services/trash-view.test.ts` (from `history/`); `workspace-trash.test.ts`;
  `open-workspace.test.ts`, the trash file's rules; `e2e/trash-view.spec.ts`;
  `services/trash-view.test.ts`, a row the trash holds out of References and
  the reference count across a relaunch, and a tag's delete leaving its
  fields, a row that carried the tag keeping its value.
- **Found measuring** (4e72c0fe): the row before an entry's place was read
  from every row under its parent, and a tagged row's place is in the
  Library, which holds every tagged row; it reads back sixteen rows at a
  time, by the parent's position index (`trash-render.test.ts`, past forty
  empty trashed rows).
- **Measured** at 6k, 25k, 50k and 100k, the same 13 rows in each
  trash: opening the Trash takes 0.35 / 0.34 / 0.34 / 0.50 s, where it took
  6.9 / 23 / 31.7 / 69 s, in 706 / 693 / 693 / 699 statements, where it ran
  0.87 / 1.9 / 3.7 / 7.4 million, and no git command, where it ran 22 to
  46. The main process's heap ends it at 352 MB at 100k, where it reached
  1.6 GB. The e2e suite passes, 697 of 697 (3cd10e2d). The numbers are in
  the ledger, under E4.
