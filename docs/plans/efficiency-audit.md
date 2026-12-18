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
| Cmd+F and the pickers | the trash rule read the whole graph (`liveBlocks`, 9 ms on evalspace) where 40 hits needed asking | 50 ms a keystroke with values walked too | c3cec8f1 |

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

Each gesture at four sizes: a copy of evalspace (about 6,000 blocks), and
generated workspaces of 25,000, 50,000 and 100,000 blocks shaped like
evalspace (days, tags with fields and templates, clones, links, search
nodes, attachments), made by a script from evalspace's proportions. Anything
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
  History's commit, the bundle (2.3 MB on evalspace) on its interval, the
  phone's snapshot (2.7 MB, every search node run) after each settle, the
  copies in `.aleph/`, the activity log. Which of them rewrite everything
  for a one-word change.
- Timers, polls and watchers: each one's period and what it reads.

### E. A ledger, and fixes in order

`docs/efficiency-audit.md`, kept as `docs/architecture-audit.md` is: each
finding with its counts at the four sizes, its fix and its test, ordered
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

1. **EA1, the counters and the harness** (✅ shipped 2026-10-21, 75e7235c):
   the switch, the counters, the probe that prints a gesture's table, the
   workspace generator.
2. **EA2, the measure** (✅ shipped 2026-10-21): every gesture at the four
   sizes, and the code reading of D; the ledger,
   [`docs/efficiency-audit.md`](../efficiency-audit.md), written, nothing
   fixed.
3. **EA3 onward, the fixes**, in the ledger's order, a stage per group
   that shares code (refreshes, landings, whole-workspace reads,
   background writes). Planned 2026-10-22 in
   [`efficiency-refactor.md`](./efficiency-refactor.md): EA3 to EA13.
4. **The budgets**, from the counts once the fixes land.

## EA1, as built (2026-10-21)

Run it:

```sh
cd packages/desktop
pnpm package
pnpm grow-workspace --from ~/Documents/evalspace --blocks 25000 --out <dir>
AUDIT_LABEL=6k pnpm efficiency                          # a copy of evalspace
AUDIT_WORKSPACE=<dir> AUDIT_LABEL=25k pnpm efficiency   # a grown one
pnpm efficiency:report                                  # every gesture, a row a size
pnpm efficiency:report --gesture "type a word"          # one gesture in detail
```

- **The counters.** `electron/main/audit.ts` and `src/lib/audit.ts`, off
  unless `ALEPH_AUDIT=1`. With it on, the main process patches better-sqlite3's
  statements (runs, time, rows read, rows changed, and the tables a
  statement's plan scans whole), `node:fs` (writes, renames, removals, reads,
  stats and listings, by path), `ipcMain` (round trips, both ways' bytes) and
  each window's `send`; `auditCall` counts each call through `aleph:invoke`,
  `auditGit` History's git commands, `auditSend` the semantic worker's
  messages. Work is filed under its scope, carried by an `AsyncLocalStorage`:
  `ipc:<channel>` for a call, or the background job's name (`org-save`,
  `idle-check`, `snapshot`, `history-commit`, `history-bundle`,
  `watch-reload`, `captures`, `layout-copies`, and the ticks `watch-poll`,
  `captures-poll` and `activity-sample`, whose work is counted but never
  keeps a probe waiting). A window
  installs React's developer-tools hook before react-dom loads and walks
  each commit for the components whose function ran (production keeps
  their names), and counts data-version bumps by topic, the listeners each
  reached, long tasks and long animation frames. Read through
  `globalThis.__alephAudit` and `window.__alephAudit`: `take`, `reset`,
  `quietFor`.
- **The sizes.** `scripts/grow-workspace.ts` repeats the source's Library
  rows and its calendar year, each copy with ids of its own and a year
  further back, until the file holds the blocks asked; Home, the tags,
  fields and options, and the attachments stay one, shared. Evalspace's 5,473
  blocks give 5,076 a copy: 25,772, 51,157 and 101,917 blocks for the three
  sizes, files of 10, 19 and 39 MB. The proportions are evalspace's exactly,
  with one schema, as a workspace grows by writing.
