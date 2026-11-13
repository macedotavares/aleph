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

## EA15b, fix

Each gesture past a quarter second at a million, in the order you'd meet it:
typing and row gestures first, then views, then rare large changes. Each fix
lands with a test that counts, as in EA3 to EA14, and the probe confirms it at
100k and a million. A fix with a design choice comes back to you before code.
E22's has one already: a value's label is written in the file
(`:iniciativa: [[id:…][Phase 1 — Local single player]]`), which is how Emacs
shows the name, so a rename rewrites every file holding such a value. Whether
the files keep the label, and when they catch up after a rename, is yours.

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

Claude's calls, written here for you to overturn:

- The million's History is its last 100 versions grown. Every version of
  showoff's, grown to a million, would be several GB to measure nothing more.
- Workspaces in a local folder outside iCloud, deleted after the run.
- The snapshot is M6's: measured and ledgered, out of the budgets.
- The budgets' shape, as in EA15c.
