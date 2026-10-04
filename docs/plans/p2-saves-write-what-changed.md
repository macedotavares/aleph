# P2 — Saves write what changed

`docs/roadmap.md`, phase 1, P2: "The flusher serializes the whole index into
the whole file. A writer that rewrites the headings that changed, or a file
split by subtree." `TASKS.md`, Next up: "a save writes the headings that
changed. Today it rewrites the whole file one second after the last write."
The phase's goal: at 100,000 blocks, "a read or a write costs what it
touches." Planned 2026-10-05.

**Status: planned.** Two questions under Decide first come before the code.

## Answered (Miguel, 2026-10-05)

1. **One `.org` file.** The roadmap's other shape, a file split by subtree,
   is out.

## Measured

`pipeline-perf.test.ts`'s tagged workspace at 100,000 blocks (22 MB),
2026-10-05, in Node on the author's Mac, three runs:

| A save, step by step | Time |
|---|---|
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

A save renders the headings that changed, takes every other heading's text
from the last save, and writes the file. The target: a one-row edit saves in
under 100 ms at 100,000 blocks, from 0.5–1 s today. The file is byte for
byte what today's writer would write; the tests hold the two equal.

## Two shapes

| | A: render what changed (recommended) | B: the full render in a worker |
|---|---|---|
| Main process, one-row edit at 100,000 | under 100 ms | 20–40 ms (handing the text back) |
| CPU per save at 100,000 | under 100 ms | 0.5–1 s, as today |
| Byte identity | held by one renderer and the checks below | unchanged code |
| Live reload gets | the text of every heading as last written | nothing |
| Size | L | S |

B keeps today's writer and runs it in a worker thread on its own read-only
connection. It needs the render inside one read transaction, so it sees one
state of the index, and a generation count, so a write that lands during the
render keeps the index marked and schedules another save. It frees the main
process. The CPU stays: about a second per save at 100,000 blocks, on a
laptop's battery, after every pause in typing.

The rest of this plan is shape A.

## One renderer, two walks

`serialize.ts`'s `writeBlock` does two jobs: it renders a heading's own
lines, and it walks the tree. They split:

- **The renderer**: a placement's own lines, without the stars. The heading
  with its task keyword and tags, the planning line, the drawer, the note.
  For a placement that isn't the block's home, the one link line. A
  definition's heading under Properties and a tag's heading under Tags are
  renderers of their own, as they are today inside `writeBlock`.
- **The walk**: from Root, in child order, prefixing each placement's stars
  by its depth. It skips a pruned calendar subtree, an unnamed tag and a
  blank definition, and it collects `written`, as today.

`serialize()` keeps its signature: the walk with every placement rendered
fresh. The incremental save is the same walk with a cache. Both run the same
functions, so they cannot disagree on a byte, and there is no second
serializer to keep in step.

## What the cache holds

Per open workspace, in the main process, for the life of the session:

- per placement (block, parent): its own lines, without the stars;
- per block: its children, in order;
- per calendar node: whether the writer prunes it;
- per block: the number of links to it, from text, saved queries and values,
  which is what calendar pruning and value lines ask;
- the last write's text and `written`.

About 60 MB at 100,000 blocks, mostly the text. The cache describes the file
as last written. A write that fails leaves it unchanged and marks it stale,
and the next save renders in full.

## What tells it what changed

Temporary triggers on the main connection, one set per table the writer
reads (`blocks`, `trash`, `placements`, `block_tags`, `block_properties`,
`block_property_values`, `block_search_queries`, `property_definitions`,
`tag_properties`, `tag_colors`, `tag_extends`, `tag_tasks`,
`org_preamble`), write the ids they touch into a temporary table,
`org_changes`. The search index already keeps itself current this way
(`v31.ts`).

- They are installed after the open, so a load's 100,000 rows write
  nothing there, and dropped at close.
- A rollback takes their rows with it.
- Temporary objects live in the connection, so there is no migration.
- Only the main connection writes the index (the semantic worker opens it
  read-only), so the triggers see every write.

The services keep calling `requestOrgSync` as they do now. The triggers say
what to render, so a write path that forgets to signal is still in the file
by the next save.

## What renders again

| What changed | What renders again |
|---|---|
| A block's text, note, task state, planning | its own lines at its home; its link line at every other placement; a value line that is this block's text (`ownLine`); a tag's task line that names it |
| The links in a block's text | the link counts; a calendar node whose count reaches or leaves zero is pruned again; the holders of a value whose target's linked state flips |
| A block's tags, a search node's query | its own lines |
| A value, a field row | the holder's own lines; the holders of the target, if its `ownLine` state flips |
| A row added, deleted, moved, reordered, indented | the parents' child lists; the prune flags of its calendar ancestors. The moved subtree's stars follow at the walk. |
| A placement elsewhere added or removed (a clone, a pin) | that placement's link line; the block's home, picked again |
| A definition's type, multi, values or suggest setting | its heading under Properties |
| A tag's colour, Extends or task setting | its heading under Tags |

