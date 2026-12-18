# The files' times in the workspace's home zone

The critical bug filed 2026-11-04 (Org file & data integrity, "A file's
times stay as they were written when Aleph opens in another time zone"):
opened in Cape Verde (UTC−1) for EA12c's conversion, the new build wrote
1,406 blocks' `:CREATED:` and `:UPDATED:` an hour or two earlier (10:00
became 08:00 for a September meeting), left a few as written, and the mix
moved 29 of the Library's 309 pages in their files. The files were put
back the same day and the index read again in Cape Verde time.

**Status: built 2026-11-04** (Built, at the end); evalspace's settings and the times written in Cape Verde time converted the same day.

## Cause

The files hold wall-clock times with no zone, as Emacs writes them
(`[2026-09-12 Sat 10:00]`). A load reads each in the zone the process
runs in and keeps the instant; a save writes the instant back in the zone
the process runs in then (`packages/org/src/timestamp.ts`). Any launch in
another zone reads one zone and writes another, and since EA12b a save
renders a whole file, so the first save of each file rewrites every time
in it, and a reload by heading reads the headings that changed in the new
zone and keeps the rest. The Library's month files are cut by local time
too (`libraryFile` in `folder.ts`), so a page made near a month's edge
changes file with the zone.

## The rule

Your answer, 2026-11-04: **a time in the files is a moment.** The files
write it in the workspace's home zone, which `.aleph/settings.json`
records (Lisbon for evalspace), wherever the Mac is, and Aleph shows each
moment in the Mac's zone. Abroad, Aleph's times differ from the file's
by the time difference; a trip never rewrites them. This refines your
answer of 2026-09-29 ([row-ids-and-times.md](row-ids-and-times.md),
question 2, local time): local time at home, home time abroad.

What it covers: `:CREATED:`, `:UPDATED:`, `CLOSED:`, `:LAST_REPEAT:`,
the trash file's `:TRASHED:`, and which Library month file holds a page.

What stays as it is:

- **What Aleph shows.** Every time in the window, History, the Trash and
  the phone is the moment in the zone of the device showing it, as today.
- **Today.** The day a row lands in, Cmd+T, and a search's "today" or
  "this week" are the Mac's day, where you are (spec, Calendar).
- **A Date field's value.** `<2026-11-10 Tue 13:00>` is the day and time
  you typed, kept as text, and reads 13:00 anywhere; nothing shifts it.
- **The hour a clock goes back.** In Lisbon, 01:00 to 02:00 on the last
  Sunday of October happens twice, and a file's time in it reads as the
  first. That is how Emacs and today's build read it too.

## The change

1. **A clock for a named zone, in `@aleph/org`** (`timestamp.ts`). Every
   function that writes or reads a file's time takes the zone, an IANA
   name (`Europe/Lisbon`): `formatOrgTimestamp`, `parseCreatedValue`,
   `parseOrgLocalTimestamp`, `libraryFile`, `parse`, `splitText`. The
   zone's offset is read from `Intl` once per day of the calendar and
   kept, so a time costs about 0.3 µs. Through `Date`, in the process's
   own zone, it costs 0.15 µs (measured 2026-11-04, 2 million times).
   A load of a million blocks with two times each takes about 0.3 s
   more, and a row made since EA12c writes no time. In a zone that is the process's own, every time
   reads and writes exactly as `Date` does today, which a test holds
   across the transitions of several zones.
2. **The home zone in the settings.** `WorkspaceSettings` gains
   `timeZone`. A workspace with none takes the Mac's zone at its open,
   written to the file then: a folder made in Emacs, or the first one on
   a new Mac. A new workspace starts from the settings of the one open
   as it's made, as every other section does (`seedWorkspaceSettings`).
3. **The index records the zone it read the files in**, beside the load's
   version (`org_file_state`, a new migration). Every render reads it
   from there (`SerializeData.zone`), so an index always writes the times
   in the zone it read them in. An index with none was read in the Mac's
   zone at its build, taken as the Mac's zone now. An open whose index
   zone differs from the settings' rebuilds the index before the window,
   from the files, in the settings' zone. Behind the window would serve
   the old index meanwhile, and an edit made then would be written in the
   old zone and read back in the new one, off by the difference; a zone
   changes this way once per workspace, at the first open of this build
   away from home, and a launch a few seconds longer is the cost.
4. **Every reader and writer passes it**: the load and its worker
   (`load.ts`, `rebuild-worker.ts`), the reload (`reload.ts`), the trash
   file (`trash-render.ts`, `workspace-trash.ts`), the writer's file
   scope (`org-writer.ts`, `file-scope.ts`), a merge
   (`workspace-session.ts`), a new workspace's first files
   (`workspace.ts`), the rows copied as Org (`rows-clipboard.ts`), and
   `pnpm backlog`, which reads the zone from the settings the same way.
   The type checker finds a caller that passes none.
5. **Evalspace, once, with Aleph quit** (a scratchpad script, as EA12c's
   conversion was): `timeZone: Europe/Lisbon` in its settings, and each
   time written today in Cape Verde time, by this build or `pnpm backlog`
   after the restore, written again in Lisbon time (30 lines in the files
   and the trash file carry a time from 2026-11-04; History's commit
   times tell which zone wrote each). Then the new build installed, whose first open rebuilds
   the index in Lisbon time.
