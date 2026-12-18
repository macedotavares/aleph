# Aleph Efficiency Audit — the ledger

> **Reference since 2026-12-13** (`docs/plans/lighter-process.md`, item 8): its open findings are backlog items labelled `ledger:efficiency`, and "what's next?" reads the backlog alone. This file keeps what was measured and how. EA15's finish-line run at a million blocks (2026-12-03 and 04) measured every gesture; what it missed is E111 to E120, each an item, and E121 and E122's open parts are #1415 and #1491. The findings before it are fixed or folded into those, whatever their headings say.

> **Living document.** Every read and write Aleph makes that its work
> doesn't need, counted per gesture at four sizes, with its cause and the
> direction of its fix. The plan and the instrument are
> [`plans/efficiency-audit.md`](./plans/efficiency-audit.md); this is what
> they found. Kept as [`architecture-audit.md`](./architecture-audit.md)
> is: a fixed finding is marked `(✅ fixed <date> <commit>)`, never
> deleted, and its numbers are measured again.
>
> **For future sessions:** read this before adding a read or a write path,
> a background job, or anything that runs per row or per write; and when
> the user asks "what's next?", alongside the roadmap and the other two
> ledgers.

Measured again 2026-10-22 (EA3) at 5,526, 25,907, 51,417 and 102,477
blocks, the grown workspaces carrying evalspace's 668 versions of History;
each finding EA3 fixed gives its numbers then. Measured again 2026-10-23
(EA4), the same workspaces with the same 13 rows in each trash: E4 gives
its numbers then. Measured again the same day (EA5), on the same
workspaces: E2 gives its numbers then. Measured again 2026-10-24 (EA6), on
the same workspaces: E9, E10 and E11 give their numbers then, and E2 its
whole lists. Measured again 2026-10-26 (EA9), the same workspaces, by a
probe of its own: E12 and E13 give their numbers then. Measured again
2026-10-27 (EA10) at every gesture, on the same grown workspaces without
History or trash: E9, E18 and To check give the long lists' numbers then.
Measured again 2026-10-29 (EA12a, on its branch) at every gesture, on the
same workspaces as folders of org files (28, 76 and 124 files at 6k, 25k
and 50k): E1's idle check, E7 and E8 give its numbers then.
Measured again 2026-11-14 (EA15a,
[`plans/ea15-the-budgets.md`](./plans/ea15-the-budgets.md)) at every
gesture, at 6,474, 30,674, 103,274 and 502,574 blocks, each grown with its
last 100 versions of History, and a second session on the folder standing
for a second computer: [EA15a, measured](#ea15a-measured-2026-11-14) gives
every gesture, E21 and E22 their numbers then, and E28 to E35 are its
findings. A million blocks didn't open (E28).

Last full measure: 2026-10-21 (EA2), on the packaged app with
`ALEPH_AUDIT=1`, at 5,478 blocks (a copy of evalspace), 25,772, 51,157 and
101,917 blocks (evalspace grown by `pnpm grow-workspace`). The target, set
the same evening: **1,000,000 blocks, every gesture a quarter of a second
or less** (the plan, "Your answers, 2026-10-21, the evening").

To measure again:

```sh
cd packages/desktop
electron-vite build && electron-builder --mac --dir -c.directories.output=<dir>   # a build apart from the Aleph in use
AUDIT_APP=<dir>/mac-arm64/Aleph.app/Contents/MacOS/Aleph AUDIT_LABEL=6k pnpm efficiency
AUDIT_APP=… AUDIT_WORKSPACE=<grown folder> AUDIT_LABEL=25k pnpm efficiency
pnpm efficiency:report                       # every gesture, one row a size
pnpm efficiency:report --gesture "the Trash" # one gesture: calls, statements, files, scopes, renders
```

## Reading the numbers

- **busy** runs from the gesture to the last work it caused, in the main
  process or the window. A gesture that saved has its save's later work on
  a line of its own, `<gesture>, after`: the phone's snapshot 10 s after
  the last save, the idle check and History's commit at 30 s.
- **Counts are exact and repeat run to run**; times move with the machine's
  load. The runs shared the machine with an Aleph in use.
- **The grown workspaces repeat evalspace's Library**, its search nodes
  included: 61, 221, 421 and 821 search nodes at the four sizes. A total
  over every search node overstates the large sizes; the cost of one query
  is the honest figure, and it is given.
- **They have no History**, so the Trash, which reads History, is measured
  at evalspace's size alone.
- **Not measured**: what iCloud uploads of what Aleph writes into the
  folder (since 2026-10-21 the workspace is in iCloud Drive), the semantic
  worker's own reads and writes (it is another process; its CPU is
  counted), and the phone.
- **Projections to 1,000,000 blocks** take the per-run cost as growing
  with the workspace, as every statement below did from 6k to 100k.

## The ledger, by cost and how often

| | Finding | 6k | 25k | 50k | 100k | How often |
|---|---|---|---|---|---|---|
| E1 | A save's later work: the phone's snapshot runs every search node, on the main process, and History waits behind it (History's wait ✅ fixed 2026-10-22; the searches ✅ fixed 2026-10-26) | 0.6 s; 0.06 s since | 8.9 s; 0.4 s since | 38 s; 1.0 s since | 198 s; 2.5 s since | every pause in writing, every open, reload and capture |
| E2 | Statements that read a whole table, per row or per write (✅ fixed 2026-10-23; the whole lists read by change since 2026-10-24) | 0.6 ms a reference count; 0.02 ms since | 3.1 ms; 0.02 ms since | 6.3 ms; 0.02 ms since | 17.7 ms; 0.02 ms since | every row on screen, every write |
| E3 | The Graph lays itself out on the window's main thread, and goes on after you leave it (the plain half ✅ fixed 2026-10-22; ✅ fixed 2026-11-13, EA14) | 0.4 s | 6 s + a 45 s tail | 11 s + 140 s | 23 s + ~7 min; since, a first layout of its 29,787 nodes from nothing in 15 to 17 s, the window held once as the Graph opens (76 to 86 ms) and never while it lays out, leaving it nothing | every visit to the Graph |
| E4 | The Trash reads every past version back from History (✅ fixed 2026-10-23) | 14.6 s, 1.9M statements; 6.9 s on 2026-10-22; 0.35 s since | 23 s with a grown History; 0.34 s since | 32 s, a 1.2 GB heap; 0.34 s since | 69 s, a 1.6 GB heap; 0.50 s since | every visit, and every refresh while it shows |
| E5 | Writes that change nothing, and saves that write the whole file anyway (✅ fixed 2026-10-22) | 2 MB | 9.5 MB | 19 MB | 38 MB | every open and every visit to the Calendar |
| E6 | Live search reruns every search node on screen at every write (✅ fixed 2026-10-26) | 8 ms a query; no query since | 27 ms; none since | 47 ms; none since | 79 ms; none since | every write, per search node in view |
| E7 | Every save rewrites the whole org file, into the synced folder (✅ built 2026-10-29, EA12a; by file from the index, EA12b) | 2 MB; 43 KB since | 9.5 MB; 43 KB since | 19 MB; 43 KB since | 38 MB; not measured since | every save |
| E8 | A change from outside rebuilds the whole index (✅ fixed 2026-10-28; read by file 2026-10-29, on the `ea12a` branch) | 5.3 s; shown in 0.74 s since, the reload 0.04 s by file | 6.7 s; 2.27 s since, 0.08 s by file | 11 s; 2.24 s since, 0.10 s by file | 60 s; not measured since | every outside edit |
| E9 | Each row reads for itself as it mounts (✅ fixed 2026-10-24; a search's results 2026-10-26; a long list's rows 2026-10-27) | 507 calls a page; 38 since | 507; 38 since | 507; 38 since | 507; 38 since | every page, every expand |
| E10 | One row's change renders the whole page (✅ fixed 2026-10-24) | 1,257 renders; 22 since | 1,257; 22 since | 1,257; 22 since | 1,855; 22 since | every open and close of a row |
| E11 | Refreshes of everything (✅ fixed 2026-10-24; a live reload's 2026-10-28) | 219 calls an undo; 31 since | 252; 31 since | 293; 31 since | 363; 31 since | undo, redo, restore, a capture, a reload, about 55 sites |
| E12 | The semantic index's first build (✅ decided and built 2026-10-26: in the background band, lifted while you're away) | 5 min of CPU; 1.7 min since, 35 s lifted | 27 min; 7.8 min, 2.9 min lifted | 58 min; 16 min, 5.7 min lifted | 2 h; 35 min, 12 min lifted | once per workspace and model |
| E13 | The semantic pass after every save reads every document (✅ fixed 2026-10-26) | 0.14 s of CPU; a pass of one document since, 0.08–0.10 s | 0.81 s; 0.05–0.09 s | 1.43 s; 0.05–0.06 s | 3.07 s; 0.10–0.11 s | every save |
| E14 | A new build rebuilds the whole index (✅ fixed 2026-10-28: a new load's, behind the window) | 3.6 s; none since | 4.6 s; none | 7.7 s; none | 17.4 s; none | every update of the app |
| E15 | At rest, the caret's breath keeps the window drawing (accepted) | 3.5 s of CPU a minute | | | | every minute the caret sits in a row, Aleph in front |
| E16 | Every row the caret settles in reads the whole graph's membership (✅ fixed 2026-10-24) | 11–23 ms, 176 KB sent | 44–70 ms, 724 KB | 75–126 ms, 1.4 MB | 158–248 ms, 2.8 MB; 0.01–0.03 ms a block since | every row the caret settles in: the arrows, Enter, Tab, a paste, a delete, Cmd+F |
| E17 | Each re-test lists the Calendar (✅ fixed 2026-10-26) | 14 ms a typed word; 0.5 ms since | 32 ms; 1.4 ms since | 51 ms; 2.6 ms since | 101 ms; 5.4 ms since | every write, at each kept query it reaches |
| E18 | A list past 32,764 rows can't be read (✅ fixed 2026-10-27) | the Library's 1,447 rows | | | the Library's 27,423 rows; about 125,000 blocks reach the limit; read 500 rows at a time since | every open of such a list, every delete of a tag on that many rows |
| E19 | A short search lists every match before keeping 40 (✅ fixed 2026-10-27) | a picker's "p" 6.9 ms; 3.4 ms since | 70 ms; 8.8 ms since | 90 ms; 9.2 ms since | 203 ms; 10.5 ms since | every keystroke in a picker or Cmd+F, a short query most |
| E20 | History's copy in the folder is written whole, and grows with every version (✅ fixed 2026-11-04 c3566713) | 5.5 MB, evalspace's 1,354 versions; 45.3 MB in 0.75 s for its 1,569 on 2026-11-04, a month's 1.6 MB in 0.3 s since | not measured | not measured | not measured | each bundle write: every History timer with a new version, and every close |
| E21 | Another device's large change is taken in one pass on the main process (found 2026-11-08, EA13d; a change past 512 KiB lands in steps since 2026-11-15, EA15b part 8c; built 2026-11-27 on the branch `ea15b-7`, EA15b part 7: a change of 16 KiB or more lands in units of 25 ms, the gate's size waiting for an answer) | 0.46 s, a Reset layout of 2,503 nodes; a tag deleted from 275 rows taken in 0.42 s (EA15a) | 2.3 s, 10,032 nodes; 1,375 rows 1.7 s; since, at 28k, a tag deleted from 774 rows lands in 24 steps, the longest hold 44 ms | 3.2 s, 17,575 nodes; since, at 56k, 2,043 rows in 65 steps, 78 ms | 5.5 s, 34,543 nodes; 4,675 rows 9.0 s; at 500k, 22,825 rows 139 s; since, 4,164 rows in 158 steps, 81 ms, and a page gaining 1,000 rows one hold of 232 to 237 ms (E76) | every take of another device's Reset layout, and of any write that touches as many rows |
| E22 | A rename of a node many values name rewrites each value's label, at every save of its text (found 2026-11-09, EA14b) | 0.21 s, a node 762 values name (EA15a) | 1.8 s | not measured | 1.4 s, a node 12,906 values name; 18.5 s with the kept searches' re-tests counted (EA15a); at 500k 529 s, the gesture 17.5 minutes whole | every save of such a node's text: a word typed in it |
| E23 | A page that gives way to another lays the page out once for each row that leaves, and once for each note that comes; a search node's page reads its rows after it opens (✅ fixed 2026-11-11) | a pinned page of 30–50 rows whole 75–500 ms after the click, the window frozen 0.13–0.35 s; whole in 18–92 ms since, its longest frame 20–81 ms | the same: it grows with the page's rows alone | the same | the same | every page change, a list arriving, a long list's window scrolled |
| E24 | A run of the whole graph's places saved one row at a time, into the shared document and its log (✅ fixed 2026-11-12, EA14d part 5) | not measured | not measured | not measured | 0.7 s in one task, then 1.7–6.9 s for the document and 5.3 MB of log; 0.09–0.10 s since, in pieces of 25 ms at most, nothing in the document | every whole layout: a first layout, Reset layout, a flipped switch, a force slider |
| E25 | The document's log step reads in everything still waiting, in one task (found 2026-11-12, EA14d part 5's measure; ✅ fixed 2026-11-22, EA15b part 3) | not measured | not measured; since, 2 ms at 28k after a tag comes off 1,480 rows | 395 ms at 56k after a tag came off 2,920 rows; 3 ms since | seconds, a second after any write of 100,000 rows; 1,866 ms after a tag came off 5,110 rows; 7 ms since | a second after every write of many rows: a large paste, a delete of a tag many rows carry |
| E26 | Every connection keeps SQLite's default page cache, 2 MB (found 2026-11-12, EA14d part 5's measure) | not measured | not measured | not measured | 15.4 s for 500,000 rows written by id, 8.2 s with 64 MB | every write of many rows by a key in no order |
| E27 | At a million nodes, each read-back of a run's places waits for the GPU's process, behind the frames the GPU hasn't drawn (found 2026-11-13, EA14d part 6) | none | none | none | none; at 340,000 nodes none, at a million 4 to 8 waits of 100 to 160 ms in a minute and a half's run | four times a second while a run of the whole graph moves past about 500,000 nodes |
| E28 | A million blocks can't be opened: the main process and its worker threads share one heap of about 4 GB (found 2026-11-14, EA15a) | opens | opens | not measured | opens; at 500k a worker thread ran out a minute after a tag deleted from 22,825 rows, and Aleph quit; at a million the first open ran out after 5¾ minutes | the first open of a large workspace, and any large write after it |
| E29 | The first open and a second computer's join hold the main process from start to end (found 2026-11-14, EA15a) | the open 4.8 s, the join 4.4 s | 5.7 s, 9.6 s | not measured | 21 s, 36 s; at 500k 133 s and 257 s | every first open, every rebuild, every computer's first join |
| E30 | A save renders its whole file (found 2026-11-14, EA15a) | a Tab 63 ms | 157 ms | not measured | 397 ms, its file 4.9 MB; at 500k 2.0 s, and 1.8 s again at the idle check, its file 24 MB | every save of a row in a large file: a pause in typing, Tab, a tick, a tag, an undo |
| E31 | A live reload reads its whole file, twice (found 2026-11-14, EA15a; ✅ fixed 2026-11-22 for a change of few headings, EA15b part 4, and 2026-11-25 for a change of thousands, part 4b; what a try reads cut down 2026-11-26, part 4c; two tries and no Library month read whole since part 4d the same day, measured at 28k and 56k) | 0.12 s | 0.27 s; since, at 28k with a 5.5 MB file, 92 to 150 ms | not measured; since, at 56k with a 10.9 MB file, 118 to 169 ms | 0.71 s; with a 19 MB file 1.7 to 2.9 s, 91 to 145 ms since; a change of 4,758 headings 1.6 to 12.2 s a hold, 132 to 204 ms since part 4b, landed in 5.3 to 8.7 s with a heap of 316 to 438 MB since part 4c; at 500k 3.1 s and a 742 MB heap | every edit of a large file outside Aleph |
| E32 | A relaunch on the kept index settles whole tables (found 2026-11-14, EA15a; ✅ fixed 2026-11-27, EA15b part 6) | 0.22 s, 5 whole reads | 0.23 s, 3; since, at 28k, a hold of 171 to 190 ms with no whole read and no row written | not measured; since, at 56k, 165 to 186 ms, none and none | 0.55 s, 3, and 12,614 rows rewritten at a launch that followed a tag's delete; since, 177 to 179 ms, none and none | every launch |
| E33 | A large write of your own holds the main process for its whole length (found 2026-11-14, EA15a; ✅ fixed 2026-11-22, EA15b part 3) | a paste of 1,000 rows 0.72 s; a tag deleted from 275 rows 0.28 s | 0.83 s; 1,375 rows 1.0 s; since, at 28k, the longest hold 91 ms for the paste and 121 ms for 1,480 rows | not measured; since, at 56k, 97 ms and 119 ms for 2,960 rows | 1.2 s, then 2.4 s for its later work; 4,675 rows 5.0 s; at 500k the paste 2.6 s then 16.8 s, and 22,825 rows past the probe's 30 s; since, at 100k, 98 ms for the paste and 190 ms for 5,180 rows, each save 6 to 27 ms on the main process; 500k not run since | every large paste, a tag deleted from many rows, an undo of either |
| E34 | A long list counts its whole length at every open (found 2026-11-14, EA15a; ✅ fixed 2026-11-22, EA15b part 5b) | the Library 22 ms | 17 ms; since, at 28k, no count: the Library's first open 1,579 statements in 25 ms | not measured; since, at 56k, no count: 1,621 statements in 19 ms | 25 ms; at 500k 276 ms, its count 273 ms; 100k not run since | every open of a list past 500 rows |
| E35 | The first calendar picker after a load counts every day (found 2026-11-13 with v27, measured 2026-11-14, EA15a) | 15 ms | 46 ms | not measured | 110 ms; at 500k 541 ms, 60,518 statements | once after each load or rebuild |

Each finding below gives its numbers, its cause in the code, the
direction of its fix and the test that will hold it. The fixes are planned
in [`plans/efficiency-refactor.md`](./plans/efficiency-refactor.md)
(2026-10-22), which added E13 and E14 from EA2's own runs.

---

### E1 — A save's later work: the snapshot runs every search node, and History waits behind it *(critical)*

Ten seconds after writing stops, the desktop builds the phone's snapshot
(M2): the whole graph, and the results of every search node, written whole
to `.aleph/snapshot.json`. It runs on the main process, statement after
statement, so every call from the window waits behind it. History's commit
at 30 s hands the whole file to `git hash-object` through a pipe the main
process's event loop feeds, so it waits too.

| | 6k | 25k | 50k | 100k |
|---|---|---|---|---|
| The snapshot | 0.6 s | 8.9 s | 37.8 s | 198 s |
| Search queries run, and each one's time | 61 × 7 ms | 221 × 35 ms | 421 × 79 ms | 821 × 222 ms |
| Written into the folder | 2.8 MB | 13.3 MB | 26.5 MB | 52.9 MB |
| History's commit | 0.09 s | 0.2 s | 15.2 s | 147 s |
| `hash-object` alone, outside the app | 0.04 s | 0.12 s | 0.22 s | 0.43 s |
| The idle check (a full render, hashed) | 0.07 s | 0.2 s | 0.4 s | 1.3 s |

While it runs, a call from the window waits: at 100k the probe's
`semantic_status` calls took 440 ms each on average. At 1,000,000 blocks a
query projects to about 2 s, so even evalspace's 61 search nodes would cost
two minutes after every pause.

**Cause.** `org-sync/snapshot.ts` (`buildSnapshot`, `searchResults`);
every query scans the workspace (E2); all of it synchronous on the main
process. **Fix**, as answered: the snapshot written as what changed, and
search results kept current by the machinery of E6, off the main process.
History's commit reads its text without waiting on the snapshot.
**Test**: a one-word edit's later work runs only the search queries its
write could change and writes only what changed, counted.

Found again 2026-11-14 (EA15b, part 1c): the promises' `writeFile` writes
512 KiB a request and waits a turn of the event loop for each, so a text
written through it waits as the pipe did, 2.1 s for 10 MB with the loop
held. `writeWhole` (`workspace-folder.ts`) writes a file in one request;
the saves and History's commits use it.

**History's wait ✅ fixed 2026-10-22** (EA3, ead88f8e, 3ebf278a): git
reads the commit's text from a file in app data, one for each of its
drivers, and a text HEAD holds is checked by its blob id, worked out in the
process, with nothing written. A save's commit during the snapshot, measured
again with a grown History:

| | 6k | 25k | 50k | 100k |
|---|---|---|---|---|
| History's commit, EA2 | 0.09 s | 0.2 s | 15.2 s | 147 s |
| History's commit, EA3 | 0.10 s | 0.26 s | 1.6 s | 5.4 s |
| of it, `hash-object` | 0.03 s | 0.10 s | 0.37 s | 1.1 s |

The commit's other steps still take a turn of the event loop each, between
the snapshot's queries: the rest of the 1.6 s at 50k and of the 5.4 s at
100k. The snapshot itself,
the rest of E1, is EA8's. `workspace-history.test.ts` commits 10 MB while
the loop is held 50 ms at a time: under a second, where it took 5 s.

**The snapshot's searches ✅ fixed 2026-10-26** (EA8: 06b79d0f, ba8781f8,
50a316c3, 737e8b3a, a195d1c7; `plans/ea8-search-kept-current.md`):
every search node's results are kept and re-tested by change, a query run
whole goes to the search thread, and a snapshot asks again only the nodes
a change set named. Its searches, timed by its own log in the probe's
runs:

| | 6k | 25k | 50k | 100k |
|---|---|---|---|---|
| After each pause, EA6 | 0.23–0.43 s | 7.6–12.6 s | 32–55 s | 162–265 s |
| After each pause, EA8 | 0.06 s | 0.37–0.44 s | 0.97–1.29 s | 2.35–3.05 s |
| The first, at open, EA8 | 0.53 s | 4.7 s | 9.5 s | 21.9 s |

What a run after a pause still costs is the nodes named at every write,
those by meaning and those reading the clock or past a block, run whole.
Measured by node on 2026-10-26 and planned as P5
([`plans/p5-every-search-node-kept.md`](./plans/p5-every-search-node-kept.md)):
a node by meaning took 15 to 26 ms of the main process at every size,
and Descendant of X about 2.5 ms for each 1,000 rows under X. Done within
7 days took 3.3 / 8.3 / 21 / 68 ms of the search thread because its run
read every block, the time clause's window wrapped in a DISTINCT SQLite
served by scanning `blocks` (fixed in 0373a269: 0.2 ms with an empty
window at every size). The measure also found E17. **Since P5 (shipped
2026-10-26)** the relations past a block and the queries by meaning are
kept by change, and a pause runs only the clock's queries whole, each
bounded by its window.

**The idle check by file** (EA12a, 2026-10-29, on the `ea12a` branch,
`plans/ea12-the-folder-of-org-files.md`): it renders only the files the
saves wrote since it last ran, each alone from the index. Measured in the
probe, 30 s after each gesture:

| | 6k | 25k | 50k |
|---|---|---|---|
| The idle check, a full render (above) | 0.07 s | 0.2 s | 0.4 s |
| After any other write of the probe | 17–34 ms | 22–36 ms | 28–58 ms |
| After a write to the Library's month, first build | 142 ms | 559 ms | 1,227 ms |
| The same, read a level at a time (3edbe264), outside the app | 67 ms | 349 ms | 627 ms |

The grown workspaces made their copies of evalspace's pages in one month,
so `library/2026-10.org` holds 2,800, 12,500 and 22,300 of their blocks,
about 45%: a write to it costs more than a full render. The first build
read each block of the file with a statement of its own (121,000 at
50k); the walk now reads a level at a time (187). A file costs about 28
µs a block, a full render 8: the check wins wherever the files it renders
hold less than about a quarter of the workspace. A month of a real
Library holds the pages made in it, so the share falls as the workspace
grows.

**A small file read alone reads only its own blocks** (540ec1bf,
2026-10-29): at 100k the check read about 60,000 blocks for a month of a
few KB, 0.7 s a file, its level-by-level read going ahead into every
sibling list on the way down; 7 ms since.

**The snapshot on a thread of its own** (EA12b, 2026-10-29,
`plans/ea12-the-folder-of-org-files.md`): built from a read of the index
and written there, the main process running only the search nodes it
names. Built and written, the log's line, which now times the thread:
111 → 158 ms at 6k, 414 → 1,068 ms at 50k, on another core; the main
process's share was the whole of it before (E1's table above: 0.7 s at
100k after each pause).

### E2 — Statements that read a whole table, per row or per write *(critical)*

The counters ask SQLite for each statement's plan; these scan a whole
table, so their cost per run grows with the workspace. They are why the
same gesture, making the same calls, is 5 to 45 times slower at 100k.

| Statement | Where | 6k | 25k | 50k | 100k | Runs in the catalogue |
|---|---|---|---|---|---|---|
| A row's reference count (FTS and placements) | every row on screen | 0.6 ms | 3.1 ms | 6.3 ms | 17.7 ms | ~970 |
| Who links to a block, by `instr(content, '[[id:…')` | a row's children, the snapshot, moves and deletes | 0.7 ms | 3.0 ms | 6.0 ms | 17.2 ms | 37 → 511 |
| A search node's query, in update order | every search node shown, the snapshot | 8.3 ms | 27 ms | 47 ms | 79 ms | ~95 |
| Inverse relations, references by field | every node page | 1.2 ms | 7.4 ms | 18 ms | 39 ms | 103 |
| Tag lineage counts | a row's tags, lists | 0.15 ms | 0.67 ms | 1.4 ms | 3.2 ms | ~3,300 |
| The walk of every live block (`WITH RECURSIVE live`), for the Library's filing | every tag, move, delete and restore | 13 ms | 60 ms | 131 ms | 282 ms | 12 |
| Whole lists read at every refresh: tagged blocks, clippings, file nodes | every write that reaches the window | 2–3 ms | 5–8 ms | 13–20 ms | 22–93 ms | 16 each |

What it does to gestures that make the same number of calls at every size:

| Gesture | 6k | 25k | 50k | 100k |
|---|---|---|---|---|
| Home | 0.3 s | 1.0 s | 2.1 s | 4.2 s |
| A page (67 rows) | 0.4 s | 0.6 s | 1.3 s | 4.0 s |
| A tag's page (202 rows on screen) | 0.6 s | 1.6 s | 2.9 s | 7.4 s |
| The Library | 0.3 s | 1.0 s | 3.0 s | 13.4 s |
| Cmd+Opt+→ | 0.9 s | 1.4 s | 2.9 s | 7.3 s |
| Undo | 1.4 s | 1.5 s | 2.7 s | 5.2 s |

**Fix.** A table of links (from, to), kept on write, for every "who links
here"; an ancestors table, or a live flag kept on write, in place of the
recursive walk; counts kept on write; search queries that use indexes on
their tags, fields and kinds, with the scan in update order only as a last
resort. **Test**: a budget that fails when a statement on a gesture's
path scans `blocks` or `placements` whole (the counters report `scans`).

**✅ Fixed 2026-10-23** (EA5: 20a162c6, d3122247, a13e6c1d, cd50ea52,
0e30c541, 612e79bf, e4cc5b62; after its probe, f5069a30): the links kept on
write, liveness asked of the ids at hand, a search query that starts from
the clause that looks up the fewest blocks, a tag's page and the @ menu read
by index (`statement-scans.test.ts`). Measured again at the four sizes, the
statements of one call:

| Call, ms each | 6k | 25k | 50k | 100k |
|---|---|---|---|---|
| A row's reference count | 0.65 → 0.02 | 2.9 → 0.02 | 5.8 → 0.02 | 16.4 → 0.02 |
| Inverse relations | 1.2 → 0.02 | 7.0 → 0.02 | 17 → 0.02 | 36 → 0.03 |
| Tagging a row | 19 → 1.4 | 56 → 2.4 | 126 → 1.7 | 259 → 1.7 |
| Deleting a row | 30 → 1.3 | 112 → 1.2 | 261 → 0.9 | 602 → 2.6 |
| Restoring it | 12 → 2.0 | 70 → 2.6 | 147 → 2.6 | 285 → 3.1 |
| A tag's page | 64 → 4.4 | 305 → 16 | 592 → 29 | 1,830 → 65 |
| A search node's query (Home's) | 9.0 → 4.1 | 36 → 16 | 51 → 31 | 100 → 47 |

And the gestures, their SQL time:

| Gesture, SQL ms | 6k | 25k | 50k | 100k | Felt at 100k |
|---|---|---|---|---|---|
| A tag's page | 290 → 44 | 1,285 → 77 | 2,463 → 111 | 7,530 → 186 | 8.0 → 0.6 s |
| The Library | 80 → 18 | 894 → 93 | 2,578 → 153 | 11,718 → 343 | 12.2 → 0.8 s |
| Cmd+Opt+→ | 282 → 36 | 1,288 → 47 | 2,696 → 50 | 6,815 → 65 | 7.0 → 1.0 s |
| A day | 27 → 8 | 112 → 14 | 239 → 18 | 800 → 25 | 0.83 → 0.15 s |
| Deleting a row | 114 → 49 | 369 → 105 | 702 → 157 | 1,516 → 358 | 1.1 → 0.4 s |
| Typing a word | 76 → 48 | 255 → 87 | 392 → 178 | 711 → 224 | 0.65 → 0.63 s |
| A filed phone capture | 264 → 179 | 906 → 514 | 1,962 → 1,060 | 49,503 → 2,328 | |
| A page | 132 → 84 | 570 → 347 | 1,077 → 679 | 2,693 → 1,434 | 2.8 → 1.7 s |
| Home | 183 → 123 | 983 → 607 | 1,954 → 1,317 | 3,683 → 2,700 | 3.0 → 2.7 s |
| Undo | 229 → 159 | 843 → 489 | 1,631 → 943 | 4,346 → 2,226 | 3.9 → 3.0 s |

- **What the probe left, and f5069a30 took**: the last three still grew,
  almost all of it one statement, a tag's count of its carriers, run on
  every list read, tags or none, counting every carrier of every tag before
  keeping the list's: 1,400 of a page's 1,434 ms at 100k, 2,067 of Home's
  2,700, 1,742 of undo's 2,226, 1,506 of the Tags page's 1,633. It now asks
  which ids are tags and starts from them: a list with no tag counts
  nothing, and the Tags page's list takes 42 ms where it took 1.4 s, timed
  on the 100k workspace by a script. EA6's probe measures these gestures
  again.
- **What EA5 cost, and f5069a30 took back**: the links' triggers ran for
  every row a load wrote, 3.6 s more SQL in a load at 100k (`open, index
  built`; `a live reload` with it). The load now fills the links in one
  statement after its rows: a load of the 100k workspace takes 13.7 s where
  it took 16.5 s, timed by a script on the same file.
- **Left**: a search node's query still grows (EA8: ✅ 2026-10-26, kept and
  re-tested by change, a whole run on the search thread); a tag's page reads
  every carrier of the tag, 65 ms at 100k (EA10: ✅ 2026-10-27, by window,
  its ids ordered first since d4f38107); the whole lists
  read after every write, the tagged blocks, file nodes, clippings and the
  calendar's days (EA6, read since only when a change set names them: a
  typed word reads none of them, where it read 2.9 MB of them at 100k; the
  tagged blocks' list went on 2026-10-24, a link's tint coming with its
  row's read, 03daa5bc, and the other three stay whole lists, EA6's
  Question 3); the Graph's whole-table reads (EA14), and the graph's
  membership read at every row the caret settles in (E16).

### E3 — The Graph lays itself out on the window's main thread, and goes on after you leave it *(critical at scale)*

| | 6k | 25k | 50k | 100k |
|---|---|---|---|---|
| The Graph's own long tasks | 0.4 s | 6.2 s | 10.6 s | 23.3 s |
| Long tasks in the gestures that followed it | none | 14 s, 26 s, 5 s | 40 s, 78 s, 25 s | about 7 minutes |

At 100k the window was so busy after leaving the Graph that the Trash's
button and the arrows' first row couldn't be reached in 30 s; the arrows
carried 338 s of long tasks and opening one row 59 s. The arrows themselves
cost 37 to 41 calls at every size and 0.5 s at 6k.

**Cause.** `GraphView.tsx` runs a d3-force simulation on the window's main
thread; `App.tsx` keeps the view mounted, hidden, after you leave
(`graph-keeper`), and the simulation stops only at unmount. **Fix**: the
simulation pauses when the view hides (plain); the layout moves to a
worker; at 1,000,000 blocks the Graph needs another way to show the graph,
a product decision. The probe missed the tail: it counted the window quiet,
since the simulation neither commits nor refreshes. Its quiet will count
long tasks too.

**The plain half ✅ fixed 2026-10-22** (EA3, 909f319e, aa910ec3): the
layout stops where it stands at the commit that hides the view, nothing is
painted while it's away, and it goes on when the view shows. The probe now
counts long tasks in its quiet and measures the Graph last, so the
layout's whole cost lands in its own gesture, with leaving it measured over
the ten seconds after:

| | 6k | 25k | 50k | 100k |
|---|---|---|---|---|
| The Graph, its own long tasks | 0.5 s | 63 s | 64 s | 74 s, still settling when the probe gave up at a minute |
| Leaving it: busy, and its long tasks | 0.3 s, none | 17 s, 15.7 s, before the rest moved to the commit (aa910ec3) | 6.0 s, 4.6 s | 18.7 s, 15.3 s |

Leaving still costs the tick of the layout in flight, up to 5.5 s at 50k,
and the page you go to: Home's reads at 50k (E2). At 100k a tick can hold
the window 20 s, and leaving carries two long tasks of 7.6 s: the tick in
flight, and one more, a second tick or Home's first render (1,286 rows
mounting, 3 s of related blocks), which the probe can't tell apart. The other half, the
layout off the window's thread and the Graph opening on a neighbourhood, is
EA14's. `e2e/graph-rest.spec.ts`.

**Measured for EA14, 2026-11-08** (EA14a, at your answer that the Graph
works whole at every size; `plans/ea14-the-graph-at-a-million.md`): the
kept graph as blobs opens in 26 ms at a million nodes; cosmos.gl's layout
on the GPU steps 40 to 80 times faster than today's; the far view of a
million draws every node in 55 ms a frame on an M4, and needs a level of
detail; the label pass grows with the square of the nodes (53 s at 100k).

**EA14b, 2026-11-09**: the graph is kept in the index by its writes, and
the Graph opens from it. At 100k its read takes 1–2 ms (was 1.0 s to sort,
35 MB of JSON and 0.28 s of the window's comparison at every settle), and a
write's settle 0.1–1 ms. The label pass, the drawing and the layout on the
window's thread are EA14c's and EA14d's.

**The label pass in motion, 2026-11-09** (your report: the dots moved in
jumps after Reset layout and under a drag). At evalspace's 2,494 nodes, in a
window 1582 × 1035 at 2×, each pass held the window 150–550 ms, and while
the layout moved it ran every 400 ms: the screen changed a few times a
second. The pass now reads the room from the label floor up (0.6×, below
which no label shows), which cuts the pairs it compares, and while the
layout moves it runs on a thread of its own (`lib/graph-label-worker.ts`).
Reset layout: 13 frames over 50 ms became 3, all at the click (the scene
built again, 0.4 s); a drag and its settle: 16 became one, before the
press, where the probe's profiler starts. What is left
is the layout's own step, about 16 ms at that size, EA14d's.

**✅ Closed 2026-11-13, EA14** (`plans/ea14-the-graph-at-a-million.md`,
Part 6). The Graph opens from the kept graph by slot, draws on the GPU, and
lays out on the GPU in jobs a frame's budget holds, a first layout past
20,000 nodes in levels, its finish on a thread of its own. Probed at 100k
(evalspace grown to 100,998 blocks, 29,787 nodes) in the packaged app, a
first layout from nothing: the Graph's scene ready 33 ms after the click,
the window held once as it opens (86 ms: the drawing made and the layout's
start; 111 and 78 ms before part 6's palette), then not once in the 17 s
the layout takes, no frame past 19 ms; leaving it, no long task. Opened
again on its kept places: no layout, one long task of 76 ms. The window
362 MB, its GPU 113 MB. A new build's first open can compile its shaders
cold, two tasks of about 0.5 s, once. At a million nodes, in
the measure's harness, the frames hold (slowest 5% 18.6 ms) and the memory
too (1.13 GB, the window and the GPU, against 1.5); what waits is E27.

### E4 — The Trash reads every past version back from History *(critical)*

Opening the Trash at evalspace's size: 100 calls, **1.9 million statements**,
7.5 s of SQL, 64 `git cat-file`, 14.6 s busy. It loads 38 past versions of
the workspace into scratch indexes to find what each trashed row looked
like. The cost grows with History's length times the workspace's size, and
the grown workspaces, having no History, can't show it. While it shows, a
refresh of everything lists again: 13.7 s inside one live reload.

**Cause.** `services/trash-view.ts` (`listTrashEntries`) through
`history/version-indexes.ts`. **Fix**: the entries kept in the index and
in `.aleph/trash.json`, which V2 already keeps (plain). **Test**: opening
the Trash runs no git command and a number of statements independent of
History's length.

**With a History at every size** (2026-10-22, EA3's grown workspaces carry
evalspace's 668 versions): the Trash costs 6.9 / 23 / 31.7 / 69 s at 6k /
25k / 50k / 100k, all of it `list_trash_entries` on the main process,
reading 13 past versions back with `git cat-file`. The main process's heap
reaches 280 MB, 647 MB, 1.2 GB and 1.6 GB while it does. EA2's 25k and 50k figures had no History,
and carried the Graph's layout, which ran on into the gesture after it.

**✅ Fixed 2026-10-23** (EA4, 165b09b2, 3cd10e2d, 4e72c0fe): a trashed
block keeps its rows in the index across opens, and `.aleph/trash.org`
holds them as Org, which a rebuild loads with the org file
([`plans/ea4-trash-from-the-index.md`](./plans/ea4-trash-from-the-index.md)).
The Trash lists from the index, with no read of History. Measured again
on the same workspaces, each trash holding the same 13 rows, the index
built from the folder at the run's open, as after a new build:

| Opening the Trash | 6k | 25k | 50k | 100k |
|---|---|---|---|---|
| Felt, EA3 | 6.9 s | 23 s | 31.7 s | 69 s |
| Felt, EA4 | 0.35 s | 0.34 s | 0.34 s | 0.50 s |
| Statements, EA3 | 865,767 | 1,879,180 | 3,723,793 | 7,412,928 |
| Statements, EA4 | 706 | 693 | 693 | 699 |
| git commands, EA3 | 46 | 22 | 22 | 22 |
| git commands, EA4 | 0 | 0 | 0 | 0 |
| The main process's heap at its end, EA3 | 280 MB | 647 MB | 1.2 GB | 1.6 GB |
| The same, EA4 | 37 MB | 105 MB | 186 MB | 352 MB |

The statements no longer grow with History or with the workspace. What
still grows is their time, 15 / 53 / 102 / 256 ms at 6k / 25k / 50k / 100k: each row's
reference count, E2's, which EA5 takes. A save that changes what the trash
file shows writes it again, about 570 statements at every size, the trash's
own rows read and nothing else (`tag a row`, `delete a row`, `undo`). The
open's rows differ from EA3's for reasons of the runs: past midnight each
opened on a day its workspace didn't hold and saved once, making it; the
sources carry no phone snapshot, so one is written after the open; and the
13 trashed rows came in after each source's History, so the open commits a
version.

### E5 — Writes that change nothing, and saves that write the whole file anyway *(high, plain)*

`getOrCreateDate` (`services/blocks.ts` then, `services/calendar-dates.ts`
since its split) asks for a save whether or not it made the day. Every open
of the app and every visit to the Calendar therefore writes the whole org
file, 2 / 9.5 / 19 / 38 MB, though nothing changed, and sets off E1's whole
chain: at 100k, three minutes of snapshot and History for nothing. The save
itself writes even when its text is the text it wrote last, which is why an
open that kept its index still wrote.

**Fix**: a save is asked for only by a change; a save whose text equals
the last writes nothing and starts no snapshot and no commit. **Test**:
opening the app and the Calendar on an unchanged workspace writes nothing.

**✅ Fixed 2026-10-22** (EA3, 55218d90): `getOrCreateDate` asks for a save
only when it made a year, a month or a day. The writer's update triggers
record only a column that changed, and the two tables it reads whole, the
tags' bindings and the preamble, record that they changed, so a write that
changes nothing the file holds asks for no save and tells no window. A save
whose text is the file's writes nothing and cues no version, snapshot or
semantic pass. Written into the folder, measured again:

| | 6k | 25k | 50k | 100k |
|---|---|---|---|---|
| An open with the index kept, EA2: the file, then the snapshot | 1.9 + 2.7 MB | 9.3 + 13 MB | 18.6 + 26 MB | 37 + 52 MB |
| The same, EA3 | 0 | 0 | 0 | 0 |
| A visit to the Calendar, EA2 | 1.9 + 2.7 MB | 9.3 + 13 MB | 18.6 + 26 MB | 37 + 52 MB |
| The same, EA3 | 0 | 0 | 0 | 0 |

Neither hashes the text or commits a version any more; EA2's open ran
`hash-object` twice, 2 s at 50k and 4 s at 100k. `nothing-for-nothing.test.ts` holds the
three at the session's level.

### E6 — Live search reruns every search node on screen at every write *(high)*

Every write the main process makes reaches each window (`graph-changed`),
and every search node on screen runs its whole query again: 8 / 27 / 47 /
79 ms a query, per search node in view, per write (E2's scan). **Fix**, as
answered: a write re-tests only the blocks it touched against each query
on screen; a query that can't be checked that way reruns when writing
pauses. The same machinery keeps the phone's results current (E1).

**✅ Fixed 2026-10-26** (EA8: ba8781f8, 737e8b3a, 14194fd7): a change set
names the search nodes whose results changed, and a window reads only
those. Writing on the probe's day, with six search nodes pinned in the
sidebar, ran each again at every change set: `Enter, a new row` made 6
search calls of 34 / 68 / 93 / 147 ms at 6k / 25k / 50k / 100k, and none
now; its SQL went from 43 / 104 / 153 / 304 ms to 14 / 36 / 57 / 120 ms.
Typing on Home, nine search nodes on screen, reads none of them.

### E7 — Every save rewrites the whole org file *(high, design)*

2 / 9.5 / 19 / 38 MB a save, written into the synced folder, which uploads
it; History hashes and keeps each version whole. Emacs opens the single
file in 4.6 s at 25k and 10.6 s at 100k (walking its 123,000 headings,
6.4 s); at 1,000,000 blocks the file would be about 390 MB. **Fix**, as
answered: a folder of org files, a save writing only the files that
changed.

**✅ Built 2026-10-29** (EA12a, on the `ea12a` branch, unmerged;
`plans/ea12-the-folder-of-org-files.md`): the workspace is a folder of
org files, a file per anchor, year and month, and the Library's pages in
a file per month of their making. A save writes the files whose text
changed, each through app data and a rename. Measured on the same
workspaces as folders:

| | 6k | 25k | 50k |
|---|---|---|---|
| Written by a typed word, EA10 → EA12a | 2,155 → 43 KB | 9,564 → 43 KB | 19,085 → 43 KB |
| Written by Enter | 4,310 → 65 KB | 19,128 → 65 KB | 38,170 → 65 KB |
| Written by a phone capture | 4,311 → 102 KB | 19,130 → 96 KB | 38,171 → 96 KB |
| The save of one file, the log's line | 22–36 → 11–28 ms | 62–93 → 19–42 ms | 122–140 → 33–75 ms |

A save of one file still grows with the workspace: the writer holds
every heading's lines and assembles every file's text before comparing
them, which EA12b ends. A write to a file the grown workspaces made
large (the Library's month, 11 MB at 50k) saves in 114–134 ms. The
snapshot, 10 s later, is still written whole into the folder (E1).

**By file, from the index, 2026-10-29** (EA12b, 9d8d1455, de78af72,
d42505cb; `plans/ea12-the-folder-of-org-files.md`): the writer keeps no
model of the workspace. A save renders the files its writes reach, each
alone from the index, the last four written kept with what they read.
The probe's saves, the log's line (6k and 50k on the build before
d42505cb, which also rendered each month's year):

| | 6k | 25k | 50k |
|---|---|---|---|
| A save to a day's file, EA12a → EA12b | 11–28 → 9–38 ms | 19–42 → 9–30 ms | 33–75 → 10–28 ms |
| A save to the grown Library month (1.2 / 5 / 11 MB): its first, then kept | 124, then 54–59 ms | 399, then 124–131 ms | 981, then 194 ms; 821 once dropped |
| The main process's heap, median over the gestures, EA11 → EA12b | 33.7 → 21 MB | 101 → 29 MB | 168 → 39 MB |

A day's file now saves in the same time at every size. The grown
workspaces' Library October, 45% of their blocks, is read whole the first
time a session writes it, and at 50k it and the day's month passed the
16 MB of text the writer keeps, so the redo read it again. A month of a
real Library holds the pages made in it, 1.2 MB in evalspace, where a kept
save takes 6 ms outside the app.

### E8 — A change from outside rebuilds the whole index *(high)*

A one-word edit made outside Aleph: 5.3 / 6.7 / 11.2 / 60.4 s busy, 79,000
/ 322,000 / 625,000 / 1.2 million statements, then a refresh of everything
(26,000 renders). **Cause**: `workspace-session.ts` (`reloadFromFile`)
builds the index again from the whole text (LR1). **Fix**: a reload that
takes only the changed files and headings, and refreshes only the lists
they show; built for two writers, the phone included.

**✅ Fixed 2026-10-28** (EA11, `plans/ea11-a-reload-that-takes-what-changed.md`):
the reload reads the text the index holds and the file with the load's
walks, compares them heading by heading, and writes what reads
differently, with the repair passes over what it touched, through the
session's triggers; the windows read what its change set names. Measured
on a one-word edit: the window shows it 0.74 / 2.27 / 2.24 s after the
write at 6k / 25k / 50k (1.15 / 4.89 / 17.9 s before), in 964 / 1,695 /
2,407 statements (94,000 / 328,000 / 632,000), 2 calls (187) and 5
renders; a row added runs 194 statements at every size. Left: the two
texts are read in JavaScript, about 80 ms a megabyte of Org (0.23 / 0.83 /
1.59 s), which EA12's files bound; 100k was not measured (the Mac short of
memory).

**Read by file 2026-10-29** (EA12a, on the `ea12a` branch): the reload
reads the files that changed, and the files of the nodes above them,
against what Aleph last wrote to each; it asks for another file only
where the comparison needs it. The same one-word edit:

| | 6k | 25k | 50k |
|---|---|---|---|
| The reload, the log's line, EA11 → EA12a | 233 → 39 ms | 829 → 77 ms | 1,587 → 99 ms |
| Files read | 1 of 28 | 1 of 76 | 1 of 124 |
| Its statements | 964 → 335 | 1,695 → 334 | 2,407 → 334 |
| The main process's CPU | 0.73 → 0.21 s | 1.76 → 0.27 s | 2.43 → 0.30 s |

What it reads is the changed file and its node's file, and the time
follows their size.

### E9 — Each row reads for itself as it mounts *(medium-high)*

A row asks six to eight questions as it mounts: its reference count, its
fields, its children, whether it is a clone, its place count, whether it
can be ticked, its inverse relations, the block. A page of 67 rows makes
507 calls; a tag's 202 rows, 1,645; Cmd+Opt+→, 2,401 calls in 364 round
trips. The counts stay put across sizes; each call grows with E2. **Fix**:
one read per list, returning each row's decorations. **Test**: opening a
page makes a number of calls independent of its rows.

**✅ Fixed 2026-10-24 for a list's rows** (EA6: 21d2494b, 8fa043a3,
4eaff72d): a list's read brings each row's facts (the places an edit
reaches, its fields, its own list's count of rows and of tasks), and a row
reads its block from its list's copy, so a closed row of a page reads
nothing as it mounts, where it made seven calls. Measured again at the four
sizes, the calls:

| Gesture, calls | 6k | 25k | 50k | 100k | Felt at 100k |
|---|---|---|---|---|---|
| A page (67 rows) | 507 → 38 | 507 → 38 | 507 → 38 | 507 → 38 | 1.71 → 0.33 s |
| Home | 166 → 35 | 166 → 35 | 166 → 35 | 166 → 35 | 2.66 → 0.80 s |
| Tags | 323 → 53 | 323 → 53 | 323 → 53 | 323 → 53 | 1.85 → 0.73 s |
| Properties | 253 → 8 | 246 → 8 | 246 → 8 | 246 → 8 | 0.47 → 0.44 s |
| The continuous calendar | 30 → 22 | 62 → 22 | 102 → 22 | 182 → 22 | 0.43 → 0.40 s |
| An open with the index kept | 77 → 62 | 109 → 62 | 149 → 62 | 229 → 62 | 1.76 → 0.60 s |
| The Library | 264 → 12 | 262 → 10 | 260 → 8 | 260 → 8 | 0.82 → 1.08 s |
| A day | 141 → 42 | 173 → 74 | 213 → 114 | 293 → 194 | 0.15 → 0.15 s |
| Cmd+Opt+→ | 2,401 → 984 | 2,401 → 984 | 2,401 → 984 | 2,401 → 984 | 0.99 → 0.92 s |
| A tag's page | 1,647 → 1,641 | 1,645 → 1,639 | 1,645 → 1,639 | 1,645 → 1,639 | 0.60 → 0.59 s |

- **The felt times count EA5's follow-up too** (f5069a30, a tag's count of
  its carriers), which the EA5 runs predate: most of the SQL time a page,
  Home and the Tags page lost is its (a page's 1,434 ms at 100k, 30 since).
  The calls are EA6's.
- **What EA6 cost: the Library.** Its read brings the facts of every row
  it lists, 27,891 at 100k, where the window draws about 36: 180 ms more
  SQL there (each row's own list counted, 93 ms; its fields, 67 ms), and
  1.08 s felt where it took 0.82 s; 0.74 s where it took 0.64 s at 50k.
  EA10's windows read the rows in view (EA6's plan, Limits); until then,
  its plan's Question 4 asks what a long list does meanwhile.
- **What EA6's rest took, measured again 2026-10-24** (bb7f014e,
  ba2e1152, 03daa5bc, ea94771e, f1bf6347, 144d2562; the probe at 4080f5cc,
  `<size>-ea6d`): a list of entries brings its rows whole (`completeRows`),
  so a tag's page makes 39 calls in 18 round trips where it made 1,639 in
  223, 0.42 s at 100k where it took 0.65 s, and a day makes 34 calls at
  every size, where its References' entries made it 42 / 74 / 114 / 194 as
  the years grew. An open row's own reads join the batch: Cmd+Opt+→ crosses
  in 5 round trips where it took 363, with its 976 calls. The Library brings
  the facts of its first 500 rows (EA6's Question 4), 0.85 s at 100k where
  it took 1.06 s, 355 ms of SQL where 509.
- **What grew**: Cmd+Opt+→ renders 17,487 components where it rendered
  13,474, alike at every size, its felt time the same (0.93 s at 100k).
  The cause is to find (To check).
- **What EA10 took, measured 2026-10-27** (`<size>-ea10`; EA10's plan,
  Measured): a long list is read by window, every row of a window with its
  facts, and the cap went. The Library reads 3,818 / 3,808 / 3,968 / 4,047
  rows where it read 6,386 / 24,936 / 48,229 / 94,573, sends 466 KB to the
  window at 100k where 18.8 MB, and shows in 0.59 s at 100k where 0.85 s.
  What still grows there is its view's first sort, on the search thread.
- **Left**: a search's results read their own facts as they mount, once,
  until EA8 lands a search's change in place: completed with the rest, they
  ran again with every search node on screen at every change set (EA6's
  plan, As built §8). A row past its list's first 500 reads its own (✅
  2026-10-27, EA10: a window's rows bring theirs). The Trash's entries read
  for themselves, eight calls each (EA10's probe: 108 calls for evalspace's
  13 entries). ✅ 2026-11-16: the Trash's read brings its rows whole
  (`completeRows`); opening it on a copy of evalspace, 66 entries drawn 21 at
  a time, makes 22 calls; it made 359 before. The 18 left are the links in
  its rows, each reading its node's name and whether it is trashed
  (`useAutoRenamePills`), as in every list. The late reads also made the
  rows grow as they mounted, which stuck scrolling up (your recording of
  2026-11-16).

### E10 — One row's change renders the whole page *(medium)*

Opening or closing one row of a 67-row page renders 1,257 components, the
whole page, with no read; Cmd+Opt+← renders 6,500; Cmd+Opt+→ 17,700. The
counts follow the page's size and stay flat as the workspace grows. **Fix**: a collapse
change renders its row and what it shows or hides.

**✅ Fixed 2026-10-24** (EA6, 8bb1646e): a row reads its own key in the
collapse store, and a change notifies the keys it changed. The renders,
alike at every size:

| Gesture, renders | 6k | 100k |
|---|---|---|
| Open a row | 1,257 → 22 | 1,257 → 22 |
| Close a row | 1,257 → 11 | 1,257 → 11 |
| Cmd+Opt+← | 6,500 → 1,763 | 6,500 → 1,763 |
| Collapse all | 1,497 → 251 | 1,497 → 251 |
| Cmd+Opt+→ | 14,155 → 13,474 | 14,476 → 13,474 |

Cmd+Opt+→ mounts the rows it opens, and its renders are theirs. Opening a
row makes one call now: it reads its list as it opens, where every row read
its list as it mounted, for its count.

### E11 — Refreshes of everything *(medium)*

An undo: 219 / 252 / 293 / 363 calls, 9,800 to 10,500 statements, 2,100 to
6,100 renders, 1.4 to 5.2 s busy. About 55 call sites refresh everything:
History opened and closed (justified: every list reads from the version);
restore, delete for good and empty the Trash; some 25 field and property
edits (`PropertyValueOutlineItem`, `PropertyField`, `usePropertyDefinitions`,
`useTagProperties`); tag renames, deletes and replacements; Turn into
property; a tag's task setting; undo and redo (`services/history/record.ts`);
a paste's collapse states; a live reload; a write made in another window.
**Fix**: each narrowed to what its write changed, or its reason written
beside it.

**✅ Fixed 2026-10-24** (EA6: f1d4bf5b, 18fc9876, 1c51dc0f, d8cebea2,
732d2c90): every call's writes name what they changed in one change set,
recorded by temporary triggers and sent to every window, and a window reads
again what it names on screen (`lib/land-changes.ts`), with the edit that
made it. Two refreshes of everything stay, their reasons beside them:
History, opened and closed, and the live reload until EA11 (your answer,
2026-10-23). Measured again:

| Gesture, calls | 6k | 25k | 50k | 100k | Felt at 100k |
|---|---|---|---|---|---|
| Undo | 218 → 31 | 247 → 31 | 286 → 31 | 362 → 31 | 2.98 → 0.64 s |
| Redo | 218 → 31 | 251 → 31 | 286 → 31 | 362 → 31 | 3.01 → 0.65 s |
| Restoring a row | 148 → 15 | 153 → 15 | 153 → 15 | 159 → 15 | 3.31 → 0.81 s |
| A filed phone capture | 591 → 9 | 591 → 9 | 597 → 9 | 597 → 9 | 5,698 → 22 renders |
| A live reload | 587 → 185 | 592 → 185 | 598 → 185 | 598 → 185 | 24.0 → 21.6 s |

- **What the probe found, and 2d5f845c took**: a write under a node reads
  its References and Related again, since both leave out what sits under
  it, and each read came back as new objects: every entry and its path
  rendered, and the refresh's landing moved every row that travels. On the
  day the probe writes on, whose References list 20 entries at 100k, a new
  row rendered 2,154 components where it rendered 751, a typed word 356
  where it rendered 106, three rows pasted 7,071 where they rendered 4,093.
  A read that finds them as they were renders nothing now. Measured again
  at 100k with it: a new row 1,418, three rows pasted 4,350, Tab 1,805
  where 2,548, an undo 1,868 where 2,605; a typed word stays at 367.
- **Measured again 2026-10-24** (f1bf6347, 144d2562, 561646d7; the probe
  at 4080f5cc): an entry renders again only when it changed, a row a change
  set names is read alone, and References lands an entry changed in place
  with no row travel. At 100k a new row renders 535 components where it
  rendered 1,418, a typed word 84 where 367, Tab 888 where 1,805,
  Shift+Tab 713 where 1,610, an undo 699 where 1,868, three rows pasted
  1,998 where 4,350, tagging a row 905 where 2,045, a drag 638 where 1,505,
  a delete 613 where 1,471, within a few dozen of the same at every size.
  A row's gestures are felt in their travel's half second at every size,
  an undo in 0.63 s. Tab and Shift+Tab had taken 1.1 s at 6k and 25k on
  the first build of these: References landed an entry the edit changed
  with a second row travel, every row springing again after the edit's
  own (561646d7 lands it still).
- **Left**: the live reload's refresh (EA11; ✅ 2026-10-28, its change set
  names what the reload by heading wrote); the search nodes on screen
  run again at every change set, six queries for a row's gesture on the
  probe's day, 147 to 224 ms of the main process at 100k (EA8); References
  and Related read again once the writes pause (EA9). (✅ 2026-10-26, EA9:
  Related reads again where a semantic pass names its page, the status
  where a pass ends, and unlinked mentions where a block the writes named
  is listed or now says one of the page's names; a list paged past what it
  shows still reads at every pause.)

### E12 — The semantic index's first build *(design)*

Its worker's CPU over the first build: 5 min at 6k, 27 min at 25k, 58 min
at 50k, 2 hours at 100k; about 20 hours at 1,000,000 blocks. A product
decision for the refactor plan.

**✅ Decided and built 2026-10-26** (EA9,
[`plans/ea9-semantic-index-by-change.md`](./plans/ea9-semantic-index-by-change.md)):
your answer, the background band, where macOS runs Spotlight's indexing,
lifted to half the cores while the Mac is on power and has had no input
for two minutes. The GPU was measured and left aside: WebGPU frees the CPU
at the same speed, holding the GPU at 98 to 99% the whole time; Core ML
can't run the model through onnxruntime. Measured with ONNX Runtime's
spinning threads off (05f42d99), on the probe's workspaces, the builds
lifted:

| | 6k | 25k | 50k | 100k |
|---|---|---|---|---|
| Vectors | 4,858 | 23,506 | 46,871 | 93,621 |
| Wall time, lifted | 35 s | 2.9 min | 5.7 min | 12 min |
| The worker's CPU | 1.7 min | 7.8 min | 16 min | 35 min |

About 7.7 ms a document lifted and 40 ms in the band (measured apart): a
million blocks in about 2 hours while you're away, 10 hours while you
work. A build is resumed where a quit left it, and a launch owes one only
for a new store or model, an index built again, or a crash; a relaunch
loads the vectors in 0.13 to 0.27 s of CPU. The vectors take 388 bytes a
block in memory, int8, where they took 1.5 KB: 36 MB at 100k. Settings ›
Workspace shows how far a build has got.

### E13 — The semantic pass after every save reads every document *(high)*

Added 2026-10-22, in planning, from EA2's runs. A save is the semantic
index's cue, and its pass builds every block's document, hashes each, and
compares the hashes with the stored ones to find the few that changed. The
worker's CPU after a one-word save: 0.14 / 0.81 / 1.43 / 3.07 s (`type a
word, after`; `tag a row, after` the same), about 30 s a save at 1,000,000
blocks. It runs in its own process, so no call waits on it; a core and the
battery do.

**Cause.** `semantic/indexer.ts` (`runPass`) through
`services/semantic-documents.ts` (`listSemanticDocuments`, which walks every
live block). **Fix**: the pass takes the save's change set, the blocks that
changed and the documents that read them (a document holds the block's
parent and grandparent, tags and fields); a whole pass only for a new model.
**Test**: a one-word save embeds one document and reads a number of
documents independent of the workspace.

**✅ Fixed 2026-10-26** (EA9: 987fc82f, 180e3d6f, 778f8fc8, 05f42d99,
9b0dfda4): the session gathers what each change set names, and once the
saves settle (10 s after the last) the worker builds by id the documents
it reaches: the blocks named, the rows under a block renamed or moved,
the holders of a value naming a renamed node. A typed word's pass, from
the worker's own log, at the four sizes:

| | 6k | 25k | 50k | 100k |
|---|---|---|---|---|
| Documents read, embedded | 1, 1 | 1, 1 | 1, 1 | 1, 1 |
| The pass's time | 32–52 ms | 25–45 ms | 23–31 ms | 45–51 ms |
| Its CPU | 80–96 ms | 49–85 ms | 53–56 ms | 100–112 ms |
| The worker's CPU over the 25 s after the word | 0.11–0.15 s | 0.07–0.21 s | 0.08–0.21 s | 0.14–0.30 s |

`indexer.test.ts` holds it: a word typed reads and embeds one document at
two sizes, and every pass leaves the store as a whole pass would, through
the writer's cases, a rule apiece and a walk. Two costs the probe found on
the way: ONNX Runtime's threads spinning between runs (a lone document
127 ms of CPU where it needs 21, 05f42d99), and every search node by
meaning asking the model for its clause's text again after each pause, 40
nodes 1.6 s at 100k (the worker answers a clause's pool as kept until a
pass names it, 9b0dfda4). Those nodes still run whole on the main
process after each pause, by EA8's rule for a query by meaning; P5 keeps
them.

### E14 — A new build rebuilds the whole index *(high at scale)*

Added 2026-10-22, in planning, from EA2's runs. The kept index opens with
no load only for the build that loaded it (P1), so the first open after
every update of the app builds the index again from the file: 3.6 / 4.6 /
7.7 / 17.4 s busy, where the kept index opens in 2.2 / 2.8 / 3.2 / 5.5 s.
Minutes at 1,000,000 blocks.

**Cause.** `open-workspace.ts` (`openWorkspaceIndex`): the index's record
names the build that wrote it. **Fix**: a rebuild when the load's rules
change, or one in the background with the kept index serving; it reverses
P1's rule, so it is put to the user in its stage.

**✅ Fixed 2026-10-28** (EA11, your answer the same day: both). The record
names the load's version (`org-sync/load-version.ts`), raised by a change
to what a load builds and held to it by `load-version.test.ts`: a build
with the same load opens the kept index. One with another opens it too,
and a worker builds a fresh index behind the window, which catches up by
heading and swaps in: 0.6 / 3.0 / 5.8 s on the worker at 6k / 25k / 50k,
0.2 / 0.8 / 1.3 s on the main process for the catch-up and swap, and the
open costs what a kept open does (1.5 s busy at 50k, 8.5 s before).

### E15 — At rest, the caret's breath keeps the window drawing *(accepted)*

Added 2026-10-22, in EA3, answering what runs at rest (the probe's gaps,
below). Measured in your own window: the probe's hidden one draws a
little even with nothing to draw, so it can't judge this. With Aleph in
front and untouched, the caret in a row costs about 40 ms of the GPU
process's CPU and 18 ms of the window's every second, 3.5 s a minute;
with no caret showing, nothing runs at all, 0 in both. The caret breathes
for ever, a loop of keyframes (`aleph-caret-breathe`, `global.css`, D47),
and the compositor draws every frame of its second, the solid half
included. It is off whenever the window isn't in front, so the cost is
the minutes the caret sits in a row while you read.

Tried and measured, then dropped: the two fades as CSS transitions timed
by `useDrawnCaret` (in the hidden window, what the loop cost); each fade a
web animation of its own (in your window, about 50 ms of the GPU process
and 27 of the window a second); and your idea, the breath as an animated
GIF of 14 grey frames masking the accent, with frames only during the
fades (42 to 51, and 15 to 20). Chromium keeps drawing while animations
start that often. Only changes with no animation cost almost nothing, as
the reduced-motion blink does, and a breath needs its fades.

**Decided 2026-10-22**: the breath stays as it is, its cost accepted (your
words: "if no other solution comes up, let's keep it as accepted"). Left
open, and taken by neither answer: a breath that rests after some seconds
still, and fades drawn in a few steps.

---

### E16 — Every row the caret settles in reads the whole graph's membership *(high)*

Found 2026-10-24 in EA6's probe. "Show in graph" is offered for the blocks
the graph draws (`graphNodeOf`, `hooks/useGraphMembership.ts`), and the
window reads which they are 400 ms after the caret settles in a row
(`useGraphMembershipUpkeep`), as the row menu and `/` open, and as the
palette opens. Each read projects the whole graph (`getGraphMembership`,
`services/graph.ts`): every block's text, tags and links, to send a map of
every block it draws. It runs on the main process, whose thread is the one
the window's input passes through, so a key pressed while it runs waits
for it.

| | 6k | 25k | 50k | 100k |
|---|---|---|---|---|
| A read | 11–23 ms | 44–70 ms | 75–126 ms | 158–248 ms |
| Sent | 176 KB | 724 KB | 1.4 MB | 2.8 MB |

Nine gestures of the catalogue make one or two: the arrows, Enter, Tab,
Shift+Tab, a paste, a delete, Collapse all, Cmd+F's typing and a live
reload. At a million blocks a read would take about 2 s. **Fix**: the
membership of the blocks asked about, by the same rule: the row the caret
settles in, the menu's block, the caret's row for `/` and the palette.
**Test**: each block's membership read alone equals the whole
projection's, on a workspace with every kind of edge.

**✅ Fixed 2026-10-24**: the read takes the blocks asked about and applies
the graph's rule to each from its own tags and links
(`getGraphMembership(ctx, ids)`), the cheapest edges first, the first one
kept answering. The window keeps each block's answer (`graphNodeOf`), and
reads the row the caret settles in, the menu's block, and `/`'s and the
palette's row. Timed on the 100k workspace by a script: 0.01 to 0.03 ms a
block, a node or not, where the whole graph's projection takes 380 ms. A
day reads the calendar, 4 ms at 100k, only when no edge before its dates
answers. `graph-data.test.ts` holds each block's membership, read alone and
together, equal to the nodes the graph draws, on a workspace with every
kind of edge.

### E17 — Each re-test lists the Calendar *(high)*

Found 2026-10-26 while measuring P5. EA8 keeps a search node's results by
re-testing a write's blocks against each kept query the write reaches, one
statement a query, on the main process, as the change set is sent. Every
search statement leaves out the Calendar's years, months and days by
listing them first (`SYSTEM_BLOCK_EXCLUSION_SQL`, `CALENDAR_BLOCK_IDS_SQL`),
and a tag clause lists its tag lineage the same way, for each statement.
The Calendar gains about 380 blocks a year of use, so ten years of days
make a re-test cost what it costs at 100k here.

| | 6k | 25k | 50k | 100k |
|---|---|---|---|---|
| The Calendar's years, months and days | 244 | 1,211 | 2,421 | 4,861 |
| A re-test of one row, open tasks | 0.06 ms | 0.38 ms | 0.81 ms | 1.78 ms |
| A re-test of one row, a tag | 1.06 ms | 1.64 ms | 2.14 ms | 3.09 ms |
| A typed word's re-tests | 14 ms | 32 ms | 51 ms | 101 ms |
| how many | 20 | 25 | 29 | 38 |

**Fix** (P5's first step,
[`plans/p5-every-search-node-kept.md`](./plans/p5-every-search-node-kept.md),
§1): the Calendar left out by each row's own places, three lookups (a
re-test of open tasks 0.005 ms at every size, the same rows at all four),
and a tag's lineage read once as its query compiles. **Test**:
`statement-scans.test.ts` holds a re-test's plan to list nothing from the
Calendar or the tag lineage.

**✅ Fixed 2026-10-26** (7c8ac60b, P5): a typed word's re-tests take 0.5 /
1.4 / 2.6 / 5.4 ms at the four sizes, and a re-test of one row by a tag
0.01 ms at every size. A whole run, Cmd+F and the @ menu keep the
Calendar's list, which over thousands of rows costs less than three
lookups a row; a text clause keeps its list of the rows its words match.

### E18 — A list past 32,764 rows can't be read *(critical at scale)*

Found 2026-10-27 while planning EA10. Three statements that finish a list's
rows (`batchUnlistedPlacements`, `batchTaggedCounts` and `batchPlaceCounts`,
`services/placements.ts` then, `services/complete-rows.ts` and
`services/clone-rule.ts` since) pass one SQL parameter per row, and SQLite takes
32,766 (`MAX_VARIABLE_NUMBER` in better-sqlite3's build). A node's list
past that throws "too many SQL variables", and its page doesn't open. A
tag's delete passes its carriers the same way (`deleteTag`), so a tag on
that many rows can't be deleted. Measured by a scratch script: a list of
33,000 rows throws; one of 280,000 overflows the call stack first, the ids
spread as arguments.

The Library holds 1,447 rows in evalspace and 27,423 in the grown 100k
workspace, whose proportions reach the limit at about 125,000 blocks. Any
node's own list reaches it at 32,765 rows. **Fix** (EA10's first step,
[`plans/ea10-long-lists-by-window.md`](./plans/ea10-long-lists-by-window.md),
§1): the ids as one JSON parameter (`json_each`), as most statements have
since EA5, and a list read by window, which never holds that many. **Test**:
a list of 33,000 rows opens, and a tag on 33,000 rows is deleted.

**✅ Fixed 2026-10-27** (6ef3132b, EA10 §1): the three statements take a
list's ids as one JSON parameter, and a tag's delete files its carriers as
one array. `long-lists.test.ts` opens a list of 33,000 rows and deletes a
tag on 33,000; both failed before. A list past 500 rows is read by window
since (33e6fc3f), 500 rows at a time.

### E19 — A short search lists every match before keeping 40 *(high)*

Found 2026-10-27 while planning S5
([`plans/s5-one-search.md`](./plans/s5-one-search.md)). One or two letters
in a picker (Move to…, the @ menu, a field's suggestions) listed every row
holding a word that starts so, with the rows that left out the calendar and
the Date and Number values, then sorted them to keep the 40 newest: "p"
matched 55,077 rows at 100k. Cmd+F ranked every match of "de" by relevance
to keep 400. Both grow with the workspace; a one-letter search at a million
blocks would cost about two seconds.

| | 6k | 25k | 50k | 100k |
|---|---|---|---|---|
| A picker, "p", before | 6.9 ms | 70 ms | 90 ms | 203 ms |
| a picker, "a", before | 7.8 ms | 37 ms | 84 ms | 197 ms |
| Cmd+F's text, "de", before | 7.4 ms | 25 ms | 54 ms | 111 ms |
| A picker, "p", since | 3.4 ms | 8.8 ms | 9.2 ms | 10.5 ms |
| a picker, "a", since (before the near rows) | 2.5 ms | 6.4 ms | 10 ms | 15 ms |
| Cmd+F's text, "de", since | 7.3 ms | 14.5 ms | 18.1 ms | 29.0 ms |

**Fix** (S5, step 6): each kind of row a picker draws is read from the
index's list while it holds fewer rows than a walk would read (EA5's
`lookupCap`), and else by walking the rows newest first, each tested in
code by the search rule (`services/newest-walk.ts`); the calendar and the
values are left out of the rows a walk's page took, asked of those alone
(the values' check costs 9 µs a row, and two thirds of the grown 100k's
newest rows are values). Cmd+F's tiers do the same, the walk taking the 48
its list ranks. One- and two-letter beginnings have entries of their own in
the index, so the names a short search lists first take 0.14 ms at every
size. **Test**: `picker-hits.test.ts` holds the walk and the list to the
same 40, in the same order, for 17 queries.

**✅ Fixed 2026-10-27** (74719a9d, S5). What still grows: Cmd+F's "de"
(7 ms to 29 ms), its names read 400 rows the values' check reads; under the
100 ms a delay starts to feel slow at every size measured.

### E20 — History's copy in the folder is written whole *(medium, grows for years)*

Found 2026-10-28 while planning EA12's build
([`plans/ea12-the-folder-of-org-files.md`](./plans/ea12-the-folder-of-org-files.md),
EA12d). `.aleph/history.bundle` holds every version, and is written again
whole whenever History has a version the last bundle lacks
(`history/workspace-history.ts`, `writeBundle`, on the session's timer and
at close); iCloud then uploads it whole. It took 0.2 s and 1.7 MB for 644
versions on 2026-10-21 (listed under Measured and fine until today), and
holds 5.5 MB for evalspace's 1,354 versions a week later. Its size grows
with every version for as long as the workspace lives; at a million blocks
by month each version adds 1.3 to 3.4 MB before git packs it (EA12,
Measured).

**Fix** (EA12d): a bundle a month (`.aleph/history/2026-10.bundle`), each
holding the versions since the one before, so a write touches the current
month's alone; a new Mac reads them in order. **Test**: a version made
writes only the current month's bundle, and a repo rebuilt from the
bundles holds every ref the session's holds.

**✅ Fixed 2026-11-04 c3566713** (EA12d, `plans/ea12-the-folder-of-org-files.md`,
Built (EA12d)): a bundle a month in `.aleph/history/`, named for the
month of its write, holding the refs the months before don't reach with
the commits since their heads; an open reads them in order. Measured on
evalspace that day, before its conversion: the whole copy had grown to
45.3 MB for 1,569 versions (EA12a's versions by file), written in 0.75 s;
a write is November's 51 versions, 1.6 MB in 0.3 s, and stays a month's
however long the workspace lives. October's bundle, 44.1 MB, is written
once. Held by `workspace-history.test.ts`'s month cases.

### E21 — Another device's large change is taken in one pass *(high at scale, rare)*

Found 2026-11-08 by EA13d's measure
([`plans/ea13-devices-in-sync.md`](./plans/ea13-devices-in-sync.md),
EA13d, measured). A take (`WorkspaceDocument.take`) imports everything
the other devices' logs gained, writes it into the index and settles the
merge in one call on the main process. Another device's Reset layout, its
every graph node placed again, took 0.46 / 2.3 / 3.2 / 5.5 s at 6k / 25k /
50k / 100k, the window waiting meanwhile. The gesture on its own device
answers at once and does its document work in ticks: 0.13 / 2.4 / 4.9 /
11 s of them at the same sizes, a frame or so each. Any write that changes
as many rows (a large paste, a tag removed from thousands of rows) takes
alike.

**Fix**: a take in ticks, as the translator's: the import first, then the
index written a few hundred records, lists or settings rows a tick, the
window's lists landing at the end, and a gesture made meanwhile merged
after it as any write. **Test**: a take of a write that touches 30,000
settings rows spends no tick past a frame, and the index ends as a take in
one pass ends.

**Measured again 2026-11-14** (EA15a, a second session on the folder): a
tag deleted from the rows that carry it, taken by the second session, held
its main process 0.42 / 1.7 / 9.0 / 139 s at 6k / 25k / 100k / 500k (275 /
1,375 / 4,675 / 22,825 rows). At 500k the document's take alone took 83 s
for 22,826 blocks, and the files held back for the computer that writes them
17 s more. The window showed the change 249 s after the delete.

**Built 2026-11-15** (EA15b part 8c, your answer: in place, in small
steps): a take past 512 KiB of unheard log imports in the jobs process —
one transaction with the heard offsets and a record of what to apply —
and the session applies the record into the index in slices of 200 on its
own connection, typing instant throughout, saves and the document's own
work waiting for the landing, which clears the kept searches and lists
and sends every window one whole change. A stop leaves nothing or the
record, which the next open applies; this also closed the window a
one-pass take had between keeping an update and applying it. A take under
the threshold runs in one pass, as before.
**Corrected** (2026-11-27, part 7's planning): this entry ended "The 500k
probe confirms the numbers". The 500k catalogue run again on 2026-11-15
stopped at the paste of a thousand rows, before the take (E28), so no
probe had measured part 8c's landing. It was first measured by part 7's
planning, at 28k, 56k and 100k. Two tests part 8's plan named were never
written: a walk where a large take runs through the job while the session
writes, and a count of the statements the main process runs while the job
applies. Part 7 writes the walk and a count of a landing's units.

**Measured 2026-11-27, before part 7** (its planning, main at 2a6644e3,
[`plans/ea15-the-budgets.md`](./plans/ea15-the-budgets.md), Part 7). Under
512 KiB of log a take ran in one pass at 0.9 to 1.5 ms a row: in the app at
28k a tag off 100 rows held the taking computer 194 ms, off 400 rows 540 ms,
a paste of 1,000 rows 1.2 s, a tag deleted from 755 rows 1.1 s; at 100k the
paste held 1.6 s. Past 512 KiB each step of 200 ids held 125 to 240 ms
headless and 212 to 278 ms in the app at 100k, and the last step, with the
whole tail, 64 to 761 ms. Three faults in part 8c's landing: what you write
while a large change is imported or lands could undo it or be undone by it
(a row typed in, a row made in a list the change also adds to); a change
that makes a node and names it in a field of another row failed its foreign
key when the row's step came first, and nothing arrived from that computer
after; and a call made while a change landed drained every row landed so far
inside that call, 0.42 s at 100k for 4,599 rows.

**Built 2026-11-27** (EA15b part 7, on the branch `ea15b-7`: 51faf8f1,
3822b816, and the gate in f06167fc, which waits for an answer). A landing is
one generator of units (`WorkspaceDocument.landing`), run by `takeStep`
until 25 ms have passed: the ids ten a part, each part a transaction, a
value's node the take has still to make joining its holder's part; then the
fields' sources 200 blocks a unit and the trash's held rows; then the tail
in units, the repairs, the lost texts, the take's own writes read by the
translator, and the merge's follow-ups (`settleMergeSteps`). Before every
unit, what this computer wrote since the last one is read into the document
beside the import (`readLocal`, `Beside`): a row the take has still to write
is read against its bucket as it stood before the import and merged, so both
writes stand. The session drains the change set after every step. A one-pass
take waits for the translator when more than 20 ids wait. The gate,
`TAKE_JOB_BYTES`, goes from 512 KiB to 16 KiB, about 55 rows.

Measured the same night by `audit/take.spec.ts` at 28k, 56k and 100k
(28,307, 56,042 and 102,267 blocks), the second session reading the files,
the gate on. A tag off 100 rows lands in 4 steps, the longest hold of the
main process 40, 42 and 49 ms; off 400 rows in 11 to 16 steps, 38, 48 and 58
ms; 1,000 rows trashed in 10 to 13 steps, 34, 38 and 43 ms; the tag deleted
from the 774, 2,043 and 4,164 rows left in 24, 65 and 158 steps over 0.9,
2.7 and 6.8 s, 44, 78 and 81 ms. A paste of 1,000 rows lands in 14 to 18
steps with one hold of 194, 200 and 237 ms, the part that writes the pasted
page's list (E76), and 89 ms at the most outside it. A note runs in one
pass, 21 to 33 ms. The job's import before a landing takes 0.14 to 1.35 s,
the window answering. No take logged a bucket it could not read as it stood,
or a change it could not apply. The plan's "Part 7, built" has the table,
each line of the goal and what the numbers say for each size of the gate.

`devices.test.ts` holds the three faults, each test failing on main: a row
typed in and a row made in a list, during the import and during the landing,
keep both computers' writes; a value naming a block the same take makes
lands whatever the order of its parts; a tag deleted from 600 rows lands in
60 units or more, none past 1,000 statements, and ends as one pass ends. A
walk on both devices with writes between a landing's steps ends alike on
both, at six seeds. `open-offload.test.ts` holds that a change of a hundred
rows goes through the job.

Left, each with its own entry: the reader computer's save after a take of 60
to 500 rows (E75), a list gaining many rows written in one transaction
(E76), the first save after a computer takes the role (E77), the merges owed
settled in one pass and the role given up (E78), `lostTexts` reading each
record twice (E79), and the probe's wait for quiet with two sessions open
(E80). The window still reads every page again when a landing ends: holds of
31 to 89 ms in the 0.6 s after. The planning also found four faults outside
the take's cost, filed in the backlog: a trashed row's value line that reads
otherwise in the index than in the document and can stop a take;
`devices.test.ts`'s one-pass walk failing at seed 4 on main; a crossed text
typed in again while its take lands; and a list left waiting for a block,
edited meanwhile. Not measured: a take by the computer that writes the
files, in the app; a call from the window mid-landing, in the app; 500k and
a million.

### E22 — A rename of a node many values name rewrites each value's label *(high at scale)*

E22's numbers taken with the default node between 2026-11-25 (fields as rows) and 2026-11-27 measured another node: the probes' finder (`audit/targets.ts`) read drawer lines, where only `:MADE_AT:`, `:TRASHED_FROM:` and `:TEMPLATE_DELETED:` still name a node. It now reads the Properties outlines.

Found 2026-11-09 by EA14b's measure
([`plans/ea14-the-graph-at-a-million.md`](./plans/ea14-the-graph-at-a-million.md),
EA14b, as built). A value that names a node keeps the node's text as its
label (`block_property_values.value`), and a save of the node's text
rewrites every one of them. On evalspace grown to 105,115 blocks, the node
12,906 values name (an `#iniciativa`, Phase 1, shared by every copy) took
1.4 s a save of a typed word, the window waiting meanwhile.

**Fix**, to decide: a value naming a node reads its label from the node
when it is read, as a mention's label is derived in the document
(`db/relabel.ts`), so a rename writes one row; or the labels carried in
ticks once the writes pause. **Test**: a word typed in a node 10,000
values name answers within a frame at 100k.

**Measured again 2026-11-14** (EA15a, the probe's word typed in the node
the most values name, its work counted to the end): the main process held
0.21 / 1.8 / 18.5 / 529 s at 6k / 25k / 100k / 500k, 24,620 statements at
6k and 4.0 million at 500k, where the gesture took 17.5 minutes whole. The
row answers in its first commit at every size. Of the 18.5 s at 100k,
14.2 s are the kept searches' re-tests (`services/search-kept.ts`, EA8):
the rename changes the 12,906 holders whose label it rewrites, and each of
170 kept queries re-tests every one (one statement a query, 84 ms each).
The labels' own reads and writes (12,903 each) and the document's records
of the holders (12,922 reads of `projected`) are most of the rest. A
label kept by the node (the fix's first direction) ends the re-tests too,
since no holder changes.

**Fixed in part by EA15b part 2** ([`plans/ea15-the-budgets.md`](./plans/ea15-the-budgets.md),
Part 2). 2a (2026-11-19): a label that follows its node is stored empty and
read from the node. 2b (2026-11-19): a rename writes the node's row alone,
and a save of its text reads none of its holders. At a node 10,000 values
name, a word typed runs 31 statements in 9 ms, the edit's end 15 in 7 ms
(`value-labels.test.ts`). The kept searches with a clause reading the
node run whole once the typing pauses. 2c (2026-11-20): the save after
the edit writes the node's own heading, and the holders' headings follow
once the writes pause, 250 holders of up to four files a step, each step a
save of its own. At a node 10,000 values name, in a file of 50,000 rows
(6.1 MB), 40 steps, a median of 22.9 ms and the slowest 38.6 ms on the main
process; the edit's end 0.3 ms (`value-labels.test.ts`). Still open: the
probe at 100k and 500k.

**Measured again 2026-11-21, after part 2d** (`audit/rename.spec.ts`, the
plan's "Part 2d, built"): renaming `terminado`, 14,087 holders at 100k, a
word typed holds the main process 191 ms (1,746 before 2d; the budget 250);
the catch-up runs 120 steps of a median 31 ms on the main process, two over
50 ms (the first, cold, 57 ms, and one of 180 ms); the edit's end and the
catch-up hold it 460 ms at most, History's version after the catch-up
(`scanFile`, `scanSections`) the part over budget. Left: those two, E39 and
E40, for part 2e.

**Measured again 2026-11-21, after part 2e** (the plan's "Part 2e, built"):
the same rename, 13,484 holders at 100k. A word typed holds the main
process 171 ms. The edit's end and the catch-up, through History's version,
hold it 60 ms at most (460 before): the version's scan runs in the jobs
process. The catch-up runs 99 rendered steps of a median 23 ms and 39 ms at
most on the main process, none over 50 ms, the first 27 ms, and 6 landings
of 15 to 34 ms. At 28k and 56k: typing 71 and 89 ms, the hold 57 and 47 ms,
steps 39 and 35 ms at most. Left: E39.

**Still open, found again by part 9's planning (2026-11-28):** the edit's
end names every holder in one change set (`followers`), 113k ids at a
million, which every window and keeper then reads. The night's after-lines
held 84 and 32 ms at 500k and a million: under budget, and growing with the
holders. The kept searches, lists and holders move none of them (part 2,
part 9).

### E23 — A page that gives way to another lays the page out once a row *(high, every page change)*

Found 2026-11-11 from your Inbox: on four of your pinned pages the title
came 0.35 to 0.88 s before the page's rows, over the rows of the page
before. A probe of the packaged app on a copy of evalspace, clicking the pins
in turn, found the main process answering every read in 0 to 6 ms and the
window frozen for one long frame after the title showed: Pessoas 160 ms,
Projectos 186 ms, Diário 132 ms, Rascunho 323 ms. The build of 2026-11-08,
before EA14, froze as long. Two causes forced a layout once a row, and a
third left the title waiting on its rows:

- Every row carries a `layoutId`, and motion measures a row with one as it
  unmounts. React removes a page's rows one at a time, so each measure came
  after a removal and laid the page out again: 215 of Rascunho's 301 ms.
  A row that leaves in a commit that took no snapshot (a navigation, a list
  arriving, a filter, a window's scroll) is now measured not at all
  (`lib/row-layout-group.ts`): nothing travels from it, by the rule that rows
  travel only in an edit's commits (`useRowTravel`). An edit's commit
  measures every row before it changes the DOM, as before.
- Each note set its height from script as it mounted (`BlockNote`'s
  `fit`): 34 ms on Diário's ten notes. Its height now follows its lines by
  CSS (`field-sizing: content`), the same box to a hundredth of a pixel on
  each of them.
- A search node's page read its node, its query and then its results after
  it opened, three answers in turn, and the window kept the page before's
  rows until the last came. The read ahead every jump and hoist makes
  (`usePrefetchPage`) reads them too, waiting up to 100 ms for the results,
  and the page's hooks take them in the render that opens it
  (`primeBlock`, `primeSearchQuery`, `readSearchAhead`).

Since, on the same probe, each pinned page shows its title and its rows in
one frame, 18 to 92 ms after the click (75 to 500 ms before, the rows
landing apart), and the longest frame is 20 to 81 ms. **Test**:
`e2e/page-change.spec.ts`, which fails on the build before: a pinned page
giving way to another measures none of its rows; a pinned search node
opens with its results under its title, never the page before's; and a
note is as tall as its lines with no height set on it.

### E24 — A run of the whole graph's places saved one row at a time *(critical at scale; ✅ fixed 2026-11-12)*

Found by EA14d part 5's measure (`docs/plans/ea14-the-graph-at-a-million.md`,
Part 5, the measure): every whole layout saved each node's place as a row of
`graph_node_positions`, through three triggers, and the shared document read
each in as a record of its own, into its log and its history. At 100,000
nodes the save held the main process 0.7 s and the document 1.7 to 6.9 s,
adding 5.3 MB to the log; at a million, 13 to 41 s and 6 to 15 minutes, 49
MB a layout. Your answer of 2026-11-12: a whole layout kept as a whole. A
run's places are kept by slot (`graph_layout`), patched into the graph's
chunks from the places the window sends, and written to the folder in 64
files by group, their text made on a thread; the document keeps a drag's
alone. Since, at 100,000 nodes: the save 0.09 to 0.10 s in pieces of 25 ms
at most, the files' text 0.1 s on the thread, nothing in the document; at a
million: 1.0 to 1.1 s in pieces of 30 ms, 1.7 s on the thread, the files
checked and written a group a task (about 3 ms each), nothing in the
document. A drag at a million rewrites its group's file, 0.9 MB, where the
whole file was 2 s. **Tests**: `graph-kept.test.ts` (the walk with whole
layouts, a run's change set owed), `graph-places.test.ts`,
`kept-index.test.ts`.

### E25 — The document's log step reads in everything waiting, in one task *(high at scale)*

Found by the same measure. A second after the writes pause, the session
writes the document's log (`WorkspaceDocument.saved`), whose `flush` reads
every record still queued in one task; the translator's ticks of 200 have
had about a second. At 100,000 places that froze the main process for
seconds. Whole layouts no longer reach the document (E24), but any write of
that many rows still does. Direction: the log takes what the ticks have
read, and the rest waits for the next pause; the close alone reads all.

**Fixed 2026-11-22** (EA15b part 3, [`plans/ea15-the-budgets.md`](./plans/ea15-the-budgets.md),
88f1148b), in the other direction: the role's rule is that a writer names
its files with how far its own log goes, so the log must hold everything
before a landing. A tick translates 10 ids at a time for 25 ms, and a save
that comes due with more than 20 ids still to translate waits for the
translator, which calls it back from the tick that empties its queue. The
log step then has a few records left: measured on main before the fix, 4,
395 and 1,866 ms at 28k, 56k and 100k after a tag came off 1,460, 2,920 and
5,110 rows; since, 2, 3 and 7 ms (1,480, 2,960 and 5,180 rows). The ticks
ran 20 to 27 ms each at 100k, one of 53 ms (E46). `document.test.ts` and
`long-write.test.ts` hold the ticks, the wait and the log's records.

### E27 — At a million nodes, a run's read-back waits behind the GPU *(to check, at the bound)*

Found by EA14d part 6's run at a million nodes (`docs/plans/ea14-the-graph-at-a-million.md`,
Part 6). A run of the whole graph reads its places back into the window's
copy four times a second (`GpuLayout.read`, cosmos.gl's
`getPointPositionsAsync`), for the labels, hover and the level of detail.
The read waits for a fence and then copies; Chrome makes the copy a
synchronous call that waits for the GPU's process to work through
everything sent before it (`CommandBufferHelper::Finish`, 61 to 64 ms in a
trace), and at a million nodes that process sits in the compositor's
backpressure (`CALayerTreeCoordinator::ApplyBackpressure`, 34 to 54 ms),
waiting on a GPU the layout and the far view's links keep full. So 4 to 8
reads in the last level's 60 to 85 s hold the window 100 to 160 ms. At
340,000 nodes, a million blocks if a third are in the graph, none do.
Tried and left: reading 2 MB bands of the drawing's own copy of the places,
each behind its own fence, polled by `getSyncParameter` and by
`clientWaitSync(fence, 0, 0)`, written by `readPixels` and through a
`copyBufferSubData`, as Chrome's non-blocking readback asks
(`CHROMIUM_nonblocking_readback`): each read still waited as long, and
Chrome reported the shadow copy that would have spared the wait discarded
("written, then fenced, but written again before being read back") with
nothing written between. Direction: find what discards the shadow copy
(a trace of the client's readback serials), or read places back only for
what the window needs mid-run (the nodes on screen), or not at all past a
size until the run ends.

### E26 — Every connection keeps SQLite's default page cache *(to check)*

Found by the same measure: no connection sets `cache_size`, so each keeps
2 MB of pages. 500,000 rows written by a key in no order took 15.4 s, 8.2 s
with 64 MB. Direction: measure a larger cache on the gestures the probe
times, and its memory at a million blocks.

### E36 — A filtered list's upkeep at each write *(to check)*

Added with the View panel's filter (2026-11-16, `docs/plans/view-filter.md`,
`services/list-filter.ts`). Each change set re-tests, for every filtered
list a window has read (32 kept at most), the rows it names under that
list: one `retestBlocks` over those rows, as EA8's re-test. A row moved in
or out of a filtered list, or the Trash changing, walks every row under the
list again and re-tests them all: the cost grows with the rows under a
filtered list, not with the workspace. A filtered Calendar or Library at a
million blocks would walk and test a million rows at such a move. Not yet
measured at the four sizes; `pnpm efficiency` gains a filtered list when
this is measured.

**The Library's own path** (2026-11-25, `docs/plans/library-filter.md`).
The Library never takes that walk. Measured on SQLite alone at planning, a
made-up Library with one row under each node: the walk of everything under
it took 99 ms at 28,000 nodes and 590 ms at 84,000, about 2 s at a million
blocks' Library, at every Enter inside a page. So the Library's filter
tests its own nodes alone (`services/library-filter.ts`): a set of the
matching ids, built whole on the search thread, then the ids each change
set names re-tested (0.4 to 1.2 ms for 20 ids at those sizes), and its
windows cut from the Library's kept order (0.5 and 1.4 ms at the far end).
Its first build at a million is E68. The probe (`audit/library-filter.spec.ts`,
model set aside) on evalspace grown to 31,814 and 63,058 blocks, the Library
7,301 and 14,597 nodes, for three filters (rows under a node, the letter
"e", made in the last 30 days):

| At 28k / 56k | Rows under a node | The letter "e" | Made in 30 days |
|---|---|---|---|
| Nodes shown | 5,409 / 10,813 | 3,193 / 6,387 | 1,824 / 3,648 |
| The filter set, its first window (the build) | 54 / 94 ms | 40 / 73 ms | 32 / 55 ms |
| The same window again; a window at the end | 7 / 8 ms; 7 / 11 ms | 3 / 7 ms; 8 / 8 ms | 3 / 5 ms; 6 / 8 ms |
| A window of the orphans under it | 12 / 22 ms | 8 / 25 ms | 11 / 12 ms |
| The counts; with Orphans | 0 / 1 ms; 99 / 200 ms, the first ask (E62) | 1 / 1 ms; 1 / 0 ms | 1 / 1 ms; 0 / 1 ms |
| A node filed by a tag: the call, the window after | 22 / 20 ms, 31 / 60 ms | 17 / 20 ms, 5 / 4 ms | 12 / 10 ms, 4 / 4 ms |
| A Library node's text changed: the call, the window after | 13 / 13 ms, 5 / 5 ms | 11 / 15 ms, 4 / 4 ms | 11 / 10 ms, 4 / 4 ms |
| Longest hold of the main process | 104 / 196 ms | 73 / 104 ms | 65 / 102 ms |

Every hold stays under a quarter second at both sizes. The longest are not
the filter's: the first ask for the orphans (E62: 97 ms at 28k, 196 ms at
56k), and the save a second after each write (48 to 146 ms). The filter's
re-test of a write's ids is one statement of 3.4 to 4.1 ms, and the windows
after a write land in 4 to 60 ms.

### E28 — A million blocks can't be opened: the main process and its worker threads share one heap of about 4 GB *(critical at scale)*

Found 2026-11-14 by EA15a's measure
([`plans/ea15-the-budgets.md`](./plans/ea15-the-budgets.md), EA15a,
measured). Electron 44's V8 keeps every heap of a process in one cage of
compressed pointers: the main thread's and each worker thread's
(`services/search-runs.ts`, `org-sync/snapshot-builds.ts`,
`graph-places.ts`, `rebuild-behind.ts`) share about 4 GB. The limit reads
4,192 MB, and no flag raises it. On the packaged app's own Node, with the
main thread holding 2.3 GB, a worker ran out at 0.9 GB; with the main
thread holding less, the same worker ran.

- **A million blocks** (evalspace grown, 3.3 GB with its last 100 versions of
  History): the first open with no index ran out after 5¾ minutes, 2.67 GB
  in use and an allocation larger than the 1.2 GB left refused. Aleph quit.
  The last line it logged was History's versions coming in from the folder.
- **502,574 blocks** opened. A tag deleted from 22,825 rows saved its 7
  files in 33 s, and a minute later a worker thread ran out and Aleph quit
  (the crash report: `node::OOMErrorHandler` on a worker thread). The
  phone's snapshot builds on its thread once the saves settle, and at that
  size each build ran 3,506 searches in about 2 minutes; it is the likely
  one, to confirm.

The probe reads memory at each gesture's end, after the work: the main
process's heap read 109 MB after the first open at 100k and 428 MB at 500k,
and its peak in between went unseen.

**Fix** direction: work that holds a large part of the workspace in memory
at once moves into a process with a heap of its own (a utility process, as
the semantic index already is), or reads by part. The load first (E29),
then the join, a take (E21), and the snapshot's build until M6 retires it.
**Test**: the probe opens and joins a million blocks with each process's
peak under a ceiling the run sets; a unit test holds a load's peak heap to
a bound at 100k.

**Built 2026-11-15** (EA15b part 8, `plans/ea15-the-budgets.md`, Part 8):
the first open, a join, a large take and the idle check's render run in
the jobs process, a utility process with a heap of its own, forked per
job and killed once its answer lands. The unit test holds a 100k open's
main-process heap growth under 128 MiB with the load in a real child
(`open-heap.test.ts`, under `pnpm test:perf`; the folder's text alone is
about 45 MiB there), and the sampler saw no growth. The 500k catalogue
and the million's open are the probe's to confirm.

**The 500k catalogue, run again 2026-11-15** (`500k-part8.json`): the
first open completed through the jobs process (147 s wall, the main
process held 1.8 s across the whole launch where it was held throughout
before), and the catalogue ran to the paste of a thousand rows, where the
main process itself ran out and Aleph quit (SIGABRT,
`node::OOMErrorHandler`, main heap 1.9 GB at the paste's row). The killer
sits in the parts still ahead: E22's rename tail had just made a save of
63,081 blocks across 843 files (43.8 s on the main process), and the
writer since part 1b keeps every touched file's text and cut with no
size bound, so that one save left roughly the folder's text held twice.
EA15a's killer — the tag-delete take on a worker thread — was never
reached; the take now imports in the jobs process. The catalogue
completes when parts 2 and 3 land (the rename kept by the node, the
large own write in ticks) and the writer's held files take a bound
again.

### E29 — The first open and a second computer's join hold the main process from start to end *(critical at scale)*

Found 2026-11-14 by EA15a's measure. The load into a fresh index and a
computer's join of the document (`WorkspaceDocument.join`) run on the main
process in one stretch. The open held it 4.8 / 5.7 / 21 / 133 s at 6k /
25k / 100k / 500k, and the join 4.4 / 9.6 / 36 / 257 s, with 15.4 and 20.8
million statements at 500k. Nothing else is answered meanwhile, so a
window can't be told how far the work has got, and EA15d's state at launch
would have nothing to show. A rebuild behind the window (EA11) runs on a
worker thread, which E28 rules out at a million.

**Fix** direction: the load and the join in a process of their own (E28),
reporting how far they've got, the index taken over when done as a rebuild
behind the window is. **Test**: the probe's longest hold of the main
process stays under a frame through a first open and a join at 100k.

**Built and measured 2026-11-15** (EA15b part 8): the open and the join
run in the jobs process, the session answers with a new `opening` status
and the window shows how far the job has got, and the continuation opens
the kept index the job left (8 ms at 100k). On the packaged build at
100k, against a floor of 129 ms that the app's own start holds the main
process on an empty workspace (its bundle's evaluation), a second
computer's join held 152 ms to ready and 35 ms through the settle after,
where EA15a measured 36 s; a first open that also seeds the document held
412 ms, the seed's plan computed in one stretch at the open (about 280 ms
of it, before part 8 too). The test's frame bar sits under the app's own
floor at the probe's boundary, which spans the whole launch; the holds
that remain are the floor, the seed's plan, and the kept open's settle
passes (E32, part 6).

### E30 — A save renders its whole file *(high, every save at scale)*

Found 2026-11-14 by EA15a's measure. A save renders each file it touched
alone from the index (EA12b), so its cost is the file's size. The grown
workspaces file most of their pages under one month (`library/2026-09.org`,
4.9 MB at 100k and 24 MB at 500k). A Tab in a page there held the main
process 63 / 157 / 397 / 2,045 ms at 6k / 25k / 100k / 500k. The idle check
renders the file again 30 s later (1.8 s at 500k), and History's commit
writes it whole into its scratch folder (21 MB in one commit after a paste
at 100k). A tick, a tag, an undo or a pause in typing in that file holds
alike. The row answers in its first commit at every size (5 ms for a Tab at
500k), and the next key waits for the main process.

The bound is set by the model: a month's file holds every page made that
month, and a page holds any number of rows, so one page of 100,000 rows is
a 5 MB file in a workspace of any size.

**Fix**, to decide: write a file by heading, the changed headings' text
spliced into what Aleph last wrote to it (`LastWritten`), the idle check
reading the spliced headings; or files cut finer, a large page in a file of
its own, which changes the folder's layout as Emacs reads it. **Test**: a
row typed in a page of a 20 MB file saves within a frame's time, the file
equal to a full render (`org-writer.test.ts`).

**Decided 2026-11-14: by heading.** Parts 1a and 1b built the same day
(`docs/plans/ea15-the-budgets.md`, part 1): a save renders the headings its
writes reached and takes every other subtree from the text the last save
wrote. A Tab at 100k beside the 21.6 MB file: 21 ms held, 77 ms from its
copy, 18 rows read (`org-writer.test.ts`, a Tab in a page of 50,000 rows
reads 9). Part 1c built the same day: a save's blob ids are hashed and its
files staged through the thread pool, and the save lands in one tick with
its record. At 500k a save's bytes held the main process 222 to 254 ms and
hold it 44 to 60, History's commit of the file 78 to 83 and now 25 to 29
(`save-pool.test.ts`). Open until part 1d: the idle check renders the file
whole on the main process.

### E31 — A live reload reads its whole file, twice *(high at scale)*

Found 2026-11-14 by EA15a's measure. A reload (`org-sync/reload.ts`, EA11)
reads the changed file and what Aleph last wrote to it whole, then writes
only the headings that read differently. Its statements took 5 ms at 100k
and 83 ms at 500k; the main process was held 0.12 / 0.27 / 0.71 / 3.1 s at
6k / 25k / 100k / 500k, and its heap reached 742 MB at 500k. **Fix**
direction: cut both texts at their headings first, by their `:ID:` lines,
and read only the headings whose text differs. **Test**: `reload.test.ts`'s
walk at a 20 MB file, one heading edited, reads one heading.

**Fixed 2026-11-22 for a change of few headings** (EA15b part 4, [`plans/ea15-the-budgets.md`](./plans/ea15-the-budgets.md),
Part 4, built: 88471b12 to ba13d896). A changed file and the text Aleph last
wrote to it are cut by heading and walked together (`readInPart`), and the
reload reads the headings that differ; changed files of 16 MiB or more are
read in the jobs process; the save after it renders the headings the reload
wrote; a reload of 100 headings or more runs through the write line in
slices. The probe (`audit/outside-reload.spec.ts`, search by meaning off) on
evalspace grown to 31,004, 61,448 and 107,114 blocks, its largest Library
month 5.5, 10.9 and 19.1 MB, the main process's longest hold:

| | 28k | 56k | 100k | Main before, at 100k |
|---|---|---|---|---|
| A word changed in a row | 118 ms | 164 ms | 132 ms | 2,890 ms |
| A row added | 94 ms | 118 ms | 91 ms | 1,796 ms |
| 20 rows moved to another page | 150 ms | 142 ms | 139 ms | 1,766 ms |
| The file as it was at launch | 130 ms | 169 ms | 136 ms | 1,747 ms |
| A word changed with an unsaved edit in another file | 92 ms | 144 ms | 145 ms | 6,392 ms |
| Their peak heap | 36 to 59 MB | 80 to 99 MB | 114 to 140 MB | 509 to 616 MB |
| An older file, a tenth of its pages gone (1,464 / 2,928 / 5,124 headings) | 556 ms, landed in 2.7 s | 988 ms, 6.6 s | 1,605 ms, 15.8 s | 26,290 ms |
| The newer version back | 583 ms, 2.5 s | 1,385 ms, 6.5 s | 5,277 ms, 18.2 s | 26,340 ms |
| A page added at the file's end | | | 2,050 ms | 2,988 ms |

Each of the first five reads one file in one try and 2 to 66 headings of up
to 51,002; at 100k the file is read in the jobs process in 249 to 419 ms.
The budget is 250 ms a hold. A change of thousands of headings stays past
it, in slices of 35 ms at their median with these holds among them: a try's
reads and plan in one task (1.5 s at 100k), the Library's refile (E55), the
day clones' pass (E56), change sets of 258 to 310 ms, the save's landing
(E58), three tries with one rolled back mid-way (E54), and a heap of 834 MB.
The reload a debounced save makes still runs in one go (E59). All of it is
part 4b. What else remains is filed: a page added (E53, E54) and the
rebuild after a refused reload (E57). `reload.test.ts`, `part.test.ts`,
`found-reload.test.ts`, `long-reload.test.ts` and `e2e/live-reload.spec.ts`
hold it, and the kept views are held through a reload in slices by
`test-support/outside-reload.ts`'s cases in their five tests.

**Fixed 2026-11-25 for a change of thousands of headings** (EA15b part 4b,
Part 4b, built: c3c876b4 to a68b94cd). A reload asks for the files it needs
before its first write. It goes in turns once a try asks for more files,
reads a text past a million characters or writes 100 headings or more: the
write line is held, each try is a task, a large text is parsed and compared
in pieces, and the window shows a line from 0.3 s in. The passes after the
writes run a chunk a step (E55, E56), the commit and the checkpoint are a
task each (E44), the save after it follows the document (E58), and the
reload a save's timer makes runs the same way (E59). The same probe, the
two cases found by a save in its default run, on evalspace grown to 31,794,
63,018 and 102,048 blocks, the month 5.5, 11.1 and 18.0 MB, the main
process's longest hold:

| | 28k | 56k | 100k, two runs | Part 4, at 100k |
|---|---|---|---|---|
| An older month found by the watch, a tenth of its pages gone (1,464 / 2,928 / 4,758 headings) | 71 ms, landed in 1.9 s | 93 ms, 4.2 s | 143 and 140 ms, 8.2 and 8.4 s | 1,605 ms, 15.8 s |
| The newer month back | 68 ms, 2.0 s | 116 ms, 4.9 s | 204 and 180 ms, 10.1 and 9.7 s | 5,277 ms, 18.2 s |
| The older month found by a save's timer | 70 ms, 1.9 s | 88 ms, 4.0 s | 132 and 134 ms, 7.5 and 7.6 s | 12,153 ms, one go |
| The newer one found the same way | 64 ms, 1.8 s | 112 ms, 4.4 s | 195 and 181 ms, 10.7 and 10.5 s | one go |
| A page added at the file's end | | | 153 ms | 2,050 ms |
| The five small cases | 74 to 131 ms | 123 to 157 ms | 71 to 113 ms | 91 to 145 ms |

No try rolls back, and a slice runs 35 to 39 ms at its median. What a file
asked for whole still costs (E54, part 4c): the older month takes three
tries and reads 27 of 183 files whole at 100k, 2.8 s before its first slice
in tasks of 107 ms or less, with a heap of 673 to 716 MB. What stays past
100 ms a slice at 100k: a placement's insert in the newer month found by a
save, 14 to 16 slices (E70); one slice of 180 to 204 ms, the kept graph
settling behind the stubs; and the checkpoint with a tick of the
document's, 132 to 168 ms (E44). `reload.test.ts`, `long-reload.test.ts`,
`long-reload-save.test.ts`, `found-reload.test.ts`, `write-line.test.ts`,
`library-filing.test.ts`, `clone-repairs.test.ts`, `@aleph/org`'s
`parse.test.ts` and `e2e/live-reload.spec.ts` hold it.

**What a try reads, cut down 2026-11-26** (EA15b part 4c, Part 4c, built).
A list that changed at one end is read by its window (E53), and a file a
try asks for by the headings asked of it (E54). The same probe, on evalspace
grown to 27,714, 63,906 and 100,098 blocks: the older month lands in 1.1,
3.0 and 6.1 s, the newer one in 1.6, 4.2 and 8.7 s, the page added in
0.36, 0.79 and 1.1 s; the longest hold of a large case is 141, 134 and
166 ms, and of a small one 131, 176 and 117 ms; the heap peaks at 438 MB
at 100k. Every large case still takes three tries and reads the changed
month whole in the last (E54, what stays).

**Two tries, and no Library month whole, 2026-11-26** (EA15b part 4d,
Part 4d, built). A Trash entry's place is read with its page's rows, and a
Library month's window stays as it was (E54, E53). The same probe, on
evalspace grown to 28,139 and 64,895 blocks, on a busy Mac: every large case
takes two tries and reads no Library month whole; the older month lands in
1.4 and 4.1 s with a heap of 94 and 180 MB (156 and 293 in part 4c), the
newer one in 1.8 and 6.1 s, the page added in 0.12 and 0.21 s with a heap
of 61 and 136 MB (140 and 210); no task before the first slice passes
100 ms. The longest hold of a large case is 152 and 154 ms. The five small
cases hold 124 to 159 ms at 28k and 136 to 310 ms at 56k over two runs,
longer than part 4c's 63 to 131 and 124 to 176, and past the quarter
second in two holds at 56k. That is the Mac's load: run back to back at
56k, main and the branch hold alike, and on a quieter Mac both hold 117 to
178 ms, within 17 ms of each other in every case. 100k was not run (under 4 GB
free), so the 100k column above stands as part 4c left it. What stays is
filed: the cut of a file asked for by heading on the main process (E71),
and the save after a page added (E72).

### E32 — A relaunch on the kept index settles whole tables *(high, every launch, ✅ fixed 2026-11-27)*

Found 2026-11-14 by EA15a's measure. A folder whose files are as recorded
opens the kept index with no load (P1), then runs the settle passes over
whole tables: `UPDATE block_properties SET source = 'adhoc' WHERE source !=
'adhoc' AND id NOT IN (…)` (120 ms at 100k), its twin setting `'tag'`, and
the delete of fields left with no value. The open held the main process
0.22 / 0.23 / 0.55 s at 6k / 25k / 100k, with 5, 3 and 3 whole reads; 500k
wasn't reached (E28). At a quiet launch the first pass rewrote 12,614 rows
at 100k, which says a load and the settle disagree about those rows' source:
to check first, since `kept-index.test.ts` holds the kept index equal to a
rebuild. **Fix** direction: settle what the last session logged as it
wrote, by trigger, as `graph_pending` does. **Test**: a relaunch on a
kept index writes no row and reads no table whole (`statement-scans.test.ts`
extended to the open's path).
**Corrected** (2026-11-26, part 6's planning): the 12,614 rows were not
rewritten at a quiet launch. That launch followed the catalogue's delete of
a tag from the rows carrying it. The fields those rows held keep their
tag's mark for the session, so an undo finds them, and the next open turns
them into loose fields, as a read of the files gives them: 742 field rows
in each of 17 copies. A load and the settle agree, and that work stays. On
main before the fix a launch with nothing in between rewrote no field row
at any size measured; it wrote 66 rows, the records of the folder's copies
(the Graph's 64 places files, the image widths, the settings), each
recorded again with what it already held.
**Fixed** (d2c22beb, 872a3931; EA15b part 6,
[`plans/ea15-the-budgets.md`](./plans/ea15-the-budgets.md)): triggers log
into `fields_owed` (migration v46) what a write can leave with a field row
no load builds: the block, the tag's name, or the tag's block. The open
settles the rows of the blocks logged, and of the blocks carrying a logged
tag or a tag that extends it, and empties the log; with nothing logged it
reads one row of the log. The folder's copies are recorded only when they
change. Measured 2026-11-27 at 28k, 56k and 100k (28,226, 65,098 and
101,970 blocks) by `audit/relaunch.spec.ts`, three launches a size (quiet,
quiet again, after a note on a row): the open's own statements read no
large table whole and write no row, where they read 3 and wrote 66; the
main process's longest hold is 171 to 190, 165 to 186 and 177 to 179 ms,
where it was 205 to 230, 271 to 276 and 325 to 337 ms on main the night
before; `open` in the profile takes 61 to 72 ms at every size, where it
took 113 to 223. The three statements cost 1.5 ms per thousand nodes, so
about 1.5 s at a million, and the hold no longer grows with the workspace.
The launch after the largest tag is deleted from 1,254, 2,926 and 4,598
rows reads no large table whole and rewrites 3,934, 9,178 and 14,422 field
rows in 37, 96 and 148 ms, holding 218, 275 and 327 ms once (228, 294 and
356 before); the launch after it holds 170 to 174 ms. What the log adds to
a write, on SQLite alone: about 1.7 µs a row for a tag taken from its
blocks, about 8 µs a field row made. `statement-scans.test.ts` holds that
an open on the kept index with nothing logged writes no row and reads no
large table whole, and that an open after a tag taken, a field bound or an
Extends changed settles by the log; `services/fields-owed.test.ts` holds
the log's settle to the settle of every row over random writes, and each
of the 20 triggers by its own write; `kept-index.test.ts` holds the log
empty after every open. Left: the first launch after the update settles
every row once; the rows a settle rewrites after a large tag delete stay
in the hold before the window, about 10 µs a row; the Graph's places files
(E73), the two fixed costs in `open` (E74), and the Trash's settle at the
open (E42).

### E33 — A large write of your own holds the main process for its whole length *(high at scale)*

Found 2026-11-14 by EA15a's measure. A paste of 1,000 rows held the main
process 0.72 / 0.83 / 1.2 / 2.6 s at 6k / 25k / 100k / 500k. Its 65,000
statements are the same at every size, and each takes longer as the tables
grow (an insert into `placements` 0.38 ms at 100k, through the triggers
every write feeds). Its later work held 0.17 / 0.62 / 2.4 / 16.8 s: the idle
check rendering the files it touched (E30), 456,056 blocks in their scope at
500k. A tag deleted from the rows that carry it held 0.28 s for 275 rows,
1.0 s for 1,375 and 5.0 s for 4,675. At 500k, for 22,825 rows, the main
process was still held when the probe's 30 s wait for its next click ran
out, and the save took 33 s. The rows answer in the window's first commit at
every size. E25 follows each of these. **Fix** direction: a large write in
ticks, as E21's take: the window's rows first, then the writes a few hundred
rows a tick, a gesture made meanwhile merged after it. **Test**: a paste of
1,000 rows at 100k spends no tick past a frame.

**Fixed 2026-11-22** (EA15b part 3, [`plans/ea15-the-budgets.md`](./plans/ea15-the-budgets.md),
Part 3, built: ec17a8f3 to e8804f96). A write of 100 rows or more runs in
slices of 40 ms inside one transaction held open across ticks, every other
call waiting its turn behind it; its statements are prepared once; its save
renders in the jobs process past 500 named blocks or 8 files; the undo and
the redo of a tag's delete are one call each; and the window shows its
count and takes no input from 0.3 s in (your answer of 2026-11-22). The
probe (`audit/large-write.spec.ts`, search by meaning off) on evalspace grown
to 30,940, 61,320 and 106,890 blocks, the main process's longest hold:

| | 28k | 56k | 100k | Main before, at 100k |
|---|---|---|---|---|
| Paste 1,000 rows | 91 ms, written in 0.49 s | 97 ms, 0.47 s | 98 ms, 0.61 s | 1,519 ms |
| Select All's Delete, 1,014 rows | 86 ms | 81 ms | 91 ms | 1,596 ms |
| Its undo | 82 ms | 84 ms | 82 ms | 1,372 ms |
| Undo the paste | 85 ms | 84 ms | 118 ms | 3,297 ms |
| Redo the paste | 92 ms, the rows back | 91 ms | 87 ms | refused (F12) |
| Delete #bug (1,480 / 2,960 / 5,180 rows) | 121 ms, written in 1.0 s | 119 ms, 2.3 s | 190 ms, 4.8 s | 5,501 ms |
| Its save, on the main process | 9 ms | 14 ms | 27 ms | 1,121 ms |
| Undo the tag deleted, one call | 178 ms, 2.0 s | 107 ms, 4.7 s | 194 ms, 12.0 s | 39.6 s to the window's first change |
| Redo it, one call | 103 ms, 1.4 s | 133 ms, 2.6 s | 193 ms, 5.3 s | not measured |

A slice ran 36 or 37 ms at its median at every size, in every write but
the boxes' of the tag's undo (60 ms over 13 slices at 100k). One slice
passed 100 ms at 100k, 142 ms in the tag's delete, 112 of them its change
set (the kept counts filling a tag's carriers 61 ms, the kept graph 32 ms).
The budget is 250 ms a hold. What remains is filed: the commit (E44, 179 ms
at 100k), the fork (E43), the Trash settled at every row (E42), History's
read of the copies (E45), the long list's record (E46), the whole render
(E47) and the large writes still in one call (E48). `services/write-line.test.ts`,
`long-write.test.ts`, `save-job.test.ts`, `save-away.test.ts` and
`e2e/large-write.spec.ts` hold it.

### E34 — A long list counts its whole length at every open *(medium at scale, ✅ fixed 2026-11-22)*

Found 2026-11-14 by EA15a's measure. A list past 500 rows is read by window
(EA10), and its length is a count of the whole list at each open: the
Library's, `SELECT COUNT(*) FROM placements p WHERE p.parent_id IS ? AND
(p.block_id NOT IN (SELECT block_id FROM trash) …)`, took 273 ms at 500k,
the main process held 276 ms (25 ms at 100k). **Fix** direction: keep each
long list's length, changed by the change sets, as `list-kept.ts` keeps a
sorted list's order. **Test**: `list-window.test.ts` holds the kept length
to a count after each write of its walk.
**Fixed** (c4d495bf, 3fcf4623; EA15b part 5b,
[`plans/ea15-the-budgets.md`](./plans/ea15-the-budgets.md)): `list_rows`
holds each list's rows, tasks and done, kept by nine triggers on
`placements`, `trash` and a block's `task_state`, and a list's length and a
row's count of its own list read that row. The rows before a window's place
are counted in from the list's nearer end. Measured 2026-11-22 at 28k and
56k (36,033 and 71,505 blocks, the Library 7,113 and 14,221 rows): the
Library's first open after a load runs 1,579 and 1,621 statements in 25 and
19 ms, and after a relaunch 1,645 and 1,687 in 20 and 26 ms, with no count
of the list among them, where the count alone took 23.7 and 24.3 ms at 56k.
A row made at the end of a page of 5,000 and 10,000 rows runs 1,850 and
1,866 statements where it ran 21,304 and 41,384, its `read_children_windows`
4 to 5 ms where they took 124 and 250 ms. The probe at 100k did not run:
an iOS simulator another session booted stayed up through the run. On
SQLite alone the kept row reads in 0.06 ms for a list of 28,000, 280,000
and 1,000,000 rows, where the count took 10, 111 and 288 ms. What the
triggers add to a write, by the large-write probe at 28k on a build before
and one after, two runs each: a paste of 1,000 rows 469 and 438 ms in its
slices before, 472 and 459 ms after; a tag deleted from 1,480 rows 979 and
924 ms before, 943 and 982 ms after. `list-rows.test.ts` holds the table to
a count of the tables after each write of the writer's walk, at each slice
of a large write and after a load, the reload's, the devices', the kept
index's and the gestures' walks after theirs (`listRowsApart`), and
`statement-scans.test.ts` holds that a window at a long list's start or end
counts no whole list. The probe is `audit/long-lists.spec.ts`. Left: a
count under a filter (E62, E36), a window at the middle of a long list
(E64), and the document's tick under a long list (E46).

### E35 — The first calendar picker after a load counts every day *(medium, once a load)*

Measured and fine on 2026-11-13 (v27, below: about 0.7 s at a million rows,
once). EA15a measured it at 0.015 / 0.046 / 0.11 / 0.54 s at 6k / 25k / 100k
/ 500k, one statement for each day (60,518 at 500k, about 20,000 days in
the grown copy). Days grow with the years a workspace covers (365 a year),
and the grown copies repeat evalspace's days across years, so a real
workspace reaches 20,000 days after 55 years. It passes a quarter second
once, the first picker after each load. **Fix** direction: count the days
as the load writes them. **Test**: a load leaves no day to count.

**Fixed 2026-11-19** (EA15b part 5a): a load counts every day as it ends
(`fillDayRows`, `services/day-rows.ts`), day by day, a seek down from each,
which measured faster than one statement over the whole calendar (2.7 ms
against 21 ms on evalspace's 8,052 blocks). A load runs in the jobs process
since part 8, so the main process counts none; the first picker reads the
counts. A past version History opens skips the count (`days: false`).
`day-rows.test.ts` holds that a load leaves no whole count to the first
read.

### E39 — A node's save still reads its holders' rows for what a page shows *(fixed 2026-11-28, EA15b part 9)*

Found 2026-11-21 by EA15b part 2d's probe ([`plans/ea15-the-budgets.md`](./plans/ea15-the-budgets.md),
"Part 2d, built"). With the document's translator no longer reading every
holder, a word typed in a node 14,087 values name holds the main process
191 ms at 100k: the node page's References read every holder at each read
(`read_entries_windows`, 7 calls and 1,251 ms over the probe, about 160 ms
a call; `holderRefs`, `services/placements.ts` then, `services/holders.ts`
since E39), the task boxes' check
33 ms, the kept searches' field lookup (`SearchKeeper.fieldsNaming`) 15 ms,
and the edit's end's read of every value naming the node with a label of
its own (`settle_labels`) 78 ms at 56k with a cold cache. Under budget at
100k today; each grows with the holders. **Fix**, to plan: the References'
count and window read by index over the holders, and the edit's end's read
by the labels that differ alone. **Test**: a word typed in a node 100,000
values name within 250 ms.

**Measured again 2026-11-27/28, at 500k and a million** (EA15b's night run,
below): the first letter shows in 17 and 18 ms, and the main process is then
held 5.8 s at 500k and 13.5 s at a million. Nearly all of it is the
References' window read (`read_entries_windows`, 10 calls crossing in one
tick): one statement reads every row naming the node, 56,484 rows a call at
500k and 112,968 at a million, for a window of a few dozen (6.7 s and 15.9 s
of statements). The node's save itself (`update_block`) is 135 ms at 500k
and 230 ms at a million, two lookups of the fields naming the node. Your
rule (2026-11-27): "typing a word can never take 5.8 s, and no progress bar
or loading state would mitigate that." The save is sent 300 ms after the
last key, so a pause of a third of a second mid-sentence sets it off and the
keys after it wait. E39 is first in the fix order. **Corrected by part 9's planning (2026-11-28):** most of those seconds are the catalogue's End key, which on the Mac scrolls the page through the References with the caret in the title, each window call on the way reading every holder (0.65 s a call at 500k, about 1.6 s at a million). The typed word's own reads are about 0.7 s at 500k and 1.3 s at a million, over five calls, each also reading every value naming the node. Part 9 plans both away.

**Fixed 2026-11-28 by EA15b part 9** ([`plans/ea15-the-budgets.md`](./plans/ea15-the-budgets.md), "Part 9, built"). A node's holders are read light, once, and sorted in References' order; from 500 values they are kept in the main process, sorted on the search thread and moved by each change set (`holders-kept.ts`), and each window places its own rows. The word's own reads read none of the holders: the fields naming a node are counted (`value_fields`, migration v47), the task boxes' read follows a text that says `true`, the save picks the nodes first and counts their values from `value_fields`, and the document's own labels have a partial index. The catalogue measures the node's page, its End and the word as three gestures. The rename probe, main process's longest hold: the page 16, 87 and 139 ms at 100k, 500k and a million; End 36, 129 and 163 ms; the word 58, 83 and 95 ms. End stays past the plan's 100 ms at 500k and a million, inside EA15's 250 (E99).

### E40 — A catch-up writes its largest file once a step *(medium at scale, every rename)*

Found 2026-11-21 by the same probe. Each catch-up step is a save of its
own, so a large file holding many of a renamed node's holders is written
once a step: at 100k, 1.79 GB landed in the folder (the 20.1 MB month 81
times), and as much again in Aleph's copies, for one rename; at 56k
260 MB. iCloud syncs each version. **Fix**, your answer of 2026-11-20:
part 2e, steps that render with a save landing about once a second,
measured first. **Test**: one rename at 100k lands each file a few times.

**Fixed 2026-11-21** (EA15b part 2e, 43e7c370, 5d178630, 53086a64): a step
renders its holders into the writer's kept files and writes nothing, and
one save lands what the steps rendered about once a second, at eight files
ahead, or at their end. One rename at 100k lands 101 MB in the folder
(1,792 MB before), the 19.0 MB month 4 times (81 before), and ends 5.2 s
after its first step (11.0 s before). At 56k 31.5 MB, the 10.8 MB month
twice; at 28k 11.4 MB, every file once but one small one. `org-writer.test.ts`
and `labels-steps.test.ts` hold the steps and their landings.

### E41 — The document's database commits at each save's landing and at each log tick *(low, bites with many saves a second)*

Found 2026-11-21 in the planning of EA15b part 2e ([`plans/ea15-the-budgets.md`](./plans/ea15-the-budgets.md),
Part 2e). Each save's landing calls `document.rendered()`, and each save's
log tick `document.saved()`: each writes one row of `meta` in `document.db`,
a commit with a sync of its own. By Part 2d's counters, with a save at each
catch-up step, that statement took 0.18 ms a run at 28k (34 runs), 0.25 ms
at 56k (72 runs) and 0.86 ms at 100k (224 runs, 193 ms in all), where the
folder was taking 180 MB a second; the excess at 100k matches the one
180 ms step of that run. With a landing a second (part 2e) the same rename
runs it 4, 6 and 12 times, at 0.13, 0.15 and 0.20 ms a run. Left as it is.
**Fix**, to plan when it bites: the two marks written in one commit, or
with the next write the document makes. **Test**: a save's landing makes no
commit of its own in `document.db`.

### E42 — The Trash is settled whole at each block trashed or restored *(medium at scale, every large Delete)*

Found 2026-11-21 in the planning of EA15b part 3 ([`plans/ea15-the-budgets.md`](./plans/ea15-the-budgets.md),
Part 3). `settleTrashHeld` walks the whole Trash at each block trashed or
restored: 0.85 ms a row at 1,014 rows, 859 of the 1,411 ms a selection's
Delete took at 56k, and growing with the batch and with the Trash, so with
the square of the rows. Left as it is by part 3: settling once a batch
changes which rows a later row of the same batch finds live. In slices
since, so it lengthens the write and holds nothing. **Fix** direction: the
held rows kept by change, each trash or restore settling its own block and
what it holds. **Test**: a Delete of 1,000 rows walks the Trash a bounded
number of times.
Measured again 2026-11-22 with part 3 built: Select All's Delete of 1,014
rows is written in 1.2 s at every size (30, 27 and 29 slices at 28k, 56k and
100k), and its undo in 1.2 to 1.3 s, where the paste of 1,000 rows takes
0.5 to 0.6 s.

### E43 — A job's fork holds the main process *(medium, every large save and every idle check)*

Found by the same planning. Starting a job in the jobs process holds the
main process 50 to 170 ms, outside JavaScript: at each large save's start,
and at the idle check's, 30 s after every burst of saves (134 ms seen on
main at 100k before part 3). **Fix** direction: one jobs process kept warm
between jobs, or forked ahead while the save's second runs down. **Test**:
a large save's start holds the main process a frame or two.
Measured again 2026-11-22: 68 and 67 ms before two of the tag's three saves
at 100k, 41 ms or less at every other large save's start.

### E44 — The commit of a large write is one task that grows with it *(medium at scale, in part ✅ fixed 2026-11-23)*

Found by the same planning: 83 ms after 1,000 rows taken away and 116 ms
after a tag came off 5,110 rows, at 100k. One transaction makes the write
whole or nothing, and its commit writes every page it changed at once.
**Fix** direction, a piece of its own: the commit's pages written ahead in
the slices (a checkpoint by slice), or the write cut into a few
transactions behind one undo step. **Test**: the commit after a tag comes
off 5,000 rows at 100k is 50 ms or less.
Measured again 2026-11-22, with its last slice the longest hold of each
gesture: 52, 112 and 179 ms after the tag came off 1,480, 2,960 and 5,180
rows; 165 and 159 ms after its undo and its redo at 100k; 114 ms after
1,000 rows taken away at 100k; 2 to 6 ms after a Delete of 1,014 rows or
its undo.

**Its cause, and what part 4b took off it** (7b388f3a, 2026-11-23). Two
thirds of a large commit was the WAL's checkpoint: SQLite checkpoints
inside the commit that takes the WAL past 1,000 pages. The line turns
`wal_autocheckpoint` off for its commit and checkpoints in the task after
it, still held. Measured 2026-11-25 at 100k: a tag's delete from 5,018 rows
commits in 62 ms and checkpoints in 102 ms (179 ms in one task before); a
reload of 4,758 headings commits in 60 to 87 ms and checkpoints in 110 to
144 ms (219 to 249 ms in one). The hold around that checkpoint is 132 to
168 ms: a tick of the document's translator runs in the same turn of the
loop, before it. What is left: the checkpoint grows with the write, 25 to
30 ms a thousand headings of a reload, so it passes 250 ms from about 8,000
headings; and the commit alone is past the 50 ms of the test above. The fix
direction stands. `services/write-line.test.ts` holds the two tasks and the
checkpoint put back.

### E45 — History's version after a large save reads every changed file's copy at once *(medium at scale)*

Found by the same planning. After a large save, as after a rename's
catch-up, History takes its version from Aleph's copies (`catchUp`,
`last.readAll`): every changed file's copy read on the main process in one
task, in the landing's tick or the one after. **Fix** direction: the copies
read in the thread pool, or the version made in the jobs process from the
blob ids the landing holds. **Test**: a version after a save of 100 MB of
files holds the main process a frame or two.
Measured 2026-11-22: about 60 ms after each of the tag's saves lands at
100k (7 files, 32 M characters) one task holds the main process 62 to
66 ms, and 34 to 38 ms at 56k; nothing past 20 ms at 28k. Its size follows
the characters saved, which fits this read. No profile covers it: to
confirm when it is planned.

### E46 — The translator reads a parent's whole list at each change under it *(medium, a long day)*

Found by the same planning: the document's tick took 45 to 83 ms where a
changed row sat in a day of 1,014 rows, the tick's 25 ms bound passed by one
read. **Fix** direction: a list's record read by window, or kept by change.
**Test**: a tick stays under 50 ms with a change under a list of 1,000 rows.
Measured again 2026-11-22: after the tag's delete at 100k, 210 ticks of
15 ms on average, one of 53 ms.
Measured again the same day by part 5b's probe, a row made at the end of a
page of rows in your order: `writeLists` took 48 ms at 5,000 rows and 172 ms
at 10,000, so it grows with the square of the list and passes 250 ms near
12,000 rows. It is the next miss of a long list.

### E47 — A render of the whole folder still runs on the main process *(high at scale, rare)*

Found by the same planning. After a failed write, a divergence a check
found, or a shape a render alone can't scope, the next save renders every
file here, as before part 3: the save job takes what the writer's triggers
recorded, and a whole render has no record to hand over. **Fix** direction:
a whole render as a job of its own, the session holding edits as it does
for a take. **Test**: a save after a failed write holds the main process
50 ms or less at 100k.

### E48 — Large writes still in one call *(medium at scale, rare gestures)*

Found by the same planning. Part 3 put in slices the writes a selection or
a tag's use sizes through twelve channels. These still run in one call,
each as long as its rows: a tag renamed or replaced, a tag's task setting,
a Template row added to a tag many rows carry, a field renamed, retyped or
deleted, Empty Trash, and one row with thousands under it trashed, restored
or duplicated (one step of a sliced write, as long as its work). **Fix**
direction: each written as steps and joined to `LONG` in `ipc/index.ts`,
as the twelve were; a row's subtree walked a slice at a time. **Test**:
each has a twin in `services/write-line.test.ts`.

### E49 — A reload hashes each changed file three or four times, from its text *(medium at scale, ✅ fixed 2026-11-22)*

Found 2026-11-22 in the planning of EA15b part 4 ([`plans/ea15-the-budgets.md`](./plans/ea15-the-budgets.md),
Part 4): 168 ms at 100k for a 19 MB file, on the main process. **Fixed**
(67ef3054): a changed file is read as bytes and hashed once, 6 ms, and the
record, Aleph's copy, the role's file and History take that blob.
`workspace-files.test.ts` holds it.

### E50 — The save after a reload renders its file whole *(high at scale, ✅ fixed 2026-11-22)*

Found by the same planning: 1,146 ms at 100k, 43,940 rows read, since the
reload left the writer no base for the file. **Fixed** (c1e50262): the
writer holds each changed file from the text its last save wrote before the
copy moves (`prime`), and a file whose render is the text found has its
copy marked the writer's again. Measured 2026-11-22: 83 to 115 ms at 100k,
35 to 53 ms of it on the main process, 12 to 84 rows read.
`org-writer.test.ts` and `live-reload.test.ts` hold it.

### E51 — A stub's label asks for the files of every text linking it, a few a try *(high at scale, ✅ fixed 2026-11-22)*

Found by the same planning: 7 tries and all 196 files at 100k for an older
version of one file. **Fixed** (88471b12): a candidate that has its row asks
the index, and the others' files are asked for in one throw. Measured
2026-11-22: 3 tries and 31 of 196 files for the same change.
`reload.test.ts` holds it.

### E52 — An unsaved edit in any file makes the reload render and merge every file it reads *(high at scale, ✅ fixed 2026-11-22)*

Found by the same planning: 6.4 s at 100k for a word changed outside while a
day's row waited for its save. **Fixed** (ae8c593d): an unsaved edit counts
only where it reaches (`OrgWriter.reaching`). Measured 2026-11-22: 145 ms at
100k. An unsaved edit in the same file that changed outside is still merged
whole. `live-reload.test.ts` holds it.

### E53 — Under a heading whose children changed, every child is read by its own lines *(medium at scale; the window built 2026-11-26, and a page added reads 13 headings since part 4d; a long list with a trashed row under it is still read in full)*

Found by the same planning: a page added to a month of 8,960 pages reads
8,960 headings. Left by part 4. **Fix** direction: the children that both
texts hold in the same run of the list left out, the list written from
their ids. **Test**: a page added to a month of 10,000 pages reads a
bounded number of headings.
Measured 2026-11-22 with E54: a page added at the end of the 19 MB month
holds the main process 2,050 ms at 100k (2,988 ms before part 4).

**The window, built 2026-11-26** (EA15b part 4c, [`plans/ea15-the-budgets.md`](./plans/ea15-the-budgets.md),
Part 4c, built: 9c1db56e, 2530a218). A list whose children changed at one
end is read without the alike children at its start and its end, but for
one neighbour on each side, and is written between the neighbours' keys;
a windowed list is never written whole. No window where a block is in the
list twice or a child has no key, nor, the Library aside, where a Trash
entry has a place under the list. `part.test.ts` and `reload.test.ts` hold
it: a page added to a month of 2,000 pages hands the comparison 3 headings
of the month, where it handed it 2,002.
**What stays.** In the probe on evalspace the page added still reads its
month whole, in a third try, at every size: the Trash names a page of
that month, which comes back with its rows left out, and the file is then
asked for whole (E54). The reload lands in 0.36, 0.79 and 1.1 s at 28k, 56k
and 100k (1.5 s at 100k in part 4b), its longest hold 75, 134 and 133 ms,
its heap 298 MB at 100k (410).

**The page added reads its page, built 2026-11-26** (EA15b part 4d,
Part 4d, built: 250af6ba, 83b83c73, 2ee57507). What stayed above is closed
at 28k and 56k: the Trash's page is asked for with its rows (E54), and a
Library month's window does not widen to a heading asked for
(`readInPart`'s `topSpans`), since the Library's list is written between
two neighbours whatever lies between them. In the probe the page added
takes 2 tries, reads no file whole and keeps 13 headings in 2 files; it
lands in 0.12 and 0.21 s at 28k and 56k (28,139 and 64,895 blocks), its
heap 61 and 136 MB. Its longest hold at 56k, 154 ms, is the save after it
(E72). Where a write between two neighbours places again a row that
stays, the pages the index holds between them are asked for by their
headings first (`runAsks`, a571f2b2): two Library pages made in one minute
could swap places after a Trash row was put back outside Aleph, on main
from part 4c until that commit. `part.test.ts` and `reload.test.ts` hold
both. Not measured at 100k.
**What stays.** A long list with a trashed row under it, the Library
aside, takes no window: its parent is read with every row, each by its own
lines, so a page of 5,000 rows with one deleted row is read as 5,000
headings when a reload touches its entry. **Fix** direction: the window
kept, the parent read with the one row the entry stood after. **Test**: a
row added to a page of 5,000 rows that holds a Trash entry's place reads a
bounded number of its headings.

### E54 — A part that needs more reads its file whole *(medium at scale; asks by heading built 2026-11-26, and a parent asked with its rows since part 4d; a few rare asks still bring a file whole)*

Found by the same planning. Where the comparison needs what a part of a
file leaves out, it asks for the whole file. A page added to a month does:
with the file's top list changed, the Library is read with every entry of
the Trash under it, and one of them names a row the part leaves out.
**Fix** direction: ask for the headings. **Test**: a page added to a large
month reads its month in part.
Measured 2026-11-22: the page added takes 2 tries and reads 3 files whole,
its heap 445 MB. An older version of the month, a tenth of its pages gone,
takes 3 tries at every size: the trash asks first for `library/2026-11.org`,
`library/2026-10.org` and `calendar/2026-11.org`, before any write; then a
step asks, about 17 slices in at 28k, for `library/1970-01.org` and each
year's October, and the try rolls back.
Measured 2026-11-25 on part 4b, which asks before the first write
(6dcdeee5): no try rolls back, and `library/1970-01.org` is asked for no
more. The older month still takes 3 tries and reads 9, 17 and 27 files
whole at 28k, 56k and 100k; at 100k that is 2.8 s before its first slice
and a heap of 673 to 716 MB. The newer one takes 2 tries and 2 files. The
page added: 2 tries, 2 files whole, 1.5 s, a heap of 410 MB, its longest
hold 153 ms. The asks, from the planning's log at 28k: the first try's come
from the Trash, 20 of whose 28 entries stand under the Library, whose list
the change writes; 34 of the ids they name are in `library/2026-11.org`,
in the part of `library/2026-10.org` the texts leave out and in
`calendar/2026-11.org`, each asked for whole. The second's come from the
1,468 blocks placed again, whose places are in each year's October. In the
deeper walk of the reload by file: 415 asks by the Trash, 157 by the
comparison, 64 by a step. Part 4c.

**Asks by heading, built 2026-11-26** (EA15b part 4c, Part 4c, built:
91c67a79, e3b973ee, c871ef59). What a try needs of a file it left out it
asks by heading where it can name them (`NeedFiles`' headings): the rows
and places a Trash entry names, the places of a block placed again, its
heading where it lives in a field, the texts linking a heading gone, the
stubs' first links. The file, changed or not, is cut down to those
headings and the ones above them. A try asks for everything the index can
name at once: the Trash's asks are followed to their end, and the
comparison runs beside them. Still by file: an ajar heading that changed,
an ajar list read anew, a heading copied, a heading gone the index places
elsewhere, a list that spans files with no keys between its neighbours, a
field renamed, and a Trash entry's place under a heading held ajar or
under a windowed list. `reload.test.ts` and `found-reload.test.ts` hold
it.
Measured the same day, the probe at 28k, 56k and 100k (27,714, 63,906 and
100,098 blocks, the month 4.6, 10.6 and 16.7 MB):

| | 28k | 56k | 100k | Part 4b, at 100k |
|---|---|---|---|---|
| The older month: tries, files read, of them whole | 3, 7, 3 | 3, 15, 7 | 3, 23, 11 | 3, 27 whole |
| Its reload, its peak heap | 1.1 s, 156 MB | 3.0 s, 293 MB | 6.1 s, 438 MB | 8.2 and 8.4 s, 673 to 716 MB |
| The newer month back: tries, files read, whole | 3, 2, 1 | 3, 2, 1 | 3, 2, 1 | 2, 2 whole |
| Its reload, its peak heap | 1.6 s, 140 MB | 4.2 s, 221 MB | 8.7 s, 316 MB | 10.1 and 9.7 s, 432 to 461 MB |
| The page added: tries, files read, whole | 3, 2, 1 | 3, 2, 1 | 3, 2, 1 | 2, 2 whole |

November's month and each year's October are read in part, 7 and 10
headings asked of each at 28k. The files read whole are the changed month
and the files of the nodes above the others.
**What stays.** Every large case takes 3 tries, where the goal was 2, and
its last try reads the changed month whole. The Trash asks for a page of
that month by its heading; six of its ten entries name the page as a
place. Kept by its heading, the page comes back with its rows left out
(`ajar`), and an entry placed under an ajar heading asks for its file
whole. **Fix** direction: ask for such a parent with its rows, so it comes
back whole. **Test**: a Trash entry under a page of an unchanged part of a
large month, and a page added at the month's end: two tries, no file whole.

**A Trash entry's place asked with its parent's rows, built 2026-11-26**
(EA15b part 4d, Part 4d, built: 250af6ba, 83b83c73, 2ee57507, 8c151062).
The parent of a Trash entry's place is asked for by its heading with every
row of it, each by its own lines (`readInPart`'s `open`), where the texts
leave it out, hold it with rows left out, or hold its list by a window.
An entry that reads alike in both trash files asks nothing for its place
under the Library held with pages left out, and the Library is not ajar
once a month of the read reads its list as changed, so a page added to one
month with a word changed in another reads neither month whole. The
comparison run beside the Trash's asks is a task of its own.
`reload.test.ts` holds it with the test named above (3 tries before, 2
now, no file whole) and three walks: the deeper walk, the same walk with
two entries more in the Trash, and a walk of 600 seeds of entries near
edited pages, in which no reload reads a file whole.
Measured the same day, the probe at 28k and 56k (28,139 and 64,895 blocks,
the month 4.6 and 10.6 MB), on a busy Mac; 100k was not run:

| | 28k | 56k | Part 4c, at 28k and 56k |
|---|---|---|---|
| The older month: tries, files read, of them whole | 2, 7, 2 | 2, 15, 6 | 3, 7, 3; 3, 15, 7 |
| Its last try's parts: files, headings kept | 5, 234 | 9, 534 | 4, 55; 8, 119 |
| Its reload, its peak heap | 1.4 s, 94 MB | 4.1 s, 180 MB | 1.1 s, 156 MB; 3.0 s, 293 MB |
| Its tasks before the first slice, the longest | 68 ms | 84 ms | |
| The newer month back: tries, files read, whole | 2, 2, 0 | 2, 2, 0 | 3, 2, 1 |
| Its reload, its peak heap | 1.8 s, 83 MB | 6.1 s, 144 MB | 1.6 s, 140 MB; 4.2 s, 221 MB |
| The page added: tries, files read, whole, headings kept | 2, 2, 0, 13 | 2, 2, 0, 13 | 3, 2, 1 |

The files the older month reads whole are the years' own files, which hold
no heading. No Library month is read whole in any case. The whole times
carry the Mac's load; the tries, the files and the heaps are firm.
**What stays.** Still by file: a Trash entry changed outside whose place
is under the Library held with pages left out; a parent asked with its
rows already and still held with rows left out; and part 4c's rare asks
(an ajar heading that changed, an ajar list read anew, a heading copied, a
heading gone the index places elsewhere, a field renamed). Every parent of
a Trash place is read with all its rows (E53, what stays). A file asked
for by heading is still read as text and cut on the main process (E71).

### E55 — The Library's refile places each page by a query that grows with the change *(high at scale, ✅ fixed 2026-11-23)*

Found by the same planning: `refileInLibrary` took 6.7 s for 910 pages at
100k, each neighbour query building the list of moving pages again.
**Fixed in part** (24411435): the moving pages are kept in one temp table
for the run. Measured 2026-11-22: the refile is still one step of 225 ms,
1,385 ms and 5,277 ms at 28k, 56k and 100k for 368, 732 and 1,281 pages
back in the Library, 5,067 ms of the last in `nearestTime`: the query walks
the blocks by their time past every moving page's rows before it finds a
page that stays. **Fix** direction, part 4b: the nearest time read from the
Library's own pages (an index on the placements under the Library by their
block's time, or the list read once and walked), and the refile cut into
steps. **Test**: 1,000 pages refiled at 100k take no step past 50 ms.

**Fixed 2026-11-23** (EA15b part 4b, c3c876b4). A refile of 64 pages or
more reads the pages that stay into a temp table once, 2,000 a step, finds
each moving page's neighbours there by two lookups, and places 50 pages a
step (`refileInLibrarySteps`); a smaller one keeps the list form. Measured
2026-11-25 from the probe's profiles, the newer month back: 19, 44 and
76 ms in all at 28k, 56k and 100k, for about 370, 740 and 1,200 pages, in
steps. `library-filing.test.ts` holds its positions to the list form's on a
twin, and that no neighbour is read from the blocks by their time.

### E56 — `convertDayClonesToLinks` is one statement over every touched block *(medium at scale, ✅ fixed 2026-11-23)*

Found by the same planning: 774 ms for about 5,000 touched blocks. Left
whole by part 4. Measured 2026-11-22: 743 and 749 ms at 100k for 5,124
headings, 241 and 256 ms at 56k, 64 ms at 28k. **Fix** direction, part 4b:
the pass by the blocks the reload touched, in steps. **Test**: a reload of
5,000 headings at 100k spends no step past 50 ms in it.

**Fixed 2026-11-23** (EA15b part 4b, bfdda17b). SQLite's own join order
walked the Calendar from its years. The read is written from the touched
blocks up (`CROSS JOIN`), ordered by the Calendar's keys, the order the old
walk gave its rows. Measured 2026-11-25 from the probe's profiles: 1 to
5 ms in a reload of 1,464 to 4,758 headings, at every size. The same commit
cut the other passes over the touched blocks into chunks of 50 to 200 a
step. `clone-repairs.test.ts` holds the query's plan and the rows' order.

### E57 — A reload the files refuse rebuilds the index on the main process *(high at scale, rare)*

Found by the same planning, read from the code: a reload the files refuse
rebuilds the index on the main process, and the swap of an index built
behind the window reads every copy and renders the folder there. Not
measured. **Fix** direction: the rebuild in the jobs process, as the first
open's (part 8), and the swap's reads with it. **Test**: a refused reload
at 100k holds the main process 250 ms or less.

### E58 — The save after a reload in slices lands with the document's step in its tick *(high at scale, ✅ fixed 2026-11-23)*

Found 2026-11-22 by part 4's measure. After a reload of thousands of
headings the save renders in the jobs process, and its landing then holds
the main process 148, 395 and 594 to 748 ms at 28k, 56k and 100k. By its
profile: `translateStep` inside `landSave` (`settleSaved`, `flush`,
`docFor`), the document taking the reload's rows at once. A large write of
your own shows 7 ms there (E25). **Fix** direction, part 4b: the reload's
rows handed to the document's timed ticks, as a large write's are. **Test**:
the landing after a reload of 5,000 headings at 100k holds 50 ms or less.

**Fixed 2026-11-23** (EA15b part 4b, 1501da9b). The save after a reload in
slices is the debounced one, which waits for the document's translator and
reads the folder first; the timer that writes the document's log waits for
the translator too, which ends a hold of 2.2 s that part 4b's planning
traced to it. Measured 2026-11-25: the landing holds the main process 7 to
9, 10 and 14 to 16 ms at 28k, 56k and 100k, the save 0.6 to 2.4 s in the
jobs process. After a reload's end the document's ticks run about 25 ms
each; the longest hold there is the window's calls that waited behind the
line, answered in one task: 56 to 72 ms, and 99 and 125 ms at 100k with a
day's page open, 85 ms of it that page's search queries.
`long-reload-save.test.ts` holds both waits.

### E59 — The reload a debounced save makes runs in one go *(high at scale, ✅ fixed 2026-11-23)*

Found 2026-11-22 by part 4's measure. Part 4 slices the reload the watch
starts. With an edit waiting, the save's timer (1 s) can reach the changed
files before the watch's settle (300 ms), and its reload reads them on the
main process and writes everything in one task. Measured at 100k: a word
typed, then the 19 MB month replaced 800 ms later by a version with 5,126
headings gone, held the main process 12,153 ms (the reload 11.4 s, its save
of 17 files 2.8 s), with a heap of 830 MB. **Fix**, decided (Miguel's answer
A of part 3 and his rule of no hampered usage), part 4b: that reload takes
the sliced path too, the window showing its count. **Test**: a twin of
`long-reload.test.ts`'s first case with a row typed before the file changes.

**Fixed 2026-11-23** (EA15b part 4b, 27346e67, with the turns of
710a87bf). The save's timer lists the folder, hands changed files of
16 MiB or more to the jobs process, and its reload goes in turns and lands
in slices, as the watch's does. Measured 2026-11-25, a word typed and the
month replaced 800 ms later: the longest hold is 70, 88 and 132 to 134 ms
for the older month at 28k, 56k and 100k, and 64, 112 and 181 to 195 ms for
the newer one back; at 100k the file is read in the jobs process in 222 to
255 ms. The newer one's write has 14 to 16 slices past 100 ms at 100k
(E70). `long-reload.test.ts` and `found-reload.test.ts` hold it.

### E60 — A page read ahead of its view reads its whole list *(high at scale, ✅ fixed 2026-11-22 for pages; the calendar's day preload left)*

Found 2026-11-22 in the planning of EA15b part 5b ([`plans/ea15-the-budgets.md`](./plans/ea15-the-budgets.md),
Part 5b). `usePrefetchPage` called `get_children` for the page it was about
to show, at every jump, link, crumb, Back and hoist, a jump to the Library
by Cmd+K included: 77 ms for a page of 10,000 rows, 7.7 µs a row, so 0.8 s
at 100,000 rows. The page then held the list whole, which undid EA10 for
every page opened that way. **Fixed** for pages (5560f128): the read ahead
takes the list's first window through the context's own read (`readList`).
Measured 2026-11-22: the page of 5,000 and 10,000 rows opens with
359 and 357 statements in 11 and 10 ms at 28k and 56k, and no `get_children`
of it. `e2e/long-lists.spec.ts` holds it: a page of 1,200 rows opened from a
link calls `get_children` of it 0 times and its window brings 500 rows at
most. **Left**: the continuous calendar's preload reads each day whole the
same way (`useDayPreload`, `get_children_of`). **Fix** direction: the day's
first window, as the page's. **Test**: a day of 1,200 rows preloaded reads
500 at most.

### E61 — A landing reads the own list of every row its lists hold outside the view *(medium at scale)*

Found by the same planning. After a write lands, `fetchWithNewRows` reads
the own list of each row the page holds outside the view, 4 statements
each: 9,971 lists and 215 ms for a row made at the end of a page of 10,000
rows held whole. Since part 5b such a page holds a window, so the same
landing read 132 lists in the e2e case, and a row made at the end of the
long page ran 1,850 and 1,866 statements at 28k and 56k where it ran 21,304
and 41,384. A list that grows past 500 rows while its page is open is still
held whole, and pays it in full. **Fix** direction: the lists of the rows
the write named, and of the rows the view shows. **Test**: a landing in a
page of 1,200 rows held whole names a bounded number of lists.

### E62 — The Library's orphans are found on the main process at their first ask *(high at scale)*

Found by the same planning. `libraryOrphans` walks up from each of the
Library's rows at its first ask, when the Library's View panel opens: 12.7 µs
a row. Measured 2026-11-22: 22,532 statements and a hold of 108 ms at 28k
(7,113 rows), 45,463 and 185 ms at 56k (14,221 rows); about 3.6 s at
280,000 rows, a million blocks' Library. The second ask reads what the
first kept (3 statements). **Fix** direction: on the search thread, as a
sort is. **Test**: the first ask at 100k holds the main process 50 ms or
less.

### E63 — A tag's page sorts every carrier at each window *(medium at scale)*

Found by the same planning. `taggedRows` sorts every row that carries the
tag at each window read, and a page's open reads three. Measured
2026-11-22: 48 ms in three windows for 1,480 carriers at 28k, 94 ms for
2,960 at 56k; about 0.5 s a window at a million blocks. **Fix**
direction: the tag's rows kept in order, as a sorted list's are
(`services/list-kept.ts`). **Test**: a window of a tag with 3,000 carriers
reads a window's rows.

### E64 — A window in the middle of a long list in your order walks half of it *(medium at scale, rare)*

Found by the same planning, on SQLite alone: at the middle of a list of
280,000 rows, 60 ms for the rows before a place and 203 ms for 100 rows by
index; 153 and 630 ms in one list of a million. Since part 5b the list's
two ends cost a window (0.3 ms), so only the middle costs this. **Fix**
direction: a place's index kept every so many rows, or positions that
count. **Test**: a window at the middle of 280,000 rows reads under 5,000.

### E65 — Random node reads the whole Library *(medium at scale)*

Found by the same planning, read from the code: `goRandom` in `App.tsx`
calls `get_children` of the Library, 7.7 µs a row, so about 2.2 s at
280,000 rows. Not measured in the app. **Fix** direction: a row by a random
index, through a window of one. **Test**: Random node at 100k reads one row
of the Library.

### E66 — About 25 places in the window read a list whole for one gesture *(medium at scale)*

Found by the same planning, read from the code: `localDataService.getChildren`
in the drag, the drop, Delete, Move to…, the first child, the wrapper's
collapse and others, each 7.7 µs a row of the list it reads. Not measured
one by one. **Fix** direction: each asks for what it uses (a neighbour, a
count, the first row), through the window's held runs or a read of its own.
**Test**: a counting test for each gesture on a page of 1,200 rows: no
`get_children` of the page.

### E67 — The kept Graph resolved its colours at every step of a colour drag *(high, ✅ fixed 2026-11-22)*

Found 2026-11-22 by Miguel: dragging the chrome and accent strips in
Settings lagged, the thumbs far behind the pointer. Each step of a drag
writes the colours on the root, and the Graph, kept mounted once visited,
resolved its paints again at each one, shown or not. It read them through
one probe, written and read a paint at a time, three for each tag a colour
names: 177 style passes a step on a copy of evalspace, each restyling the
Graph's view (495 elements, 1.1 ms). Measured on that copy, a drag of 61
steps at Miguel's window size: 13.2 s of work and frames 200 ms apart with
the Graph kept behind the page; 4.9 s and frames up to 67 ms apart with it
on screen. A build of 15 November had the same 177 passes at half the cost
(305 elements, frames 117 ms apart), so the drag got worse as the view grew.
**Fixed the same day**: hidden, the Graph only marks its paints stale and
resolves them as it shows (`rest`); `resolveGraphPaints` puts a probe for
each paint in place before reading any, and each tag colour once, so one
pass answers them all. Since: 0.67 s for the same drag with the Graph kept,
0.63 s with it on screen, three passes a step, frames 16.7 ms apart.
`e2e/graph-rest.spec.ts` holds it: a drag of the accent strip with the
Graph hidden reads no style inside it, and the Graph shows the new accent
when it comes back.

### E68 — The Library filter's first build at a million blocks *(medium at scale, accepted for now)*

Found 2026-11-24 by the planning of the Library's filter
([`plans/library-filter.md`](./plans/library-filter.md), Budget); accepted
by Miguel the same day, for EA15's remaining parts. A broad filter on the
Library ("has rows under it", "not #tag") builds its set of matches in
about 0.75 s at a million blocks' Library (~280,000 nodes, projected from
221 to 229 ms at 84,000 on SQLite alone). The build runs on the search
thread, so the main process holds none of it, but the filtered list lands
that late. It happens at the first filtered open, at each change to the
criteria, and after a change to a field's definition or a tag's settings.
A narrow filter (a tag) builds in about 40 ms there. **Fix** direction:
fill the first window from the kept order's head as the build goes, with
E62. **Test**: the first filtered window at 100k lands in 250 ms for a
broad filter.

### E69 — The document reads a reload's records at half a millisecond each *(medium at scale)*

Found 2026-11-22 in the planning of EA15b part 4b, which calls it E67 (a
number the kept Graph's colours took the same day; the Library filter's
plan names E68). Reading 5,126 headings and 1,290 lists into the document
after a reload takes about 3.5 s of the main process at 100k, in ticks of
25 ms: 0.55 ms a record, two fifths of it loading a bucket for the record
(`docFor`: 372 of 822 ms in the ticks). Since part 4b nothing holds the
process for it, and the save after a large reload lands that much later.
Measured 2026-11-25: 1.7 to 2.8 s of ticks over a reload of 4,758 headings
at 100k. **Fix** direction: a bucket loaded once for the records of a tick
that share it, or the translation in the jobs process. **Test**: the
records of a reload of 5,000 headings at 100k translate in a second of the
main process or less.

### E70 — A placement's insert runs tens of milliseconds in a large reload at 100k *(medium at scale, cause to find)*

Found 2026-11-25 by part 4b's measure, in both of its runs at 100k. The
newer month, 4,758 headings, found by the save of an unsaved edit: 16 and
14 slices of 101 to 195 ms, 2.2 to 5.1 s into the write. By its profile the
time is in the tree's writes (`writeTreeSteps`), in single runs of
`INSERT OR REPLACE INTO placements` of 70 to 135 ms. The same change found
by the watch writes the same places in runs of 20 to 44 ms, with two slices
past 100 ms; over the reload the statement takes 2,496 ms in the first case
and 1,456 ms in the second. In the save's case a day's page is open with
the caret in a row, and its change sets run 44 to 66 ms. At 28k and 56k the
runs are 20 to 30 ms. The time is inside SQLite, in the insert or in a
trigger on it; the triggers read for this each read by a key. One
candidate, still to check: the index's page cache at its default 2 MB
(E26), emptied by the save case's wider reads between two slices. **Fix**
direction: the cause first, the statement and its triggers timed on the
grown index with the cache at 2 MB and at 64 MB. **Test**: a reload of
5,000 headings at 100k, found by a save with a day's page open, has no
slice past 100 ms.

### E71 — A file asked for by heading is read and cut on the main process *(medium at scale)*

Found 2026-11-26 in the planning of EA15b part 4d. A changed file of
16 MiB or more is read, hashed and cut in the jobs process (E31). A file a
later try asks for by heading, and any changed file under that size, is
read as text and cut on the main process. At 56k, with a month of 10.6 MB,
the two tries' reads take 144 ms of the main process for the older month
(cutting 83, reading 73), in tasks of 101 ms or less; a small change reads,
hashes and cuts the month in 35 to 51 ms, inside its one task. Measured
again the same day by part 4d's probe, on a busy Mac: the tasks before the
first slice run 77 ms at the most at 28k and 100 ms at 56k, and the last
try's cut takes 15 to 30 and 20 to 48 ms. The cost follows the file's
size: about 110 ms a task at 100k by part 4c's measure, and past a second
at a million. By the planning's reading it is also why the small cases
hold longer at 56k than at 100k. **Fix** direction: the second cut in the
jobs process, the reload's turn carrying its asks to the session; it needs
the turns to wait for a job, and a prototype of its own. **Test**: at 100k
each try's read and its plan are tasks of 100 ms or less, the goal part 4c
set and missed by one task.

### E72 — The save after a page added renders its month's list on the main process *(medium at scale)*

Found by parts 4b and 4c's measures and filed 2026-11-26 with part 4d's
plan. After a page made outside lands in a large Library month, the save
renders that month's list on the main process, reading the place and the
values of every page of the month. It took 128 to 201 ms at 56k in the
planning's runs, 92 ms in part 4c's, and 135 ms at 100k there. In part
4d's probe it is the page case's longest hold: 73 ms of the main process
at 28k and 154 ms at 56k, where the reload itself takes 124 and 214 ms in
tasks of 100 ms or less. The save's line names 2 blocks and 2 lists and
renders 2 files, on the main process; the saves after the large reloads
render in the jobs process and take 7 to 16 ms of the main one. **Fix**
direction: to plan, from a profile of that save. **Test**: the save after
a page added from outside to a month of 10,000 pages takes 50 ms or less
of the main process, what part 4b expected of a save's landing.

### E73 — The Graph's places files are read and hashed whole at every open *(low today, grows with the graph)*

Found 2026-11-26 in the planning of EA15b part 6, from the launch's
profiles. Every open reads the 64 files of `.aleph/graph-places` whole and
hashes each, to learn whether one changed outside this index. At evalspace's
2,500 places that takes 3 to 11 ms of the hold before the window (4 to 8
ms in part 6's own probe, the same at 28k, 56k and 100k, whose grown
folders share evalspace's places). The files grow with the nodes a run of
the whole graph has placed: about 53 MB at a million nodes, estimated,
read and hashed before the window at every launch. Since part 6 their
records are written only when they change; the read stays. **Fix**
direction: each file's size and time in its record, the file read only
when one of them moved. **Test**: an open on the kept index with the
places files as recorded reads none of them.

### E74 — Two fixed costs in the hold before the window: the computer's name asked twice, and History's git call *(low, every launch)*

Found 2026-11-26 in the planning of EA15b part 6, from the launch's
profiles, and named in its non-goals. Neither grows with the workspace.
The computer's name is asked of the system twice at each open, once by
`deviceIdentity` and once by `WorkspaceDocument`, 5 to 7 ms each. History's
open runs git and waits for it, 15 to 28 ms. In part 6's probe the
processes `open` starts and waits for take 23 to 32 ms of a quiet hold of
165 to 190 ms, at every size. **Fix** direction: the name asked once a
session and handed to both; History's open without the wait, its answer
taken when it comes. **Test**: the relaunch probe's profile shows `open`
waiting for no process at a quiet launch.

### E75 — A computer that reads the files renders whole files after a take *(high at scale, every change of 60 to 500 rows from another computer)*

Found 2026-11-27 in the planning of EA15b part 7 and measured again by its
probe. After another computer's change lands, the computer that reads the
files runs its save to learn which files it holds back for the writer ("0
files held back for the computer that writes them"). For a change of fewer
than 500 blocks and 8 files that render runs on the main process and reads
whole files: after a tag came off 100 rows it held 397, 763 and 1,438 ms at
28k, 56k and 100k, 5 files rendered, 14,294, 28,625 and 52,510 rows read.
The writer's own save of the same 100 rows read 300 rows in 120 ms. Past 500
blocks the render runs in the jobs process and holds the main process 2 to
12 ms. Nobody types on the computer that reads the files, and you may well
be reading on it: since part 7 this is the longest hold left when a change
of 60 to 500 rows arrives. E30's render by heading does not reach this path.
**Fix** direction: the held-back render by heading, as the writer's, or in
the jobs process from fewer blocks. **Test**: the take probe's save after a
tag off 100 rows holds the main process under 100 ms at every size, and
reads rows by the hundred.

### E76 — A list that gains many rows in one change is written in one transaction *(medium at scale, a large paste from another computer)*

Found 2026-11-27 in the planning of EA15b part 7, and its non-goal. A
landing writes a whole list in one part: 1,000 rows pasted under one page
held the main process 194, 200 and 237 ms at 28k, 56k and 100k in part 7's
probe (232 ms when taken again at 100k), 125 to 157 ms of it `writeList`
with the session's triggers on every row, and 53 to 109 ms headless, which
has fewer triggers. It is the longest hold left inside a landing: inside the
250 ms budget up to about 1,050 rows at 100k by these numbers, and past the
100 ms slice. **Fix** direction: the applier writes a list a window of new
entries a part. **Test**: `devices.test.ts`'s count of a unit's statements,
for a take that adds 1,000 rows to one list; the probe's paste holds 100 ms
or less.

### E77 — The first save of a file after a computer takes the role renders it whole *(medium at scale, once a file after each change of role)*

Found 2026-11-27 in the planning of EA15b part 7. The writer keeps no text
of a file it has not written yet, so a computer that has just taken the role
renders the file whole at its first save: a note on the largest page read
10,834 rows in 284 ms at 28k and 39,310 rows in 1,004 ms at 100k, on the
main process, for one block named. The same note saved by a settled writer
read 11 to 22 rows. Measured in the planning's second run of the probe; part
7's own probe does not make this save. **Fix** direction: to plan with
the saves, beside E30. **Test**: a save of one block just after the role is taken
reads rows by the ten.

### E78 — The merges a computer owes are settled in one pass when it takes the role, and the one giving it up holds too *(medium at scale, each change of role after a large take)*

Found 2026-11-27 in the planning of EA15b part 7, and its non-goal.
`WorkspaceDocument.settleOwed` runs the follow-ups of every take made while
another computer wrote the files in one task: 34, 94 and 163 ms at 28k, 56k
and 100k, headless, after a change of 1,255, 2,927 and 4,599 rows, with at
most 5,000 ids a kind owed. The computer giving the role up held 178 to 196
ms at 28k in the planning's probe, 0.2 s after the other's first write.
**Fix** direction: `settleOwed` through part 7's `settleMergeSteps`, in
units; the giving-up to profile first. **Test**: a role taken after a take
of 5,000 rows settles in units of 25 ms.

### E79 — `lostTexts` reads every record of a take a second time *(low, a sixth of every landing)*

Found 2026-11-27 in the planning of EA15b part 7. Before a part is applied,
`lostTexts` reads each of its records with its bucket to find a text both
computers edited: 0.17 to 0.19 ms a row, 17 to 20% of a take. The applier
reads the same record and the same index row just after. **Fix** direction:
one read shared by both, which would cut a landing by about a sixth.
**Test**: the count of a unit's statements in `devices.test.ts` falls by the
reads shared.

### E80 — The probe never finds its quiet with two sessions open after a large change *(the probe's own, 5 minutes twice a run)*

Found 2026-11-27 in the planning of EA15b part 7. With a second session on
the folder, each device's beat wakes the other's `devices` scope every 15 s,
so the first session's "after" measure never finds 25 s of quiet and gives
up at 300 s. In part 7's probe it gave up twice a run at 28k and 56k (after
the paste and after the trash) and once at 100k: 10 of a run's 16 minutes.
**Fix** direction: the `devices` scope joins the scopes the audit's quiet
leaves out, as its other ticks. **Test**: the take probe runs in about 6
minutes a size.

### E81 — The local graph keeps drawing after a node is clicked *(high, a regression)* *(✅ fixed 2026-11-27)*

Found 2026-11-27 in the planning of EA15c, in all four catalogue runs at
10k and 28k: after a node is clicked with the local graph at depth 2, the
window never went quiet within the probe's five minutes, the GPU process
spending 75 s of CPU and the window 25 s over them. EA15a's runs of the same
click (2026-11-14) went quiet in 0.3 and 2.1 s. The Graph's commits since
then are its colours, node sizes and curved lines; the cause is not found.
It costs battery while a local graph is open, and the budgets suite fails
the gesture until it is fixed. **Test**: the catalogue's local-graph click
goes quiet within 3 s.

**Fixed 2026-11-27.** Reproduced on a copy of evalspace: the catalogue's node
has one link, to a hub, so its local graph is the two of them, framed at
zoom 2; once the settle ended (2 s) the Graph still asked for 60 frames a
second, with the layout, the camera, the fades and the far view's links all
at rest. A larger window stopped it. The cause is the label placement:
`covered()` (`GraphView.tsx`) asks the placed region to hold the screen and
a label's reach around it, and `cameraRegion()` placed the screen and half
a screen around it. The reach in world units is fixed (`labelReach`, at the
fade floor) and grows with the largest node: 155 for a radius of 28, the
cap before node sizes followed links on a log curve (2026-11-15), and 234
for evalspace's largest hub at 68. Half of an 800 px screen at zoom 2 is 200,
so no placement covered, and each frame placed the labels again and asked
for the next. The region now takes the larger of half a screen and the
reach on each side, so the placement that runs covers. **Test**:
`e2e/graph-local.spec.ts`, a local graph around a hub of 400 links (radius
62) asks for no frame in 2 s once it rests: 120 before the fix, 0 after.

### E82 — A tag's carriers read `blocks` whole *(fixed 2026-11-28, EA15b part 14)*

Found 2026-11-27 in the planning of EA15c: the translator's `carriers`
query (`document/translator.ts`) includes `SELECT id FROM blocks WHERE
template_tag = ?`, and no index covers that column. 2 ms at 10k, 7 ms at
28k, about 250 ms at a million, on every tag delete or rename and its undo.
`services/tag-replace.ts` and the rename's `UPDATE … WHERE template_tag`
read the same way. **Fix** direction: an index on `template_tag` (a
migration). **Test**: `statement-scans.test.ts` holds the three statements
to their index.

**Fixed 2026-11-28 by EA15b part 14** (e30d9382): migration v48's partial index `idx_blocks_template_tag`, on `template_tag` where it is set. `statement-scans.test.ts` holds the three statements to it (it fails without the index), and a tag renamed and renamed back to reading no table whole.

### E83 — The undo of a large tag delete shows nothing for 0.4 to 0.6 s *(medium; its hold cut 2026-11-28, part 16)*

Found 2026-11-27 in the planning of EA15c: Cmd+Z after a tag was deleted
from 424 rows showed its first change 572 ms after the key at 10k, and
401 ms at 28k (1,272 rows). The main process is held only 89 to 96 ms; the
window waits for the undo's last slice before it shows anything. The
budgets' two runs of 2026-11-27 (EA15c, step 4) read 558 and 584 ms at
9,847 blocks and 400 and 401 ms at 28,397, the main process held 89 to
97 ms; the suite names the gesture as a wait until the fix. **Fix**
direction: the window shows each slice's rows as they land, or EA15d's
state for a wait. **Test**: the catalogue's undo shows its first change
within 100 ms.

**2026-11-28, at 500k** (EA15b part 16's probe): the undo of the tag deleted from 22,950 rows held the main process 534 ms before part 16 (its checkpoint 479 ms) and 214 ms since; its first change still comes 753 ms after the key; it takes 212 s in all (E101).

**2026-11-29, at a million** (`1m-ea15b` and `1m-ea15b-e102`, the same code for this gesture): the undo of the tag deleted held the main process 68 and 65 ms and showed its change 1,248 and 1,250 ms after the key. The delete itself held 950 and 966 ms across its 2.5 minutes of slices; the second computer's take of it, 1,316 and 1,264 ms. Part 17 was in both builds: the million's numbers are its measurement, and they hold no change from it at this size.

### E84 — A node dragged in the Graph saves every node the release moved *(fixed 2026-12-02, the open's settle with it; a group file is written whole)*

Found 2026-11-27 in the planning of EA15c: one drag ran 14,055 statements
and wrote 304 KB at 10k, and 24,558 statements and 675 KB at 28k: 1,979
places saved, each also written into the document's log. **Fix** direction:
a drag saves the places that moved past a threshold, or the dragged node
and its pinned neighbours alone. **Test**: the catalogue's drag writes a
number of places that doesn't grow with the graph. The budgets' two runs
of 2026-11-27 read 14,070 and 14,095 statements and 305 KB at 9,847
blocks, 24,719 and 24,743 statements and 677 KB at 28,397, into 65 files
at both sizes.

**His answer, 2026-11-30: A.** A drop saves into the shared record the node
dragged, the nodes it pushed out from under it, and the neighbours that
already hold a place of their own (placed by hand before). The other
neighbours its settle moved keep their new places on this computer only, as
layout places (`saveLayout`, by chunk). Accepted: on a second computer the
looser neighbours stay where they were until its layout runs again. Chosen
because a drag then writes a few places at any size; it is also the design
from scratch (the record holds what a person placed, each computer's layout
the rest). **Test** as above, and a drop that survives a relaunch with no
neighbour's place lost.

**Fixed 2026-12-02** (`docs/plans/e84-graph-drag-saves.md`; commits
2aab12bc, 1ff84fe6, 6cf9266b, a972365b). A drop's settle names the nodes a
person placed: the node dragged and the nodes under the drop. The main
process saves those as own places, and any neighbour that holds one
already. The other neighbours the settle moved are layout places, patched
into their chunks and written in one statement, and they mark no places
file: the close or a workspace switch writes them. The window hears each by
its slot's record. The budgets' run of 2026-12-02 (the second of the day,
on a972365b), the catalogue's drag at both sizes:

| | 9,847 blocks, before | after | 28,397 blocks, before | after |
|---|---|---|---|---|
| Places the settle moved | 1,131 | 1,131 | 1,996 | 1,996 |
| Of them saved as own places | 1,131 | 42 | 1,996 | 2 |
| Statements | 14,070 | 567 | 24,730 | 122 |
| Files written | 65 | 31 | 65 | 3 |
| Bytes into the folder | 312 KB | 71 KB | 693 KB | 12 KB |
| The main process's longest hold | 68 ms | 13 ms | 90 ms | 17 ms |
| The change set sent to the window | 20 KB | 20 KB | 36 KB | 36 KB |

The statements follow the own places saved, about 12 each, plus about 100
fixed; the neighbours' count adds none (`graph-kept.test.ts` holds a save
with 20 neighbours to the statements of one with 2,000, and its change set
to a record a slot). The change set is about 18 bytes a place moved, and a
settle moves 2,000 nodes at most, so a drop sends about 36 KB at any size.
A relaunch shows every node where the drop left it
(`e2e/graph-drag.spec.ts`). The day's first run, on 6cf9266b, sent the
neighbours as whole node chunks, 2.8 MB at both sizes, and read 526 and 125
statements with the same files and bytes; a972365b sends the records.

What stays open:

- **The smaller copy saved 42 own places, the grown one 2.** 35 of the
  smaller copy's neighbours held an own place already, and the answer keeps
  saving those as own. The Graph's open in the same run made 50: it settles
  up to 2,000 nodes new to a placed graph and saved each as its own place.
  A workspace dragged before this change holds many such places, and nothing
  tells a hand's place from a settle's afterwards.

**The open's settle, fixed 2026-12-02** (the user's answer that day:
layout only; commit df95c019). A settle's end always names who placed its
nodes (`movementSavedAs`, `src/lib/graph-saves.ts`): a drop's hand, or no
one for an open's. The open's new nodes are layout places by E84's path,
one statement whatever their count, and the shared document keeps none.
The budgets' run of 2026-12-02 on df95c019:

| | 9,847 blocks, before | after | 28,397 blocks, before | after |
|---|---|---|---|---|
| The Graph's open: statements | 776 | 77 | 6,758 | 6,755 |
| The Graph's open: files, bytes | 37, 82 KB | 0, 0 | 64, 358 KB | 64, 366 KB |
| The drag: statements | 567 | 192 | 122 | 126 |
| The drag: files, bytes | 31, 71 KB | 8, 18 KB | 3, 12 KB | 3, 12 KB |

The grown copy's open lays the graph out whole (no node placed before), so
it moves nothing there. The smaller copy's drag still saves a few more own
places than the grown one's: its neighbours that hold own places from the
workspace it was copied from, which the answer keeps as own.
`graph-kept.test.ts` holds an open's settle of 20 and of 2,000 new nodes to
the same statements and no own place; `e2e/graph-drag.spec.ts` holds the
new nodes out of the places files until the close, and in place across a
relaunch and a reopen from the folder.
- **A place's group file is written whole**, and a group holds a 64th of
  the nodes, so each own place's file grows with the graph: about 2 KB a
  file at 9,847 blocks and 6 KB at 28,397.
- **A drop reads and writes each node chunk its neighbours sit in**, 256 KB
  a chunk, in the index. The budgets' graphs are one or two chunks. A
  million nodes are 61, and a drop's 2,000 neighbours can sit in many of
  them. Not measured past 28,397 blocks, nor the 446 ms hold at 500,000
  blocks in the table below.
- The drag's row in `audit/budgets.json` still holds the ceilings from
  before (14,075 statements, 65 files, 312 KB) and E84's reasons; the run
  notes every count far under them, and asks a reason for the files (31,
  then 3). Setting them is the next `--set`.

### E85 — After a relaunch the main process holds about 1 KB a block *(low today, watch at a million)*

Found 2026-11-27 in the planning of EA15c, read after a full collection:
24 MB at 10k and 43 MB at 28k after a relaunch, where every other gesture
leaves 16 to 33 MB. In a straight line to a million that is about 931 MB,
inside the 1,024 MB ceiling the budgets set by 93 MB. The budgets' two
runs of 2026-11-27 read the same 24 and 43 MB (at 9,847 and 28,397
blocks), and carried the main process to 928 and 933 MB. Also found: the heap
columns this ledger carries since EA15a were read with no collection, so
they move by a factor of three with the collector's timing; read after a
full collection they move by about 2 MB. **Test**: the budgets suite's
memory line.

### E86 — At a million, the phone's snapshot runs the main process out of memory 18 s after the first open *(fixed 2026-11-28, EA15b part 13; a million not run again)*

Found 2026-11-27 by EA15b's night run: a million blocks opened (the first
time since EA15a), and 18 s after the open the app quit (SIGABRT): a worker
thread of the main process ran out of the heap the main process and its
threads share (E28), in a file write right after a message (crash report
`Aleph-2026-11-27-184727.ips`). The thread that writes on a message is the
snapshot's (`snapshot-worker.ts`): it builds the phone's snapshot from the
whole index and writes it whole, 15 MB at 100k. Confirmed the same night:
a build with the snapshot turned off (a probe patch, never committed) opened
the same million, built its semantic index and ran 55 gestures before E87.
The snapshot's own after-lines at 500k: 10 s to build, 1 s to write, and
22 s of statements after a large tag delete. M6 retires the snapshot (the
CRDT document on the phone). **Your answer, 2026-11-28:** a size limit
now. Past a size measured to fit, with room, the desktop stops writing the
snapshot, the phone keeps its last one and says the workspace has grown
past what it reads until M6, and the check goes with the snapshot when M6
retires it. (Left aside: waiting for M6, under which a million quits at
every open until then; and building the snapshot in the jobs process, work
M6 throws away for a file of about 530 MB no phone can use.) **Test**: a
million opens and runs the catalogue with the phone's snapshot on, the
limit passed.

**Fixed 2026-11-28 by EA15b part 13** ([`plans/ea15-the-budgets.md`](./plans/ea15-the-budgets.md), "Part 13, built"). Measured at 500k: the snapshot's build holds 944 MB of the heap once built, its text 249 MB, 15.9 s on its thread; counting the blocks 0.2 ms. Past 400,000 blocks (`SNAPSHOT_MAX_BLOCKS`) nothing is built, on the thread or in `flush`; `.aleph/snapshot-stopped.json` says so, and the phone says the workspace has grown past what it reads. `snapshot.test.ts` holds the stop, the snapshot left as it was, the marker written once, and the way back under the limit. The million's catalogue run waits for a night you leave the Mac.

### E87 — At a million, History's scan of a large version overflows git's output in the jobs process and falls back to the main process, which quits *(fixed 2026-11-28, EA15b part 12; a million not run again)*

Found 2026-11-28 by the snapshot-off run: right after the paste of 1,000
rows, `[history] the scan of a large version failed in the jobs process; the
commit scans it: spawnSync …/git ENOBUFS`. The scan read git's output into a
buffer too small for a version touching a Library month of 116 million
characters, and the commit scanned it on the main process instead, whose
heap already held 1,044 MB; a second later the app quit (SIGTRAP on the main
thread, `Aleph-2026-11-28-023236.ips`). **Fix** direction: the scan reads
git's output as a stream (or with a buffer sized to the version), and a
scan that fails in the jobs process is retried there, never on the main
process. **Test**: a version of a 120 MB file scanned in the jobs process.

**Fixed 2026-11-28 by EA15b part 12** ([`plans/ea15-the-budgets.md`](./plans/ea15-the-budgets.md), "Part 12, built"). The scan read 16 files a call of `git cat-file --batch`, its answer one text: the month twice with 14 more files passed git's 512 MB. It reads each text's size first, then texts as bytes in calls of 64 MB at most, a larger one alone, each made a text on its own, a group of files at a time. A scan that fails runs again in the jobs process; failed twice, the version names none of its changes, and the main process never scans it. `version-scan.test.ts` holds the scan to the same answer at any call size, and to reading within git's cap where one call for every text overflows it; `pnpm test:perf` scans a version of a 120 MB month in 4.6 s, 2.4 GB resident. A million was not run again (E86 first).

### E88 — Opening a page reads every match of its name for Unlinked mentions *(fixed 2026-11-28, EA15b part 10)*

Found 2026-11-27 by the night run: opening a page held the main process
1.15 s at 500k and 2.0 s at a million, nearly all `get_unlinked_mentions`:
one statement reads every row whose words match the page's name (32,562
rows at 500k, 65,124 at a million) to show a few. `docs/engine.md`'s rule
for searches says a short search reads the newest rows it lists, never every
match (`services/newest-walk.ts`). **Fix** direction: Unlinked mentions take
the newest-first walk and stop when their page fills, the count kept apart
or read lazily. **Test**: opening a page whose name 100,000 rows contain
within 250 ms.

**Measured again 2026-11-28** (EA15b part 10's planning, headless at 500k):
the read cost 650 ms, of which 118 ms of SQL and about 530 ms of a test of
each row's text that only a row holding a link or an address can fail (270
of the 33,264 rows the index matched). And it ran again at every pause in
the writes while such a page was open: the hook reads Unlinked mentions
again at a pause when the list is longer than what it shows. The probe on
the build before the part: a word typed in a row of the catalogue's page,
and the pause after, held the main process 681 and 746 ms, the read 679
and 651 of it.

**Fixed 2026-11-28 by EA15b part 10** ([`plans/ea15-the-budgets.md`](./plans/ea15-the-budgets.md), "Part 10, built"). The whole read tests only the rows that may hold a link or an address, the others passing as the index matched them: 650 ms to 140 at 500k, the same 32,562 places. A page whose names the index matches in more than 500 rows keeps its list (`services/unlinked-kept.ts`): read once on the search thread, and each change set reads again the rows it names. The page's other lists wait for it 100 ms at most. The probe at 500k, main process's longest hold: the page 1,013 ms before, 36 since; a word typed in one of its rows and the pause after, 681 and 746 before, 320 and 107 since, none of it Unlinked mentions (2 and 10 ms): the 320 is the file's first save after the open (E100). Unlinked mentions came from the search thread 958 ms after the page's open, its first read on a thread other work shares.

### E89 — Home, a relaunch and a joining computer run their search nodes at once *(fixed 2026-11-28, EA15b part 11)*

Found 2026-11-27 by the night run: Home's 11 search nodes run together as
it opens, 806 ms of queries at 500k (main held 822 ms) and 2.3 s at a
million (held 675 ms); a relaunch at 500k runs 8 for 9.5 s, and a second
computer's join 8 for 7.5 s. A query takes about 70 ms at 500k and
210 ms at a million. The window's batching sends them across in one tick, so their
holds add up. **Fix** direction: a search node's first read takes its first
window from the kept results (P5's keeper) and a run yields between
queries; the window asks for the ones on screen first. **Test**: Home at a
million within 250 ms of the main process.

**Fixed 2026-11-28 by EA15b part 11** ([`plans/ea15-the-budgets.md`](./plans/ea15-the-budgets.md), "Part 11, built"). Measured again on main before it (19dc1e60, the grown 500k): Home held the main process 118 ms, Home again 68, a relaunch 188, parts 9 and 10 having taken most of the night's. What was left of Home was its 11 search nodes' rows, built back to back in one task once their results were kept. A window's search reads now go one at a time, each in a turn of the event loop of its own (`readSearchResults`): Home 59 ms, Home again 22, the felt times as they were (394 and 374 ms). The relaunch's 200 ms is the launch's own floor (E32); its search nodes run on the search thread, 3.5 s of runs in all, the window showing them as they come. A second computer's join was not measured again.

### E90 — History's commit after a save holds the main process 0.43 to 0.46 s at a million *(medium at a million)*

Found 2026-11-28 by the snapshot-off run: the after-lines of tag a row, undo
and redo held the main process 436, 462 and 430 ms, in History's commit of
the version (3.5 to 3.7 s of it in all) of a Library month of 116 million
characters. Fine at 500k. **Fix** direction: the commit's work past its
first step runs in the jobs process, as its scan does (part 2e). **Test**:
the after-lines at a million under 250 ms.

### E91 — A paste of 1,000 rows holds the main process 0.41 s at 500k and 1.0 s at a million *(medium at scale; 96 ms at 500k since 2026-11-28)*

Found 2026-11-27 by the night run: the paste answers in 5 ms; its write
(`apply_outline_edit`, in slices since part 3) runs 3.1 s at a million and
holds the main process 1,013 ms at once, with the rename catch-up the copy
sets off reading counts of every value naming the pasted rows' nodes behind
it (71 s of `labels-catch-up`, off the hold). Cause of the long slice to
find. **Test**: the paste at a million under 250 ms of hold.

**2026-11-28, at 500k** (EA15b part 16's probe, a paste on the busiest day): 314 ms on main before part 16, 96 ms since, its slices at most 53 ms. A million not run again.

### E92 — A relaunch reads a node's inverse relations a statement a row *(fixed 2026-11-28, EA15b part 15)*

Found 2026-11-27 by the night run: the relaunch at 500k ran
`get_inverse_relations` once, 1.1 s, through a statement run 22,952 times,
once for each row carrying the largest tag. **Fix** direction: one
statement over the set. **Test**: `statement-scans.test.ts`'s count of the
call's statements stays flat between two sizes.

**Fixed 2026-11-28 by EA15b part 15** (d5d60fb1). Read from the night's raw run, the statement was the Map's pins: the tag deleted from 22,951 rows earlier in the catalogue logged each row in `pin_changes`, and the first read of the pins after the relaunch (the page's inverse relations, with its Made here) settled them a note at a time, two statements each and one more asking whether it was a place. They are settled 1,000 at a time, three statements a chunk (`settleNotes`, `services/place-pins.ts`). `place-pins.test.ts` settles 2,500 logged notes in at most 6 reads, the kept tables equal to a count from scratch. Not measured again in the app.

### E93 — After a relaunch at 500k the semantic index worked past the probe's two-hour wait *(to check)*

Found 2026-11-27 by the night run: the first build of the semantic index
finished 64 minutes after the first open; after the relaunch, a utility
process ran at 330% of a core for the probe's whole wait (two hours) and
the index reported itself unfinished. It may be rebuilding what it had
built, or embedding what the catalogue's gestures changed (the largest
tag's 22,951 rows among them). **To check** from its status and its
database before and after a relaunch.

### E94 — Another computer's large tag delete holds this one 0.59 s at 500k *(medium at scale)*

Found 2026-11-27 by the night run: the second session's take of the tag
delete (22,951 rows) landed in 1,145 steps over 157 s, the longest hold
592 ms, past part 7's 100 ms a step; the join itself held 415 ms. Part 7
measured up to 100k. Cause to find from the take's scopes (`COMMIT` of
`take-apply`, 4,520 runs, 12.7 s). **Test**: the take at 500k with no hold
past 100 ms.

### E95 — Deleting the tag on the most rows holds the main process 0.6 s at 500k *(medium at scale; parts 16 and 17 built 2026-11-28)*

Found 2026-11-27 by the night run: `delete_tag` on 22,951 rows ran 44 s in
its slices (part 3) and held the main process 603 ms at once, with the
document's translator taking it in 1,725 steps (27.8 s); its after-line
held 343 ms (the snapshot's 22 s and History's commit, 15 s). Cause of the
long slice to find. **Test**: the delete at 500k with no hold past 250 ms.

**2026-11-28, EA15b parts 16 and 17.** A probe on main with a CPU profile of the main process found two holds: the WAL's checkpoint after the commit (491 ms) and one slice's change set (380 ms), the kept counts filling every tag's carriers again because the tag deleted extends another. Part 16 checkpoints on the save thread: the delete held 525 ms before, 403 ms since, the checkpoint 574 ms there. Part 17 counts again only the tags joined to it by Extends; not measured in the app yet. The commit stays on the main process, about 200 ms.

### E96 — A References row asks whether its block is a date as it mounts *(medium at scale, every sweep)*

Found 2026-11-28 by part 9's budgets: each row a References list mounts
asks `is_calendar_block` of its block (`useBlockMenuActions`, kept for the
session), one call a row. End on the page of the node the most values name
mounted 10 rows' worth of them at 9,847 blocks and 83 at 28,397, as the
page swept through the node's holders; at 500k the sweep passes about
twenty times as many. Each call is cheap (0.02 ms on the main process), the
trips are the cost. the rule in `docs/engine.md` (Change sets) is that a row reads nothing as it
mounts: the answer belongs in the row's facts (`RowFacts`,
`completeRows`). **Test**: End on that page asks no `is_calendar_block`.

### E97 — A list sorted by a field reads every holder of a node a change set names *(to check, grows with values)*

Found 2026-11-28 by part 9's planning: `ListKeeper.take` reads the holders
of every node a change set names in `places` or `refs` when a kept list
sorts or groups by a field (`list-kept.ts`, `SELECT DISTINCT bp.block_id
… v.ref_block_id IN … AND bp.property_id IN …`). Setting a task's field to
the option 56,484 values name, with a board sorted by that field, reads
those 56,484 values at 500k: the same shape timed 49 ms in `fieldsNaming`
before part 9 kept it. To measure. **Test**: that write with a sorted
board reads none of the option's other holders.

### E98 — A References window reads its first rows twice as it mounts *(low)*

Found 2026-11-28 by part 9's planning, at every open at 100k: the window's
row virtualizer reports its first range before the list's own first read,
so it asks for chunks 0 and 1, then its first read starts a new generation
and asks for chunk 0 again. Each read is a window's cost since part 9
(about 3 ms per 100 rows); the first is thrown away. **Test**: a page's
References window mounts with one read.

### E99 — End on the page of a node many values name holds 129 ms at 500k *(fixed 2026-11-28, EA15b part 18: 93 ms)*

Found 2026-11-28 by EA15b part 9's probe. End on the Mac scrolls the page through every row of the node's References; the sweep asks a window of rows at each place it passes (29 windows of 100 rows at 500k), and since part 9 the main process is let go between two windows. Each window's statements add up to about 9 ms at 500k: most of it the rows' paths, read a statement a level above each row (11,778 statements for 2,884 rows, `buildAncestorPaths`), and their facts. The longest hold is still 129 ms at 500k and 163 at a million, inside EA15's 250 and past the plan's 100: what fills it beyond a window's SQL is to find (a profile of the main process over End). Your word on the line (2026-11-28): "0.1 s of wait to go to the bottom of a page seems acceptable". **Fix** directions: a row's path read for a window in one statement; the stretch's cause. **Test**: End on that page at 500k with no hold past 100 ms.

**Fixed 2026-11-28 by EA15b part 18** (62337402): a list's paths climb a level at a time for every row, one statement a level and one for the ancestors' texts (`buildAncestorPaths`). The catalogue at 500k the same night: End held 93 ms.

### E100 — The first save of a large file after an open holds the main process 0.3 s at 500k *(medium at scale, once a file after each open)*

Found 2026-11-28 by EA15b part 10's probe: a word typed in a row of the catalogue's page at 500k, the first save of its file since the open: `[org] saved 1 file in 573 ms, 319 ms of it on the main process (1 blocks and 0 child lists named, 1 file rendered, 12 rows read)`, and 283 ms on the build before the part. The next save of the same file held it 83 to 89 ms. A save renders by heading since EA15b part 1, starting a file it doesn't hold from Aleph's copy of it: what in the first save holds the main process (the copy read, its cut, the hash) is to find, from a profile of that save. **Test**: the first save of a row in the page's file at 500k holds the main process 100 ms or less.

**Profiled 2026-11-28** (EA15b part 16's probe, 313 to 330 ms held): the save's render starts the file from Aleph's copy, read whole on the main process (`readFileSync` and its UTF-8 decoding, about 100 ms of the stretch the profile saw), then cut by heading. The save renders in one go, so the read is synchronous by design. **Fix** directions: read the copy ahead of the save, off the main process, in the second the save is debounced; or render a save that starts a large file in the jobs process.

### E101 — Putting a tag back on many rows reads a Library position a row, over every block made in its minute *(medium at scale, a long wait)*

Found 2026-11-28 by EA15b part 16's probe and a headless bench: the undo of the tag deleted from 22,950 rows at 500k took 212 s (the delete 39 s), its slices short, 4,655 of them. Putting the tag back on a row files it in the Library, and its place there is read by `creationKey` (`services/library-filing.ts`): `MAX` and `MIN` of the Library's positions among the blocks made at its time, then the nearest time's. In the grown copy each minute holds thousands of blocks, so each row's read was 4.5 ms of its 5.3. **Fix** direction: the undo files its rows in one pass, as a reload's refile does from 64 pages (`refileInLibrarySteps`, its table of the pages that stay). **Test**: putting a tag back on 20,000 rows reads the Library's positions a constant number of times a step.

### E37 — A portal opened every row under its node *(critical)*

Found 2026-11-19 by Miguel: Alt+click on "Aleph" on 19 November held the
app for a long time. Measured on a copy of evalspace: the portal mounted
17,746 rows (Aleph's backlog, every row open at every depth, each with its
Properties), 10,424 calls, frozen stretches up to 5.9 s, 46 s to settle. The
portal's collapse store started rows open, where a page's starts them
closed. A Relations group under an open row showed its first 500 entries at
once, also open: opening Phase 1's row mounted 536 rows, 338 ms frozen.
**Fixed the same day** (Miguel's answer: one level): a portal opens its node
and its own rows, each closed (`portal:` keys open in a `defaultCollapsed`
store), its Relations and References groups closed and remembered apart
from the page (`InsidePortal`); a group under a row shows 20 entries at a
time (`ENTRIES_PAGE`), as References did. The same Alt+click mounts 12 rows
with 26 calls and no long task, Phase 1's row 56 rows and none.
`e2e/link-portal.spec.ts` and `e2e/inverse-relations.spec.ts` hold both.
A row's own children past 500 still mount 500 at once (EA10's "Show 500
more"), until VZ3 windows them.

### E38 — A node's place count reads every value naming it *(fixed 2026-11-28, EA15b part 9)*

Found 2026-11-19 with the clone rule's fields (docs/plans/exact-clones.md,
revised): a field that holds a node is one of its places, so
`batchPlaceCounts` (`services/clone-rule.ts`) counts the values naming each
node it is asked about, a value's holder checked out of the Trash. On
evalspace (8,000 blocks) it reads 1.2 ms for Phase 1 alone (843 values), and
11.4 ms for the Library's 1,678 rows, 3.4 ms of that the values. A value's
cell asks it of its node as it mounts, as `getRenderingCount` and
`getReferenceCount` already count every value of it there: the same growth,
a larger constant. An option a million-block workspace gives 100,000 rows
would cost each of its cells about 0.1 s. **Fix** direction: read the count
from `block_places`, which keeps it (migration v41) and which
`kept-counts.test.ts` holds to the recount, settled before the read.
**Test**: a value's cell of a node with 100,000 values reads in under 1 ms.

**Fixed 2026-11-28 by EA15b part 9**: `batchPlaceCounts` reads `block_places`, settled first (`keptPlaces`), and the stand-ins of a block it holds no row for; while a load rests the count triggers it counts from the tables. The settle counts a node past 1,000 values from their index, less the values its trashed holders hold. At 500k, for the node 56,484 values name: the place count 0.01 ms (53.9 before), the settle after a value names it 0.93 ms (54.7 before). `kept-counts.test.ts` holds the settle at 20,000 values to its cost at 1,000.

## Measured and fine

- **Typing**: a word is 22 calls and one save at every size; the save's
  later work is E1.
- **Cmd+F**: 4 or 5 calls and 0.4–0.6 s at every size.
- **The arrows**: 37 to 41 calls for 20 presses, one activity event a
  caret move, at every size (their long tasks at 25k and above are E3's).
- **Collapse all**: 5 calls at every size.
- **A minute idle**: no work beyond the polls of the folder and the
  captures (each a stat and a listing every 5 s), and, with the caret in a
  row, its breath (E15). On a folder (EA12a) each poll lists the folder's
  three places and reads the index's record of each file: 124 rows every
  5 s at 50k, 3 ms a minute.
- **How full each day is** (the calendar picker's bars, v27, 2026-11-13):
  each day's rows, every level down, kept in `day_rows`. A write's
  placements and trash entries log their parents by trigger (an indexed
  insert each); the first read after them walks up from each to its days
  and counts those again: 0.12 ms after a row made, 0.04 ms to read a
  month and the busiest day, at 100,000 rows in 1,000 days. A load leaves
  every day to count at the first read, 72 ms there (about 0.7 s at a
  million rows, once, the first picker opened after a load or the
  migration); past 400 logged parents a read counts the calendar whole.
  EA15a measured it at 500k: E35.
- **The Map's pins** (docs/plans/map-section.md, part 2, measured
  2026-11-18 by a script on an index of 100,000 notes and 2,000 places,
  a fifth of the notes made at one place, one in ten naming another):
  every pin read with its counts in 1.8 ms, the few a change set names in
  0.02 ms; a write's settle 0.2 ms (a note linked to a place, a plain
  edit); Made here's first window of 500 in 0.5 ms, one 13,000 rows down in
  14 ms (OFFSET walks, as Mentioned in does). A load fills the counts
  whole in 0.11 s. A write that changes many notes at once settles each,
  about 10 µs a note (1 s for 100,000 in one write): a load rests the
  triggers, but another device's very large change would pay it (E21's
  kind). "The Map" and "a note beside the Map" joined the probe's
  catalogue (`audit/gestures.spec.ts`) for its next run.
- **The window's first answer** (EA15a, 2026-11-14): at 502,574 blocks
  every row gesture answers in its first commit within 52 ms of its key
  (Tab, Shift+Tab, the tick and a tag within 6 ms), and every view within
  77 ms. P4 and EA6 hold at 500k. What grows is the main process's hold
  after the answer (E30, E33), which the next key waits for.

## To check

- **A day's page grows with the years**: 141 / 173 / 213 / 293 calls and
  892 to 2,541 renders for the same day as the workspace gains years.
  Whether the page shows the other years' same day by design, and what it
  should cost. Its calls stopped growing with EA6 (34 at every size: its
  References' entries had read for themselves); its renders still grow,
  643 / 839 / 1,084 / 1,574. Traced 2026-10-27 (EA10's plan): its Unlinked
  mentions, the rows whose text names the day, 874 at 100k (the backlog's
  "Looked at 2026-09-27…" lines, copied into every grown year). Each open
  and each pause reads every match with its counts, to show 20 in a section
  that starts closed. EA10 reads them by window. **✅ Answered 2026-10-27**
  (EA10's probe, [`plans/ea10-long-lists-by-window.md`](./plans/ea10-long-lists-by-window.md),
  Measured): 33 calls at every size, its statements 4 / 6 / 10 / 24 ms,
  its Unlinked mentions 1 ms at 100k. The page shows the rows that name the
  day, by design, and its renders follow the grown years' copies of them
  (Appears as a field lists 1 / 5 / 10 / 20), which a real workspace
  doesn't make. One read still grows, below.
- **A day's Appears as a field tests every date value** (found 2026-10-28 in
  EA10's probe): the date ranges that cover a day are found by reading
  every date value in the workspace, 3,287 at 100k, 2 to 6 ms warm. In the
  probe it took 16 ms on the day's open, and 114 to 123 ms cold after a Tab
  or a paste on the day. It grows with the dates a workspace holds. Filed
  under Performance. **✅ 2026-11-18** (migration v38,
  `DATE_VALUES_COVERING_DAY_SQL`): a day or a moment is found by its date
  in an index of its own, and a range in an index of the ranges by their
  last day, so a day reads the ranges that end on it or after. At 30,000
  date values, one in twenty a range over ten years, the old rule took 6 to
  7 ms on any day; the new read takes 0.01 ms on a day of this week and
  0.25 ms on the oldest day, which reads every range. `date-values.test.ts`
  holds it to the old rule over random values and to its two indexes.
- **The Trash's entries render about twice since EA10**: 1,485 components
  where 712 for evalspace's 13 entries, in 14 commits where 10, each entry's
  path three times where once; its felt time the same (0.36 s).
- **Cmd+Opt+→ renders more since EA6's rest**: 17,487 components where it
  rendered 13,474, at every size, in the same felt time.
- **A row's structural gestures move it once the main process answers**
  (✅ 2026-10-26, P4, [`plans/p4-instant-row-move.md`](./plans/p4-instant-row-move.md),
  Measured): every row gesture paints from the lists the window holds and
  sends one call nothing waits for. From the key to the first commit, Tab
  takes 6 / 9 / 13 / 27 ms at 6k / 25k / 50k / 100k, Enter 14 / 14 / 13 /
  15, the tick 3 / 6 / 6 / 21, a merge 14 / 14 / 17 / 22. What still grows
  is the page's rows, below.
- **A row's gesture renders every row on screen for its travel**: a Tab
  renders 46 rows at 6k and 84 at 100k over its commits on the probe's
  day, which shows the same 14 rows at every size and the other years'
  same day beside them ("A day's page grows with the years", above), and
  its first commit comes 6 ms after the key at 6k and 27 ms at 100k. Every row on screen renders for a
  travel (`BlockRowShell`'s layout dependency); a profile of the key's task
  comes first (filed, Performance).
- **iCloud and dotted paths**: outl keeps its files undotted because iCloud
  "drops dotted paths during cross-device sync"; the phone reads
  `.aleph/snapshot.json`. To confirm on the phone.
- **A tag's list sorted by its rows' last change walks the blocks' index
  whole** (EA15a): `read_entries_windows` walks `idx_blocks_updated_at` and
  keeps the tag's rows, 3 whole reads at 100k and 4 at 500k, 41 ms held. A
  tag few rows carry, at a million, walks every block.
- **Home held the main process 213 ms at 500k** (EA15a; 33 ms at 6k): ten
  search nodes run whole as it opens, 108 ms of statements.
- **The phone's snapshot at 500k** (EA15a): 3,506 searches in about 2
  minutes a build, on its thread, after every pause in writing; the likely
  worker in E28's abort. M6 retires it.

## The probe's own gaps (EA1 follow-ups)

- The window's quiet ignores long tasks, which let E3's tail into the
  gestures after the Graph. It will count them, and the Graph moves to the
  catalogue's end. (✅ 2026-10-22, EA3: the quiet counts long tasks and
  frames, the Graph is measured last, and leaving it is a gesture of its
  own, over the ten seconds after.)
- At 100k the phone capture and the live reload carried a snapshot (E1)
  inside their own measure.
- Grown workspaces have no History: `pnpm grow-workspace` will grow one,
  for the Trash and History's costs at scale. (✅ 2026-10-22, EA3:
  `--history` grows every version of the source's, 668 for evalspace, with the
  file, by the same copies.)
- `busy` runs to the last work a gesture causes, its save included. The
  target names the felt time, from the input to the last frame the gesture
  changes; the probe will measure it beside `busy` (added 2026-10-22).
  (✅ 2026-10-22, EA3: `window.felt`, to the last change the window showed.)
- Memory isn't counted. Three things hold the whole workspace: the writer's
  model and rendered lines, the snapshot's reads of every text, and the
  semantic worker's vectors at 1.5 KB a block. The probe will read each
  process's heap and resident memory at a gesture's end. (✅ 2026-10-22,
  EA3: each process's resident memory and the main process's and the
  window's heaps, at every gesture's end.) (✅ 2026-10-29, EA12b: the
  writer keeps the last few files it wrote, and the snapshot is built on a
  thread of its own and keeps no texts. The main process's heap, the
  median over the probe's gestures: 33.7 → 21 MB at 6k, 168 → 39 MB at
  50k; 338 MB of it at 100k was the writer, measured outside the app.)
- At rest the window isn't idle: over a minute with nothing pressed, 1.3 s
  of CPU in the window and 2.6 s in the GPU process, at every size. What
  runs is to find. (✅ found 2026-10-22, EA3: the caret's breath, E15,
  accepted. Ten seconds idle take a profile of the window and list the
  animations running.)
- Memory is read at a gesture's end, after its work, so a peak in between
  goes unseen: E28's open ran out with no reading near it. A sampler of each
  process's heap through a gesture, its peak recorded (found 2026-11-14,
  EA15a).
- The felt time runs to the last change the window showed, a view's motion
  included (300 to 600 ms), so it can't hold a quarter-second budget alone.
  EA15c's budget of time reads the first commit after the input and the
  main process's longest hold (`held`, EA15a).
- At 500k the catalogue stopped at E28's abort: the undo of the tag
  deleted, the Graph, its drag, the local graph and the relaunch on the
  kept index have no 500k numbers.
- `held` (the main process's longest hold, from `monitorEventLoopDelay`)
  can miss a block: a probe's `evaluate` runs through the inspector, which
  can run the histogram's reset between two synchronous steps of the same
  block, so the histogram keeps only its tail. At 500k it reported 2,173 ms
  for a hold of 42.9 s (E103). With two computers, the take probe's own
  5 ms timer (`install` in `audit/take.spec.ts`), on both main processes,
  is the measure.

## The CRDT, measured (EA7, 2026-10-25)

What one document holding the whole workspace costs, in Loro 1.17.1 and
Automerge 3.5.0, measured by `pnpm crdt-measure` at 100,000 blocks and a
million ([`plans/ea7-the-crdt-measured.md`](./plans/ea7-the-crdt-measured.md),
Measured):

| | 100,000 | A million |
|---|---|---|
| Loro, memory loaded (native core) | 147 to 178 MB | 1.49 GB (Tree), 1.5 to 1.8 GB by ten times the rest |
| Loro, memory after every block read | 120 to 244 MB | 1.62 GB (Tree) |
| Loro, its snapshot | 48 to 58 MB | 491 MB (295 MB with zstd) |
| Loro, a load | 32 to 39 ms | 0.26 s (WASM), 0.70 s (native) |
| Loro, the first write after a load | 133 to 416 ms | 2.3 s (native), 9.1 s (WASM) |
| Loro's WASM build | 247 to 570 MB | out of its 4 GB |
| Automerge, memory loaded (a list per parent) | 250 MB | about 2.5 GB |

Every document misses the budgets your answers set (1 GB on the Mac, about
650 MB on the iPhone, a write in 10 ms): the memory is the libraries' own,
1 to 2.5 KB a block, and a write after an open decodes a container as large
as the workspace. Question 2 of the refactor plan is back with you.

**In buckets** (your answer the same day): the workspace as Loro documents
by a hash of block ids, measured by `pnpm crdt-measure buckets` at a
million blocks, on the Mac (the plan's "The buckets, measured"):

| At a million | One document | 1,024 buckets | 4,096 buckets |
|---|---|---|---|
| A write's CRDT work, cold, the slowest gesture | 2.3 to 9 s | 12.8 ms (Shift+Tab) | 4.1 ms (Shift+Tab) |
| A write's CRDT work, warm | – | 0.1 ms | 0.1 ms |
| Memory held while writing a heavy day | 1 to 2.4 GB | 198 MB | 49 MB |
| Another device takes the day, folded by its writer | – | 1.7 s | 1.06 s |
| A new device reads everything (WASM; native) | 15 to 21 s, 2 GB | 9.6 s, 4 MB; 15.4 s, 10 MB | 10.8 s, 3 MB; 16.5 s, 7 MB |
| All of it, with zstd | 295 MB | 413 MB | 402 MB |

At 4,096 buckets every budget is met on the Mac but another device's day,
at its edge (1.06 s against 1 s). Two devices merged with their crossings
converge, each repair written by the device whose write lost. Below a
million nothing grows but the bucket count: evalspace in 4,096 buckets is
5.0 MB (3.0 with zstd) where one document is 3.2 MB, and a new device's
first read takes 0.4 s. On your iPhone 15 Pro a new device reads the
million in 16.7 s at a peak of 12.5 MB, 2% of its budget. EA7 is done.

## Devices in sync, measured (EA13d, 2026-11-08)

A quiet Mac, three computers over a copy of each folder in one process
(the scratchpad's `join/measure.mts`): one writes and saves, one joins
reading every block, one joins past the base its files were saved with
(EA13d, question 10's short path), then the writer's gestures and the
others' takes of them.

| | 6k | 25k | 50k | 100k |
|---|---|---|---|---|
| Blocks | 6,862 | 30,771 | 54,695 | 108,524 |
| A load of the files (before EA13's work) | 0.7 s | 3.8 s | 8.0 s | 16.9 s |
| A new computer joins, every block read | 0.9 s | 4.6 s | 8.1 s | 17.2 s |
| A new computer joins, past the base | 0.25 s | 0.8 s | 1.4 s | 3.5 s |
| A typed word's document work, median (p95) | 0.3 ms (1.4) | 0.5 ms (2.9) | 0.5 ms (2.3) | 0.5 ms (2.7) |
| A new row's | 0.9 ms | 2.8 ms | 4.6 ms | 10.6 ms |
| A tag given, median (p95) | 0.3 ms (3.8) | 0.6 ms (12.5) | 0.6 ms (23) | 0.6 ms (76) |
| A rename shown on 44 rows: service, document | 16, 6 ms | 39, 9 ms | 36, 8 ms | 25, 8 ms |
| Another device's day (65 blocks) taken | 106 ms | 181 ms | 197 ms | 287 ms |
| Another device's Reset layout taken (E21) | 0.46 s | 2.3 s | 3.2 s | 5.5 s |
| The process at the end, three computers | 542 MB | 950 MB | 1,244 MB | 1,450 MB |

Against 2026-11-06's first measure: the join reading every block took 40 s
at 100k, a typed word's document work 5.1 ms, another device's day 1.0 s.
The join past the base reads the base and the logs past it; here no log
had grown past the base, and a real join reads up to a month of logs, or
10 MB, beside it. The load of the files comes first on a new computer and
is EA15's budget. Three costs pass a quarter of a second at 100k: the
join, once a computer, which the open's loading state covers (the
backlog's "The window shows at launch"); another device's day taken, 287
ms; and E21.

## EA15a, measured (2026-11-14)

The probe's whole catalogue on the packaged build of d41166e8, hidden, on a
quiet Mac overnight: evalspace (6,474 blocks), and evalspace grown to 30,674,
103,274 and 502,574 blocks, each with its last 100 versions of History
grown, in a local folder outside iCloud. A second session on the same
folder, with its own app data, stands for a second computer. A million
blocks (3.3 GB with History) was grown and didn't open (E28); 500k was
measured in its place, as the largest size between that opens.

Two numbers decide a gesture against the quarter second. The first answer
is the window's first commit after the gesture's input, or after the
probe's step where the window stamped no input. The main process's longest
hold (`held`) is the longest any key or click waited for it over the
gesture. Its later work is the `, after` step: a save's idle check and
History's commit, 30 s on. The felt time runs to the last frame a view's
motion draws, so it is left out here; `pnpm efficiency:report` prints it.
Times in ms.

| Gesture | First answer at 500k, ms | Held at 6k | 25k | 100k | 500k | Its later work held, 500k | Statements, 6k → 500k |
|---|---|---|---|---|---|---|---|
| open, index built | 341 | 4,752 | 5,696 | 21,089 | 133,480 | 64 | 314,459 → 15,363,025 |
| Home | 77 | 33 | 67 | 73 | 213 | – | 371 → 369 |
| the continuous calendar | 21 | 17 | 15 | 17 | 89 | – | 89 → 69 |
| a page | 67 | 15 | 18 | 16 | 75 | – | 558 → 589 |
| a day | 19 | 13 | 14 | 21 | 85 | – | 174 → 1,700 |
| Tags | 4 | 16 | 13 | 14 | 21 | – | 792 → 788 |
| a tag | 8 | 24 | 25 | 40 | 41 | – | 1,609 → 2,264 |
| Properties | 21 | 12 | 12 | 13 | 13 | – | 62 → 57 |
| the Library | 20 | 22 | 17 | 25 | 276 | – | 185 → 74 |
| the Trash | 20 | 18 | 19 | 17 | 16 | – | 1,810 → 1,810 |
| Settings | 18 | 13 | 13 | 13 | 18 | – | 5 → 1 |
| the calendar picker | 10 | 15 | 46 | 110 | 541 | – | 737 → 60,518 |
| arrows down, 20 fast | 8 | 15 | 13 | 12 | 13 | – | 1,252 → 36 |
| arrows up, 20 fast | 9 | 13 | 12 | 13 | 27 | – | 40 → 36 |
| open a row | 1 | 13 | 13 | 15 | 20 | – | 4 → 4 |
| close a row | 2 | 12 | 24 | 13 | 13 | – | 0 → 0 |
| Cmd+Opt+→ | 21 | 48 | 41 | 55 | 110 | – | 4,041 → 4,029 |
| Cmd+Opt+← | 0 | 13 | 13 | 13 | 13 | – | 0 → 0 |
| Collapse all | 11 | 16 | 13 | 13 | 20 | – | 32 → 28 |
| Enter, a new row | 14 | 145 | 38 | 45 | 188 | 66 | 4,795 → 3,041 |
| type a word | 608 | 27 | 32 | 33 | 51 | 53 | 484 → 1,215 |
| Tab | 5 | 63 | 157 | 397 | 2,045 | 1,841 | 1,204 → 3,182 |
| Shift+Tab | 6 | 32 | 51 | 111 | 2,109 | 1,924 | 1,065 → 3,134 |
| three Tabs, fast | 5 | 32 | 65 | 107 | 396 | 1,840 | 1,068 → 3,235 |
| three Shift+Tabs, fast | 6 | 39 | 71 | 113 | 1,990 | 1,840 | 1,054 → 3,128 |
| the tick | 3 | 16 | 29 | 218 | 95 | 67 | 705 → 2,409 |
| a picker, typing | 70 | 30 | 28 | 40 | 53 | 48 | 628 → 1,390 |
| tag a row | 2 | 62 | 110 | 275 | 1,426 | 728 | 1,958 → 2,756 |
| undo | 28 | 52 | 74 | 179 | 821 | 718 | 1,847 → 3,312 |
| redo | 26 | 52 | 71 | 190 | 825 | 717 | 1,884 → 3,349 |
| paste three rows | 10 | 31 | 35 | 42 | 144 | 60 | 1,279 → 5,012 |
| a merge | 19 | 31 | 51 | 50 | 155 | 63 | 2,041 → 4,161 |
| drag a row | 52 | 40 | 47 | 46 | 146 | 72 | 1,792 → 3,828 |
| delete a row | 51 | 34 | 42 | 36 | 148 | 45 | 1,819 → 3,862 |
| restore it | 35 | 41 | 40 | 54 | 143 | 69 | 1,732 → 2,928 |
| type a word in a node many values name | 6 | 208 | 1,842 | 18,472 | 528,818 | 59 | 24,620 → 4,030,691 |
| paste a thousand rows | 11 | 716 | 827 | 1,171 | 2,640 | 16,836 | 66,238 → 65,488 |
| Cmd+F, typing | 3 | 12 | 23 | 37 | 94 | – | 126 → 81 |
| Move to…, typing | 5 | 12 | 20 | 82 | 39 | 65 | 398 → 1,178 |
| a live reload | 56 | 119 | 271 | 708 | 3,146 | 223 | 949 → 1,255 |
| a phone capture filed | 589 | 48 | 44 | 57 | 313 | 63 | 1,482 → 1,782 |
| a minute idle | – | 16 | 16 | 19 | 30 | – | 68 → 12 |
| ten seconds idle, profiled | – | 18 | 16 | 13 | 26 | – | 14 → 2 |
| a second computer joins | 74 | 4,387 | 9,563 | 35,937 | 257,027 | 183 | 342,369 → 20,762,487 |
| type a word, a second computer open | 9 | 47 | 46 | 64 | 172 | 133 | 1,256 → 1,849 |
| taken: a word | 3,767 | 55 | 57 | 53 | 211 | – | 2,578 → 2,124 |
| delete #bug from the rows that carry it: 275, 1,375, 4,675 and 22,825 rows | – | 280 | 1,000 | 5,037 | past 30,000; Aleph quit after (E28) | – | 28,546 → 431,160 at 100k |
| taken: a tag deleted | 248,873 | 419 | 1,663 | 9,043 | 138,647 | – | 42,050 → 3,067,253 |
| undo the tag deleted | – | 56 | 58 | 245 | – | – | 1,313 → – |
| taken: its undo | – | 48 | 44 | 248 | – | – | 1,811 → – |
| the Graph | – | 227 | 51 | 239 | – | – | 4,028 → – |
| drag a node in the Graph | – | 79 | 31 | 86 | – | – | 9,477 → – |
| the local graph, depth 2 | – | 12 | 13 | 13 | – | – | 3 → – |
| leaving the Graph | – | 24 | 18 | 18 | – | – | 449 → – |
| open, index kept | – | 215 | 231 | 546 | – | – | 3,801 → – |

What passes a quarter second at 500k, in the order you'd meet it:

- **Rows**: a Tab or Shift+Tab in a large file held 2.0 to 2.1 s, a tag
  1.4 s, undo and redo 0.8 s, and the idle check 1.8 s more 30 s on
  (E30). A word typed in the node the most values name held 529 s (E22).
- **Large writes**: a paste of 1,000 rows 2.6 s, then 16.8 s; a tag
  deleted from 22,825 rows past 30 s, and Aleph quit a minute after
  (E33, E28).
- **Views**: the calendar picker 541 ms, once a load (E35); the Library
  276 ms (E34).
- **From outside**: a live reload of the large file 3.1 s (E31); another
  computer's tag delete taken in 139 s (E21).
- **Launch and join**: a first open 133 s, a second computer's join 257 s
  (E29); a relaunch on the kept index 0.55 s at 100k (E32).
- **A million**: no open (E28).

Projected to a million, each grows with what it reads. From 100k to 500k,
E30 grew 5 times and E31 4 times with the largest file; E29 6 to 7 times
with the rows it reads; E21 15 times for 5 times the rows; and E22 29
times, with the holders times the kept queries.

## EA15b, measured at 500k and a million (2026-11-27/28)

The probe's whole catalogue on a scratch build of main at abe821ef (EA15b's
parts 1 to 8, E81's fix and EA15c), hidden, overnight, on folders grown from
evalspace with their last 100 versions of History, in the scratchpad, deleted
after each run: 1,000,000 blocks (2.0 GB) and 500,000 (1.0 GB). The search
model was in the build, so each first open built the semantic index. Your
Aleph ran throughout, untouched. Raw runs: `audit/results/500k-ea15.json`
and `1m-nosnap.json` (gitignored), read with `pnpm efficiency:report`.

- **A million opens.** The first open ran through the jobs process in 289 s
  (index rebuilt in 223 s, then the document seeded), the main process held
  2.7 s at its longest, 3.1 GB resident. EA15a's million ran out of memory
  5¾ minutes into the open. 18 s after this open the app quit: the phone's
  snapshot (E86). A second million, on a build with the snapshot off, built
  its semantic index and ran 55 gestures, to the paste of 1,000 rows, where
  History's scan fell back to the main process and the app quit (E87).
- **500k ran the whole catalogue**, the second computer's join and takes
  included, in 4.9 h: the run of 2026-11-15 died at the paste. The first
  open took 124 s and held the main process 1.4 s; the semantic index's
  first build 64 minutes.
- **Every gesture shows its first change within 60 ms of its key at both
  sizes.** What misses is the main process's hold after it, which the next
  key waits for.

Past 250 ms of hold, ms (a frame is 16 ms; a wait feels slow from about
100 ms):

| Gesture | 500k | 1m | Where it goes |
|---|---|---|---|
| type a word in a node many values name | 5,759 | 13,455 | the References' window read (E39). Since part 9: the word 83 and 95, the page 87 and 139, End 129 and 163 |
| a page | 1,151 | 2,043 | Unlinked mentions read every match (E88). Since part 10: 36 at 500k |
| Home | 822 | 675 | its 11 search nodes at once (E89). Since part 11: 59 at 500k |
| paste a thousand rows | 409 | 1,013 | a slice of the write (E91) |
| paste three rows | under 250 | 361 | to find |
| tag a row | under 250 | 260 | to find |
| tag a row, undo, redo: after | under 250 | 430 to 462 | History's commit (E90) |
| delete the tag on the most rows | 603 | not reached | a slice of the delete (E95) |
| taken: a tag deleted (the second computer) | 592 | not reached | a step of the landing (E94) |
| a second computer joins | 415 | not reached | its search nodes (E89) |
| a live reload | 387 | not reached | History's commit |
| the Graph | 446 | not reached | its places saved (E84) |
| open, index built | 1,394 | 2,714 | the first open (EA15d's) |
| open, index kept (a relaunch) | 1,584 | not reached | search nodes (E89), inverse relations (E92). Since part 11, on Home: 200 at 500k, the launch's floor; E92's page not measured again. Since E104, after the largest tag's delete: 249 at 500k |

"Not reached": the snapshot-off million stopped at the paste. Its other 45
gestures held 250 ms or less, Tab at 217 ms and Shift+Tab at 188 ms. Two of
a row's own gestures pass at a million, paste three rows and tag a row: by
your rule (2026-11-27) they rank with E39.

## EA15b, measured at a million again (2026-11-28, night)

The whole catalogue at 1,002,812 blocks, grown from evalspace with its last 100 History versions, on a scratch build of main at 62337402 (EA15b parts 10 to 18; the search model out, so no semantic index), a second computer included: every gesture ran, in 58 minutes, where the night before the million quit twice (E86, E87). Raw run: `audit/results/1m-ea15b.json` (gitignored). Every gesture of a page, a list, a search, typing and a row's own keys held the main process 250 ms or less but these, ms (a frame is 16 ms, a wait feels slow from about 100 ms):

| Gesture | held | Where it goes |
|---|---|---|
| a live reload, after | 13,447 | the idle check found `library/2026-10.org` apart from its render and rendered everything on the main process (E102) |
| taken: a word (the second computer) | 8,397 | not in its statements (241 ms); a 1.8 GB History bundle landed in the gesture, its role changing (E103) |
| open, index built | 2,798 | the first open (EA15d's) |
| open, index kept (a relaunch) | 2,579 | the fields the last session owed, settled in two statements (1.5 s), and the Map's pins in one call (706 ms) (E104). Since E104: 804, the window's first reads after the turns, cold; the pins 0.2 |
| delete the tag on the most rows, after | 1,372 | History's commit |
| taken: a tag deleted | 1,316 | a step of the landing (E94) |
| a second computer joins | 1,225 | the Calendar's days (741 ms, part 19 since), `list_file_nodes` (541 ms, E106) |
| a live reload | 1,104 | History's commit, the reload |
| paste a thousand rows | 964 | a slice (E91) |
| delete the tag on the most rows | 950 | a slice (E95; part 17 since) |
| the Graph | 869 | `open_graph` answers with 122 MB (E105) |
| paste three rows | 787 | the Calendar's days (837 ms over two reads, part 19 since) and the document's calendar check (520 ms, part 20 since) |
| tag a row, undo, redo: after | 436 to 439 | History's commit (E90) |
| taken: its undo | 304 | |
| a phone capture filed | 267 | the document's calendar check (157 ms, part 20 since) |

Parts 19 and 20 (built after this run) take the Calendar's days and the calendar check out of every write under a day; a million was not run again after them.

**At 500k the same night** (`500k-ea15b-found`, 5bf2f4fd's build, 100 History versions, every changed file read in the jobs process to put E102's question; no file was found apart), past 250 ms, against the night of 2026-11-27: taken: a word 2,173 (145; E103), open, index built 1,387 (1,394), open, index kept 1,174 (1,584), taken: a tag deleted 653 (592), a second computer joins 553 (415), delete the tag on the most rows 478 (603), the Graph 442 (446), paste a thousand rows 364 (409), the delete's after 343 (343), a live reload 342 (387). A page, Home and typing in the node many values name are under 250 (1,151, 822 and 5,759 the night before).

### E102 — After a live reload at a million the idle check finds a file apart and renders everything on the main process *(high at a million; fixed 2026-11-30: the check read two moments of the index)*

Found 2026-11-28 by the million's catalogue: the live reload (the catalogue page's heading a word longer, outside Aleph) read the file in the jobs process (the file is past `FOUND_JOB_BYTES`), and the idle check 40 s later said `the idle check found the index and the files apart (library/2026-10.org differs from its render); everything is rendered`: `checkFull` rendered the whole folder on the main process, 13.4 s. The same gesture at 9,847 and 28,397 blocks (four runs today) found nothing apart; `found-reload.test.ts` holds a reload read in the jobs process to a full render equal to the files. At a million the reload came after the catalogue's large writes and the rename catch-up of the node many values name, whose holders fill the Library's months. **To find**: what differed, from the file and a render of the index at that point. **Fix** directions, apart from the cause: the job names every file apart, and the heal renders those files alone, in the jobs process, as a large save does.

**Captured, 2026-11-29** (`1m-ea15b-e102`, main at 52968b04 with a throwaway capture: when the check finds a file apart, the job saves its render and the session saves the file and Aleph's last-written copy). It met E102 again, the same file. The file on disk and the last-written copy are the same bytes, and their blob is the file's record. The job's render differs from them by one line out of 1.4 million: the catalogue page's heading without the word the live reload added outside Aleph. The log in order: the rename's catch-up ended (23:50:34), History packed, the reload read the file by heading in the jobs process (23:51:43, `1 headings and 0 lists written, 1 headings changed outside`), the save after it found `nothing to write` (857 ms, 1 block named, 1 file rendered), and 35 s later the job's check, over its own read-only connection, rendered the heading without the word. So the reload took the file as current and wrote the heading; the main process's writer saw the new text; the check's connection did not. Two causes fit: the reload's write sits in a transaction the main connection hasn't committed (a second connection can't see it), or a write between 23:51:44 and 23:52:19 put the old text back. The second would mean the heal wrote the old heading over the change from outside (LR1). The catalogue works on a copy of the grown folder and deletes it, so what the heal wrote is gone. **Next**: the capture renders the file on the main connection too, beside `db.inTransaction`, at the moment the check reports; a run with it meets E102 or E107 (run 2 of the night met E107 first).

**Found and fixed, 2026-11-30** (`1m-ea15b-e102c`, the capture with the main connection's render). It met E102 again, the same file, the same line. The main connection's render, the file on disk and the last-written copy are the same bytes: the main process had the reload's word, and the heal wrote nothing wrong. Only the job's render lacked it. The cause is the job's two reads: it rendered the files (tens of seconds at a million) and then read the files' records, each in a read of its own. The reload landed between them, moving the heading and the record together: the render from before, the record from after. The session discards a check that a save overtook (`saveGen`), and a reload's landing moves no `saveGen`, so it trusted the answer and rendered the whole folder (13.4 s). The same run caught the tear across a save too (`calendar/2026-09.org`, 36 characters short of a save made during the render), which the session discarded as it should. The render's length is why only a million met it: about a second at 28k. **Fix**: the job's render and records are read in one read transaction (`check-job.ts`); `idle-check.test.ts` lands a reload's write between the two reads, which failed before. What it costs: during a check the index's write-ahead log can't be checkpointed past the job's moment, so it grows with the writes made meanwhile, until the first checkpoint after the check ends. **Run at a million with the fix** (`1m-ea15b-e102fix`, 3ea3144e): the reload's check found nothing apart; the run met E108.

### E103 — The second computer taking a typed word held its main process 8.4 s at a million *(improved 2026-12-02: the role's hand-over holds no process for git, and an open moves no role; the window's own reads after a typed word still hold up to 2.4 s at a million)*

Found 2026-11-28 by the million's catalogue: `taken: a word` held 8,397 ms while its statements took 241 ms; a History bundle of 1.8 GB landed (`.aleph/history/2026-11.bundle`) under the role's scope as the writer changed between the two computers. At 500k the same night (`500k-ea15b-found`): 2,173 ms, where the night before measured 145. In both of today's runs the writer role passes to the second computer inside the gesture (the two sessions, one Mac standing for two, trade it back and forth after the join), which the night before's run never did, and taking it costs what E77 and E78 describe: History's fetch from the other's bundle (git, 39.6 s, off the main process), a 945 MB bundle written, and the Library's months read whole and copied on the main process (84 and 60 MB). No commit of the day touched the role. **To find**: why the role moves there in the catalogue, and the takeover's own holds from a profile.

**Cause, found 2026-12-01** (`docs/plans/e103-role-handover.md`). The role moved during the gesture because the second computer's window opened on the Calendar, whose `get_or_create_today` made today's page, and every write inside a window's call counted as your gesture: the untouched computer pulled the role, the typed word pulled it back. Each hand-over then held both main processes for git. The computer giving the role up wrote its month's bundle with `spawnSync` (`bundle` 8,071 ms at a million) and renamed it in with `renameSync` (285 ms). The one taking it fetched the bundle with `spawnSync` too (39.6 s at 500k). **Correction**: this entry said that fetch ran off the main process. It ran on it: the role's `devices` scope reads 42.9 s at 500k, and `held` reported 2,173 ms only because the probe's reset lands between two synchronous steps of a block ("The probe's own gaps"). The computer taking the role also read and copied every file the last writer named, whole, on its main process: 193 ms of reads and 315 ms of copies at 500k, Library months of 18 to 86 MB. The plan inferred that the first computer's own yield at a million had held it about two minutes; "before" below does not confirm it: its yields held 3.2 and 3.7 s.

**Fixed in part, 2026-12-02** (branch `e103`: f27c2211 the probe, 1b23dc48 History, 12fac2b6 the role in phases, a3a11ba6 the taker's reads, cc6d7d3e gestures). The role passes in phases: the computer giving it up lands its last writes through the saves and the catch-up it runs every day, then seals its files while History commits and writes the month's bundle in a child process, and gives the role up once the version is named, or past two minutes with the version named so far. The computer taking it asks History at once and reads the folder's copy in a child process while the role waits, and reads no file its index records as named. Only a write of yours moves the role (`isGesture`). A read of changed files still in the jobs process at a hand-over is not waited for: the save lands past it and the read's older answer is dropped. In the two-minute cap's case, the tenure can end between the bundle's last check and its rename landing a moment later: a narrow window, accepted (the coordinator's word, 2026-12-01).

Measured with `audit/take.spec.ts`'s two new cases, on folders grown with `--history 100` (at a million `--history 30`: the grow with 100 ran out of node's 4 GB heap, 2026-12-02), each case a note typed in the window of the computer about to take the role. The longest hold of each main process from the note to the taker's "writes the files" line, giving up / taking, before and after; the hand-over's time from the note to that line:

| Blocks | Case | Before, ms | After, ms | Hand-over, s, before / after |
|---|---|---|---|---|
| 28k | to the second | 702 / 1,282 | 32 / 0 | 2.3 / 3.0 |
| 28k | back | 188 / 1,280 | 0 / 0 | 1.9 / 2.2 |
| 56k | to the second | 838 / 2,140 | 0 / 0 | 3.4 / 3.7 |
| 56k | back | 333 / 2,316 | 0 / 0 | 3.1 / 3.2 |
| 100k | to the second | 1,535 / 16,000 | 33 / 0 | 18.0 / 18.1 |
| 100k | back | 599 / 16,351 | 28 / 24 | 17.4 / 19.1 |
| 500k | to the second | 2,214 / 88,554 | 74 / 92 | 91.2 / 89.8 |
| 500k | back | 2,649 / 88,009 | 542 / 1,167 | 91.1 / 91.4 |
| 1M | to the second | 3,187 / 36,564 | 1,405 / 968 | 40.2 / 42.7 |
| 1M | back | 3,723 / 36,922 | 1,291 / 2,394 | 41.1 / 40.2 |

Against the plan's targets: no git runs in the role's `devices` scope at any size after the fix (History's work runs under `history-handover`, `history-read` and `history-commit`); the second computer's open moved the role at every size before and at none after; each main process's heap stayed between 20 and 30 MB, within 10 MB of before; each hand-over took at most 2.5 s more than before, inside the relaxed target of 10 s (one watch poll of 5 s can now come before History's phase). The holds meet 250 ms at 28k, 56k and 100k. At 500k and a million they don't. What holds there now is the window's own reads after the typed note, on both computers, as large before the fix (each run's scopes): `list_calendar_days` 539 to 2,394 ms (1,107 to 2,431 before; E110), the `document` scope 331 to 418 ms, `execute_search_query` 263 to 511 ms, and the first saves around the take (`org-save`, up to 388 ms). The hand-over's own holds, 2.2 to 88 s at 500k and a million, are gone. The hand-over's time is History's work in its child processes, a fetch of 36 s at a million and 88 s at 500k (the 500k folder's bundle held 100 versions, the million's 30): E109. Probe runs `e103-before-<size>` and `e103-after-<size>` (2026-12-01 and 02), each pair on one grown folder; at 100k the first "before" run is the comparison, a second one's join had moved the role there and back already.

The whole take probe at 100k after the fix (`e103-after-100k-all`), against 2026-11-27 (E21): the longest holds were a note 33 ms (21 to 33), a tag off 400 rows 52 (58), a paste 214 (237), the tag deleted 87 (81, 7% more), 1,000 rows trashed 55 (43, 28% more, one run), and a tag off 100 rows 1,451 (49). That last is the reader's save after a take (E75), 1,449 ms on the main process rendering 5 files: the second computer now saves as a reader after having held the role (the new cases run before it), and the build before the fix in the same order holds 1,452 ms (`e103-before-100k-tag`).

### E104 — A relaunch after large writes settles their fields owed in two statements, and the Map's pins in one call *(improved 2026-12-02: 804 ms at a million, 2,579 before, and 249 at 500k; the pins hear none of it)*

Found 2026-11-28 by the million's catalogue: the relaunch held 2,579 ms: part 6's settle of the fields the last session logged (`fields_owed`), after the tag deleted from 45,901 rows, ran `UPDATE block_properties SET source = 'adhoc' … fields_owed` 1,014 ms and its `DELETE` 537 ms; and the first page's inverse relations settled the Map's pins, 45,901 logged notes in 46 chunks (part 15), 706 ms in that one call. **Fix** directions: the owed fields settled a chunk a turn, or during the session after a large write; the pins' settle a chunk a turn.

**Improved 2026-12-02** (`docs/plans/e104-relaunch-fields-owed.md`, branch `e104`: 0bb4192e the pins, 93c21368 the settle by chunks, 067ff6bb and 6df46c52 the turns, b42914c4 and 2d6490c7 the probe). Two halves. The Map's pins hear a field's source only when it turns to or from `trashed`, the one source they read (migration v49): the settle's 144,722 rows turned from `tag` to `adhoc` log nothing for them, and the first page's 706 ms is gone. And an open that owes more than a turn (1,000 logged nodes, or a logged tag) settles them before it serves, a chunk a turn on the main process, each in its own transaction, the window showing its opening card meanwhile (`open-settle.ts`); the first turn runs inside the open, and the open after the last turn runs a task later. `open-settle.test.ts` holds the turns, `kept-index.test.ts` the index they leave, `fields-owed.test.ts`'s walk the settle in chunks of one to three nodes.

Measured with `audit/relaunch.spec.ts` (`e104-<size>`, a scratch build with the model set aside, folders grown from `~/.aleph-budgets/small`), the launch after the largest tag is deleted. The hold is the main process's longest; a frame is 16 ms, a wait feels slow from about 100 ms. "Before" is the last measure of the same launch (EA15b).

| Blocks | Hold, before → after, ms | Target | Quiet launches, ms | Owed: nodes, turns | The turns, ms (longest turn) | Pins, ms | Heap, MB |
|---|---|---|---|---|---|---|---|
| 28k | 218 → 159 | 250 | 163 to 168 | 1,276, 2 | 38 in their statements | 0 | 43.2 to 43.4 |
| 56k | 275 → 195 | 200 | 166 to 172 | 2,551, 3 | 75 in their statements (a turn 50 in the profile) | 0 | 71.1 to 71.6 |
| 100k | 327 → 213 | 200 | 169 to 174 | 4,676, 5 | 144 in their statements (a turn 59 in the profile) | 0 | 117.4 to 118.4 |
| 500k | 1,174 → 249 | 250 | 178 to 212 | 22,951, 23 | 1,632 (82) | 0.2 | 15.3 |
| 1M | 2,579 → 804 | 250 | 192 to 507 | 45,901, 46 | 4,814 (271) | 0.2 | 15.3 to 15.4 |

Every quiet launch wrote no row and read no large table whole; the launch after the delete read none whole either. At 28k, before the open after the last turn was given a task of its own, the hold was 225 and 228 ms in two runs; the plan's 28k target of 200 was restated to 250, since the quiet open holds about 170 there and the first turn runs inside it. At 28k to 100k the turns print their line before the probe hears the app, so their nodes and turns are read from the open's statements, with no longest turn.

**What it leaves.**
- At 100k the hold is 213 against 200: the quiet open (about 170) and the first turn inside it.
- At a million the hold is 804. It is the window's first reads after the open, which meet a cold cache after the turns' writes: `list_calendar_days` 324 ms (E110) and `list_file_nodes` 264 ms (E106). A warm quiet launch reads them in 78 and 25 ms. The first quiet launch, cold too, held 507 with 255 and 186.
- A turn at a million takes about 105 ms. The plan estimated 40. In each turn, the `COMMIT` takes about 26 ms, the `DELETE` of rows with no value about 28 ms (reading every logged node's rows, deleting none), and the source update about 33 ms. The longest, 271 ms, is the first, cold, inside the open. At 500k the longest is 82.
- The opening card shows while the turns run: about 1.6 s at 500k and 4.8 s at a million. The plan estimated 1 and 2 s. Before E104 no window appeared for 2.6 s at a million. Now the window appears at once with the card, and the workspace serves about 5 s later.

### E105 — The Graph at a million sends 122 MB to the window as it opens *(improved 2026-12-02: the answer counted by its bytes, a run's saves a batch at a time and one statement a batch; 500k and a million not measured since)*

Found 2026-11-28: `open_graph` answers with 122 MB at a million (its call 19 ms), and the Graph held the main process 869 ms, `save_graph_places` 12 calls 913 ms beside it. **To find**: which of the two holds; the answer's size by EA14's design is to read again.

**Found and improved, 2026-12-02** (`docs/plans/e105-e106-graph-send-and-file-nodes.md`). Three causes, each fixed:

- **The 122 MB was the audit's own count.** `size()` counted an answer as its JSON text, and JSON writes a byte array at about 11 characters a byte. The million's answer is 53 chunks (15 of nodes of 262,144 bytes, 38 of edges of 196,608): 11.4 MB sent as bytes, counted as 125 M characters. Writing that text took about half a second, twice a call, on the main process, inside the gesture. Production never ran it. The audit now counts a typed array or a buffer by its bytes (`electron/main/audit-size.ts`). Records made before this change count binary by its JSON text, so their `bytesOut` for typed arrays is about 11 times the bytes.
- **The window sent a run's batches all at once.** At a million, 12 calls of 20,000 places queued together on the main process, which answered nothing else between them. They now go up one at a time, each after the answer to the one before, in one line per window that a drop's save joins too (`placesSaver`, `src/lib/graph-saves.ts`).
- **A batch ran a statement a place**: 230,929 at a million. A batch is now written in one `json_each` upsert, the one a drop's settle uses (`writeLayoutRows`, `services/graph-place-saves.ts`). `graph-kept.test.ts` holds a run of 100 places to the statements of one of 2,000 (106 and 2,006 before).

The budgets' run of 2026-12-02, on the three commits, `the Graph`:

| | 9,847 blocks | 28,397 blocks, before | after |
|---|---|---|---|
| Statements | 77 | ceiling 6,755 | 209 |
| Files written, bytes | 0 | 64, 366,199 | 64, 366,199 |
| The main process's longest hold | 13 ms | 51 ms (the ledger's 25k) | 14 ms |
| `open_graph`'s answer | | | 655,964 bytes |
| `save_graph_places` | | | 1 call, 10.5 ms |

**What stays open**: a million is not measured since. The first 500k probe of 2026-12-02 failed 1.4 min in, the window closed with no cause in its log, as in E84's run. A second run the same evening (the relaunch probe, `wc-500k`, with the app logging each quit, signal and closing window) ran 9 minutes and closed no window but its own quits. It read the kept-index open at 477 to 564 ms felt over five runs, the main process held 186 to 228 ms. The Graph's own rows were not in that probe, so the hold at 500k, the longest `save_graph_places` call and the plan's rule on the batch's size wait for the catalogue's run at 500k and a million.

### E106 — `list_file_nodes` reads every file link, 541 ms at a million *(improved 2026-12-02: the list reads a kept table; 500k and a million not measured since)*

Found 2026-11-28: a second computer's join ran `SELECT b.id, b.content FROM block_links l JOIN blocks b ON b.id = l.source_id WHERE l.kind = 'file' …` once, 541 ms (68 ms at the relaunch, the pages warm). **To find** its plan at a million.

**Its plan, 2026-11-29**: the best it can be. `idx_block_links_kind` (v14) finds the sole file links, covering; each row's block is then read by its id, and the trash by its own index. The index has no `sqlite_stat1`, so the plan is the same at every size; asked on evalspace's index (9,890 blocks, 74 file nodes). The cost is the count: the grow multiplies the 74 file nodes to about 7,500 at a million, each a block read by id from pages not yet in memory, and their `content` read whole for the label. The window reads the list at its start and again after each change to file links, clippings or link nodes (`FileNodesContext`, after `REFRESH_MS`): 68 ms warm each time at a million. **Fix** directions: the list kept in the main process as the change sets come (as `holders-kept.ts` keeps holders), or read in the read thread; the first read at a join is then off the main process. The grown million holds 7,236 file nodes (counted in its files, 2026-11-29).

**Improved, 2026-12-02** (`docs/plans/e105-e106-graph-send-and-file-nodes.md`, migration v50). The file nodes are kept in `file_nodes`: a row for each block whose whole text is one file link and whose kind is null, its path and its label unescaped, kept by three triggers on `blocks` that a load rests and `fillLinks` fills. `list_file_nodes` is one statement on the table, the trash left out, and reads no block row (`file-nodes.test.ts`). The budgets' run of 2026-12-02, against the run of 2026-11-28:

| `list_file_nodes` | 9,847 blocks | 28,397 blocks, before | after |
|---|---|---|---|
| The call, `open, index kept` | 0.11 ms | 0.57 ms | 0.10 ms |
| The statement | 0.06 ms | | 0.07 ms |
| File nodes, answer's bytes | 69, 9,251 | 207, 27,751 | 207, 27,751 |

The statements of `open, index kept` stay at 1,221 and 1,259, and `open, index built`'s fall by 12 and 9. **What stays open**: the read at 500k and a million, cold, and the upgrade's fill at a million (the plan's line is 2 s). The probes wait for the window's close at 500k found on 2026-12-02 (E105).

### E107 — A rename's catch-up at a million can run the main process out of memory *(improved 2026-12-01, 2026-12-02 and 2026-12-03: no quit at a million; a large month lands at most four times, from its parts, a chunk at a time; heap peak 1,823 MiB, from 2,564)*

Found 2026-11-30 by the million's catalogue (`1m-ea15b-e102b`, main at cf3e0f99): 28 minutes in, during the catch-up of the rename of the node many values name, the app quit with SIGABRT; the crash report's faulting thread is a `WorkerThread` of the main process, in `node::OOMErrorHandler`. The main thread and its worker threads share one V8 heap cage of 4,192 MB (EA15a). The catch-up's last line: `rendered 108 of its holders in 173 ms (2 files ahead, 280.8 M characters)`, the rendered text held in the writer until its landing (`unsaved`). Landings came steadily, one every 1.4 s. The run before it on the same grown folder (`1m-ea15b-e102`) reached the same 280.8 M characters ahead and lived, as did the night of 2026-11-28's: one run in three, at the edge. **To find**: what the main process holds at that point (the files ahead as strings, the copies a landing stages, the save thread's share), from a heap snapshot or `process.memoryUsage()` at each step. **Fix** directions: the steps stop rendering ahead past a size in characters, landing first; a file ahead held as its parts once; the landing's render staged in the jobs process, as a large save is.

**Measured, 2026-11-30** (`1m-e107mem`, main at 9dc4cd35, a scratch build
logging `process.memoryUsage()` at each of the catch-up's 529 steps, never
committed): this run lived. The catch-up took 2 min 8 s (17:16:31 to
17:18:39). The main thread's heap rose from 91 MB to a peak of 2,976 MB of
3,046 MB allocated, 71% of the 4,192 MB cage the worker threads share, and
swung between about 1.4 and 3.0 GB from step to step; rss peaked at 3,372 MB.
Through the whole climb one file was ahead, of 118 to 163 M characters (one
Library month at a million), so the text held ahead is at most about 330 MB
even as two-byte strings: some 2.5 GB at the peak is what a step allocates
around it, and it scales with that one file's size. External memory and
array buffers stayed under 175 MB. Lead: each step renders the whole month
again for the 60 or so holders it changes. To confirm in the plan. **Fix**
direction, the design from scratch: a step renders only the headings whose
holders it changes, the file ahead held cut by heading (part 1b's
`HeldFile`), so a step's memory follows its holders and stays flat whatever
the month's size. The other two directions above hold memory down without
removing the whole-file render, and are dropped.

**Improved 2026-12-01** (`docs/plans/e107-catch-up-memory.md`, merged as 11ecd983: a step renders the pages its holders sit in, a month is joined once at its landing, one large month is held at a time, and a step stops before its pages pass 4 M characters). Measured with the rename probe's heap sampler (MiB, peak used):

| Blocks | Before | After | Gate |
|---|---|---|---|
| 100k | 596 | 318 | rise 269 or less (restated) |
| 500k | not measured | 1,561 | 1,180 or less |
| 1M | 2,818, app quit | 2,685, no quit, catch-up done in 56.5 s | 1,500 or less |

What the plan got wrong: the ids copy it expected to free the text's memory did nothing in the app (V8 already copies a Map's keys), and the cause is held months and page-sized steps as well as per-step whole-month renders. What remains: a month of 164 M characters lands about once a second (the cadence chosen 2026-11-20), and each landing joins the whole month, copies it to the save thread and builds a new cut; 23 landings of October keep the heap near 2.7 GB. Directions that touch that cadence (a month's text held as its parts once, or its file written from its parts, or fewer landings of a large month) wait for his word. The heap ceilings should also count every large month a catch-up holds, the save thread's copy and each landing's join.

**His answer, 2026-12-02: B** (`docs/plans/e107-catch-up-memory.md`): a very large month lands when its steps finish or when 64 MB of its pages wait, not about once a second, and the from-scratch writing of a month from its parts is a piece of its own. Both are filed in the backlog; E107 stays open until the landing change is measured at 100k, 500k and a million.

**The landing, 2026-12-02** (`docs/plans/e107-large-month-landing.md`, branch `e107-landing`): a large month lands at the end of its holders' steps or once its pages ahead pass 64 Mi characters, the small files land before a large month's first step, and a save nothing waits for leaves the month ahead. Measured with the rename probe, one size at a time, before (2026-12-01) and after:

| Blocks | Heap peak, MiB | Each large month's writes | Bytes landed | First step to last landing | Longest wait for a landing |
|---|---|---|---|---|---|
| 100k | 318 → 275 (rise 253; gate: rise 269) | October 2 → 1, November 1 → 1 | 54.5 → 38.8 MiB | 2.8 → 2.9 s | 1.07 → 1.00 s |
| 500k | 1,561 → 1,297 (gate 1,180) | September 2 → 1, October 6 → 2, November 4 → 1 | 801.3 → 264.9 MiB | 17.4 → 16.0 s | 1.36 → 5.76 s |
| 1M | 2,685 → 2,688 (gate 1,500) | March 1 → 1, September 4 → 1, October 23 → 4, November 9 → 2, December 1 (not counted before) | 5,056.5 → 983.9 MiB | 56.5 → 38.6 s | 1.88 → 9.46 s |

At a million the landings fell from 39 to 11, and the edit's end to the last landing from 57.6 to 39.7 s; each of October's and November's landings holds the main process 155 to 253 ms. The heap peak did not move. It came 19.9 s after the first step, in October's second landing by its pages (`peakAfterLanding` 4.7 s after the landing before it): the series climbs from about 1,100 to 2,338 MiB over the 5 s of steps between the two landings, gains 350 MiB in the landing's join, and falls to 1,127 MiB once the collector runs. At 500k the peak came likewise in the last landing, 1,142 to 1,297 MiB. So the step garbage V8 lets build between landings sets the peak, and fewer landings leave it as it was. October was written four times, one more than its end and its 64 Mi bound allow (the probe's expectation failed): its 245 steps rendered 739 M characters for a month of 163, since a page that places many holders (item 01a2342b-a6d2) is rendered again in each step whose holders it places, and after a landing those pages count again towards the bound. E107 stays open; the next piece is 01a23437-3ef3, a month written from its parts.

**A month landed from its parts, 2026-12-03** (macedotavares/aleph-backlog#1304, the finish-line run's abort below). The crash report's faulting thread was a worker of the main process reading a message the main thread sent it (`MessagePort::OnMessage`, `ValueDeserializer::ReadValue`, then V8's `OOMErrorHandler`): the save thread, handed a landing's month whole. Each landing of a large month made whole copies of it in the heap cage the main thread and its workers share: the writer joined the month's text and its pages into a new string (2 bytes a character, its cut beside it), the save thread took that string in one message and made its own copy to encode, and History kept the text of every month the catch-up landed until the catch-up's end. Now a landing takes the month as its parts, never joined: the spans of the text the writer holds between the pages, and the pages (`HeldFile.taken`, `org-sync/text-parts.ts`). The save thread writes the month's file and Aleph's copy from them a chunk at a time, 1 Mi characters at most, each chunk sent once the one before is written, and hashes the blob id from the file written (`SaveBytes.writeParts`, `parts-file.ts`); a save that lands at once writes them the same way on the main process (`writePartsSync`). History takes the landed months from Aleph's copies once the catch-up ends, as it takes a large save's, and git hashes each copy where it lies, scanned in the jobs process (`catchUp`, `LastWritten.fileOf`): no heap holds a month for it. A landing holds a chunk of a month at once, at every size.

Measured with the rename probe, one run each on this Mac (another session's work beside it), before (main at 3a04011f), after the landing from parts (823048e3) and after History's version from the copies (8fdd7250). The million is grown from the finish-line run's source, as that run's was (1,002,272 blocks, 112,968 holders, October 164.8 MiB, November 116.2 MiB); the 500k from the current evalspace (500,719 blocks, 6,512 holders, November 42.9 MiB). The probe's MB are MiB.

| Blocks | Heap peak, MiB | Heap after the last landing, highest, MiB | Steps over 50 ms (slowest) | Landings on the main process | First step to last landing |
|---|---|---|---|---|---|
| A million | 2,564 → 1,783 → 1,823 | 1,613 → 815 → 652 | 125 (342 ms) → 18 (192 ms) → 18 (217 ms) | 17 to 342 ms → 12 to 93 ms → 13 to 61 ms | 42.1 → 41.0 → 41.6 s |
| 500k | 363 → 449 → 315 | 204 → 449 → 315 | 5 (83 ms) → 4 (79 ms) → 4 (82 ms) | 27 to 39 ms → 22 to 28 ms → 17 to 25 ms | 2.3 → 2.5 → 2.5 s |

At a million the peak fell by 741 to 781 MiB, and the main process's heap once the catch-up and its version were done by 692: 785.4 MiB before, 813.4 after the first change (History reading the landed months back from Aleph's copies), 93.2 after the second. A landing holds the main process 13 to 61 ms; before, 17 to 342. Its flight lasts longer: the thread takes October a chunk a message, and the longest wait from a rendered step to its landing rose from 883 to 1,872 ms, the catch-up's whole time staying 41 to 42 s. At 500k the first change alone raised the peak, from 363 to 449 MiB, in History's read of the copies 100 ms after the last landing; with the second it is 315.

What stays. The peak at a million now comes between two of October's landings, in the steps: their garbage, as before (on 2026-12-02 the series climbed to 2,338 MiB between two landings), and the month the writer holds for them, its text and cut with the pages rendered since beside it. A landing no longer joins them, so the pages it took stay beside the text, up to about twice the month's text by the end of its holders. Before, each landing's join brought it back to the month's size once, with a whole copy made to do it. That memory follows the largest month's size, so the workspace's: a month held as its pages alone, each a string of its own, is the design that bounds it, and it is the next piece of E107. A write that reaches a held month renders it whole, joined once, as before.

### E108 — With E102's fix, the main process sends a graph change every 6 s after gestures at a million *(closed 2026-11-30: the run's build kept the search model; the harness now refuses one)*

Found 2026-11-30 by the first million run with E102's fix (`1m-ea15b-e102fix`, 3ea3144e): 20 of the 27 `<gesture>, after` steps ran to the harness's 300 s cap (none in the three runs before), and the run took 2.5 h where they took 57 min. In each, the main process sent `aleph:graph-changed` about once per watch poll (52 sends of about 200 bytes in `Enter, a new row, after`; none in `1m-ea15b-e102c`), and the window answered each with a `made_under` read (400 calls in the run; 12 to 14 in each run before). The only code between the two builds is E102's fix, which holds the check job's read open for its whole render; one run, so not yet proof. Ruled out: a checkpoint that blocks writers (both are PASSIVE); `made_under` failing (it follows the sends). **To find**: what each send names and which write makes it, at a million (or at 28k, if it shows there); then whether a long reader elsewhere (the read thread, the semantic index) makes it too.

**Found, 2026-11-30** (from the four runs' results, with no new run). The run's build held the search model, so the semantic index made its first build of a million blocks through the whole catalogue: 23,681 s of its process's CPU in the run, about 2.8 cores in every `<gesture>, after` step. Each of the three runs before spent 0 s there: their builds had the model moved out. Each of the index's passes ends with a change set naming `meaning` and the Related page on screen (`sendMeaning`, 203 bytes), and every send in the 20 steps is that size: 52 in the first (about 6 s apart), 14 to 17 in each of the others (about 20 s apart). The window answers a change set naming any global by forgetting what a row made under a block takes and reading the latest 16 again (`forgetMadeUnder`, `src/lib/child-tags.ts`): one `made_under` call a send, one to one in every step. No step found 1.5 s of quiet, so each ran to its cap. How the model stayed in: each night's script moved `Contents/Resources/models` out of its fresh build to one folder, `models-out`, its errors hidden. The first move made the folder, the second put the model inside it, and the fourth, run 4's own build, found `models-out/models` there and failed (`Directory not empty`, reproduced in a scratch folder). E102's fix is clear of it: no send in the 20 steps is of another size, and the main process's own work in them (the watch poll, History's commit, two idle checks) is the work of the runs before. The night of 2026-11-28 (`1m-nosnap`) ran a build with the model: about 20,000 s of the index's CPU while the harness waited for it, and settles of 28 s once it was done. Run 4's gesture times don't compare with the other runs': the index shared the CPU with them. **Fixed in the harness**: with `AUDIT_INDEX_MINUTES=0` it refuses a build that holds the model, as `pnpm test:budgets` did (`audit/model.ts`, `docs/testing.md`). **Seen beside it**, small and left as is: `forgetMadeUnder` forgets on `meaning`, `days` and `clippings`, and none of the three changes what a row made under a block takes. Each costs one `made_under` read of up to 16 ids, about 0.2 ms on the main process; while the semantic index builds, one a pass.

### E109 — Each hand-over writes the month's History bundle whole and the taker reads it whole *(high at 500k and a million, two computers; off the main process since E103)*

Found 2026-12-01 by E103's plan, measured 2026-12-01/02 by the take probe's role cases. Each time the role passes, the computer giving it up writes the month's bundle again, every version of the month (`git bundle create`), and the one taking it fetches all of it (`git fetch`). At a million: a 1.9 GB bundle written in 8 s (the night of 2026-11-28); with 30 versions, a 1.4 GB bundle written in 3.3 to 5.2 s and fetched in 36 s. At 500k, 967 MB fetched in 39.6 s, and with 100 versions 88 s. iCloud uploads the whole month again at each hand-over. Since E103 both run in child processes, so no window waits, but the files follow the new writer only once the fetch ends: 40 s at a million, 90 s at 500k. **Fix** direction: a bundle a write, holding only what no bundle in the folder holds, so a hand-over writes and reads the versions since the last one.

### E110 — After a note typed on a day, both computers read the Calendar's 27,757 days again *(improved 2026-12-02: no window reads the days after a note, at any size; the main process keeps the list and the first read runs on the search thread)*

Found 2026-12-02 in E103's runs: after a note typed on a day, `list_calendar_days` held the main process 539 to 2,394 ms per run at 500k and a million, on both computers (1,107 to 2,431 ms before E103). One read of the list costs 57 to 215 ms of SQL at a million with the pages in memory, 255 to 420 ms without, and E103's History work came just before each read, so each one was cold.

**Cause** (`docs/plans/calendar-days-list.md`). `set_block_note` writes the day's own `blocks` row, so the change set names the day in `blocks`. EA15b part 19 had stopped a write under a day from reading the days again, and kept the day's own row as a trigger: `useShowDays` registered every shown day as a block shown by its own row, and `landingFor` notified `days` for any change set naming one. Both hooks that read the list (`useCalendarDays` and `useDayYearCss`, in every window) then read the whole list 400 ms later, and the second computer did the same when it took the note. A write to a day's row, and a row that links to the day alone, did the same.

**Fix, in three commits** (branch `calendar-days`):
- `2bca7b06`: the days come by their own global alone. `ShownEntries.own` and `useShowDays` go. The drain names `days` for a list of the Calendar, a year or a month changing, and for a day's heading changing its date (the new raw kind `dayText`, only an edit outside Aleph makes it). `sameDays` compares the year too, so a month moved to another year outside Aleph shows its new year in the links to its days.
- `9735156b`: the main process keeps the days (`services/days-kept.ts`): the years in the Calendar's order, each with its days. The first read runs on the search thread; after it, each change set names the years to read again (`daysIn`, at most 366 days a year). `list_calendar_days` answers from the kept list, and the past versions, the phone's snapshot and the tests keep the whole read.
- the documents' commit: this entry, the plan's Built section and `docs/engine.md`.

**Measured** with the take probe's `note`, `role-there` and `role-back` cases (`days-after-<size>`, a scratch build with the model set aside, folders grown from `~/.aleph-budgets/small` with no History). In every case, on both computers, at every size, no `ipc:list_calendar_days` scope and no `list_calendar_days` call:

| Blocks | Days | Before: reads after a note | After: reads after a note | Longest main-process hold in the three cases, either computer (ms) | Probe time, with the grow |
|---|---|---|---|---|---|
| 28k | 771 | read on both computers | 0 | 49 | 8.4 min |
| 56k | about 1,540 | same | 0 | 49 | 9.2 min |
| 100k | about 2,750 | same | 0 | 41 | 9.7 min |
| 500k | 13,878 (counted) | 539 to 2,394 ms per run | 0 | 95 (the note, on the computer that typed it) | 12.8 min |
| A million | 27,756 (counted) | same | 0 | 152 (the note, on the computer that typed it) | 22.9 min |

The relaunch probe at a million (`days-relaunch-1m`, quiet launches, 9.1 min), where the first read of a session runs on the search thread:

| Launch | `list_calendar_days` calls | Wall time of the call, with the wait for the thread | `bytesOut` | Window long tasks | Main heap, live |
|---|---|---|---|---|---|
| First (cold index), 2 calls | 324 ms in all | about 162 each | 12.2 MB in all | not read | not read |
| Quiet | 1 | 126 ms | 6.1 MB | 0 | 22.5 MB |
| Quiet again | 1 | 126 ms | 6.1 MB | 0 | 22.5 MB |

E104's relaunch read the list in 255 and 324 ms on the main process; the same call now takes 126 ms of wall time and holds none of its SQL on the main process. The main heap is 22.5 MB, 7.1 MB over E104's 15.4. The plan's target for the main process's own time at `ipc:list_calendar_days` (20 ms at a million) cannot be read from the audit's scope: that scope spans the wait for the thread (128 ms), since the handler is asynchronous. The main-process profile of the two quiet launches puts `calendarDays` and `daysOfYears` at 0.8 and 0.7 ms of JavaScript. The two copies of the list (the thread's message in, the answer to the window out) are native work the profile does not split; the plan's bench measured them at 6 to 13 and 4 to 8 ms for 27,757 days. So the 20 ms target is likely met and is not measured as one number. The 5 and 10 ms targets for 28k to 500k have no probe that reads the days again: a read happens only at a window's open or a day's making, and no case here makes one.

**Budgets**: `pnpm test:budgets` ran on the scratch build (25.6 and 25.8 min for the small and the grown workspace, 51.4 min in all, 2026-12-02) and exited 1 with 10 failures. None names the Calendar's days: `list_calendar_days` is called twice at `open, index built` and once at `open, index kept`, as before, and in no other gesture. The same gestures on a build of the commit before this work (main at 9e0857ab) show the failures that are not the days': `redo` renders 1,047 at the grown size against a ceiling of 965, the same count on main; the tag-extends walk in `delete the tag on the most rows` and `undo the tag deleted` reads `blocks` whole (4 failures), on main too; `undo the tag deleted` writes 10 files against 9 (163 and 164 files listed on the two builds). Two gestures could not be set against main: `the end of a node many values name` (calls 89 and trips 75 against ceilings of 64 and 56, 2 failures) and `open, index kept` at the grown size (1,259 statements against a ceiling of 1,197; the small size reads 1,221 here and 1,222 on main). Main's run did not reach them: someone quit the app by its bundle id four times during its two attempts, which closes every Aleph on the Mac, scratch builds included. No count of any days gesture rose. Counts under their ceilings are the run's notes (`audit/results`, `budget-small.json`, `budget-grown.json`), for the main session's next `--set`.

**Other holds still in those windows** (each run's scopes over 100 ms; a scope's time is its wall time, and the longest hold is the number above):
- `ipc:execute_search_query`: 401 to 421 ms at 500k, 842 to 2,441 ms at a million, once in each case (`execute_search_query` was 263 to 511 ms in E103's runs). It has no entry of its own yet: it is the main session's to file.
- `history-read` on the taking side: 180 to 327 ms at 28k to 100k, 1,057 ms at 500k, 2,012 to 2,147 ms at a million; `history-handover` on the giving side: 118 ms at 500k, 209 to 211 ms at a million (E109's work, in child processes).
- `snapshot` on the taking side: 538 to 949 ms at 28k, 990 to 1,749 ms at 56k, 2,019 to 3,554 ms at 100k, 107 ms at a million (the phone's snapshot, off the longest hold: 0 ms there).
- `watch-poll`: 101 to 668 ms in all over 6 to 62 polls, no single hold.
- The `document` scope and `org-save` did not pass 100 ms in these runs.

**What it leaves.**
- The year stylesheet's own cost in the window (`lib/day-years.ts` writes one selector for each of about 27,000 days at a million) was not seen as a long task: the quiet launches show none (0 ms).
- `execute_search_query` above holds up to 2.4 s at a million in the role cases.

### E111 — At a million, a typed word's first change on screen comes 572 to 664 ms after its key *(open; filed on #172, 2026-12-04)*

Found 2026-12-04 by the finish-line run (`1m-finish-2`, main at 9e2c4ac9). "Type a word" answers 572 ms after its key and "type a word in a node many values name" 664 ms, against the 250 ms bound. The main process held 35 and 41 ms. The report's one large call in each is `execute_search_query` (2 calls, 859 ms and 1,302 ms), the call #172 holds. With `suggestd` paused, "type a word" answered 273 ms after its key and its felt time was 2,981 ms (625 ms in the full run). Comment on #172 with these numbers; no new item.

### E112 — Tag a row, undo and redo hold the main process 1.2 to 1.4 s at a million *(open; macedotavares/aleph-backlog#1315)*

Found 2026-12-04 by the finish-line run. Holds of 1,382, 1,249 and 1,232 ms, with answers at 80, 29 and 26 ms. The hold is one save (`org-save`, 1,367 and 1,232 ms): the read of `placements` for the changed blocks (308 to 311 runs, 355 to 396 ms), the walk up from each block (40 to 43 runs, 336 to 341 ms), the month's created children (122 ms) and the trash check (313 runs, 117 ms). The same gestures hold 63 to 86 ms at 9,847 and 28,397 blocks.

### E113 — A paste of 1,000 rows holds the main process 865 ms at a million and reads 821 MB of live heap *(open; #1316)*

Found 2026-12-04. The answer is 5 ms, the last change 4,079 ms, the hold 865 ms (153 ms in the later work). `labels-catch-up` ran 451 times for 12,293 ms over the gesture. The heap is the highest of the run, 80% of the 1,024 MB line.

### E114 — A live reload and a phone capture hold the main process 1,040 and 347 ms at a million *(open; #1317)*

Found 2026-12-04. The live reload's `watch-reload` scope took 988 ms; the phone capture's `captures-poll` and `captures` 345 and 271 ms. Both settle in 46 and 31 ms in their later work.

### E115 — The tag on the most rows deleted at a million: 151 s felt, a hold of 976 ms *(open; comment on #1234)*

Found 2026-12-04. The first change comes 4 ms after the key. The hold is 976 ms (499 ms in its later work). `delete_tag` took 148,440 ms, of which the `document` scope 120,451 ms over 5,427 runs (45,134 reads of one bucket's snapshot, 21,686 ms), 45,901 deletes from `placements` 75,510 ms, and 2,296 reads of `block_links` 12,164 ms. #1234 names the felt time at 500k; its comment holds the million's numbers.

### E116 — A second computer's takes at a million answer 3.7 s, 512 s and 2.7 s after their key, and its join takes 9.1 minutes *(open; #1318)*

Found 2026-12-04. The takes of a typed word, of the tag deleted and of its undo: answers 3,717, 512,281 and 2,658 ms, holds 155, 2,278 and 260 ms. The join took 543,561 ms: the folder's History came in over 4.5 minutes, the document joined in 37 s, the jobs process built the index in 235.5 s.

### E117 — The Graph takes 60.7 s to settle at a million, and a dragged node 51.2 s *(open; #1319)*

Found 2026-12-04. Both pass their bounds (answers 26 and 24 ms, holds 62 and 87 ms). The main process worked 350 ms and 77 ms; the window had 31 long tasks (3,138 ms) and 56 long frames (4,765 ms) in the Graph's step. The layout runs in the window (EA14d; E27).

### E118 — Row gestures and views reach their last change 0.2 to 3.3 s after the key at a million *(open; #1320)*

Found 2026-12-04. Every row gesture answers within 81 ms; the last change on screen comes at 187 to 3,261 ms (Cmd+Opt+→ 37,729 renders), the views' at 165 to 866 ms. The busy times run 2.0 to 4.0 s. With `suggestd` paused: Notebook 391 ms (399), Tab 540 (1,262), the tick 859 (1,033); so contention explains part of it. Overlaps #43.

### E119 — The Cancel step timed out in the full run at a million and passed alone *(open; #1321)*

Found 2026-12-04. `locator.click: Timeout 30000ms exceeded` in the full run at 00:59:35; alone, 3,451 ms felt, the main process held 41 ms. The log does not name the click. Cancel's budget (#1228) cannot be set from the two small workspaces.

### E120 — The first open of a million with its History logs "a version was not kept: spawnSync git ENOBUFS" *(open; #1322)*

Found 2026-12-04 in every run of the night (pass 1 at 00:03:49, the probes at 01:10:32 and 01:24:53): a synchronous `git` call overflowing its output buffer drops the version the first open makes. Whether the next save makes it is not shown by the log.

### E121 — A computer that seeded apart joins again in one pass over every bucket, and the open's wait reads the folder each second *(measured 2026-12-07 at 100k and a million: misses at a million, the landing's hold of 1,113 ms and the first computer's take's hold of 349 ms; #1368)*

Added 2026-12-06 with #1378 ([plan](plans/seeded-apart-rejoin.md)). The rejoin (`document/rejoin.ts`) builds the joined document in the jobs process: the base's packs and the other devices' logs read into a second store, then one pass over all 4,096 buckets, each forked at the seed's frontiers, its own changes merged three ways into the joined one, and the differing names collected. Its landing in the index is in proportion to what differs from the old document, a part a step through the take line, as any large take. The poll adds reads while a computer waits or is apart: the wait for the base reads `baseState` and the device files once a second for at most two minutes (`base-wait.ts`), and the session's `rejoinDue` reads `baseState` once a role tick (0.41 ms measured on the live folder, 2026-12-06). Neither the rejoin at 100k and a million blocks nor its landing is measured yet: #1368 measures them.

Measured 2026-12-07 (main at 734c39f0, `audit/seed-and-rejoin.spec.ts`, labels `dv-100k` and `dv-1m`, the runner of [the plan](plans/save-path-timings.md), 10:05 to 10:35, the scratch build's model set aside, folders grown with `pnpm grow-workspace` and no History). The user's Aleph stayed open beside it. Past a fifth of a core in the 10 s samples: WindowServer (43 samples, at most 47%), a Dia browser and its renderer (21 samples, at most 115%), Dropbox (12 samples, at most 82%), Microsoft Defender (6 samples, at most 28%) and Spotlight's import (2 samples, at most 61%). Free and inactive memory fell to 2.5 GB at its lowest, during the million's first open.

| | 100k | a million |
|---|---|---|
| Blocks, as the probe counts them | 102,597 | 1,002,272 |
| The base came back by | the probe | the probe |
| From the base whole to the import's end, ms (jobs process) | 8,603 | 59,837 |
| The landing, ms; names written | 685; 1,037 | 2,013; 1,037 |
| The second computer's longest hold during the import; during the landing; holds past 250 ms | 35; 221; 0 | 57; 1,113; 1 |
| The jobs process's peak resident memory, MB | 411 | 719 |
| The second computer's main and window heaps held alive after, MB | 19.6 and 17.4 | 25.2 and 37.2 |
| The first computer's take of the rows written again: ms; longest hold | 1; 0 | 13,549; 349 |
| `baseState()` once: median and longest, ms | 0.37 and 1.86 | 0.34 and 0.65 |

- From the base whole to the landing, 30 minutes at most at a million: pass, 9.3 s at 100k and 61.9 s at a million.
- A hold of 250 ms or less on either main process, at 100k: pass, the longest 221 ms, in the landing.
- The same at a million: miss, twice. The landing held the second computer's main process 1,113 ms in one tick. Its take ticks ran 24 scopes over 2,001 ms, and inserting the 1,000 rows' placements took 906 ms of statements (about 0.9 ms a row) and their blocks 308 ms: the tick is not cut by time at this size.
- The first computer's take of the rows written again held its main process 349 ms, with the take in ticks at 605 ms (101 blocks). No record splits that take from the reload of the large file the second computer had just written (164 M characters), so which of the two held 349 ms is not shown.
- Memory: pass. The heaps held alive stay under 40 MB after the rejoin, the jobs process peaks at 719 MB, and no process quit.
- The poll: `baseState()` reads in under 2 ms at both sizes, a count of files that does not grow with blocks.
- Since #1390 (2026-12-07, [plan](plans/seeding-rejoin-follow-ups.md)) a lineage's `seededAt` marks its seed's start: the probe reads each seed's end from the line `[document] seeded its document: <n> buckets`.
- Since #1392 the wait's poll also lists the other devices' logs past a whole base, and asks for a base or a log kept online only at most once a minute a file (`askAway`). The work added per poll is a listing of the logs' months, which does not grow with blocks; the devices probe's re-run at 10k and 100k ran on 2026-12-07 (main at 883ffb80, labels `dv-10k` and `dv-100k`, the scratch build's model set aside, the Mac quiet, 19:08 to 19:12) and held every figure of E121 and E122 at 100k within a few percent: the first open 19,700 ms (19,616 before), the seed 15,543 ms (15,479), the base 89 ms (83), a new computer's join 28,181 ms busy with the main process held 110 ms (28,551 and 113), the seed apart 15,570 ms with a longest hold of 29 ms (15,513 and 30). The rejoin took 8.5 s to import and 0.69 s to land (a longest hold of 220 ms), wrote 1,037 names and left no operation pending. `baseState` took 0.38 ms at the median at 100k. The writes while apart still hold 1,066 ms (E122's miss, #1415). Both sizes ended with the computers converged. The million was not re-run.

### E122 — A computer's first document at scale: its seed, the base it writes, and a new computer's join *(measured 2026-12-07; misses: the writes on the computer apart hold 1,070 ms at 100k and 17,522 ms at a million; #1368)*

Measured in the same run as E121 (main at 734c39f0, labels `dv-100k` and `dv-1m`). The probe's first four steps: a first computer opens the folder with no index and no document, seeds its document and writes the workspace's base; a new computer opens the folder and joins that base; with the base taken out of the folder, a third computer finds other devices and no base, and seeds a document of its own (the issue's case); that computer then writes apart, a note and a paste of 100 rows at the busiest page's end, while the first computer pastes 1,000 rows at the same place (E113's paste). The rejoin that follows is E121's.

| | 100k | a million |
|---|---|---|
| The first open, launch to index, ms (the copy's clone included) | 19,616 | 304,335 |
| The first computer's seed: wall ms; longest hold; holds past 250 ms; the recorder's start, ms after the index | 15,479; 30; 0; 434 | 173,911; 143; 0; 4,679 |
| Its base: wall ms; longest hold; packs, MB | 83; 0; 64, 70 | 1,050; 27; 64, 659 |
| A new computer's join: the open's busy ms; the join's own ms (its line); the index built in the jobs process, ms; longest main hold; heaps after, MB | 28,551; 9,857; 15,923; 113; 16.2 and 14.6 | 415,348; 127,289; 239,371; 520; 23.0 and 23.5 |
| A computer that seeds apart: launch to index, ms; the seed's wall ms; longest hold; holds past 250 ms | 16,579; 15,513; 30; 0 | 232,267; 188,216; 79; 0 |
| Its writes while apart (a note, 100 rows): longest hold | 1,070 | 17,522 |
| The first computer's paste of 1,000 rows (E113's): longest hold | 108 | 142 |

- The first open to its index, 30 minutes at most at a million: pass, 5.1 minutes for the first computer and 3.9 for the one that seeds apart.
- A new computer's join: it ends, in 6.9 minutes at a million, 4 of them the index built in the jobs process. Its main-process hold is written down, 520 ms, with no bound.
- The seed's and the base's ticks, each hold 250 ms or less: pass at both sizes, the longest 143 ms. Their wall time, 30 minutes at most at a million: pass, 2.9 and 3.1 minutes for the two seeds and 1.1 s for the base. Holds in the first 4.7 s of the million's seed fell before the recorder started.
- The writes on the computer apart, each hold 250 ms or less: miss at both sizes, 1,070 ms at 100k and 17,522 ms at a million. The time is one save on the main process: "1 file held back for the computer that writes them in 17,948 ms, 17,477 ms of it on the main process (101 blocks and 1 child lists named, 1 file rendered, 385,674 rows read)". The page's Library month file holds about 385,000 rows and 164 M characters in the grown folder. A save goes to the jobs process when it names more than 500 blocks and lists, reaches more than 8 files, or reaches several files past 64 MiB (`docs/engine.md`), so a small edit to one very large file renders it whole on the main process. The first computer's paste of 1,000 rows into the same file went to the jobs process and held its main process 19 ms. During that save the computer's main heap reached 1,442 MB and its resident memory 2.1 GB; 518 MB was held alive after.
- The first computer's paste of 1,000 rows: written down, the longest hold 142 ms at a million.
- Also past a quarter second, with no bound of its own: the computer apart, as the first computer's paste reached the folder, held its main process 283 ms at a million (21 ms at 100k), while it read again the 164 M-character file the paste had written (`watch-reload`, 280 ms in 6 scopes).

**Open now and the rejoin are no catalogue gestures (2026-12-07, backlog #1393).** The catalogue (`audit/gestures.spec.ts`) holds what a person does inside a workspace that is open: each step has IPC calls, statements, writes and renders to count, at two sizes. Neither fits.
- **Open now** is the button on the opening card while a new computer waits for the workspace's base (#1378). The click ends the wait and the open goes on with a document of its own. No window exists yet, so no render or round trip is there to count. What it costs is the open's cost, which the relaunch probe and E122's first open and seed hold at 100k and a million.
- **The rejoin** (`document/rejoin.ts`) starts by itself when the base arrives. No person triggers it. Its cost is a background job and its landing, which E121 holds at 100k and a million, and `seed-and-rejoin.spec.ts` re-measures.

A change to either re-runs that probe (`docs/testing.md`, The devices probe). A step of the catalogue is added only for something a person does in an open window, as a button on the opening card cannot be.

## EA15, the finish-line run at a million (2026-12-03 and 04)

[The finish line](plans/ea15-the-budgets.md#the-finish-line-2026-12-03) asked for
two passes on the million grown for it (1,002,272 blocks, History's last 100
versions), by [the recipe](plans/ea15-million-run.md): pass 1 the catalogue with
the search model set aside, pass 2 the semantic index's first build with the
model back. Pass 1 ran twice. Its second run is whole, and so is pass 2, so
EA15's measuring is complete, with one exception: the Cancel step failed inside
the full run (E119) and passed when run alone.

**First attempt, main at 36f73a9d (2026-12-03, 17:27 to 20:07).** Pass 1
aborted at 17:55:44 at its 36th step (SIGABRT, V8's `OOMErrorHandler` in a
worker thread), 40 s into a rename's catch-up that the typed word in a node many
values name started, during "paste a thousand rows". Filed as
macedotavares/aleph-backlog#1304 and fixed as E107 (a month lands from its parts,
a chunk at a time). Pass 2 ran whole in that attempt, and its numbers stand
below. The Mac ran that attempt with macOS's `suggestd` holding a whole core
(98%) and VS Code 40%, which share the CPU with the app.

**Pass 1, second run (main at 9e2c4ac9, with E107's fix, 23:58 to 01:04, 66
minutes, exit 0, label `1m-finish-2`).** No app quit and no window crashed. It
holds 86 steps: 59 gestures and 27 `<gesture>, after` steps (a gesture's later
work). One step failed: Cancel, inside "a second computer" (below). `suggestd`
was running at 99.6% of a core (7.5 hours of CPU), so these times are taken with
it, and with the second computer's app open for the second computer's steps.

The bounds are the finish line's: the answer is the key's or press's time to the
first change on screen (the first commit, as the harness prints it), the hold is
the main process's longest at once, and a gesture's later work (`, after`) holds
250 ms or less too. A felt time (to the last change on screen) has no bound and
is printed in full. Where a gesture has no key (a click, a change from outside)
its answer is the first commit's time from its start, and the bound reads the
hold alone for the live reload, the phone capture, the note beside the Map and
the idle steps.

| Gesture | Answer ms | Felt ms | Hold ms | Against the bounds |
|---|---|---|---|---|
| open, index built | - | 343,173 | 2,993 | wait |
| Notebook | 28 | 399 | 57 | pass |
| the continuous calendar | 23 | 355 | 29 | pass |
| a page | 44 | 386 | 19 | pass |
| a day | 34 | 165 | 26 | pass |
| Tags | 2 | 610 | 18 | pass |
| a tag | 12 | 269 | 61 | pass |
| Properties | 25 | 354 | 34 | pass |
| the Library | 22 | 866 | 91 | pass |
| the Trash | 23 | 364 | 24 | pass |
| Settings | 7 | 214 | 13 | pass |
| the calendar picker | 11 | 212 | 12 | pass |
| arrows down, 20 fast | 19 | 537 | 12 | pass |
| arrows up, 20 fast | 15 | 522 | 27 | pass |
| open a row | 2 | 187 | 13 | pass |
| close a row | 1 | 204 | 13 | pass |
| Cmd+Opt+→ | 18 | 3,261 | 103 | pass |
| Cmd+Opt+← | 18 | 444 | 13 | pass |
| Collapse all | 5 | 893 | 13 | pass |
| Enter, a new row | 14 | 2,103 | 116 | pass |
| type a word | 572 | 625 | 35 | miss: answer (E111) |
| Tab | 5 | 1,262 | 152 | pass |
| Shift+Tab | 22 | 1,282 | 67 | pass |
| three Tabs, fast | 6 | 1,251 | 78 | pass |
| three Shift+Tabs, fast | 21 | 1,249 | 72 | pass |
| the tick | 3 | 1,033 | 34 | pass |
| a picker, typing | 81 | 762 | 58 | pass |
| tag a row | 80 | 1,919 | 1,382 | miss: hold (E112) |
| undo | 29 | 957 | 1,249 | miss: hold (E112) |
| redo | 26 | 1,242 | 1,232 | miss: hold (E112) |
| paste three rows | 6 | 2,124 | 55 | pass |
| a merge | 37 | 532 | 50 | pass |
| drag a row | 40 | 1,546 | 39 | pass |
| delete a row | 42 | 1,222 | 45 | pass |
| restore it | 31 | 2,358 | 73 | pass |
| a node many values name | 24 | 972 | 39 | pass |
| the end of a node many values name | 54 | 517 | 181 | pass |
| type a word in a node many values name | 664 | 1,696 | 41 | miss: answer (E111) |
| paste a thousand rows | 5 | 4,079 | 865 | miss: hold (E113); 153 ms in its later work |
| Cmd+F, typing | 2 | 645 | 123 | pass |
| Move to…, typing | 7 | 670 | 41 | pass |
| a live reload | - | 5,642 | 1,040 | miss: hold (E114) |
| a phone capture filed | - | 0 | 347 | miss: hold (E114) |
| a minute idle | - | 0 | 31 | pass |
| ten seconds idle, profiled | - | 0 | 36 | pass |
| a second computer joins | - | 543,561 | 357 | wait |
| type a word, a second computer open | 8 | 2,476 | 193 | pass |
| taken: a word | 3,717 | 4,001 | 155 | miss: answer (E116) |
| delete the tag on the most rows | 4 | 151,332 | 976 | miss: hold, and 499 ms in its later work (E115) |
| taken: a tag deleted | 512,281 | 514,151 | 2,278 | miss: answer and hold (E116) |
| undo the tag deleted | 1,162 | 1,277 | 76 | wait (E83) |
| taken: its undo | 2,658 | 2,694 | 260 | miss: answer and hold (E116) |
| the Map | 35 | 579 | 81 | pass |
| a note beside the Map | - | 104 | 97 | pass |
| the Graph | 26 | 60,671 | 62 | pass; felt 60.7 s (E117) |
| drag a node in the Graph | 24 | 51,247 | 87 | pass; felt 51.2 s (E117) |
| the local graph, depth 2 | 138 | 2,366 | 46 | pass |
| leaving the Graph | 15 | 1,078 | 123 | pass |
| open, index kept | - | 8,378 | 858 | wait |

Of the 59 gestures, 43 pass, 4 are waits (the finish line holds a wait to its
time alone) and 12 miss. The finish line says a
miss does not hold EA15's close, and each is written down here with its finding.

**The misses and where their time went** (from `pnpm efficiency:report 1m-finish-2
--gesture "<name>"`).
- *Type a word, and type a word in a node many values name* (E111): the key's
  answer comes 572 and 664 ms after it. The report's one large call in each is
  `execute_search_query`, 2 calls and 859 ms in the first and 2 calls and 1,302 ms
  in the second (#172's). The main process held 35 and 41 ms.
- *Tag a row, undo, redo* (E112): the hold is one save, the `org-save` scope at
  1,367 ms for the tag and 1,232 ms for the undo. Its large statements are the
  read of `placements` for the changed blocks (308 to 311 runs, 355 to 396 ms), the
  walk up from each (40 to 43 runs, 336 to 341 ms), the month's created children
  (2 runs, 122 ms) and the trash check (313 runs, 117 ms).
- *Paste a thousand rows* (E113): 451 runs of `labels-catch-up` took 12,293 ms over
  the gesture, `apply_outline_edit` 2,949 ms (1,000 inserts into `placements`,
  1,209 ms). The main process's heap read 821 MB live there.
- *A live reload* (E114): the `watch-reload` scope took 988 ms (the largest
  statement 230 ms over `blocks` joined to `placements`), `list_recent_nodes` 160 ms
  and the phone's snapshot 159 ms. *A phone capture filed*: `captures-poll` 345 ms
  (3 runs), `captures` 271 ms, a `block_links` check of 380 runs 70 ms and
  `history-commit` 78 ms.
- *Delete the tag on the most rows* (E115): `delete_tag` took 148,440 ms; the
  `document` scope 5,427 runs and 120,451 ms (45,134 reads of one bucket's
  snapshot, 21,686 ms); 45,901 deletes from `placements`, 75,510 ms; 2,296 reads
  of `block_links`, 12,164 ms. The window committed 2,435 times.
- *The second computer's takes* (E116): the take of the typed word answered 3,717
  ms after its key, with no single cost over 150 ms in the report (`watch-poll`
  61 runs, 1,177 ms). The take of the tag deleted answered 512,281 ms after and held
  2,278 ms. The take of the undo answered in 2,658 ms and held 260 ms; its report
  shows two statements of 45,901 runs (77 and 50 ms) in the `devices` scope.
- *The Graph and a node dragged in it* (no miss against a bound, felt 60.7 and 51.2
  s: E117): the main process worked 350 ms (12 calls of `save_graph_places`) and 77
  ms. The window had 31 long tasks (3,138 ms) and 56 long frames (4,765 ms) in the
  Graph's step.

**The waits.**

| Wait | Time |
|---|---|
| The first open, no index, built | 343,173 ms felt, 514,338 ms busy (5.7 and 8.6 minutes), the main process held 2,993 ms; inside the 30 minutes. The two probes' opens (labels `1m-quiet` and `1m-cancel`) took 340,741 and 343,422 ms felt, and held 2,833 and 2,796 ms. |
| A second computer's join (kept) | 543,561 ms felt (9.1 minutes), the main process held 357 ms. In its log: the folder's History came in over 4.5 minutes, the document joined in 37 s, and the jobs process built the index in 235.5 s. |
| The undo of the tag deleted (E83) | 1,162 ms to the first change, 1,277 ms felt, the main process held 76 ms. |
| The tag on the most rows deleted | 151,332 ms felt, inside the 10 minutes the catalogue waits. Its take on the second computer took 514,151 ms. |
| The relaunch on the kept index | 8,378 ms felt, the main process held 858 ms. The two quiet relaunches of the probes below: 4,898 and 4,825 ms felt, held 477 and 504 ms. |

**Cancel.** The step failed inside "a second computer" in the full run:
`locator.click: Timeout 30000ms exceeded` at 00:59:35, 31 s after the second
computer quit; the run went on to the Map, the Graph and the relaunch (E119, filed).
Run alone on the same grown million (label `1m-cancel`, 10.7 minutes, 01:19 to 01:30),
"cancel the tag deleted" took 3,451 ms felt, with the first commit 0 ms after its
key, and the main process held 41 ms; the delete cancelled at 0 after 19 slices.

**Memory in pass 1.** Read at every step's end (86 steps; the heap after a full
collection, resident memory per process). The main process is "Browser", the
window "Tab".

| Process | Highest | At step | Note |
|---|---|---|---|
| Main process, live heap | 821 MB | paste a thousand rows | 80% of the 1,024 MB line. The next highest, 466.6 MB, is a live reload; the row gestures read about 153 to 156 MB. The heap held 1,006 MB at the paste before collection. |
| Window, live heap | 203.9 MB | Cmd+Opt+→ | 20% of the line. |
| Main process, resident | 1,445 MB | paste a thousand rows | 958 MB at tag a row and undo, the other highest. |
| Window, resident | 1,120.8 MB | the local graph, depth 2 | |
| GPU process, resident | 145.9 MB | leaving the Graph | |
| Network Service, resident | 48.1 MB | open, index kept | |
| Jobs process, resident | 2,267.8 MB | delete the tag on the most rows, after | Seen in 7 steps: 934.7 MB after the paste, 1,460.6 MB at Move to…, 568.5 MB at the live reload, 277.5 MB at the take of the tag deleted. |
| Semantic index's process | not running | | The model is set aside in pass 1. Pass 2's figure is below. |

No process quit. The 1,024 MB line holds in both heaps with the main process's
paste step at 80% of it. Whether the 1,024 MB line stays as it is, or the highest
live heaps (821 MB and 203.9 MB) replace it, is the user's call; #159 counts the same
heap. The first attempt's highest live heaps were main 176.8 MB and window 204 MB,
read before the paste step it never reached.

**The budgets on the two small workspaces, main at 9e2c4ac9** (9,847 and 28,397
blocks, 25.6 and 25.8 minutes, exit 1): 19 failures, all counts above ceilings,
whole-table reads and one growth check; none is a run-time failure. They are on
#175 as a comment, with the Cancel budget's (#1228) need of a workspace of 100,000
blocks with a tag on 2,500 rows or more: the Cancel gesture did not run on the two
small ones.

**Cancel's budget (#1228), 2026-12-04.** The gesture no longer waits for a tag on
2,500 rows. It runs in an app started for it with a row a slice and a second between
two slices (`ALEPH_SLICE_MS=0`, `ALEPH_SLICE_PAUSE_MS=1000`), cancels at the first
progress line, and starts the app again as it was. On the two budget workspaces
(the deletes of 426 and of 1,276 rows) the cancel landed after 3 slices at both, the
rollback 0 ms and the write's end 1 to 2 ms, 705 and 704 ms felt, the main process held
21 and 20 ms, its first commit 1 ms after the key. The counts are the same at both
sizes: 162 calls in 41 trips, 2,680 and 2,712 statements, 3,146 renders, no file
written. They are its ceilings in `audit/budgets.json`, merged in by hand beside the
others, which a whole `--set` would have rewritten.

The whole catalogue on both workspaces (2026-12-04, 12:35 to 13:25, the audit's app
on Chromium's mock keychain so no login prompt waits for a click) measured Cancel at 165 calls in
41 trips, 2,760 and 2,785 statements and 3,350 renders, 678 ms felt, the main process
held 36 ms and the cancel landed on 3 slices. Statements vary with the slice the cancel
lands in, so the two ceilings hold the spread of the three runs (2,761 and 2,785). The run
as a whole failed 35 checks, none of them Cancel's: counts past ceilings set on 2026-11-28
(the continuous calendar, Enter, the Map, a note beside it, leaving the Graph, the undo's
files, the kept open, the end of the node many values name) and the whole-table read of
`blocks` in the tag's delete and its undo. They are #175's class and go to after EA15;
raising those ceilings is a `ratchet:` commit and the user's call.

**With `suggestd` paused (label `1m-quiet`, 01:06 to 01:18).** The system's
`suggestd` held 99.6% of a core for 7.5 hours; a probe of a few gestures ran
with it stopped (`kill -STOP`, resumed after). The felt times next to the full run's:

| Gesture | Felt ms, `suggestd` paused | Felt ms, full run |
|---|---|---|
| Notebook | 391 | 399 |
| Tab | 540 | 1,262 |
| the tick | 859 | 1,033 |
| type a word | 2,981 | 625 |

Tab and the tick came down, Notebook stayed where it was, and "type a word" took
2,981 ms against 625 ms, with its first commit 273 ms after the key (572 in the full
run) and the main process held 123 ms (35). Contention explains part of the
felt times and not all of them. The main process's holds
stay under 150 ms in most gestures in both runs (the misses above are the
exceptions). The probe's relaunch on the kept index took 4,898 ms felt, the main
process held 477 ms.

**Pass 2, the semantic index** (the first attempt, main at 36f73a9d, whole). The first
open with the model back: 362,155 ms felt, 2,875 ms longest main hold. The first
build ran 120.6 minutes (18:05:03 to 20:06:02, less the 25 s the harness waits for
quiet), with 19,787 s of CPU in the semantic index's process and 755.8 MB resident
at its end. The two quiet relaunches on the kept index: 4,835 ms and 3,515 ms felt,
the main process held 552 ms and 272 ms (the first of them 2.2 times the 250 ms
line), and nothing waited on the index.

## Where a node stands, measured (2026-11-26)

`docs/plans/values-as-places.md`: a node's places are its rows and the fields
that hold it, read through `services/node-places.ts`. Its shapes were timed
before the build, with better-sqlite3 under Node on the place tables of a
copy of evalspace multiplied to 27,940, 101,364 and 964,096 blocks, the
most-named node growing to 106,470 holders. Median of nine runs, in ms.

| Read | 28k | 100k | 1M |
|---|---|---|---|
| A page of 200 rows, each with its count of places: two counts | 0.10 | 0.09 | 0.10 |
| The same through one SQL view of both tables | 20.6 | 85.6 | 3,597 |
| One walk up from a typed value, through that view | 27.5 | 117 | 8,423 |
| One walk up from a typed value: rows, then the field it lives in | 0.008 | 0.008 | 0.008 |
| The same for 200 search hits | 1.6 | 1.6 | 1.3 |
| One walk up from the most-named node, rows alone | 0.019 | 0.031 | 0.219 |
| The same with the field arm, tested on the node | 0.014 | 0.029 | 0.281 |
| The same with the field arm tested on each value row | 0.40 | 1.65 | 16.0 |
| The same through every field that holds it | 7.9 | 34.9 | 392 |
| One level under 500 holders, rows alone | 0.15 | 0.15 | 0.16 |
| The same with their values | 0.81 | 0.80 | 0.78 |
| Down from Root through rows and every value (`liveBlocks`) | 40 | 190 | 1,813 |

So no view joins the two tables (3.6 s for a page's counts at a million),
and a walk passes through a field only to a node with no row of its own,
tested on the node being climbed.

After the build, the gestures probe ran once on each of two scratch builds,
the commit before the stage and its last code commit, at 27,666 and 108,954
blocks, the model set aside. Over the 84 gestures the statements run are
the same within 0.02% (784,608 and 784,761; 2,661,561 and 2,661,530), and
the time in SQL is 7,215 and 7,216 ms at 28k, 27,814 and 26,787 ms at 100k.
Single runs moved by a frame or more both ways, more gestures faster than
slower, and each one slower by 16 ms was traced to statements the stage
left alone or to the search worker. One read changed: a node's holders,
shared now by the Library's filing and the kept Graph, carries a `DISTINCT`
the filing's did not have. Deleting a tag on 4,848 rows at 100k runs it
7,537 times, 27.9 ms before and 38.0 ms after in a gesture of about 4 s.
**To check** at 500k and above: whether the filing's read wants its own
text again.

## Formulas (FX2), measured (2026-12-09)

[FX2](plans/fx2-formula-rows.md) keeps every formula's value in the main process
(`services/formula-kept.ts`) and works it out again from the change sets. Its
targets (the plan's 2.4) hold at 100,000 blocks and at a million alike, because
the keeper reads by id and by list, never the whole workspace.

**The keeper alone** (step 9, `services/formula-perf.test.ts`, on the Mac):

| | 100,000 blocks | 1,000,000 blocks | Target |
|---|---|---|---|
| A write naming nothing a formula reads | 0 statements, 0.011 ms | 0 statements, 0.008 ms | 0, 0.1 ms |
| A digit in a SUM over 1,000 rows | 1 statement, 0.17 ms | 1 statement, 0.11 ms | 3, 2 ms |
| A digit in a SUM over the long list | 9.6 ms (99,000 rows) | 119.6 ms (999,000 rows) | 16 ms; 150 ms |
| The first build's longest hold of the main process | 4.6 ms | 2.2 ms | 16 ms but the long SUM's evaluation |
| The keeper's heap | 28 bytes a row, 2.7 MB | 24 bytes a row, 23.1 MB | 64 bytes; 100 MB |

**The gestures in the catalogue** (step 12, `audit/gestures.spec.ts`, after "paste a
thousand rows", on the busiest day of the two budget workspaces; a scratch build
with the search model set aside, under the measuring lock, 2026-12-09 22:22 to 23:30).
Counts are calls / trips / statements / files / bytes / renders. Answer is the first
change on screen after the key, hold the main process's longest, both against the
250 ms line.

| Gesture | 9,847 blocks | 28,397 blocks | Answer, hold, felt (ms) |
|---|---|---|---|
| type = on an empty line | 21 / 16 / 941 / 3 / 160,816 / 945 | 21 / 16 / 964 / 3 / 160,816 / 969 | 7.6, 42, 382 |
| type a formula (`SUM(ABOVE)`, 60 ms a key) | 9 / 9 / 828 / 3 / 160,831 / 469 | 9 / 9 / 850 / 3 / 160,831 / 481 | 2.6, 36, 947 |
| leave a formula (Esc) | 4 / 4 / 16 / 0 / 0 / 12 | 4 / 4 / 16 / 0 / 0 / 12 | 4.2, 12, 7 |
| a number a formula reads, typed | 10 / 9 / 436 / 2 / 148,981 / 480 | 10 / 9 / 449 / 2 / 148,981 / 492 | 8.6, 29, 382 |
| a formula over a thousand rows (`=SUM(ABOVE)` and Esc) | 31 / 26 / 1,098 / 3 / 278,082 / 1,305 | 31 / 26 / 1,121 / 3 / 278,082 / 1,324 | 8.3, 39, 1,040 |
| a number a formula over a thousand rows reads, typed | 10 / 9 / 435 / 2 / 266,075 / 464 | 10 / 9 / 448 / 2 / 266,075 / 476 | 7.8, 26, 373 |

Times are the smaller workspace's; the larger one's are within a few ms. Each
gesture that saved is followed by its later work (`, after`): 0 to 3 statements.
No count differs between the two sizes by more than its slack (13 to 23 statements,
12 to 24 renders, the day's other rows), so no count grows with the workspace and
none needs a reason. Their ceilings are new entries in `audit/budgets.json`, written
by `pnpm test:budgets --read --set --only <gesture>…`, which writes the gestures it
names and leaves every other entry as it was.

**`--read` stays red, for rises past ceilings set on 2026-11-28.** The run of
2026-12-04, before FX2 reached the engine, was already red with 35; today's has 57
failures over 19 gestures. They are filed apart for investigation, and no ceiling was
raised for any of them. How each was checked against FX2:

- **FX2's own, 2 failures.** The first open writes a 68th file, `.aleph/settings.json`,
  once: the budget workspaces hold no `numbers` setting, and step 8 records the Mac's
  at an open that finds none.
- **The new steps' rows, 6 failures.** The six formula steps put about 1,005 rows on the
  busiest day, 117 KB of its file (`calendar/2026-09.org`, 148,243 bytes after "paste a
  thousand rows", 266,020 after them). The phone capture, the tag's delete and its undo
  each write that file again, so their bytes rise by about 117 KB. That is the
  catalogue's workspace growing; the gestures' code is unchanged.
- **Not FX2's, 37 failures.** The row gestures (type a word to delete a row) run before
  the catalogue's first formula, while the keeper returns before any statement (`take`
  with no formula and no formula row, the plan's 2.4); none of their statements names a
  formula. The Map, the note beside it, leaving the Graph, the Graph's growing
  statements, the kept open's statements, the undo's files and the tag's whole read of
  `blocks` failed on 2026-12-04 already.
- **Not explained yet, 12 failures**, in gestures after the formula steps: Cancel's
  six (statements 2,761 to 4,838; one of them reads a formula), the Graph's renders at
  the larger size, and the tag delete's later work, which now holds a History bundle
  written inside its window.

| Gesture | Past its ceiling (small / grown size) | Today (small / grown) |
|---|---|---|
| open, index built | files 67 / 67 | 68 / 68 (FX2: the numbers setting recorded) |
| type a word | statements – / 393 | – / 429 |
| a picker, typing | renders 599 / 599 | 670 / 694 |
| tag a row | statements 1,825 / 1,869 | 1,891 / 1,902 |
| undo | statements 1,761 / – | 1,794 / – |
| redo | statements 1,770 / –; renders – / 965 | 1,808 / –; – / 1,059 |
| a merge | statements 1,506 / 1,576 | 1,550 / 1,610 |
| drag a row | statements 1,228 / 1,273 | 1,270 / 1,305 |
| delete a row | statements 1,318 / 1,388 | 1,361 / 1,421 |
| a phone capture filed | bytes 149,000 / 149,000 | 266,631 / 266,632 (the new steps' rows) |
| delete the tag on the most rows | bytes 3,374,556 / 9,760,443; a read of `blocks` whole at both | 3,491,678 / 9,876,461 (the new steps' rows); 1 / 1 |
| delete the tag on the most rows, after | files 0 / 0; bytes 0 / 0; bytes grow with no reason | 1 / 1; 2,267,919 / 5,121,948 |
| undo the tag deleted | files 9 / 9; bytes 3,465,565 / 10,034,459; a read of `blocks` whole at both | 10 / 10; 3,583,207 / 10,152,102 (the new steps' rows); 1 / 1 |
| cancel the tag deleted | trips 41 / 41; statements 2,761 / 2,785; renders 3,146 / 3,146 | 46 / 46; 4,838 / 4,863; 3,532 / 3,532 |
| the Map | calls 6 / 6; trips 8 / 8; statements 107 / 107; renders 473 / 473 | 12 / 13; 14 / 15; 228 / 272; 532 / 532 |
| a note beside the Map | statements 454 / 454 | 873 / 886 |
| the Graph | renders – / 3,080; statements grow (77 then 212) with no reason | – / 3,822 |
| leaving the Graph | calls 48 / 48; trips 40 / 40; statements – / 582 | 63 / 63; 56 / 56; – / 634 |
| open, index kept | statements – / 1,197 | – / 1,228 |

## Formulas: picking and pointing (FX3), measured (2026-12-10)

[FX3](plans/fx3-picking-and-pointing.md) offers what fits the place under the caret
(the picker), shows the function's arguments (the signature), and links a row
clicked while a formula waits for a value (pointing). Its targets (the plan's 2.14)
hold at 100,000 blocks and at a million alike: every read is by id, by a list's
count, or by the picker search's bounded walk.

**The main process alone** (step 5, `services/formula-perf.test.ts`'s second
`describe`, `ALEPH_PERF=1`, on the Mac under the measuring lock; each line the
fastest of five, warm):

| Line | 100,000 blocks | 1,000,000 blocks | Target |
|---|---|---|---|
| "order", a place that takes any value | 77 statements, 4.76 ms (the search alone 61, 4.17 ms) | 77 statements, 9.28 ms (61, 8.94 ms) | 25 ms; the search's statements plus 16 |
| "order", half the blocks hold it, a number place | 16 statements, 6.36 ms (11, 6.05 ms) | 16 statements, 33.57 ms (11, 33.83 ms) | 25 ms at 100,000; 40 ms at a million until macedotavares/aleph-backlog#1504 |
| "order", a SUM's argument | 16 statements, 6.19 ms (11, 5.95 ms) | 16 statements, 33.76 ms (11, 32.95 ms) | the same |
| "groceries", a list's name, a number place | 28 statements, 2.48 ms (20, 2.16 ms) | 28 statements, 19.46 ms (20, 18.92 ms) | 25 ms; the search's statements plus 16 |
| `formula_fits` for one node (pointing) | 1 statement, 0.01 ms | 1 statement, 0.01 ms | 3; 1 ms |
| `@` with nothing typed: the rows beside, then 20 of 50 named formulas among 1,000 with no name (backlog #1513, 2026-12-11) | 19 statements, 0.43 ms | 19 statements, 0.40 ms | 25 ms; as many statements at both sizes |
| `formula_preview` over 5,000 rows not kept | 4 statements, 7.03 ms | 4 statements, 7.45 ms | 10 ms; nothing kept |
| `formula_preview` over a longer list | 1 statement, 0.02 ms | 1 statement, 0.01 ms | 1; under 1 ms; `tooLong` |
| `dependentsOf`, a chain of 1,000 formulas | 0 statements, 0.08 ms | 0 statements, 0.05 ms | 0; 2 ms |
| The keeper's heap after 1,000 previews | unchanged | unchanged | unchanged |

The statements outside the search's own walk are the same at both sizes on every
line. The named formulas (#1513) are one read on `idx_blocks_kind`, the formula rows
alone, and their paths a level of the tree a statement. A word half the blocks hold, where a number is taken, read the walk's two
pages of 25,000 rows and then the word's whole list before step 5 (515 statements,
759.84 ms at a million); the search now reads from the rarer side, the rows that may
fit (`fittingRows` in `block-search.ts`). Of the 33.57 ms left at a million, 18.6 ms
is S5's near rows reading the whole dictionary (`wordsHolding`), a cost every search
shares, filed as #1504; the target is restated in 2.14 until it lands.

**The gestures in the catalogue** (step 9, `audit/gestures.spec.ts`, after FX2's
formula steps on the busiest day of the two budget workspaces; a scratch build with
the search model set aside, under the measuring lock, about 45 minutes a size,
2026-12-10 09:32 to 11:02). Counts are calls / trips / statements / files / bytes /
renders. Answer is the first change on screen after the key, hold the main process's
longest, felt the last change; all three for the smaller workspace, in ms.

| Gesture | 9,847 blocks | 28,397 blocks | Answer, hold, felt |
|---|---|---|---|
| type a word in a formula (`=SUM(Audit`, 60 ms a key, until the picker lists the list) | 28 / 23 / 751 / 2 / 266,740 / 790 | 28 / 23 / 800 / 2 / 266,773 / 854 | 24.9, 41, 1,039 |
| pick in the formula picker (Enter) | 15 / 12 / 531 / 2 / 266,674 / 179 | 15 / 12 / 547 / 2 / 266,707 / 165 | 10.2, 25, 370 |
| point at a row in a formula (the pointer rests on `23.00` until its frame shows, then clicks) | 23 / 15 / 590 / 2 / 266,771 / 224 | 23 / 15 / 606 / 2 / 266,804 / 224 | 134.5, 38, 494 |
| type = on an empty line (FX2) | 21 / 16 / 545 / 2 / 148,815 / 631 | 21 / 16 / 565 / 2 / 148,799 / 659 | 11.3, 23, 391 |
| type a name and = on an empty line (#1511) | 22 / 17 / 560 / 2 / 138,355 / 716 | 22 / 17 / 576 / 2 / 266,289 / 807 | 13, 24, 393 small; 10, 34, 388 grown |
| type a formula (FX2) | 9 / 9 / 428 / 2 / 148,820 / 192 | 9 / 9 / 444 / 2 / 148,853 / 192 | 28.1, 46, 1,002 |
| leave a formula (FX2) | 4 / 4 / 16 / 0 / 0 / 12 | 4 / 4 / 16 / 0 / 0 / 12 | 7.2, 12, 11 |
| a number a formula reads, typed (FX2) | 10 / 9 / 433 / 2 / 148,878 / 480 | 10 / 9 / 449 / 2 / 148,911 / 492 | 8.0, 33, 373 |
| a formula over a thousand rows (FX2) | 31 / 26 / 699 / 2 / 266,071 / 731 | 31 / 26 / 720 / 2 / 266,104 / 757 | 39.1, 24, 1,112 |
| a number a formula over a thousand rows reads, typed (FX2) | 10 / 9 / 435 / 2 / 265,972 / 464 | 10 / 9 / 451 / 2 / 266,005 / 476 | 10.1, 56, 384 |

Every count of the nine is inside its ceiling at both sizes (`budget-check.ts`'s
`check`), and every answer and hold under the 250 ms line. The answer of "point at
a row" is the hover's wait for the frame, with the one `formula_fits` its arrival
asks: pointing's own work, measured with the press. The three new gestures' entries
and their `, after` entries were written by `pnpm test:budgets --read --set --only
<gesture>`; no existing ceiling moved.

- **"type a formula" went over, and came back under by cuts.** With step 7 and 8 the
  picker and the signature drew 44 renders in `=SUM(ABOVE)`, and the whole catalogue
  measured 513 and 525 renders against 469 plus 8% (506.52). Step 9's first part drew
  each popup from its own part of the store (26 renders: 495 and 507). Its second part
  found the rest of the cost outside the picker: a search node listing the typed row
  read its results again after each save, and its landing moved the travel topic, on
  which every row on screen draws again (`BlockRowShell`, about 60 rows and their
  motion wrappers, some 300 renders). A result changed in place now lands with no
  travel (`useSearchResults`, as References' entries). "type a formula" draws 192.
- **The same cut lowered every gesture that saves a row on the day**, at both sizes:
  "type a word" 324 to 151 and 336 to 151, Tab 1,454 to 1,277, the tick 862 to 673,
  "a picker, typing" 626 to 437, "a merge" 1,347 to 1,177, "the end of a node many
  values name" 6,809 to 6,246 and 4,846 to 3,652, "a formula over a thousand rows"
  1,319 to 731.
- **Some counts rose between this run and the one before it** (the views, "paste a
  thousand rows" at the grown size, the Graph's drag and its leaving, the Map), each
  by rows mounted in the gesture's window. The build of the first part and the build
  of the second, run twice each on Notebook, Tags and the paste alone at the grown
  size, spread the same way both ways (Tags 2,621 and 2,635, then 2,648 and 2,635;
  the paste 2,394 twice, then 2,070 and 2,411; Notebook 1,406 throughout but one
  1,393). The whole `--read` stays red with 105 failures over older counts, #1491.
- **History's month bundle lands in "pick in the formula picker, after"** in both runs
  (1,247,519 and 2,758,561 bytes): written every 30 minutes from the open, it falls
  in that wait now that FX3's steps bring the catalogue's 30th minute there. Its entry
  names the reason under `grows`.

## Formulas in properties (FX4), measured (2026-12-11)

[FX4](plans/fx4-formulas-in-fields.md) works a property's value out by a formula
for every node that has it, and reads properties inside formulas (`[@Price]`,
`list[Total]`). Its targets (the plan's 2.20) hold at 100,000 blocks and at a
million alike. A value worked out is a cell in the main process's keeper, never a
block; a property read across a list is a column of the list's kept arrays.

**The keeper alone** (step 7, `services/formula-perf-fields.test.ts`, `ALEPH_PERF=1`,
on the Mac under the measuring lock, both sizes in one run, 2026-12-10): as many
#invoice nodes as the size, each holding its Price and Qty in value blocks of their
own, Total set by `[@Price]*[@Qty]`.

| Line | 100,000 | 1,000,000 | Target |
|---|---|---|---|
| A digit in a Price a kept Total reads | 1 statement, 0.11 ms | 1 statement, 0.07 ms | 4, 3 ms |
| The same, `SUM([[#invoice]][Total])` kept | 3 statements, 0.3 ms | 3 statements, 1.4 ms | 16 ms; 150 ms |
| A write naming nothing a formula reads | 0 statements, 0.02 ms | 0 statements, 0.01 ms | 0 |
| A key in Total's formula, 1,000 cells kept | 3 statements, 12.0 ms; the column landed in 201 ms | 3 statements, 12.0 ms; landed in 1,868 ms | 16 ms; 1 s at 100,000 |
| The same, `COUNT(CHILDREN)` | 4 statements, 13.1 ms; landed in 661 ms | 4 statements, 14.0 ms; landed in 6,802 ms | 16 ms; 3 s at 100,000 |
| The SUM made: the main process's longest hold | 8.5 ms | 10.5 ms | 16 ms |
| The SUM made: landed | 181 ms | 2,289 ms | 1 s; 8 s |
| A node tagged while the list is kept | 3 statements, 0.5 ms (the slowest of five 1.1 ms), no whole read | 3 statements, 2.0 ms (5.9 ms), no whole read | 3, 16 ms, none |
| The keeper's heap, two stored columns and one computed | 55.5 bytes a row, 5.3 MB | 60.8 bytes a row, 58.0 MB | 68 bytes; 100 MB |
| 10,000 cells kept | 4.40 MB | 4.38 MB | 5 MB |

The SUM equals the index's own sum at both sizes. The first run missed five lines,
each by more than half (the SUM read a row at a time, a cell 2.5 KB, a list holding
every carrier's name); the plan's step 7 has the three runs and what each part
changed: a field across a list read at once, a cell holding its value and two ids, a
list holding kinds and numbers and reading a row's text from its block when a formula
asks, a column landed whole, a row put in or taken out in place. FX2's and FX3's
lines ran again on the last code, all met: a digit in a SUM over 999,000 rows takes
35.5 ms against 150, and the keeper's heap is 25 bytes a row against 64.

**The reads steps 9 and 10 added** (step 11, part 3, the same file's second
`describe`, at 100,000 invoices, 300,000 blocks, under the snapshot's limit of
400,000; three runs):

| Line | Measured | Target |
|---|---|---|
| `formula_fields`, THIS in a formula value | 3 statements, 0.16 ms (the slowest of five 2.2 to 2.3 ms); at a million 3 statements, 0.10 ms | 3 statements |
| `formula_fields`, a list's first 200 rows | 12 statements, 0.47 ms; at a million 0.42 ms | 10 ms |
| `read_node` of an invoice (MCP) | 45 statements, 10.2 to 10.4 ms; at a million 45 statements, 128 ms | the same statements at every size |
| The first snapshot since launch, the thread's reads | 684 to 700 ms | on the thread |
| The first snapshot, the main process's slices | 1,566 statements, 210 to 215 ms; the longest turn 8.4 to 8.9 ms | 16 ms a turn |
| The first snapshot, a node added | 2.82 to 2.85 µs | 3 µs |
| The snapshot after a digit typed, the main process's slices | 3 statements, 40 to 42 ms; the longest turn 8.1 ms | 16 ms a turn |
| The snapshot after a digit typed, a node added | 1.07 to 1.08 µs | 3 µs |

The first measure of these reads missed two lines (THIS in 18 to 28 statements, a
snapshot's node at 10.5 µs); part 3 built both again, THIS in three statements and
the snapshot's values from the keeper's columns, crossing to the thread as columns. The
first snapshot's margin is thin (18 runs of 19 read 2.79 to 2.95 µs); the next cut is
a formula over two stored columns worked out from the columns alone. `read_node`'s
128 ms at a million is one of its statements reading with the workspace's size, with
no target holding it.

**The tags' lineage, kept as tables** (macedotavares/aleph-backlog#1526, migration
v52). Step 11 found that a statement reading `tag_lineage` or
`effective_tag_properties`, then views, walked every live tag whatever it asked: 2.8
ms with 100 live tags, 26 ms with 300, 109 ms with 600. Every reader paid it: the
keeper's slots and row holders, the property picker, the snapshot's build, and
outside formulas the tag counts, search, the tag schema and the tagged window. With
300 tags at 20,000 invoices THIS took 35 ms and the first snapshot 10.7 s. As tables
kept by triggers, a read costs the rows it returns: 0.001 to 0.009 ms at each of those
sizes. What a write pays the triggers:

| Write | Cost |
|---|---|
| A tag made that no link names | 0.15 to 0.35 ms, with its transaction |
| An Extends link made | 0.10 ms |
| A binding made, taken or changed | 0.08 ms at every size |
| A link taken or given other ends, a linked tag made live or taken from the live ones (both tables made again) | 0.5 ms with 100 tags, 1.8 with 300, 3.8 with 600, 21 with 3,000 |

The last row is the one cost that grows with the tags. With 300 tags beside #invoice
at 100,000 invoices, THIS takes 3 statements and 0.19 ms, `read_node` 46 statements,
and the first snapshot 1,566 statements in 190 ms with turns of 8.3 ms.

**The gestures in the catalogue** (step 11, part 5, `audit/gestures.spec.ts`, after
FX3's steps; a scratch build with the search model set aside, under the measuring
lock, the six steps alone on each budget workspace, 2026-12-10 22:35 to 22:53).
Counts are calls / trips / statements / files / bytes / renders; answer and hold for
the smaller workspace, in ms.

| Gesture | 9,847 blocks | 28,397 blocks | Answer, hold |
|---|---|---|---|
| open a node with a property set by a formula | 64 / 29 / 354 / 0 / 0 / 1,150 | 64 / 29 / 354 / 0 / 0 / 1,150 | 24, 14 |
| type a digit in a value a property's formula reads | 12 / 8 / 481 / 3 / 876 / 145 | 12 / 8 / 497 / 3 / 876 / 129 | 8, 62 |
| type = in an empty value | 55 / 27 / 1,541 / 3 / 1,605 / 1,793 | 56 / 28 / 1,615 / 3 / 1,606 / 1,793 | 10, 28 |
| type a formula in a value | 45 / 32 / 1,945 / 3 / 1,382 / 925 | 45 / 32 / 1,961 / 3 / 1,382 / 925 | 6, 33 |
| edit a property's formula | 21 / 17 / 1,349 / 3 / 13,393 / 487 | 22 / 18 / 1,405 / 3 / 13,393 / 474 | 6, 43 |
| a number a SUM over a tag's property reads typed | 12 / 8 / 470 / 3 / 1,181 / 145 | 12 / 8 / 486 / 3 / 1,181 / 145 | 13, 35 |

Every answer and hold is under the 250 ms line; no statement reads a large table
whole. Each ceiling is the small size's count. Two gestures take a ceiling of their
own at the grown size, each apart by more than the slack and by under the share that
asks for a reason: "type = in an empty value" (the search nodes on screen run again
after the write) and "edit a property's formula" (its column worked out again for the
426 and the 1,276 nodes that have it, 1 statement and 20). No other entry of
`audit/budgets.json` moved.

**The tag gestures, measured again after #1526** (a scratch build of `152e4704`, the
search model set aside, under the measuring lock, 2026-12-11 00:28 to 00:59). The
lineage's triggers run inside every write that moves a tag, so the catalogue's tag
gestures ran alone on both budget workspaces: "a tag", "delete the tag on the most
rows", "undo the tag deleted" and "cancel the tag deleted" by `AUDIT_ONLY`, and "tag
a row" with the eight writing steps before it, which put the caret on the day.
Their results went into the last whole runs' (FX3's of 2026-12-10) for
`pnpm test:budgets --read`. Counts are calls / trips / statements / files / bytes /
renders, then the same before #1526 (that whole run), answer and hold in ms:

| Gesture | 9,847 blocks | 28,397 blocks | Before #1526, 9,847 / 28,397 | Answer, hold |
|---|---|---|---|---|
| a tag | 66 / 51 / 1,511 / 0 / 0 / 2,133 | 66 / 51 / 1,511 / 0 / 0 / 2,105 | statements 1,516 / 1,516 | 12, 21 |
| tag a row | 26 / 25 / 1,799 / 3 / 20,987 / 1,466 | 26 / 25 / 1,844 / 3 / 20,987 / 1,536 | statements 1,856 / 1,903 | 2, 53 |
| delete the tag on the most rows | 29 / 26 / 39,536 / 8 / 3,220,851 / 2,773 | 29 / 26 / 117,091 / 8 / 9,596,715 / 3,217 | statements 39,913 / 117,818 | 23, 107 |
| undo the tag deleted | 38 / 34 / 72,427 / 8 / 3,310,447 / 2,796 | 37 / 34 / 205,754 / 8 / 9,867,674 / 3,281 | statements 71,826 / 206,658 | 559, 88 |
| cancel the tag deleted | 168 / 46 / 4,814 / 0 / 0 / 3,430 | 168 / 46 / 4,840 / 0 / 0 / 3,430 | statements 4,851 / 4,876 | 4, 26 |

No count rose past its ceiling, and no line is new among the failures: `--read`
names 93 where FX3's runs named 105. "tag a row"'s statements came back under their
ceilings (1,825 and 1,869). The tag gestures' lines still red are older ones, each
equal or lower than before: Cancel's trips, statements and renders (#1491), and the
one statement of the delete and its undo that `budget-check.ts` reads as a read of
`blocks` whole (`kept-counts.ts`' walk of `tag_extends` from the tags named, whose
plan names `b`: the same statement, plan and count before #1526). The delete's and
the undo's files and bytes are lower here because the steps before them, which write
FX's rows on the busiest day, did not run; they are no measure of #1526. The undo's
answer, 559 ms (741 ms before), is not timed: its entry's wait names E83, the undo
showing nothing until its slices land.

## Formulas in a sentence (FX5), measured (2026-12-11)

[FX5](plans/fx5-formulas-in-a-sentence.md) lets a row's text hold `{=…}`, shown as
its value at rest and as its formula under the caret. Each formula is a cell in the
main process's keeper (`services/formula-inline.ts`), made the first time a window's
list, a window's read of its key or the phone's snapshot asks for it; nothing scans
the workspace at an open. Its targets (the plan's 2.14) hold at 100,000 blocks and at
a million alike.

**The keeper alone** (`services/formula-perf.test.ts`, the sentences' `describe`,
`ALEPH_PERF=1`, on the Mac under the measuring lock, three runs on 2026-12-11 after
step 13's slices; each line the fastest of a run's tries, the three runs' range): a
workspace holding 10,000 sentences, each with one formula reading a number row of its
own, and five rows of 20 formulas.

| Line | 100,000 blocks | 1,000,000 blocks | Target |
|---|---|---|---|
| Facts for 1,000 rows, first read | 2 statements, 6.3 to 6.7 ms | 2 statements, 5.5 to 7.1 ms | 2, 30 ms |
| The same, read again | 0 statements, 0.82 to 0.90 ms | 0 statements, 0.71 to 0.75 ms | 0, 3 ms |
| One row holding 20 formulas, first values | 2 statements, 0.17 to 0.24 ms | 2 statements, 0.13 to 0.17 ms | 2 ms |
| A digit in a number one sentence reads, among 10,100 cells | 1 statement, 0.04 to 0.05 ms | 1 statement, 0.03 to 0.06 ms | 1 ms, as many statements |
| A write naming nothing a formula reads | 0 statements | 0 statements | 0 |
| A write to a row with kept cells | 1 statement | 1 statement | 1 |
| Memory a cell | 572 to 582 bytes, 5.5 MB | 528 to 571 bytes, 5.0 to 5.4 MB | 600 bytes, 6 MB |
| The snapshot's read of the 10,000 sentences, a keeper holding none of their cells | 158 statements, 90 to 112 ms; the longest turn 9.3 to 9.4 ms | 158 statements, 84 to 116 ms; the longest turn 9.2 to 10.1 ms | 16 ms a turn |
| The same, their cells kept | 79 statements, 35 to 38 ms; the longest turn 8.8 to 9.0 ms | 79 statements, 34 to 37 ms; the longest turn 8.7 to 9.2 ms | 16 ms a turn |

**The snapshot's read is sliced** (step 13, `org-sync/snapshot-inline.ts`,
`inlineValues`). Step 6 built it as one task on the main process: 10,000 sentences
held it 92 ms the first time and 31 ms after, past a frame from about 5,000. It now
reads the sentences 128 at a time and gives the loop a turn once a slice has run
8 ms, as FX4's `ComputedReads` does for the properties set by a formula; a stop ends
it, and a write with no time to wait reads for a quarter second at most
(`inlineValuesNow`). The cost is the statements: one or two a batch, 158 and 79 where
the whole read ran 2 and 1. The total time is the same.

**The gestures in the catalogue** (step 13, `audit/gestures.spec.ts`, after FX4's
steps; a scratch build of `797fc0e9` with the search model set aside, under the
measuring lock, the five steps alone on each budget workspace, 2026-12-11 12:33 to
12:48). The set-up makes a row on the busiest day holding 200 number rows, each
followed by a sentence reading it, "Audit line N {=[[…]]*2}"; the row is the page the
steps open. Counts are calls / trips / statements / files / bytes / renders; answer and
hold for the smaller workspace, in ms.

| Gesture | 9,847 blocks | 28,397 blocks | Answer, hold |
|---|---|---|---|
| open a page of sentences with formulas | 97 / 69 / 327 / 0 / 0 / 1,603 | 97 / 69 / 327 / 0 / 0 / 1,637 | 72, 18 |
| type {= in a sentence | 14 / 11 / 480 / 2 / 73,880 / 149 | 14 / 11 / 494 / 2 / 73,880 / 163 | 11, 31 |
| type a formula in a sentence (`12+30`, 60 ms a key, until `→ 42` shows) | 13 / 11 / 477 / 2 / 73,884 / 213 | 13 / 11 / 491 / 2 / 73,884 / 213 | 10, 35 |
| leave a formula in a sentence (→) | 2 / 1 / 3 / 0 / 0 / 0 | 2 / 1 / 3 / 0 / 0 / 0 | 11, 12 |
| a number a sentence's formula reads typed | 21 / 16 / 603 / 2 / 73,999 / 377 | 21 / 16 / 617 / 2 / 73,999 / 377 | 9, 26 |

Every answer and hold is under the 250 ms line, and no statement reads a large table
whole. No count differs between the sizes by more than its slack, so each ceiling is
the small size's count and none needs a reason. The keys typed inside the open formula
ask the main process for one save of the row (`update_block`) and one
`formula_preview` after the pause, with the save's usual landing (the search nodes on
screen, the row's list): no call a key, as 2.14 asks. The digit's two saves are the
number's row and the sentence, whose link's label follows the number (2.19). Each
gesture that saved is followed by its later work, `, after`: 0 or 1 statement. The
entries were written by `pnpm test:budgets --read --set --only <gesture>` from the five
steps' results put into the last whole runs; no other entry of `audit/budgets.json`
moved, and `--read` names the same 93 failures as before them (#1491), none of them
FX5's.

**What a surface naming a sentence shows** (#1641, `lib/shown-text.ts`). A name with
no `{=` costs a `includes` and reads nothing, so a plain row, a plain pill and a list
of plain names do no new work. A label holding `{=` whose node's text the surface
doesn't hold is read by `read_sentences`: every label asked before the next microtask
in one call, one statement for them all (`sentence-texts.test.ts`) and one call to
the keeper's `inlineFacts`, a list's own path; a thousand labels make one call
(`shown-text.test.ts`). The node's text is kept for the window's life and read again
at `block:<id>`; its values are the window's store's, so a value that changes reads
no list and no label again. A row holding `{=` (in its text or a pill's label) gets
one more observer of its nodes, which paints its pills; no render.

## Formulas reading the nodes above them (#1576), measured (2026-12-16)

[The plan](plans/formula-ancestors.md) lets a formula read the nodes above it:
`PARENT`, `ANCESTOR(n)` and `ANCESTOR(tag)`, each one recursive statement up the
nodes' first places (`formula-world.ts`), each read's walk kept in the keeper's
reverse maps (`formula-ancestors.ts`). Its targets (the plan's section 8) hold at
100,000 blocks and at a million alike.

**The keeper** (`services/formula-perf-ancestors.test.ts`, `ALEPH_PERF=1`, on the Mac,
2026-12-16; picked up by `pnpm test:perf formula-perf`): a workspace of projects,
tasks under them five levels deep and filler, tagged #project, #area and #task. Each
line's statements, and its time, the fastest of its tries.

| Line | 100,000 blocks | 1,000,000 blocks | Target |
|---|---|---|---|
| A formula row `=PARENT+k` typed again and worked out | 3 statements, 0.16 ms | 3 statements, 0.11 ms | a link's (3) plus 1, plus 0.1 ms |
| The same row reading a link to the parent | 3 statements, 0.13 ms | 3 statements, 0.12 ms | — |
| The same row reading a link to the project | 3 statements, 0.12 ms | 3 statements, 0.12 ms | — |
| `=ANCESTOR(#project)+k`, the tag 5 levels up | 4 statements, 0.15 ms | 4 statements, 0.15 ms | a link's (3) plus 1, plus 0.2 ms |
| A digit typed in a row no walk holds | 0 statements | 0 statements | 0 |
| A row moved (Tab) that no walk holds | 0 statements | 0 statements | 0 |
| A page moved with 1,000 `ANCESTOR(#project)` readers under it | 1,001 statements, 28.1 ms | 1,001 statements, 38.6 ms | 60 ms, equal statements |
| #project added to a node those 1,000 readers walk past | 1,005 statements, 26.1 ms | 1,005 statements, 27.6 ms | the same |
| Extends changed on #project | 1,002 statements, 24.6 ms | 1,002 statements, 25.9 ms | the same |
| The keeper's heap for 10,000 readers each walking 5 levels | 79.5 bytes a node walked | 81.2 bytes a node walked | 100 bytes |

The statements are equal at both sizes for the same writes (the file's third test).
A `PARENT` read costs what the link's does since the chain statement replaces the
link's own read of its target.

**A property set by a formula** over 100,000 carriers, `=ANCESTOR(#project)*2`
against the same column with a link in its place: 259 ms with the link, 497 ms with
ANCESTOR, 2.38 µs a row more (target 3 µs). Each batch of the column reads its rows'
chains in one statement, and a parent's chain is read once for all its children
(`first(...) AS MATERIALIZED`); before that sharing the line was 5 µs. The phone's
snapshot reads computed values from the keeper's columns (`snapshot-computed.ts`), so
its cost a node is the column's; it was not measured on its own.

**Known limit.** A column hears the union of its rows' walks, so moving any one
carrier stales the whole column, which a take works out again in the keeper's 8 ms
slices.

## A day that draws a Template search (#1586, part 4), measured (2026-12-16)

[The plan](plans/calendar-tags.md) draws a level tag's Template on each day from no
block, a search among its rows included. A drawn search is kept nowhere: it runs
whole on the main process while its day is on screen (`drawnSearchResults`), and
again about a second after writing pauses.

**The probe** (`audit/day-template-search.spec.ts`, on the Mac under the measuring
lock, the build's model set aside, 2026-12-16): a folder grown to 102,597 blocks
with `pnpm grow-workspace`, a tag whose Template holds a plain row and a search for
a word some 4,500 blocks hold, chosen for every day in Settings › Calendar; the day
opened is the busiest, 14 rows. For scale: a frame is 16 ms, a wait reads as slow
from about 100 ms, and the budgets' ceiling for one hold of the main process is
250 ms.

| Step | Felt | Longest hold | Statements | What the Template adds |
|---|---|---|---|---|
| The day opened, no tag on the level | 161 ms | 16 ms | 329 in 7 ms | — |
| A day with a Template search, opened | 177 ms | 32 ms | 356 in 36 ms | `get_drawn_template` 6 ms, `execute_drawn_search` 29 ms |
| The same day opened again | 180 ms | 31 ms | 331 in 36 ms | `get_drawn_template` 3 ms, `execute_drawn_search` 28 ms |
| The drawn search opened on its 200 first results | about 110 ms and the probe's own 500 ms wait | 14 ms | 880 in 3 ms | none: the rows are those the first run answered |
| A row written below the drawn rows | the row lands as any row; the search follows a second later | 74 ms | 1,172 in 103 ms | `get_drawn_template` 2 ms, `execute_drawn_search` twice, 43 ms each |
| The Calendar opened, a tag on every day | 159 ms | 13 ms | 64 in 3 ms | nothing: no day is asked what it draws until it is on screen |

A day's open costs 16 ms more with a Template search, one frame, and the hold stays
under two frames. The drawn rows themselves cost one call of 3 to 6 ms (a savepoint,
the broadcast for the one day, a rollback).

**Findings.**

- **The run grows with the workspace.** Its largest statement, the read of every
  block the search may list, took 17.6 ms of the 29 at 102,597 blocks. A search on a
  common word would hold the main process near 250 ms at a million blocks, where a
  kept search runs on the search thread. Not measured at a million. The remedy is the
  drawn run moved to the search thread, unkept.
- **A write runs the drawn search twice** after it pauses, 86 ms in all, where once
  would do: the settle that follows a write is told twice.
- That step also shows one `execute_search_query` of 85 ms, most of it waiting behind
  the two runs. Its caller was not traced; the measured day holds two search nodes of
  its own.

The step is in no budget yet: `audit/budgets.json` takes a step with a
`pnpm test:budgets --set` run.

## A day that lists what is due on it (#1587), measured (2026-12-16)

[The plan](plans/day-search-clause.md) lets a search clause compare a date with "this
day", the date of the Calendar day the search sits on. It is named before the query is
keyed: a walk up the search's first places to the nearest day (a couple of indexed
lookups a level), and, for a drawn search, the day that draws it. "Is" on a Date field
with one day starts from the holders of the values on that day
(`DATE_HOLDERS_ON_DAY_SQL`, migration v38's two indexes), so it reads the few values on
its day and never every holder of the field.

**The probe** (`audit/day-template-search.spec.ts`, steps 7 and 8, on the Mac under the
measuring lock, the build's model set aside, 2026-12-16): a folder grown to 100,645
blocks with `pnpm grow-workspace`; a Date field, `audit-due`, held by 2,000 new rows,
their values spread over the 400 days around the measured day, 5 on it; a third
Template row, a search whose due is this day, with part 4's text search turned into a
plain row so the drawn run counted is the due search's alone. The day is the busiest,
7 rows. For scale: a frame is 16 ms, a wait reads as slow from about 100 ms, and the
budgets' ceiling for one hold of the main process is 250 ms.

| Step | Felt | Longest hold | Statements | The due search |
|---|---|---|---|---|
| A day with a Template search (part 4's step, this run) | 164 ms | 27 ms | 877 in 39 ms | none: part 4's text search, `execute_drawn_search` 24 ms |
| A day with a due-on-this-day Template search, opened | 148 ms | 30 ms | 898 in 30 ms | `execute_drawn_search` 5.4 ms |
| The same search kept on the day, opened | 155 ms | 19 ms | 927 in 28 ms | `execute_search_query` 1.5 ms, its run on the search thread |

The due search costs a fifth of part 4's text search, and no statement of the run is
among a step's five slowest. The candidate's query plan reads `idx_bpv_date_day` and
`idx_bpv_date_range` and scans no table whole (`this-day.test.ts`).

**Finding, older than this item.** Part 4's step "a row written on the day" held the
main process 523 ms in this run, past the 250 ms ceiling, where part 4's run measured
74 ms. The same probe on the commit before #1587's feature (ac636201, a folder grown
alike) held it 518 ms: whole reads of `blocks` (67 ms) and `placements` (39 ms) after
the first write of the session, which no search makes.

**Traced 2026-12-16 (#1633): the grown folder.** The app's code is the same in both
runs. The source workspace had
gained a day in 2027, and `pnpm grow-workspace` copied the calendar's last year, a year
back each copy: 2027's three blocks became 2026, 2025 and on, and the copy named 2026
sat beside the source's 2026. A Calendar with two headings of one year is a shape the
writer can't render a file at a time (`file-scope.ts`, `yearNode`), so from the save
that the day tag's choice wrote, every save rendered the folder whole on the main
process (the log's "everything rendered: a file a render alone can't scope", 490 to
530 ms), and every idle check found the files apart and rendered them whole again.
Part 4's folder, grown before that day was added, held each year once. The grow now
copies the year holding the most blocks into the years below the calendar's earliest,
so no year is held twice (`test-support/grow-workspace.test.ts`).

The probe at HEAD (8e7b402f), the same build on both folders, 2026-12-16:

| Folder | Blocks | "A row written on the day": longest hold | Statements | Whole reads |
|---|---|---|---|---|
| Grown before the fix (2026 twice) | 100,650 | 527 ms | 4,434 in 258 ms | 6 |
| Grown after the fix | 101,683 | 65 ms | 2,054 in 103 ms | 0 |

On the fixed folder every save of the run rendered its own files (24 to 61 ms on the
main process, the day tag's save in the jobs process), and no idle check found the files
apart.

## A card's picture (#1649, part 4), measured (2026-12-17)

[The plan](plans/page-icons-and-covers.md) shows each card's picture in a band at its
top, and asked for a probe before any UI: a list of cards may draw hundreds of photos,
and a phone's photo is 12 megapixels. Thumbnails were to be built only if the probe
showed them needed.

**The probe** (`audit/card-pictures.spec.ts`, `AUDIT_SPEC=card-pictures.spec.ts
E2E_APP=<build> pnpm efficiency`; in the cloud container, 4 cores, software drawing
under `xvfb`, so its frame times are the Mac's to judge and its counts carry over): a
page of 300 cards, each with a 12-megapixel JPEG as its cover (six drawn in the page,
linked under 300 names, so no two cards share an image's address; `PROBE_PHOTOS` names
a folder of real ones), its main column scrolled from top to end at 2,400 px a second,
each frame's gap, the long tasks and each process's resident memory recorded; first at
Picture None, then at Cover, twice. `PROBE_TRACE` keeps a trace of the second scroll.

| At Cover | Longest frame | Long tasks | Frames in 17 s | Peak, all processes | The window's process at rest |
|---|---|---|---|---|---|
| Plain `loading="lazy" decoding="async"` images, the first scroll | 33 ms | none | 1,006 | 1.8 GB | 1,232 MB at its end |
| The same, the second scroll | 117 to 167 ms | 147, of 52 to 167 ms | 343 to 442 | 1.8 GB | 837 MB, 3 s after |
| Copies drawn small (part 4b), the first scroll | 17 ms | none | 1,023 | 1.5 GB | 929 MB at its end |
| The same, the second scroll | 33 ms | none | 1,021 | 1.3 GB | 796 MB, 3 s after; 243 MB after a pressure signal |

At None the page held 357 MB and its scroll no long task.

**Why the second scroll held its frames.** The trace: every photo decoded whole before
it was scaled to its card (`ImageDecoder::DecodeFrameBufferAtIndex`, 67 ms each, 273 in
the scroll on the 4 decode threads), the decoded cache holding a few of 48 MB each.
Chromium draws a picture it has not shown yet blank until it decodes, which is why the
first scroll was smooth; one it has shown it never draws blank again, so a card coming
back waits for its decode, and the window's thread waited in
`LayerTreeHost::WaitForCommitCompletion` for 22 of the scroll's 25 s of long tasks.

**The fix, part 4b.** A picture over 300 KB is shown as its copy, at least 960 by 640,
drawn once on a worker in the window (`lib/card-thumbs.worker.ts`), the newest asked
first, and kept in the app's data folder (`services/card-thumbs.ts`); the main process
only writes the copy and serves it. The first open of a page draws its copies, 130 by
the first scroll's end and the 300 in 28 s more on this container, the cards' bands
holding their tint meanwhile; the first screen's pictures showed 3.2 s after Cover was
chosen, a cost paid once per picture. The window's memory at rest is a cache: a
pressure signal (`Memory.simulatePressureNotification`) took it from 796 MB to 243 MB.

**For the Mac.** The probe on the Mac judges the frames (the Mac draws on its GPU and
decodes faster) and the copies' first drawing time, with `PROBE_PHOTOS` pointing at
real photos.

**The Mac's run** (2026-12-17, a scratch build, `PROBE_PHOTOS` naming 50 camera JPEGs of
2480 by 3509, 77 MB, taken in turn for the 300 cards): the frames hold.

| At Cover | Longest frame | Frames over 50 ms | Long tasks | Peak, all processes |
|---|---|---|---|---|
| At None, the scroll | 17.7 ms | 0 | none | 1.18 GB |
| The first scroll | 17.7 ms | 0 | none | 1.71 GB |
| The second scroll | 18.7 ms | 0 | none | 0.93 GB |

The first screen's pictures showed 659 ms after Cover was chosen, and 0 ms after the
scroll stopped at the end. The window's memory fell from 1.69 GB at the first scroll's end
to 0.67 GB three seconds after the second. **The copies were not slow** (#1676, found 2026-12-18): 181 of 300 were drawn when the
first scroll ended and 246 after 300 s more, but a copy takes 70 to 190 ms on the Mac
(the cloud's 28 s for 300 is the same rate), and the queue drained in 40 s. The other 54
cards never asked: a card asks for its copy when its lazy picture fails to load, and
at 2,400 px a second some cards pass the window before their picture starts loading.
Such a card asks when it is next near the window, and its copy is drawn then, in about
90 ms. The frames never waited on any of it. The probe's wait now ends when the count
has stopped growing for 15 s.

## How this ledger plugs into the plans

The refactor plan, [`plans/efficiency-refactor.md`](./plans/efficiency-refactor.md)
(2026-10-22), takes these findings in groups that share code, each a stage
with a counting test:

| Stage | Findings |
|---|---|
| EA3 — Nothing for nothing | E5, E3's plain half, History's wait (E1), the probe's gaps |
| EA4 — The Trash from the index | E4 |
| EA5 — Statements that read what they need | E2 |
| EA6 — Every write says what it changed | E11, E9, E10, E2's whole lists |
| EA7 — The CRDT, measured | Loro at a million blocks, on the Mac and the iPhone |
| EA8 — Search kept current | E6, E1's queries |
| EA9 — The semantic index by change | E13, E12 |
| EA10 — Long lists by window | the lists that grow without bound, E18 |
| EA11 — A reload that takes what changed | E8, E14 |
| EA12 — The folder of org files | E7, the idle check |
| EA13 — Devices in sync | the CRDT between your devices, a second Mac included |
| EA14 — The Graph at a million | E3's other half |
| EA15 — The budgets | `pnpm test:budgets`, and a run at 1,000,000 blocks; EA15b the misses it found, E21, E22, E25 and E28 to E35 |

Since EA15c (2026-11-27) the budgets hold what this ledger found fixed.
`pnpm test:budgets` in `packages/desktop` runs the catalogue
(`audit/gestures.spec.ts`) on two workspaces, evalspace copied and grown
(`~/.aleph-budgets`, 9,847 and 28,397 blocks), and fails a gesture that
calls, round-trips, runs statements, writes into the folder or renders
past its ceiling and its slack; a statement that reads a large table
whole; a count that grows with the workspace for no reason the file
names; an answer or a hold of the main process past 250 ms; a live heap
carried past 1,024 MB at a million blocks. The ceilings live in
`audit/budgets.json`, each with the reads, waits and growth the code has
today, each named with its finding (E82, E83, E84) until its fix lands.
A commit moves a ceiling by running `pnpm test:budgets --set`, which
writes every ceiling from the two runs and keeps every reason, and says in
its message which ceiling rose and why; a count that fell is printed as a
note and falls at the next `--set`. A fix that removes a named read or
wait takes its entry out in the same commit. How to run it is in
`docs/testing.md`, The budgets.

The decisions it raises go to the user before code, in its Decide first.