## What renders everything

Some changes reach headings no lookup finds cheaply. These render the whole
file, as every save does today:

- a block's home placement moves (its whole subtree moves in the file);
- a subtree that holds a block placed elsewhere goes to the trash or comes
  back (a home can move);
- a definition's name (drawer keys in every block that holds a value, and
  the slug collisions between names);
- a tag's name (`:EXTENDS:` lines, saved queries, Fields and Required);
- a Fields binding or a Required mark;
- the preamble;
- more than 2,000 blocks changed in one save (a large paste, a binding that
  reaches every tagged block), where one full render costs less than the
  lookups.

They are rare by nature. Each one costs what every save costs today. The
save's log line says which one fired, so the build can tell how often.

## The save

1. Read `org_changes` and empty it.
2. Update the child lists of the parents it names.
3. Pick the home again for each block whose placements changed. The cache's
   tree says which parents the walk reaches.
4. Read the changed blocks' data: `loadSerializeData` gains a scope, the
   same queries limited to those ids. The small global parts (definitions,
   the slug index, the tags' settings) are read every save.
5. Render their own lines into the cache.
6. Walk and join.
7. Write the temp file and rename it, hash, record. The cache becomes
   the file's description only after the rename succeeds.

A line per save in the main process's log: the time, the placements
rendered, and whether everything rendered and why.

## Checking itself

A heading the cache misses leaves the file without an edit the index has.
Three checks find it:

- **In development and e2e** (a flag the e2e harness sets): every save also
  renders in full and compares. A difference goes in
  `org-write-divergence.log` in the workspace's index folder, with the first
  heading that differs, and the e2e harness fails a spec that leaves one. So
  every e2e spec exercises the writer.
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

The cache starts empty, so a session's first save renders in full: 0.5–1 s
at 100,000 blocks, once. Seeding the cache at the open would move that cost
to the launch, which P1 brought to 59 ms. Left at the first save.

## Decide first

1. **Shape A or B.** Recommended: A. It meets the stage's goal, a save that
   costs what it touches. B frees the main process and keeps a second of CPU
   per save at 100,000 blocks, and it needs its own snapshot handling. A's
   risk is a heading the cache misses. The checks catch that on every save
   in development and e2e, and at quit and when idle in the shipped app.
   A is L, B is S.
2. **Catch-up per heading for an edit made outside Aleph.** P1's answer put
   it "with live reload and P2". Recommended: with live reload. P2's cache is
   the half catch-up needs: the text of every heading as Aleph last wrote it,
   to compare a parse of the file against. Applying the headings that
   changed through the load's rules, with its own test held equal to a
   rebuild, is the read side. Live reload needs it together with the watcher
   and a load in a worker. Until then an edit made outside Aleph rebuilds the
   index (11.5 s at 100,000 blocks).

## Left out

- P3: a Fields binding or an Extends change still writes a row per block it
  reaches, and in P2 it renders everything. P3 removes the rows.
- Writing and hashing the whole file, about 35 ms: the floor of one file
  written by temp-and-rename.
- Shape B on top of A, if the 100 ms target is missed.

## Files

- `packages/org/src/serialize.ts`: the renderer and the walk, split;
  `serialize()` unchanged for its callers.
- `packages/org/src/serialize-types.ts`: the cache's shape, beside
  `SerializeData` (the format contract's package, rule §3).
- `packages/desktop/electron/main/org-sync/serialize-data.ts`: a scope for
  the bulk queries.
- `packages/desktop/electron/main/org-sync/incremental.ts`, new: the cache,
  the triggers, the table of what renders again, what renders everything.
- `packages/desktop/electron/main/org-sync/sync.ts`: the save through the
  writer.
- `packages/desktop/electron/main/workspace-session.ts`: one writer per open
  workspace; triggers installed after the open and dropped at close; the
  idle and quit checks.
- `packages/desktop/electron/main/org-file-state.ts`: `leftOut` from the
  blocks that joined or left the file, if the 30 ms scan breaks the budget.
- The e2e harness: the check flag, and a spec fails on a divergence log.

## Tests

- `org-sync/incremental-write.test.ts`, new: after every step of a script
  through each write service, the incremental text equals a full render. One
  case per row of the two tables above. Then a seeded random walk of 2,000
  steps over the same operations, on a workspace with clones, calendar days,
  values that point at blocks, definitions and tags.
- `pipeline-perf.test.ts`: a one-row edit saves in under 100 ms at
  `ALEPH_PERF_BLOCKS`, and a workspace twice the size takes under 1.5 times
  as long.
- `kept-index.test.ts`, unchanged: the kept index still equals a rebuild.
- The e2e suite, with the check on.

## Verification in the packaged app

- On a copy of a 100,000-block workspace: type in today's node. The log
  shows saves under 100 ms.
- Rename a definition; trash a subtree that holds a clone. Both render
  everything, and the file equals a full render.
- Quit: no divergence log.
- `showoff.org`, after a session of ordinary edits: the file equals a full
  render.
