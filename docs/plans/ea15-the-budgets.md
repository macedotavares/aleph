# EA15: the budgets, and a run at a million blocks

The efficiency refactor's last stage ([`efficiency-refactor.md`](./efficiency-refactor.md),
EA15; the ledger is [`../efficiency-audit.md`](../efficiency-audit.md)). Planned
2026-11-13. In order:

1. **Measure** (EA15a). The probe runs every gesture again on today's build, at
   6k, 25k and 100k, and then once at a million blocks, two sessions sharing the
   folder. Nothing is fixed in this part.
2. **Fix** (EA15b). Every gesture that misses a quarter second at a million gets
   a fix and a test that counts, as EA3 to EA14 did.
3. **Hold** (EA15c). The counts the fixes reach become budgets,
   `pnpm test:budgets`, which fails when a later change reads or writes more.
4. **Wait well** (EA15d). A wait no fix can cut gets a designed state: the
   window at launch while a workspace opens (the backlog's 34929b34), and a
   computer's first join of a workspace another has seeded.

## Where things stand (2026-11-13)

**The probe last ran whole on 2026-10-29** (EA12b), at 6k, 25k and 50k. Since
then, each of these measured its own part, and none has run the whole
catalogue: the drawer trimmed (EA12c), History by month (EA12d), the document
your devices share (EA13; 2 to 4 ms added to a keystroke's later work), the
kept graph's triggers on every write (EA14b), the calendar picker's day counts
(v27), the page change (E23).

**Aleph has never opened a million blocks.** EA7 built its documents from an
index, and EA14 drew a million nodes from a graph made for its measure. So the
first open at that size, a second computer's join, the semantic index's first
build and the phone's snapshot there are projections from 100k.

**Known misses.** Each is past a quarter second at 100k already, and grows
with the workspace or with the size of a change:

| | What you'd meet | At 100k | At a million, projected |
|---|---|---|---|
| E22 | A word typed in a node many values name: Phase 1, named by 12,906 rows in the grown workspace | 1.4 s a save, the window waiting | about 14 s |
| E21 | Another device's large change arriving: a write of 34,543 rows, measured on a Reset layout (which since E24 no longer reaches the other devices); a tag deleted from the rows that carry it takes alike | 5.5 s, 0.16 ms a row | 16 s for a change of 100,000 rows |
| E25 | A second after a large write of your own, the document's log step | seconds | tens of seconds |
| Appears as a field | Tab or a paste on a day, cold: every Date value in the workspace tested (backlog b831dd94) | 114 to 123 ms | about 1.2 s |
| E27 | A run of the Graph's layout at a million nodes | none | 4 to 8 holds of 100 to 160 ms in 90 s |

E26 (SQLite's page cache at its default 2 MB) is to check: a write of 500,000
rows by id took 15.4 s, 8.2 s with 64 MB.

**The phone's snapshot is M6's.** `.aleph/snapshot.json` is 3.4 MB at
showoff's size and is written whole after every pause in writing: about 600 MB
at a million. M6, next in the queue, retires it. EA15 measures it and leaves it
out of the budgets.

## EA15a, measure

The catalogue (`audit/gestures.spec.ts`) gains what was built since
2026-10-29, and a case for each known miss:

- a word typed in the node the most values name (E22);
- a large write of your own: a tag deleted with its rows' values (E25), and a
  paste of 1,000 rows;
- a second session in the folder: its first open, which joins the document,
  then its takes of the first session's writes, the large one included (E21);
- the calendar picker, Move to…, Cmd+K, Settings opened;
- the Graph: open, a drag, the local graph at depth 2;
- a first open with no index, and a relaunch on the kept index, timed apart.

**Sizes.** 6k, 25k and 100k grown from showoff as before, each with History
grown. Then a million, by hand, once: grown with the last 100 versions of
History; opened with no index; relaunched on the kept index; the catalogue; a
second session joining and taking; memory per process at every gesture's end.
The semantic index's first build is measured right after the first open, as
the probe measures it at every size (`open, index built, after`), so it shares
the CPU with nothing the gestures time; the second session builds its own as
it joins.

**The probe's additions** (built 2026-11-13): the main process's longest hold
over each gesture (`held`, an event-loop delay monitor), so a take or a log
step that holds Aleph shows whatever ran it; each statement's reads of the
large tables whole by the rule `statement-scans.test.ts` holds, moved to
`db/whole-scans.ts` and shared; a second session on the folder (`joinPeer`),
counted from before the first session's gesture to its own quiet.

**Where it runs.** A packaged build kept apart from your Aleph, hidden
(`ALEPH_BACKGROUND=1`), from this session in the background (a launchd job
can't read `~/Documents`). Workspaces sit in a local folder outside iCloud and
are deleted after: a million is about 390 MB of Org, and iCloud's upload of it
is outside what the probe measures. Two sessions on this Mac stand for two
Macs (your answer of 2026-11-04: no second Mac).

**Time and room.** From EA5's run, the three sizes take about 2.5 hours. A
million adds about 10 minutes to grow, a first open of roughly 3 to 4 minutes
(17.4 s at 100k), an hour or two of catalogue, and the semantic first build,
about 2 hours on half the cores (12 minutes at 100k). The disk has 75 GB free;
the index, document and History of a million should take under 10 GB. Memory
is the limit: 16 GB, and EA11's 100k run failed for lack of it while the Mac
was in use.

**Out of it.** The ledger gets every gesture at the four sizes and the
million, each miss a finding with its cause, and the roadmap's EA paragraph
the million's numbers.

**Measured, 2026-11-14.** The run went overnight from the session, on a
quiet Mac. 6k, 25k and 100k ran whole. A million grew (3.3 GB) and didn't
open: the main process ran out of memory 5¾ minutes into the first open
(E28). 500k ran in its place until a tag deleted from 22,825 rows: a minute
after it, a worker thread ran out of the same memory and Aleph quit, before
the Graph and the relaunch. The ledger has every gesture at the four sizes
([EA15a, measured](../efficiency-audit.md#ea15a-measured-2026-11-14)), the
new findings E28 to E35, and E21 and E22 measured again. Every row gesture
still answers in its first commit, within 52 ms at 500k. What misses is the
main process's hold after the answer, which the next key waits for.

## EA15b, fix

Each gesture past a quarter second at a million, in the order you'd meet it:
typing and row gestures first, then views, then rare large changes. Each fix
lands with a test that counts, as in EA3 to EA14, and the probe confirms it at
100k and a million. A fix with a design choice comes back to you before code.
E22's has one already: a value's label is written in the file
(`:iniciativa: [[id:…][Phase 1 — Local single player]]`), which is how Emacs
shows the name, so a rename rewrites every file holding such a value. Whether
the files keep the label, and when they catch up after a rename, is yours.

**The misses EA15a found, in the order you'd meet them** (the ledger's
findings; each a part of EA15b with its own commit and counting test, as
EA12 to EA14 went in parts):

1. E30, a save renders its whole file: any row gesture in a large file.
2. E22, a word typed in a node many values name.
3. E33, a large write of your own (a paste of 1,000 rows, a tag deleted
   from many rows), and E25 after it.
4. E31, a live reload of a large file.
5. E34, a long list's length counted at every open; E35, the first
   calendar picker after a load.
6. E32, a relaunch's settle passes, its 12,614 rewritten rows checked
   first.
7. E21, another computer's large change taken in one pass.
8. E28 and E29, the first open and a join: out of the main process.

Three of them hold a design choice, Decide first's questions 3 to 5.

## EA15c, the budgets

`pnpm test:budgets` runs the catalogue on the 25k workspace and on the 6k one,
by hand before a release, out of the build. Per gesture, it fails when:

- a count passes its ceiling: IPC calls and round trips, statements, bytes and
  files written into the folder, renders. The ceilings are EA15b's counts, with
  no margin, since counts repeat run to run;
- any statement reads `blocks`, `placements`, `block_properties` or
  `block_property_values` whole (the audit's plans, as
  `statement-scans.test.ts` asks them);
- a count differs between 6k and 25k: it grows with the workspace. A gesture
  that shows more on a grown workspace by its growth alone (a day's other
  years, which the grown copies repeat) is named in the suite with its reason;
- the felt time passes 250 ms, or a process's memory passes the ceiling the
  million's run sets. Times move with the Mac's load, so they fail only past
  the target itself; their numbers are printed every run.

A gesture added to Aleph later joins the catalogue and takes a budget in the
commit that adds it.

## EA15d, waits no fix can cut

Your answer of 2026-10-24 gave a designed loading state to any gesture the
budgets find can't make a quarter second. Typing and a row's gestures can't
take one: your rule (2026-10-24, the same day) is that they always feel
instant. So EA15d holds the waits whose work no fix shortens:

- the window at launch, with something in it while the workspace opens
  (34929b34): opening, waiting on the folder, a rebuild that takes a while,
  opened, failed;
- a computer's first join of a workspace another has seeded (EA13's question
  10): the files' load, then the join, as two phases of the same state;
- a view still past the view gate's 300 ms after EA15b, if the million finds
  one.

Its states and motion are planned with you once EA15a's numbers say how long
each wait is. Nothing is built before.

## Decide first

1. **What EA15 does with a gesture that misses at a million.** Fixed in
   EA15b before the budgets (EA15 grows from M to L or XL, M6 and M7 start
   after it), or the budgets set now with each miss filed for later.
   **Your answer, 2026-11-13: fixed in EA15**, before the budgets. EA15
   grows, and M6 and M7 start after it. This narrows your answer of
   2026-10-24: a loading state is for a wait no fix can cut (EA15d), and a
   typing or row gesture that misses is fixed.
2. **When the million run uses the Mac.** It needs about 5 to 7 hours of a
   Mac left alone, with this session open. **Your answer, 2026-11-13: when
   you leave the Mac.** You say when you're leaving for an evening or a
   night, and the session starts the run in the background, the Mac kept
   awake. The probe's new gestures are written first.
3. **How a save writes a large file** (E30, first in the order you'd meet
   it). Today a row you move answers at once, and then Aleph writes the
   whole file the row lives in. A key pressed meanwhile waits: about 0.15 s
   for a 1.3 MB file (estimated), 0.4 s for 4.9 MB, 2 s for 24 MB (a frame is 16 ms; a
   wait feels slow from about 100 ms). Both options look the same inside
   Aleph. They differ in the folder you read in Emacs. Your case: ✅ Tasks
   and Done live in `library/2026-10.org`, 1.3 MB today, and Done grows
   with every item finished.

   | | By heading | Large pages in files of their own |
   |---|---|---|
   | What changes | A save writes only the headings that changed into the text Aleph last wrote | A page past a size moves out of its month's file into one of its own |
   | The folder | as today | more files; a page that grows past the size moves file |
   | Work | M | L, with a new load version |
   | What can break, and what catches it | a written file differing from a full render: `org-writer.test.ts` holds every file to one after each save | the folder's layout rules: the folder tests, and a load of every old folder |
   | Later | the live reload's fix (E31) cuts files by heading the same way | every per-file cost stays bounded: save, idle check, reload, History, iCloud's upload of the whole file (unmeasured) |

   Recommended: **by heading**. It ends the wait with no change to what you
   read in Emacs, and E31 reuses it. Files of their own can follow if
   iCloud's upload of large files shows up as a cost.
   **Your answer, 2026-11-14: by heading.** A save writes the headings
   that changed into the text Aleph last wrote; the folder stays as you
   read it. The whole file still goes to disk and to iCloud at each save.
4. **Where the first open, a join and a large take run** (E28, E29, E21).
   Today the first open of a workspace with no index freezes Aleph for 21 s
   at 100k and 2 minutes at 500k, and at a million it runs out of memory
   and quits. A second computer's first join freezes it for 36 s at 100k
   and 4 minutes at 500k. Your case: a second Mac opening showoff for the
   first time, or a rebuild after an update. Aleph's main process and its
   threads share one ceiling of about 4 GB; a separate process has its own.

   | | A process of their own | Slimmed, in the main process |
   |---|---|---|
   | What changes | The load, a join and a large take run in a utility process, as the semantic index does, and hand the index over when done | They read the folder file by file and write the index in slices, with pauses between |
   | What you see | Aleph answers throughout, and the window can show how far it got (EA15d) | Aleph answers between slices; the wait is as long |
   | Memory | a ceiling of its own | the shared 4 GB, which a larger workspace meets again |
   | Work | L | L |
   | What can break, and what catches it | the handover of the index between processes: `kept-index.test.ts`, the probe at a million | slices that leave the index half-built at a quit: the load tests |
   | Later | EA15d's progress, and M6's document work on the phone's side | each new large job needs slicing too |

   Recommended: **a process of their own**. Only a separate process gets
   past the shared 4 GB, and the progress EA15d shows needs the main
   process free.
   **Your answer, 2026-11-14: a process of their own.** The first open, a
   join and a large take run in a utility process that hands the index
   over, the job `rebuild-behind.ts` runs on a thread today moved there.
   Whether a million then runs once open (the session, the search thread
   and the snapshot's thread share the 4 GB) is the probe's to say after
   the fix, and a miss comes back to you.
5. **What a rename does to the fields that name the node** (E22). Today a
   word typed in a node that many rows name in a field rewrites the name
   in every one of them, in the index and in the files: 0.2 s in showoff
   for `terminado` (762 values), 18.5 s at 100k for Phase 1 (12,906
   values), and 9 minutes at 500k. Your case: renaming
   "Phase 1 — Local single player", which every backlog item's
   `iniciativa` shows.

   | | The name kept by the node, files caught up after | The name kept by the node, files with no label | Every value's label rewritten in pieces |
   |---|---|---|---|
   | In Aleph | the new name everywhere at once; a rename writes one row | the same | the new name reaches the rows in pieces |
   | In Emacs | the old name for a few seconds after you stop typing | `id:0193…` where the name was | the old name for a while |
   | Work | M to L | M | M |
   | What can break, and what catches it | a file holding an old name read back as a rename: a load takes the node's name, held by the load tests | rule 4 (the file outlives the app) | the saved searches still re-test every holder: E22 shrinks and stays |

   Recommended: **the name kept by the node, files caught up after**. The
   wait ends in Aleph, Emacs keeps the names, and no saved search re-tests
   a row whose only change is a name.
   **Your answer, 2026-11-14: the name kept by the node, files caught up
   after.** A rename writes one row; Aleph shows the new name everywhere
   at once, and the files holding a value that names the node catch up
   once the writes pause. A load takes a node's name from its own
   heading, whatever label a value carries.

Claude's calls, written here for you to overturn:

- The million's History is its last 100 versions grown. Every version of
  showoff's, grown to a million, would be several GB to measure nothing more.
- Workspaces in a local folder outside iCloud, deleted after the run.
- The snapshot is M6's: measured and ledgered, out of the budgets.
- The budgets' shape, as in EA15c.
