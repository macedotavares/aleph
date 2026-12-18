# EA12 — The folder of org files

The efficiency refactor's twelfth stage, after EA11
([`efficiency-refactor.md`](./efficiency-refactor.md), EA12). It takes E7,
every save rewrites the whole org file, the idle check (a full render at
every quiet stretch, 1.3 s at 100k, E1), History per file, and the answers
to the refactor's questions 6 (keep Org) and 7 (the drawer trimmed). Size
XL; the plan splits it once the layout is settled: the writer and the open,
History, then what reads the folder.

**Status: begun 2026-10-28.** Decide first answered the same day, after
the measurements: **by month** (The choice). The build is planned in four
parts (The build); its two questions were answered the same day, as
recommended (Decide first, the build, at the end): the Library keeps its
pages in creation order, and a file per node holds each node's own lines.
**EA12a shipped 2026-10-29**: built on the branch `ea12a` from 2026-10-28,
merged into main on 2026-10-29 with evalspace's conversion (Built, below).
**EA12b built 2026-10-29** (9d8d1455, de78af72; Built (EA12b), below),
its two questions answered the same day as recommended. **EA12c built
2026-11-04** (a4a4c624, 4b3fe699, 4db2df20; Built (EA12c), below), and shipped the
same day with evalspace's conversion. **EA12d shipped 2026-11-04** (Built
(EA12d), below), with evalspace's History converted at your word the same
day, which ends EA12.

## Built (EA12a, 2026-10-28 and 29)

Merged into main on 2026-10-29, the day evalspace converted to the folder.

- **The layout** (`@aleph/org`'s `folder.ts`): `serializeFolder` cuts the
  writer's walk into the files, `joinFolder` puts them back into the one
  text a load reads, and `splitText` cuts one text into the files (the e2e
  harness, the tests, the conversion). A copy of evalspace loads back into
  what writes the same 28 files.
- **The writer, the open, the reload and History by file.** A save writes
  only the files whose text changed, through app data and a rename, several
  behind a list an open finishes. Each file's record holds its git blob id,
  size and time (`org_files`); an unchanged folder opens with no file read.
  History commits HEAD's tree with the changed files' blobs and reads
  `Blocks:` and `Pages:` per file. The workspace is a folder holding
  `home.org`; the lock and the index are keyed by the folder.
- **The backlog script** reads and writes the folder; `--org <file>` is
  `--workspace <folder>`.
- **The conversion** (`pnpm convert-to-folder`, a dry run unless `--apply`;
  run on evalspace 2026-10-29, then taken out of the repo the same day, since
  the app has no path for a workspace of one file).
  Its dry run on evalspace: 28 files, and History's 1,379 versions each keep
  every line. With `--apply` it refuses while an Aleph holds the
  workspace's lock (this build's, by the folder, or main's, by the file),
  and holds both to the end; an Aleph with another workspace open is no
  matter (2026-10-29).
- **The reload by file** (2026-10-29, `reloadByFiles` in
  `org-sync/reload.ts`). It reads the changed files and the files of the
  nodes above them (`library.org`, `calendar.org`, a year's file), joined;
  what the other files hold is the index's, read by `IndexFiles`
  (`org-sync/file-scope.ts`): the file a block's heading is in, and the file
  each of its places is written in. Where the comparison needs a file it
  didn't read, it rolls back, names the files, and runs again with them:
  a heading the read gained that another file holds (a paste with ids); a
  trash entry with a place, or the row it goes after, in another file; a
  block placed again with its other places in other files and no Library
  place; a stub's label read from another file. A field renamed, or a list
  spanning files (Root's, the Library's, the Calendar's, a year's) written
  whole, reads every file, as does a seventh ask. A value's heading under a
  first holder in another file is kept (FD5). With an unsaved edit, the
  merge runs over the files read, `ours` from the writer's own render.
- **The idle check by file** (2026-10-29, `renderFiles` in
  `org-sync/file-scope.ts`). It renders the files the saves and reloads
  wrote since it last ran, each alone from the index: the file's blocks
  found from its node down as the writer's walk finds them, read by
  `SerializeModel.loadFiles` with what their text reads from elsewhere
  taken exactly (a block's other places and whether they reach Root, a
  value's links and first holder, a day's links), rendered by
  `serializeFiles`, the writer's own walk. A file apart, or a shape it
  can't scope (two years under one heading, an anchor below Root), takes
  the full render. At quit, a write that forgot to ask for its save is
  taken from the writer's record. Its walk reads a level at a time, a
  statement each for the frontier's lists, values and rows (3edbe264).
- **The toast naming a file the layout leaves out** (2026-10-29): "Left
  out of the workspace: home 2.org", once a session, at the open (a window
  asks as it starts) or within the watch's next look.
- **The docs**: the spec's file chapters (§3.2, §4.2, §4.3, §6.3, §7.2,
  §8, §9.7, §15.1, §18.1, §18.2) and `workspace-vault.md` speak the folder.