- **The probe.** `audit/harness.ts` clones the folder, opens it in the
  packaged app hidden, and measures each gesture: counters reset, the
  gesture, a wait until both processes have been quiet 1.5 s (the save, a
  second after the last write, is the gesture's), the counters taken with
  each process's CPU time. A gesture that saved is followed by its save's
  later work, measured as `<gesture>, after`: the phone's snapshot once
  saves pause 10 s, the idle check and History's commit at 30 s. The open
  waits for the semantic index's first build before its `after`, since a
  workspace in use has one. `audit/gestures.spec.ts` holds the catalogue;
  `audit/targets.ts` finds what the gestures act on by the file's shape (the
  node with the most rows, the busiest day, the most used tag). Results go
  to `audit/results/<label>.json`, kept out of git. `AUDIT_APP` names
  another build of the app, so a probe can run beside an Aleph in use
  without `pnpm package` replacing it:
  `electron-builder --mac --dir -c.directories.output=<dir>` after
  `electron-vite build`.
- **100,000 blocks** runs alone, by hand, with the machine otherwise quiet:
  the app holds the index in memory, about 500 MB, which the vitest guard
  doesn't cover.

## Your answers, 2026-10-21, the evening

Asked with the worst case in view (a decade of daily notes or a large
import, years of History, the folder in iCloud with the phone and a second
Mac, multiplayer later), after the first numbers: "i don't want aleph
failing on people months or years after they've decided to commit to it."

1. **Scale: 1,000,000 blocks**, every gesture a quarter second or less.
   Everything is paged and stored per node, the index included; nothing a
   gesture does reads the whole workspace.
2. **The file: a folder of .org files.** A save writes only the files that
   changed. Emacs reads them all; links across files work as org-roam's do.
   The single file goes. This reverses P2's Decide first, answered
   2026-10-05 (one file, at a target of 100,000 blocks, before the folder
   moved into iCloud and before the phone); confirmed after the question
   was put again with the numbers: a single file of about 390 MB at the
   target, rewritten and uploaded at every save, and slow to open in Emacs.
3. **The phone gives up nothing: always current.** The desktop works out
   which search nodes a write could change and reruns only those; the
   snapshot is written as what changed.
4. **Live search gives up nothing.** A write re-tests only the blocks it
   touched against each query on screen; a query that can't be checked that
   way reruns when writing pauses. The same machinery keeps the phone's
   results current (3).
