# P1 — The index outlives the launch

`docs/roadmap.md`, phase 1, P1: "Today `load.ts` empties the index and
rebuilds it from the file at every launch. Keep one index per workspace and,
at launch, catch up on what the file says that the index doesn't: nothing
after Aleph's own save; an edit in Emacs or a `git pull` otherwise."
`TASKS.md`, Next up: "One SQLite index per workspace, so returning to a
recent workspace skips the full rebuild and needs no relaunch." The goal,
from the roadmap: a 100,000-block workspace opens in about a second, where
it takes ten today. Planned 2026-09-30.

**Status: shipped 2026-09-30.** The four questions under Decide first were
answered the same day, all as recommended. Where the build differs from the
text below is under As built, at the end.

## Answered (Miguel, 2026-09-30)

1. **An edit made outside Aleph rebuilds the index.** Per-heading catch-up
   goes with live reload and P2.
2. **An edit the file lacks after a crash is written to it** at the next
   launch. If the file also changed outside Aleph, the file wins and the
   index's version is kept in a recovery file.
3. **The switch without a relaunch is in P1.**
4. **A new build rebuilds every workspace once**, and Rebuild Index covers
   the rest.

## Measured

`pipeline-perf.test.ts`'s tagged workspace at 100,000 blocks (190,126
headings), 2026-09-30, in Node on the author's Mac:

| Step | Time |
|---|---|
| Read the file, 22 MB | 10 ms |
| Its SHA-256 | 10 ms |
| Parse it | 0.3 s |
| Load it into a fresh index | 11.5 s |
| Load it into the full index, as a relaunch does today | 21.1 s |
| Serialize the index | 0.7 s |
| Open the existing index, 179 MB, migrations and seeding included | 11 ms |

A relaunch today is the load into the full index, then a serialize and a
write of the whole file: about 22 s at this size. The parse is 3% of the
load; the rest is inserts and the repair passes. An open that trusts the
index costs the open and the hash, about 30 ms.

## What it is

Each workspace keeps its own index. The index records what the file held
when Aleph last wrote it. At launch Aleph hashes the file. When the file is
what Aleph wrote, the index already says everything the file says, and the
load is skipped. When the file changed, the index is rebuilt from it, as
every launch does today, into a fresh index, which takes half as long.

## One index per workspace

- **Where.** `<userData>/workspaces/<key>/index.db`, where `<key>` is the
  first 16 hex digits of the SHA-256 of the workspace's canonical path
  (`recents.ts`, `canonicalPath`). The folder also holds `workspace.json`
  with the path in plain text, so a folder can be traced to its file. S2's
  vectors go beside the index as `vectors.db`, a file no rebuild touches.
- **Today's index** (`<userData>/aleph.db`) belongs to the configured
  workspace. The first launch moves it into that workspace's folder, so the
  trash list and the graph's node positions stay. It holds no record of the
  file yet, so that launch rebuilds.
- **Cleanup.** A workspace's folder is deleted when its path leaves the
  recent list, pushed off the end (`MAX_RECENTS`, five) or removed by hand.
  At 100,000 blocks an index is 179 MB, so five can reach a gigabyte.
- **A moved or renamed file** has a new key and rebuilds once. Its old
  folder goes when the old path leaves the recents.
- **`removeIndex`** leaves the switch paths (`setWorkspacePath`,
  `createWorkspace`), since each workspace keeps its index. It stays for a
  corrupt index (`open-workspace.ts`), scoped to that one folder.

## What the index knows about the file

A table with one row, `org_file_state` (migration v30):

| Column | Holds |
|---|---|
| `sha256` | the hash of the text Aleph last wrote to the file, or last loaded from it |
| `size` | that text's length in bytes |
| `written_at` | when |
| `dirty` | 1 once the index has changed since then |
| `build` | the build that last loaded the index (below) |

- **Every write records it.** The flusher, the write on quit and the write
  after a load hash the text they wrote (10 ms at 22 MB) and record it
  through the main connection, in the same synchronous tick as the
  serialize, so no write from the window can land between the two. `dirty`
  goes back to 0.
