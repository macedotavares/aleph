# EA4 — The Trash from the index

The efficiency refactor's second stage
([`efficiency-refactor.md`](./efficiency-refactor.md), EA4), taking E4 of
the ledger ([`docs/efficiency-audit.md`](../efficiency-audit.md)): opening
the Trash reads every past version back from History, 6.9 / 23 / 32 / 69 s
at 6k / 25k / 50k / 100k with showoff's History, and a heap of 1.6 GB at
100k. Planned 2026-10-22.

**Decided**: the trashed rows live in `.aleph/trash.org` (question 1 of the
refactor plan, your answer of 2026-10-22). The Trash lists from the index
whole; its window comes with EA10's, and paging is acceptable there, the
Trash above all (your answer of 2026-10-22).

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
  current as the org file's links are.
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
- **Showoff's `trash.json`** is converted once by a script in the
  scratchpad (the rule against product code for dev-stage files): it reads
  each trashed block from History as TV1 did, writes `trash.org`, checks
  that a load of the two files renders them back unchanged, and removes
  `trash.json`. It runs with your go-ahead, before the new build opens
  showoff. A workspace that isn't converted keeps its trash in History
  alone: the friend's, unless they run it.

## Tests

- `packages/org`: the trash keys read back; an entry grafted after its row,
  first, last when its row is gone, into the Library with no parent; extra
  places as placement lines, by reference; an entry the org file holds again
  dropped.
- `org-sync/trash-file.test.ts`: a render of the trash loads back and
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

- A field or tag restored from the Trash after a relaunch comes back with
  its own settings; the bindings and the fields that used it stay as the
  rebuild left them (ad hoc), as today. In the session, undo and Restore
  bring them back whole.
- Two Macs with the trash open at once: the trash file is the last
  writer's, joined at each open by this Mac's newer entries. EA13's document
  replaces it.
- The trash file is rewritten whole when it changes, as the org file is
  until EA12.