5. **The phone will edit.** Planned since phase 2's question 7
   (2026-10-14: read-only apart from capture for phase 2, editing with
   phase 4's sync); your reminder the same evening. The folder, the
   snapshot written as what changed, and a reload that takes only the
   changed headings are designed for two writers from the start: the
   desktop and the phone changing the same workspace through iCloud.

The refactor is planned once the ledger is written.

## Notes for the refactor plan (2026-10-21, the night)

What the conversation after the answers established, for the session that
writes the refactor plan. Each item is an input to a decision still to be
put to you, with what it would reverse.

**Your standing words.** "i only really care about the target … i care
about Aleph in the very long run." "Plain text is the principle; org was
just me trying to leverage existing syntax and parsing": you would drop Org
for another plain-text format that is safer and forces no significant
trade-off. "i'm ok with reverting past decisions", and every conflict with
a recorded decision, or with a fundamental principle, is raised before it
is followed.

**The format: Org or another plain text.** Compared on what Aleph needs,
Org holds identity (`org-id`), typed fields (property drawers), timestamps,
task states with their closing time, and notes apart from children in one
documented standard, with independent readers (Emacs, pandoc, Beorg and
Plain Org on the iPhone). Markdown has no standard for any of them: each is
one dialect's convention (Logseq's, outl's), identity needs an `id::` line
or a sidecar matched back by heuristics, and other tools read the text with
its outline's meaning lost. Org's one cost is its drawer: an ID takes three
lines (`:PROPERTIES:`, `:ID:`, `:END:`), folded to one in Emacs, shown whole
elsewhere, where a dialect's `id::` takes one. Claude's recommendation:
keep Org; the audit's costs come from one file and from the index's
queries, and no format change removes them. Yours to decide in the plan.

**Trimming the drawers, losing nothing.** In the 25,000-block copy
(evalspace's proportions) drawers are 72% of the file's lines, 98% of them
holding only `:ID:`, `:CREATED:` and `:UPDATED:`, and 77% of blocks have
`:UPDATED:` equal to `:CREATED:` at the minute, which is Org's precision.
Three trims: `:UPDATED:` written only when its minute differs; the creation
time carried in a time-ordered ID (UUIDv7) for new blocks, `:CREATED:`
written only when it differs from the ID's time (an import, a copy keeping
its date; Emacs alone then shows no stamp, the companion can); `:ID:` kept,
since a second writer and phase 4 depend on identity in the file. A typical
block goes from five drawer lines to three, the file about a quarter
shorter. They amend CLAUDE.md's serialization rule 1 and the row ids and
times decision of 2026-09-29, so they are put to you. A gap the trims
don't touch: the trash list with its rows, graph positions and image widths
live in `.aleph/` (V2, 2026-10-20), outside the org files; whether the files
should hold them, the Trash above all, is a decision.

**One file or a folder, again.** Splice-writing only the changed bytes (an
idea from another session) doesn't save the single file at the target: an
edit that changes the length shifts everything after it, a crash-safe write
goes through a temporary file and a rename (the whole file), iCloud most
likely uploads whole files, History keeps every version whole, and Emacs
opens the file in 4.6 s at 25,000 blocks and 10.6 s at 100,000 (walking its
123,000 headings, 6.4 s); at 1,000,000 blocks, about 390 MB. The folder is
needed for the target; its own design task is a move across two files that
stays whole if the app stops between the writes (rule 3: a second heading
with a loaded ID becomes a copy).

**Two writers through iCloud.** The known answer is one append-only log per
device in the synced folder: no file has two writers, so iCloud never makes
conflict copies, and each device merges the others' logs
([tonsky](https://tonsky.me/blog/crdt-filesync/)). outl does exactly this
over iCloud Drive, Markdown as the source of truth, Kleppmann's tree CRDT
with moves, a log per device, IDs in a per-page JSON sidecar (block
properties stay in the file as `key:: value`); its notes record the cost of
matching blocks back to IDs after an outside edit, among them a repair that
deleted 708 blocks ([outl](https://github.com/outlmd/outl)). Loro implements
the movable-tree CRDT with Swift bindings
([loro-swift](https://github.com/loro-dev/loro-swift)); Automerge has Swift
too. Aleph's capture files are a first form of it. Inputs to decide: the
phone writes only its own log and the desktop applies it, which keeps phase
2's "the phone never writes the org file" literally true, its cost a phone
edit reaching the files only while a desktop runs, as captures do; a second
Mac, two desktops writing the files (one owner, or a merge by heading as
live reload does); and the source of truth, the logs as transport applied
then deleted (CLAUDE.md's first rule holds) or the CRDT as truth with the
files a projection (phase 4's open question).

**Live search and the snapshot kept current.** Incremental view
maintenance: TanStack DB compiles queries into differential-dataflow
pipelines (d2ts), about 0.7 ms to update one row of a sorted 100,000-item
collection ([TanStack DB](https://tanstack.com/db/latest/docs/overview)).
First approach for Aleph: re-test a write's touched blocks against each
query in SQL, with indexes; d2ts for what SQL can't update by delta.

**The walks.** A closure table measured 0.3 ms against 12 ms for a
recursive walk in one case study; Aleph's walk of every live block runs
13 ms at 6k and 282 ms at 100k per write (E2).

**A folder at scale elsewhere.** org-roam users report 6–7 minutes to build
10,000 files and about a minute a launch; Obsidian grows sluggish near
100,000 notes, the graph switched off. Aleph's kept index must check files
by size and modification time and parse only the changed ones, never all
of them.

**iCloud.** Whole-file uploads are likely (forum reports only); iOS doesn't
download new files on its own; reads and writes need `NSFileCoordinator`;
one 2025 report has a metadata query seeing only its folder's direct
children; outl keeps its sidecars undotted because iCloud "drops dotted
paths during cross-device sync", which `.aleph/snapshot.json` must be
checked against on the phone.

**Logseq**, the cautionary case: it moved its store to SQLite after large
graphs froze, and its two-way Markdown mirror was still unshipped in May
2026. Files stay canonical at the target only if the index carries the
speed and the files carry only what changed.

**Decisions the plan puts to you**, each with what it reverses: the format
(Org, recommended); the drawer trims (rule 1, 2026-09-29); what the files
hold besides the graph (V2, 2026-10-20); phone editing through a log per
device (phase 2's decided list, question 7); a second Mac; the source of
truth with logs (CLAUDE.md's first rule, phase 4); the Graph at 1,000,000
blocks; the semantic index's first build at 1,000,000 blocks, about 20
hours of CPU.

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