- **Every change marks it.** `requestOrgSync`, which every write service
  already calls, sets `dirty = 1` on the first change after a write. The
  mark is kept in memory too, so later changes cost nothing until the next
  write. It is written outside any transaction the caller holds: a rolled
  back transaction must not take the mark with it while the memory keeps it.
- **The build.** The SHA-256 of the main-process bundle (`out/main/index.js`,
  350 KB, with `packages/org` and `packages/shared` inlined), read once at
  launch. A change to the loader, the parser, a service or a migration
  rebuilds every workspace once, at its next open. A renderer-only change
  keeps the index. The dev server's bundle changes with every edit to the
  main process, so development rebuilds as it does today.

## At launch

| The file | The index | The launch | At 100,000 blocks |
|---|---|---|---|
| As Aleph last wrote it | clean | open it: no load, no write | about 30 ms |
| As Aleph last wrote it | dirty: Aleph stopped within a second of an edit, before the flusher wrote | Q2 | 0.7 s to write it, 11.5 s to drop it |
| Changed outside Aleph | clean | rebuild from the file | 11.5 s |
| Changed outside Aleph | dirty | the file wins: rebuild, and the index's last edit per Q2 | 11.5 s |
| Any | missing, unreadable, from another build, or with no record | rebuild | 11.5 s |

The hash decides. `git checkout` and sync services set a file's
modification time as they please, and a file written back with the same
text has not changed. Outside Aleph means any other writer: Emacs, `git
pull`, a sync service bringing the file from another Mac, a second copy of
Aleph with its own data directory.

## A rebuild

- **Into a fresh file.** The load runs into `index.db.new`, with the
  SQLite-only tables copied in first through `ATTACH` (the trash list and
  the graph's node positions), and the new file then takes `index.db`'s
  name. 11.5 s at 100,000 blocks, where emptying the full index and
  refilling it takes 21 s. The old index closes first, so its WAL is
  checkpointed and removed before the new file takes the name.
- **Then the write, as today**, so what the repair passes changed reaches
  the file, and the write records the file's new state.
- **Rebuild Index**, a new command in the File menu, drops the workspace's
  index and rebuilds it from the file. For when something looks wrong;
  today the only way is to delete the index by hand.

## What stops running at every launch

Two things happen at every launch today only because the load runs.

1. **The repair passes** (`runRepairPasses`, `load.ts:977`). They heal a
   file edited outside Aleph and bring an older file up to the current
   shape. Because every launch rebuilt the index, they also healed any
   invariant the running app left broken. With P1 they run on a rebuild:
   after an outside edit, after a new build, or on Rebuild Index. A state
   the services leave wrong during a session stays wrong until one of
   those. The build stamp keeps one thing: a new pass, or a fixed one,
   still runs once on every workspace. Q4.
2. **The trash empties.** A trashed block leaves the file at the next
   write, so a rebuild keeps only the trashed blocks a link or a value still
   points at. The spec says so (§8.1): "a trashed block is gone once the app
   relaunches." A kept index would keep every trashed block's rows forever,
   hidden from every surface. So the open empties the trash the way a
   rebuild would. Passes 5 to 7 (`load.ts:1118–1178`) hold those rules; they
   move into one function that the load and the open both call.

The guarantee: an index opened without a load writes the same file, and
answers every query the same way, as a rebuild of that file. A test holds
it (Tests).

## Decide first

**Q1. Catching up on an edit made outside Aleph.**
- **A rebuild**, as above: 11.5 s at 100,000 blocks, about a second at
  10,000. One set of load rules.
- **Per heading.** Keep the text Aleph last wrote beside the index. At
  launch, parse the file (0.3 s), compare it with that text heading by
  heading through the `:ID:`s, and apply only the headings that changed. A
  small edit would take a second or two. The catch: the load is a fold over
  the whole file, and its repair passes work on the whole graph. A tag's
  `Fields` reach every block carrying it; a moved subtree changes the
  Library's filing. Applying one heading by the same rules is a second path
  through them, and it needs a test that holds the two paths equal on every
  kind of change. L on its own.

Recommended: the rebuild in P1. **Answered 2026-09-30: the rebuild.** For a workspace Aleph writes, an outside
edit is the exception, and phase 2's phone never writes the file. The
per-heading catch-up belongs with live reload, which is unusable at this
size without it (an 11-second reload after every outside save), and with
P2, whose per-heading writer builds the same map of headings. It goes as a
note on the Live reload item.

**Q2. The index ahead of the file.** Aleph stopped (a crash, a force quit, a
power cut) within a second of an edit, before the flusher wrote it. The
index holds the edit; the file lacks it. Today the relaunch drops it.
- **Write it.** The file is as Aleph last wrote it, so no one else has
  touched it, and writing the index loses nothing. 0.7 s at 100,000 blocks.
- **Drop it, as today.** Rebuild from the file, which stays the only thing a
  launch reads.

If the file also changed outside Aleph, the file wins either way. With
"write it", the index's version is first saved to
`<userData>/workspaces/<key>/unsaved-<date>.org`, with a line in the log,
so the edit can be found.

Recommended: write it. **Answered 2026-09-30: write it.** The flusher's one-second debounce has always had
this loss, and "No production path loses data" asks for each such path to
be closed.

**Q3. Switching workspaces without a relaunch.** The item asks for it. With
an index per workspace, a switch writes what is pending, closes the current
index, opens the other one through the launch path above, and reloads the
window. The window starts fresh, so the undo history goes, as it does with
today's relaunch. A switch to a workspace that needs a rebuild holds the
window for the rebuild's length (about a second at 10,000 blocks, 11.5 s at
100,000), with the spinning cursor after a few seconds; a rebuild behind an
open window is live reload's work. S–M, and separate from the launch work.
- In P1.
- Its own item after P1, under App & settings.

