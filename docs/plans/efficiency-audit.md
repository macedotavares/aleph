# Efficiency audit: no read or write the work doesn't need

Your ask, 2026-10-21: "a complete audit of the app's code to make sure
that no such unecessary read/writes remain. Noticeable or otherwise." Aleph
efficient by measure, with the feel following from it, and especially at
sizes where "some issues like this might become apparent only once the
graph grows."

## What counts as waste

- **A read** (an IPC call, a SQL statement, a file read, a re-render)
  whose answer was already known, goes unused, or covers more than the
  change that asked for it.
- **A write** (SQLite, the org file, a file in `.aleph/`, History, the
  activity log) that changes nothing, or rewrites more than changed.
- **A cost that grows with the workspace** for a gesture whose effect
  doesn't: an arrow press, a keystroke or a toggle should cost the same in
  a workspace of 6,000 blocks and of 60,000.

## What this session found (the shape to hunt)

| Found | Waste | Cost | Fixed |
|---|---|---|---|
| Arrows through the Tags page | leaving a tag row refreshed everything, its name unchanged | 400 to 600 ms a tag, 90 property reads for 10 presses | 2026-10-21 |
| Any global refresh | every row re-read its properties and landed the read with a synchronous whole-outline render, changed or not | one full render per row: grows with rows² | 2026-10-21 |
| Cmd+F and the pickers | the trash rule read the whole graph (`liveBlocks`, 9 ms on showoff) where 40 hits needed asking | 50 ms a keystroke with values walked too | 02aa9d44 |

Each was invisible in code review and plain in a count.

## The method

### A. Count everything, per gesture (instrument)

A dev-only switch (`ALEPH_AUDIT=1`) that records, per gesture:

- **IPC**: each channel's calls, time and bytes, both ways (the
  `aleph:invoke` and `aleph:invoke_many` handlers).
- **SQL**: each statement's runs and time (`db/statements.ts` and every
  `db.prepare`), and the query plan of any that scans a large table whole.
- **Files**: every write and rename, its path, bytes and caller: the org
  file, `.aleph/` (snapshot, trash, settings, widths, positions, bundle),
  History's repo, the activity log.
- **The renderer**: React commits and their time per component (the
  Profiler API), data-version bumps with their topics and caller, long
  tasks and long animation frames.
- **Idle**: what runs with nothing pressed for a minute (the watch poll,
  the activity log's idle sample, the history bundle's interval, the
  snapshot after saves settle).

A probe harness drives the packaged app hidden (the scratch-probe recipe)
and prints one table a gesture.

### B. The gestures

Open a workspace (kept index, and rebuilt); open a page, a day, the
continuous calendar, Tags, Properties, the Library, the Graph, the Trash;
arrows up and down, fast; type a word; Enter, Tab, Shift+Tab; open and
close a row; Cmd+Opt+→ and ←; Collapse All; Cmd+F typing; a picker
typing; tag a row; set a field; drag a row; paste rows; undo and redo;
delete and restore; a save settling; a live reload; a phone capture
filed; a minute idle.

### C. Four sizes

Each gesture at four sizes: a copy of showoff (about 6,000 blocks), and
generated workspaces of 25,000, 50,000 and 100,000 blocks shaped like
showoff (days, tags with fields and templates, clones, links, search
nodes, attachments), made by a script from showoff's proportions. Anything
whose counts or time grow with size while the gesture's effect stays the
same is a finding. 100,000 blocks doesn't fit under the test memory guard
(a load took about 500 MB): it runs by hand, alone, under a watchdog with
a higher cap, and its numbers go in the ledger beside the others.

### D. Read the code for what the gestures miss

- The 41 refreshes of everything (`bump()` with no topic): each one
  narrowed to what its write changed, or its reason written beside it.
- The 4 hooks that land a read with a synchronous render
  (`useTravelLanding`: properties, references, search results, the
  landing itself): a read that changed nothing changes nothing.
- The 12 listeners of `GRAPH_CHANGED_TOPIC`, which every write bumps: each
  one's need for every write, the settled topic, or a narrower one.
- Every read of the whole workspace (`liveBlocks`,
  `listSemanticDocuments`, `readTrailGraph`, `canonicalParents`, the
  search nodes' queries): who calls it, how often, and whether a narrower
  read answers.
- What each row asks on mount (`OutlineItem`'s hooks): one call a row, or
  one a list.
- The writes after a save: the org file (P2 writes only what changed),
  History's commit, the bundle (2.3 MB on showoff) on its interval, the
  phone's snapshot (2.7 MB, every search node run) after each settle, the
  copies in `.aleph/`, the activity log. Which of them rewrite everything
  for a one-word change.
- Timers, polls and watchers: each one's period and what it reads.

### E. A ledger, and fixes in order

`docs/efficiency-audit.md`, kept as `docs/architecture-audit.md` is: each
finding with its counts at the three sizes, its fix and its test, ordered
by cost times how often it runs. Each fix is one commit with a test that
counts (IPC calls, statements, bytes written for a gesture), as
`e2e/tags-page-keys.spec.ts` counts property reads; counts don't flake
the way timings do.

### F. Budgets that stay

The gestures' counts at the end become budgets: an on-demand suite
(`pnpm test:budgets`) that runs each gesture on the 25,000-block workspace
and fails when a gesture reads or writes more than its budget. Run by hand
before a release, as the tests are today, kept out of the build.

## Stages

1. **EA1, the counters and the harness**: the switch, the counters, the
   probe that prints a gesture's table, the workspace generator.
2. **EA2, the measure**: every gesture at the three sizes, and the code
   reading of D; the ledger written, nothing fixed.
3. **EA3 onward, the fixes**, in the ledger's order, a stage per group
   that shares code (refreshes, landings, whole-workspace reads,
   background writes).
4. **The budgets**, from the counts once the fixes land.

## Your answers, 2026-10-21

1. The sizes: 25,000 and 50,000 blocks, and 100,000 too, measured by hand
   outside the test guard (section C).
2. The background writes (the phone's snapshot, History's bundle):
   measured and ledgered with the rest; their fix is planned from the
   numbers.
3. The counters stay in the app, off by default, behind `ALEPH_AUDIT=1`,
   so a later session measures a change the same way.
4. Live search: measured like the rest; a change to its design comes back
   to you as a question.