- **Measured** (2026-10-29, `pnpm efficiency` at every gesture on the
  probe's workspaces converted to folders: 28, 76 and 124 files at 6k,
  25k and 50k; the ledger's E1, E7 and E8 give the tables). A typed word
  writes 43 KB at every size (2.2 / 9.6 / 19 MB in one file). A reload of
  a one-word edit reads 1 file and takes 39 / 77 / 99 ms (233 / 829 /
  1,587 ms in EA11). The idle check after a write to a day's file takes
  17 to 58 ms at every size (a full render: 0.07 / 0.2 / 0.4 s). After a
  write to the Library's month it took 142 / 559 / 1,227 ms, more than
  the full render, since the grown workspaces made 45% of their blocks in
  one month; read a level at a time, 67 / 349 / 627 ms. A save of one
  file still grows with the workspace, 11–28 / 19–42 / 33–75 ms: EA12b's.
- **Tests**: every unit test on the folder (desktop 2,198 since
  2026-10-29, shared 212, org 224); the writer's 2,000-step walk holds each
  save's files joined into the text the index renders whole, every file
  rendered alone, one at a time, to the full render, and `IndexFiles` to
  where the full render writes every heading and placement line. The
  reload's walk by file holds it to a full load of the folder over each
  edit kind and 60 seeds, reading fewer than half the files on average;
  breaking any of its asks fails it. The full e2e suite on the branch's
  build: 752 of 754, the two left (the continuous calendar's and the
  section fade's "Today" label) failing the same way on main's build;
  on its build of 2026-10-29 (3edbe264), 753 of 755, the same two; on the
  build merged with main (a9952aac), 758 of 760, the same two (seven more
  failed beside a typecheck and four loads of evalspace, and passed alone).

**Settled in the build**, each to check:

1. **Rows go in a day.** `createBlock` already refused a row straight under
   the Calendar, a year or a month. A move and a new placement there are
   refused too, and a date's heading can't be retyped: each year and month
   is a file of its own, and nothing else may stand between them.
2. **The Library's ties.** The file writes `:CREATED:` to the minute, so
   pages made in one minute keep the order they were filed in, which the
   files hold. "Ties by id" (question 1's wording) would have reordered them
   at each load.
3. **Root's anchors** sit at their fixed keys after every load: the folder
   reads them in one order.
4. **A row Root holds beside its anchors** has no file: the writer puts it
   at the end of `home.org`. Evalspace has none now. In History, the 211
   versions from before 2026-10-14 held Schema there, with Tags and
   Properties in it: the conversion puts it under Home, every line kept, a
   level deeper.
5. **What Aleph last wrote to each file** is kept beside the index
   (`workspaces/<key>/written/`), brought forward from EA12b: the base a file
   changed outside Aleph is read against, so no open reads the folder.
6. **A node's file top** is its drawer, then its heading's text as
   `#+title:`, then its planning line and note.

**Found by the reload's long walk (2026-10-29), fixed the same day.** At
400 seeds of up to six edits (`RELOAD_SEEDS=400 RELOAD_EDITS=6`), 5 seeds
ended with the reload and a fresh load ordering the Library's pages
differently. In seed 62 (`RELOAD_FROM=62 RELOAD_SEEDS=62` runs it alone)
the edit moves Ana, made on 30 September, under a row, and the filing puts
her back in the Library; a trashed task made on 1 October stood after her
after the reload, and before her after a fresh load. The fresh load was
wrong. A load files a page among pages it hasn't sorted yet, and the key
the filing found between those of its time's neighbours was one a page made
later already held. The sort then handed the keys round and left Ana and
the task on one key, standing in the order they went in. The sort now gives
each page a key of its own (`sortLibrary`, held by `library-filing.test.ts`),
and `LOAD_VERSION` rose to 4. In seeds 47 and 284 the reload was wrong: an
edit tags a row, which the filing puts in the Library, while a page the
text added to the Library still stood where the text put it, among pages
made later. The filing found no key between its time's neighbours and put
the row last. A reload now puts the text's pages at their creation's place
before it files (`reload.ts`, steps 15 and 15b). The long walk then differs
in one seed of 400, both ways: seed 267, where a trail's two rows stand in
another order after a reload until the next save. It predates EA12a and
the Library, and is filed in the backlog.

## Built (EA12b, 2026-10-29)

- **The writer by file** (`org-sync/org-writer.ts`). It keeps no model of
  the workspace. A save finds the files its writes reach
  (`touchedFiles`): the triggers' records, with two new ones (the blocks
  whose places or trash entry changed, and the blocks whose links in
  changed), grown by the rules the model applied, each read from the
  index: what lies under a block whose places changed and has a place
  elsewhere; the holders of a value with no place of its own; a date
  whose links in changed; the holders a definition's new drawer key
  moves; a Library page's month after it left the Library or its time
  changed; a date's own file after it moved, and a year's months'. Past a
  quarter of the index changed, the folder is rendered whole.
- **The last files kept** (your answer to question 2; `HeldFile`,
  `org-sync/file-scope.ts`). The four files written last, within 16 MB
  of text, keep their walk with what it read from the index, their model
  and every placement's lines. Every save hands each one what its writes
  named, reached or not, and its next render forgets those blocks, walks
  the file again from what it holds, and brings its model up to date for
  them alone (`SerializeModel.refreshFiles`), what their text reads from
  elsewhere read again exactly. A value two holders or more hold is never
  written on its line, so its holders are left as they are.
- **What a save records.** What the files leave out (`org_unwritten`) is
  asked again of the blocks a save named, the dates above them, what the
  record already holds, what lies under a block the files no longer
  carry, and every block of a trash file rendered again
  (`unwrittenAfter`, `workspace-trash.ts`). Whether the files carry a
  block is read from the rendered texts, and from the record for the
  files a save left alone (`FilesCarry`).
- **The reload's merge** renders the files it reads, each alone from the
  index, which the reload rolls back to before each read.
- **Copy and Duplicate** read the rows they copy
  (`SerializeModel.loadRows`).
- **The snapshot on a thread of its own** (your answer to question 1;
  `org-sync/snapshot-builds.ts`, `snapshot-worker.ts`). The thread builds
  the snapshot from one read of the index, and builds none while the
  index holds a write the files lack; the main process runs the search
  nodes it names and sends back their results, which the thread writes.
  A switch's flush builds on the main process. The text cache it kept
  between builds is gone.
- **Found on the way.** The idle check read about 60,000 blocks for a
  small file at 100k (0.7 s a file), and the Library's month read every
  Library page: fixed in 540ec1bf, 7 ms a small month. Eleven more seeds
  of the writer's walk found `IndexFiles` naming one year's file for two
  year headings reading the same year; the first in order takes it, as
  the writer's walk gives it (`firstDated`).
- **Measured outside the app** (2026-10-29), the writer's render alone,
  a word typed and Enter, ten of each:

  | | The first save | Then, the file kept | The writer holds |
  |---|---|---|---|
  | Evalspace, the backlog's October (1.2 MB) | 88–94 ms | 6 ms | 15 MB |
  | Evalspace, today's month (37 KB) | 20 ms | 2 ms | 3 MB |
  | 100k, a Library month (5.7 MB) | 650–950 ms | 21 ms | 65 MB |
  | 100k, a month of days | 44 ms | 6 ms | 3 MB |

  The old writer held 19 MB in evalspace and 338 MB at 100k, and walked
  every heading at each save: 4 ms in evalspace, 78 ms at 100k.
- **Measured in the app** (`pnpm efficiency`, 2026-10-29, the probe's
  workspaces grown again from evalspace; the ledger's E7 has the table).
  The main process's heap, the median over the gestures: 33.7 → 21 MB at
  6k, 101 → 29 MB at 25k, 168 → 39 MB at 50k. A save to a day's file:
  9–38 / 9–30 / 10–28 ms, where EA12a's grew from 11–28 to 33–75 ms. A
  save to the grown Library month, 45% of those workspaces' blocks: the
  first 124 / 399 / 981 ms, then 54–59 / 124–131 / 194 ms kept; at 50k
  it and the day's month passed the 16 MB the writer keeps, and the redo
  read it again (821 ms), where EA12a's whole model saved it in 114–134
  ms. The snapshot, built and written on its thread: 158 ms at 6k, 537
  ms at 25k, 1,068 ms at 50k, off the main process. The first 25k run
  lost the probe's hold on its window after six gestures, the page alive
  in the app; the run again passed whole.
- **Tests.** `org-writer.test.ts` keeps a copy of the folder that only
  the saves change, and holds every file of it after each save to a full
  render, with the trash file and the record of what the files leave
  out, and every 10 steps three copied rows read alone against the whole
  index. Twelve seeds of its 2,000-step walk pass (`WRITER_SEEDS`,
  `WRITER_SEED_FROM`). `snapshot.test.ts` holds the thread's snapshot to
  the main process's. The desktop unit suite passes, the History pack
  test aside, which times out under the suite's load on main's code too.
  The full e2e suite on the build of d42505cb, every save checked against
  a full render: 758 of 760, the two left (the continuous calendar's and
  the section fade's "Today" label) the two that fail on main's build.

## Built (EA12c, 2026-11-04)

- **A new block's id carries its time** (a4a4c624). `@aleph/shared`'s
  `newBlockId` makes a UUIDv7 holding the millisecond a block is made, and
  every place that makes a block calls it: the services, the window's
  instant edits (P4), paste, wrappers, captures, copies, merges, the
  first run, and a heading the load finds with no `:ID:`, which takes its
  `:CREATED:` or the load's clock. Placements and value rows keep random
  ids, since no file holds them. The phone's captures keep the ids the
  phone makes (Swift's `UUID()`), so a capture writes its `:CREATED:`, as
  any id that holds no time does; the phone makes UUIDv7s when it makes
  rows itself (M7).
- **The drawer trimmed** (4b3fe699). *Reversed for `:CREATED:` on
  2026-11-21, at the user's answer of 2026-11-20: every heading writes
  `:CREATED:` again, whatever its id holds, since a time held only in an id
  is lost to plain Emacs and any other Org tool. `:UPDATED:` keeps the
  trim, the quiet nodes still write no times, and a load still reads a
  missing `:CREATED:` from the id, so files written in between load as
  before and no `LOAD_VERSION` rises.* The writer writes `:CREATED:` only
  when the id holds no time or another minute, and `:UPDATED:` only when
  its minute is not the creation's (`timeLines`, `serialize.ts`). A row
  made in the app and not edited in another minute is `:PROPERTIES:`,
  `:ID:`, `:END:`. A load reads a missing `:CREATED:` from the id, to the
  minute as a drawer writes one (`createdOfId`): kept to the millisecond,
  two pages made in one minute sorted otherwise after a reload than
  after a load, which the reload's walk found.
- **A node's file only when it says something** (4db2df20). The
  Calendar, the Library and a year write no times (`isQuietNode`), and
  their file goes while it holds only its id and title (`quietTop`). The
  join makes them where no file holds them, a year with its date's id
  (`yearBlockId`, `00000000-0000-0000-0003-000000002026`); a load dates
  the Calendar and the Library by the workspace's creation, and a year by
  its first day. The writer counts them carried with no file
  (`FilesCarry`), and the reload by file reads a node's file only where
  the folder holds one, a year with none through its first month.
- **A year you deleted**, wanted again for a new day, comes back out of
  the trash, since its id is its date's, and its months stay there, each
  an entry of its own (`yearBackFromTrash`, `blocks.ts`). Before, a new
  2027 was made beside the trashed one.
- **The Library's view** lives in `.aleph/settings.json`, its `library`
  section in the drawer's words (`"sort": "created desc"`). A load gives
  the Library Created, newest first; a view you set is written there and
  to no file (`setBlockView`); every open brings it into the index
  (`applyLibraryView`), and the rebuild behind the window carries it
  (`carryLocalState`). A view on the Library's drawer, from a file before,
  is read by no load.
- **`LOAD_VERSION` is 6.** The corpus gains a row whose time is its id's
  and one edited in another minute, and loses `calendar.org`,
  `library.org` and `calendar/2026.org`.
- **Evalspace's conversion** (a scratchpad script, `convert-ea12c.mts`,
  never committed): it loads the folder leaving out the three files that
  say nothing, renders it with the new writer, and checks that a load of
  the new files builds what a load of the old ones built, the year's id
  aside, and that a save writes them unchanged. On 2026-11-04: 29 files to
  26, 42,599 lines to 37,861 (11% fewer), 2.28 to 2.13 MB; the trash
  file 340 to 312 lines; 2026 from `cc8739fe…` to its date's id, which
  nothing in the files named. Rows made before keep their `:CREATED:`;
  the trim grows with the rows made from now on, each drawer three lines
  where it was five. Written the same day with Aleph quit, the backup in
  `~/Documents/Aleph backups/evalspace before EA12c 2026-11-04-17-10`.
- **Found on the way: a launch in another time zone.** The Mac was on
  Cape Verde time (UTC−1). The new build, started there, wrote 1,406
  blocks' times an hour or two earlier at its open, left a few as
  written, and the mix moved 29 of the Library's 309 pages in their files.
  The files hold wall-clock times with no zone and the index the instant
  read where it was loaded, so any launch in another zone does this at the
  first save of each file; the conversion made every file save at once.
  The files were put back as converted and read again in Cape Verde time,
  and the bug is filed, critical (Org file & data integrity). Fixed the
  same day: [home-time-zone.md](home-time-zone.md).
- **Tests.** `block-id.test.ts`, `drawer-times.test.ts`,
  `library-view.test.ts`, the year's cases in `calendar-today.test.ts`
  and `folder.test.ts`; `row-ids-and-times.test.ts` holds the amended
  rule. The writer's walk (`org-writer.test.ts`, seed 0), the reload's
  (`reload.test.ts`) and the kept index's pass. The desktop unit tests
  ran in parts under a memory guard, at your word of 2026-11-04 (two
  workers); the full suite and the e2e suite wait for your go-ahead.

## Built (EA12d, 2026-11-04)

- **History's copy, a bundle a month** (`history/workspace-history.ts`).
  `.aleph/history/2026-11.bundle` is named for the month of its write, in
  the workspace's home zone, and holds the refs whose tips the bundles
  named before it don't reach (`for-each-ref --no-merged`), with the
  commits since their heads (`bundle create --all ^<head>…`). A write
  reads in first any bundle new or changed since (another Mac's), skips
  when the month's refs are its file's already or when it has none, and
  never writes over a bundle it couldn't read in. An open reads them in
  name order, each as the one file was read. An earlier bundle that
  can't be read is tried again once one before it comes in, and its heads
  count for nothing until then, so a write never names a commit the repo
  lacks: the month's own bundle then holds what that one held.
- **Measured on evalspace**: 1,569 versions, 1,518 of them October's. A
  write was the whole history, 45.3 MB in 0.75 s, every half hour with a
  version and at quit, each uploaded whole by iCloud; it is November's,
  1.6 MB in 0.3 s, and stays a month of versions as the years go.
- **Evalspace's conversion** (`convert-ea12d.sh`, a scratchpad script, never
  committed), at your word of 2026-11-04, with Aleph quit: the old copy
  cut at October's last version into `2026-10.bundle` (44.1 MB) and
  `2026-11.bundle` (0.3 MB), checked by a repo rebuilt from the two
  holding every version and by November's refs being the ones the app
  writes, then `history.bundle` deleted, its backup in `~/Documents/Aleph
  backups/evalspace before EA12d 2026-11-04-23-22`. The new build opened
  the kept index in 191 ms and rewrote neither bundle.
- **The Emacs companion** (`~/.emacs.d/init.el`, outside the repo; the
  file before in the session's scratchpad): a drawer that leaves
  `:CREATED:` out shows the one its UUIDv7 id holds after the id, dimmed,
  `:CREATED: [2026-11-04 Wed 17:18]`, in the workspace's home zone from
  `.aleph/settings.json` (`aleph--created-of-id`, drawn by font-lock, so
  only what is on screen is read), and `org-entry-get` answers it, so
  column view and a sort by the property see every row. Checked in batch
  Emacs on a copy of evalspace: the three rows made since EA12c show 17:18,
  17:20 and 17:20, the times their ids hold in Lisbon; `home.org`'s 229
  drawers, which write their `:CREATED:`, show nothing more; the October
  Library file (1.2 MB) fontifies whole in 0.35 s. `org-id-extra-files`
  waits, as planned, for a workspace whose size calls for it.
- **Tests.** `workspace-history.test.ts`: a new month's version writes
  that month's bundle alone, needing October's head, and a repo rebuilt
  from them holds every ref; a month with no version makes no file; a
  clock a month back writes a bundle the later one still reads after; an
  earlier month that can't be read leaves its heads out, and the month's
  bundle holds every version. The bundle tests before it, and
  `session-history.test.ts`, on the month files; `e2e/history.spec.ts`
  against the packaged app. `scripts/grow-workspace.ts` reads the months
  in order and writes its grown History as one.

## The problem

**Every save rewrites the whole file, into the synced folder.** The writer
renders only the headings a write touched (P2), but it writes the whole
text, which iCloud uploads and History hashes and keeps whole (E7):

| A save writes | 6k | 25k | 50k | 100k | 1M (projected) |
|---|---|---|---|---|---|
| Bytes | 2 MB | 9.5 MB | 19 MB | 38 MB | about 390 MB |

Emacs opens the single file in 4.6 s at 25k and 10.6 s at 100k (E7). A
reload reads the file and the text the index holds in JavaScript, about
80 ms a megabyte (EA11, Measured). Each grows with the workspace, which
the refactor's target (a million blocks, every gesture a quarter of a
second) rules out.

## Decide first: what one file holds

Recorded: the roadmap's question of 2026-10-05 (one file, or one per
top-level node or per year), answered "one file", reversed 2026-10-21 for
a folder; the refactor's Decide first, "What one file holds (EA12)": a file
per page by a rule, or buckets, each directory bounded, measured first
(iCloud with that many files, Emacs's id scan, git's trees per commit, the
open's change detection).

**Your question, 2026-10-28**: whether a few predictable files
(`calendar.org`, `library.org`, `tags.org`, `properties.org`) would be all
the improvement needed. In evalspace the Library holds 89% of the bytes
(2.0 of 2.2 MB), the Calendar 7%, Home 2%, Tags 0.8% and Properties 0.6%:
every tagged row and every named page is written in full in the Library
(`org-sync/serialize-data.ts`, D1 of
[`library-home-clones.md`](./library-home-clones.md)), wherever else it
shows. Nearly every save would still rewrite nine tenths of the workspace,
about 350 MB at a million blocks. Your names, with the two sections that
grow split by month, bound each file by a month of work.

**Your answer, 2026-10-28: measure two shapes before you choose**; fixed
buckets drop out, since their files mean nothing to a reader of the folder
(serialization rule 4, the file outlives the app).

- **By month.** `calendar/2026-10.org`, a month of days, as org-journal
  splits a journal; `library/2026-10.org`, the pages made that month (a
  page's creation never changes, so a page keeps its file); `home.org`,
  `tags.org`, `properties.org` and `favorites.org`, which grow with the
  schema and the top-level outline. About 250 files after ten years.
- **A file per page.** `pages/<2 hex>/<id>.org` for each Library page, in
  256 directories; `days/2026/10/28.org` for each day; the same four single
  files. 100,000 to 300,000 files at a million blocks.

## The measurements

**The shapes.** `pnpm grow-workspace` grew evalspace to 100,703 blocks (a
38.9 MB file, 2009 to 2026), and a script cut it into both shapes, each
piece's headings lifted to start at level 1. The grower keeps every Library
page's `:CREATED:` in 2026, so pages are spread over months by their id: 12
Library months give month files of the size a million blocks reach after
ten years of use, 4 after three.

| At 100k | Files | Median | p99 | Largest |
|---|---|---|---|---|
| One file | 1 | 38.9 MB | 38.9 MB | 38.9 MB |
| By month, ten years' pace | 214 | 12 KB | 3.1 MB | 3.3 MB |
| By month, three years' pace | 206 | 12 KB | 8.8 MB | 9.3 MB |
| A file per page | 30,946 | 0.8 KB | 5 KB | 0.18 MB |

At a million blocks the month files keep these sizes (a month's work at
each pace) and grow in number by a month a month; the pages keep theirs and
grow tenfold in number, to about 310,000.

**What is measured**, at 100k on this Mac (Apple silicon, 16 GB), the
counts projected to a million:

- **iCloud Drive** with up to 100,000 small files (`aleph-ea12-probe` in
  your iCloud Drive, deleted after, at your word of 2026-10-28): the time to
  upload 10,000, 50,000 and 100,000, iCloud's own processes' processor time
  and memory meanwhile, and the time a one-file edit takes to reach the
  cloud at rest at each size, against the same edit with the folder empty.
  Upload state is read from each file's `ubiquitousItemIsUploaded`.
- **Emacs** (31.1, `emacs -Q --batch`): `org-id-update-id-locations` over
  every file, which the companion's id lookup across the folder needs; and
  opening a file with its headings folded (`org-overview`), the largest
  month file and a median page against the single file.
- **git**: the first commit of each shape, then five one-file edits, each
  committed alone, with the bytes each adds to the repository and its time;
  and `git status` across the folder.
- **The open's check**: a walk that reads every file's size and time, as
  the open checks the folder against the index's record.

## Measured (2026-10-28)

### On this Mac

At 100k, with iCloud uploading the probe's files beside it (its daemon
about one and a half cores), the same for every shape. Each figure's
projection to a million blocks follows the shape: the single file grows
tenfold; a month file keeps its size and the month files grow by a month a
month; the pages keep theirs and grow tenfold in number.

| | One file | By month, 10 years | By month, 3 years | Per page |
|---|---|---|---|---|
| Emacs finds every id | 10.8 s | 7.7 s | 8.8 s | 14.6 s |
| Emacs opens a file, headings folded | 1.56 s | 0.17 s | 0.42 s | 0.03 s |
| History, a one-file edit's commit | 0.52 s | 0.11 s | 0.18 s | 0.16 s |
| History, bytes it adds | 13.9 MB | 1.3 MB | 3.4 MB | 28 KB |
| The open's check of every file | 0.05 s | 0.06 s | 0.06 s | 0.19 s |
| `git status` across the folder | 0.04 s | 0.04 s | 0.05 s | 0.30 s |
| The first commit (once, at conversion) | 0.6 s | 0.7 s | 0.7 s | 18.6 s |

At a million blocks:

- **The single file** takes Emacs about 110 s to scan for ids and about
  15 s to open, and each History commit adds about 140 MB.
- **By month** keeps a month file's open (0.2 to 0.4 s) and its commit (1.3
  to 3.4 MB, about a tenth of a second) at every size. Emacs's id scan
  grows with the text, about 80 s; it runs once, and Emacs keeps the
  locations it found.
- **Per page** keeps a page's open and its commit small (tens of KB), and
  its counts grow tenfold with the files: about 150 s for Emacs's id scan,
  about 2 s to read every file's size and time (an open has to learn what
  changed from macOS's file events), about 3 s for `git status` (History
  has to name the files it commits), and about three minutes for the first
  commit.

### iCloud Drive

A test folder in your iCloud Drive, files of 0.8 to 2.5 KB in 256
directories, on this Mac's connection; stopped at 50,000 at your word of
2026-10-28, and deleted (6.4 s locally).

| | 10,000 files | 50,000 files |
|---|---|---|
| The first upload | 15 min, about 11 files a second | 49,000 in about an hour; the last 722 still pending 50 min later |
| iCloud's processes meanwhile | about 1.4 cores | about 1.4 cores, a tenth of a core through the tail |
| A one-file edit reaching the cloud, at rest | 3.9 to 8.1 s | 6.1 s with the tail pending |

With the folder empty, the same edit took 3.2 to 4.0 s. iCloud takes a
fresh edit ahead of its backlog, so a save never waits behind a bulk upload.
A month file's edit reached the cloud in 4.4 to 8.5 s at 3.3 MB and 4.1 to
9.4 s at 9.3 MB: on this connection a save of a few MB costs nothing a page's
doesn't.

At a million blocks, per page's 310,000 files would take iCloud six hours
or more to upload at that pace, on conversion and on every new device, with
a tail it leaves pending; by month's 250 files take seconds.

### The open's change check, from macOS's file events

An open can ask macOS which files under the folder changed since the last
event it saw (FSEvents, the history of a disk's file events). Reading every
file's size and time costs per file. Against the 30,946 page files, after
five edits:

| Closed for | The answer |
|---|---|
| A moment | 0.01 s |
| A day of this Mac's use | 1.4 to 2.2 s |
| A week | 11 s |

The answer's cost grows with everything the disk did meanwhile, whatever the
workspace's size. Reading every file's size and time took 0.56 s for the
30,946, about 2 to 6 s at 310,000; by month's 250 files take 0.06 s.

## The choice

| At a million blocks | By month | A file per page |
|---|---|---|
| Files | about 250 after ten years | about 310,000 |
| A save writes | 3 to 10 MB | a few KB |
| A save reaching iCloud | 4 to 9 s | 4 to 8 s |
| First upload (conversion, a new device) | seconds | six hours or more, a tail left pending |
| History, a commit adds | 1.3 to 3.4 MB, 0.1 to 0.2 s | 28 KB, 0.15 s |
| An open's change check | 0.06 s | 2 to 6 s, or 0.01 to 11 s from file events |
| Emacs finds every id (once) | about 80 s | about 150 s |
| Emacs opens what you want | a month, 0.2 to 0.4 s | a page, 0.03 s |

**Recommended: by month.** Its costs stay where a month of work puts them,
at every size. Per page's lighter saves buy nothing in iCloud: a save takes
the same 4 to 9 s in both. Its file count costs hours at a conversion and on
a new Mac, and seconds at an open after a day away.

**Your answer, 2026-10-28: by month.** `calendar/2026-10.org` for a month
of days, `library/2026-10.org` for the pages made that month, and
`home.org`, `tags.org`, `properties.org` and `favorites.org` whole.

## The build

Four parts, each its own run of commits, in this order:

| Part | What it does | Size |
|---|---|---|
| EA12a | The folder written and read: the writer, the open, the reload, History, the backlog script and the conversion | L–XL |
| EA12b | The writer leaves memory: a save reads the files it writes from the index; the snapshot and Copy read for themselves | L |
| EA12c | The drawer trimmed: new ids carry their time, and the times are written when they say something | M |
| EA12d | What else reads the folder: the Emacs companion, and History's copy in the folder kept in parts | M |

**EA12a is one cut.** Everything that reads or writes the file speaks
folders on the day evalspace converts: a writer that splits beside an open
that reads one file, or a backlog script that writes one file, would lose
work. Its writer keeps P2's model and cache, so it changes the format and
what reaches the disk, held by today's tests. EA12b then changes how the
writer reads, under the same tests. EA12c changes what a drawer holds,
once the folder stands. EA12d comes last: Emacs's config lives outside the
app, and History's copy grows slowly.

### 1. The folder

```text
evalspace/
  home.org               Home: its own lines at the top, its rows
  library.org            the Library's own lines (its sort)
  library/2026-10.org    the pages made in October 2026
  calendar.org           the Calendar's own lines
  calendar/2026.org      the year 2026's own lines
  calendar/2026-10.org   October 2026: its own lines, its days
  tags.org
  properties.org
  favorites.org
  assets/  captures/  .aleph/
```

- **A file named for a node** holds the node's own lines as a drawer at
  the top of the file, before any heading, which Org reads as the file's
  own properties (org-roam's file nodes use it), and the node's children as
  level-1 headings. Home, the Library, the Calendar, Tags, Properties,
  Favorites, each year and each month have one. Root has none: the folder
  is Root, and the load makes it with its fixed id and Home's times.
  `library.org`, `calendar.org` and a year's file hold their drawer alone
  (your answer to question 2).
- **A Library month** (`library/2026-10.org`) is no node and has no drawer.
  It holds each page whose home is the Library and whose `:CREATED:` falls
  in that month, local time, as the drawer writes it, each at level 1 with
  its rows under it. A page tagged in October that was made in March moves,
  with its rows, from its day's month file to `library/2026-03.org`.
- **A day** is a level-1 heading of its month's file, with its drawer and
  its rows under it, as today one level deeper. Every heading's level is its
  depth under its file's node.
- **The Library's order** is its pages' creation order: the months in
  order, each file oldest first, ties by id (your answer to question 1). In evalspace the
  Library's stored order is the order pages were filed: 40 of its 1,493
  neighbouring pairs fall out of month order today.
- **A file with nothing left in it goes**: a month whose days all emptied,
  a Library month whose pages all left. The pruning rule for empty days
  (`isEmptyCalendarSubtree`) applies to months and years as today.
- **Files the layout doesn't name are left out of the load**: `home 2.org`,
  iCloud's conflict copy, or a file put in `library/` by hand. The window
  says so once, in the toast a reload from outside shows (LR1), naming the
  file, so you can open it in Emacs.
- **A file iCloud evicted** (Optimize Mac Storage) keeps its name, size and
  time on the Mac, and its text in the cloud. The open's check passes it
  without reading it. A read downloads it; a read that fails, offline, fails
  the load or the reload, which writes nothing and keeps the index as it
  was.
- **The order a load reads the files in** is the order today's file
  writes its sections: Home, the Library's months, the Calendar's years
  and months, Tags, Properties, Favorites. A heading found twice (rule 3)
  is a copy where it is read second.

### 2. EA12a — The folder written and read

**The writer by file.** The serializer's walk knows the layout: which
nodes start a file, and the level their children write at. P2's model and
cache stay. A save finds the files its writes touched: a changed block's
file is its home's, found up its home placements to the node that starts a
file, and a block whose home moved names its old file too, from the
parent the triggers record. It renders those files and writes each whose
text changed. A file's text is a function of the index, so every Mac
writes the same bytes from the same state, which EA13 needs.
`org-writer.test.ts` holds each save's files equal to a full render of
the folder.

**A save that writes several files** (a move between files, a tag that
moves a page, a reload's write-back) lands whole or not at all. The new
texts are written in app data, on the same disk, beside a list of the
renames that place them; then each lands by a rename, as a save does today;
then the list goes. An open that finds a list finishes its renames. A save
of one file needs no list. Nothing temporary lands in the synced folder
beyond the rename's own moment, as today.

**The record.** `org_file_state` holds a row per file: its path, hash,
size and time (a migration). Each save records the files it wrote;
`org_unwritten` stays as it is.

**The open by file.** An open reads each recorded file's size and time and
lists the files the layout names: 0.06 s for a million blocks' 250 files
(measured above). Every file as recorded, and the index built by this
load's version: the index opens as it is, and no org file is read. A file
changed, added or gone goes to the reload by file. A file whose size or
time changed and whose hash didn't is no change. macOS's file events stay
unused: at this count the walk takes 0.06 s, and their answer after a day
away 1.4 to 2.2 s (measured above).

**The reload by file.** EA11's reload compares, by heading, what the index
holds with the new text. It takes the changed files alone: each file as
the index renders it, against the file's new text; the other files are not
read. A heading that left one changed file for another is a move. Aleph
holding an unsaved edit merges by heading as today, with each changed
file's last-written text as the base, kept per file. `reload.test.ts`
holds it to a full load of the folder over random edits to random files,
moves between files among them.

**The idle check** renders, whole and without the cache, the files the
saves wrote since the last check, and compares each with its record. E1's
full render at every quiet stretch, 1.3 s at 100k, becomes a few
milliseconds a file. A full render of the folder runs in the tests and
after a rebuild.

**History by file.** A commit's tree holds the folder's files at their
paths. A commit hashes the files changed since HEAD and makes the trees
above them (the root's, `library/`'s, `calendar/`'s) again; every other
entry is HEAD's. The message keeps its `Blocks:` and `Pages:`, from the
changed files' sections. A node's history (H2) finds its versions with
`--grep` as today, and reads the node from the files its commit changed,
since a version that names a block changed the file that holds it.
Restore reads the same way. A version opened whole (`version-indexes.ts`)
loads its tree's files. The bundle stays as it is until EA12d.

**The workspace.** A workspace is a folder holding `home.org`. V1's rule,
one `.org` at its root, retires with the `ambiguous` status. The lock and
the recents speak folders; the index and History are keyed by the folder
already (`workspaceKey`), so a conversion keeps both. The first run writes
the folder from `first-run.org`, split by the writer. File › Rebuild Index
loads every file.

**The backlog script** (`scripts/backlog.ts`) loads the folder and the
trash file into its throwaway index, checks as today, and writes the files
its ops changed, by the save's list when there are several. It refuses a
file that changed while it ran. A running Aleph reloads them by file.

**The phone** reads `.aleph/snapshot.json` and writes `captures/`, which
don't change. Nothing on the phone changes.

**The conversion.** A script, run once on evalspace after you say so, with a
backup of the folder. It splits `evalspace.org` by the layout and checks that
a load of the folder builds what a load of the file builds: every block,
field, place, id and order, the Library's order aside (question 1).
**History converts with it**: each of its 1,354 versions is split the same
way and committed again with its date and message (`git fast-import`), so
History reads as if the folder had always been, and a Restore from before
the conversion reads its files. Each converted version is checked to join
back into its original text. The old repo stays beside the new one in app
data until you say so. Taken as Claude's default, 2026-10-28: it loses
nothing, and the script's time is the only cost. The friend's workspace,
by V2's answer: the same script, sent with the build.

**Tests.** `org-writer.test.ts`, `reload.test.ts`, `kept-index.test.ts` and
`load-version.test.ts` (its corpus as folders, `LOAD_VERSION` raised) over
the folder; a save of two files stopped between its renames, finished at
the next open; a History commit after a one-file edit writes one blob and
keeps HEAD's other entries; H2 and Restore read a node from a version's
files. The refactor's test, counted by `pnpm efficiency`: a one-word edit
writes one file, of a size independent of the workspace, and History hashes
that file alone; opening an unchanged folder reads no org file. The full
e2e suite (about 40 minutes).

**The rules that change, in EA12a's commit**: CLAUDE.md's "The workspace
is a single `.org` file", its write path and serialization rule 3 (one
heading per `:ID:` across the folder), with the layout as a rule of its
own; the spec's file chapters; `docs/plans/workspace-vault.md`; V1's
folder rule.

### 3. EA12b — The writer leaves memory

**Status: planned 2026-10-29**, its two questions answered the same day
as recommended (Decide first, EA12b). Size L: planning found two more readers of the writer's model.

The writer keeps no model of the whole workspace and no lines for every
placement. A save finds the files its writes touched, reads each from the
index, renders it, and writes it when its text changed. The last-written
texts the reload's merge reads are in app data already (EA12a, settled
point 5).

**Found while planning** (2026-10-29):

- **The writer is the main process's memory.** Measured outside the app
  on the probe's 100k workspace (109,089 blocks, 244 files, 38.4 MB of
  Org): the model 181 MB, the lines of every placement and the last
  render's texts 157 MB more, 338 MB in all. The probe's main process held
  a median of 330 MB at 100k (EA10). In evalspace, 19 MB. A save's walk over
  every heading takes 4 ms in evalspace and 78 ms at 100k, about 0.8 s at a
  million blocks.
- **Two more readers lean on the model.** The phone's snapshot is built
  from it after each pause (`buildSnapshot`, M2), and Copy and Duplicate
  write their text from it (`copyRows`, `duplicateRows`). The plan named
  the copy. The snapshot decides how much EA12b can free (question 1).
- **A file read alone is mostly reading.** Of the 380 ms the 5.7 MB
  `library/2026-09.org` takes at 100k, the walk and the model's reads
  take about 85%, the render 15%. Keeping a file's lines, as this section
  first had it, saves the 15%. A file kept warm keeps its read (question
  2).
- **The idle check read half the workspace for a small file** at 100k,
  0.7 s a file: its level-by-level read went ahead into every sibling list
  on the way down. Fixed in 540ec1bf, with the Library month's read by
  creation time. A small month renders alone in 7 ms, Home in 9, Tags in 4.

**Measured** (2026-10-29), each file rendered alone from the index, the
median of five runs:

| File | Evalspace (6,661 blocks) | 100k |
|---|---|---|
| Today's month, `calendar/2026-10.org` | 37 KB, 4 ms | a few KB, 7 ms |
| `home.org` | 47 KB, 5 ms | 9 ms |
| `tags.org` | 18 KB, 2 ms | 4 ms |
| The backlog's month, `library/2026-10.org` | 1.2 MB, 63 ms | |
| `library/2026-09.org` | 0.3 MB, 16 ms | 5.7 MB, 380 ms |
| The grown workspace's Library month | | 21.9 MB, 1,415 ms |

About 50 to 65 ms a megabyte. A month's file holds a month of work, so
its read is bounded by the month whatever the workspace's size: about
200 ms for 3 MB, a month at ten years' pace at a million blocks, and
about 650 ms for 10 MB, three years' pace.

The snapshot's time on the main process after each pause, built and
written (the probe's logs, EA10 and EA11): about 50 ms at 6k, 280 ms at
25k, 430 ms at 50k and 720 ms at 100k.

**The design.**

- **The files a save writes**, found from what its writes touched. The
  triggers record, as today, the blocks a write touched, the lists that
  changed and the tables read whole. Two records join them: the blocks
  whose places or trash entry changed, and the blocks whose links in
  changed. The rules the model applies today grow the set, each read from
  the index: a value's holders, whose drawer lines write the value's text
  (`ownLine`); a renamed field's holders, whose drawer keys name it; a
  block whose reach changed (into the trash or out of it), with the
  blocks under it that have a place elsewhere. A block's files are the
  file its heading is in and the files its places are written in
  (`IndexFiles`); the file a moved block left is its old parent's, which
  the triggers record. A write to a table read whole renders the files
  that hold it.
- **Each file read and rendered alone** (`renderFiles`, the idle check's
  walk), held as question 2 answers.
- **What a save records.** The blocks the files leave out
  (`org_unwritten`) are kept by change: a save asks again only about the
  blocks it named. The trash file asks the index whether the files carry
  a block (`IndexFiles`), where it read the set of every block a full
  render wrote. The last render's texts go: a rendered file is compared
  with its record's blob id.
- **The reload's merge** renders the files it reads from the index.
- **Copy and Duplicate** read the rows they copy, with what their text
  reads from elsewhere (the trash file's scoped read,
  `SerializeModel.loadScope`).
- **The snapshot**, as question 1 answers.

**Tests.** `org-writer.test.ts`'s walk holds, after each save, every file
of the folder equal to a full render, the files the save left alone
included, and `org_unwritten` equal to what a full render leaves out;
breaking any rule above fails it. The trash file's tests hold
`IndexFiles`'s answer to the set it replaces. Copy and Duplicate keep
their tests. `pnpm efficiency` at 6k, 25k and 50k, before and after: the
main process's memory, a save's time, and the snapshot's.

#### Decide first, EA12b

**1. Where the phone's snapshot reads the graph.** Recorded: the snapshot
retires when the phone becomes a peer (M6, phase 2; the refactor's
question 2). Until then it is written whole, 10 s after the last save,
from the writer's model.

A case: you type a line in today's page and stop. Ten seconds later the
Mac builds the snapshot. In evalspace that takes the main process about
50 ms; at 100k about 0.7 s, and a click in that moment waits for it.

- **Its own copy, kept until M6.** The model moves from the writer to the
  snapshot and stays current as today. Nothing gets slower. The main
  process keeps the copy: 11 MB in evalspace, 181 MB at 100k, about 1.8 GB
  at a million. The snapshot's 0.7 s at 100k stays on the main process.
  The least work.
- **Read on a thread of its own at each build** (recommended). The
  snapshot is built on a worker thread from a read of the index, and
  written there. The main process holds nothing for it, and its 0.7 s at
  100k leaves the main process. Each build reads the whole graph again:
  33 ms in evalspace, about 1 s of another core at 100k, about 10 s at a
  million, once after each pause; its memory is held while it builds,
  then freed. About a day more. A new way to break: the thread reads while
  the main process writes; SQLite gives each read one consistent state,
  and the snapshot's tests hold the build to today's.

Either way the writer reads the index, so M6 only removes the snapshot.

**Your answer, 2026-10-29: on a thread of its own**, reading the index at
each build.

**2. A save of the file you're writing.** A case: you add a row under a
backlog item. The save writes `library/2026-10.org`, 1.2 MB in evalspace.

- **Read again at each save.** Nothing is held. A save of the backlog's
  month takes 63 ms in evalspace, where today's writer takes 4; about
  200 ms for a month of 3 MB at a million blocks. The least work.
- **The last files kept, brought up to date at each save** (recommended).
  The files the last saves wrote keep their read, and a save changes in
  it only what its writes touched, as today's writer does for the whole
  workspace. Every save takes a few milliseconds at every size. It holds
  about ten times the files' text: 12 MB for the backlog's October. About
  a day more, for the subtlest code in the writer written again by file.
  A miss writes a file wrong: the walk test catches it, and in the app
  the idle check, which renders each saved file afresh, writes it right
  within 30 s.

**Your answer, 2026-10-29: the last files kept**, brought up to date at
each save.

### 4. EA12c — The drawer trimmed

*Note, 2026-11-21: `:CREATED:` is written on every heading again, at the
user's answer of 2026-11-20 (Built (EA12c), The drawer trimmed).*

By question 7's answer (2026-10-22): a new block's id is a UUIDv7, made in
one place in `@aleph/shared` for every caller, the window's instant edits
(P4) among them. Its `:CREATED:` is written only when it differs from the
id's time to the minute (an import, a copy keeping its date), and
`:UPDATED:` only when its minute differs from the creation's. A heading
whose id holds no time, one typed in Emacs (whose `org-id` makes random
ids), keeps its `:CREATED:`. The load reads a missing `:CREATED:` from the
id, and a missing `:UPDATED:` as the creation; `LOAD_VERSION` rises.
Serialization rule 1 and the decision of 2026-09-29 are amended in its
commit. The page's month (The folder) reads the same time.

**A node's file only when it says something** (your answer, 2026-10-29,
after seeing evalspace's folder: `library.org` and `calendar.org` "always
the same and virtually empty"). A file named for a node is written only
while its drawer holds something beyond what a load would make anyway, and
goes, as an emptied month does, when it no longer does:

- `calendar.org` goes: the Calendar's id is fixed, and its times say
  nothing.
- A year's file goes: a year's id comes from its date, the same at every
  load on every Mac, so no file has to keep it.
- `library.org` goes too (your word, 2026-10-29: no file in the folder
  only to remember the Library's sort). The Library's default view becomes
  Created, newest first, evalspace's today, so evalspace keeps nothing. A view
  you change on the Library is kept in `.aleph/settings.json`, beside the
  workspace's name, emoji, colours and sidebar: hidden, synced with the
  folder, kept through an index rebuild and on a second Mac.
  CLAUDE.md's rule that a view you configure is a block in the file gains
  the Library as its exception in EA12c's commit: the files hold the
  Library in creation order whatever its view, and Emacs reads no view.
- A missing node file loads as the node with its fixed or derived id and
  the default view. The load, the reload by file and the idle check join
  the case; the corpus gains a folder with none of the three.

This amends question 2's answer (a file per node, 2026-10-28).

**Evalspace's files, once, outside the app.** The app reads and writes the
new form alone, with no path for a file an older build wrote (your rule of
2026-10-13, said again 2026-10-29). When EA12c ships, a script run once
from the scratchpad, with Aleph quit and a backup kept, puts evalspace in
that form: it rewrites every drawer as the writer now writes it, gives
2026 its date's id (nothing in the files points at its old one), and
removes `calendar.org`, `library.org` (its sort is the new default) and
`calendar/2026.org`. History keeps the version before.

### 5. EA12d — What else reads the folder

- **The Emacs companion** (`~/.emacs.d/init.el`, set up 2026-10-06):
  `aleph-open-workspace` opens `home.org`; every file under the open
  workspace's folder opens read-only, since no file holds Root's id any
  more; ids are found across the folder (`org-id-extra-files`, and
  `org-id-update-id-locations` once: 7.7 s at 100k, about 80 s at a
  million); a row's creation time is shown from its id where its drawer
  leaves `:CREATED:` out. Checked in batch Emacs on a copy of evalspace.
  The first three came ahead, with the conversion (2026-10-29): the
  opener takes `home.org`, a file in a workspace folder Aleph knows opens
  read-only, and a link looks for its id in its own file, then in the
  folder's others (a scan of the files, kept until a workspace's size
  calls for `org-id-extra-files`). The creation shown from an id reads in
  the workspace's home zone, as the drawer writes it (`timeZone` in
  `.aleph/settings.json`, [home-time-zone.md](home-time-zone.md)), so a
  trip leaves it as Aleph's file writes it.
- **History's copy in the folder, in parts.** `.aleph/history.bundle` is
  written whole whenever History has a version it lacks: 5.5 MB for
  evalspace's 1,354 versions today, growing with every version, and iCloud
  uploads it whole each time. It becomes a bundle a month
  (`.aleph/history/2026-10.bundle`), each holding the versions since the one
  before, read in order by a new Mac. Filed as E20 in the audit.

#### The build, EA12d (2026-11-04)

Measured first, on evalspace's History that day: 1,569 versions, 1,518 of
them in October; the bundle is 45 MB, since EA12a's per-file versions,
and each write uploads all of it. November's versions alone bundle to
1.6 MB in 0.07 s.

- **A bundle is named for the month it is written in**, in the
  workspace's home zone. It holds every ref whose tip the bundles named
  before it don't reach, and only the commits since their heads (`git
  bundle create … --all ^<each earlier head>`), so a write builds the
  current month's file alone, and the months before stay as written.
  Naming by the write's month keeps every bundle readable after the ones
  before it whatever the commits' dates: a Mac whose clock reads a
  month back writes a bundle that repeats what a later one holds, which
  costs room and loses nothing.
- **The refs a write would bundle** are `for-each-ref --no-merged <each
  earlier head>`. A write is skipped when they are the current file's
  heads, and when there are none: the month's first version makes its
  file.
- **An open reads the bundles in name order**, each as the one file was
  read: fetched when the repo doesn't reach its heads, the branch moved
  forward when it descends, a diverged line kept under `refs/kept/`. A
  write reads first any bundle whose size or time changed since (another
  Mac's). A bundle that can't be read is never written over; an earlier
  one's heads count only once it has been read, so a write never names a
  commit the repo lacks.
- **Evalspace's conversion** (a scratchpad script, never committed): with
  Aleph quit, the repo cut at October's last version into
  `2026-10.bundle` and `2026-11.bundle`, checked by a repo rebuilt from
  them holding every ref, and `history.bundle` deleted. Another
  workspace's `history.bundle` stays where it is, read by nothing: its
  first write with the new build puts every version in the month's file.
- **The Emacs companion**: a row whose drawer leaves `:CREATED:` out
  shows one, drawn at the end of its `:ID:` line, dimmed, in the
  workspace's home zone, where an open drawer shows it; Org's own reads
  of the property (`org-entry-get`) answer it from the id too, so column
  view and sorting by it see every row. Taken as Claude's default, since
  the plan said "shown" and no more.

## What you see

- **In the app**, nothing changes, apart from two things: the Library's
  order with its sort turned off, oldest first, with Cmd+Shift+↑/↓ doing
  nothing at its top level (question 1), and a toast naming a file the
  open left out, with the motion of LR1's toast.
- **In Finder and Emacs**, the folder above. A word typed in today's page
  writes `calendar/2026-10.org`, 34 KB in evalspace, where each save writes
  2.2 MB today. A backlog item ticked writes `library/2026-10.org`, 1.2 MB,
  since every backlog item was made this month.

## Risks

- **A save of several files cut short**: the list of renames, finished at
  the next open.
- **A heading in two files** after an edit in Emacs: rule 3, a copy where
  it is read second.
- **iCloud's conflict copies**: left out of the load and named.
- **An evicted file read offline**: the load fails, and nothing is written.
- **The conversion**: a backup, the checks above, and History's old repo
  kept.

## Decide first, the build

### 1. The Library's order

Recorded: the Library refuses a row put in or taken out by hand, and
Cmd+Shift+↑/↓ still reorders its pages (O7,
[`o7-home-and-library.md`](./o7-home-and-library.md), No manual writes to
the Library). Its view sorts by Created, newest first, and a sorted list
shows no order made by hand.

A case: you turn the Library's sort off and move "Mike" above "Kickoff
Aurora" with Cmd+Shift+↑. Mike was made in October and Kickoff Aurora in
February, so each lives in its own month's file, and no file can say that
Mike comes first.

- **Creation order** (recommended): the Library's order is the order its
  pages were made. With the sort off, it lists them oldest first, and
  Cmd+Shift+↑/↓ does nothing at its top level, as Enter and Tab already do
  there. The filing puts a page at its creation's place. Nothing changes
  with the sort on.
- **A hand order kept**: a page moved by hand carries a position line in its
  drawer, which Emacs shows, and the load reads it. A new drawer key, and
  every Library move rewrites the moved page's month file.

**Your answer, 2026-10-28: creation order.** With the sort off, the
Library lists its pages oldest first, and Cmd+Shift+↑/↓ does nothing at its
top level; the filing puts a page at its creation's place.

### 2. Where a node's own lines go

Recorded: your answer named `home.org`, `tags.org`, `properties.org`,
`favorites.org` and the month files. Five nodes keep lines of their own
outside those: the Library (its sort), the Calendar, each year, and Root
(times only).

- **A file per node with lines of its own** (recommended): `library.org`,
  `calendar.org` and a file per year, each holding a drawer and nothing
  else; every month file and every whole file starts with its node's
  drawer. Root takes Home's times. Each file says what node it is.
- **One `workspace.org`** at the root holding Root, the six anchors and the
  years as headings with their drawers, and no rows; every content file
  starts with its rows. One small file for the folder's own lines, whose
  headings show no children, since their rows live in other files.

**Your answer, 2026-10-28: a file per node.** `library.org`, `calendar.org`
and a file per year hold their node's drawer; every file starts with its
node's drawer, then its rows.

**Amended 2026-10-29, for EA12c**: a node's file only while it holds
something of its own; `calendar.org`, `library.org` and the year files go,
a view you give the Library kept in `.aleph/settings.json` (EA12c, below).