Recommended: in P1. **Answered 2026-09-30: in P1.** It is half the item as you wrote it, and it has the
launch path as its only dependency.

**Q4. Repairs that ran at every launch.** Given point 1 of What stops
running:
- **A new build rebuilds once, and Rebuild Index is there for the rest.** A
  broken invariant waits for the next build or the command.
- **The repair passes also run at every open.** The self-healing stays, at
  the cost of the passes over the whole graph at every launch, a share of
  the 11.5 s to be measured in the build. The one-second goal may not hold.

Recommended: the first. **Answered 2026-09-30: the first.** The passes exist to heal what the file brings, and
the file is unchanged on this path. A service that breaks an invariant is a
bug to fix where it happens.

## Left out

- **Per-heading catch-up, and a rebuild behind an open window**: with live
  reload (Q1). Live reload rebuilds while the window is up, so it needs the
  load off the main thread, in a worker, and the same machinery would let a
  launch show the window during a rebuild.
- **An outside edit while Aleph runs.** The next write overwrites it (spec
  §3.2). With the recorded hash, the flusher can tell: the file no longer
  hashes to what Aleph last wrote. What to do then is live reload's. A note
  on that item.
- **The renderer at this size**: virtualizing the outline, Parked in
  `TASKS.md`.
- **P2 and P3.**

## Files

- `electron/main/db/index.ts`: the workspace folder, `removeIndex` scoped
  to it, moving `aleph.db` in.
- `electron/main/db/migrations/v30.ts`: `org_file_state`.
- `electron/main/org-file-state.ts`, new: the hash, the record, the mark,
  the build stamp.
- `electron/main/open-workspace.ts`: the launch table above, and the
  rebuild into a fresh file.
- `electron/main/org-sync/sync.ts`: `syncWorkspace` returns the text it
  wrote, for the record.
- `electron/main/org-sync/load.ts`: passes 5 to 7's trash rules move into a
  function the open shares.
- `electron/main/index.ts`: bootstrap through the new open; the flusher and
  the write on quit record the state; `requestOrgSync` marks it.
- `electron/main/workspace.ts`: no `removeIndex` on a switch; with Q3, the
  switch in place.
- `electron/main/recents.ts`, `config.ts`: a folder goes when its path
  leaves the recents.
- `electron/main/menu.ts`: Rebuild Index.
- `packages/shared`: nothing new unless Q3 needs the window told that a
  switch is under way. The launch decision stays in the main process.

