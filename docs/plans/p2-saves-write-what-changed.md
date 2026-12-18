# P2 — Saves write what changed

`docs/roadmap.md`, phase 1, P2: "The flusher serializes the whole index into
the whole file. A writer that rewrites the headings that changed, or a file
split by subtree." `TASKS.md`, Next up: "a save writes the headings that
changed. Today it rewrites the whole file one second after the last write."
The phase's goal: at 100,000 blocks, "a read or a write costs what it
touches." Planned 2026-10-05.

**Status: shipped 2026-10-05.** Where the build differs from the text below
is under As built, at the end.

## Answered (Miguel, 2026-10-05)

1. **One `.org` file.** The roadmap's other shape, a file split by subtree,
   is out.
2. **Shape A**: a save renders what changed (below). Shape B, the full
   render in a worker, is out.
3. **Catch-up per heading for an edit made outside Aleph goes with live
   reload.** Until then, "make sure we warn the user of what happened and
   let them decide": Aleph never loads or overwrites an outside edit without
   asking (An edit made outside Aleph, below). This replaces P1's answer 2,
   where the file won and the index's version went to a recovery file
   without a word.

## Measured

`pipeline-perf.test.ts`'s tagged workspace at 100,000 blocks (22 MB),
2026-10-05, in Node on the author's Mac, three runs:

| A save, step by step | Time |
| --- | --- |
| Read the index (`loadSerializeData`, twelve bulk queries) | 420–600 ms |
| Build the text (`serialize`) | 250–310 ms |
| Write the temp file and rename it | 13–15 ms |
| Hash the text | 18–21 ms |
| Record the file's state (`recordOrgFile`, which scans every block id) | 30–34 ms |

A save runs on the main process, one second after the last write. Every
request from the window waits behind it, so a keystroke made as a save
starts waits up to a second. Reading and building are 95% of it. One file
written by temp-and-rename is written whole, so writing and hashing it,
about 35 ms, is the floor of any save in this shape.

## What it is

A save reads the rows that changed, renders the headings they touch, takes
every other heading's text from the last save, and writes the file. The
target: a one-row edit saves in under 100 ms at 100,000 blocks, from
0.5–1 s today. The file is byte for byte what today's writer would write;
the tests hold the two equal.

## The shapes compared

| | A: render what changed (chosen) | B: the full render in a worker |
| --- | --- | --- |
| Main process, one-row edit at 100,000 | under 100 ms | 20–40 ms (handing the text back) |
| CPU per save at 100,000 | under 100 ms | 0.5–1 s, as today |
| Byte identity | held by one renderer and the checks below | unchanged code |
| Live reload gets | the text of every heading as last written | nothing |
| Size | L | S |

## The model

The writer keeps the serializer's input, `SerializeData`, in memory for the
session, with the per-block facts its derived parts are built from: each
block's links out (from its text, its saved query, its values), its parents
in insertion order, and its field rows. A save patches the model:

1. It takes the ids the triggers recorded (below).
2. It drops what those blocks gave the model, and reads their rows again
   through the same queries the full read runs, limited to those ids.
3. It adds what they give now, and updates the derived parts: the link
   counts, the child lists, the home placements, the value lines.
4. It reads the small global parts in full every save (the definitions and
   their drawer keys, the tags' colours, Extends and task settings, the
   Required marks, the preamble), and compares them with the last save's.

`loadSerializeData` becomes the model's full read, so there is one
derivation, and it keeps its signature for its callers.

About 150 MB at 100,000 blocks, most of it the text. The full read holds as
much for the length of every save today.

## One renderer, one walk

`serialize.ts`'s `writeBlock` renders a heading's own lines and walks the
tree. The two split:

- **The renderer**: a placement's own lines, without the stars. The heading
  with its task keyword and tags, the planning line, the drawer, the note.
  For a placement that isn't the block's home, the one link line. A
  definition's heading under Properties and a tag's heading under Tags are
  renderers of their own, as they are today inside `writeBlock`.
