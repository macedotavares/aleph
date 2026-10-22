# TV1 — The Trash view, and the sidebar's folded group

From `TASKS.md`: Org file & data integrity, "A Trash view" (filed
2026-10-05), and Sidebar, a new place for the Tags and Properties section
and the Library (filed 2026-10-07), with your answers of 2026-10-08 and
09. One stage: the two share the sidebar's bottom.

**Status: planned and shipped 2026-10-09, overnight** (As built, below).

## Your answers

- A Trash view: restore, delete permanently, empty the trash. An empty
  node (no text, no links, no field values) bypasses it, and exact
  duplicates from the same place are merged (2026-10-05).
- The trash outlives a rebuilt index by reading each trashed block back
  from history (H1); the trash list keeps ids and times, and nothing new is
  stored (2026-10-08).
- It lives at the bottom of the sidebar, with the Library and the Tags and
  Properties section, and a trashed block stays until you empty the trash
  or delete it for good (2026-10-08).
- The Library, the Tags and Properties section and the Trash are folded
  behind a disclosure icon button at the bottom of the sidebar; the
  profile menu keeps Settings alone (2026-10-09).
- Cmd+4 and Cmd+5 still open the Library and the Tags and Properties
  section straight away, folded or not (2026-10-09).

## What the code does today

A trashed block is a row in `trash`; the file leaves it out within a
second. The session keeps its rows for undo, and the next open drops them
(`compactUnwritten`), keeping the trash row: ids and times. So after a
relaunch the trash knows what was trashed, and nothing of what it held.

## The design

*Since EA4 (2026-10-22, `docs/plans/ea4-trash-from-the-index.md`) the index
keeps a trashed block's rows across opens and `.aleph/trash.org` holds them,
so nothing is read back from history; the rest of this design stands.*

**Reading a trashed block back.** When the Trash view lists, every trash
row whose block the index no longer holds is read back from history: the
newest version of the file that holds its `:ID:` (the versions that name
it, newest first, `versionsOf`), loaded as H2 loads a version, and the
block's rows and everything under it copied into the index, still in the
trash. Nothing new is stored: the next open drops them again, and the
next listing reads them back. A block no version holds, or one with no
place left, is left out of the list: nothing of it can be shown, so there
is nothing to decide; its row stays, and Empty trash takes it (review,
2026-10-09).

**The view** is a section, Trash, at the sidebar's bottom. Each trashed
block is a row, drawn by `OutlineItem` as any row is (rule §10), its
rows under it, folded, opening read-only to show what you are deleting
(review, 2026-10-09); above each, where it was (the path), and at its
right when it went, in the caption style. A row takes no edits: it is the
trash's, and so are the rows under it. Its actions, at the right and on
its menu: Restore, and Delete for good. Empty trash, at the top, asks
first.

- **Restore** takes the block out of the trash where it was: under the
  parent it had, at its place, as undo does. A parent gone since files it
  in the Library, as any orphan is. One undo step.
- **Delete for good** drops the block and everything only it held from
  the index and the trash list; history keeps every version. Not undoable.
  It asks first. "Only it held" is decided from the top down: a node with
  a place outside what is being dropped lives on, and so does everything
  under it, whatever the trashed block reached through it. Until
  2026-10-15 a row's only place being under such a node counted it as the
  trashed block's: a trashed row that held a place of twelve Library nodes,
  read back from history with it, took every row under those nodes with it
  at Empty trash (TASKS.md, Org file & data integrity; `trash-view.test.ts`).
- **An empty node** (no text, no links, no field values, no children) is
  not listed, and Empty trash takes it with the rest.
- **Duplicates**: trashed blocks with the same text from the same place,
  with nothing under them, show as one row with a count; Restore brings
  back the newest, Delete for good takes them all.

**The sidebar.** At its bottom, a disclosure icon button, a chevron with
the three names folded behind it; open, the Library, the Tags and
Properties section and the Trash as the sidebar's own rows, with their
icons. Whether it is open is remembered (view state, this machine). The
profile menu holds Settings alone. Cmd+4 and Cmd+5 open the Library and
the Tags and Properties section, folded or not; the palette offers Trash
under Go to. Since 2026-10-14 Tags and Properties are two sections, so the
group holds four rows, and Cmd+5 opens Tags and Cmd+6 Properties.

## Tests

- The service: listing with rows held and with rows read back from a
  version; restore; delete for good; empty; an empty node left out;
  duplicates merged.
- e2e: the folded group, Cmd+4 and Cmd+5, the profile menu; a trashed row
  listed, restored, deleted for good; a relaunch, then the trashed row read
  back from history.