## Tests

- `open-workspace.test.ts`: one case per row of the launch table, asserting
  whether the load ran and what the file holds afterwards.
- **An open without a load equals a rebuild**, the guarantee. A session
  driven through the services on a fixture (edits, a tag with `Fields` and a
  `Template`, a clone, a task, a trashed block, a trashed block still
  linked to), written, then (a) opened without a load and (b) rebuilt from
  the file it wrote. Both serialize to the same text, and give the same
  answers to a search, a Library listing and a properties read. Run on the
  round-trip fixtures and on the 1,000-block tagged workspace.
- The mark: a change with no write, then an open, takes Q2's path; a rolled
  back transaction leaves no mark.
- A rebuild into a fresh file keeps the trash list and the node positions.
- `aleph.db` moved in at the first launch; a folder deleted when its path
  leaves the recents.
- `pipeline-perf.test.ts`, on demand: opening an existing 100,000-block
  index stays under a floor.
- e2e: a relaunch after an edit shows the edit and runs no load; an edit to
  the file between two launches shows up. The existing specs launch with a
  fresh data directory, so they keep covering the rebuild.

## Verification in the packaged app

- Launch twice on the real workspace: the second launch takes the path with
  no load, and the log says so, with its time.
- Edit the file in a text editor between two launches: the edit shows.
- `kill -9` within a second of an edit, then relaunch: Q2's answer.
- Switch to another workspace and back (with Q3, with no relaunch).
- The synthetic 100,000-block workspace in the packaged app: launch to a
  ready main process.

**Size**: M with the recommendations. Per-heading catch-up (Q1) is the L.

## As built (2026-09-30)

- **The open drops everything the last write left out**, which is more than
  the trash. Each write records the blocks it did not put in the file and
  that still hold rows (`org_unwritten`, V30 beside `org_file_state`): a
  trashed block, what hung only under it (search could still find those
  rows), an empty calendar day the writer prunes. The next open deletes
  them with their rows and settles what still points at them through the
  load's passes 5 to 7, now `settleUnheadedBlocks` in `load.ts`, with the
  Library filing for a link target that took a Library entry
  (`org-sync/compact.ts`). 201 ms after 200 trashed blocks at 100,000.
- **When the last write left out a block that drives others**, the open
  rebuilds: a property definition, a tag block, a tag's settings, a
  `Fields`, `Template` or `Options` container. Deleting a tag or a field is
  rare, and the load settles those through passes the open does not repeat.
- **Field sources settle as a load would give them.** A field a tag stopped
  binding is `trashed` for the session's undo, marked "No longer in tag
  schema"; a load reads its value back ad hoc. And a field typed by hand
  stays ad hoc in a session when a tag binding it arrives, where a load
  makes it the tag's: the statement that did that inside `loadTagExtends` is
  `claimBoundFields` now, run by both.
- **The equivalence test** is `org-sync/kept-index.test.ts`: nine sessions
  through the services, each opened kept and rebuilt, compared on the file,
  the blocks, the children in order, tags, fields, values, the trash, tag
  settings and search. Its first run found the three items above.
- **A quit or a switch writes only when the index and the file differ.** It
  serializes and compares hashes, so an unchanged workspace is not
  rewritten, and a write path that forgot to signal still reaches the file.
- **`last-open.json`** in the workspace's folder says how the last open went
  (kept, recovered, rebuilt) and how long it took. A packaged app's output
  goes nowhere, so this is how a launch says which path it took; the e2e
  harness reads it.
- **The e2e harness's `reopen()` deletes the index first**, so the fifteen
  specs that use it still prove a change reached the file; `relaunch()`
  keeps the index, as a user's relaunch does.
- **The record costs about 95 ms per write at 100,000 blocks**, on top of
  the 0.7 s serialize: finding the blocks the write left out reads every
  block id.
- **A tie the seeding leaves**: an anchor the file lacks is seeded at a
  position another row can already hold (Library and Home both at `a0`).
  The writer breaks the tie by insertion order, and a rebuild gives them
  distinct keys. It predates P1 and shows nowhere.