6. **Docs**: rule 1 of `CLAUDE.md`'s serialization rules, the spec's
   drawer table (§ Org file format) and its Library layout, and
   `row-ids-and-times.md`'s question 2, each saying home time.

**Emacs abroad.** Emacs opens the workspace's files read-only since EA12a,
so it writes no time. The companion shows a row's creation from its id, in
Emacs's zone: EA12d makes it read the home zone; noted there.

## What you see

Nothing new in the window, unless the question below adds a row to
Settings. In Cape Verde, a row made at 15:00 shows 15:00 in Aleph and
`[… 16:00]` in the file (Lisbon is UTC+0 in November, an hour ahead).
Back in Lisbon, both read 16:00. The first open of this build in Cape
Verde takes a few seconds longer, once.

## Tests

- `timestamp.test.ts`: for Lisbon, Cape Verde, New York, Lord Howe
  (a half-hour shift) and Kathmandu (+5:45), with the process's zone set
  to each in turn (`process.env.TZ`), the zoned clock writes and reads
  every minute around each transition as `Date` does; across zones, a
  time written in one and read in the same one is the moment it was.
- `org-writer.test.ts` and `kept-index.test.ts`: the walk run with the
  workspace's zone Lisbon and the process in Cape Verde, every file equal
  to a full render and the kept index to a rebuild, as with one zone.
- A new `home-zone.test.ts`: a folder loaded and saved in a process on
  another zone writes every file unchanged; an index read in one zone
  opened with the settings in another is rebuilt, and one in the same is
  kept; a workspace with no zone records the Mac's.
- `folder.test.ts`: a page made at 00:30 on the 1st in Lisbon, 23:30 the
  day before in Cape Verde, goes in the Lisbon month's file.
- e2e: the suite as it is; no spec changes zone.

## Decide first

1. **A row in Settings for the home zone?** Today nothing shows it, and
   only `settings.json` changes it. Options: no row now, filed as an
   improvement; a row that names it (Settings › Workspace, "Times in the
   files: Lisbon"); or a row that changes it, which rewrites every time
   in every file in the new zone, the moments kept.
   *Your answer, 2026-11-04: no row now.* The row is an item of its own
   (App & settings, "Settings › Workspace names the workspace's home time
   zone").

## Built

2026-11-04. As planned, with these found on the way:

- **The clock** is `@aleph/shared`'s `time-zone.ts` (`wallTime`,
  `zonedInstant`, `hostTimeZone`, `isTimeZone`). `time-zone.test.ts`
  holds it to `Date` in seven zones (Lisbon, Cape Verde, New York, Lord
  Howe, Kathmandu, São Paulo, Apia), every minute four hours either side
  of each change from 2000 to 2035 and 3,000 instants from 1970 to 2100,
  the process set to each zone in turn.
- **The clipboard is the Mac's.** Rows copied as Org write their times in
  the Mac's zone, and a paste reads Org in it, Aleph's own or Emacs's: the
  zone Emacs on this Mac writes. The files alone take the home zone.
- **A calendar day's midnight.** A row the file gives no `:CREATED:`
  under a day (one typed in Emacs) takes the day's midnight, and the load
  read it in the Mac's zone, so the next save wrote `02:00` on Cape Verde
  time. It is the home zone's midnight now, and a year made in a session
  starts at the home zone's 1 January. The load-version guard found it:
  its digest of the corpus changed with the Mac's zone. The guard now
  loads its corpus in Lisbon, and its digest holds in any zone.
- **A Library month rendered alone** found its pages by a range in the
  Mac's zone (`libraryMonth` in `file-scope.ts`), so the idle check left a
  page made at 00:30 on the 1st out of its file. Home zone now;
  `home-zone.test.ts` failed on it before the fix.
- **The drawer compares minutes as moments.** It formatted three times a
  block to decide which lines to write; it now compares minutes and
  formats only a line it writes. A save formats fewer times than before
  the zone was added, and the hour a clock goes back, whose two minutes
  read alike, keeps a `:CREATED:` or `:UPDATED:` it used to drop.
- **A window never changes the zone.** The settings' IPC drops a
  `timeZone` a window sends: a zone changed without rewriting the files
  would read every time in another zone.
- **`LOAD_VERSION` 7**: a load records the zone it read in
  (`index_zone`, migration v21), so every index is built again once,
  behind the window; one read in another zone than the settings', at the
  open.
- **`loadFiles` takes named options** (`{ zone, trash?, now? }`), since a
  zone in the trash's place would have passed the type checker. The
  tests' `loadWorkspace` reads in the Mac's zone unless told.

Tests: `time-zone.test.ts` (shared); `home-zone.test.ts` and
`timestamp`-based cases in `drawer-times`, `folder` and `leaf` (org);
`home-zone.test.ts` in the desktop (a folder written in Lisbon opened on
Cape Verde time: its files unchanged, a row trashed at 16:30 there written
17:30, a file changed while closed read by heading in Lisbon's time, a
month rendered alone, an index read in Cape Verde time read again with an
edit it held unsaved kept, and a folder with no zone taking the Mac's);
the writer's walk run a second time, 500 steps, with the workspace in
Lisbon and the process on Cape Verde time.