- **The walk**: from Root, in child order, prefixing each placement's stars
  by its depth. It prunes empty calendar subtrees, skips an unnamed tag and a
  blank definition, and collects `written`, as today.

`serialize()` keeps its signature: the walk with every placement rendered.
The writer runs the same walk over its model, every save, with a cache of
own lines by placement: a placement whose block didn't change takes its text
from the cache. Both run the same functions, so they can't disagree on a
byte.

Own lines carry no stars and no children. A subtree that moves takes new
stars at the walk, and a block whose home moves (filing into the Library
moves it there) renders only its own placements again: its full heading at
the new home, a link line at the old one. Its subtree follows at the walk.

## What tells it what changed

Temporary triggers on the main connection write the ids of the rows they
touch into a temporary table, `org_changes`, on the tables the writer reads
per block: `blocks`, `trash`, `placements` (the block and both parents),
`block_tags`, `block_properties`, `block_property_values` (the holder and
the target), `block_search_queries` and `property_definitions`. The search
index already keeps itself current with triggers (`v31.ts`).

- They're installed after the open, so a load's 100,000 rows write nothing
  there, and dropped at close.
- A rollback takes their rows with it (checked 2026-10-05).
- Temporary objects live in the connection, so there is no migration.
- Only the main connection writes the index (the semantic worker opens it
  read-only), so the triggers see every write.

The services keep calling `requestOrgSync` as they do now. The triggers say
what to render, so a write path that forgets to signal is still in the file
by the next save. A save that finds nothing changed writes nothing.

## What renders again

| What changed | What renders again |
| --- | --- |
| A block's text, note, task state, planning | its own lines at every placement (the link lines carry its text); a value line that is this block's text (`ownLine`) |
| The links in a block's text, query or values | the link counts. A calendar node's pruning reads them at the walk. A value whose target's linked state flips renders its holder again. |
| A block's tags, a search node's query | its own lines |
| A value, a field row | the holder's own lines; the holders of the target, if its `ownLine` state flips |
| A row added, deleted, moved, reordered, indented | the parents' child lists, read again; the moved subtree's stars follow at the walk |
| A placement added or removed (a clone, a pin, a Library entry) | the block's home, picked again; if it moved, every placement of the block |
| A block that goes to the trash or comes back | its parents' child lists; the home of every block placed under it and elsewhere, picked again |
| A definition's name, type or settings | its heading under Properties; if its drawer key changed (a rename, a slug collision), every block holding a value of it |
| A tag's colour, Extends or task setting, a Required mark | that tag's heading, or that Fields heading |

## What renders everything

- The first save of a session (below).
- A save after a write that failed, or after a check found a difference
  (below).
- More than a quarter of the blocks changed in one save. Reading the model
  in full costs less than the limited reads. A binding that reaches every
  tagged block does this until P3.

Each costs what every save costs today. The save's log line says which one
fired, so the build can tell how often.

## The save

1. Check that the file is as Aleph last wrote it (An edit made outside
   Aleph).
2. Patch the model with the changed ids.
3. Walk and join, taking unchanged own lines from the cache.
4. Write the temp file and rename it, hash, record. The model and the cache
   become the file's description only after the rename succeeds.

`recordOrgFile` gets every block's id from the model, so it no longer scans
the table.

A line per save in the main process's log: the time, the blocks read, the
placements rendered, and whether everything rendered and why.

## Checking itself

A heading the cache misses leaves the file without an edit the index has.
Three checks find it:

- **In development and e2e** (`ALEPH_VERIFY_ORG_WRITES=1`, which the e2e
  harness sets): every save also renders in full and compares. A difference
  goes in `org-write-divergence.log` in the workspace's index folder, with
  the first line that differs, and the full render is written. So every e2e
  spec exercises the writer.
- **At quit**: `flush` already renders in full and compares when nothing is
  marked. It compares after an incremental save too.
- **After 30 s with no write**: one full render compares, once per quiet
  stretch.

A difference writes the full render (the index wins, as today) and logs it
as a bug to fix. The window in which the file can lack an edit is the 30
seconds to the idle check. Losing it needs a crash inside that window and an
edit to the file outside Aleph before the next launch.