## As built (2026-10-09)

- `electron/main/services/trash-view.ts`: `listTrashEntries` revives each
  trashed block the index no longer holds from the newest version that
  names it (`versionsOf`, then a scratch index of that version,
  `VersionIndexes.scratchDb`), copying its rows and everything under it
  into the index, still trashed; `deleteForGood` and `emptyTrash` drop the
  rows only those blocks held (`compactUnwritten`) and their trash rows.
- The open's step 7 kept the trash list equal to the index by dropping a
  trash row whose block was gone. That was the trash forgetting at each
  open; it keeps them now, and `kept-index.test.ts` compares the trash rows
  whose block exists.
- Restore is the trash's own restore (`restoreBlock`), recorded as one undo
  step (`restoreFromTrash`, undone by trashing again).
- `listTrash`, which nothing called, is gone with its IPC.
- The view is a section (`TrashView.tsx`) whose rows sit in an outline's
  providers (`OutlinerShell`, in memory, children folded).
- The sidebar's folded group is `SidebarFolded` in `App.tsx`; it shows
  while one of its sections is in view, so the lit row shows where you are.
- Migration v44 (found by the full e2e run the same night): the trash list
  loses its foreign key to `blocks`, since it now keeps ids the index no
  longer holds, and an undo of a history restore writes one back with
  foreign keys on. A history restore of such a block takes it out of the
  trash (`restoreVersion`).
- Tests: `history/trash-view.test.ts`, `e2e/trash-view.spec.ts`,
  `e2e/home-and-library.spec.ts`, the profile menu's unit tests.

## Review fixes (2026-10-09)

- R3, the unreadable entries: a field's own value block, trashed when its
  value went, has no heading in any version (the file keeps it as a value
  line), so each one listed as "A block no version of the file holds any
  more". `listTrashEntries` leaves out every row with no block or no place
  to show; `TrashEntry.entry` is never null now, and the view's lost
  branch is gone. Empty trash still drops those rows.
- R3, the actions: Restore and Delete for good, with when it went before
  them, sit at the right of the row's first line. The trash row doesn't
  wrap (`.trash-entry .outline-item-row`); its text cell shrinks and wraps
  inside itself, where every row's text keeps two thirds of the row.
- R3, the path: an entry's path starts at the bullet column's edge
  (`.references-entry.trash-entry .crumbs--compact`). A References entry's
  path keeps lining up with the row's text, as its rule says.
- R3, opening an entry: trashing cascades to the subtree, and
  `getChildren` left every trashed block out, so an entry's rows never
  listed ("1 row under it" counted placements); the entry's `belowSlots`
  was `[]` besides. `getChildren` lists a trashed parent's rows, trashed
  or not (under a trashed block, a block is that block's), and the entry
  takes the `children` slot. The rows are read-only through the shell's
  new `readOnly` mode (`OutlinerShell`, `OutlinerContext`): every row
  draws as a listing's, its editor not editable, no menu unless the
  surface gives it one (the entry's Restore and Delete for good), and
  `lib/freeze-outline.ts`, H2's listeners moved out of `HistoryContext`,
  stops what gets past the rows. The entry's own text is its editor,
  read-only, in place of a span. The "rows under it" count is gone, and
  so is `TrashEntry.children`.

## Third look (2026-10-09)

- The progress line. Measured on a copy of your trash (62 rows, 61 with
  no block in the index after a relaunch, a 70-version history, a 700 KB
  file): the batched read took 2.3 s, and the view showed nothing until it
  was done, which read as an empty trash. 1.7 s of it built a scratch
  index of the whole file for each of the 15 blocks read back, though
  they came from 6 versions, and 0.4 s asked git the same parents 62
  times. `reviveTrashed` now groups the blocks by the version that holds
  them and indexes each version once, with each version's parent read
  once: 0.96 s, 0.7 s of it the 6 indexes. Still a second, so the view
  says so in the empty state's place (`.trash-reading`, Empty's dress):
  "Reading the trash…", then "Reading N of M back from history…" as each
  block comes back or proves lost, from `aleph:trash-progress`
  (`main/ipc/trash-progress.ts`, sent to every window as the graph's
  changes are; the registry hands `listTrashEntries` the notifier) through
  the preload, `lib/ipc.ts` and the data service's `onTrashProgress`
  (`TrashProgress` in shared). The empty words wait for the list. The
  filing's first step, the rows the index holds listed at once, is not
  built: after a relaunch the index holds almost none of them (1 of 62
  here), so that step would show one row for a second.
  `history/trash-view.test.ts` holds the counts; `e2e/trash-view.spec.ts`
  watches the line show and the empty words not.
