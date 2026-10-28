# EA12 — The folder of org files

The efficiency refactor's twelfth stage, after EA11
([`efficiency-refactor.md`](./efficiency-refactor.md), EA12). It takes E7,
every save rewrites the whole org file, the idle check (a full render at
every quiet stretch, 1.3 s at 100k, E1), History per file, and the answers
to the refactor's questions 6 (keep Org) and 7 (the drawer trimmed). Size
XL; the plan splits it once the layout is settled: the writer and the open,
History, then what reads the folder.

**Status: begun 2026-10-28.** Decide first answered the same day, after
the measurements: **by month** (The choice, at the end). The build's
sections follow.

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
the improvement needed. In showoff the Library holds 89% of the bytes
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

**The shapes.** `pnpm grow-workspace` grew showoff to 100,703 blocks (a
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