The cost: one full render per quiet stretch, and one at quit.

## The first save of a session

The model starts empty, so a session's first save renders in full: 0.5–1 s
at 100,000 blocks, once. Seeding it at the open would move that cost to the
launch, which P1 brought to 59 ms. Left at the first save.

## An edit made outside Aleph

The index records the hash of the text Aleph last wrote (P1). A file that no
longer hashes to it was changed by something else: another editor, a sync
service, `git`. Today a launch rebuilds from it without a word, and a save
during a session overwrites it without a word. From P2, Aleph asks:

> **"evalspace.org" changed outside Aleph**
> It was changed after Aleph last saved it, by another app, a sync service
> or git. *[When Aleph holds edits the file lacks:]* Aleph also has edits it
> hasn't saved to it. The version you don't keep is saved in
> `…/unsaved-<time>.org` (or `outside-<time>.org`).
> **[Load the File]** **[Keep Aleph's Version]**

- **Load the File** (the default) builds the index again from the file, as
  a launch does today. Aleph's version goes to `unsaved-<time>.org` in the
  workspace's index folder, P1's recovery file.
- **Keep Aleph's Version** writes the index over the file. The file's
  version goes to `outside-<time>.org` beside it.

When it's asked:

- **At launch**, before the window opens: the file doesn't hash to the
  record.
- **At a save**, as a sheet on the window: the file's size or modification
  time moved since Aleph's last write, and its hash confirms the change.
  The save waits for the answer; edits keep landing in the index. Load the
  File then reopens the workspace and reloads the window, the way Rebuild
  Index does.
- **At quit**, when a write is pending: the same check, before Aleph quits.

The question is a native alert: it appears before the window exists and
while Aleph quits, and it's how macOS apps ask this question (TextEdit,
Xcode). In background mode and in tests nothing is shown, and the answer
comes from `ALEPH_OUTSIDE_EDIT` (`load` or `keep`), `load` by default:
today's behaviour.

*Since 2026-10-19 (LR1, [`live-reload.md`](./live-reload.md)): the
question, its alert and `ALEPH_OUTSIDE_EDIT` are gone. A watch reloads an
edit made outside, merged with what Aleph holds unsaved, and a launch
loads it.*

A new build, or Rebuild Index, still rebuilds without asking: the file is as
Aleph wrote it.

## Left out

- P3: a Fields binding or an Extends change still writes a row per block it
  reaches, and in P2 such a save may render everything. P3 removes the rows.
- Catch-up per heading, and noticing an outside edit when it happens: live
  reload.
- Writing and hashing the whole file, about 35 ms: the floor of one file
  written by temp-and-rename.

## Files

- `packages/org/src/serialize.ts`: the renderer and the walk, split; the
  walk takes an optional cache of own lines. `serialize()` unchanged for its
  callers.
- `packages/org/src/serialize-types.ts`: the cache's shape, beside
  `SerializeData` (the format contract's package, rule §3).
- `packages/desktop/electron/main/org-sync/serialize-data.ts`: the model,
  its full read and its patch; `loadSerializeData` is the full read.
- `packages/desktop/electron/main/org-sync/org-writer.ts`, new: the
  triggers, the cache, the save, the checks.
- `packages/desktop/electron/main/org-sync/sync.ts`: the save through the
  writer.
- `packages/desktop/electron/main/workspace-session.ts`: one writer per open
  workspace; triggers installed after the open and dropped at close; the
  outside-edit check before each write; the idle and quit checks.
- `packages/desktop/electron/main/open-workspace.ts`: the launch question,
  through an option the session fills.
- `packages/desktop/electron/main/outside-edit.ts`, new: the question, its
  answer in background mode, the recovery files.
- `packages/desktop/electron/main/org-file-state.ts`: `recordOrgFile` takes
  the ids from the model.
- The e2e harness: `ALEPH_VERIFY_ORG_WRITES=1`.

## Tests

- `org-sync/org-writer.test.ts`, new: after every step of a script through
  each write service, the model equals a full read and the text equals a
  full render. One case per row of the table above. Then a seeded random
  walk of 2,000 steps over the same operations, on a workspace with clones,
  calendar days, values that point at blocks, definitions and tags.
- `outside-edit.test.ts`, new: a launch with a changed file asks; Load
  rebuilds and keeps Aleph's version, Keep writes and keeps the file's. A
  save after an outside change asks and writes nothing before the answer.
- `pipeline-perf.test.ts`: a one-row edit saves in under 100 ms at
  `ALEPH_PERF_BLOCKS`, and a workspace twice the size takes under 1.5 times
  as long.
- `kept-index.test.ts` and `open-workspace.test.ts`: unchanged, still pass.
- The e2e suite, with the check on.

## Verification in the packaged app

- On a copy of a 100,000-block workspace: type in today's node. The log
  shows saves under 100 ms.
- Rename a definition; trash a subtree that holds a clone; file a node into
  the Library. The file equals a full render.
- Edit the file in another editor while Aleph runs, then type: the question
  appears, and each answer does what it says.
- Quit: no divergence log.
- `evalspace.org`, after a session of ordinary edits: the file equals a full
  render.

## As built (2026-10-05)

- **Measured.** A one-row edit saves in 45 ms at 50,000 tagged blocks
  (100,000 headings), the render, the write, the hash and the record
  together, where a save that renders everything took 0.5–0.7 s; 32 ms at
  25,000. The 100,000-block run could not be held under the test's memory
  guard (the load alone peaks at 3.3 GB, below), so 100,000 is extrapolated:
  about 90 ms. The patch for one block takes under a millisecond; the rest
  is the walk over every heading (about 30 ms at 50,000), the hash inside
  the record (about 10 ms) and the write.
- **Fewer full renders.** Own lines carry no stars and no children, so a
  home that moves, a trash or a restore, a definition's rename and a tag's
  rename all render only the blocks they touch. A full render runs for the
  first save of a session, after a failed write or a check that found a
  difference, and when more than a quarter of the blocks changed.
- **Child lists.** A placement's trigger records its parent in a table of
  its own (`org_changed_parents`), and only those lists, with the parents of
  a block that entered or left the trash, are read again. The first build
  read every parent of every changed block, so a text edit under Home read
  Home's 50,000 children: 22 ms of a save.
- **The record of what the file leaves out.** `recordOrgFile` asked SQLite
  about every block the file doesn't carry as a heading, mostly values
  written on drawer lines: 15,000 queries, 35 ms at 50,000 blocks, in every
  save before P2 too. The writer keeps each answer between saves and asks
  again only for the blocks a save touched (their own rows, or a child list
  under them); the tag-setting tables are watched for this.
- **The read-only connection is gone.** The writer reads the main
  connection, where its temporary triggers live; the second connection
  existed only for the old flusher.
- **The open waits for the app to be ready**, so the launch question can
  show: Electron's alerts don't work before `ready`. No launch time is
  lost, since the bootstrap ran synchronously before `ready` anyway.
- **Recovery files** are `aleph-<time>.org` (Aleph's version, when the file
  is loaded) and `outside-<time>.org` (the file's, when Aleph's is kept),
  in the workspace's index folder. P1's `unsaved-<time>.org` became
  `aleph-<time>.org`.
- **At quit, Load the File** leaves the file as it is and deletes the record
  of it, so the next open rebuilds from the file without asking again.
- **Found on the way.** P2's random walk took the machine down: trashing a
  block inside its own subtree sent the template cascade round the cycle
  for ever, its frontier growing until memory ran out. Fixed the same day in
  its own commit (76ac8bd): the walk keeps a visited set, and
  `createPlacement` refuses a block inside itself, as moves and mentions
  did. And a load holds about 33 KB of native memory per block, 3.3 GB at
  100,000, most likely the statements it prepares per block inside one
  synchronous run. Measured and fixed the same day in a commit of its own:
  the load and six operations that reach many blocks in one call prepared
  statements per block; they prepare through a cache now (`db/statements.ts`),
  and a load of 50,000 blocks went from 1,119 MB to 253 MB.
